"use client";
import { useEffect, useRef, useState } from "react";
import * as api from "@classroom-tool/api-client";
import { readOwnedQuiz, retryQuizRequest } from "../../lib/quiz/client";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { subscribeAnonymousInvalidation } from "../../lib/anonymous/session-vault";
import { useI18n } from "../_components/i18n";
import { Button, Notice, ConfirmDialog } from "../_components/ui";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";
import {
  assertSessionWriteLease,
  sessionWriteFetch,
} from "../_components/auth/write-lease";
import {
  runStoredIdempotentCommand,
  readStoredIdempotentCommands,
  clearStoredIdempotentCommand,
} from "../_components/auth/session-client";
import { useServerRemainingSeconds } from "../_components/server-deadline";
import {
  QuizQuestionView,
  QuizText,
  type QuizLanguage,
} from "../_components/quiz/question";
import styles from "../_components/quiz/quiz.module.css";
const baseUrl = process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();
const options = { ...(baseUrl ? { baseUrl } : {}), fetch: sessionWriteFetch };
type Scope = { accountId: string; courseId: string; sessionId: string };
type Answer = string | string[];
type Draft = {
  questionId: string;
  answer: Answer;
  selectedOptions?: string[];
  epoch: number;
  dirty: boolean;
};
const equals = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
export function StudentQuizPanel({
  accountId,
  courseId,
  sessionId,
  onAvailability,
  historyOnly = false,
}: {
  accountId: string;
  courseId: string;
  sessionId: string;
  onAvailability: (available: boolean, running: boolean) => void;
  historyOnly?: boolean;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const [list, setList] = useState<api.QuizHeader[]>([]),
    [id, setId] = useState(""),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    const invalidate = () => {
      stopped = true;
      controller.abort();
      setList([]);
      setId("");
      onAvailability(false, false);
    };
    const remove = subscribeSessionBoundary(invalidate),
      removeCross = subscribeAnonymousInvalidation(invalidate);
    const poll = async () => {
      try {
        const result = await readOwnedQuiz(
          accountId,
          controller.signal,
          (opts) => api.listStudentQuizzes(courseId, sessionId, opts),
        );
        if (stopped) return;
        setFailed(false);
        setList(result.quizzes);
        const running = result.quizzes.find((q) => q.state === "running");
        onAvailability(result.quizzes.length > 0, !!running);
        setId(
          (previous) =>
            running?.instance_id ??
            (result.quizzes.some((q) => q.instance_id === previous)
              ? previous
              : (result.quizzes.at(-1)?.instance_id ?? "")),
        );
      } catch (error) {
        if (!stopped)
          setFailed(
            !(
              historyOnly &&
              error instanceof api.ApiClientError &&
              error.status === 404
            ),
          );
      }
      if (!stopped) timer = setTimeout(() => void poll(), 3000);
    };
    void poll();
    return () => {
      stopped = true;
      controller.abort();
      remove();
      removeCross();
      clearTimeout(timer);
    };
  }, [accountId, courseId, sessionId, onAvailability, historyOnly]);
  if (!list.length)
    return failed ? (
      <Notice>
        {zh ? "Quiz 暂时无法连接。" : "Quiz is temporarily unavailable."}
      </Notice>
    ) : null;
  return (
    <div className={styles.student}>
      <div className={styles.row}>
        <label>
          {zh ? "学习检查与个人记录" : "Learning checks and personal records"}{" "}
          <select
            aria-label={zh ? "选择 Quiz" : "Select Quiz"}
            value={id}
            onChange={(e) => setId(e.target.value)}
          >
            {list.map((q) => (
              <option key={q.instance_id} value={q.instance_id}>
                {q.title[locale]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {id ? (
        <QuizAttempt
          key={`${accountId}:${courseId}:${sessionId}:${id}`}
          scope={{ accountId, courseId, sessionId }}
          id={id}
        />
      ) : null}
    </div>
  );
}
export function QuizAttempt({
  scope,
  id,
  onStateChange,
}: {
  scope: Scope;
  id: string;
  onStateChange?: (
    state: "current" | "submitted" | "closed" | "unknown",
  ) => void;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const lease = useSessionWriteLease();
  const [snapshot, setSnapshot] = useState<api.QuizStudentSnapshot>(),
    [editor, setEditor] = useState<{ deviceId: string; editorToken: string }>(),
    [draft, setDraft] = useState<Draft>(),
    [retained, setRetained] = useState<Draft[]>([]),
    [language, setLanguage] = useState<QuizLanguage>(locale),
    [busy, setBusy] = useState(false),
    [saving, setSaving] = useState(false),
    [composing, setComposing] = useState(false),
    [connection, setConnection] = useState(true),
    [status, setStatus] = useState(""),
    [warning, setWarning] = useState(""),
    [confirm, setConfirm] = useState<"lock" | "submit" | "takeover" | null>(
      null,
    );
  useEffect(() => {
    onStateChange?.(
      !snapshot || busy || saving || !connection
        ? "unknown"
        : snapshot.attempt?.state === "submitted"
          ? "submitted"
          : snapshot.state === "ended"
            ? "closed"
            : "current",
    );
  }, [snapshot, busy, saving, connection, onStateChange]);
  const storage = `quiz.student:${scope.accountId}:${scope.courseId}:${scope.sessionId}:${id}`;
  const abort = useRef(new AbortController());
  const snap = useRef<api.QuizStudentSnapshot | undefined>(undefined),
    currentDraft = useRef<Draft | undefined>(undefined),
    active = useRef(true),
    mutating = useRef(false),
    reading = useRef(false),
    saveTask = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const compositionActive = useRef(false);
  const latestLease = useRef(lease);
  latestLease.current = lease;
  useEffect(() => {
    const controller = new AbortController();
    abort.current = controller;
    const invalidate = () => {
      controller.abort();
      active.current = false;
      snap.current = undefined;
      currentDraft.current = undefined;
      setSnapshot(undefined);
      setDraft(undefined);
      setRetained([]);
      clearTimeout(saveTask.current);
    };
    const remove = subscribeSessionBoundary(invalidate),
      removeCross = subscribeAnonymousInvalidation(invalidate);
    return () => {
      controller.abort();
      remove();
      removeCross();
    };
  }, []);
  const persistDraft = (value: Draft) => {
    currentDraft.current = value;
    setDraft(value);
    try {
      sessionStorage.setItem(
        `${storage}:draft:${value.questionId}:${value.epoch}`,
        JSON.stringify(value),
      );
    } catch {
      setWarning(
        zh
          ? "本机存储不可用，请保持页面打开直到保存成功。"
          : "Local storage is unavailable. Keep this page open until saving succeeds.",
      );
    }
  };
  useEffect(() => {
    active.current = true;
    let value: { deviceId: string; editorToken: string } | undefined;
    try {
      value =
        JSON.parse(sessionStorage.getItem(`${storage}:editor`) ?? "null") ??
        undefined;
    } catch {}
    if (
      !value ||
      !value.deviceId ||
      !/^[a-f0-9]{64}$/.test(value.editorToken)
    ) {
      value = {
        deviceId: crypto.randomUUID(),
        editorToken: Array.from(
          crypto.getRandomValues(new Uint8Array(32)),
          (b) => b.toString(16).padStart(2, "0"),
        ).join(""),
      };
      try {
        sessionStorage.setItem(`${storage}:editor`, JSON.stringify(value));
      } catch {}
    }
    setEditor(value);
    return () => {
      active.current = false;
      clearTimeout(saveTask.current);
    };
  }, [storage]);
  const apply = (next: api.QuizStudentSnapshot) => {
    const prior = snap.current;
    if (
      prior?.attempt &&
      next.attempt &&
      (next.attempt.version < prior.attempt.version ||
        (next.attempt.version === prior.attempt.version &&
          next.current?.question_id === prior.current?.question_id &&
          (next.current?.saved_version ?? 0) <
            (prior.current?.saved_version ?? 0)))
    )
      return;
    snap.current = next;
    setSnapshot(next);
    const q = next.current,
      epoch = next.attempt?.editor_epoch ?? 0;
    if (q) {
      let local = currentDraft.current;
      if (local?.questionId !== q.question_id || local.epoch !== epoch) {
        try {
          const stored = JSON.parse(
            sessionStorage.getItem(
              `${storage}:draft:${q.question_id}:${epoch}`,
            ) ?? "null",
          ) as Draft | null;
          local = stored?.epoch === epoch ? stored : undefined;
        } catch {
          local = undefined;
        }
        if (!local)
          local = {
            questionId: q.question_id,
            answer: q.saved_answer ?? (q.type === "free_text" ? "" : []),
            epoch,
            dirty: false,
          };
      }
      if (!local.dirty)
        local = {
          ...local,
          answer: q.saved_answer ?? (q.type === "free_text" ? "" : []),
        };
      if (equals(local.answer, q.saved_answer))
        local = { ...local, dirty: false };
      currentDraft.current = local;
      setDraft(local);
    } else {
      currentDraft.current = undefined;
      setDraft(undefined);
    }
    const leftovers: Draft[] = [];
    try {
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        if (!key?.startsWith(`${storage}:draft:`)) continue;
        const d = JSON.parse(
          sessionStorage.getItem(key) ?? "null",
        ) as Draft | null;
        if (
          d?.dirty &&
          (d.questionId !== q?.question_id || d.epoch !== epoch)
        ) {
          const final = next.answers.find(
            (a) => a.question_id === d.questionId,
          );
          if (final && equals(final.answer, d.answer))
            sessionStorage.setItem(key, JSON.stringify({ ...d, dirty: false }));
          else leftovers.push(d);
        }
      }
    } catch {}
    setRetained(leftovers);
  };
  const refresh = async () => {
    if (!editor || reading.current || abort.current.signal.aborted) return;
    reading.current = true;
    try {
      const next = await readOwnedQuiz(
        scope.accountId,
        abort.current.signal,
        (opts) =>
          api.getStudentQuiz(
            scope.courseId,
            scope.sessionId,
            id,
            editor.deviceId,
            opts,
          ),
      );
      if (active.current && !abort.current.signal.aborted) {
        setConnection(true);
        apply(next);
      }
    } catch (e) {
      if (active.current && !abort.current.signal.aborted) {
        setConnection(false);
        if (
          e instanceof api.ApiClientError &&
          [401, 403, 404].includes(e.status)
        ) {
          snap.current = undefined;
          setSnapshot(undefined);
          setWarning(
            zh
              ? "访问已失效，请重新进入课堂。"
              : "Access expired. Re-enter the classroom.",
          );
        }
      }
    } finally {
      reading.current = false;
    }
  };
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    if (!editor) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      await refreshRef.current();
      if (!stopped) timer = setTimeout(() => void poll(), 1000);
    };
    void poll();
    const online = () => void refreshRef.current();
    window.addEventListener("online", online);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("online", online);
    };
  }, [editor]);
  const totalRemaining = useServerRemainingSeconds({
    closesAt: snapshot?.deadline ?? null,
    serverTime: snapshot?.server_time ?? "",
    open: snapshot?.state === "running",
  });
  const questionRemaining = useServerRemainingSeconds({
    closesAt: snapshot?.current?.deadline ?? null,
    serverTime: snapshot?.server_time ?? "",
    open: !!snapshot?.current,
  });
  const running =
    snapshot?.attempt?.state === "running" && snapshot.state === "running";
  useEffect(() => {
    if (!running) return;
    const before = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    const visibility = () => {
      if (document.visibilityState === "visible") {
        setWarning(
          zh
            ? "离开页面期间计时继续。请以当前题目和保存状态为准。"
            : "Timers continued while you were away. Check the current question and save status.",
        );
        void refreshRef.current();
      }
    };
    window.addEventListener("beforeunload", before);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("beforeunload", before);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [running, zh]);
  useEffect(() => {
    if (
      (snapshot?.current && questionRemaining === 0) ||
      (running && totalRemaining === 0)
    ) {
      setConfirm(null);
      void refreshRef.current();
    }
  }, [questionRemaining, totalRemaining, running, snapshot?.current]);
  function answerLength(value: Answer) {
    if (typeof value !== "string") return { count: 0, limit: 0 };
    const chinese = /\p{Script=Han}/u.test(value);
    return {
      count: chinese
        ? [...value.replace(/\s/gu, "")].length
        : value.trim()
          ? value.trim().split(/\s+/u).length
          : 0,
      limit:
        snapshot?.current?.response_limits?.[chinese ? "zh-CN" : "en"] ?? 0,
    };
  }
  const length = answerLength(draft?.answer ?? []);
  const overLimit = length.limit > 0 && length.count > length.limit;
  async function sendBody(body: api.QuizWriteRequest) {
    assertSessionWriteLease(latestLease.current, scope.accountId);
    return runStoredIdempotentCommand(
      latestLease.current,
      `${storage}:write`,
      body,
      (csrf, key) =>
        retryQuizRequest(() =>
          api.writeQuiz(
            scope.courseId,
            scope.sessionId,
            id,
            body,
            csrf,
            key,
            options,
          ),
        ),
      () =>
        api.getStudentQuiz(
          scope.courseId,
          scope.sessionId,
          id,
          editor?.deviceId,
          options,
        ),
    );
  }
  async function reconcilePending() {
    const pending = readStoredIdempotentCommands(`${storage}:write`)[0];
    if (!pending) return;
    if (pending.leaseId !== latestLease.current?.id) {
      await api.getStudentQuiz(
        scope.courseId,
        scope.sessionId,
        id,
        editor?.deviceId,
        options,
      );
      clearStoredIdempotentCommand(pending.storageKey);
      return;
    }
    try {
      await sendBody(pending.payload as api.QuizWriteRequest);
    } catch (e) {
      if (!(e instanceof api.ApiClientError && e.status === 409)) throw e;
    }
    await refreshRef.current();
  }
  async function saveCurrent() {
    const s = snap.current,
      d = currentDraft.current;
    if (!s?.current || !s.attempt || !editor || !d?.dirty) return true;
    if (
      d.questionId !== s.current.question_id ||
      d.epoch !== s.attempt.editor_epoch ||
      !s.attempt.can_edit
    )
      return false;
    const count = answerLength(d.answer);
    if (count.limit && count.count > count.limit) return false;
    const body: api.QuizWriteRequest = {
      ...editor,
      epoch: s.attempt.editor_epoch,
      expectedVersion: s.attempt.version,
      action: "save",
      questionId: s.current.question_id,
      savedVersion: s.current.saved_version,
      answer: d.answer,
    };
    setStatus(zh ? "正在保存…" : "Saving…");
    const result = await sendBody(body);
    if (!active.current) return false;
    if (!result.accepted) {
      setStatus(
        zh
          ? "本题已锁定，未保存草稿仍保留在本机。"
          : "Question locked. Unsaved draft remains on this device.",
      );
      await refreshRef.current();
      return false;
    }
    if (currentDraft.current && equals(currentDraft.current.answer, d.answer))
      persistDraft({ ...d, dirty: false });
    if (snap.current?.current?.question_id === d.questionId) {
      const next = {
        ...snap.current,
        current: {
          ...snap.current.current,
          saved_answer: d.answer,
          saved_version: result.saved_version ?? s.current.saved_version + 1,
        },
      };
      snap.current = next;
      setSnapshot(next);
    }
    setStatus(zh ? "已保存到服务器" : "Saved to server");
    return true;
  }
  async function action(
    kind: "enter" | "save" | "lock" | "next" | "submit" | "takeover",
  ) {
    if (
      mutating.current ||
      !editor ||
      (kind === "save" && compositionActive.current)
    )
      return;
    mutating.current = true;
    setBusy(true);
    setSaving(kind === "save");
    clearTimeout(saveTask.current);
    try {
      assertSessionWriteLease(latestLease.current, scope.accountId);
      await reconcilePending();
      if (kind === "enter") {
        await runStoredIdempotentCommand(
          latestLease.current,
          `${storage}:enter`,
          editor,
          (csrf, key) =>
            retryQuizRequest(() =>
              api.enterQuiz(
                scope.courseId,
                scope.sessionId,
                id,
                editor,
                csrf,
                key,
                options,
              ),
            ),
          () =>
            api.getStudentQuiz(
              scope.courseId,
              scope.sessionId,
              id,
              editor.deviceId,
              options,
            ),
        );
      } else {
        if (["save", "lock", "submit"].includes(kind) && !(await saveCurrent()))
          return;
        const s = snap.current;
        if (!s?.attempt) return;
        if (kind !== "save") {
          const body: api.QuizWriteRequest = {
            ...editor,
            action: kind,
            epoch: s.attempt.editor_epoch,
            expectedVersion: s.attempt.version,
            ...(kind === "lock" && s.current
              ? {
                  questionId: s.current.question_id,
                  savedVersion: s.current.saved_version,
                }
              : {}),
          };
          await sendBody(body);
        }
      }
      if (active.current) {
        setConnection(true);
        await refreshRef.current();
      }
    } catch (e) {
      if (active.current) {
        if (e instanceof api.ApiClientError) {
          setStatus(
            zh
              ? `操作未确认（${e.code}），正在重新读取。`
              : `Action unconfirmed (${e.code}). Reloading.`,
          );
          await refreshRef.current();
        } else {
          setConnection(false);
          setStatus(
            zh
              ? "尚未保存到服务器。草稿保留在本机，恢复连接后可重试。"
              : "Not saved to server. Draft stays on this device; retry when connected.",
          );
        }
      }
    } finally {
      mutating.current = false;
      if (active.current) {
        setBusy(false);
        setSaving(false);
      }
    }
  }
  const actionRef = useRef(action);
  actionRef.current = action;
  useEffect(() => {
    clearTimeout(saveTask.current);
    if (
      draft?.dirty &&
      !composing &&
      !overLimit &&
      connection &&
      snapshot?.attempt?.can_edit &&
      questionRemaining > 0 &&
      !busy
    )
      saveTask.current = setTimeout(() => void actionRef.current("save"), 600);
    return () => clearTimeout(saveTask.current);
  }, [
    draft,
    composing,
    overLimit,
    connection,
    snapshot?.attempt?.can_edit,
    questionRemaining,
    busy,
  ]);
  useEffect(() => {
    if (
      running &&
      !snapshot?.current &&
      snapshot?.attempt?.can_edit &&
      connection &&
      !busy &&
      totalRemaining > 0
    ) {
      const timer = setTimeout(() => void actionRef.current("next"), 200);
      return () => clearTimeout(timer);
    }
  }, [
    running,
    snapshot?.current,
    snapshot?.attempt?.can_edit,
    connection,
    busy,
    totalRemaining,
  ]);
  const block = (e: { preventDefault: () => void }) => {
    if (snapshot?.state !== "running") return;
    e.preventDefault();
    setWarning(
      zh
        ? "考试题目和作答区域不支持复制、粘贴或拖入文字，请独立作答。"
        : "Copy, paste and dropped text are disabled in the exam area. Work independently.",
    );
  };
  if (!snapshot)
    return (
      <section className={styles.panel}>
        <Notice>
          {warning ||
            (!connection
              ? zh
                ? "连接中断，正在恢复…"
                : "Connection lost. Reconnecting…"
              : zh
                ? "正在读取 Quiz…"
                : "Loading Quiz…")}
        </Notice>
      </section>
    );
  const s = snapshot,
    q = s.current;
  const readOnly =
    !s.attempt?.can_edit ||
    (busy && !saving) ||
    questionRemaining === 0 ||
    totalRemaining === 0;
  return (
    <section
      className={`${styles.panel} ${s.state === "running" ? styles.exam : ""}`}
      onCopy={block}
      onCut={block}
      onPaste={block}
      onDrop={block}
      onDragOver={(e) => {
        if (s.state === "running") e.preventDefault();
      }}
      aria-label="Quiz student"
    >
      <header className={styles.header}>
        <div>
          <small className={styles.eyebrow}>
            Quiz · {s.question_count} {zh ? "题" : "questions"} ·{" "}
            {s.total_points} {zh ? "分" : "points"}
          </small>
          <h2>{s.title[language]}</h2>
        </div>
        <select
          aria-label={zh ? "题目语言" : "Question language"}
          value={language}
          onChange={(e) => setLanguage(e.target.value as QuizLanguage)}
        >
          <option value="zh-CN">中文</option>
          <option value="en">English</option>
        </select>
      </header>
      {warning ? <Notice>{warning}</Notice> : null}
      {!connection ? (
        <Notice tone="warning">
          {zh
            ? "离线 · 计时继续。截止时采用服务器最后保存版本。"
            : "Offline · timers continue. The last server-saved answer counts at the deadline."}
          <Button variant="secondary" onClick={() => void refreshRef.current()}>
            {zh ? "重新连接" : "Reconnect"}
          </Button>
        </Notice>
      ) : null}
      {!s.attempt ? (
        <>
          <QuizText text={s.instructions[language]} />
          <p>
            {zh
              ? "每题只能作答一次；提交或超时后无法返回。题目和选项顺序按账号随机固定。"
              : "Each question locks after submission or timeout. Question and option order stays fixed for your account."}
          </p>
          <Button
            disabled={
              busy ||
              s.state !== "running" ||
              totalRemaining === 0 ||
              !connection
            }
            onClick={() => void action("enter")}
          >
            {s.state === "ready"
              ? zh
                ? "等待老师开始"
                : "Waiting to begin"
              : s.state === "ended"
                ? zh
                  ? "考试已结束"
                  : "Exam ended"
                : zh
                  ? "开始作答"
                  : "Begin"}
          </Button>
          {s.state === "running" ? (
            <div className={styles.timer}>
              <span>
                {zh ? "考试剩余" : "Exam remaining"}
                <strong>{formatTime(totalRemaining)}</strong>
              </span>
            </div>
          ) : null}
        </>
      ) : s.attempt.state === "submitted" ? (
        <>
          <Notice tone="success">
            {zh ? "已交卷" : "Submitted"} ·{" "}
            {s.attempt.submitted_at
              ? new Date(s.attempt.submitted_at).toLocaleTimeString()
              : ""}
            <small className={styles.muted}>
              {" "}
              {zh ? "回执" : "Receipt"} {s.attempt.receipt}
            </small>
          </Notice>
          {!s.published_at ? (
            <p>
              {zh
                ? "考试结束后由老师公布答案和成绩。"
                : "Your teacher will publish answers and scores after the exam."}
            </p>
          ) : (
            <>
              <p className={styles.score}>
                {s.attempt.grading_pending
                  ? `${zh ? "客观题" : "Objective"} ${s.attempt.objective_points} / ${s.answers.filter((a) => a.type !== "free_text").reduce((n, a) => n + a.max_points, 0)}`
                  : `${s.attempt.confirmed_points} / ${s.total_points}`}
              </p>
              {s.attempt.grading_pending ? (
                <Notice>
                  {zh
                    ? "简答题待老师确认，总分尚未确定。"
                    : "Short answer review is pending. The final total is not yet confirmed."}
                </Notice>
              ) : null}
            </>
          )}
          <div className={styles.stack}>
            {s.answers.map((a) => (
              <details className={styles.card} key={a.question_id}>
                <summary>
                  {a.position + 1} ·{" "}
                  {a.type === "free_text"
                    ? zh
                      ? "简答"
                      : "Short answer"
                    : zh
                      ? "选择题"
                      : "Choice"}
                  {s.published_at
                    ? ` · ${a.score_status === "pending" ? (zh ? "待评分" : "Pending") : `${a.score}/${a.max_points}`}`
                    : ""}
                </summary>
                <QuizQuestionView
                  question={a}
                  language={language}
                  answer={a.answer}
                />
                <p>
                  {zh ? "你的回答" : "Your answer"}:{" "}
                  {typeof a.answer === "string"
                    ? a.answer
                    : a.answer
                        ?.map(
                          (id) =>
                            a.options.find((o) => o.option_id === id)?.label,
                        )
                        .join(", ") || (zh ? "未作答" : "Blank")}
                </p>
                {s.published_at ? (
                  <>
                    <p>
                      {a.correct_options?.length
                        ? `${zh ? "正确答案" : "Correct"}: ${a.options
                            .filter((o) =>
                              a.correct_options?.includes(o.option_id),
                            )
                            .map((o) => o.label)
                            .join(", ")}`
                        : ""}
                    </p>
                    {a.explanation ? <QuizText text={a.explanation} /> : null}
                    {a.comment ? (
                      <p>
                        {zh ? "老师反馈" : "Teacher feedback"}: {a.comment}
                      </p>
                    ) : null}
                  </>
                ) : null}
              </details>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className={styles.timer}>
            <span>
              {zh ? "考试剩余" : "Exam remaining"}
              <strong>{formatTime(totalRemaining)}</strong>
            </span>
            <span>
              {zh ? "本题剩余" : "Question remaining"}
              <strong>{q ? formatTime(questionRemaining) : "—"}</strong>
            </span>
          </div>
          <ol
            className={styles.progress}
            aria-label={zh ? "答题进度" : "Progress"}
          >
            {Array.from({ length: s.question_count }, (_, i) => (
              <li
                key={i}
                data-state={
                  i < s.attempt!.locked_count
                    ? "locked"
                    : i === q?.position
                      ? "current"
                      : "future"
                }
                aria-label={`${i + 1}: ${i < s.attempt!.locked_count ? (zh ? "已锁定" : "Locked") : i === q?.position ? (zh ? "当前题" : "Current") : zh ? "未打开" : "Unopened"}`}
              >
                {i + 1}
              </li>
            ))}
          </ol>
          {!s.attempt.can_edit && totalRemaining > 0 ? (
            <Notice>
              {zh
                ? "此账号正在另一设备作答。接管后该设备将停止编辑，计时和题序保持不变。"
                : "Another device is editing. Taking over disables its edits and preserves timers and order."}
              <Button
                disabled={busy || !connection}
                onClick={() => setConfirm("takeover")}
              >
                {zh ? "在此设备继续" : "Continue on this device"}
              </Button>
            </Notice>
          ) : null}
          {q ? (
            <div
              onCompositionStartCapture={() => {
                compositionActive.current = true;
                setComposing(true);
                clearTimeout(saveTask.current);
              }}
              onCompositionEndCapture={() => {
                compositionActive.current = false;
                setComposing(false);
              }}
            >
              <h3>
                {q.position + 1} / {s.question_count} · {q.max_points}{" "}
                {zh ? "分" : "points"}
              </h3>
              <QuizQuestionView
                question={q}
                language={language}
                answer={draft?.answer ?? q.saved_answer}
                disabled={readOnly}
                onChange={(answer) =>
                  persistDraft({
                    questionId: q.question_id,
                    answer,
                    ...(Array.isArray(answer)
                      ? {
                          selectedOptions: q.options
                            .filter((o) => answer.includes(o.option_id))
                            .map((o) => `${o.label}. ${o.text[language]}`),
                        }
                      : {}),
                    epoch: s.attempt!.editor_epoch,
                    dirty: true,
                  })
                }
              />
              {q.type === "free_text" ? (
                <p className={overLimit ? styles.warning : styles.muted}>
                  {length.count}/{length.limit} ·{" "}
                  {overLimit
                    ? zh
                      ? "超出限制，草稿已保留；缩短后才能保存。"
                      : "Over limit. Draft retained; shorten it to save."
                    : zh
                      ? "中文按非空白字符、英文按词计数。"
                      : "Chinese: non-space characters. English: words."}
                </p>
              ) : null}
              <p className={styles.status} role="status">
                {draft?.dirty
                  ? zh
                    ? "本机草稿 · 尚未保存到服务器"
                    : "Local draft · not yet saved to server"
                  : (zh ? "服务器保存版本" : "Server-saved version") +
                    ` ${q.saved_version}`}{" "}
                {status}
              </p>
              <footer className={styles.footer}>
                <Button
                  variant="secondary"
                  disabled={
                    busy ||
                    composing ||
                    readOnly ||
                    !connection ||
                    overLimit ||
                    !draft?.dirty
                  }
                  onClick={() => void action("save")}
                >
                  {zh ? "立即保存" : "Save now"}
                </Button>
                <Button
                  disabled={
                    busy || composing || readOnly || !connection || overLimit
                  }
                  onClick={() => setConfirm("lock")}
                >
                  {q.position === s.question_count - 1
                    ? zh
                      ? "提交本题并交卷"
                      : "Lock answer and finish"
                    : zh
                      ? "提交本题，进入下一题"
                      : "Lock answer and continue"}
                </Button>
              </footer>
            </div>
          ) : (
            <Notice>
              {zh
                ? "本题已锁定。联网后打开下一题；总计时继续。"
                : "Question locked. The next question opens when connected; the exam clock continues."}
              <Button
                disabled={
                  busy ||
                  !connection ||
                  !s.attempt.can_edit ||
                  totalRemaining === 0
                }
                onClick={() => void action("next")}
              >
                {zh ? "继续下一题" : "Continue"}
              </Button>
            </Notice>
          )}
          <div className={styles.footer}>
            <details>
              <summary>{zh ? "考试规则" : "Exam rules"}</summary>
              <QuizText text={s.instructions[language]} />
              <p>
                {zh
                  ? "不可返回已锁定题目；离线、切屏与换设备均不会重置时间。"
                  : "Locked questions cannot be reopened. Timers keep running across disconnections and device changes."}
              </p>
            </details>
            <Button
              variant="secondary"
              disabled={
                busy ||
                composing ||
                !s.attempt.can_edit ||
                overLimit ||
                !connection
              }
              onClick={() => setConfirm("submit")}
            >
              {zh ? "提前交卷" : "Submit exam early"}
            </Button>
          </div>
        </>
      )}
      {retained.length ? (
        <details className={styles.warning}>
          <summary>
            {zh
              ? "查看未交卷的本机草稿"
              : "View local drafts excluded from submission"}
          </summary>
          <p>
            {zh
              ? "以下内容未被服务器确认为最终答案，不计入评分。"
              : "These drafts were not confirmed as final answers and are not scored."}
          </p>
          {retained.map((d) => (
            <pre
              key={`${d.questionId}:${d.epoch}`}
              className={styles.reviewAnswer}
            >
              {typeof d.answer === "string"
                ? d.answer
                : (d.selectedOptions ?? d.answer).join("\n") ||
                  (zh ? "未选择选项" : "No options selected")}
            </pre>
          ))}
        </details>
      ) : null}
      <ConfirmDialog
        open={confirm !== null}
        title={
          confirm === "takeover"
            ? zh
              ? "接管作答"
              : "Take over"
            : confirm === "submit"
              ? zh
                ? "提前交卷"
                : "Submit exam"
              : zh
                ? "锁定本题"
                : "Lock this answer"
        }
        description={
          confirm === "takeover"
            ? zh
              ? "将使用当前题目和剩余时间，其他设备无法继续编辑。"
              : "Continue with the same question and remaining time. Other devices cannot edit."
            : confirm === "submit"
              ? zh
                ? "保存当前有效答案并交卷。未打开的题目记为未作答，之后不能返回。"
                : "Save the current valid answer and submit. Unopened questions count as missing. You cannot return."
              : zh
                ? "保存并锁定本题答案，之后不能返回修改。"
                : "Save and lock this answer. It cannot be edited again."
        }
        confirmLabel={zh ? "确认" : "Confirm"}
        cancelLabel={zh ? "取消" : "Cancel"}
        variant="primary"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) void action(confirm);
          setConfirm(null);
        }}
      />
    </section>
  );
}
function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
