"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import {
  ApiClientError,
  getSession,
  type TeacherControlState,
} from "@classroom-tool/api-client";
import { useEffect, useRef, useState } from "react";
import {
  loadAnonymousScope,
  obtainCapability,
  readOwnAnonymousAnswer,
  sendAnonymousAnswer,
  AnonymousProtocolError,
  type AnonymousScope,
  type AnonymousSavedCapability,
} from "../../lib/anonymous/protocol";
import {
  withAnonymousVault,
  subscribeAnonymousInvalidation,
  anonymousStorageSupported,
  AnonymousLocalError,
  type AnonymousDraftWriter,
} from "../../lib/anonymous/session-vault";
import { readSessionCsrfToken } from "../_components/auth/session-client";
import { ServerDeadline } from "../_components/server-deadline";
import { useI18n } from "../_components/i18n";
import { Button, Notice, TaskCard, ErrorSummary } from "../_components/ui";
import {
  SurveyQuestionField,
  initialSurveyAnswers,
  validateSurveyAnswers,
  type SurveyQuestion,
  type SurveyValidationError,
} from "./survey-form";
import styles from "./student.module.css";

// Stored only inside the existing opaque capability vault. Never exported in a
// recovery code or sent to eligibility/content endpoints.
type DraftCapability = AnonymousSavedCapability & {
  local_draft?: {
    configuration_digest: string;
    answers: Record<string, unknown>;
    version: number;
  };
};
const apiBase = process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();
async function probe(signal: AbortSignal): Promise<string | null> {
  try {
    return (
      await getSession({ ...(apiBase ? { baseUrl: apiBase } : {}), signal })
    ).account_id;
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) return null;
    throw error;
  }
}

export function AnonymousSurveyPanel({
  scopeId,
  accountId,
  title,
  questions,
  activityState,
  activityPaused = false,
  submissionAvailable = true,
  teacherControl,
  serverTime,
  onSubmittedState,
  onUnsettledChange,
}: {
  readonly scopeId: string;
  readonly accountId: string | null;
  readonly title: string;
  readonly questions: readonly SurveyQuestion[];
  readonly activityState: string;
  readonly activityPaused?: boolean | undefined;
  readonly submissionAvailable?: boolean;
  readonly teacherControl?: TeacherControlState | undefined;
  readonly serverTime?: string | undefined;
  readonly onUnsettledChange?: ((unsettled: boolean) => void) | undefined;
  readonly onSubmittedState?: ((submitted: boolean) => void) | undefined;
}) {
  const writeLease = useSessionWriteLease();

  const { locale, t } = useI18n();
  const zh = locale === "zh-CN";
  const copy = zh
    ? {
        anonymous: "匿名回答",
        privacy:
          "教师只能看到匿名总人数；关闭后统一查看最终回答。开放期间可以修改同一份回答。",
        local:
          "已确认的回答会保存在云端。换设备后使用同一账号返回课堂；未提交的内容需要重新填写。",
        prepare: "正在准备匿名回答…",
        reload: "重新加载这份回答",
        send: "提交匿名回答",
        update: "保存修改",
        sending: "正在确认…",
        saved: "回答已保存。",
        closed: "回答已截止，只能回看。",
        pending: "上次提交结果尚未确认，请先恢复原请求。",
        retry: "确认上次提交",
        errorTitle: "请检查回答",
        unavailable: "暂时无法确认。请重试，已保存的匿名凭证会继续使用。",
        rejected:
          "无法参加这份问卷。请确认使用原账号并已签到；旧版匿名问卷仅能在原浏览器继续。",
        storage:
          "此浏览器暂时无法安全保存匿名凭证。请使用允许本地存储的浏览器重试。",
        changed: "登录状态已改变。请在当前账号下重新打开活动。",
        conflict: "这份回答已在另一处更新。请重新加载后再修改。",
        invalid: "无法确认这份回答，请返回课堂后重试。",
      }
    : {
        anonymous: "Anonymous response",
        privacy:
          "The teacher sees only the total count while open. Final responses are shown together after closing. You can edit your response while open.",
        local:
          "Confirmed answers are saved online. Return with the same account on another device; unsubmitted edits must be entered again.",
        prepare: "Preparing your anonymous response…",
        reload: "Reload this response",
        send: "Submit anonymous response",
        update: "Save changes",
        sending: "Confirming…",
        saved: "Response saved.",
        closed: "Responses have closed. You can still read your answer.",
        pending:
          "The previous submission is unconfirmed. Recover the original request first.",
        retry: "Confirm previous submission",
        errorTitle: "Review your answers",
        unavailable:
          "The result could not be confirmed. Retry with the same saved credential.",
        rejected:
          "This questionnaire is unavailable. Check your original account and attendance. Older anonymous questionnaires require the original browser.",
        storage:
          "This browser cannot safely save anonymous credentials. Retry in a browser with local storage enabled.",
        changed:
          "Your sign-in has changed. Reopen the activity with the current account.",
        conflict:
          "This response was updated elsewhere. Reload it before editing again.",
        invalid:
          "This response could not be verified. Return to the classroom and retry.",
      };
  const [scope, setScope] = useState<AnonymousScope>();
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [version, setVersion] = useState(0);
  useEffect(() => {
    onSubmittedState?.(version > 0);
  }, [version, onSubmittedState]);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState(false);
  const [errors, setErrors] = useState<Record<string, SurveyValidationError>>(
    {},
  );
  const [announcement, setAnnouncement] = useState("");
  const operation = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const errorSummary = useRef<HTMLElement>(null);
  const busyRef = useRef(false);
  const draftWrites = useRef<Promise<void>>(Promise.resolve());
  const draftWriter = useRef<AnonymousDraftWriter | undefined>(undefined);
  const draftOwner = useRef<AbortController | undefined>(undefined);
  const draftAnswers = useRef<Record<string, unknown>>({});
  async function saveDraft(next: Record<string, unknown>) {
    const writer = draftWriter.current;
    if (!writer || !ready) return;
    const signal = operation.current?.signal;
    draftWrites.current = draftWrites.current
      .catch(() => undefined)
      .then(() => writer(next));
    try {
      await draftWrites.current;
    } catch {
      if (mounted.current && !signal?.aborted) {
        setMessage(copy.storage);
        setFailure(true);
      }
    }
  }
  const closed =
    activityPaused ||
    scope?.activity_paused ||
    activityState !== "open" ||
    (scope && scope.state !== "open");

  function clearSensitiveView() {
    draftOwner.current?.abort();
    draftWriter.current = undefined;
    setAnswers({});
    draftAnswers.current = {};
    setVersion(0);
    setReady(false);
    setPending(false);
    setErrors({});
    setAnnouncement("");
  }
  function errorMessage(error: unknown): string {
    if (error instanceof AnonymousLocalError)
      return error.code === "session_changed" ? copy.changed : copy.storage;
    if (error instanceof AnonymousProtocolError) {
      if (error.code === "rejected") return copy.rejected;
      if (
        error.code === "recovery_invalid" ||
        error.code === "invalid_capability"
      )
        return copy.invalid;
      if (error.code === "closed") return copy.closed;
      if (error.code === "conflict") return copy.conflict;
    }
    return copy.unavailable;
  }
  async function perform(action: "load" | "submit" | "retry") {
    if (busyRef.current || (action !== "load" && !submissionAvailable)) return;
    if (action === "submit") {
      const invalid = validateSurveyAnswers(questions, answers);
      if (Object.keys(invalid).length) {
        setErrors(invalid);
        requestAnimationFrame(() => errorSummary.current?.focus());
        return;
      }
    }
    busyRef.current = true;
    const controller = new AbortController();
    setBusy(true);
    setFailure(false);
    setMessage("");
    try {
      if (!anonymousStorageSupported()) throw new AnonymousLocalError();
      await draftWrites.current.catch(() => undefined);
      if (!mounted.current) return;
      // Flush local edits before a read can restore them. A failed network read
      // must not revoke the already verified screen's offline draft writer.
      operation.current?.abort();
      operation.current = controller;
      await withAnonymousVault<DraftCapability, void>(
        scopeId,
        accountId,
        probe,
        async (vault) => {
          const currentScope = await loadAnonymousScope(scopeId, vault.signal);
          let record = (await obtainCapability(
            vault,
            currentScope,
            vault.authenticated ? readSessionCsrfToken(writeLease) : undefined,
          )) as DraftCapability;
          const sent =
            action === "submit" ||
            action === "retry" ||
            Boolean(record.pending);
          if (action === "submit" || action === "retry" || record.pending) {
            record = await sendAnonymousAnswer(
              vault,
              record,
              action === "submit" ? answers : undefined,
              action === "submit" ? version : undefined,
            );
          }
          const answer = await readOwnAnonymousAnswer(record, vault.signal);
          // Clear only after the original command and authoritative answer are confirmed.
          if (sent && !record.pending) {
            delete record.local_draft;
            await vault.save(record);
          }
          const draft = record.local_draft;
          const restored =
            draft?.configuration_digest === currentScope.configuration_digest &&
            draft.version === answer.version &&
            draft.answers !== null &&
            typeof draft.answers === "object" &&
            !Array.isArray(draft.answers) &&
            Object.keys(draft.answers).every((id) =>
              questions.some((question) => question.question_id === id),
            )
              ? draft.answers
              : undefined;
          await vault.apply(() => {
            setScope({ ...currentScope, state: answer.state });
            draftAnswers.current =
              restored ?? answer.answers ?? initialSurveyAnswers(questions);
            setAnswers(draftAnswers.current);
            setVersion(answer.version);
            setReady(true);
            setPending(false);
            setErrors({});
            setMessage(answer.version > 0 ? copy.saved : "");
          });
          const owner = new AbortController();
          const writer = await vault.localDraftWriter(
            currentScope.configuration_digest,
            answer.version,
            owner.signal,
          );
          if (!mounted.current || controller.signal.aborted) {
            owner.abort();
            return;
          }
          draftOwner.current?.abort();
          draftOwner.current = owner;
          draftWriter.current = writer;
        },
        {
          signal: controller.signal,
        },
      );
    } catch (error) {
      if (mounted.current && !controller.signal.aborted) {
        setFailure(true);
        setMessage(errorMessage(error));
        if (error instanceof AnonymousProtocolError && error.code === "closed")
          setScope((current) =>
            current ? { ...current, state: "locked" } : current,
          );
        if (action === "submit" || action === "retry")
          setPending(
            !(
              error instanceof AnonymousProtocolError &&
              ["closed", "conflict", "invalid_answer"].includes(error.code)
            ),
          );
      }
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  useEffect(() => {
    mounted.current = true;
    const remove = subscribeAnonymousInvalidation(() => {
      clearSensitiveView();
      setMessage(copy.changed);
    });
    if (accountId) void perform("load");
    return () => {
      mounted.current = false;
      operation.current?.abort();
      draftOwner.current?.abort();
      draftWriter.current = undefined;
      remove();
    };
  }, [scopeId, accountId]);
  // Refresh only public lifecycle metadata. Draft answers and their CAS version stay untouched.
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      if (busyRef.current || !ready) return;
      void withAnonymousVault<AnonymousSavedCapability, void>(
        scopeId,
        accountId,
        probe,
        async (vault) => {
          const latest = await loadAnonymousScope(scopeId, vault.signal);
          await vault.apply(() => setScope(latest));
        },
        {
          signal: controller.signal,
        },
      ).catch(() => undefined);
    };
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [scopeId, accountId, ready]);

  useEffect(() => {
    onUnsettledChange?.(busy || pending || !ready);
  }, [busy, pending, ready, onUnsettledChange]);

  return (
    <TaskCard
      title={title}
      state={busy ? "pending" : closed ? "confirmed" : "active"}
      headingId={`anonymous-survey-${scopeId}`}
    >
      <p>
        <strong>{copy.anonymous}</strong>
      </p>
      {teacherControl && serverTime ? (
        <ServerDeadline
          closesAt={teacherControl.timer_deadline}
          teacherControl={teacherControl}
          serverTime={serverTime}
          open={activityState === "open"}
        />
      ) : null}
      <p>{copy.privacy}</p>
      <p className={styles.anonymousNote}>
        {scope?.recovery_mode === "legacy"
          ? zh
            ? "这份旧版匿名问卷仅支持在原浏览器继续，已保存的回答仍会保留。"
            : "Continue this older anonymous questionnaire in its original browser. Saved answers are retained."
          : copy.local}
      </p>
      {!submissionAvailable ? (
        <Notice>
          {zh
            ? "连接恢复后才能提交；可以继续填写本机草稿。"
            : "Submission resumes after reconnecting. You can continue your local draft."}
        </Notice>
      ) : null}
      {busy ? <p role="status">{copy.prepare}</p> : null}
      {message ? (
        <Notice tone={failure ? "error" : "info"} announce>
          {message}
        </Notice>
      ) : null}
      {closed ? <p>{copy.closed}</p> : null}
      {pending ? <Notice tone="warning">{copy.pending}</Notice> : null}
      {ready ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void perform("submit");
          }}
        >
          {Object.keys(errors).length > 0 ? (
            <ErrorSummary
              ref={errorSummary}
              heading={copy.errorTitle}
              items={Object.entries(errors).map(([questionId, error]) => ({
                fieldId: `anonymous-${scopeId}-${questionId}`,
                label: t(error.key, error.variables),
              }))}
            />
          ) : null}
          <div className={styles.surveyForm}>
            {questions.map((question, index) => (
              <SurveyQuestionField
                key={question.question_id}
                disabled={Boolean(closed || busy || pending)}
                error={errors[question.question_id]}
                fieldPrefix={`anonymous-${scopeId}`}
                index={index}
                question={question}
                value={answers[question.question_id]}
                onMoveAnnouncement={setAnnouncement}
                setValue={(value) => {
                  const next = {
                    ...draftAnswers.current,
                    [question.question_id]: value,
                  };
                  draftAnswers.current = next;
                  setAnswers(next);
                  void saveDraft(next);
                  setMessage("");
                  setErrors((current) => {
                    const next = { ...current };
                    delete next[question.question_id];
                    return next;
                  });
                }}
              />
            ))}
          </div>
          <p className={styles.anonymousVisuallyHidden} role="status">
            {announcement}
          </p>
          {!closed && !pending ? (
            <Button
              type="submit"
              disabled={busy || !submissionAvailable}
              pending={busy}
              pendingLabel={copy.sending}
            >
              {version ? copy.update : copy.send}
            </Button>
          ) : null}
        </form>
      ) : null}
      {pending ? (
        <Button
          disabled={busy || !submissionAvailable}
          onClick={() => void perform("retry")}
        >
          {copy.retry}
        </Button>
      ) : null}
      {!busy && (failure || !ready) && accountId ? (
        <Button variant="secondary" onClick={() => void perform("load")}>
          {copy.reload}
        </Button>
      ) : null}
    </TaskCard>
  );
}
