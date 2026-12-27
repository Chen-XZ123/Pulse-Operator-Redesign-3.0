import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";

const base = "http://127.0.0.1:4173";
const evidence = ".codex/runs/teacher-trial/desktop";
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === "win32" && !existsSync(chromium.executablePath())
    ? { channel: "msedge" } : {}),
});
const errors = [];
const checks = [];
const dimensions = [];
const context = await browser.newContext({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
const p = await context.newPage();
p.setDefaultTimeout(5000);
p.on("pageerror", e => errors.push(e.message));
p.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
await p.route("**/*", route => {
  const u = new URL(route.request().url());
  if (u.origin !== base || u.pathname.startsWith("/api/")) {
    errors.push("Unexpected network request");
    return route.abort();
  }
  return route.continue();
});
const button = name => p.getByRole("button", { name, exact: true });
const click = name => button(name).click();
const menu = name => p.locator("summary").filter({ hasText: name }).first().click();
const image = async name => {
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(200);
  await p.screenshot({ path: evidence + "/" + name + ".png" });
};
const slide = () => p.evaluate(() => window.__PULSE_DEMO__.readState().slide);
const writes = () => p.evaluate(() => window.__PULSE_DEMO__.requests.filter(
  r => r.method !== "GET" && r.path.endsWith("/teaching-console/control")).length);
const step = async (name, fn) => {
  try {
    await fn();
    checks.push({ name, passed: true });
    console.log("PASS", name);
  } catch (e) {
    checks.push({ name, passed: false, reason: e.message.slice(0, 500) });
    await image("failure");
    throw e;
  }
};
const phase = async name => {
  await p.locator(".studio-tools summary").click();
  await Promise.all([p.waitForEvent("load"), p.locator("#demo-phase").selectOption(name)]);
  await expect(p.locator("iframe").first()).toBeVisible();
  await expect.poll(() => p.evaluate(() => window.__PULSE_DEMO__.readState().phase)).toBe(name);
};
const visibleSlide = async index => {
  await expect(p.locator("[data-stage] iframe").first().contentFrame()
    .locator('[data-slide-id="slide-' + index + '"]')).toBeVisible();
};
const directory = p.locator("#teaching-console-directory");
const selector = p.getByLabel("选择课堂活动", {exact: true});
try {
  await p.goto(base + "/operator");
  await visibleSlide(1);
  await step("上课与备课工作台可访问性自动扫描（不含课件 iframe）", async () => {
    for (const mode of ["上课", "备课"]) {
      await click(mode);
      await visibleSlide(1);
      const audit = await new AxeBuilder({page: p})
        .include("[data-workspace]").exclude("iframe")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(audit.violations).toEqual([]);
    }
    await click("上课");
  });
  await step("课件预览与授课翻页隔离，支持带入和显式展示", async () => {
    await image("live");
    const count = await writes();
    await click("备课");
    await expect(directory).toBeVisible();
    await click("重新选择课件");
    const extra = p.getByRole("checkbox", {name:"作品展示与同伴反馈"});
    await expect(button("导入课件")).toBeVisible();
    await expect(p.getByRole("checkbox",{name:/从想法到原型/})).toBeDisabled();
    await extra.click();
    await expect(extra).toBeChecked();
    await click("完成");
    await expect(directory).toContainText("作品展示与同伴反馈");
    await visibleSlide(1);
    await click("重新选择课件");
    await extra.click();
    await expect(extra).not.toBeChecked();
    await click("完成");
    await expect(directory).not.toContainText("作品展示与同伴反馈");
    await expect(button("展示到大屏")).toHaveCount(0);
    await click("下一页");
    await visibleSlide(2);
    await p.locator("#teaching-console-search").fill("体验");
    await expect(directory.locator("ol button:visible")).toHaveCount(1);
    await click("定位当前页");
    await expect(directory.locator("ol button:visible")).toHaveCount(3);
    await directory.getByTitle("3. 让你的第一个版本可以被体验").click();
    await visibleSlide(3);
    await click("上一页");
    await expect.poll(slide).toBe(0);
    expect(await writes()).toBe(count);
    await menu("预览选项");
    await click("带此页进入上课预览");
    await visibleSlide(2);
    await expect(directory).toBeHidden();
    await menu("对照大屏");
    await expect(p.getByRole("group", {name:"授课翻页"})).toContainText("1 / 3");
    await image("compare");
    await p.keyboard.press("Escape");
    expect(await writes()).toBe(count);
    await click("展示到大屏");
    await expect.poll(slide).toBe(1);
    await visibleSlide(2);
    await p.keyboard.press("ArrowRight");
    await expect.poll(slide).toBe(2);
    await visibleSlide(3);
    await p.keyboard.press("ArrowLeft");
    await expect.poll(slide).toBe(1);
    await visibleSlide(2);
    await click("上一页");
    await visibleSlide(1);
  });
  await step("课堂入口与操作确认", async () => {
    await expect(p.getByText("课件选项", { exact:true })).toHaveCount(0);
    await click("展开目录");
    await expect(directory.locator("ol button svg:visible")).toHaveCount(3);
    await expect(directory.getByRole("button",{name:"重新加载展示课件"})).toHaveCount(0);
    await click("收起目录");
    await expect(button("重新加载展示课件")).toBeVisible();
    await menu("课堂工具");
    await expect(button("暂停学生助手")).toBeVisible();
    await expect(button("返回授课画面")).toHaveCount(0);
    await p.keyboard.press("Escape");
    await click("大屏未连接");
    await expect(p.getByRole("dialog")).toBeVisible();
    await expect(button("连接课堂大屏")).toBeVisible();
    await p.keyboard.press("Escape");
    await expect(button("大屏未连接")).toBeFocused();
    await click("签到开放 6 人");
    await expect(p.getByText("按时签到", {exact:true})).toBeVisible();
    await image("attendance");
    await click("关闭签到");
    await click("重新开放签到");
    await expect(button("关闭签到")).toBeVisible();
    await p.keyboard.press("Escape");
    await click("结束课堂");
    await expect(p.getByRole("dialog")).toContainText("冻结当前签到记录");
    await click("取消");
    await expect(p.getByRole("dialog")).toHaveCount(0);
    expect(await p.evaluate(() => window.__PULSE_DEMO__.readState().phase)).toBe("active");
  });
  await step("课堂活动弹窗保留 PPT 和当前页", async () => {
    const frame = await p.locator("[data-stage] iframe").first().elementHandle();
    const originalPage = await slide();
    await click("课堂活动");
    const dialog = p.getByRole("dialog", {name:"课堂活动"});
    await expect(dialog).toBeVisible();
    await expect(selector).toBeVisible();
    await selector.selectOption("quiz");
    await expect(dialog).toContainText("独立作答，按标准确认");
    await selector.selectOption("live_poll");
    await expect(dialog).toContainText("本堂未添加问卷 / 投票");
    await image("activity-dialog");
    await p.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await click("离场反馈");
    await expect(dialog).toContainText("本堂未添加离场反馈");
    await dialog.locator("header button").first().click();
    await expect(dialog).toBeHidden();
    expect(await frame.evaluate(el => el.isConnected)).toBe(true);
    expect(await slide()).toBe(originalPage);
    await expect(button("课堂附件")).toBeVisible();
    await phase("draft");
    await click("备课");
    await visibleSlide(1);
    await expect(p.locator('[data-teacher-panel="notes"],[data-teacher-panel="summary"],[data-teacher-panel="resources"]')).toHaveCount(0);
    await image("preparation");
    await expect(directory.getByRole("checkbox")).toHaveCount(0);
    await click("重新选择课件");
    await expect(p.getByRole("dialog",{name:"重新选择课件"})).toBeVisible();
    await image("deck-picker");
    await click("导入课件");
    await expect(p.locator("#deck-upload-heading")).toHaveText("上传课件");
    await click("取消上传");
    await click("本堂内容");
    await visibleSlide(1);
  });
  await step("备课资源入口和活动空状态", async () => {
    await click("本堂活动");
    const lesson = p.getByRole("dialog", {name:"本堂活动"});
    await expect(lesson).toBeVisible();
    await expect(selector).toHaveCount(0);
    await lesson.locator('[data-activity-id="live_poll"]').click();
    await p.keyboard.press("Escape");
    await expect(lesson).toBeHidden();
    await visibleSlide(1);
    await click("收起目录");
    await click("本堂活动");
    await lesson.locator('[data-activity-id="exit_pulse"]').click();
    await image("prepare-activity");
    await click("从问卷库添加");
    await expect(p.locator("#template-activity-kind")).toHaveValue("exit_pulse");
    await click("本堂内容");
    for (const title of ["课件库","Quiz 库","问卷库"]) {
      await menu("资源库");
      await click(title);
      await expect(p.getByRole("heading", { name: title, exact: true }).first()).toBeVisible();
      await click("本堂内容");
    }
    await click("导入中心");
    await expect(p.getByRole("heading", { name: "导入中心", exact: true })).toBeVisible();
    await click("本堂内容");
    await click("进入上课");
    await expect(button("开放签到")).toBeVisible();
    await click("开放签到");
    await expect(button("开始上课")).toBeVisible();
    await click("开始上课");
    await expect(button("结束课堂")).toBeVisible();
  });
  await step("桌面多尺寸与结束状态", async () => {
    await p.reload();
    await visibleSlide(1);
    for (const [width,height] of [[1920,1080],[1440,900],[1366,768],[1280,720],[1024,768],[960,720]]) {
      await p.setViewportSize({ width, height });
      for (const mode of ["上课","备课"]) {
        await click(mode);
        await visibleSlide(1);
        await p.waitForTimeout(150);
        const measure = await p.evaluate(() => {
          const frame = document.querySelector("[data-stage] iframe").getBoundingClientRect();
          const controls = document.querySelector('[data-preview][role="group"]').getBoundingClientRect();
          return { overflow: document.documentElement.scrollWidth - innerWidth,
            frameWidth: Math.round(frame.width), frameHeight: Math.round(frame.height),
            footerBottom: Math.round(controls.bottom), height: innerHeight };
        });
        dimensions.push({width, height, mode, ...measure});
        expect(measure.overflow).toBeLessThanOrEqual(2);
        expect(measure.footerBottom).toBeLessThanOrEqual(measure.height + 2);
        expect(measure.frameWidth).toBeGreaterThan(300);
        if (mode === "上课") {
          const panelWidths = await p.locator("[data-teacher-classroom-rail] [data-teacher-panel] > h3 > button")
            .evaluateAll(items => items.map(item => item.getBoundingClientRect().width));
          const preview = p.locator('[data-teacher-panel="preview"] h3 button');
          await preview.hover();
          const gap = await preview.evaluate(el => {
            const rail = el.closest("[data-teacher-classroom-rail]");
            return Math.abs(rail.clientWidth - el.getBoundingClientRect().width);
          });
          expect(gap).toBeLessThan(1);
          expect(panelWidths.length).toBe(3);
          expect(Math.min(...panelWidths)).toBeGreaterThan(180);
        }
        await image((mode === "备课" ? "prep-" : "class-") + width);
      }
    }
    await p.setViewportSize({width:1440,height:900});
    await click("返回上课");
    await click("结束课堂");
    await click("确认不进行离场反馈并完成课堂");
    await expect.poll(() => p.evaluate(() => window.__PULSE_DEMO__.readState().phase)).toBe("completed");
    await expect(button("查看课后记录")).toBeVisible();
    await expect(button("结束课堂")).toHaveCount(0);
    await click("查看课后记录");
    await expect(p.locator('[data-workspace="config"]')).toBeVisible();
    expect(errors).toEqual([]);
  });
  await step("待确认与已确认备课的主操作互斥（只读测试夹具）", async () => {
    await phase("draft");
    await click("备课");
    await expect(button("进入上课")).toBeVisible();
    // The project fixture always starts with confirmed revision 1. Model a later
    // unconfirmed read in this isolated test page only. Never simulate a write.
    await p.evaluate(() => {
      const mock = window.fetch.bind(window);
      window.fetch = async (request, options) => {
        const response = await mock(request, options);
        const url = new URL(request instanceof Request ? request.url : String(request), location.href);
        const method = options?.method ?? (request instanceof Request ? request.method : "GET");
        if (method === "GET" && url.pathname.endsWith("/preparation") && response.ok) {
          const data = await response.json();
          return Response.json({...data, revision: 2, confirmed_revision: null, confirmed_at: null});
        }
        return response;
      };
    });
    await expect(button("确认备课完成")).toBeEnabled({timeout: 7000});
    await expect(button("进入上课")).toHaveCount(0);
    await image("unconfirmed");
    expect(errors).toEqual([]);
  });
} finally {
  await writeFile(evidence + "/checks.json", JSON.stringify({checks, dimensions, errors}, null, 2));
  await browser.close();
}
