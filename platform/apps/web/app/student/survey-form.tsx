"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import { ServerDeadline } from "../_components/server-deadline";

import { ApiClientError, type ExitPulse } from "@classroom-tool/api-client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  useI18n,
  type MessageKey,
  type MessageVariables,
} from "../_components/i18n";
import {
  Button,
  ErrorSummary,
  Metric,
  Notice,
  StatusBadge,
  TaskCard,
  type ErrorSummaryItem,
} from "../_components/ui";
import {
  subscribeSessionBoundary,
  requestSessionRecheck,
} from "../_components/auth/session-boundary";
import {
  createBrowserProjectionRecovery,
  startAuthoritativeRestReconciliation,
} from "../../lib/realtime/projection-recovery";
import {
  loadSurvey,
  loadSurveyIdentity,
  recoverSurvey,
  submitSurvey,
} from "./student-client";
import {
  reconcileExitPulseAttempt,
  type ExitPulseAttempt as SavedAttempt,
  type ExitPulseAttemptStatus as AttemptStatus,
} from "./survey-attempt-reconciliation";
import { AnonymousSurveyPanel } from "./anonymous-survey-panel";
import styles from "./student.module.css";

type OperationContext = {
  readonly controller: AbortController;
  readonly generation: number;
};
type Message = {
  readonly key: MessageKey;
  readonly tone?: "error" | "info" | "success" | "warning";
  readonly time?: string;
};
export type SurveyValidationError = {
  readonly key: MessageKey;
  readonly variables: MessageVariables;
};

export type StudentSurveyState =
  | "idle"
  | "lobby"
  | "open"
  | "pending"
  | "unknown"
  | "confirmed"
  | "locked"
  | "closed";

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const apiBase =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() ?? "/api";
const storageKey = (accountId: string, id: string) =>
  `ct-s05.survey.v1:${accountId}:${id}`;

export function SurveyForm({
  active = false,
  discoveryFailed = false,
  displayNameReady = false,
  initialId = "",
  onAttemptConfirmed,
  onPseudonymousRequirementChange,
  onStateChange,
}: {
  readonly active?: boolean;
  readonly discoveryFailed?: boolean;
  readonly displayNameReady?: boolean;
  readonly initialId?: string;
  readonly onAttemptConfirmed?: () => void;
  readonly onPseudonymousRequirementChange?: (required: boolean) => void;
  readonly onStateChange?: (state: StudentSurveyState) => void;
}) {
  const writeLease = useSessionWriteLease();

  const { formatDateTime, locale, t } = useI18n();
  const [id, setId] = useState("");
  const [anonymousUnsettled, setAnonymousUnsettled] = useState(true);
  const [loadedSurveyId, setLoadedSurveyId] = useState("");
  const [loadedGeneration, setLoadedGeneration] = useState<number>();
  const [accountId, setAccountId] = useState("");
  const [courseReference, setCourseReference] = useState("");
  const [survey, setSurvey] = useState<ExitPulse>();
  const [anonymousConfirmed, setAnonymousConfirmed] = useState("");
  const anonymousId = survey?.exit_pulse_instance_id ?? "";
  const onAnonymousSubmitted = useCallback(
    (submitted: boolean) => setAnonymousConfirmed(submitted ? anonymousId : ""),
    [anonymousId],
  );
  const [attempt, setAttempt] = useState<SavedAttempt>();
  const [errors, setErrors] = useState<Record<string, SurveyValidationError>>(
    {},
  );
  const [message, setMessage] = useState<Message>();
  const [loading, setLoading] = useState(false);
  const [readAvailable, setReadAvailable] = useState(false);
  const accessDenied = useRef(false);
  const [rankingAnnouncement, setRankingAnnouncement] = useState("");
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const attemptWasEdited = useRef(false);
  const attemptStorageScope = useRef("");
  const initialLoad = useRef("");
  const operationContext = useRef<OperationContext>({
    controller: new AbortController(),
    generation: 0,
  });
  const errorSummary = useRef<HTMLElement>(null);

  useEffect(() => {
    if (operationContext.current.controller.signal.aborted) {
      operationContext.current = nextOperationContext(
        operationContext.current.generation,
      );
    }
    const unsubscribe = subscribeSessionBoundary(() => {
      accessDenied.current = true;
      setReadAvailable(false);
      replaceOperationContext();
      setId("");
      clearSurveyContext(true);
      setMessage(undefined);
      setRecoveryOpen(false);
    });
    return () => {
      unsubscribe();
      operationContext.current.controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!initialId || initialLoad.current === initialId) return;
    initialLoad.current = initialId;
    setId(initialId);
    void load(initialId);
  }, [initialId]);

  useEffect(() => {
    onStateChange?.(
      survey && !readAvailable
        ? "unknown"
        : survey?.participation_mode === "anonymous" && anonymousUnsettled
          ? "unknown"
          : survey?.participation_mode === "anonymous" &&
              anonymousConfirmed &&
              anonymousConfirmed === anonymousId
            ? "confirmed"
            : presentationState(survey, attempt),
    );
  }, [
    attempt?.status,
    readAvailable,
    onStateChange,
    survey?.state,
    survey?.participation_mode,
    anonymousConfirmed,
    anonymousUnsettled,
    anonymousId,
  ]);

  useEffect(() => {
    const required = Boolean(
      survey?.state === "open" &&
        survey.participation_mode === "pseudonymous" &&
        !survey.submission,
    );
    onPseudonymousRequirementChange?.(required);
    return () => onPseudonymousRequirementChange?.(false);
  }, [
    onPseudonymousRequirementChange,
    survey?.participation_mode,
    survey?.state,
    survey?.submission,
  ]);

  useEffect(() => {
    setRankingAnnouncement("");
  }, [locale]);

  useEffect(() => {
    const context = operationContext.current;
    if (
      survey?.participation_mode === "anonymous" ||
      !attempt ||
      !loadedSurveyId ||
      !accountId ||
      loadedGeneration !== context.generation ||
      context.controller.signal.aborted
    ) {
      return;
    }
    const nextStorageKey = storageKey(accountId, loadedSurveyId);
    attemptStorageScope.current = nextStorageKey;
    try {
      if (attempt.status === "confirmed")
        localStorage.removeItem(nextStorageKey);
      else localStorage.setItem(nextStorageKey, JSON.stringify(attempt));
    } catch {
      setMessage({ key: "student.survey.localUnavailable", tone: "warning" });
    }
  }, [accountId, attempt, loadedGeneration, loadedSurveyId]);

  useEffect(() => {
    const context = operationContext.current;
    if (
      !survey ||
      !courseReference ||
      loadedGeneration !== context.generation ||
      context.controller.signal.aborted
    ) {
      return;
    }
    const scope = {
      course_reference: courseReference,
      projection: "exit-pulse-state.v1",
      session_reference: survey.class_session_id,
    } as const;
    const query = new URLSearchParams(scope);
    const recovery = createBrowserProjectionRecovery<ExitPulse>({
      readSnapshot: async ({ signal }) => {
        const value = await loadSurvey(
          survey.exit_pulse_instance_id,
          AbortSignal.any([
            signal,
            context.controller.signal,
            ...(writeLease ? [writeLease.signal] : []),
          ]),
        );
        return { scope, value, version: value.version };
      },
      scope,
      streamUrl: `${apiBase.replace(/\/$/u, "")}/v1/realtime/projection-invalidations?${query.toString()}`,
    });
    const remove = recovery.subscribe((view) => {
      if (!isCurrentOperationContext(operationContext, context)) return;
      if (view.state === "unauthorized") {
        denySurvey();
        return;
      }
      setReadAvailable(
        view.state !== "stale" && !view.failure && Boolean(view.snapshot),
      );
      if (view.snapshot) {
        const next = view.snapshot.value;
        setSurvey(next);
        setMessage((current) => reconcileLifecycleMessage(current, next));
        setAttempt((current) =>
          reconcileExitPulseAttempt(current, next, newAttempt),
        );
      }
      if (view.state === "polling") {
        setMessage(reconcileRecoveryStatusMessage);
      }
    });
    recovery.start();
    const stopReconciliation = startAuthoritativeRestReconciliation(recovery);
    return () => {
      stopReconciliation();
      remove();
      void recovery.close();
    };
  }, [courseReference, loadedGeneration, survey?.exit_pulse_instance_id]);

  async function load(targetId = id) {
    if (!uuid.test(targetId)) {
      setMessage({ key: "student.survey.loadFailure", tone: "error" });
      setRecoveryOpen(true);
      return;
    }
    const context = replaceOperationContext();
    accessDenied.current = false;
    setReadAvailable(false);
    clearSurveyContext();
    setLoading(true);
    setMessage(undefined);
    try {
      const signal = AbortSignal.any([
        context.controller.signal,
        AbortSignal.timeout(30000),
        ...(writeLease ? [writeLease.signal] : []),
      ]);
      const next = await loadSurvey(targetId, signal);
      const initial = reconcileExitPulseAttempt(undefined, next, newAttempt);
      if (!isCurrentOperationContext(operationContext, context)) return;
      attemptWasEdited.current = false;
      setSurvey(next);
      setRecoveryOpen(false);
      setAttempt(initial);
      setLoadedGeneration(context.generation);
      setLoadedSurveyId(targetId);
      setMessage(lifecycleMessage(next));
      if (initial?.status === "confirmed") focusSurveyTask();
      try {
        const identity = await loadSurveyIdentity(next.course_id, signal);
        if (!isCurrentOperationContext(operationContext, context)) return;
        if (identity.accountId !== writeLease?.accountId)
          throw new ApiClientError("surveyIdentity", 401, "unauthenticated");
        if (next.participation_mode === "anonymous") {
          setReadAvailable(true);
          setAccountId(identity.accountId);
          setCourseReference(identity.courseReference);
          return;
        }
        // Ordinary Survey editing starts with the recovery client's first
        // authorized snapshot, avoiding an enabled flash before it is ready.
        const restored = readAttempt(
          localStorage.getItem(storageKey(identity.accountId, targetId)),
          next,
        );
        setAccountId(identity.accountId);
        setCourseReference(identity.courseReference);
        if (restored && initial && !attemptWasEdited.current) {
          setAttempt((current) =>
            current?.attemptId === initial.attemptId &&
            current.status === "draft"
              ? restored
              : current,
          );
          if (restored.status === "confirmed") focusSurveyTask();
        }
      } catch (error) {
        if (isCurrentOperationContext(operationContext, context)) {
          if (
            error instanceof ApiClientError &&
            [401, 403].includes(error.status)
          ) {
            denySurvey();
            return;
          }
          setMessage({
            key: "student.survey.localUnavailable",
            tone: "warning",
          });
        }
      }
    } catch (error) {
      if (!isCurrentOperationContext(operationContext, context)) return;
      if (
        error instanceof ApiClientError &&
        [401, 403].includes(error.status)
      ) {
        denySurvey();
        return;
      }
      setSurvey(undefined);
      setAttempt(undefined);
      setMessage({ key: "student.survey.loadFailure", tone: "error" });
      setRecoveryOpen(true);
    } finally {
      if (isCurrentOperationContext(operationContext, context)) {
        setLoading(false);
      }
    }
  }

  function answer(questionId: string, value: unknown) {
    if (!active || !readAvailable || accessDenied.current) return;
    attemptWasEdited.current = true;
    setAttempt((current) =>
      current && current.status !== "confirmed"
        ? {
            ...current,
            answers: { ...current.answers, [questionId]: value },
            status: "draft",
          }
        : current,
    );
    setErrors((current) => {
      if (current[questionId] === undefined) return current;
      const next = { ...current };
      delete next[questionId];
      return next;
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (
      !active ||
      !readAvailable ||
      accessDenied.current ||
      !survey ||
      !attempt ||
      !accountId ||
      survey.state !== "open" ||
      survey.teacher_control?.activity_paused
    )
      return;
    if (survey.participation_mode === "pseudonymous" && !displayNameReady) {
      setMessage({ key: "student.displayName.required", tone: "warning" });
      document.getElementById("student-display-name-heading")?.focus();
      return;
    }
    const context = operationContext.current;
    const invalid = validateSurveyAnswers(
      survey.survey?.questions ?? [],
      attempt.answers,
    );
    if (Object.keys(invalid).length > 0) {
      setErrors(invalid);
      requestAnimationFrame(() => {
        if (isCurrentOperationContext(operationContext, context)) {
          errorSummary.current?.focus();
        }
      });
      return;
    }
    setErrors({});
    const submitted = { ...attempt, status: "pending" as const };
    setAttempt(submitted);
    try {
      localStorage.setItem(
        storageKey(accountId, loadedSurveyId),
        JSON.stringify(submitted),
      );
    } catch {
      /* The same in-memory attempt remains available for receipt recovery. */
    }
    try {
      const receipt = await submitSurvey(
        writeLease,
        survey.exit_pulse_instance_id,
        submitted.answers,
        submitted.attemptId,
        submitted.configurationVersion,
        context.controller.signal,
      );
      if (!isCurrentOperationContext(operationContext, context)) return;
      setAttempt({ ...submitted, receipt, status: "confirmed" });
      setRankingAnnouncement("");
      setMessage({
        key: "student.survey.recordedAt",
        tone: "success",
        time: receipt.submitted_at,
      });
      onAttemptConfirmed?.();
      focusSurveyTask();
    } catch (error) {
      if (!isCurrentOperationContext(operationContext, context)) return;
      if (
        error instanceof ApiClientError &&
        [401, 403].includes(error.status)
      ) {
        denySurvey();
        return;
      }
      const deterministic =
        error instanceof ApiClientError &&
        error.status >= 400 &&
        error.status < 500;
      setAttempt({
        ...submitted,
        status: deterministic ? "rejected" : "unknown",
      });
      setRankingAnnouncement("");
      setMessage({
        key: deterministic
          ? "student.survey.rejected"
          : "student.survey.unknownBody",
        tone: "error",
      });
      focusSurveyTask();
    }
  }

  function denySurvey() {
    accessDenied.current = true;
    setReadAvailable(false);
    setLoading(false);
    replaceOperationContext();
    clearSurveyContext(true);
    setMessage({ key: "student.survey.loadFailure", tone: "error" });
    requestSessionRecheck();
  }

  function clearSurveyContext(clearStored = false) {
    if (clearStored) clearStoredAttemptScope();
    attemptWasEdited.current = false;
    setAccountId("");
    setCourseReference("");
    setLoadedGeneration(undefined);
    setLoadedSurveyId("");
    setSurvey(undefined);
    setAttempt(undefined);
    setErrors({});
    setRankingAnnouncement("");
  }

  function clearStoredAttemptScope() {
    // Revoke only the rendered storage scope. Unsubmitted drafts survive sign-out,
    // denied access and switching Surveys; the account/version guards own restore.
    attemptStorageScope.current = "";
  }

  async function recover() {
    if (!attempt) {
      setMessage({ key: "student.survey.loadBeforeRestore", tone: "warning" });
      return;
    }
    const context = operationContext.current;
    try {
      const receipt = await recoverSurvey(
        loadedSurveyId,
        attempt.attemptId,
        context.controller.signal,
      );
      if (!isCurrentOperationContext(operationContext, context)) return;
      setAttempt({ ...attempt, receipt, status: "confirmed" });
      setMessage({
        key: "student.survey.restoredAt",
        tone: "success",
        time: receipt.submitted_at,
      });
      focusSurveyTask();
    } catch (error) {
      if (!isCurrentOperationContext(operationContext, context)) return;
      if (
        error instanceof ApiClientError &&
        [401, 403].includes(error.status)
      ) {
        denySurvey();
        return;
      }
      if (error instanceof ApiClientError && error.status === 404) {
        setAttempt({ ...attempt, status: "draft" });
        setMessage({ key: "student.survey.noReceipt", tone: "warning" });
      } else {
        setMessage({ key: "student.survey.receiptFailure", tone: "error" });
      }
    }
  }

  const recoveryDisclosure = discoveryFailed ? (
    <Notice tone="warning">
      <p>{t("student.survey.loadFailure")}</p>
      <Button variant="secondary" onClick={() => void load()}>
        {t("student.survey.load")}
      </Button>
    </Notice>
  ) : null;

  if (!survey) {
    if (!message && !recoveryOpen && !discoveryFailed) return null;
    return (
      <div className={active ? styles.activeRecovery : undefined}>
        {message?.key === "student.survey.loadFailure" ||
        recoveryOpen ||
        discoveryFailed
          ? recoveryDisclosure
          : null}
        {message ? (
          <Notice
            announce
            announcement={t(
              message.tone === "error"
                ? "common.actionFailed"
                : "common.statusUpdated",
            )}
            tone={message.tone ?? "info"}
          >
            {t(message.key)}
          </Notice>
        ) : null}
      </div>
    );
  }

  // Anonymous scope metadata is created when opening, not while the lobby is being configured.
  if (survey.participation_mode === "anonymous" && survey.state === "lobby")
    return <Notice>{t("student.survey.lobby")}</Notice>;

  if (survey.participation_mode === "anonymous")
    return accountId && !accessDenied.current ? (
      <AnonymousSurveyPanel
        key={`${accountId}:${survey.exit_pulse_instance_id}`}
        scopeId={survey.exit_pulse_instance_id}
        submissionAvailable={active && readAvailable}
        accountId={accountId}
        title={survey.survey?.title ?? t("operator.survey.anonymous")}
        questions={survey.survey?.questions ?? []}
        activityState={survey.state}
        activityPaused={survey.teacher_control?.activity_paused}
        teacherControl={survey.teacher_control}
        serverTime={survey.server_time}
        onSubmittedState={onAnonymousSubmitted}
        onUnsettledChange={setAnonymousUnsettled}
      />
    ) : null;

  const state = presentationState(survey, attempt);
  const editable =
    active &&
    readAvailable &&
    !accessDenied.current &&
    Boolean(accountId) &&
    survey.state === "open" &&
    !survey.teacher_control?.activity_paused &&
    (survey.participation_mode !== "pseudonymous" || displayNameReady) &&
    attempt !== undefined &&
    attempt.status !== "pending" &&
    attempt.status !== "unknown" &&
    attempt.status !== "confirmed";
  const errorItems: ErrorSummaryItem[] = Object.entries(errors).map(
    ([questionId, error]) => ({
      fieldId: `survey-question-${questionId}`,
      label: t(error.key, error.variables),
      onActivate: () =>
        document.getElementById(`survey-question-${questionId}`)?.focus(),
    }),
  );

  return (
    <TaskCard
      headingId="student-survey-task-heading"
      headingTabIndex={-1}
      state={
        state === "pending"
          ? "pending"
          : state === "unknown"
            ? "error"
            : state === "confirmed" || state === "closed"
              ? "confirmed"
              : "active"
      }
      title={
        state === "unknown"
          ? t("student.survey.unknownTitle")
          : survey.survey?.title || t("student.survey.section")
      }
    >
      <SurveyContext survey={survey} />

      {survey.state === "open" &&
      survey.participation_mode === "pseudonymous" &&
      !displayNameReady ? (
        <Notice tone="warning">{t("student.displayName.required")}</Notice>
      ) : null}

      {state === "unknown" ? (
        <div>
          <Notice tone="error">{t("student.survey.unknownBody")}</Notice>
          <Button onClick={() => void recover()} prominent>
            {t("student.survey.restore")}
          </Button>
        </div>
      ) : state === "confirmed" ? (
        <div className={styles.confirmation}>
          <StatusBadge tone="success">
            {t("student.survey.confirmed")}
          </StatusBadge>
          {attempt?.receipt ? (
            <Metric
              label={t("student.survey.submissionTime")}
              value={formatDateTime(attempt.receipt.submitted_at, {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            />
          ) : null}
          <Button onClick={() => void recover()} variant="secondary">
            {t("student.survey.restore")}
          </Button>
        </div>
      ) : survey.state === "lobby" ? (
        <Notice>{t("student.survey.lobby")}</Notice>
      ) : survey.state === "locked" ? (
        <div>
          <Notice>{t("student.survey.locked")}</Notice>
          {attempt ? (
            <Button onClick={() => void recover()} variant="secondary">
              {t("student.survey.restore")}
            </Button>
          ) : null}
        </div>
      ) : survey.state === "closed" ? (
        <div>
          <Notice tone="success">{t("student.survey.closed")}</Notice>
          {attempt ? (
            <Button onClick={() => void recover()} variant="secondary">
              {t("student.survey.restore")}
            </Button>
          ) : null}
        </div>
      ) : survey.state === "open" &&
        accountId &&
        attempt &&
        !accessDenied.current ? (
        <form
          className={styles.surveyForm}
          onSubmit={(event) => void submit(event)}
        >
          {errorItems.length > 0 ? (
            <ErrorSummary
              heading={t("student.survey.errorSummary")}
              items={errorItems}
              ref={errorSummary}
            />
          ) : null}
          {(survey.survey?.questions ?? []).map((question, index) => (
            <SurveyQuestionField
              disabled={!editable}
              error={errors[question.question_id]}
              index={index}
              key={question.question_id}
              onMoveAnnouncement={setRankingAnnouncement}
              question={question}
              setValue={(value) => answer(question.question_id, value)}
              value={attempt?.answers[question.question_id]}
            />
          ))}
          <Button
            disabled={!editable}
            pending={state === "pending"}
            pendingLabel={t("student.survey.submitting")}
            prominent
            type="submit"
          >
            {t("student.survey.submit")}
          </Button>
        </form>
      ) : null}

      {message &&
      state !== "unknown" &&
      message.key !== "student.survey.lobby" ? (
        <Notice
          announce
          announcement={
            state === "confirmed"
              ? t("student.survey.confirmed")
              : t(
                  message.tone === "error"
                    ? "common.actionFailed"
                    : "common.statusUpdated",
                )
          }
          tone={message.tone ?? "info"}
        >
          {t(
            message.key,
            message.time
              ? {
                  time: formatDateTime(message.time, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }),
                }
              : undefined,
          )}
        </Notice>
      ) : null}
      <p className={styles.srStatus} role="status">
        {rankingAnnouncement}
      </p>
    </TaskCard>
  );

  function replaceOperationContext(): OperationContext {
    const previous = operationContext.current;
    previous.controller.abort();
    const next = nextOperationContext(previous.generation);
    operationContext.current = next;
    return next;
  }
}

function clearStoredAttempt(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Durable survey state remains authoritative when storage is unavailable.
  }
}

function SurveyContext({ survey }: { readonly survey: ExitPulse }) {
  const { t } = useI18n();
  const modeKey =
    survey.participation_mode === "identified"
      ? "student.survey.identified"
      : "student.survey.pseudonymous";
  const visibilityKey = {
    display: "student.survey.displayAggregate",
    operator: "student.survey.operatorOnly",
    reviewed_display: "student.survey.reviewedDisplay",
  }[survey.result_visibility] as MessageKey;
  return (
    <div className={styles.surveyContext}>
      <ServerDeadline
        closesAt={survey.closes_at}
        teacherControl={survey.teacher_control}
        open={survey.state === "open"}
        serverTime={survey.server_time ?? ""}
      />
      {survey.teacher_control?.activity_paused ? (
        <Notice>{t("teacherControl.pausedNotice")}</Notice>
      ) : null}
      <dl>
        <div>
          <dt>{t("student.survey.mode")}</dt>
          <dd>{t(modeKey)}</dd>
        </div>
        <div>
          <dt>{t("student.survey.visibility")}</dt>
          <dd>{t(visibilityKey)}</dd>
        </div>
      </dl>
      <p>
        {t(
          survey.participation_mode === "identified"
            ? "student.survey.identifiedRule"
            : "student.survey.pseudonymousRule",
        )}
      </p>
    </div>
  );
}

function nextOperationContext(generation: number): OperationContext {
  return {
    controller: new AbortController(),
    generation: generation + 1,
  };
}

function isCurrentOperationContext(
  current: { readonly current: OperationContext },
  expected: OperationContext,
): boolean {
  return current.current === expected && !expected.controller.signal.aborted;
}

export type SurveyQuestion = NonNullable<
  NonNullable<ExitPulse["survey"]>["questions"]
>[number];

export function SurveyQuestionField({
  disabled,
  error,
  fieldPrefix = "survey-question",
  index,
  onMoveAnnouncement,
  question,
  value,
  setValue,
}: {
  readonly disabled: boolean;
  readonly error: SurveyValidationError | undefined;
  readonly fieldPrefix?: string;
  readonly index: number;
  readonly onMoveAnnouncement: (message: string) => void;
  readonly question: SurveyQuestion;
  readonly value: unknown;
  readonly setValue: (value: unknown) => void;
}) {
  const { formatNumber, t } = useI18n();
  const options = question.options ?? [];
  const fieldId = `${fieldPrefix}-${question.question_id}`;
  const errorId = `${fieldId}-error`;
  const errorText = error ? t(error.key, error.variables) : undefined;
  const legend = `${formatNumber(index + 1)}. ${question.prompt}`;

  if (question.type === "ranking") {
    const order =
      Array.isArray(value) && value.length === options.length
        ? (value as string[])
        : options.map((option) => option.option_id ?? "");
    const move = (from: number, direction: -1 | 1) => {
      const to = from + direction;
      if (to < 0 || to >= order.length) return;
      const next = [...order];
      [next[from], next[to]] = [next[to]!, next[from]!];
      const moved = options.find((item) => item.option_id === next[to]);
      setValue(next);
      onMoveAnnouncement(
        t("student.survey.moved", {
          option: moved?.label ?? "",
          position: formatNumber(to + 1),
          total: formatNumber(next.length),
        }),
      );
    };
    return (
      <fieldset
        aria-describedby={error ? errorId : undefined}
        aria-invalid={Boolean(error)}
        className={styles.question}
        disabled={disabled}
        id={fieldId}
        tabIndex={-1}
      >
        <legend>
          {legend}{" "}
          <span>
            {t(
              question.required
                ? "student.survey.required"
                : "student.survey.optional",
            )}
          </span>
        </legend>
        <ol className={styles.ranking}>
          {order.map((optionId, position) => {
            const option = options.find((item) => item.option_id === optionId);
            return (
              <li key={optionId}>
                <span>{option?.label}</span>
                <div>
                  <Button
                    aria-label={t("student.survey.moveUp", {
                      option: option?.label ?? "",
                    })}
                    disabled={disabled || position === 0}
                    onClick={() => move(position, -1)}
                    variant="secondary"
                  >
                    {t("student.survey.up")}
                  </Button>
                  <Button
                    aria-label={t("student.survey.moveDown", {
                      option: option?.label ?? "",
                    })}
                    disabled={disabled || position === order.length - 1}
                    onClick={() => move(position, 1)}
                    variant="secondary"
                  >
                    {t("student.survey.down")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ol>
        {errorText ? <p id={errorId}>{errorText}</p> : null}
      </fieldset>
    );
  }

  return (
    <fieldset
      aria-describedby={error ? errorId : undefined}
      aria-invalid={Boolean(error)}
      className={styles.question}
      disabled={disabled}
      id={fieldId}
      tabIndex={-1}
    >
      <legend>
        {legend}{" "}
        <span>
          {t(
            question.required
              ? "student.survey.required"
              : "student.survey.optional",
          )}
        </span>
      </legend>
      {question.type === "scale" ? (
        <div className={`${styles.choices} ${styles.scaleChoices}`}>
          {scaleValues(
            question.scale_min ?? 1,
            question.scale_max ?? 5,
            question.scale_step ?? 1,
          ).map((scaleValue) => (
            <label key={scaleValue}>
              <input
                aria-invalid={Boolean(error)}
                checked={value === scaleValue}
                name={question.question_id}
                onChange={() => setValue(scaleValue)}
                type="radio"
              />
              <span>{formatNumber(scaleValue)}</span>
            </label>
          ))}
        </div>
      ) : question.type === "free_text" ? (
        <label className={styles.textField}>
          <span>{t("student.survey.answerLabel")}</span>
          <textarea
            aria-invalid={Boolean(error)}
            maxLength={question.free_text_max ?? 2000}
            onChange={(event) => setValue(event.target.value)}
            value={typeof value === "string" ? value : ""}
          />
          <small>
            {t("student.survey.characterCount", {
              used: formatNumber(typeof value === "string" ? value.length : 0),
              max: formatNumber(question.free_text_max ?? 2000),
            })}
          </small>
        </label>
      ) : (
        <div className={styles.choices}>
          {options.map((option) => {
            const selected =
              question.type === "multiple_choice"
                ? Array.isArray(value) && value.includes(option.option_id)
                : value === option.option_id;
            return (
              <label key={option.option_id}>
                <input
                  checked={selected}
                  aria-invalid={Boolean(error)}
                  name={question.question_id}
                  onChange={() =>
                    question.type === "multiple_choice"
                      ? setValue(
                          selected
                            ? (value as string[]).filter(
                                (item) => item !== option.option_id,
                              )
                            : [
                                ...(Array.isArray(value) ? value : []),
                                option.option_id,
                              ],
                        )
                      : setValue(option.option_id)
                  }
                  type={
                    question.type === "multiple_choice" ? "checkbox" : "radio"
                  }
                />
                <span>{option.label}</span>
              </label>
            );
          })}
        </div>
      )}
      {errorText ? <p id={errorId}>{errorText}</p> : null}
    </fieldset>
  );
}

export function validateSurveyAnswers(
  questions: readonly SurveyQuestion[],
  answers: Record<string, unknown>,
): Record<string, SurveyValidationError> {
  const errors: Record<string, SurveyValidationError> = {};
  for (const question of questions) {
    const value = answers[question.question_id];
    const missing =
      value === undefined ||
      value === null ||
      value === "" ||
      (Array.isArray(value) && value.length === 0);
    if (missing) {
      if (question.required) {
        errors[question.question_id] = {
          key: "student.survey.requiredError",
          variables: { prompt: question.prompt },
        };
      }
      continue;
    }
    const options = new Set(
      (question.options ?? []).flatMap((option) =>
        option.option_id ? [option.option_id] : [],
      ),
    );
    if (
      question.type === "single_choice" &&
      (typeof value !== "string" || !options.has(value))
    ) {
      errors[question.question_id] = {
        key: "student.survey.invalidChoice",
        variables: { prompt: question.prompt },
      };
    }
    if (
      question.type === "multiple_choice" &&
      (!Array.isArray(value) ||
        value.length < (question.multiple_min ?? 1) ||
        value.length > (question.multiple_max ?? options.size) ||
        new Set(value).size !== value.length ||
        value.some(
          (optionId) => typeof optionId !== "string" || !options.has(optionId),
        ))
    ) {
      errors[question.question_id] = {
        key: "student.survey.invalidMultiple",
        variables: { prompt: question.prompt },
      };
    }
    if (
      question.type === "ranking" &&
      (!Array.isArray(value) ||
        value.length !== options.size ||
        new Set(value).size !== options.size ||
        value.some(
          (optionId) => typeof optionId !== "string" || !options.has(optionId),
        ))
    ) {
      errors[question.question_id] = {
        key: "student.survey.invalidRanking",
        variables: { prompt: question.prompt },
      };
    }
    if (
      question.type === "scale" &&
      (typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < (question.scale_min ?? 0) ||
        value > (question.scale_max ?? 0) ||
        !isStepAligned(
          value,
          question.scale_min ?? 0,
          question.scale_step ?? 1,
        ))
    ) {
      errors[question.question_id] = {
        key: "student.survey.invalidScale",
        variables: { prompt: question.prompt },
      };
    }
    if (
      question.type === "free_text" &&
      (typeof value !== "string" ||
        value.trim() !== value ||
        value.length === 0 ||
        value.length > (question.free_text_max ?? 2000))
    ) {
      errors[question.question_id] = {
        key: "student.survey.invalidText",
        variables: {
          max: String(question.free_text_max ?? 2000),
          prompt: question.prompt,
        },
      };
    }
  }
  return errors;
}

function newAttempt(survey: ExitPulse): SavedAttempt {
  if (survey.configuration_version === null) {
    throw new Error("Survey is not open");
  }
  const answers = initialSurveyAnswers(survey.survey?.questions ?? []);
  return {
    attemptId: crypto.randomUUID(),
    configurationVersion: survey.configuration_version,
    answers,
    status: "draft",
  };
}

export function initialSurveyAnswers(
  questions: readonly SurveyQuestion[],
): Record<string, unknown> {
  const answers: Record<string, unknown> = {};
  for (const question of questions) {
    if (question.type === "ranking") {
      answers[question.question_id] = (question.options ?? []).flatMap(
        (option) => (option.option_id ? [option.option_id] : []),
      );
    }
  }
  return answers;
}

function readAttempt(
  raw: string | null,
  survey: ExitPulse,
): SavedAttempt | undefined {
  if (!raw) return undefined;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (
      !uuid.test(String(value.attemptId)) ||
      value.configurationVersion !== survey.configuration_version ||
      value.answers === null ||
      typeof value.answers !== "object" ||
      Array.isArray(value.answers) ||
      !["draft", "pending", "unknown", "confirmed", "rejected"].includes(
        String(value.status),
      )
    ) {
      return undefined;
    }
    const questions = new Map(
      (survey.survey?.questions ?? []).map((question) => [
        question.question_id,
        question,
      ]),
    );
    const answers = value.answers as Record<string, unknown>;
    if (Object.keys(answers).some((questionId) => !questions.has(questionId))) {
      return undefined;
    }
    for (const [questionId, answer] of Object.entries(answers)) {
      const question = questions.get(questionId);
      if (question?.type !== "ranking") continue;
      const optionIds = (question.options ?? []).flatMap((option) =>
        option.option_id ? [option.option_id] : [],
      );
      if (
        !Array.isArray(answer) ||
        answer.length !== optionIds.length ||
        new Set(answer).size !== optionIds.length ||
        answer.some(
          (optionId) =>
            typeof optionId !== "string" || !optionIds.includes(optionId),
        )
      ) {
        return undefined;
      }
    }
    return {
      ...(value as unknown as SavedAttempt),
      status:
        value.status === "pending"
          ? "unknown"
          : (value.status as AttemptStatus),
    };
  } catch {
    return undefined;
  }
}

function lifecycleMessage(survey: ExitPulse): Message {
  if (survey.state === "lobby") {
    return { key: "student.survey.lobby", tone: "info" };
  }
  if (survey.state === "locked") {
    return { key: "student.survey.locked", tone: "warning" };
  }
  if (survey.state === "closed") {
    return { key: "student.survey.closed", tone: "success" };
  }
  return { key: "student.survey.open", tone: "success" };
}

function reconcileLifecycleMessage(
  current: Message | undefined,
  survey: ExitPulse,
): Message | undefined {
  return current === undefined || isLifecycleOrRecoveryMessage(current)
    ? lifecycleMessage(survey)
    : current;
}

function reconcileRecoveryStatusMessage(
  current: Message | undefined,
): Message | undefined {
  return current === undefined || isLifecycleOrRecoveryMessage(current)
    ? { key: "student.survey.livePaused", tone: "warning" }
    : current;
}

function isLifecycleOrRecoveryMessage(message: Message): boolean {
  return [
    "student.survey.closed",
    "student.survey.lobby",
    "student.survey.livePaused",
    "student.survey.locked",
    "student.survey.open",
  ].includes(message.key);
}

function presentationState(
  survey: ExitPulse | undefined,
  attempt: SavedAttempt | undefined,
): StudentSurveyState {
  if (!survey) return "idle";
  if (attempt?.status === "pending") return "pending";
  if (attempt?.status === "unknown") return "unknown";
  if (attempt?.status === "confirmed") return "confirmed";
  if (
    survey.state === "lobby" ||
    survey.state === "locked" ||
    survey.state === "closed"
  )
    return survey.state;
  return survey.state;
}

function scaleValues(minimum: number, maximum: number, step: number): number[] {
  if (!Number.isFinite(step) || step <= 0 || maximum < minimum) return [];
  const values: number[] = [];
  for (let index = 0; index < 1000; index += 1) {
    const value = Number((minimum + index * step).toPrecision(12));
    if (value > maximum + Number.EPSILON) break;
    values.push(value);
  }
  return values;
}

function isStepAligned(value: number, minimum: number, step: number): boolean {
  if (!Number.isFinite(step) || step <= 0) return false;
  const steps = (value - minimum) / step;
  return Math.abs(steps - Math.round(steps)) < 1e-9;
}

function focusSurveyTask() {
  requestAnimationFrame(() => {
    const heading = document.getElementById("student-survey-task-heading");
    const disclosure = heading?.closest("details");
    if (!heading?.closest("[hidden]") && (!disclosure || disclosure.open))
      heading?.focus();
  });
}
