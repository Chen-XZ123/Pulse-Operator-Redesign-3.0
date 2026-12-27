"use client";
import type { QuizDisplaySnapshot } from "@classroom-tool/api-client";
import { useI18n } from "../i18n";
import { ServerDeadline } from "../server-deadline";
import { QuizQuestionView, QuizText } from "./question";
import styles from "./quiz.module.css";
export function QuizDisplay({
  snapshot: s,
}: {
  snapshot: QuizDisplaySnapshot;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const q = s.questions.find((q) => q.question_id === s.focused_question_id),
    result = s.results.find((r) => r.question_id === s.focused_question_id);
  return (
    <section className={styles.display} aria-label="Quiz">
      <header className={styles.header}>
        <div>
          <small>
            QUIZ ·{" "}
            {s.published_at
              ? zh
                ? "结果"
                : "RESULTS"
              : zh
                ? "独立作答"
                : "LEARNING CHECK"}
          </small>
          <h2>{s.title[locale]}</h2>
        </div>
        <strong>
          {s.submitted_count}/{s.started_count} {zh ? "已提交" : "submitted"}
        </strong>
      </header>
      {!s.published_at ? (
        <>
          <h3>
            {s.state === "ready"
              ? zh
                ? "等待老师开始"
                : "Waiting to begin"
              : s.state === "running"
                ? zh
                  ? "请在自己的设备上独立作答"
                  : "Work independently on your device"
                : zh
                  ? "考试已结束，等待老师公布"
                  : "Ended · waiting for results"}
          </h3>
          <ServerDeadline
            closesAt={s.deadline}
            serverTime={s.server_time}
            open={s.state === "running"}
          />
        </>
      ) : q ? (
        <>
          <QuizQuestionView question={q} language={locale} />
          {q.explanation ? <QuizText text={q.explanation} /> : null}
          {q.type === "free_text" ? (
            <p>
              {zh
                ? "简答题由老师按评分标准确认。个人回答与分数仅本人和老师可见。"
                : "Short answers are reviewed by the teacher. Answers and scores are visible only to the student and teacher."}
            </p>
          ) : (
            q.options.map((o) => (
              <div key={o.option_id} className={styles.bar}>
                <b>{o.label}</b>
                <span
                  style={{
                    width: `${(100 * (result?.responses[o.option_id] ?? 0)) / Math.max(1, result?.answer_count ?? 0)}%`,
                  }}
                />
                <strong>{result?.responses[o.option_id] ?? 0}</strong>
                {q.correct_options?.includes(o.option_id) ? (
                  <small>{zh ? "正确答案" : "Correct"}</small>
                ) : null}
              </div>
            ))
          )}
        </>
      ) : (
        <>
          <h3>{zh ? "题目总览" : "Question overview"}</h3>
          <div className={styles.grid}>
            {s.questions.map((q, i) => (
              <article className={styles.card} key={q.question_id}>
                <small>
                  {i + 1} · {q.max_points} {zh ? "分" : "points"}
                </small>
                <QuizText
                  text={q.body[locale].split(/\n\s*\n/)[0] ?? q.body[locale]}
                />
                <p>
                  {s.results.find((r) => r.question_id === q.question_id)
                    ?.answer_count ?? 0}{" "}
                  {zh ? "人作答" : "answered"}
                </p>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
