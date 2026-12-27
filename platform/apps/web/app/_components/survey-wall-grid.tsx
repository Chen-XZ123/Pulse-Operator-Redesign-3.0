"use client";

import type { SurveyWall } from "@classroom-tool/api-client";
import { useI18n } from "./i18n";
import styles from "./survey-wall.module.css";

export type WallResultQuestion = {
  readonly question_id: string;
  readonly prompt: string;
  readonly type: string;
  readonly options: readonly {
    readonly option_id: string;
    readonly label: string;
  }[];
  readonly responses: Readonly<Record<string, number>>;
  readonly rankings?: Readonly<Record<string, readonly number[]>>;
};

export function SurveyWallGrid({
  questions,
  wall,
  compact = false,
  resultsVisible = true,
  onHide,
}: {
  readonly questions: readonly WallResultQuestion[];
  readonly wall?: SurveyWall | undefined;
  readonly compact?: boolean;
  readonly resultsVisible?: boolean;
  readonly onHide?: ((cardId: string) => void) | undefined;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const Heading = compact ? "h4" : "h2";
  const focused = resultsVisible ? wall?.focused_question_id : null;
  const visible = focused
    ? questions.filter((question) => question.question_id === focused)
    : questions;
  return (
    <div
      className={`${styles.grid} ${compact ? styles.compact : ""}`}
      data-question-count={visible.length}
      data-focused={Boolean(focused)}
      data-survey-phase={resultsVisible ? "results" : "questions"}
      data-survey-wall="true"
    >
      {visible.map((question) => {
        const index = questions.findIndex(
          (item) => item.question_id === question.question_id,
        );
        const page = wall?.questions.find(
          (item) => item.question_id === question.question_id,
        );
        return (
          <section
            className={styles.panel}
            key={question.question_id}
            data-question-id={question.question_id}
            data-question-type={question.type}
          >
            <header className={styles.questionHeader}>
              <span className={styles.number}>
                {String(index + 1).padStart(2, "0")}
              </span>
              <Heading>{question.prompt}</Heading>
            </header>
            {!resultsVisible ? (
              question.options.length ? (
                <ul className={styles.promptOptions}>
                  {question.options.map((option) => (
                    <li key={option.option_id}>{option.label}</li>
                  ))}
                </ul>
              ) : (
                <p className={styles.empty}>
                  {question.type === "free_text"
                    ? zh
                      ? "请在自己的设备上填写回答"
                      : "Write your answer on your device"
                    : zh
                      ? "请在自己的设备上作答"
                      : "Answer on your device"}
                </p>
              )
            ) : question.type === "free_text" ? (
              <>
                <div
                  className={styles.cards}
                  data-card-count={page?.cards.length ?? 0}
                >
                  {page?.cards.length ? (
                    page.cards.map((card) => (
                      <article
                        className={styles.card}
                        key={`${card.card_id}:${card.part}`}
                        data-card-id={card.card_id}
                      >
                        <p>{card.text.trim()}</p>
                        <div className={styles.cardFooter}>
                          {card.parts > 1 ? (
                            <span>
                              {zh ? "续页" : "Part"} {card.part}/{card.parts}
                            </span>
                          ) : null}
                          {onHide ? (
                            <button
                              onClick={() => onHide(card.card_id)}
                              type="button"
                            >
                              {zh ? "从大屏隐藏" : "Hide from display"}
                            </button>
                          ) : null}
                        </div>
                      </article>
                    ))
                  ) : (
                    <p className={styles.empty}>
                      {wall
                        ? zh
                          ? "等待下一页回答…"
                          : "Waiting for the next page of answers…"
                        : zh
                          ? "文字回答仅在教师端查看"
                          : "Text responses are available to the teacher"}
                    </p>
                  )}
                </div>
                <footer className={styles.panelFooter}>
                  <span>
                    {question.responses.answered ?? 0}{" "}
                    {zh ? "份回答" : "answers"}
                  </span>
                  {page ? (
                    <span>
                      {zh ? "第" : "Page"} {page.page} / {page.page_count}{" "}
                      {zh ? "页" : ""}
                    </span>
                  ) : null}
                </footer>
              </>
            ) : (
              <QuestionBars question={question} />
            )}
          </section>
        );
      })}
    </div>
  );
}

function QuestionBars({ question }: { readonly question: WallResultQuestion }) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const rows = question.options.length
    ? question.options.map((option) => ({
        key: option.option_id,
        label: option.label,
        count: question.responses[option.option_id] ?? 0,
      }))
    : Object.entries(question.responses).map(([key, count]) => ({
        key,
        label: key,
        count,
      }));
  const maximum = Math.max(1, ...rows.map((row) => row.count));
  if (question.type === "ranking")
    return (
      <div className={styles.bars}>
        {question.options.map((option) => (
          <div className={styles.ranking} key={option.option_id}>
            <strong>{option.label}</strong>
            <div>
              {(question.rankings?.[option.option_id] ?? []).map(
                (count, index) => (
                  <span key={index}>
                    {zh ? `第${index + 1}名` : `#${index + 1}`}: <b>{count}</b>
                  </span>
                ),
              )}
            </div>
          </div>
        ))}
      </div>
    );
  return (
    <div className={styles.bars}>
      {rows.map((row) => (
        <div className={styles.barRow} key={row.key}>
          <div className={styles.barLabel}>
            <span>{row.label}</span>
            <strong>{row.count}</strong>
          </div>
          <div className={styles.barTrack} aria-hidden="true">
            <div
              className={styles.barFill}
              style={{ width: `${(row.count / maximum) * 100}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
