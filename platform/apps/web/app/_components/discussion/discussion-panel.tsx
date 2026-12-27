"use client";
import { sessionWriteFetch } from "../auth/write-lease";

import { useSessionWriteLease } from "../auth/use-write-lease";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  ApiClientError,
  getSession,
  getStudentDiscussion,
  getOperatorDiscussion,
  sendStudentDiscussion,
  sendOperatorDiscussion,
  switchOperatorDiscussion,
  deleteOperatorDiscussion,
  type ApiClientOptions,
  type DiscussionSnapshot,
} from "@classroom-tool/api-client";
import {
  createBrowserProjectionRecovery,
  startAuthoritativeRestReconciliation,
} from "../../../lib/realtime/projection-recovery";
import { readSessionCsrfToken } from "../auth/session-client";
import { subscribeSessionBoundary } from "../auth/session-boundary";
import { useI18n } from "../i18n";
import styles from "./discussion.module.css";
import {
  TeacherPanel,
  useTeacherPanelOpen,
} from "../teaching-console/teacher-panel";
import { DiscussionAttention } from "../../../lib/teaching-console/discussion-attention";
interface Props {
  accountId: string;
  courseId: string;
  classSessionId: string;
  courseReference: string;
  role: "student" | "teacher";
  displayName?: string | undefined;
}
const baseUrl =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() || "/api";
function options(signal: AbortSignal): ApiClientOptions {
  return {
    baseUrl,
    signal,
    fetch: (input, init) =>
      sessionWriteFetch(input, {
        ...init,
        signal,
        credentials: "include",
        cache: "no-store",
      }),
  };
}
/** Keying the inner component discards every in-memory draft and late response at an authority boundary. */
export function DiscussionPanel(props: Props) {
  return (
    <DiscussionSession
      key={`${props.accountId}:${props.courseId}:${props.classSessionId}:${props.role}`}
      {...props}
    />
  );
}
function DiscussionSession({
  accountId,
  courseId,
  classSessionId,
  courseReference,
  role,
  displayName,
}: Props) {
  const writeLease = useSessionWriteLease();

  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const id = useId();
  const [collapsed, setCollapsed] = useState(false);
  const panelOpen = useTeacherPanelOpen("discussion");
  const attention = useRef(new DiscussionAttention());
  const [hasNew, setHasNew] = useState(false);
  const messages = useRef<HTMLOListElement>(null);
  const [snapshot, setSnapshot] = useState<DiscussionSnapshot>();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const terminal = useRef<false | "unavailable" | "ended">(false);
  const generation = useRef(0);
  const high = useRef(0);
  const pending = useRef<{ body: string; key: string } | undefined>(undefined);
  const controller = useRef<AbortController | undefined>(undefined);
  const refresh = useRef<() => void>(() => {});
  const clear = useCallback(() => {
    generation.current++;
    if (terminal.current) {
      attention.current.reset();
      setHasNew(false);
    }
    controller.current?.abort();
    controller.current = undefined;
    pending.current = undefined;
    setSnapshot(undefined);
    setDraft("");
    setBusy(false);
    setUnknown(false);
    setAttempt((v) => v + 1);
  }, []);
  const assertAccount = useCallback(
    async (signal: AbortSignal) => {
      const s = await getSession(options(signal));
      signal.throwIfAborted();
      if (s.account_id !== accountId)
        throw new ApiClientError("discussion", 401, "unauthenticated");
    },
    [accountId],
  );
  useEffect(() => {
    const reset = () => {
      clear();
    };
    const boundary = () => {
      terminal.current = "unavailable";
      reset();
    };
    const visibility = () => {
      reset();
    };
    window.addEventListener("offline", reset);
    window.addEventListener("online", reset);
    window.addEventListener("pagehide", reset);
    window.addEventListener("pageshow", reset);
    document.addEventListener("visibilitychange", visibility);
    const unsubscribe = subscribeSessionBoundary(boundary);
    return () => {
      unsubscribe();
      window.removeEventListener("offline", reset);
      window.removeEventListener("online", reset);
      window.removeEventListener("pagehide", reset);
      window.removeEventListener("pageshow", reset);
      document.removeEventListener("visibilitychange", visibility);
      generation.current++;
      controller.current?.abort();
      pending.current = undefined;
    };
  }, [clear]);
  useEffect(() => {
    if (
      terminal.current ||
      !navigator.onLine ||
      document.visibilityState === "hidden" ||
      !courseReference
    )
      return;
    let disposed = false;
    const epoch = generation.current;
    const scope = {
      course_reference: courseReference,
      session_reference: classSessionId,
      projection: "discussion.v1",
    };
    const query = new URLSearchParams(scope);
    const recovery = createBrowserProjectionRecovery<DiscussionSnapshot>({
      scope,
      streamUrl: `${baseUrl.replace(/\/$/u, "")}/v1/realtime/projection-invalidations?${query}`,
      readSnapshot: async ({ signal }) => {
        try {
          await assertAccount(signal);
          const value = await (
            role === "teacher" ? getOperatorDiscussion : getStudentDiscussion
          )(courseId, classSessionId, options(signal));
          await assertAccount(signal);
          return { scope, value, version: value.projection_version };
        } catch (error) {
          if (
            !disposed &&
            epoch === generation.current &&
            error instanceof ApiClientError &&
            [401, 403, 404].includes(error.status)
          ) {
            terminal.current = "unavailable";
            clear();
          }
          throw error;
        }
      },
    });
    refresh.current = () => recovery.requestSnapshot();
    const remove = recovery.subscribe((view) => {
      if (disposed || epoch !== generation.current || terminal.current) return;
      if (view.state === "unauthorized") {
        terminal.current = "unavailable";
        clear();
        setError(true);
        return;
      }
      if (view.failure || view.state === "stale") {
        setSnapshot(undefined);
        setError(true);
        return;
      }
      const value = view.snapshot?.value;
      if (
        !value ||
        value.class_session_id !== classSessionId ||
        value.projection_version < high.current
      )
        return;
      high.current = value.projection_version;
      if (value.state === "ended" || value.state === "closing") {
        terminal.current = "ended";
        clear();
        setError(false);
        return;
      }
      if (role === "teacher") {
        attention.current.observe(value.projection_version, value.messages);
        setHasNew(attention.current.hasNew);
      }
      setSnapshot(value);
      setError(false);
    });
    recovery.start();
    const stop = startAuthoritativeRestReconciliation(recovery);
    return () => {
      disposed = true;
      remove();
      stop();
      refresh.current = () => {};
      void recovery.close().catch(() => undefined);
    };
  }, [
    accountId,
    courseId,
    classSessionId,
    courseReference,
    role,
    attempt,
    assertAccount,
    clear,
  ]);
  const markDisplayed = useCallback(() => {
    const list = messages.current;
    const latest = list?.lastElementChild;
    if (
      role !== "teacher" ||
      !panelOpen ||
      !snapshot ||
      error ||
      terminal.current ||
      !list ||
      !latest ||
      document.visibilityState !== "visible" ||
      list.closest("[hidden]") ||
      latest.getAttribute("data-message-id") !==
        snapshot.messages.at(-1)?.message_id
    )
      return;
    const bounds = list.getBoundingClientRect(),
      last = latest.getBoundingClientRect();
    let visibleTop = Math.max(bounds.top, 0),
      visibleBottom = Math.min(bounds.bottom, window.innerHeight);
    for (
      let parent = list.parentElement;
      parent;
      parent = parent.parentElement
    ) {
      if (
        /(auto|scroll|hidden|clip)/.test(
          window.getComputedStyle(parent).overflowY,
        )
      ) {
        const clip = parent.getBoundingClientRect();
        visibleTop = Math.max(visibleTop, clip.top);
        visibleBottom = Math.min(visibleBottom, clip.bottom);
      }
    }
    if (
      bounds.height > 0 &&
      bounds.top < window.innerHeight &&
      bounds.bottom > 0 &&
      last.bottom <= visibleBottom + 1 &&
      last.bottom > visibleTop
    ) {
      attention.current.displayed(snapshot.projection_version);
      setHasNew(attention.current.hasNew);
    }
  }, [role, panelOpen, snapshot, error]);
  useEffect(() => {
    const frame = requestAnimationFrame(markDisplayed);
    return () => cancelAnimationFrame(frame);
  }, [markDisplayed]);
  async function command(
    kind: "send" | "switch" | "delete",
    messageId?: string,
  ) {
    if (busy || terminal.current || !snapshot) return;
    const epoch = generation.current;
    const abort = new AbortController();
    controller.current = abort;
    const signal = abort.signal;
    const csrf = readSessionCsrfToken(writeLease);
    setBusy(true);
    setError(false);
    if (kind === "send" && !pending.current)
      pending.current = { body: draft.trim(), key: crypto.randomUUID() };
    try {
      await assertAccount(signal);
      if (csrf !== readSessionCsrfToken(writeLease))
        throw new ApiClientError("discussion", 401, "unauthenticated");
      if (kind === "send") {
        const value = pending.current!;
        await (
          role === "teacher" ? sendOperatorDiscussion : sendStudentDiscussion
        )(
          courseId,
          classSessionId,
          { body: value.body },
          csrf,
          value.key,
          options(signal),
        );
      } else if (kind === "switch")
        await switchOperatorDiscussion(
          courseId,
          classSessionId,
          {
            enabled: snapshot.state !== "open",
            expected_version: snapshot.projection_version,
          },
          csrf,
          crypto.randomUUID(),
          options(signal),
        );
      else
        await deleteOperatorDiscussion(
          courseId,
          classSessionId,
          messageId!,
          csrf,
          crypto.randomUUID(),
          options(signal),
        );
      await assertAccount(signal);
      if (epoch !== generation.current || terminal.current) return;
      if (kind === "send") {
        pending.current = undefined;
        setDraft("");
        setUnknown(false);
      }
      // Never append command data: only the monotonically versioned REST snapshot owns the list.
      refresh.current();
    } catch (e) {
      if (epoch !== generation.current || terminal.current) return;
      if (e instanceof ApiClientError && [401, 403, 404].includes(e.status)) {
        terminal.current = "unavailable";
        clear();
      } else if (kind === "send") setUnknown(true);
      setError(true);
      refresh.current();
    } finally {
      if (epoch === generation.current) {
        setBusy(false);
        controller.current = undefined;
      }
    }
  }
  if (terminal.current) {
    const unavailable = (
      <section
        className={styles.panel}
        aria-labelledby={`${id}-title`}
        data-discussion-panel={role}
      >
        <h3 id={`${id}-title`} hidden={role === "teacher"}>
          {zh ? "课堂讨论" : "Class discussion"}
        </h3>
        <p role="status">
          {terminal.current === "ended"
            ? zh
              ? "本堂讨论已结束。"
              : "This discussion has ended."
            : zh
              ? "暂时无法访问课堂讨论，请重新加载页面以核对登录状态和课堂资格。"
              : "Discussion is unavailable. Reload the page to check your sign-in and classroom access."}
        </p>
        {terminal.current === "unavailable" ? (
          <button type="button" onClick={() => window.location.reload()}>
            {zh ? "重新加载页面" : "Reload page"}
          </button>
        ) : null}
      </section>
    );
    return role === "teacher" ? (
      <TeacherPanel
        panel="discussion"
        title={zh ? "课堂讨论" : "Class discussion"}
        summary={
          terminal.current === "ended"
            ? zh
              ? "已结束"
              : "Ended"
            : zh
              ? "暂不可用"
              : "Unavailable"
        }
      >
        {unavailable}
      </TeacherPanel>
    ) : (
      unavailable
    );
  }
  const content = (
    <section
      className={styles.panel}
      aria-labelledby={`${id}-title`}
      data-discussion-panel={role}
    >
      <header className={styles.header} hidden={role === "teacher"}>
        <h3 id={`${id}-title`} hidden={role === "teacher"}>
          {zh ? "课堂讨论" : "Class discussion"}
        </h3>
        {role === "student" ? (
          <button
            type="button"
            aria-label={
              collapsed
                ? zh
                  ? "展开讨论"
                  : "Expand discussion"
                : zh
                  ? "收起讨论"
                  : "Collapse discussion"
            }
            aria-expanded={!collapsed}
            aria-controls={`${id}-body`}
            onClick={() => setCollapsed((value) => !value)}
          >
            {zh
              ? collapsed
                ? "展开"
                : "收起"
              : collapsed
                ? "Expand"
                : "Collapse"}
          </button>
        ) : null}
      </header>
      <div className={styles.body} id={`${id}-body`} hidden={collapsed}>
        {role === "student" && displayName ? (
          <p className={styles.hint}>
            {zh ? "昵称：" : "Your nickname: "}
            {displayName}
          </p>
        ) : null}
        {error ? (
          <p role="alert" id={`${id}-error`}>
            {unknown
              ? zh
                ? "尚未确认发送结果。重试会核对同一次发送，不会重复发布。"
                : "Send result is unknown. Retrying checks the same message without posting twice."
              : zh
                ? "讨论暂时不可用。请检查连接后刷新。"
                : "Discussion is unavailable. Check your connection and refresh."}{" "}
            <button
              type="button"
              onClick={() => {
                clear();
                setAttempt((v) => v + 1);
              }}
              disabled={busy || unknown}
            >
              {zh ? "刷新讨论" : "Refresh discussion"}
            </button>
          </p>
        ) : null}
        {!snapshot && !error ? (
          <p role="status">{zh ? "正在连接讨论…" : "Connecting…"}</p>
        ) : null}
        <ol
          ref={messages}
          tabIndex={role === "teacher" ? 0 : undefined}
          onScroll={markDisplayed}
          className={styles.messages}
          aria-label={zh ? "讨论消息" : "Discussion messages"}
          aria-live="polite"
          aria-relevant="additions removals"
        >
          {snapshot?.messages.map((message) => (
            <li key={message.message_id} data-message-id={message.message_id}>
              <div className={styles.author}>
                <strong>
                  {message.author_role === "teacher"
                    ? zh
                      ? "老师"
                      : "Teacher"
                    : message.author_name}
                </strong>
                {message.is_self ? (
                  <span className={styles.badge}>{zh ? "我" : "Me"}</span>
                ) : null}
                {message.author_role === "teacher" ? (
                  <span className={styles.badge}>
                    {zh ? "教师" : "Teacher"}
                  </span>
                ) : null}

                {role === "teacher" ? (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`${zh ? "删除消息" : "Delete message"}: ${message.body.slice(0, 32)}`}
                    className={styles.deleteButton}
                    onClick={() => void command("delete", message.message_id)}
                  >
                    {zh ? "删除" : "Delete"}
                  </button>
                ) : null}
                <time dateTime={message.created_at}>
                  {new Date(message.created_at).toLocaleTimeString(locale, {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              </div>
              <p>{message.body}</p>
            </li>
          ))}
        </ol>
        {snapshot?.messages.length === 0 ? (
          <p className={styles.hint}>
            {zh
              ? "还没有消息。可以在这里提问或交流。"
              : "No messages yet. Ask a question or share a thought."}
          </p>
        ) : null}
        {snapshot?.state === "closed" ? (
          <p role="status">
            {zh
              ? "老师已暂停讨论。重新开放后可发言。"
              : "The teacher paused discussion. You can send when it reopens."}
          </p>
        ) : null}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void command("send");
          }}
        >
          <textarea
            id={`${id}-draft`}
            aria-label={zh ? "发言（仅文字）" : "Message (text only)"}
            value={draft}
            maxLength={2000}
            rows={2}
            disabled={busy || unknown || snapshot?.state !== "open"}
            onChange={(e) => setDraft(e.target.value)}
            aria-describedby={error ? `${id}-error` : undefined}
          />
          <div className={styles.footer}>
            {role === "teacher" && snapshot ? (
              <button
                type="button"
                aria-label={
                  snapshot.state === "open"
                    ? zh
                      ? "暂停讨论"
                      : "Pause discussion"
                    : zh
                      ? "开放讨论"
                      : "Open discussion"
                }
                disabled={busy}
                onClick={() => void command("switch")}
              >
                {snapshot.state === "open"
                  ? zh
                    ? "暂停"
                    : "Pause"
                  : zh
                    ? "开放"
                    : "Open"}
              </button>
            ) : null}
            <button
              type="submit"
              disabled={busy || snapshot?.state !== "open" || !draft.trim()}
            >
              {busy
                ? zh
                  ? "发送中…"
                  : "Sending…"
                : unknown
                  ? zh
                    ? "重试发送"
                    : "Retry send"
                  : zh
                    ? "发送"
                    : "Send"}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
  return role === "teacher" ? (
    <TeacherPanel
      panel="discussion"
      title={zh ? "课堂讨论" : "Class discussion"}
      attention={hasNew}
      positive={!error && snapshot?.state === "open"}
      summary={
        error
          ? zh
            ? "连接异常 · 提示保留"
            : "Connection error"
          : !snapshot
            ? zh
              ? "正在连接…"
              : "Connecting…"
            : snapshot.state === "open"
              ? zh
                ? "已开放"
                : "Open"
              : zh
                ? "已暂停"
                : "Paused"
      }
    >
      {content}
    </TeacherPanel>
  ) : (
    content
  );
}
