"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type DiscussionMaterialRead,
  type TeachingConsolePublicState,
  type MaterialLocator,
} from "@classroom-tool/api-client";
import { useSignedInSession } from "../../_components/auth";
import { subscribeSessionBoundary } from "../../_components/auth/session-boundary";
import { useI18n } from "../../_components/i18n";
import { Button, Notice } from "../../_components/ui";
import { materialsClient } from "../../_components/discussion-materials/client";
import {
  parseMaterialHistoryRoute,
  buildMaterialHistoryHref,
  type DiscussionHrefBuilder,
} from "../../_components/discussion-materials/routes";
import { LearningSlideStage } from "../learning-slide-stage";
import styles from "../learning.module.css";
import { QuizText } from "../../_components/quiz/question";
import quizStyles from "../../_components/quiz/quiz.module.css";
type Route = ReturnType<typeof parseMaterialHistoryRoute>;
export function MaterialHistoryReader({
  buildDiscussionHref,
}: {
  buildDiscussionHref?: DiscussionHrefBuilder;
}) {
  const session = useSignedInSession();
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const [route, setRoute] = useState<Route>();
  const [invalid, setInvalid] = useState(false);
  const [data, setData] = useState<DiscussionMaterialRead>();
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [revision, setRevision] = useState(0);
  const generation = useRef(0);
  useEffect(() => {
    const update = () => {
      setData(undefined);
      setFailed(false);
      try {
        setRoute(parseMaterialHistoryRoute(new URL(location.href)));
        setInvalid(false);
      } catch {
        setRoute(undefined);
        setInvalid(true);
      }
    };
    update();
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  useEffect(() => {
    setData(undefined);
    setFailed(false);
    if (!session || !route) return;
    let disposed = false;
    let controller = new AbortController();
    let busy = false;
    const ticket = ++generation.current;
    const clear = () => {
      controller.abort();
      controller = new AbortController();
      setData(undefined);
    };
    const read = async (hard = false) => {
      if (busy && !hard) return;
      if (hard) {
        clear();
        busy = false;
      }
      busy = true;
      const signal = controller.signal;
      try {
        const next = await materialsClient.read(
          session.account_id,
          route.activityId,
          route.publicationId,
          signal,
        );
        if (disposed || signal.aborted || ticket !== generation.current) return;
        if (
          !next.locators.some(
            (o) => JSON.stringify(o.locator) === JSON.stringify(route.locator),
          )
        )
          throw new Error("invalid_locator");
        setData(next);
        setFailed(false);
        setRevision((v) => v + 1);
      } catch {
        if (!disposed && !signal.aborted) {
          setData(undefined);
          setFailed(true);
        }
      } finally {
        if (!signal.aborted) busy = false;
      }
    };
    const focus = () => void read(true);
    const visibility = () => {
      if (document.hidden) clear();
      else void read(true);
    };
    const off = subscribeSessionBoundary(() => {
      clear();
      disposed = true;
      setFailed(true);
    });
    void read();
    const timer = setInterval(() => void read(), 5000);
    window.addEventListener("focus", focus);
    window.addEventListener("pageshow", focus);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      disposed = true;
      controller.abort();
      off();
      clearInterval(timer);
      window.removeEventListener("focus", focus);
      window.removeEventListener("pageshow", focus);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [session?.account_id, route, reload]);
  function navigate(locator: MaterialLocator) {
    if (!route) return;
    const href = buildMaterialHistoryHref(
      route.activityId,
      { publication_id: route.publicationId, locator },
      route.origin,
    );
    history.pushState(null, "", href);
    setData(undefined);
    setRoute(parseMaterialHistoryRoute(new URL(location.href)));
    document.getElementById("public-material-heading")?.focus();
  }
  const deck = data?.deck;
  const slide =
    deck?.package.slides.find(
      (s) =>
        route?.locator.kind === "deck_page" && s.id === route.locator.slide_id,
    ) ?? deck?.package.slides[0];
  const frame = useMemo<TeachingConsolePublicState | undefined>(
    () =>
      data && deck && slide
        ? {
            class_session_id: data.class_session_id,
            revision,
            mode: "slides",
            deck_id: deck.deck_id,
            deck: {
              deck_id: deck.deck_id,
              package: deck.package,
              language: deck.primary_language ?? "zh-CN",
              slide_id: slide.id,
              step: slide.steps,
            },
            activity: null,
            activity_id: null,
            activity_kind: null,
          }
        : undefined,
    [data, deck, slide, revision],
  );
  const assetLoader = useCallback(
    async (_deck: string, asset: string, signal: AbortSignal) => {
      if (!session || !route) throw new Error("access");
      try {
        return await materialsClient.asset(
          session.account_id,
          route.activityId,
          route.publicationId,
          asset,
          signal,
        );
      } catch (e) {
        if (!signal.aborted) {
          setData(undefined);
          setFailed(true);
        }
        throw e;
      }
    },
    [session?.account_id, route],
  );
  const text = (v: unknown): string =>
    typeof v === "string"
      ? v
      : v && typeof v === "object"
        ? String(
            (v as Record<string, unknown>)[locale] ??
              (v as Record<string, unknown>)["zh-CN"] ??
              "",
          )
        : "";
  return (
    <section
      className={styles.history}
      aria-label={zh ? "历史课堂公开资料" : "Public classroom history"}
    >
      <nav className={styles.toolbar}>
        <a href="/student">{zh ? "返回工作区" : "Back to workspace"}</a>
        {route && buildDiscussionHref ? (
          <a
            href={buildDiscussionHref(
              route.origin ?? {
                audience: "student",
                activity_id: route.activityId,
              },
            )}
          >
            {zh ? "返回原讨论" : "Back to discussion"}
          </a>
        ) : null}
      </nav>
      <h1 id="public-material-heading" tabIndex={-1}>
        {data?.title ?? (zh ? "历史课堂资料" : "Classroom materials")}
      </h1>
      {invalid ? (
        <Notice tone="error">
          {zh
            ? "资料链接不完整或定位冲突，请从原讨论重新进入。"
            : "This material link is invalid. Open it again from the discussion."}
        </Notice>
      ) : failed ? (
        <Notice tone="error">
          {zh
            ? "资料已停止公开、无权访问或暂时无法读取。页面内容已清除。"
            : "The material is no longer public, access changed, or reading failed. Page content has been cleared."}
          <Button onClick={() => setReload((v) => v + 1)}>
            {zh ? "重新检查" : "Check again"}
          </Button>
        </Notice>
      ) : !data ? (
        <p role="status">
          {zh ? "正在核对资料访问权限…" : "Checking material access…"}
        </p>
      ) : (
        <>
          <p>
            {zh
              ? "固定授课版本 · 只读资料"
              : "Fixed taught version · Read-only material"}
          </p>
          <label>
            {zh ? "阅读位置" : "Reading position"}
            <select
              value={JSON.stringify(route?.locator)}
              onChange={(e) =>
                navigate(JSON.parse(e.target.value) as MaterialLocator)
              }
            >
              {data.locators.map((o, i) => (
                <option key={i} value={JSON.stringify(o.locator)}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          {frame ? (
            <div className={styles.stageWrap}>
              <LearningSlideStage
                key={`${data.publication_id}:${JSON.stringify(route?.locator)}`}
                state={frame}
                assetLoader={assetLoader}
                prefetchRadius={0}
              />
            </div>
          ) : null}
          {data.questions
            ?.filter(
              (q) =>
                route?.locator.kind !== "question" ||
                q.question_id === route.locator.question_id,
            )
            .map((q) => (
              <article className={styles.historyCard} key={q.question_id}>
                <h2>
                  {zh ? "第 " : "Question "}
                  {data.questions!.indexOf(q) + 1}
                  {zh ? " 题" : ""}
                </h2>
                <QuizText text={q.prompt ?? text(q.body)} />
                {q.table_headers ? (
                  <div
                    className={quizStyles.tableScroll}
                    tabIndex={0}
                    role="region"
                    aria-label={zh ? "题目选项表" : "Question options table"}
                  >
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">{zh ? "选项" : "Option"}</th>
                          {q.table_headers[locale]?.map((h, i) => (
                            <th scope="col" key={i}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {q.options.map((o) => (
                          <tr key={o.option_id}>
                            <th scope="row">{o.label}</th>
                            {o.cells?.[locale]?.map((v, i) => (
                              <td key={i}>{v}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : q.options.length ? (
                  <ul>
                    {q.options.map((o) => (
                      <li key={o.option_id}>
                        {o.text ? `${o.label}. ${text(o.text)}` : o.label}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {q.scale_min != null && q.scale_max != null ? (
                  <p>
                    {zh ? "范围" : "Range"}: {q.scale_min}–{q.scale_max}
                    {q.scale_step != null
                      ? ` · ${zh ? "步长" : "Step"}: ${q.scale_step}`
                      : ""}
                  </p>
                ) : null}
                {q.correct_options ? (
                  <p>
                    {zh ? "已公布答案" : "Published answer"}:{" "}
                    {q.correct_options.join(", ")}
                  </p>
                ) : null}
                {q.explanation ? <QuizText text={q.explanation} /> : null}
              </article>
            ))}
        </>
      )}
    </section>
  );
}
