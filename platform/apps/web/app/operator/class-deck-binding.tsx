"use client";

import { useEffect, useState } from "react";
import { useClassroomDeckReferences } from "../_components/classroom-materials-client";
import { readOwnedQuiz } from "../../lib/quiz/client";
import { type ClassSessionView } from "@classroom-tool/api-client";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import {
  loadCourseDecks,
  deckFailure,
  readPendingBinding,
  type CourseDeckSummary,
} from "./course-deck-client";
import styles from "./course-deck.module.css";

export function CourseDeckSelect({
  courseId,
  disabled,
}: {
  courseId: string;
  disabled: boolean;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const [decks, setDecks] = useState<CourseDeckSummary[]>();
  const [error, setError] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setDecks(undefined);
    setError(false);
    if (courseId)
      void loadCourseDecks(courseId, abort.signal)
        .then((result) => {
          if (!abort.signal.aborted) setDecks(result.decks);
        })
        .catch(() => {
          if (!abort.signal.aborted) setError(true);
        });
    return () => abort.abort();
  }, [courseId, retry]);
  return (
    <label>
      {zh ? "课程课件（可暂不选择）" : "Course deck (optional)"}
      <select
        aria-label={zh ? "课程课件（可暂不选择）" : "Course deck (optional)"}
        key={courseId}
        name="course-deck"
        disabled={disabled || !decks}
        defaultValue=""
      >
        <option value="">{zh ? "暂不选课件" : "No deck yet"}</option>
        {decks
          ?.filter((d) => !d.archived)
          .map((d) => (
            <option key={d.deck_id} value={d.deck_id}>
              {d.title}
            </option>
          ))}
      </select>
      {error ? (
        <>
          <span role="status">
            {zh
              ? "课件库读取失败，可先创建课堂后再选择。"
              : "Library unavailable. You can create the class and select a deck later."}
          </span>
          <Button
            type="button"
            variant="quiet"
            onClick={() => setRetry((n) => n + 1)}
          >
            {zh ? "重试课件列表" : "Retry deck list"}
          </Button>
        </>
      ) : null}
    </label>
  );
}

export function ClassDeckBinding({
  accountId,
  courseId,
  session,
  onChanged,
  onSelect,
  readOnly = false,
  disabled = false,
  onPreview,
}: {
  accountId: string;
  courseId: string;
  session: ClassSessionView;
  onChanged: () => Promise<void>;
  onSelect?: (deckId: string | null, recovering?: boolean) => Promise<void>;
  readOnly?: boolean;
  disabled?: boolean;
  onPreview?: () => void;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const [decks, setDecks] = useState<CourseDeckSummary[]>();
  const [listError, setListError] = useState("");
  const [listRetry, setListRetry] = useState(0),
    [legacyBusy, setLegacyBusy] = useState(false);
  const legacyPending = readPendingBinding(
    accountId,
    courseId,
    session.class_session_id,
  );
  const references = useClassroomDeckReferences(
    accountId,
    courseId,
    session.class_session_id,
    session.version,
    onChanged,
  );
  const editable =
    !readOnly && session.state !== "completed";
  const liveDeck = session.state === "active" ? references.data?.current_deck_id : null;
  useEffect(() => {
    const abort = new AbortController();
    setDecks(undefined);
    setListError("");
    void readOwnedQuiz(accountId, abort.signal, (options) =>
      loadCourseDecks(courseId, options.signal),
    )
      .then((result) => {
        if (!abort.signal.aborted) setDecks(result.decks);
      })
      .catch((failure) => {
        if (!abort.signal.aborted) setListError(deckFailure(failure, zh));
      });
    return () => abort.abort();
  }, [
    accountId,
    courseId,
    session.class_session_id,
    session.version,
    listRetry,
    zh,
  ]);
  const selected = references.data?.deck_ids ?? [];
  return (
    <section
      className={styles.binding}
      aria-label={zh ? "课堂课件" : "Class decks"}
    >
      {editable ? (
        <fieldset
          disabled={
            disabled ||
            legacyBusy ||
            !!legacyPending ||
            references.busy ||
            !!references.pending ||
            !references.data ||
            !decks
          }
        >
          <legend>
            {zh
              ? "本节课课件（可多选整份课件）"
              : "Class decks (select complete decks)"}
          </legend>
          {!decks ? (
            <p role="status">{zh ? "正在读取课件…" : "Loading decks…"}</p>
          ) : (
            decks
              .filter(
                (deck) => !deck.archived || selected.includes(deck.deck_id),
              )
              .map((deck) => (
                <label
                  key={deck.deck_id}
                  style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <input
                    type="checkbox"
                    disabled={liveDeck === deck.deck_id}
                    checked={selected.includes(deck.deck_id)}
                    onChange={(event) =>
                      void references.save(
                        event.target.checked
                          ? [...selected, deck.deck_id]
                          : selected.filter((id) => id !== deck.deck_id),
                      )
                    }
                  />
                  {deck.title}
                  {liveDeck === deck.deck_id && (zh ? "（当前授课）" : " (Live)")}
                  {deck.archived
                    ? zh
                      ? "（已归档，已有引用）"
                      : " (archived, existing reference)"
                    : ""}
                </label>
              ))
          )}
          {decks?.length === 0 && (
            <p>
              {zh
                ? "课件库尚无课件，请先上传。"
                : "Upload a deck to the library first."}
            </p>
          )}
        </fieldset>
      ) : (
        <p>
          {zh ? "本堂课件：" : "Class decks: "}
          {references.data
            ? selected.length
              ? selected
                  .map(
                    (id) =>
                      decks?.find((deck) => deck.deck_id === id)?.title ?? "…",
                  )
                  .join("、")
              : zh
                ? "未关联课件"
                : "No deck"
            : "…"}
        </p>
      )}
      {readOnly && selected.length > 0 && onPreview && (
        <Button variant="secondary" onClick={onPreview}>
          {zh ? "预览课件" : "Preview decks"}
        </Button>
      )}
      {!readOnly && (
        <p className={styles.version}>
          {session.state === "active"
            ? zh
              ? "勾选其他课件后，可在目录中预览。切换授课课件后可移除原课件。"
              : "Select another deck to preview it. Switch the live deck before removing it."
            : session.state === "completed"
              ? zh
                ? "已结束课堂保留课件引用，正文跟随库内最新版。"
                : "Completed classes retain their deck references and follow library updates."
              : zh
                ? "多选整份课件加入本节课，取消勾选可移除。"
                : "Select complete decks for this class; clear a selection to remove it."}
        </p>
      )}
      {legacyPending && (
        <Notice tone="warning">
          {zh
            ? "原单课件选择尚未确认，请先恢复原操作。"
            : "An earlier deck selection is unconfirmed. Recover it first."}
          <Button
            disabled={disabled || legacyBusy || !onSelect}
            onClick={() => {
              if (!onSelect) return;
              setLegacyBusy(true);
              setListError("");
              void onSelect(legacyPending.deckId, true)
                .then(onChanged)
                .catch((failure) => setListError(deckFailure(failure, zh)))
                .finally(() => {
                  setLegacyBusy(false);
                  setListRetry((value) => value + 1);
                  references.retry();
                });
            }}
          >
            {zh ? "重试原选择" : "Retry original selection"}
          </Button>
        </Notice>
      )}
      {references.pending && (
        <Notice tone="warning">
          {zh ? "课件选择尚未确认。" : "Deck selection is unconfirmed."}
          <Button
            disabled={references.busy}
            onClick={() => void references.save([], true)}
          >
            {zh ? "重试原选择" : "Retry original selection"}
          </Button>
        </Notice>
      )}
      {(references.error || listError) && (
        <Notice tone="error">
          {references.error || listError}
          <Button
            onClick={() => {
              references.retry();
              setListRetry((value) => value + 1);
            }}
          >
            {zh ? "重新读取" : "Reload"}
          </Button>
        </Notice>
      )}
    </section>
  );
}

export function ClassroomSummary({
  summary,
  loading,
}: {
  summary: string | undefined;
  loading: boolean;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  return (
    <details className={styles.summary}>
      <summary>
        {zh ? "中文摘要 · 师生可见" : "Chinese summary · Shared with students"}
      </summary>
      <p>
        {loading
          ? zh
            ? "正在读取…"
            : "Loading…"
          : summary ||
            (zh
              ? "本页暂无中文摘要，可在课件库备课中补写。"
              : "No summary for this page. Add it in library preparation.")}
      </p>
    </details>
  );
}
