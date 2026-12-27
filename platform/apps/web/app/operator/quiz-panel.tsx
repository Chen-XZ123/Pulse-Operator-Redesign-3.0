"use client";
import { useCallback, useEffect, useRef, useState, useId } from "react";
import { QuizTimingReview } from "./quiz-library";
import * as api from "@classroom-tool/api-client";
import { readOwnedQuiz } from "../../lib/quiz/client";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { subscribeAnonymousInvalidation } from "../../lib/anonymous/session-vault";
import { useI18n } from "../_components/i18n";
import { Button, Notice, ConfirmDialog } from "../_components/ui";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";
import {
  readStoredIdempotentCommands,
  runStoredIdempotentCommand,
} from "../_components/auth/session-client";
import { assertSessionWriteLease } from "../_components/auth/write-lease";
import { clientOptions } from "./operator-client";
import {
  QuizQuestionView,
  QuizText,
  type QuizLanguage,
} from "../_components/quiz/question";
import { ServerDeadline } from "../_components/server-deadline";
import styles from "../_components/quiz/quiz.module.css";

type PrivateQuestion = api.QuizDefinition["questions"][number];
function previewQuestion(q: PrivateQuestion): api.QuizPublicQuestion {
  return {
    question_id: q.id,
    type: q.type,
    max_points: q.points,
    body: q.body,
    options: q.options.map((o, i) => ({
      option_id: o.id,
      label: String.fromCharCode(65 + i),
      text: o.text,
      ...(o.cells ? { cells: o.cells } : {}),
    })),
    ...(q.tableHeaders ? { table_headers: q.tableHeaders } : {}),
    response_limits: q.limits,
    max_selections: q.maxSelections,
    correct_options: q.correctOptions,
    explanation: q.explanation,
  };
}
export function QuizPanel({
  accountId,
  courseId,
  sessionId,
  classState,
  onOpenLibrary,
  onRefresh,
}: {
  accountId: string;
  courseId: string;
  sessionId: string;
  classState: string;
  onOpenLibrary?: () => void;
  onRefresh: () => Promise<void>;
}) {
  const lease = useSessionWriteLease();
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const [list, setList] = useState<api.QuizHeader[]>([]),
    [id, setId] = useState(""),
    [snapshot, setSnapshot] = useState<api.QuizTeacherSnapshot>(),
    [questionIndex, setQuestionIndex] = useState(0),
    [language, setLanguage] = useState<QuizLanguage>(locale),
    [busy, setBusy] = useState(false),
    [pauseStudentAssistant, setPauseStudentAssistant] = useState(true),
    [startUnresolved, setStartUnresolved] = useState(false),
    [rejectedStarts, setRejectedStarts] = useState<ReadonlySet<string>>(
      () => new Set(),
    ),
    [error, setError] = useState(""),
    [confirm, setConfirm] = useState<"start" | "end" | "publish" | null>(null);
  const abort = useRef(new AbortController());
  const alive = useRef(true),
    locked = useRef(false),
    retry = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    abort.current = controller;
    const invalidate = () => {
      controller.abort();
      alive.current = false;
      setList([]);
      setSnapshot(undefined);
      setError("");
    };
    const remove = subscribeSessionBoundary(invalidate),
      removeCross = subscribeAnonymousInvalidation(invalidate);
    return () => {
      controller.abort();
      remove();
      removeCross();
    };
  }, []);
  const selectedId = useRef(id);
  selectedId.current = id;
  const refresh = useCallback(async () => {
    if (abort.current.signal.aborted) return;
    const next = await readOwnedQuiz(accountId, abort.current.signal, (opts) =>
      api.listTeacherQuizzes(courseId, sessionId, opts),
    );
    if (!alive.current) return;
    setList(next.quizzes);
    if (!next.quizzes.some(q => q.instance_id === selectedId.current)) {
      setId(next.quizzes[0]?.instance_id ?? "");
      setSnapshot(undefined);
      return;
    }
    if (id) {
      const s = await readOwnedQuiz(accountId, abort.current.signal, (opts) =>
        api.getTeacherQuiz(courseId, sessionId, id, opts),
      );
      if (alive.current && selectedId.current === id) setSnapshot(s);
    }
  }, [accountId, courseId, sessionId, id]);
  useEffect(() => {
    alive.current = true;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        await refresh();
      } catch {
        if (!stopped)
          setError(zh ? "读取失败，请重试。" : "Could not load. Retry.");
      }
      if (!stopped) timer = setTimeout(() => void poll(), 3000);
    };
    void poll();
    const changed = () => void refresh().catch(() => undefined);
    window.addEventListener("pulse-demo-state", changed);
    return () => {
      window.removeEventListener("pulse-demo-state", changed);
      stopped = true;
      alive.current = false;
      clearTimeout(timer);
    };
  }, [refresh, zh]);
  useEffect(() => {
    const prefix = `quiz.teacher:${accountId}:${courseId}:${sessionId}:start:`;
    const saved = readStoredIdempotentCommands(prefix).find(
      (command) => command.ownerAccount === accountId,
    );
    if (!saved || !saved.payload || typeof saved.payload !== "object") return;
    const body = saved.payload as Record<string, unknown>;
    const instanceId = saved.storageKey.slice(prefix.length);
    if (
      !/^[0-9a-f-]{36}$/iu.test(instanceId) ||
      body.action !== "start" ||
      !Number.isSafeInteger(body.expectedVersion) ||
      typeof body.pause_student_assistant !== "boolean"
    )
      return;
    const payload = {
      action: "start" as const,
      expectedVersion: body.expectedVersion as number,
      pause_student_assistant: body.pause_student_assistant,
    };
    setId(instanceId);
    setStartUnresolved(true);
    setError(
      zh
        ? "上次开始考试的结果尚未确认。请重试原操作。"
        : "The previous exam start is not confirmed. Retry the original action.",
    );
    retry.current = () =>
      perform(`start:${instanceId}`, payload, (csrf, key) =>
        api.controlQuiz(
          courseId,
          sessionId,
          instanceId,
          payload,
          csrf,
          key,
          clientOptions,
        ),
      );
  }, [accountId, courseId, sessionId, zh]);
  async function perform(
    slot: string,
    payload: unknown,
    action: (csrf: string, key: string) => Promise<unknown>,
    done?: (result: unknown) => void,
  ) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    const run = async () => {
      await perform(slot, payload, action, done);
    };
    try {
      assertSessionWriteLease(lease, accountId);
      const result = await runStoredIdempotentCommand(
        lease,
        `quiz.teacher:${accountId}:${courseId}:${sessionId}:${slot}`,
        payload,
        action,
        refresh,
      );
      if (!alive.current) return;
      retry.current = null;
      setStartUnresolved(false);
      done?.(result);
      await refresh();
      await onRefresh();
    } catch (e) {
      if (alive.current) {
        const isStart =
          slot.startsWith("start:") &&
          typeof payload === "object" &&
          payload !== null &&
          "action" in payload &&
          payload.action === "start";
        const rejectedStartOptions =
          isStart && e instanceof api.ApiClientError && e.status === 400;
        // A strict older API has rejected this attempt. Its stored command
        // has been cleared, so retrying would silently mint a different key.
        retry.current = rejectedStartOptions ? null : run;
        if (rejectedStartOptions)
          setRejectedStarts((previous) =>
            new Set(previous).add(slot.slice("start:".length)),
          );
        if (isStart)
          setStartUnresolved(
            !(e instanceof api.ApiClientError) ||
              e.status >= 500 ||
              e.status === 401 ||
              e.status === 403,
          );
        setError(
          e instanceof api.QuizImportClientError
            ? `${e.field} · ${zh ? "行" : "line"} ${e.line}: ${e.detail}`
            : rejectedStartOptions
              ? zh
                ? "服务器未接受本次开始选项。请刷新页面或联系管理员升级；不会改用其他暂停选项重试。"
                : "The server did not accept these start options. Refresh or ask an administrator to update it. The pause choice will not be changed."
              : e instanceof api.ApiClientError
                ? zh
                  ? `操作未完成（${e.code}），请检查课堂状态后重试。`
                  : `Action failed (${e.code}). Check class state and retry.`
                : zh
                  ? "连接中断。可以重试原操作；已确认的结果不会重复写入。"
                  : "Connection interrupted. Retry the same action safely.",
        );
      }
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  }
  const definition = snapshot?.definition;
  const selected =
    definition?.questions[questionIndex] ?? definition?.questions[0];
  async function present() {
    if (!snapshot) return;
    const consoleState = await api.readTeachingConsole(
      courseId,
      sessionId,
      clientOptions,
    );
    const body: api.TeachingConsoleControl = {
      expected_revision: consoleState.public.revision,
      mode: snapshot.published_at ? "results" : "activity",
      position: null,
      activity_kind: "quiz",
      activity_id: id,
    };
    await perform("present", body, (csrf, key) =>
      api.controlTeachingConsole(
        courseId,
        sessionId,
        body,
        csrf,
        key,
        clientOptions,
      ),
    );
  }
  const act = (action: "start" | "end" | "publish") => {
    if (!snapshot || (action === "start" && rejectedStarts.has(id))) return;
    const body = {
      action,
      expectedVersion: snapshot.version,
      ...(action === "start"
        ? { pause_student_assistant: pauseStudentAssistant }
        : {}),
    };
    void perform(
      action === "start" ? `start:${id}` : "control",
      body,
      (csrf, key) =>
        api.controlQuiz(
          courseId,
          sessionId,
          id,
          body,
          csrf,
          key,
          clientOptions,
        ),
    );
  };
  const page = (index: number) => {
    if (!snapshot) return;
    const body = {
      action: "page" as const,
      expectedVersion: snapshot.version,
      questionId: index < 0 ? null : snapshot.definition.questions[index]!.id,
    };
    void perform("page", body, (csrf, key) =>
      api.controlQuiz(courseId, sessionId, id, body, csrf, key, clientOptions),
    );
  };
  const focusIndex =
    snapshot?.definition.questions.findIndex(
      (q) => q.id === snapshot.focused_question_id,
    ) ?? -1;
  return (
    <section className={styles.panel} aria-label="Quiz teacher">
      <header className={styles.header}>
        <div>
          <small className={styles.eyebrow}>
            Quiz · {zh ? "学习检查" : "Learning check"}
          </small>
          <h2>
            {zh ? "独立作答，按标准确认" : "Independent work, clear feedback"}
          </h2>
        </div>
        <label>
          {zh ? "试卷" : "Exam"}
          <select
            aria-label={zh ? "选择试卷" : "Select exam"}
            value={id}
            disabled={busy || startUnresolved}
            onChange={(e) => {
              setSnapshot(undefined);
              setQuestionIndex(0);
              setId(e.target.value);
            }}
          >
            <option value="">
              {zh ? "选择已添加的试卷" : "Select an added exam"}
            </option>
            {list.map((q) => (
              <option key={q.instance_id} value={q.instance_id}>
                {q.title[locale]} · {q.state}
              </option>
            ))}
          </select>
        </label>
      </header>
      {error ? (
        <Notice tone="error" announce>
          {error}
          {retry.current ? (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void retry.current?.()}
            >
              {zh ? "重试原操作" : "Retry action"}
            </Button>
          ) : null}
        </Notice>
      ) : null}
      {!id ? (
        onOpenLibrary ? (
          <Button variant="secondary" disabled={busy} onClick={onOpenLibrary}>
            {zh ? "从 Quiz 库添加" : "Add from Quiz library"}
          </Button>
        ) : (
          <Notice>{zh ? "本堂未添加 Quiz。可在备课时从 Quiz 库添加。" : "No quiz was added during preparation."}</Notice>
        )
      ) : null}
      {definition ? (
        <div className={styles.stack}>
          <div className={styles.row}>
            <strong>{definition.title[language]}</strong>
            <span>
              {definition.questions.length} {zh ? "题" : "questions"} ·{" "}
              {definition.totalPoints} {zh ? "分" : "points"}
            </span>
            <select
              aria-label={zh ? "试卷语言" : "Exam language"}
              value={language}
              onChange={(e) => setLanguage(e.target.value as QuizLanguage)}
            >
              <option value="zh-CN">中文</option>
              <option value="en">English</option>
            </select>
          </div>
          {snapshot?.state === "ready" && snapshot.library_revision ? (
            <QuizTimingReview
              key={`${snapshot.instance_id}:${snapshot.version}`}
              snapshot={snapshot}
              busy={busy}
              onSave={(overrides) => {
                const body = {
                  expected_version: snapshot.version,
                  library_revision: snapshot.library_revision!,
                  timing_overrides: overrides,
                };
                void perform("timing", body, (csrf, key) =>
                  api.reviewQuizTiming(
                    courseId,
                    sessionId,
                    id,
                    body,
                    csrf,
                    key,
                    clientOptions,
                  ),
                );
              }}
            />
          ) : null}
          {snapshot ? (
            <>
              <div className={styles.row}>
                <strong>
                  {snapshot.state === "ready"
                    ? zh
                      ? "已就绪"
                      : "Ready"
                    : snapshot.state === "running"
                      ? zh
                        ? "进行中"
                        : "Running"
                      : zh
                        ? "已结束"
                        : "Ended"}
                </strong>
                <span>
                  {
                    snapshot.attempts.filter((a) => a.state === "submitted")
                      .length
                  }
                  /{snapshot.attempts.length} {zh ? "已交卷" : "submitted"}
                </span>
                <ServerDeadline
                  closesAt={snapshot.deadline}
                  serverTime={snapshot.server_time}
                  open={snapshot.state === "running"}
                />
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    void present().catch(() =>
                      setError(
                        zh
                          ? "无法切换大屏，请重试。"
                          : "Could not present. Retry.",
                      ),
                    )
                  }
                >
                  {zh ? "展示到大屏" : "Show on display"}
                </Button>
                {snapshot.state === "ready" ? (
                  <Button
                    disabled={
                      busy ||
                      startUnresolved ||
                      rejectedStarts.has(id) ||
                      classState !== "active" ||
                      snapshot.review_required
                    }
                    onClick={() => {
                      setPauseStudentAssistant(true);
                      setConfirm("start");
                    }}
                  >
                    {zh ? "统一开始考试" : "Start exam"}
                  </Button>
                ) : snapshot.state === "running" ? (
                  <Button
                    disabled={busy || startUnresolved}
                    onClick={() => setConfirm("end")}
                  >
                    {zh ? "结束考试" : "End exam"}
                  </Button>
                ) : !snapshot.published_at ? (
                  <Button disabled={busy} onClick={() => setConfirm("publish")}>
                    {zh ? "公布结果" : "Publish results"}
                  </Button>
                ) : (
                  <span>{zh ? "结果已公布" : "Results published"}</span>
                )}
              </div>
              {snapshot.published_at ? (
                <div className={styles.row}>
                  <Button
                    variant="secondary"
                    disabled={busy || focusIndex < 0}
                    onClick={() => page(focusIndex - 1)}
                  >
                    {zh ? "上一页" : "Previous"}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => page(-1)}
                  >
                    {zh ? "题目总览" : "Overview"}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={
                      busy || focusIndex >= definition.questions.length - 1
                    }
                    onClick={() => page(focusIndex + 1)}
                  >
                    {zh ? "下一页" : "Next"}
                  </Button>
                </div>
              ) : null}
            </>
          ) : null}
          <details>
            <summary>
              {zh
                ? "试卷预览 · 答案与评分标准仅教师可见"
                : "Preview · answers and rubrics are teacher only"}
            </summary>
            <div className={styles.row}>
              {definition.questions.map((q, i) => (
                <Button
                  variant="secondary"
                  key={q.id}
                  onClick={() => setQuestionIndex(i)}
                  aria-pressed={selected?.id === q.id}
                >
                  {i + 1}
                </Button>
              ))}
            </div>
            {selected ? (
              <article className={styles.card}>
                <h3>
                  {questionIndex + 1} · {selected.points} {zh ? "分" : "points"}
                </h3>
                <QuizQuestionView
                  question={previewQuestion(selected)}
                  language={language}
                />
                <details>
                  <summary>
                    {zh ? "答案与评分标准" : "Answers and assessment"}
                  </summary>
                  <QuizText text={selected.explanation} />
                  <QuizText text={selected.assessment} />
                </details>
              </article>
            ) : null}
          </details>
          {snapshot?.non_participants.length ? (
            <details>
              <summary>
                {zh ? "未参与" : "Not started"} ·{" "}
                {snapshot.non_participants.length}
              </summary>
              <ul>
                {snapshot.non_participants.map((p) => (
                  <li key={p.roster_member_id}>
                    {p.display_name} ·{" "}
                    {zh
                      ? "未参与，不生成空卷"
                      : "Not started; no attempt created"}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {snapshot?.state === "ended" ? (
            <section className={styles.stack}>
              <h3>{zh ? "简答题手动评分" : "Short answer review"}</h3>
              <p>
                {zh
                  ? "逐项选择得分，确认后对学生生效。尚未确认的简答题保持“待评分”，不按 0 分处理。"
                  : "Select each rubric score and confirm. Unreviewed answers remain pending, not zero."}
              </p>
              {snapshot.attempts.flatMap((a) =>
                a.answers
                  .filter((answer) =>
                    ["pending", "confirmed"].includes(
                      answer.score_status ?? "",
                    ),
                  )
                  .map((answer) => {
                    const q = definition.questions.find(
                      (q) => q.id === answer.question_id,
                    )!;
                    return (
                      <RubricCard
                        key={`${a.attempt_id}:${answer.question_id}:${answer.grading_version}`}
                        name={a.display_name}
                        question={q}
                        answer={answer}
                        language={language}
                        busy={busy}
                        onConfirm={(criteria, comment) => {
                          const body = {
                            attemptId: a.attempt_id,
                            questionId: q.id,
                            expectedVersion: answer.grading_version,
                            criteria,
                            comment,
                          };
                          void perform(
                            `grade:${a.attempt_id}:${q.id}`,
                            body,
                            (csrf, key) =>
                              api.gradeQuiz(
                                courseId,
                                sessionId,
                                id,
                                body,
                                csrf,
                                key,
                                clientOptions,
                              ),
                          );
                        }}
                      />
                    );
                  }),
              )}
            </section>
          ) : null}
        </div>
      ) : null}
      <ConfirmDialog
        open={confirm !== null}
        title={
          confirm === "start"
            ? zh
              ? "开始考试"
              : "Start exam"
            : confirm === "end"
              ? zh
                ? "结束考试"
                : "End exam"
              : zh
                ? "公布结果"
                : "Publish results"
        }
        description={
          confirm === "start"
            ? zh
              ? "所有同学共享总截止时间；题目和选项按账号随机排列，开始后时间不可修改。"
              : "Everyone shares the exam deadline. Stable question and option order is randomized per account. Timing cannot be changed after starting."
            : confirm === "end"
              ? zh
                ? "将锁定所有同学在服务器上最后保存的答案并交卷。"
                : "Freeze the last server-saved answers and submit every attempt."
              : zh
                ? "公布答案、客观题分数和已确认的简答题分数。待评分项会明确标注。"
                : "Release answers, objective scores and confirmed rubric scores. Pending items stay marked."
        }
        confirmLabel={zh ? "确认" : "Confirm"}
        cancelLabel={zh ? "取消" : "Cancel"}
        variant="primary"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) act(confirm);
          setConfirm(null);
        }}
      >
        {confirm === "start" ? (
          <label className={styles.option}>
            <input
              type="checkbox"
              checked={pauseStudentAssistant}
              onChange={(event) =>
                setPauseStudentAssistant(event.target.checked)
              }
            />
            <span>
              {zh ? "暂停学生助手" : "Pause student assistants"}
              <small className={styles.muted}>
                {zh
                  ? "（仅本次考试；教师助手不受影响）"
                  : " (for this exam; your own assistant is unaffected)"}
              </small>
            </span>
          </label>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}
function RubricCard({
  name,
  question,
  answer,
  language,
  busy,
  onConfirm,
}: {
  name: string;
  question: PrivateQuestion;
  answer: api.QuizTeacherSnapshot["attempts"][number]["answers"][number];
  language: QuizLanguage;
  busy: boolean;
  onConfirm: (criteria: Record<string, number>, comment: string) => void;
}) {
  const group = useId();
  const zh = language === "zh-CN";
  const [scores, setScores] = useState<Record<string, number>>(
      answer.rubric_scores ?? {},
    ),
    [comment, setComment] = useState(answer.comment ?? "");
  const criteria =
    question.scoring.method === "rubric" ? question.scoring.criteria : {};
  return (
    <article className={styles.card}>
      <header className={styles.header}>
        <h4>
          {name} · {question.id}
        </h4>
        <span>
          {answer.score_status === "confirmed"
            ? `${answer.score}/${question.points}`
            : zh
              ? "待确认"
              : "Pending"}
        </span>
      </header>
      <div className={styles.reviewAnswer}>
        {typeof answer.answer === "string" ? answer.answer : ""}
      </div>
      <details>
        <summary>{zh ? "评分标准" : "Assessment criteria"}</summary>
        <QuizText text={question.assessment} />
      </details>
      <div className={styles.rubric}>
        {Object.entries(criteria).map(([key, max]) => (
          <fieldset key={key}>
            <legend>{key}</legend>
            {[0, max].map((n) => (
              <label key={n}>
                <input
                  type="radio"
                  name={`${group}-${key}`}
                  value={n}
                  checked={scores[key] === n}
                  disabled={busy}
                  onChange={() => setScores((s) => ({ ...s, [key]: n }))}
                />
                {n} {zh ? "分" : "points"}
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <label>
        {zh ? "反馈（可选）" : "Feedback (optional)"}
        <textarea
          maxLength={2000}
          value={comment}
          disabled={busy}
          onChange={(e) => setComment(e.target.value)}
        />
      </label>
      <Button
        disabled={
          busy || Object.keys(criteria).some((k) => scores[k] === undefined)
        }
        onClick={() => onConfirm(scores, comment)}
      >
        {answer.score_status === "confirmed"
          ? zh
            ? "确认修改"
            : "Confirm revision"
          : zh
            ? "确认评分"
            : "Confirm score"}
      </Button>
    </article>
  );
}
