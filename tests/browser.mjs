import { existsSync } from "node:fs";
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir, writeFile } from "node:fs/promises";
const base = process.env.VISUAL_TEST_URL || "http://127.0.0.1:4173";
const evidence = ".codex/runs/teacher-trial/regression";
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === "win32" && !existsSync(chromium.executablePath())
    ? { channel: "msedge" } : {}),
});
const results = [];
const issues = [];
function monitor(page) {
  page.on("pageerror", (e) =>
    issues.push({ kind: "pageerror", message: e.message, url: page.url() }),
  );
  page.on("console", (m) => {
    if (m.type() === "error")
      issues.push({ kind: "console", message: m.text(), url: page.url() });
  });
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (
      ["http:", "https:"].includes(url.protocol) &&
      (url.origin !== new URL(base).origin || url.pathname.startsWith("/api/"))
    )
      issues.push({ kind: "unexpected-network", url: r.url() });
  });
}
async function run(name, fn) {
  try {
    await fn();
    results.push({ name, passed: true });
    console.log("PASS", name);
  } catch (e) {
    results.push({ name, passed: false, error: e.message });
    console.log("FAIL", name, e.message.slice(0, 600));
  }
}
const context = await browser.newContext({
  locale: "zh-CN",
  viewport: { width: 1440, height: 1000 },
});
const teacher = await context.newPage();
monitor(teacher);
await run("老师授课工作台与课件切换", async () => {
  await teacher.goto(base + "/operator");
  await expect(teacher.getByText("授课工作台", { exact: true })).toBeVisible();
  await expect(teacher.locator("iframe").first()).toBeVisible();
  // Edge reports an empty URL for sandboxed srcdoc frames. Assert rendered content.
  await expect(
    teacher.locator("iframe").first().contentFrame().locator('[data-slide-id="slide-1"]'),
  ).toBeVisible();
  await teacher
    .getByRole("group", { name: "授课翻页" })
    .getByRole("button", { name: "下一页", exact: true })
    .click();
  await expect
    .poll(() => teacher.evaluate(() => window.__PULSE_DEMO__.readState().slide))
    .toBe(1);
  await expect(
    teacher.getByRole("group", { name: "授课翻页" }).getByText("2 / 3", { exact: true }),
  ).toBeVisible({ timeout: 8000 });
  await teacher.screenshot({
    path: evidence + "/teacher-desktop.png",
    fullPage: true,
  });
});
await run("老师课堂配置弹窗", async () => {
  await teacher.getByRole("button", { name: "课堂配置", exact: true }).click();
  await teacher.getByRole("button", { name: "学生管理", exact: true }).click();
  await teacher
    .getByRole("button", { name: "班级成员管理", exact: true })
    .click();
  await expect(teacher.getByRole("dialog")).toBeVisible();
  await expect(
    teacher.getByRole("dialog").getByText("演示同学 A", { exact: true }),
  ).toBeVisible();
  await teacher.keyboard.press("Escape");
  await expect(teacher.getByRole("dialog")).not.toBeVisible();
});
const student = await context.newPage();
monitor(student);
await run("学生从大厅进入同一课堂", async () => {
  await student.goto(base + "/student");
  await student.getByRole("button", { name: /返回课堂/ }).click();
  await expect(
    student.getByRole("button", { name: "课堂活动", exact: true }),
  ).toBeVisible({ timeout: 8000 });
  await expect(
    student.getByText("正在跟随老师", { exact: true }),
  ).toBeVisible();
  await expect(student.locator("iframe").first()).toBeVisible();
  await student.screenshot({
    path: evidence + "/student-desktop.png",
    fullPage: true,
  });
});
const display = await context.newPage();
monitor(display);
await run("大屏直接展示合成课件且请求有界", async () => {
  await display.goto(base + "/display");
  await expect(display.getByText("扫码签到", { exact: true })).toBeVisible();
  await expect
    .poll(async () => {
      const f = display.frames().find((f) => f !== display.mainFrame());
      return f ? f.locator('[data-slide-id="slide-2"]').isVisible() : false;
    })
    .toBe(true);
  await display.waitForTimeout(1000);
  const count = await display.evaluate(
    () => window.__PULSE_DEMO__.requests.length,
  );
  expect(count).toBeLessThan(60);
  await display.screenshot({
    path: evidence + "/display-desktop.png",
    fullPage: true,
  });
});
await run("请求隔离、未知操作与真实认证拦截", async () => {
  const value = await student.evaluate(async () => {
    const before = JSON.stringify(window.__PULSE_DEMO__.readState());
    const unsupported = await fetch(
      "/api/v1/operator/courses/unknown/unsupported",
      { method: "POST", body: "{}" },
    );
    let blocked = false;
    try {
      await fetch("https://pulse.gbu.edu.cn/api/v1/session");
    } catch {
      blocked = true;
    }
    return {
      unsupported: unsupported.status,
      blocked,
      unchanged: before === JSON.stringify(window.__PULSE_DEMO__.readState()),
      requests: window.__PULSE_DEMO__.requests,
    };
  });
  expect(value.unsupported).toBe(422);
  expect(value.blocked).toBe(true);
  expect(value.unchanged).toBe(true);
  await expect(
    student.getByRole("status").filter({ hasText: "此操作尚未加入视觉演示" }),
  ).toBeVisible();
});
await run("未登录样式可无需账号恢复", async () => {
  await student.goto(base + "/student?scene=signed-out");
  await expect(
    student.getByText("登录课程平台", { exact: true }),
  ).toBeVisible();
  await student
    .getByRole("button", { name: "无需账号，进入演示", exact: true })
    .click();
  await expect(student.getByText("登录课程平台", { exact: true })).toHaveCount(
    0,
  );
  await expect
    .poll(() =>
      student.evaluate(() =>
        window.__PULSE_DEMO__.requests.some(
          (r) => r.path === "/v1/student/courses",
        ),
      ),
    )
    .toBe(true);
});
await run("错误、空白与加载状态", async () => {
  await student.goto(base + "/student?scene=error");
  await expect
    .poll(() =>
      student.evaluate(() =>
        window.__PULSE_DEMO__.requests.some((r) => r.status === 503),
      ),
    )
    .toBe(true);
  await student.goto(base + "/student?scene=empty");
  await expect
    .poll(() =>
      student.evaluate(() =>
        window.__PULSE_DEMO__.requests.some(
          (r) => r.path === "/v1/student/courses",
        ),
      ),
    )
    .toBe(true);
  await expect(student.getByRole("button", { name: /返回课堂/ })).toHaveCount(
    0,
  );
  await student.goto(base + "/student?scene=loading");
  await expect(
    student.getByRole("heading", {
      name: "准备好，开始今天的学习",
      exact: true,
    }),
  ).toBeVisible();
  await student.waitForTimeout(200);
  expect(
    await student.evaluate(() =>
      window.__PULSE_DEMO__.requests.some(
        (r) => r.path === "/v1/student/courses",
      ),
    ),
  ).toBe(false);
});
await run("演示设置可键盘切换课堂阶段与重置", async () => {
  await teacher.goto(base + "/operator");
  await expect(teacher.locator("iframe").first()).toBeVisible();
  await teacher.locator(".studio-tools summary").focus();
  await teacher.keyboard.press("Enter");
  await expect(
    teacher.locator(".studio-settings").getByLabel("课堂阶段", { exact: true }),
  ).toBeVisible();
  await Promise.all([
    teacher.waitForEvent("load"),
    teacher
      .locator(".studio-settings")
      .getByLabel("课堂阶段", { exact: true })
      .selectOption("check_in_open"),
  ]);
  await expect
    .poll(() => teacher.evaluate(() => window.__PULSE_DEMO__.readState().phase))
    .toBe("check_in_open");
  await teacher.locator(".studio-tools summary").click();
  await Promise.all([
    teacher.waitForEvent("load"),
    teacher.getByRole("button", { name: "重置全部演示", exact: true }).click(),
  ]);
  await expect
    .poll(() => teacher.evaluate(() => window.__PULSE_DEMO__.readState().phase))
    .toBe("active");
});
for (const width of [390, 768])
  await run(`手机与平板 ${width}px 核心页面`, async () => {
    const c = await browser.newContext({
      locale: "zh-CN",
      viewport: { width, height: 844 },
    });
    const p = await c.newPage();
    monitor(p);
    for (const path of ["/operator", "/student", "/display"]) {
      await p.goto(base + path);
      await expect(p.locator(".studio-bar")).toBeVisible();
      if (path !== "/student")
        await expect
          .poll(async () => {
            const frames = p.frames().filter((f) => f !== p.mainFrame());
            return (
              await Promise.all(
                frames.map(async (f) =>
                  f
                    .locator('[data-slide-id="slide-1"]')
                    .isVisible()
                    .catch(() => false),
                ),
              )
            ).some(Boolean);
          })
          .toBe(true);
      const overflow = await p.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 2,
      );
      expect(overflow, `${path} horizontal overflow`).toBe(false);
      await p.screenshot({
        path: `${evidence}/${path.slice(1)}-${width}.png`,
        fullPage: true,
      });
    }
    await p.goto(base + "/student");
    await p.getByRole("button", { name: /返回课堂/ }).click();
    await expect(
      p.getByRole("button", { name: "课堂活动", exact: true }),
    ).toBeVisible();
    await p.screenshot({
      path: `${evidence}/reader-${width}.png`,
      fullPage: true,
    });
    expect(
      await p.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 2,
      ),
    ).toBe(false);
    await c.close();
  });
await run("导航页面与历史深链接", async () => {
  for (const path of [
    "/help",
    "/moderator",
    "/student/history",
    "/student/classrooms/10000000-0000-4000-8000-000000000001/20000000-0000-4000-8000-000000000001",
  ]) {
    await student.goto(base + path);
    await student.waitForTimeout(400);
    await expect(
      student.getByText("这个演示页面暂时无法显示", { exact: true }),
    ).toHaveCount(0);
  }
});
await run("新增演示工具可访问性扫描", async () => {
  await teacher.goto(base + "/operator");
  const result = await new AxeBuilder({ page: teacher })
    .include(".studio-bar")
    .analyze();
  expect(result.violations).toEqual([]);
});
await run("新版教师导航和折叠面板", async () => {
  await teacher.goto(base + "/operator");
  const nav = teacher.getByRole("button", {
    name: "折叠或展开导航",
    exact: true,
  });
  await expect(nav).toBeVisible();
  const before = await nav.getAttribute("aria-expanded");
  await nav.click();
  await expect(nav).toHaveAttribute(
    "aria-expanded",
    before === "true" ? "false" : "true",
  );
  await nav.click();
  const preview = teacher.locator('[data-teacher-panel="preview"]');
  const hands = teacher.locator('[data-teacher-panel="hands"]');
  await expect(preview).toHaveAttribute("data-open", "false");
  await preview.locator("h3 button").click();
  await expect(preview).toHaveAttribute("data-open", "true");
  await hands.locator("h3 button").click();
  await expect(preview).toHaveAttribute("data-open", "false");
  await expect(hands).toHaveAttribute("data-open", "true");
  await teacher.keyboard.press("Escape");
  await expect(hands).toHaveAttribute("data-open", "false");
  await teacher.locator(".studio-tools summary").click();
  await expect(
    teacher.getByText("源码基线：f5b839ce · 仅本浏览器保存", { exact: true }),
  ).toBeVisible();
  await teacher.locator(".studio-tools summary").click();
  await teacher.screenshot({
    path: evidence + "/corrected-teacher-desktop.png",
    fullPage: true,
  });
});
await run("课堂附件：取消选择文件保留弹窗，Esc 正常关闭", async () => {
  await teacher.goto(base + "/operator");
  const entry = teacher.getByRole("button", { name: "课堂附件", exact: true });
  await entry.click();
  const dialog = teacher.getByRole("dialog", { name: "课堂附件", exact: true });
  await expect(dialog.getByText("当前课件：", { exact: true })).toHaveCount(0);
  const picker = dialog.locator("input[type=file]");
  await picker.dispatchEvent("cancel", { bubbles: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "上传课堂附件", exact: true })).toBeDisabled();
  await picker.setInputFiles({ name: "补充材料.md", mimeType: "text/markdown", buffer: Buffer.from("# 补充材料") });
  await picker.dispatchEvent("cancel", { bubbles: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("补充材料.md", { exact: false }).first()).toBeVisible();
  await expect(dialog.getByRole("button", { name: "上传课堂附件", exact: true })).toBeEnabled();
  await teacher.evaluate(() => { window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange")); });
  await expect(dialog).toBeVisible();
  await teacher.screenshot({ path: evidence + "/classroom-upload-cancel.png", fullPage: true, timeout: 10000 });
  await teacher.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(entry).toBeFocused();
  await entry.click();
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(dialog).not.toBeVisible();
});
await run("正式版课堂附件：预览、撤回、发布、大屏与历史读取", async () => {
  await teacher.goto(base + "/operator");
  await teacher.getByRole("button", { name: "课堂附件", exact: true }).click();
  const dialog = teacher.getByRole("dialog", { name: "课堂附件", exact: true });
  await expect(dialog.getByText("合成课堂资料.md", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "查看", exact: true }).click();
  await expect(dialog.getByText("这是一份视觉演示附件。所有操作仅保存在本浏览器。", { exact: true })).toContainText("这是一份视觉演示附件");
  await expect(dialog.getByRole("heading", { name: "合成课堂资料", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "撤回发布", exact: true }).click();
  await expect(dialog.getByText("未发布", { exact: true })).toBeVisible();
  await student.goto(base + "/student");
  await student.getByRole("button", { name: /返回课堂/ }).click();
  await student.getByRole("button", { name: "课堂资料", exact: true }).click();
  await expect(student.getByText("老师尚未发布课堂资料。", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "发布给学生", exact: true }).click();
  await expect(dialog.getByText("已发布给学生", { exact: true })).toBeVisible();
  await student.reload();
  await student.getByRole("button", { name: "课堂资料", exact: true }).click();
  await expect(student.getByText("合成课堂资料.md", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "展示到大屏", exact: true }).click();
  await display.goto(base + "/display");
  await expect(display.getByText("这是一份视觉演示附件。所有操作仅保存在本浏览器。", { exact: true })).toContainText("这是一份视觉演示附件");
  await dialog.getByRole("button", { name: "返回课件", exact: true }).click();
  await display.reload();
  await expect(display.locator("iframe").first()).toBeVisible();
  const historyResult = await student.evaluate(async () => {
    const r = await fetch("/api/v1/student/courses/10000000-0000-4000-8000-000000000001/history-classes/70000000-0000-4000-8000-000000000001/attachments");
    const value = await r.json();
    return { status: r.status, filename: value.attachments?.[0]?.filename };
  });
  expect(historyResult).toEqual({ status: 200, filename: "合成课堂资料.md" });
  await teacher.screenshot({ path: evidence + "/formal-classroom-materials.png", fullPage: true });
});
await run("无浏览器异常或真实业务网络请求", async () => {
  expect(issues).toEqual([]);
});
await writeFile(
  evidence + "/browser-results.json",
  JSON.stringify({ base, results, issues }, null, 2),
);
await browser.close();
if (results.some((r) => !r.passed)) process.exitCode = 1;
