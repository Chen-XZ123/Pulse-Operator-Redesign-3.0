"use client";
import { useEffect, useRef } from "react";
import { useI18n } from "../../_components/i18n";
import { Button } from "../../_components/ui";
import { QuizMarkdown } from "../quiz-markdown";
import type { Item } from "./client";
import { title } from "./client";
import styles from "./import-center.module.css";
export function QuizPreview({
  item,
  onClose,
}: {
  item: Item;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(
    typeof document !== "undefined"
      ? (document.activeElement as HTMLElement)
      : null,
  );
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const preview = item.preview;
  if (!preview) return null;
  return (
    <dialog
      ref={dialog}
      className={styles.preview}
      aria-labelledby="import-preview-title"
      onClose={() => {
        onClose();
        requestAnimationFrame(() => opener.current?.focus());
      }}
    >
      <header>
        <h2 id="import-preview-title">{title(item, locale)}</h2>
        <Button variant="secondary" onClick={() => dialog.current?.close()}>
          {zh ? "关闭预览" : "Close preview"}
        </Button>
      </header>
      <p>
        {zh ? "交付包材料预览" : "Delivery package preview"} ·{" "}
        {preview.timing.totalSeconds}
        {zh ? " 秒" : " seconds"}
      </p>
      {preview.definition.instructions ? (
        <QuizMarkdown text={preview.definition.instructions[locale]} />
      ) : null}
      {preview.definition.questions.map((q, index) => (
        <article className={styles.item} key={q.id}>
          <h3>
            {zh ? `第 ${index + 1} 题` : `Question ${index + 1}`} ·{" "}
            {q.type === "single_choice"
              ? zh
                ? "单选题"
                : "Single choice"
              : q.type === "multiple_choice"
                ? zh
                  ? "多选题"
                  : "Multiple choice"
                : zh
                  ? "简答题"
                  : "Short answer"}{" "}
            · {q.points}
            {zh ? " 分" : " points"}
          </h3>
          <p>
            {preview.timing.questionSeconds[q.id]}
            {zh ? " 秒" : " seconds"}
          </p>
          <QuizMarkdown text={q.body[locale]} />
          {q.tableHeaders ? (
            <div className={styles.table}>
              <table>
                <thead>
                  <tr>
                    <th>{zh ? "选项" : "Option"}</th>
                    {q.tableHeaders[locale].map((v, i) => (
                      <th key={i}>
                        <QuizMarkdown text={v} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {q.options.map((o) => (
                    <tr key={o.id}>
                      <th>{o.id}</th>
                      {o.cells?.[locale].map((v, i) => (
                        <td key={i}>
                          <QuizMarkdown text={v} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <ul>
              {q.options.map((o) => (
                <li key={o.id}>
                  <b>{o.id}</b>
                  <QuizMarkdown text={o.text[locale]} />
                </li>
              ))}
            </ul>
          )}
          <details>
            <summary>
              {zh
                ? "答案与评分标准 · 仅教师可见"
                : "Answers & assessment · Teacher only"}
            </summary>
            <p>{q.correctOptions.join(", ")}</p>
            <QuizMarkdown text={q.explanation} />
            <QuizMarkdown text={q.assessment} />
          </details>
        </article>
      ))}
    </dialog>
  );
}
