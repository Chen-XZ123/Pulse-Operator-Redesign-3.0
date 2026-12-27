"use client";
import type { QuizPublicQuestion } from "@classroom-tool/api-client";
import styles from "./quiz.module.css";
export type QuizLanguage = "en" | "zh-CN";
// Authored content is always text. No imported HTML, links, scripts or embedded assets execute.
export function QuizText({ text }: { text: string }) {
  return (
    <div className={styles.prose}>
      {text
        .split(/\n\s*\n/)
        .filter(Boolean)
        .map((paragraph, i) => (
          <p key={i}>
            {paragraph
              .split(/(\*\*[^*]+\*\*)/g)
              .map((part, j) =>
                part.startsWith("**") ? (
                  <strong key={j}>{part.slice(2, -2)}</strong>
                ) : (
                  part
                ),
              )}
          </p>
        ))}
    </div>
  );
}
export function QuizQuestionView({
  question,
  language,
  answer,
  onChange,
  disabled = false,
}: {
  question: QuizPublicQuestion;
  language: QuizLanguage;
  answer?: string | string[] | null;
  onChange?: (answer: string | string[]) => void;
  disabled?: boolean;
}) {
  const selected = Array.isArray(answer) ? answer : [];
  const choose = (id: string) =>
    onChange?.(
      question.type === "single_choice"
        ? [id]
        : selected.includes(id)
          ? selected.filter((x) => x !== id)
          : [...selected, id],
    );
  return (
    <div className={styles.question}>
      <QuizText text={question.body[language]} />
      {question.table_headers ? (
        <div className={styles.tableScroll}>
          <table>
            <thead>
              <tr>
                <th scope="col">{language === "en" ? "Option" : "选项"}</th>
                {question.table_headers[language].map((h, i) => (
                  <th key={i} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {question.options.map((o) => (
                <tr key={o.option_id}>
                  <th scope="row">{o.label}</th>
                  {o.cells?.[language].map((v, i) => (
                    <td key={i}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {question.type === "free_text" ? (
        onChange ? (
          <label className={styles.textAnswer}>
            {language === "en" ? "Your answer" : "你的回答"}
            <textarea
              rows={7}
              value={typeof answer === "string" ? answer : ""}
              disabled={disabled}
              onChange={(e) => onChange(e.target.value)}
            />
          </label>
        ) : null
      ) : (
        <div className={styles.options}>
          {question.options.map((o) => (
            <label
              key={o.option_id}
              className={styles.option}
              data-selected={selected.includes(o.option_id)}
            >
              {onChange ? (
                <input
                  type={
                    question.type === "single_choice" ? "radio" : "checkbox"
                  }
                  name={`quiz-${question.question_id}`}
                  checked={selected.includes(o.option_id)}
                  disabled={disabled}
                  onChange={() => choose(o.option_id)}
                />
              ) : null}
              <b>{o.label}</b>
              <span>
                {question.table_headers
                  ? o.cells?.[language].join(" · ")
                  : o.text[language]}
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
