import { chromium, expect } from "@playwright/test";
import { existsSync } from "node:fs";

const base = "http://127.0.0.1:4173";
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === "win32" && !existsSync(chromium.executablePath())
    ? { channel: "msedge" } : {}),
});
const context = await browser.newContext({ locale: "zh-CN", viewport: { width: 1600, height: 960 } });
const page = await context.newPage();
page.setDefaultTimeout(7000);
const errors = [];
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
await context.route("**/*", route => {
  const url = new URL(route.request().url());
  if (url.origin !== base || url.pathname.startsWith("/api/")) {
    errors.push("Unexpected network request");
    return route.abort();
  }
  return route.continue();
});
const button = name => page.getByRole("button", { name, exact: true });
const click = name => button(name).click();
const confirm = () => page.getByRole("dialog").getByRole("button", { name: "确认", exact: true }).click();
const quiz = page.getByLabel("Quiz teacher");
const quizButton = name => quiz.getByRole("button", { name, exact: true });

try {
  await page.goto(base + "/operator");
  await click("课堂配置");
  await page.getByRole("button", { name: /创建新的课堂/ }).click();
  await page.locator("input[name=week]").fill("1");
  await page.locator("input[name=session-title]").fill("合成测验课堂");
  await click("创建课堂");
  await page.locator("summary").filter({ hasText: "资源库" }).first().click();
  await click("Quiz 库");
  await click("添加到课堂");
  await expect(button("再添加一份")).toBeVisible();
  await click("本堂内容");
  // The library must update the preparation state without requiring a reload.
  await expect(page.getByText("待确认备课", { exact: true })).toBeVisible();
  await click("确认备课完成");
  await click("进入上课");
  await click("开放签到");
  await click("开始上课");
  await expect(button("结束课堂")).toBeVisible();
  await click("课堂活动");
  await page.getByLabel("选择课堂活动", { exact: true }).selectOption("quiz");
  await click("统一开始考试");
  await confirm();
  await expect(button("结束考试")).toBeVisible();
  await quizButton("展示到大屏").click();
  await click("结束考试");
  await confirm();
  await expect(button("公布结果")).toBeVisible();

  const review = quiz.locator("article").filter({ hasText: "演示同学 A · Q2" });
  const marks = review.getByRole("radio", { name: "1 分" });
  await marks.first().check();
  await marks.last().check();
  await review.getByRole("button", { name: "确认评分" }).click();
  await expect(review.getByRole("button", { name: "确认修改" })).toBeVisible();
  await click("公布结果");
  await confirm();
  await expect(quiz.getByText("结果已公布", { exact: true })).toBeVisible();
  await quizButton("下一页").click();
  await expect(quizButton("上一页")).toBeEnabled();
  await quizButton("展示到大屏").click();
  await expect.poll(() => page.evaluate(() => {
    const { requests, readState } = window.__PULSE_DEMO__;
    const trial = readState().trial;
    const lesson = trial.lessons.find(item => item.title === "合成测验课堂");
    const exam = trial.quizzes.quizStore.exams.find(item => item.class_session_id === lesson.id);
    return {
      state: exam.state, published: !!exam.published_at, focused: exam.focused_question_id,
      score: exam.attempts[0].answers[1].score, display: lesson.mode, activity: lesson.kind,
      failed: requests.filter(r => r.method !== "GET" && r.status >= 400),
    };
  })).toEqual({ state: "ended", published: true, focused: "Q1", score: 2, display: "results", activity: "quiz", failed: [] });
  expect(errors).toEqual([]);
  console.log("PASS 新建课堂 → 从 Quiz 库添加 → 确认备课 → 上课 → 开考并展示 → 结束 → 评分 → 公布结果与翻页");
} finally {
  await browser.close();
}
