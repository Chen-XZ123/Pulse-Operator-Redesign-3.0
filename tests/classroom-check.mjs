import { chromium, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
const base = "http://127.0.0.1:4173";
const evidence = ".codex/runs/teacher-trial/simulation";
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" && !existsSync(chromium.executablePath()) ? { channel: "msedge" } : {}) });
const ctx = await browser.newContext({ locale: "zh-CN", viewport: { width: 1536, height: 900 } });
const errors = [], checks = [];
ctx.on("page", page => {
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text().slice(0, 400)); });
});
await ctx.route("**/*", r => {
  const u = new URL(r.request().url());
  if (u.origin !== base || u.pathname.startsWith("/api/")) { errors.push("Unexpected network request"); return r.abort(); }
  return r.continue();
});
const p = await ctx.newPage();
p.setDefaultTimeout(8000);
const btn = name => p.getByRole("button", { name, exact: typeof name === "string" });
const c = async name => btn(name).click();
const wait = (n = 350) => p.waitForTimeout(n);
const state = () => p.evaluate(() => window.__PULSE_DEMO__.readState());
const dialog = p.getByRole("dialog");
const pass = async (name, label) => {
  await wait(230);
  await p.screenshot({ path: evidence + "/" + name + ".png" });
  checks.push(label);
  console.log("PASS", label);
};
async function create(name = '1', deck = 0) {
  await c('课堂配置'); await c(/创建新的课堂/);
  await dialog.locator('input[name=week]').fill('1'); await dialog.locator('input[name=session-title]').fill(name);
  if (deck) await dialog.locator('select[name=course-deck]').selectOption({ index: deck });
  await dialog.getByRole('button', { name: '创建课堂', exact: true }).click();
  await wait(550); await expect(dialog).toBeHidden();
}

try {
  await p.goto(base + "/operator");
  await create();
  await expect(btn("确认备课完成")).toBeDisabled();
  await expect(p.locator("#operator-class")).toHaveValue((await state()).trial.lessons[0].id);
  await pass("new", "第 1 周、标题 1、不预选课件，新建后直接进入备课");
  const one = (await state()).trial.lessons[0].id;
  await c("选择课件");
  const picker = p.getByRole("dialog", { name: /选择课件/ });
  await expect(picker.getByRole("button", {name:"导入课件"})).toBeVisible();
  await picker.getByRole("checkbox", { name: "从想法到原型", exact: true }).click();
  await c("完成");
  await expect(btn("重新选择课件")).toBeVisible();
  await c("重新选择课件");
  await expect(picker.getByRole("checkbox", { name: "从想法到原型", exact: true })).toBeChecked();
  await p.keyboard.press("Escape");
  await expect(p.locator("#teaching-console-directory")).toContainText("从想法到原型");
  await c("确认备课完成");
  await expect(btn("进入上课")).toBeEnabled();
  await create("第二堂", 2);
  await expect(p.locator("#teaching-console-directory")).toContainText("作品展示与同伴反馈");
  await p.reload();
  await expect(p.locator("#teaching-console-directory")).toContainText("作品展示与同伴反馈");
  await pass("preselected", "同一周多堂课、预选第二份课件与刷新保留");
  await p.locator("#operator-class").selectOption(one);
  await expect(p.locator("#teaching-console-directory")).toContainText("从想法到原型");
  await c("进入上课"); await c("开放签到");
  await expect(btn("开始上课")).toBeVisible();
  await c(/签到开放/);
  const [student] = await Promise.all([ctx.waitForEvent("page"), dialog.locator('a[href^="/student?"]').click()]);
  await p.keyboard.press("Escape");
  const sc = async name => student.getByRole("button", { name, exact: true }).click();
  await sc("访问码进入"); await sc("进入课堂"); await sc("确认签到");
  await expect(btn(/签到开放 1 人/)).toBeVisible();
  await student.close();
  await c("开始上课"); await expect(btn("结束课堂")).toBeVisible();
  await c(/签到开放/); await p.locator("summary").filter({ hasText: "查看签到名单" }).click();
  await btn("模拟签到").first().click(); await btn("模拟举手").first().click();
  await expect(dialog.getByText(/演示同学 B · 迟到签到/)).toBeVisible();
  await pass("attendance", "学生端跨页签到、教师逐人模拟签到及举手");
  await p.keyboard.press("Escape"); await expect(btn(/签到开放 2 人/)).toBeVisible();
  await p.locator("summary").filter({ hasText: "课堂工具" }).click();
  await c("开始计时"); await c("停止计时");
  const assistantTitle = p.getByText("学生助手", {exact:true});
  for (const label of ["暂停学生助手", "开放学生助手"]) {
    await expect(btn(label)).toBeVisible();
    const title = await assistantTitle.boundingBox();
    const action = await btn(label).boundingBox();
    expect(action.y).toBeGreaterThan(title.y + title.height);
    expect(Math.abs(action.x - title.x)).toBeLessThan(2);
    await c(label);
  }
  await expect(btn("暂停学生助手")).toBeVisible();
  await p.locator("summary").filter({ hasText: "课堂工具" }).click();
  await c(/课堂讨论/); await p.locator("textarea:visible").first().fill("合成演示课堂讨论"); await c("发送");
  await expect(p.getByText("合成演示课堂讨论", { exact: true }).first()).toBeVisible();
  await pass("discussion", "课堂计时器、助手开关、课堂讨论发送");
  await c('大屏未连接'); await c("连接课堂大屏");
  const screen = await ctx.newPage(); await screen.goto(base + await dialog.locator('a[href^="/display"]').getAttribute("href")); await p.keyboard.press("Escape");
  const frame = screen.locator('iframe').first().contentFrame();
  await expect(frame.locator('[data-slide-id="slide-1"]')).toBeVisible({ timeout: 7000 });
  await c("下一页"); await expect(frame.locator('[data-slide-id="slide-2"]')).toBeVisible({ timeout: 7500 });
  await expect(btn("大屏已同步")).toBeVisible({ timeout: 9500 }); await screen.close();
  await pass("screen", "同浏览器独立大屏同步至第二页");
  await c("结束课堂"); await c("确认不进行离场反馈并完成课堂"); await c("查看课后记录");
  await p.getByRole("checkbox", { name: /我确认因教学/ }).click(); await c("查询记录");
  await expect(p.getByText("共 6 条记录", { exact: true })).toBeVisible();
  await c("生成实名文件");
  const [file] = await Promise.all([p.waitForEvent("download"), c("下载 XLSX")]);
  expect(file.suggestedFilename()).toMatch(/\.xlsx$/);
  await pass("records", "结束课堂、查询冻结记录、导出 XLSX");
  const failed = await p.evaluate(() => window.__PULSE_DEMO__.requests.filter(x => x.method !== "GET" && x.status >= 400));
  expect(failed).toEqual([]);
  expect(errors).toEqual([]);
} catch (e) {
  await p.screenshot({ path: evidence + "/diagnostic.png" });
  console.log((await p.locator("body").innerText()).slice(-640));
  throw e;
} finally {
  await writeFile(evidence + "/checks.json", JSON.stringify({ checks, errors }, null, 2));
  await browser.close();
}
