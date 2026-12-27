import { chromium, expect } from "@playwright/test";
const base = 'http://127.0.0.1:4173';
import { existsSync } from "node:fs";
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" && !existsSync(chromium.executablePath()) ? { channel: "msedge" } : {}) });
const context = await browser.newContext({ locale: "zh-CN", viewport: { width: 1650, height: 990 } });
const p = await context.newPage();
const errors = [];
p.setDefaultTimeout(7000);
p.on("pageerror", e => errors.push(e.message));
p.on("console", m => { if (m.type() === "error") errors.push(m.text().slice(0, 260)); });
await p.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin !== base || u.pathname.startsWith("/api/")) { errors.push("Unexpected network request"); return r.abort(); } return r.continue(); });
const btn = name => p.getByRole("button", { name, exact: true });
const click = name => btn(name).click();
const menu = name => p.locator("summary").filter({ hasText: name }).first().click();
try {
  await p.goto(base + "/operator");
  await click("课堂配置");
  await p.getByRole("button", { name: /创建新的课堂/ }).click();
  await p.locator('input[name=week]').fill('1');
  await p.locator('input[name=session-title]').fill('合成问卷课堂');
  await click("创建课堂");
  await menu("资源库");
  await click("问卷库");
  await click("添加到课堂");
  await p.locator("#template-activity-kind").selectOption("exit_pulse");
  await p.getByRole("button", { name: /^已被课堂使用/ }).click();
  await click("选择为 Exit Pulse");
  await click("替换模板");
  await click("本堂内容");
  await click("本堂活动");
  const prepDialog = p.getByRole("dialog", {name:"本堂活动"});
  await expect(prepDialog.locator("[data-activity-id]:visible")).toHaveCount(2);
  await prepDialog.locator("[data-activity-id]").first().click();
  await prepDialog.locator("summary").filter({hasText:"管理本堂活动"}).click();
  await p.keyboard.press("Escape");
  await expect(prepDialog).toBeHidden();
  await click("确认备课完成");
  await click("进入上课");
  await click("开放签到");
  await click("开始上课");
  await click("课堂活动");
  const select = p.getByLabel("选择课堂活动", { exact: true });
  await select.selectOption({ index: 2 });
  await click("启动并展示");
  await click("确认");
  await click("暂停收集");
  await click("恢复收集");
  await click("结束活动");
  await click("确认");
  await expect(btn("重新开放")).toBeVisible();
  await click("结果与讲解");
  await click("展示第1题结果");
  await expect.poll(() => p.evaluate(() => window.__PULSE_DEMO__.readState().trial.lessons[0].mode)).toBe("results");
  await select.selectOption({ index: 3 });
  await click("启动并展示");
  await click("确认");
  await expect(btn("结束活动")).toBeVisible();
  await expect(p.getByRole("button", { name: /签到关闭/ })).toBeVisible();
  await click("结束活动");
  await click("确认");
  await expect(btn("重新开放")).toBeVisible();
  await click("结果与讲解");
  await click("审核：允许公布汇总");
  await click("确认");
  await click("发布审核后的汇总");
  await click("确认");
  await expect(btn("发布审核后的汇总")).toBeDisabled();
  await click("展示第1题结果");
  await expect.poll(() => p.evaluate(() => window.__PULSE_DEMO__.readState().trial.lessons[0].mode)).toBe("results");

  const saved = await p.evaluate(() => {
    const { requests, readState } = window.__PULSE_DEMO__;
    const state = readState();
    const lesson = state.trial.lessons.find(x => x.title === "合成问卷课堂");
    return {
      closed: state.trial.polls.polls.instances.filter(x => x.session === lesson.id && x.state === "closed").length,
      checkIn: lesson.checkIn,
      mode: lesson.mode,
      failed: requests.filter(x => x.method !== "GET" && x.status >= 400),
    };
  });
  expect(saved).toEqual({ closed: 2, checkIn: false, mode: "results", failed: [] });
  expect(errors).toEqual([]);
  console.log("PASS 新课堂无课件 → 添加问卷与离场反馈 → 确认备课 → 开始授课 → 启动、暂停、恢复、结束、审核并展示结果");
} finally { await browser.close(); }
