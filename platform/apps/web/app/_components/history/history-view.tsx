"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import * as api from "@classroom-tool/api-client";
import { readOwnedQuiz } from "../../../lib/quiz/client";
import { subscribeSessionBoundary } from "../auth/session-boundary";
import { subscribeAnonymousInvalidation } from "../../../lib/anonymous/session-vault";
import {
  deckLanguageContent,
  deckLanguages,
  deckLanguageLabel,
} from "../../../lib/teaching-console/deck-language";
import { ClassroomMaterialsEntry } from "../classroom-materials";
import { LearningSlideStage } from "../../student/learning-slide-stage";
import { useI18n } from "../i18n";
import { Button, Notice } from "../ui";
import styles from "./history.module.css";
import { PageHelper } from "../../student/page-helper";
import { usePageHelper } from "../../student/use-page-helper";
import { useStudentAssistantPolicy } from "../../../lib/assistant-policy/use-student-policy";
import { useSessionWriteLease } from "../auth/use-write-lease";

/** Reuse only identical public resources within this mounted history read scope. */
function retainUnchangedDecks(
  previous: api.HistoryContent | undefined,
  next: api.HistoryContent,
): api.HistoryContent {
  if (!previous || previous.history_id !== next.history_id) return next;
  return {
    ...next,
    items: next.items.map((item) => {
      if (item.kind !== "deck" || !item.deck) return item;
      const old = previous.items.find(
        (candidate) =>
          candidate.item_id === item.item_id && candidate.kind === "deck",
      )?.deck;
      return old &&
        old.deck_id === item.deck.deck_id &&
        old.version_id === item.deck.version_id &&
        JSON.stringify(old) === JSON.stringify(item.deck)
        ? { ...item, deck: old }
        : item;
    }),
  };
}

export function HistoryView({
  accountId,
  courseId,
  historyId,
  teacher = false,
}: {
  accountId: string;
  courseId: string;
  historyId: string;
  teacher?: boolean;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const [data, setData] = useState<api.HistoryContent>(),
    [error, setError] = useState(false),
    [retry, setRetry] = useState(0),
    [tab, setTab] = useState("deck");
  useEffect(() => {
    const controller = new AbortController();
    let reading = false;
    let previous: api.HistoryContent | undefined;
    const clear = () => {
      controller.abort();
      previous = undefined;
      setData(undefined);
    };
    const remove = subscribeSessionBoundary(clear),
      cross = subscribeAnonymousInvalidation(clear);
    setData(undefined);
    const refresh = async () => {
      if (reading || controller.signal.aborted) return;
      reading = true;
      try {
        const next = await readOwnedQuiz(accountId, controller.signal, (opts) =>
          api.getHistoryContent(courseId, historyId, teacher, opts),
        );
        if (!controller.signal.aborted) {
          previous = retainUnchangedDecks(previous, next);
          setData(previous);
          setError(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          previous = undefined;
          setData(undefined);
          setError(true);
        }
      } finally {
        reading = false;
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => {
      clearInterval(timer);
      controller.abort();
      remove();
      cross();
    };
  }, [accountId, courseId, historyId, teacher, retry]);
  if (error)
    return (
      <Notice>
        {zh
          ? "当前内容不可读取，可能已撤回、归档或权限已改变。"
          : "Content is unavailable or access has changed."}
        <Button onClick={() => setRetry((x) => x + 1)}>
          {zh ? "重试" : "Retry"}
        </Button>
      </Notice>
    );
  if (!data)
    return (
      <p role="status">{zh ? "正在读取历史课堂…" : "Loading classroom…"}</p>
    );
  const items = data.items.filter((i) =>
    tab === "answers" ? i.kind !== "deck" : i.kind === tab,
  );
  return (
    <section className={styles.workspace} data-history-revision={data.revision}>
      {teacher ? (
        <Notice>
          {data.archived
            ? "已归档，学生不可见。"
            : data.published
              ? "已发布的学生视图。"
              : "教师预览：当前待发布，学生尚不可见。"}
          {!data.manual
            ? " 此预览不模拟具体学生身份；本人作答由学生登录后读取。"
            : ""}
        </Notice>
      ) : null}
      <h2>{data.title}</h2>
      <nav
        className={styles.tabs}
        aria-label={zh ? "课堂回顾" : "Class review"}
      >
        {[
          ["deck", zh ? "课件" : "Slides"],
          ["survey", "Survey"],
          ["quiz", "Quiz"],
          ...(!data.manual ? [["answers", zh ? "回答记录" : "Responses"]] : []),
        ].map(([id, label]) => (
          <Button
            variant="secondary"
            key={id}
            aria-pressed={tab === id}
            onClick={() => setTab(id!)}
          >
            {label}
          </Button>
        ))}
        {!data.manual && (
          <ClassroomMaterialsEntry
            source={{
              kind: "history",
              accountId,
              courseId,
              historyId,
              teacher,
            }}
          />
        )}
      </nav>
      {items.length ? (
        items.map((item) => (
          <section key={item.item_id} className={styles.panel}>
            {item.kind === "deck" && item.deck ? (
              <HistoryDeck
                accountId={accountId}
                courseId={courseId}
                historyId={historyId}
                teacher={teacher}
                helperEnabled={data.helper_enabled}
                authorityRevision={`${data.revision}:${item.item_id}`}
                deck={item.deck}
              />
            ) : (
              <>
                <h3>
                  {item.kind === "quiz"
                    ? item.definition?.title[locale]
                    : item.title}
                </h3>
                {item.kind === "quiz"
                  ? item.definition?.questions.map((q) => (
                      <div className={styles.question} key={q.id}>
                        <strong>{q.body[locale]}</strong>
                        {q.options.map((o) => (
                          <p key={o.id}>
                            {o.id} · {o.text[locale]}
                          </p>
                        ))}
                        {q.correctOptions ? (
                          <Notice>
                            {zh ? "标准答案" : "Answer"}：
                            {q.correctOptions.join("、")}
                            <p>{q.explanation}</p>
                            <p>{q.assessment}</p>
                            <Scoring value={q.scoring} />
                          </Notice>
                        ) : null}
                      </div>
                    ))
                  : item.questions?.map((q) => (
                      <div className={styles.question} key={q.questionId}>
                        <strong>{q.prompt}</strong>
                        {q.options?.map((o) => (
                          <p key={o.optionId}>{o.label}</p>
                        ))}
                      </div>
                    ))}
                {tab === "answers" ? (
                  <>
                    <h4>{zh ? "本人作答" : "My responses"}</h4>
                    {item.anonymous ? (
                      <p>
                        {zh
                          ? "匿名问卷不按账号找回本人作答。"
                          : "Anonymous responses cannot be retrieved by account."}
                      </p>
                    ) : item.own_answers?.length ? (
                      item.own_answers.map((a, n) => (
                        <Answer key={n} value={a} item={item} locale={locale} />
                      ))
                    ) : (
                      <p>{zh ? "暂无本人作答记录。" : "No own response."}</p>
                    )}
                    {item.others_visible ? (
                      <>
                        <h4>
                          {zh
                            ? "其他人的回答 · 匿名"
                            : "Other responses · anonymous"}
                        </h4>
                        {item.other_answers?.length ? (
                          item.other_answers.map((a, n) => (
                            <Answer
                              key={n}
                              value={a}
                              item={item}
                              locale={locale}
                            />
                          ))
                        ) : (
                          <p>
                            {zh
                              ? "暂无可展示的回答。"
                              : "No responses to show."}
                          </p>
                        )}
                      </>
                    ) : null}
                  </>
                ) : null}
              </>
            )}
          </section>
        ))
      ) : (
        <p className={styles.empty}>
          {zh ? "本课堂未开放此类内容。" : "This content is not available."}
        </p>
      )}
      {data.manual ? (
        <p className={styles.meta}>
          {zh
            ? "只读课堂，不接受作答、不展示回答记录。"
            : "Read-only classroom. No submissions or response records."}
        </p>
      ) : null}
    </section>
  );
}
function Answer({
  value,
  item,
  locale,
}: {
  value: Record<string, unknown>;
  item: api.HistoryContent["items"][number];
  locale: "en" | "zh-CN";
}) {
  return (
    <dl className={styles.answer}>
      {Object.entries(value).map(([id, a]) => {
        const q = item.questions?.find((q) => q.questionId === id),
          quiz = item.definition?.questions.find((q) => q.id === id);
        const label = (v: unknown) =>
          q?.options?.find((o) => o.optionId === v)?.label ??
          quiz?.options.find((o) => o.id === v)?.text[locale] ??
          String(v ?? "");
        return (
          <div key={id}>
            <dt>{q?.prompt ?? quiz?.body[locale] ?? id}</dt>
            <dd>{Array.isArray(a) ? a.map(label).join("、") : label(a)}</dd>
          </div>
        );
      })}
    </dl>
  );
}
function HistoryDeck({
  accountId,
  courseId,
  historyId,
  teacher,
  helperEnabled,
  authorityRevision,
  deck,
}: {
  accountId: string;
  courseId: string;
  historyId: string;
  teacher: boolean;
  helperEnabled: boolean;
  authorityRevision: string;
  deck: api.CourseDeckPublic;
}) {
  const { locale } = useI18n();
  const [language, setLanguage] = useState<api.DeckLanguage>(
      deck.primary_language ?? "zh-CN",
    ),
    [page, setPage] = useState(0);
  const chosen = deckLanguageContent(deck, language),
    slides = chosen.package.slides,
    slide = slides[Math.min(page, slides.length - 1)];
  const lease = useSessionWriteLease();
  const policy = useStudentAssistantPolicy({
    accountId: teacher || !helperEnabled ? "" : accountId,
    courseId,
    context: `history-helper:${historyId}`,
  });
  const pageKey = chosen.pages.find((p) => p.slide_id === slide?.id)?.page_key;
  const helperContext =
    !teacher && helperEnabled && slide && pageKey
      ? {
          accountId,
          courseId,
          historyId,
          deckId: deck.deck_id,
          versionId: deck.version_id,
          slideId: slide.id,
          pageKey,
          language,
          title: chosen.package.title,
          pageNumber: Math.min(page + 1, slides.length),
          authorityRevision,
        }
      : undefined;
  const helper = usePageHelper({
    context: helperContext,
    policy,
    visible: !teacher && helperEnabled,
    lease,
  });
  const state = useMemo<api.TeachingConsolePublicState>(
    () => ({
      class_session_id: historyId,
      revision: page + 1,
      mode: "slides",
      deck_id: deck.deck_id,
      deck: {
        deck_id: deck.deck_id,
        package: chosen.package,
        language,
        slide_id: slide?.id ?? "",
        step: slide?.steps ?? 0,
      },
      activity: null,
      activity_id: null,
      activity_kind: null,
    }),
    [historyId, page, deck.deck_id, chosen.package, language, slide],
  );
  const loader = useCallback(
    async (
      _deck: string,
      asset: string,
      signal: AbortSignal,
      onProgress: () => void,
    ) => {
      const bytes = await readOwnedQuiz(accountId, signal, (opts) =>
        api.getHistoryAsset(
          courseId,
          historyId,
          deck.version_id,
          asset,
          teacher,
          { ...opts, onProgress },
        ),
      );
      const mime =
        chosen.package.version === 2
          ? chosen.package.assets.find((a) => a.id === asset)?.media_type
          : undefined;
      return new Blob([bytes], { type: mime ?? "application/octet-stream" });
    },
    [accountId, courseId, historyId, deck.version_id, teacher, chosen.package],
  );
  return (
    <>
      {!teacher && !helperEnabled ? (
        <Notice>
          {locale === "zh-CN"
            ? "教师未在此历史课堂开放 AI Helper。你可以继续阅读课件。"
            : "The teacher has disabled AI Helper for this classroom history. You can continue reading the slides."}
        </Notice>
      ) : null}
      {helperContext ? (
        <PageHelper helper={helper} context={helperContext} policy={policy} />
      ) : null}
      <div className={styles.row}>
        <h3>{chosen.package.title}</h3>
        <select
          aria-label="课件语言"
          value={language}
          onChange={(e) => {
            setLanguage(e.target.value as api.DeckLanguage);
            setPage(0);
          }}
        >
          {deckLanguages(deck).map((l) => (
            <option key={l} value={l}>
              {deckLanguageLabel(l)}
            </option>
          ))}
        </select>
      </div>
      {slide ? (
        <div className={styles.stage}>
          <LearningSlideStage
            key={`${deck.version_id}:${language}`}
            state={state}
            assetLoader={loader}
          />
        </div>
      ) : null}
      <div className={styles.row}>
        <Button disabled={!page} onClick={() => setPage((p) => p - 1)}>
          上一页
        </Button>
        <span>
          {Math.min(page + 1, slides.length)} / {slides.length}
        </span>
        <Button
          disabled={page >= slides.length - 1}
          onClick={() => setPage((p) => p + 1)}
        >
          下一页
        </Button>
      </div>
    </>
  );
}

function Scoring({ value }: { value: unknown }) {
  if (!value || typeof value !== "object") return null;
  const v = value as {
    method?: string;
    criteria?: Record<string, number>;
    perCorrect?: number;
  };
  return (
    <div>
      <strong>评分标准</strong>
      {v.criteria ? (
        Object.entries(v.criteria).map(([name, points]) => (
          <p key={name}>
            {name}：{points} 分
          </p>
        ))
      ) : (
        <p>
          {v.method === "exact_option"
            ? "答案完全匹配得分"
            : v.method === "correct_options_without_wrong_options"
              ? `无错选时，每个正确选项 ${v.perCorrect ?? 0} 分`
              : "按题目评分标准评分"}
        </p>
      )}
    </div>
  );
}
