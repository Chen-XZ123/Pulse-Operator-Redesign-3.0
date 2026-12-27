"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import {
  listStudentClassroomSurveys,
  ApiClientError,
} from "@classroom-tool/api-client";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  Button,
  ErrorSummary,
  Notice,
  StatusBadge,
  TaskCard,
  type ErrorSummaryItem,
} from "../_components/ui";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { useI18n, type Locale } from "../_components/i18n";
import { ServerDeadline } from "../_components/server-deadline";
import { readOwnedQuiz } from "../../lib/quiz/client";
import { useLivePollRecovery } from "../../lib/realtime/use-live-poll-recovery";
import {
  initialSurveyAnswers,
  SurveyQuestionField,
  validateSurveyAnswers,
  type SurveyValidationError,
} from "./survey-form";
import {
  type ActiveStudentLivePoll as StudentLiveClassroomSurvey,
  loadClassroomSnapshot,
  loadLivePoll,
  recoverLivePollResponse,
  submitLivePollResponse,
} from "./student-client";
import { AnonymousSurveyPanel } from "./anonymous-survey-panel";
import styles from "./student.module.css";

type AttemptStatus = "draft" | "pending" | "unknown" | "confirmed" | "rejected";
type SavedAttempt = {
  readonly activityIdentity: string;
  readonly answers: Record<string, unknown>;
  readonly attemptId: string;
  readonly configurationVersion: number;
  readonly receipt?: string;
  readonly status: AttemptStatus;
};

const attemptStorageKey = "classroom-tool.fc-g3.live-poll-attempt.v2";

function studentLivePollCopy(locale: Locale) {
  return locale === "zh-CN"
    ? {
        recorded: "回答已提交。",
        requireName: "请先确认本课堂化名。",
        rejected: "提交未成功，请刷新活动后重新作答。",
        unconfirmed: "提交结果尚未确认，请恢复本次回答。",
        noReceipt: "没有找到本次提交，请刷新活动后重新作答。",
        recoveryUnavailable: "暂时无法恢复，请稍后重试。",
        errorTitle: "课堂反馈",
        recoveryError: "无法加载当前活动，请重试。",
        recover: "重新加载",
        livePoll: "即时投票",
        reviewAnswer: "请检查此回答",
        open: "正在收集回答",
        closed: "回答已截止",
        recoverExact: "恢复本次回答",
        newResponse: "重新作答",
        reviewAnswers: "请检查回答",
        sending: "正在提交…",
        send: "提交回答",
        ended: "回答时间已结束。",
      }
    : {
        recorded: "Response submitted.",
        requireName: "Confirm your class display name first.",
        rejected: "Submission failed. Reload the activity and try again.",
        unconfirmed: "Submission is not confirmed. Recover this response.",
        noReceipt: "This submission was not found. Reload and try again.",
        recoveryUnavailable: "Recovery is unavailable. Try again shortly.",
        errorTitle: "Class feedback",
        recoveryError: "The current activity could not be loaded. Try again.",
        recover: "Reload",
        livePoll: "Live poll",
        reviewAnswer: "Review this answer",
        open: "Collecting responses",
        closed: "Responses closed",
        recoverExact: "Recover response",
        newResponse: "Start again",
        reviewAnswers: "Review your answers",
        sending: "Submitting…",
        send: "Submit response",
        ended: "The response window has ended.",
      };
}

export function LivePollPanel({
  accountId,
  classSessionId,
  courseReference,
  displayNameReady,
  onAttemptConfirmed,
  onPseudonymousRequirementChange,
  onStatusChange,
  activityId,
  courseId,
}: {
  readonly activityId?: string;
  readonly courseId?: string;
  readonly accountId: string;
  readonly classSessionId: string;
  readonly courseReference: string;
  readonly displayNameReady: boolean;
  readonly onAttemptConfirmed?: () => void;
  readonly onStatusChange?: (
    status:
      | "unavailable"
      | "open"
      | "submitted"
      | "closed"
      | "pending"
      | "unknown",
  ) => void;
  readonly onPseudonymousRequirementChange?: (required: boolean) => void;
}) {
  const writeLease = useSessionWriteLease();

  const { locale } = useI18n();
  const copy = studentLivePollCopy(locale);
  const [attempt, setAttempt] = useState<SavedAttempt>();
  const [anonymousConfirmed, setAnonymousConfirmed] = useState("");
  const [anonymousUnsettled, setAnonymousUnsettled] = useState(true);
  const [errors, setErrors] = useState<Record<string, SurveyValidationError>>(
    {},
  );
  const [message, setMessage] = useState<string>();
  const [rankingAnnouncement, setRankingAnnouncement] = useState("");
  const operation = useRef(new AbortController());
  const loadedContext = useRef("");
  const currentStorageKey = useRef("");
  const errorSummary = useRef<HTMLElement>(null);

  const readSnapshot = useCallback(
    async (signal: AbortSignal) => {
      if (!activityId || !courseId) return loadLivePoll(classSessionId, signal);
      const collection = await readOwnedQuiz(accountId, signal, (options) =>
        listStudentClassroomSurveys(courseId, classSessionId, options),
      );
      const value = collection.live_polls.find(
        (item) =>
          item.activity_kind === "live_poll" &&
          item.live_poll_instance_id === activityId,
      );
      if (!value || value.activity_kind !== "live_poll")
        throw new ApiClientError("classroomSurvey", 404, "resource_not_found");
      return value;
    },
    [accountId, classSessionId, courseId, activityId],
  );
  const readAuthority = useCallback(
    async (signal: AbortSignal) => {
      const snapshot = await loadClassroomSnapshot(classSessionId, signal);
      return {
        confirmsAbsent: snapshot.class_session.state === "active",
        projectionVersion: snapshot.projection_version,
      };
    },
    [classSessionId],
  );
  const { restart, state } = useLivePollRecovery({
    shareForAccount: accountId,
    authorityReference: accountId,
    classSessionId,
    courseReference,
    readAuthority,
    readSnapshot,
  });
  const survey = state.kind === "ready" ? state.value : undefined;
  const activityIdentity = survey ? surveyIdentity(survey) : "";
  const onAnonymousSubmitted = useCallback(
    (submitted: boolean) =>
      setAnonymousConfirmed(submitted ? activityIdentity : ""),
    [activityIdentity],
  );
  const storageKey =
    accountId && activityIdentity
      ? attemptKey(accountId, classSessionId, activityIdentity)
      : "";

  useEffect(() => {
    onStatusChange?.(
      (survey &&
        survey.participation_mode !== "anonymous" &&
        (!attempt ||
          attempt.activityIdentity !== activityIdentity ||
          attempt.configurationVersion !== survey.configuration_version)) ||
        (survey?.participation_mode === "anonymous" && anonymousUnsettled) ||
        attempt?.status === "pending" ||
        attempt?.status === "unknown"
        ? attempt?.status === "pending"
          ? "pending"
          : "unknown"
        : !survey
          ? "unavailable"
          : (anonymousConfirmed && anonymousConfirmed === activityIdentity) ||
              survey.submission ||
              (attempt?.activityIdentity === activityIdentity &&
                attempt.status === "confirmed")
            ? "submitted"
            : survey.state === "closed"
              ? "closed"
              : survey.state === "open"
                ? "open"
                : "unavailable",
    );
  }, [
    survey,
    attempt?.status,
    attempt?.activityIdentity,
    attempt?.configurationVersion,
    activityIdentity,
    onStatusChange,
    anonymousConfirmed,
    anonymousUnsettled,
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
    const unsubscribe = subscribeSessionBoundary(() => {
      currentStorageKey.current = "";
      operation.current.abort();
      operation.current = new AbortController();
      setAttempt(undefined);
      setErrors({});
      setMessage(undefined);
      setRankingAnnouncement("");
      restart();
    });
    return () => {
      unsubscribe();
      operation.current.abort();
    };
  }, [restart]);

  useEffect(() => {
    operation.current.abort();
    operation.current = new AbortController();
    setErrors({});
    if (
      !survey ||
      survey.participation_mode === "anonymous" ||
      !storageKey ||
      survey.configuration_version === null
    ) {
      // A same-context restart passes through loading before the authoritative
      // receipt snapshot arrives. Preserve its terminal feedback across that
      // transient state; true absence, account changes, and activity changes
      // still revoke the rendered attempt context below.
      if (state.kind === "loading" && loadedContext.current) return;
      currentStorageKey.current = "";
      loadedContext.current = "";
      setAttempt(undefined);
      setMessage(undefined);
      setRankingAnnouncement("");
      return;
    }
    currentStorageKey.current = storageKey;
    const context = `${storageKey}\u0000${survey.configuration_version}`;
    const contextChanged = loadedContext.current !== context;
    loadedContext.current = context;
    if (contextChanged) {
      setMessage(undefined);
      setRankingAnnouncement("");
    }
    if (survey.submission) {
      clearAttempt(storageKey);
      setAttempt({
        activityIdentity,
        answers: {},
        attemptId: survey.submission.attempt_id,
        configurationVersion: survey.configuration_version,
        receipt: survey.submission.receipt,
        status: "confirmed",
      });
      return;
    }
    setAttempt(
      readAttempt(storageKey, survey, activityIdentity) ??
        newAttempt(survey, activityIdentity),
    );
  }, [
    activityIdentity,
    state.kind,
    storageKey,
    survey?.configuration_version,
    survey?.submission?.attempt_id,
    survey?.submission?.receipt,
  ]);

  useEffect(() => {
    if (
      !attempt ||
      !storageKey ||
      survey?.participation_mode === "anonymous" ||
      attempt.activityIdentity !== activityIdentity ||
      attempt.configurationVersion !== survey?.configuration_version ||
      loadedContext.current !==
        `${storageKey}\u0000${survey.configuration_version}`
    )
      return;
    if (attempt.status === "confirmed") clearAttempt(storageKey);
    else persistAttempt(storageKey, attempt);
  }, [attempt, storageKey]);

  function answer(questionId: string, value: unknown) {
    setAttempt((current) =>
      current && current.status !== "unknown" && current.status !== "confirmed"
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

  async function sendResponse() {
    if (
      !survey ||
      survey.state !== "open" ||
      survey.teacher_control?.activity_paused ||
      survey.submission ||
      !attempt ||
      attempt.status === "pending" ||
      attempt.status === "unknown" ||
      attempt.status === "confirmed"
    )
      return;
    if (survey.participation_mode === "pseudonymous" && !displayNameReady) {
      setMessage(copy.requireName);
      document.getElementById("student-display-name-heading")?.focus();
      return;
    }
    const invalid = validateSurveyAnswers(
      survey.survey?.questions ?? [],
      attempt.answers,
    );
    if (Object.keys(invalid).length > 0) {
      setErrors(invalid);
      requestAnimationFrame(() => errorSummary.current?.focus());
      return;
    }
    setErrors({});
    const submitted = { ...attempt, status: "pending" as const };
    setAttempt(submitted);
    if (storageKey) persistAttempt(storageKey, submitted);
    const signal = operation.current.signal;
    try {
      const receipt = await submitLivePollResponse(
        writeLease,
        survey,
        submitted.answers,
        submitted.attemptId,
        signal,
      );
      if (signal.aborted) return;
      setAttempt({
        ...submitted,
        receipt: receipt.receipt,
        status: "confirmed",
      });
      setMessage(copy.recorded);
      onAttemptConfirmed?.();
      restart();
    } catch (error) {
      if (signal.aborted) return;
      const stable =
        error instanceof ApiClientError &&
        error.status >= 400 &&
        error.status < 500;
      const next = {
        ...submitted,
        status: stable ? ("rejected" as const) : ("unknown" as const),
      };
      setAttempt(next);
      if (storageKey) {
        persistAttempt(storageKey, next);
      }
      if (!stable) {
        try {
          const receipt = await recoverLivePollResponse(
            survey,
            submitted.attemptId,
            signal,
          );
          if (signal.aborted) return;
          setAttempt({
            ...submitted,
            receipt: receipt.receipt,
            status: "confirmed",
          });
          setMessage(copy.recorded);
          onAttemptConfirmed?.();
          restart();
          return;
        } catch {
          if (signal.aborted) return;
        }
      }
      setMessage(stable ? copy.rejected : copy.unconfirmed);
    }
  }

  async function recoverUnknown() {
    if (!survey || !attempt || attempt.status !== "unknown") return;
    const signal = operation.current.signal;
    try {
      const receipt = await recoverLivePollResponse(
        survey,
        attempt.attemptId,
        signal,
      );
      if (signal.aborted) return;
      setAttempt({
        ...attempt,
        receipt: receipt.receipt,
        status: "confirmed",
      });
      setMessage(copy.recorded);
      onAttemptConfirmed?.();
      restart();
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ApiClientError && error.status === 404) {
        const rejected: SavedAttempt = { ...attempt, status: "rejected" };
        // Persist the exact recovery result before restart temporarily clears the read scope.
        if (storageKey) persistAttempt(storageKey, rejected);
        setAttempt(rejected);
        setMessage(copy.noReceipt);
        restart();
      } else {
        setMessage(copy.recoveryUnavailable);
      }
    }
  }

  function resetRejected() {
    if (!survey || !attempt || attempt.status !== "rejected") return;
    const next = newAttempt(survey, activityIdentity);
    setAttempt(next);
    setMessage(undefined);
    setErrors({});
    if (storageKey) persistAttempt(storageKey, next);
  }

  if (state.kind === "error")
    return (
      <TaskCard state="error" title={copy.errorTitle}>
        <Notice tone="error">{copy.recoveryError}</Notice>
        <Button onClick={restart} variant="secondary">
          {copy.recover}
        </Button>
      </TaskCard>
    );
  if (survey?.participation_mode === "anonymous" && survey.state !== "lobby")
    return (
      <AnonymousSurveyPanel
        key={`${accountId}:${survey.live_poll_instance_id}`}
        scopeId={survey.live_poll_instance_id}
        accountId={accountId}
        title={survey.survey?.title ?? copy.livePoll}
        questions={survey.survey?.questions ?? []}
        activityState={survey.state}
        activityPaused={survey.teacher_control?.activity_paused}
        teacherControl={survey.teacher_control}
        serverTime={survey.server_time}
        onSubmittedState={onAnonymousSubmitted}
        onUnsettledChange={setAnonymousUnsettled}
      />
    );
  if (
    !survey ||
    survey.state === "lobby" ||
    (!activityId && survey.state === "closed")
  )
    return null;

  const title = survey.survey?.title ?? copy.livePoll;
  const editable =
    survey.state === "open" &&
    !survey.teacher_control?.activity_paused &&
    (survey.participation_mode !== "pseudonymous" || displayNameReady) &&
    attempt !== undefined &&
    (attempt.status === "draft" || attempt.status === "rejected");
  const errorItems: ErrorSummaryItem[] = Object.entries(errors).map(
    ([questionId, error]) => ({
      fieldId: `live-poll-question-${activityId ?? "current"}-${questionId}`,
      label: error.variables.prompt
        ? String(error.variables.prompt)
        : copy.reviewAnswer,
      onActivate: () =>
        document
          .getElementById(
            `live-poll-question-${activityId ?? "current"}-${questionId}`,
          )
          ?.focus(),
    }),
  );

  return (
    <TaskCard
      headingId={`student-live-poll-heading-${activityId ?? "current"}`}
      headingTabIndex={-1}
      state={
        attempt?.status === "unknown"
          ? "error"
          : attempt?.status === "pending"
            ? "pending"
            : survey.state === "open"
              ? "active"
              : "confirmed"
      }
      title={title}
    >
      <StatusBadge tone={survey.state === "open" ? "accent" : "info"}>
        {survey.state === "open" ? copy.open : copy.closed}
      </StatusBadge>
      <ServerDeadline
        closesAt={survey.closes_at}
        teacherControl={survey.teacher_control}
        open={survey.state === "open"}
        serverTime={survey.server_time}
      />
      {survey.state === "open" &&
      !survey.teacher_control?.activity_paused &&
      survey.participation_mode === "pseudonymous" &&
      !displayNameReady ? (
        <Notice tone="warning">{copy.requireName}</Notice>
      ) : null}
      <div aria-live="polite">
        {message ? (
          <Notice
            tone={
              attempt?.status === "confirmed"
                ? "success"
                : attempt?.status === "unknown"
                  ? "warning"
                  : "error"
            }
          >
            {message}
          </Notice>
        ) : null}
      </div>

      {attempt?.status === "unknown" ? (
        <Button onClick={() => void recoverUnknown()} prominent>
          {copy.recoverExact}
        </Button>
      ) : attempt?.status === "confirmed" ? (
        <p className={styles.receipt}>{copy.recorded}</p>
      ) : survey.state === "open" && attempt ? (
        <>
          {attempt.status === "rejected" ? (
            <Button onClick={resetRejected} variant="secondary">
              {copy.newResponse}
            </Button>
          ) : null}
          <form
            className={styles.surveyForm}
            onSubmit={(event) => {
              event.preventDefault();
              void sendResponse();
            }}
          >
            {errorItems.length > 0 ? (
              <ErrorSummary
                heading={copy.reviewAnswers}
                items={errorItems}
                ref={errorSummary}
              />
            ) : null}
            {(survey.survey?.questions ?? []).map((question, index) => {
              return (
                <SurveyQuestionField
                  disabled={!editable}
                  error={errors[question.question_id]}
                  fieldPrefix={`live-poll-question-${activityId ?? "current"}`}
                  index={index}
                  key={question.question_id}
                  onMoveAnnouncement={setRankingAnnouncement}
                  question={question}
                  setValue={(value) => answer(question.question_id, value)}
                  value={attempt.answers[question.question_id]}
                />
              );
            })}
            <Button
              disabled={!editable}
              pending={attempt.status === "pending"}
              pendingLabel={copy.sending}
              type="submit"
            >
              {copy.send}
            </Button>
          </form>
        </>
      ) : (
        <p className={styles.receipt}>{copy.ended}</p>
      )}
      <p className={styles.srStatus} role="status">
        {rankingAnnouncement}
      </p>
    </TaskCard>
  );
}

function surveyIdentity(survey: StudentLiveClassroomSurvey): string {
  return `${survey.activity_kind}:${survey.live_poll_instance_id}`;
}

function attemptKey(
  accountId: string,
  classSessionId: string,
  activityIdentity: string,
): string {
  return `${attemptStorageKey}:${accountId}:${classSessionId}:${activityIdentity}`;
}

function newAttempt(
  survey: StudentLiveClassroomSurvey,
  activityIdentity: string,
): SavedAttempt {
  if (survey.configuration_version === null)
    throw new Error("Live Survey is not open");
  return {
    activityIdentity,
    answers: initialSurveyAnswers(survey.survey?.questions ?? []),
    attemptId: crypto.randomUUID(),
    configurationVersion: survey.configuration_version,
    status: "draft",
  };
}

function readAttempt(
  storageKey: string,
  survey: StudentLiveClassroomSurvey,
  activityIdentity: string,
): SavedAttempt | undefined {
  try {
    const value = JSON.parse(
      localStorage.getItem(storageKey) ?? "null",
    ) as SavedAttempt | null;
    if (
      !value ||
      value.activityIdentity !== activityIdentity ||
      value.configurationVersion !== survey.configuration_version ||
      typeof value.attemptId !== "string" ||
      !value.answers ||
      !["draft", "pending", "unknown", "confirmed", "rejected"].includes(
        value.status,
      )
    )
      return undefined;
    return {
      ...value,
      status: value.status === "pending" ? "unknown" : value.status,
    };
  } catch {
    return undefined;
  }
}

function persistAttempt(storageKey: string, attempt: SavedAttempt): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(attempt));
  } catch {
    // PostgreSQL and exact receipt recovery remain authoritative.
  }
}

function clearAttempt(storageKey: string): void {
  try {
    localStorage.removeItem(storageKey);
  } catch {
    // A confirmed durable receipt must not fail because storage is unavailable.
  }
}
