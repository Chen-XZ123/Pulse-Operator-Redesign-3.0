"use client";
import {
  requestSessionRecheck,
  subscribeSessionBoundary,
} from "../_components/auth/session-boundary";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import type { ActivitySummary } from "./activity-summary";

import { TeacherControlControls } from "./teacher-control-controls";
import { teacherControlSurvey } from "./operator-client";
import { armTimerSound } from "../_components/timer-sound";

import { SurveyWallControls } from "./survey-wall-controls";
import {
  ActivityDurationField,
  validActivityMinutes,
} from "./activity-duration-field";
import { ServerDeadline } from "../_components/server-deadline";

import {
  ApiClientError,
  type ClassSessionView,
  type ExitPulse,
  type SurveyDefinition,
  type SurveyDefinitionRequest,
  type SurveyResult,
} from "@classroom-tool/api-client";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  useI18n,
  type MessageKey,
  type MessageVariables,
} from "../_components/i18n";
import {
  Button,
  ConfirmDialog,
  DecisionDialog,
  Diagnostics,
  Metric,
  Notice,
  StatusBadge,
  TaskCard,
  type NoticeTone,
} from "../_components/ui";
import {
  createBrowserProjectionRecovery,
  startAuthoritativeRestReconciliation,
} from "../../lib/realtime/projection-recovery";
import { AnonymousExportControls } from "./anonymous-export-controls";
import { SurveyResultBreakdown } from "../_components/survey-result-breakdown";
import {
  closeSurvey,
  configureSurveyPulse,
  createSurveyPulse,
  loadSurveyDefinition,
  loadSurveyPulse,
  loadSurveyResults,
  lockDueSurvey,
  openSurveyPulse,
  publishSurvey,
  reviewSurvey,
} from "./operator-client";
import { ActivityTemplatePicker } from "./activity-template-picker";
import styles from "./operator.module.css";
import { IdentityRevealControl } from "./identity-reveal-control";

const apiBase =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() ?? "/api";

export type SurveyPresentationState =
  | "error"
  | "loading"
  | "none"
  | "lobby"
  | "open"
  | "locked"
  | "closed";

type Message = {
  readonly key: MessageKey;
  readonly tone?: NoticeTone;
  readonly variables?: MessageVariables;
};

type SurveyConfirmation = "open" | "publish";

export function SurveyPanel({
  activityOpenAvailable,
  activityBlockedReason,
  configurationOpen,
  onConfigure,
  courseId,
  courseReference,
  onPresentationStateChange,
  session,
  templateLibraryVersion,
  onOpenTemplates,
  visible = true,
}: {
  readonly visible?: boolean;
  readonly activityOpenAvailable: boolean;
  readonly activityBlockedReason?: string | undefined;
  readonly configurationOpen: boolean;
  readonly onConfigure: () => void;
  readonly courseId: string;
  readonly courseReference: string;
  readonly onPresentationStateChange?: (
    state: SurveyPresentationState,
    summary?: ActivitySummary,
  ) => void;
  readonly session: ClassSessionView;
  readonly templateLibraryVersion: number;
  readonly onOpenTemplates?: () => void;
}) {
  const writeLease = useSessionWriteLease();

  const { formatDateTime, formatNumber, t } = useI18n();
  const translatorRef = useRef(t);
  translatorRef.current = t;
  const [mode, setMode] = useState<"identified" | "pseudonymous" | "anonymous">(
    "identified",
  );
  const [visibility, setVisibility] = useState<
    "operator" | "display" | "reviewed_display"
  >("display");
  const [definition, setDefinition] = useState<SurveyDefinitionRequest>(() =>
    defaultDefinition(t, session),
  );
  const [savedDefinition, setSavedDefinition] = useState<SurveyDefinition>();
  const [pulse, setPulse] = useState<ExitPulse>();
  const [durationMinutes, setDurationMinutes] = useState(1);
  useEffect(() => {
    setDurationMinutes(1);
  }, [pulse?.exit_pulse_instance_id, session.class_session_id]);
  const [result, setResult] = useState<SurveyResult>();
  const [message, setMessage] = useState<Message>();
  const [busy, setBusy] = useState(false);
  const [recovering, setRecovering] = useState(true);
  const [readFailed, setReadFailed] = useState(false);
  const [confirmation, setConfirmation] = useState<SurveyConfirmation>();
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewPending, setReviewPending] = useState<"primary" | "secondary">();
  const focusAfterReview = useRef(false);
  const lifetime = useRef(new AbortController());
  const recoveryTicket = useRef(0);
  const accessDenied = useRef(false);
  const [denied, setDenied] = useState(false);
  const deny = useCallback(() => {
    accessDenied.current = true;
    lifetime.current.abort();
    setDenied(true);
    setReadFailed(true);
    setPulse(undefined);
    setResult(undefined);
    setSavedDefinition(undefined);
    setDefinition(defaultDefinition(translatorRef.current, session));
    setConfirmation(undefined);
    setReviewOpen(false);
    setReviewPending(undefined);
    requestSessionRecheck();
  }, [session.class_session_id]);
  useEffect(() => subscribeSessionBoundary(deny), [deny]);

  const recover = useCallback(async (): Promise<boolean> => {
    if (accessDenied.current) return false;
    const ticket = ++recoveryTicket.current;
    const ownerSignal = AbortSignal.any([
      lifetime.current.signal,
      ...(writeLease ? [writeLease.signal] : []),
    ]);
    const signal = AbortSignal.any([ownerSignal, AbortSignal.timeout(30000)]);
    const isCurrent = () =>
      !ownerSignal.aborted && ticket === recoveryTicket.current;
    setRecovering(true);
    setReadFailed(false);
    try {
      const nextPulse = await loadSurveyPulse(
        courseId,
        session.class_session_id,
        signal,
      );
      const nextDefinition = await loadSurveyDefinition(
        courseId,
        nextPulse.survey_definition_id,
        signal,
      );
      if (!isCurrent()) return false;
      setPulse(nextPulse);
      setSavedDefinition(nextDefinition);
      setDefinition(definitionRequest(nextDefinition));
      setMode(nextPulse.participation_mode);
      setVisibility(nextPulse.result_visibility);
      setReadFailed(false);
      if (nextPulse.state !== "lobby") {
        const nextResult = await loadSurveyResults(
          courseId,
          nextPulse.exit_pulse_instance_id,
          signal,
        );
        if (!isCurrent()) return false;
        setResult(nextResult);
      }
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      if (
        error instanceof ApiClientError &&
        [401, 403].includes(error.status)
      ) {
        deny();
        return false;
      }
      if (error instanceof ApiClientError && error.status === 404) {
        setPulse(undefined);
        setReadFailed(false);
        return false;
      }
      setReadFailed(true);
      setMessage({ key: "operator.survey.loadFailure", tone: "error" });
      return false;
    } finally {
      if (isCurrent()) setRecovering(false);
    }
  }, [courseId, session.class_session_id, writeLease, deny]);

  const previouslyVisible = useRef(visible);
  useEffect(() => {
    const opened = visible && !previouslyVisible.current;
    previouslyVisible.current = visible;
    // An absent retained panel must still recover a Survey created from another entry point.
    // Reuse an initial recovery so a second completion cannot overwrite a lobby draft.
    if (opened && !pulse && !recovering) void recover();
  }, [visible, pulse, recovering, recover]);

  useEffect(() => {
    lifetime.current.abort();
    lifetime.current = new AbortController();
    accessDenied.current = false;
    setDenied(false);
    setMode("identified");
    setVisibility("display");
    setDefinition(defaultDefinition(translatorRef.current, session));
    setSavedDefinition(undefined);
    setPulse(undefined);
    setResult(undefined);
    setReadFailed(false);
    setMessage(undefined);
    setConfirmation(undefined);
    setReviewOpen(false);
    setReviewPending(undefined);
    focusAfterReview.current = false;
    void recover();
    return () => lifetime.current.abort();
  }, [recover, session.class_session_id]);

  useEffect(() => {
    onPresentationStateChange?.(
      recovering ? "loading" : readFailed ? "error" : (pulse?.state ?? "none"),
      !recovering && !readFailed && pulse?.state === "open"
        ? {
            label: t("operator.survey.section"),
            closesAt: pulse.closes_at,
            serverTime: pulse.server_time ?? "",
            teacherControl: pulse.teacher_control,
          }
        : undefined,
    );
  }, [onPresentationStateChange, pulse, readFailed, recovering, t]);

  useEffect(() => {
    if (!focusAfterReview.current || reviewOpen || !pulse?.review_decision)
      return;
    focusAfterReview.current = false;
    document.getElementById("operator-survey-task-heading")?.focus();
  }, [pulse?.review_decision, reviewOpen]);

  useEffect(() => {
    if (!courseReference || !pulse || accessDenied.current) return;
    const controller = new AbortController();
    const readSignal = (signal: AbortSignal) =>
      AbortSignal.any([
        signal,
        controller.signal,
        lifetime.current.signal,
        ...(writeLease ? [writeLease.signal] : []),
      ]);
    const freshness = { state: true, result: true };
    const setFresh = (source: "state" | "result", fresh: boolean) => {
      freshness[source] = fresh;
      setReadFailed(
        !freshness.state || (pulse.state !== "lobby" && !freshness.result),
      );
    };
    const stateScope = {
      course_reference: courseReference,
      projection: "exit-pulse-state.v1",
      session_reference: session.class_session_id,
    } as const;
    const stateRecovery = createBrowserProjectionRecovery<ExitPulse>({
      readSnapshot: async ({ signal }) => {
        const value = await loadSurveyPulse(
          courseId,
          session.class_session_id,
          readSignal(signal),
        );
        return { scope: stateScope, value, version: value.version };
      },
      scope: stateScope,
      streamUrl: streamUrl(stateScope),
    });
    const removeState = stateRecovery.subscribe((view) => {
      if (controller.signal.aborted || accessDenied.current) return;
      if (view.state === "unauthorized") {
        deny();
        return;
      }
      setFresh(
        "state",
        view.state !== "stale" && !view.failure && Boolean(view.snapshot),
      );
      const next = view.snapshot?.value;
      if (next) {
        setPulse((current) => preferNewestProjection(current, next));
      }
    });
    stateRecovery.start();
    const stopStateReconciliation =
      startAuthoritativeRestReconciliation(stateRecovery);

    const resultScope = {
      course_reference: courseReference,
      projection: "exit-pulse-results.v1",
      session_reference: session.class_session_id,
    } as const;
    const resultRecovery = createBrowserProjectionRecovery<SurveyResult>({
      readSnapshot: async ({ signal }) => {
        const value = await loadSurveyResults(
          courseId,
          pulse.exit_pulse_instance_id,
          readSignal(signal),
        );
        return { scope: resultScope, value, version: value.version };
      },
      scope: resultScope,
      streamUrl: streamUrl(resultScope),
    });
    const removeResult = resultRecovery.subscribe((view) => {
      if (controller.signal.aborted || accessDenied.current) return;
      if (view.state === "unauthorized") {
        deny();
        return;
      }
      setFresh(
        "result",
        view.state !== "stale" && !view.failure && Boolean(view.snapshot),
      );
      const next = view.snapshot?.value;
      if (next) {
        setResult((current) => preferNewestProjection(current, next));
      }
    });
    resultRecovery.start();
    const stopResultReconciliation =
      startAuthoritativeRestReconciliation(resultRecovery);
    return () => {
      controller.abort();
      stopStateReconciliation();
      stopResultReconciliation();
      removeState();
      removeResult();
      void stateRecovery.close();
      void resultRecovery.close();
    };
  }, [
    courseId,
    courseReference,
    pulse?.exit_pulse_instance_id,
    session.class_session_id,
  ]);

  async function createOrRecover() {
    if (!savedDefinition || accessDenied.current || readFailed || recovering)
      return;
    const restoreFocus = captureFocusAfterUpdate();
    setBusy(true);
    setMessage(undefined);
    try {
      const next = await createSurveyPulse(
        writeLease,
        courseId,
        session.class_session_id,
        savedDefinition.survey_definition_id,
      );
      setPulse(next);
      setMessage({ key: "operator.survey.createConfirmed", tone: "success" });
      restoreFocus();
    } catch {
      const recovered = await recover();
      setMessage(
        recovered
          ? { key: "operator.survey.recovered", tone: "success" }
          : { key: "operator.survey.createFailure", tone: "error" },
      );
      restoreFocus();
    } finally {
      setBusy(false);
    }
  }

  async function saveLobby() {
    if (
      !pulse ||
      !savedDefinition ||
      accessDenied.current ||
      readFailed ||
      recovering
    )
      return;
    const restoreFocus = captureFocusAfterUpdate();
    setBusy(true);
    setMessage(undefined);
    try {
      const next = await configureSurveyPulse(
        writeLease,
        courseId,
        pulse.exit_pulse_instance_id,
        pulse.version,
        mode,
        visibility,
        session.class_session_id,
      );
      setPulse(next);
      setMessage({ key: "operator.survey.saveConfirmed", tone: "success" });
      restoreFocus();
    } catch {
      setMessage({ key: "operator.survey.saveFailure", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function runLifecycle(
    action: (version: number) => Promise<ExitPulse>,
    success: (next: ExitPulse) => Message,
  ): Promise<boolean> {
    if (!pulse) return false;
    armTimerSound();
    const restoreFocus = captureFocusAfterUpdate();
    setBusy(true);
    setMessage(undefined);
    try {
      const next = await action(pulse.version);
      setPulse(next);
      setMessage(success(next));
      restoreFocus();
      return true;
    } catch {
      await recover();
      setMessage({ key: "operator.survey.stateUnknown", tone: "error" });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function confirmAction() {
    if (!pulse || !confirmation) return;
    if (
      confirmation === "open" &&
      (!activityOpenAvailable || !validActivityMinutes(durationMinutes))
    ) {
      setConfirmation(undefined);
      return;
    }
    const succeeded =
      confirmation === "open"
        ? await runLifecycle(
            (version) =>
              openSurveyPulse(
                writeLease,
                courseId,
                pulse.exit_pulse_instance_id,
                version,
                durationMinutes * 60,
                session.class_session_id,
              ),
            (next) => ({
              key: "operator.survey.openConfirmed",
              tone: "success",
              variables: {
                time: next.closes_at
                  ? formatDateTime(next.closes_at, { timeStyle: "short" })
                  : "—",
              },
            }),
          )
        : await runLifecycle(
            (version) =>
              publishSurvey(
                writeLease,
                courseId,
                pulse.exit_pulse_instance_id,
                version,
                session.class_session_id,
              ),
            () => ({
              key: "operator.survey.publishedConfirmed",
              tone: "success",
            }),
          );
    if (succeeded) setConfirmation(undefined);
  }

  async function decideReview(decision: "keep_private" | "publish_aggregate") {
    if (!pulse || accessDenied.current || readFailed || recovering) return;
    setReviewPending(decision === "keep_private" ? "secondary" : "primary");
    try {
      const succeeded = await runLifecycle(
        (version) =>
          reviewSurvey(
            writeLease,
            courseId,
            pulse.exit_pulse_instance_id,
            version,
            decision,
            session.class_session_id,
          ),
        () => ({
          key:
            decision === "keep_private"
              ? "operator.survey.keepPrivateConfirmed"
              : "operator.survey.approveConfirmed",
          tone: "success",
        }),
      );
      if (succeeded) {
        focusAfterReview.current = true;
        setReviewOpen(false);
      }
    } finally {
      setReviewPending(undefined);
    }
  }

  const lobbySaved = Boolean(
    pulse &&
      savedDefinition &&
      pulse.participation_mode === mode &&
      pulse.result_visibility === visibility,
  );
  const finalProjectionReady = Boolean(
    pulse?.state === "locked" && pulse.projection_status === "ready",
  );
  const reviewedDisplay = pulse?.result_visibility === "reviewed_display";
  const canClose = finalProjectionReady;
  const readOnly =
    session.state === "completed" || readFailed || recovering || denied;

  useEffect(() => {
    if (activityOpenAvailable || confirmation !== "open") return;
    setConfirmation(undefined);
  }, [activityOpenAvailable, confirmation]);

  if (denied)
    return <Notice tone="error">{t("operator.survey.loadFailure")}</Notice>;

  return (
    <TaskCard
      headingId="operator-survey-task-heading"
      headingTabIndex={-1}
      state={
        busy || recovering
          ? "pending"
          : pulse?.state === "closed"
            ? "confirmed"
            : "default"
      }
      title={t("operator.survey.section")}
    >
      {recovering ? <p role="status">{t("common.working")}</p> : null}
      {!recovering && pulse ? (
        <p>
          {t(
            pulse.state === "lobby"
              ? "operator.survey.nextLobby"
              : pulse.state === "open"
                ? "operator.survey.nextOpen"
                : pulse.state === "closed"
                  ? "operator.survey.nextClosed"
                  : finalProjectionReady
                    ? "operator.survey.nextReady"
                    : "operator.survey.preparingDetail",
          )}
        </p>
      ) : null}

      {!recovering &&
      !readOnly &&
      !pulse &&
      !activityOpenAvailable &&
      activityBlockedReason ? (
        <Notice>{activityBlockedReason}</Notice>
      ) : null}

      {!recovering && !readOnly && !pulse && !configurationOpen ? (
        <Button
          disabled={!activityOpenAvailable}
          onClick={onConfigure}
          prominent
        >
          {t("operator.survey.configure")}
        </Button>
      ) : null}

      {!recovering && readOnly && !pulse ? (
        <p>{t("operator.survey.notCreated")}</p>
      ) : null}

      {!recovering && !readOnly && !pulse && configurationOpen ? (
        <>
          <ActivityTemplatePicker
            courseId={courseId}
            disabled={busy}
            id={`exit-pulse-template-${session.class_session_id}`}
            libraryVersion={templateLibraryVersion}
            onOpenTemplates={onOpenTemplates}
            onSelectionChange={(template) => {
              setSavedDefinition(template);
              if (template) setMode(template.default_participation_mode);
              setDefinition(
                template
                  ? definitionRequest(template)
                  : defaultDefinition(translatorRef.current, session),
              );
            }}
            selectedTemplate={savedDefinition}
          />
          <div
            className={`${styles.lifecycleActions} ${styles.surveyStartActions}`}
          >
            <Button
              disabled={busy || !savedDefinition}
              onClick={() => void createOrRecover()}
              pending={busy}
              pendingLabel={t("operator.survey.saving")}
              prominent
            >
              {t("operator.survey.create")}
            </Button>
            <Button
              disabled={busy}
              onClick={() => void recover()}
              variant="secondary"
            >
              {t("operator.survey.refresh")}
            </Button>
          </div>
          {!savedDefinition ? (
            <p>{t("operator.template.chooseBeforeActivity")}</p>
          ) : null}
        </>
      ) : null}

      {!recovering &&
      !readOnly &&
      (pulse?.state === "lobby" || (!pulse && configurationOpen)) ? (
        <>
          {pulse?.state === "lobby" && savedDefinition ? (
            <ActivityTemplatePicker
              courseId={courseId}
              disabled
              id={`exit-pulse-template-${session.class_session_id}`}
              libraryVersion={templateLibraryVersion}
              onOpenTemplates={onOpenTemplates}
              onSelectionChange={(template) => {
                if (template) {
                  setSavedDefinition(template);
                  setMode(template.default_participation_mode);
                  setDefinition(definitionRequest(template));
                }
              }}
              selectedTemplate={savedDefinition}
            />
          ) : null}
          <SurveyEditor
            definition={definition}
            disabled={busy}
            mode={mode}
            onDefinitionChange={setDefinition}
            onModeChange={setMode}
            onVisibilityChange={setVisibility}
            showDefinitionFields={false}
            sessionId={session.class_session_id}
            visibility={visibility}
          />
        </>
      ) : null}

      {pulse ? (
        <div className={styles.surveyFacts}>
          <StatusBadge tone={pulse.state === "closed" ? "success" : "accent"}>
            {t(surveyStateKey(pulse.state))}
          </StatusBadge>
          <div className={styles.metrics}>
            <Metric
              label={t("operator.survey.responses", {
                count: formatNumber(result?.response_count ?? 0),
              })}
              value={formatNumber(result?.response_count ?? 0)}
            />
            <Metric
              label={t("operator.survey.questionCount", {
                count: formatNumber(
                  savedDefinition?.questions.length ??
                    definition.questions.length,
                ),
              })}
              value={formatNumber(
                savedDefinition?.questions.length ??
                  definition.questions.length,
              )}
            />
          </div>
          {pulse.closes_at ? (
            <p>
              {t("operator.survey.deadline", {
                time: formatDateTime(pulse.closes_at, { timeStyle: "short" }),
              })}
            </p>
          ) : null}
          <a
            className={styles.studentPulseLink}
            href={`/student?survey=${encodeURIComponent(
              pulse.exit_pulse_instance_id,
            )}`}
            rel="noreferrer"
            target="_blank"
          >
            {t("operator.survey.studentEntry")}
          </a>
        </div>
      ) : null}

      {!readOnly && pulse?.state === "lobby" ? (
        lobbySaved ? (
          <>
            <ActivityDurationField
              value={durationMinutes}
              onChange={setDurationMinutes}
              disabled={busy || confirmation !== undefined}
            />
            <Button
              disabled={
                busy ||
                !activityOpenAvailable ||
                !validActivityMinutes(durationMinutes)
              }
              onClick={() => setConfirmation("open")}
              prominent
            >
              {t("operator.survey.open")}
            </Button>
            {!activityOpenAvailable && activityBlockedReason ? (
              <Notice>{activityBlockedReason}</Notice>
            ) : null}
          </>
        ) : (
          <Button disabled={busy} onClick={() => void saveLobby()} prominent>
            {t("operator.survey.save")}
          </Button>
        )
      ) : null}

      {!readOnly && pulse ? (
        <TeacherControlControls
          control={pulse.teacher_control}
          state={pulse.state}
          busy={busy}
          canReopen={activityOpenAvailable}
          canReveal={
            pulse.result_visibility === "display" &&
            (pulse.state === "closed" ||
              (pulse.state === "locked" &&
                pulse.participation_mode !== "anonymous"))
          }
          onAction={(action, seconds) =>
            void runLifecycle(
              async (version) => {
                const next = await teacherControlSurvey(
                  writeLease,
                  courseId,
                  pulse.exit_pulse_instance_id,
                  {
                    activity_kind: "exit_pulse",
                    expected_version: version,
                    action,
                    ...(seconds === undefined ? {} : { seconds }),
                  },
                  session.class_session_id,
                );
                if (!("exit_pulse_instance_id" in next))
                  throw new Error("Unexpected activity");
                return next;
              },
              () => ({ key: "teacherControl.updated", tone: "success" }),
            )
          }
        />
      ) : null}

      {!readOnly && pulse?.state === "open" ? (
        <div className={styles.lifecycleActions}>
          <ServerDeadline
            closesAt={pulse.closes_at}
            open
            teacherControl={pulse.teacher_control}
            sound
            serverTime={pulse.server_time ?? ""}
          />
          <Button
            disabled={busy}
            onClick={() =>
              void runLifecycle(
                (version) =>
                  lockDueSurvey(
                    writeLease,
                    courseId,
                    pulse.exit_pulse_instance_id,
                    version,
                  ),
                () => ({
                  key: "operator.survey.lockedConfirmed",
                  tone: "success",
                }),
              )
            }
            variant="secondary"
          >
            {t("operator.survey.lockDue")}
          </Button>
        </div>
      ) : null}

      {!readOnly && pulse?.state === "locked" ? (
        <LockedActions
          busy={busy}
          canClose={canClose}
          finalProjectionReady={finalProjectionReady}
          onClose={() =>
            void runLifecycle(
              (version) =>
                closeSurvey(
                  writeLease,
                  courseId,
                  pulse.exit_pulse_instance_id,
                  version,
                ),
              () => ({
                key: "operator.survey.closedConfirmed",
                tone: "success",
              }),
            )
          }
          onReview={() => setReviewOpen(true)}
          onPublish={() => setConfirmation("publish")}
          onRefresh={() => void recover()}
          pulse={pulse}
          reviewedDisplay={Boolean(reviewedDisplay)}
        />
      ) : null}

      {!readOnly && pulse?.state === "closed" && reviewedDisplay ? (
        <div className={styles.lifecycleActions}>
          {pulse.review_decision === null ? (
            <Button disabled={busy} onClick={() => setReviewOpen(true)}>
              {t("operator.survey.reviewResults")}
            </Button>
          ) : pulse.review_decision === "publish_aggregate" &&
            !pulse.published_at ? (
            <Button disabled={busy} onClick={() => setConfirmation("publish")}>
              {t("operator.survey.publish")}
            </Button>
          ) : null}
        </div>
      ) : null}

      {pulse && pulse.state !== "lobby" ? (
        <Result
          classSessionId={session.class_session_id}
          courseId={courseId}
          pulse={pulse}
          result={result}
        />
      ) : null}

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
          {t(message.key, message.variables)}
        </Notice>
      ) : null}

      {pulse ? (
        <Diagnostics>
          <dl className={styles.diagnosticsList}>
            <div>
              <dt>{t("operator.survey.resultState")}</dt>
              <dd>{t(surveyStateKey(pulse.state))}</dd>
            </div>
            <div>
              <dt>{t("operator.session.version")}</dt>
              <dd>{formatNumber(pulse.version)}</dd>
            </div>
          </dl>
        </Diagnostics>
      ) : null}

      {confirmation && pulse ? (
        <ConfirmDialog
          cancelLabel={t("common.cancel")}
          confirmLabel={t(
            confirmation === "open"
              ? "operator.survey.confirmOpen"
              : "operator.survey.confirmPublish",
          )}
          description={t(
            confirmation === "open"
              ? "operator.survey.openDialogBody"
              : "operator.survey.publishDialogBody",
            { minutes: durationMinutes },
          )}
          onCancel={() => setConfirmation(undefined)}
          onConfirm={() => void confirmAction()}
          open
          pending={busy}
          pendingLabel={t("common.working")}
          title={t(
            confirmation === "open"
              ? "operator.survey.openDialogTitle"
              : "operator.survey.publishDialogTitle",
            { title: definition.title },
          )}
          variant="primary"
        />
      ) : null}

      {reviewOpen &&
      (pulse?.state === "closed" ||
        (pulse?.state === "locked" &&
          pulse.participation_mode !== "anonymous")) &&
      pulse.result_visibility === "reviewed_display" &&
      pulse.review_decision === null ? (
        <DecisionDialog
          cancelLabel={t("common.cancel")}
          description={t("operator.survey.reviewDialogBody")}
          onCancel={() => setReviewOpen(false)}
          onPrimary={() => void decideReview("publish_aggregate")}
          onSecondary={() => void decideReview("keep_private")}
          open
          pendingLabel={t("common.working")}
          primaryLabel={t("operator.survey.approveDisplay")}
          secondaryLabel={t("operator.survey.keepPrivate")}
          title={t("operator.survey.reviewDialogTitle")}
          {...(reviewPending ? { pendingAction: reviewPending } : {})}
        />
      ) : null}
    </TaskCard>
  );
}

function preferNewestProjection<
  T extends {
    readonly exit_pulse_instance_id: string;
    readonly version: number;
  },
>(current: T | undefined, next: T): T {
  if (
    !current ||
    current.exit_pulse_instance_id !== next.exit_pulse_instance_id ||
    next.version >= current.version
  ) {
    return next;
  }
  return current;
}

function SurveyEditor({
  definition,
  disabled,
  mode,
  onDefinitionChange,
  onModeChange,
  onVisibilityChange,
  showDefinitionFields,
  sessionId,
  visibility,
}: {
  readonly definition: SurveyDefinitionRequest;
  readonly disabled: boolean;
  readonly mode: "identified" | "pseudonymous" | "anonymous";
  readonly onDefinitionChange: (value: SurveyDefinitionRequest) => void;
  readonly onModeChange: (
    value: "identified" | "pseudonymous" | "anonymous",
  ) => void;
  readonly onVisibilityChange: (
    value: "operator" | "display" | "reviewed_display",
  ) => void;
  readonly showDefinitionFields: boolean;
  readonly sessionId: string;
  readonly visibility: "operator" | "display" | "reviewed_display";
}) {
  const { t } = useI18n();
  return (
    <div className={styles.surveyEditor}>
      <p>
        {t(
          showDefinitionFields
            ? "operator.survey.intro"
            : "operator.survey.activitySettingsIntro",
        )}
      </p>
      {showDefinitionFields ? (
        <>
          <label htmlFor={`survey-title-${sessionId}`}>
            {t("operator.survey.title")}
          </label>
          <input
            disabled={disabled}
            id={`survey-title-${sessionId}`}
            onChange={(event) =>
              onDefinitionChange({ ...definition, title: event.target.value })
            }
            required
            value={definition.title}
          />
          <QuestionEditor
            disabled={disabled}
            onChange={onDefinitionChange}
            value={definition}
          />
        </>
      ) : null}
      <fieldset disabled={disabled}>
        <legend>{t("operator.survey.modeLegend")}</legend>
        <label>
          <input
            checked={mode === "identified"}
            name={`survey-mode-${sessionId}`}
            onChange={() => onModeChange("identified")}
            type="radio"
          />
          <span>
            <strong>{t("operator.survey.identified")}</strong>
            <small>{t("operator.survey.identifiedExplanation")}</small>
          </span>
        </label>
        <label>
          <input
            checked={mode === "pseudonymous"}
            name={`survey-mode-${sessionId}`}
            onChange={() => onModeChange("pseudonymous")}
            type="radio"
          />
          <span>
            <strong>{t("operator.survey.pseudonymous")}</strong>
            <small>{t("operator.survey.pseudonymousExplanation")}</small>
          </span>
        </label>
        <label>
          <input
            checked={mode === "anonymous"}
            name={`survey-mode-${sessionId}`}
            onChange={() => onModeChange("anonymous")}
            type="radio"
          />
          <span>
            <strong>{t("operator.survey.anonymous")}</strong>
            <small>{t("operator.survey.anonymousExplanation")}</small>
          </span>
        </label>
      </fieldset>
      <label htmlFor={`survey-visibility-${sessionId}`}>
        {t("operator.survey.visibility")}
      </label>
      <select
        disabled={disabled}
        id={`survey-visibility-${sessionId}`}
        onChange={(event) =>
          onVisibilityChange(
            event.target.value as "operator" | "display" | "reviewed_display",
          )
        }
        value={visibility}
      >
        <option value="operator">{t("operator.survey.operatorOnly")}</option>
        <option value="display">{t("operator.survey.displayAggregate")}</option>
        <option value="reviewed_display">
          {t("operator.survey.reviewedDisplay")}
        </option>
      </select>
    </div>
  );
}

function LockedActions({
  busy,
  canClose,
  finalProjectionReady,
  onClose,
  onPublish,
  onRefresh,
  onReview,
  pulse,
  reviewedDisplay,
}: {
  readonly busy: boolean;
  readonly canClose: boolean;
  readonly finalProjectionReady: boolean;
  readonly onClose: () => void;
  readonly onPublish: () => void;
  readonly onRefresh: () => void;
  readonly onReview: () => void;
  readonly pulse: ExitPulse;
  readonly reviewedDisplay: boolean;
}) {
  const { formatDateTime, t } = useI18n();
  // Background readiness must not retarget a focused action to a new command.
  if (!finalProjectionReady) {
    return (
      <div key="preparing-results">
        <Notice>{t("operator.survey.preparingDetail")}</Notice>
        <Button disabled={busy} onClick={onRefresh} variant="secondary">
          {t("operator.survey.refresh")}
        </Button>
      </div>
    );
  }
  if (pulse.participation_mode === "anonymous")
    return (
      <Button disabled={busy || !canClose} onClick={onClose} prominent>
        {t("operator.survey.close")}
      </Button>
    );
  return (
    <div key="close-exit-pulse">
      {reviewedDisplay && pulse.review_decision === null ? (
        <Button key="review-results" disabled={busy} onClick={onReview}>
          {t("operator.survey.reviewResults")}
        </Button>
      ) : reviewedDisplay &&
        pulse.review_decision === "publish_aggregate" &&
        !pulse.published_at ? (
        <Button key="publish-results" disabled={busy} onClick={onPublish}>
          {t("operator.survey.publish")}
        </Button>
      ) : null}
      {pulse.published_at ? (
        <p>
          {t("operator.survey.reviewPublished", {
            time: formatDateTime(pulse.published_at, { timeStyle: "short" }),
          })}
        </p>
      ) : null}
      <Button disabled={busy || !canClose} onClick={onClose} prominent>
        {t("operator.survey.close")}
      </Button>
    </div>
  );
}

function QuestionEditor({
  value,
  onChange,
  disabled,
}: {
  readonly value: SurveyDefinitionRequest;
  readonly onChange: (value: SurveyDefinitionRequest) => void;
  readonly disabled: boolean;
}) {
  const { t } = useI18n();
  const change = (
    index: number,
    next: SurveyDefinitionRequest["questions"][number],
  ) =>
    onChange({
      ...value,
      questions: value.questions.map((question, position) =>
        position === index ? next : question,
      ),
    });
  return (
    <section className={styles.questionEditor}>
      <h4>{t("operator.survey.questions")}</h4>
      {value.questions.map((question, index) => (
        <fieldset disabled={disabled} key={index}>
          <legend>
            {t("operator.survey.question", { number: String(index + 1) })}
          </legend>
          <label>
            {t("operator.survey.type")}
            <select
              onChange={(event) =>
                change(
                  index,
                  questionForType(
                    event.target
                      .value as SurveyDefinitionRequest["questions"][number]["type"],
                    question.prompt,
                    t,
                  ),
                )
              }
              value={question.type}
            >
              <option value="single_choice">
                {t("operator.survey.singleChoice")}
              </option>
              <option value="multiple_choice">
                {t("operator.survey.multipleChoice")}
              </option>
              <option value="scale">{t("operator.survey.scale")}</option>
              <option value="ranking">{t("operator.survey.ranking")}</option>
              <option value="free_text">{t("operator.survey.freeText")}</option>
            </select>
          </label>
          <label>
            {t("operator.survey.prompt")}
            <input
              onChange={(event) =>
                change(index, { ...question, prompt: event.target.value })
              }
              required
              value={question.prompt}
            />
          </label>
          <label>
            <input
              checked={question.required}
              onChange={(event) =>
                change(index, { ...question, required: event.target.checked })
              }
              type="checkbox"
            />
            {t("operator.survey.required")}
          </label>
          {question.options ? (
            <label>
              {t("operator.survey.options")}
              <input
                onChange={(event) =>
                  change(index, {
                    ...question,
                    options: event.target.value
                      .split(",")
                      .map((label) => ({ label: label.trim() }))
                      .filter((option) => option.label),
                  })
                }
                value={question.options
                  .map((option) => option.label)
                  .join(", ")}
              />
            </label>
          ) : null}
          {question.type === "multiple_choice" ? (
            <>
              <NumberField
                label={t("operator.survey.minimumSelections")}
                onChange={(multipleMin) =>
                  change(index, { ...question, multipleMin })
                }
                value={question.multipleMin ?? 1}
              />
              <NumberField
                label={t("operator.survey.maximumSelections")}
                onChange={(multipleMax) =>
                  change(index, { ...question, multipleMax })
                }
                value={question.multipleMax ?? 2}
              />
            </>
          ) : null}
          {question.type === "scale" ? (
            <>
              <NumberField
                label={t("operator.survey.scaleMinimum")}
                onChange={(scaleMin) =>
                  change(index, { ...question, scaleMin })
                }
                value={question.scaleMin ?? 1}
              />
              <NumberField
                label={t("operator.survey.scaleMaximum")}
                onChange={(scaleMax) =>
                  change(index, { ...question, scaleMax })
                }
                value={question.scaleMax ?? 5}
              />
              <NumberField
                label={t("operator.survey.scaleStep")}
                onChange={(scaleStep) =>
                  change(index, { ...question, scaleStep })
                }
                value={question.scaleStep ?? 1}
              />
            </>
          ) : null}
          {question.type === "free_text" ? (
            <NumberField
              label={t("operator.survey.maximumCharacters")}
              onChange={(freeTextMax) =>
                change(index, { ...question, freeTextMax })
              }
              value={question.freeTextMax ?? 500}
            />
          ) : null}
        </fieldset>
      ))}
    </section>
  );
}

function NumberField({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
}) {
  return (
    <label>
      {label}
      <input
        min={1}
        onChange={(event) => onChange(Number(event.target.value))}
        type="number"
        value={value}
      />
    </label>
  );
}

function Result({
  classSessionId,
  courseId,
  pulse,
  result,
}: {
  readonly classSessionId: string;
  readonly courseId: string;
  readonly pulse: ExitPulse;
  readonly result: SurveyResult | undefined;
}) {
  const { formatNumber, t } = useI18n();
  if (!result || result.projection_status !== "ready") {
    return <Notice>{t("operator.survey.preparingDetail")}</Notice>;
  }
  return (
    <section className={styles.surveyResults}>
      <h4>{t("operator.survey.results")}</h4>
      <p>
        {t("operator.survey.responseMode", {
          count: formatNumber(result.response_count),
          mode: t(
            result.participation_mode === "identified"
              ? "operator.survey.identified"
              : result.participation_mode === "anonymous"
                ? "operator.survey.anonymous"
                : "operator.survey.pseudonymous",
          ),
        })}
      </p>
      {result.participation_mode === "anonymous" && pulse.state === "closed" ? (
        <AnonymousExportControls
          courseId={courseId}
          scopeId={pulse.exit_pulse_instance_id}
        />
      ) : null}
      {result.wall ? (
        <SurveyWallControls
          key={pulse.exit_pulse_instance_id}
          courseId={courseId}
          activityId={pulse.exit_pulse_instance_id}
          activityKind="exit_pulse"
          initial={result}
        />
      ) : null}
      <SurveyResultBreakdown
        historical={result.historical}
        questions={result.questions}
        anonymousAnswers={result.anonymous_answers}
        respondents={result.respondents}
        showRespondents
      />
      {result.participation_mode === "pseudonymous" &&
      result.respondents !== undefined ? (
        <IdentityRevealControl
          classSessionId={classSessionId}
          courseId={courseId}
          expectedResultVersion={result.version}
          surveyKind="exit_pulse"
          targetInstanceId={pulse.exit_pulse_instance_id}
        />
      ) : null}
    </section>
  );
}

function definitionRequest(value: SurveyDefinition): SurveyDefinitionRequest {
  return {
    default_participation_mode: value.default_participation_mode,
    title: value.title,
    questions: value.questions.map((question) => ({
      questionId: question.question_id,
      type: question.type,
      prompt: question.prompt,
      required: question.required,
      ...(question.options && question.options.length > 0
        ? {
            options: question.options.map((option) => ({
              optionId: option.option_id,
              label: option.label,
            })),
          }
        : {}),
      ...(question.multiple_min === null
        ? {}
        : { multipleMin: question.multiple_min }),
      ...(question.multiple_max === null
        ? {}
        : { multipleMax: question.multiple_max }),
      ...(question.scale_min === null ? {} : { scaleMin: question.scale_min }),
      ...(question.scale_max === null ? {} : { scaleMax: question.scale_max }),
      ...(question.scale_step === null
        ? {}
        : { scaleStep: question.scale_step }),
      ...(question.free_text_max === null
        ? {}
        : { freeTextMax: question.free_text_max }),
    })),
  };
}

function defaultDefinition(
  t: (key: MessageKey, variables?: MessageVariables) => string,
  session: ClassSessionView,
): SurveyDefinitionRequest {
  return {
    default_participation_mode: "identified",
    title: defaultSurveyTitle(t("operator.survey.defaultTitle"), session),
    questions: [
      questionForType("single_choice", t("operator.survey.defaultSingle"), t),
      questionForType(
        "multiple_choice",
        t("operator.survey.defaultMultiple"),
        t,
      ),
      questionForType("scale", t("operator.survey.defaultScale"), t),
      questionForType("ranking", t("operator.survey.defaultRanking"), t),
      questionForType("free_text", t("operator.survey.defaultText"), t),
    ],
  };
}

function defaultSurveyTitle(baseTitle: string, session: ClassSessionView) {
  const prefix = `${baseTitle} · `;
  const suffix = ` · ${session.created_at}`;
  const availableSessionTitleLength = Math.max(
    1,
    256 - prefix.length - suffix.length,
  );
  return `${prefix}${session.title.slice(0, availableSessionTitleLength)}${suffix}`;
}

function captureFocusAfterUpdate() {
  const origin = document.activeElement;
  const heading = document.getElementById("operator-survey-task-heading");
  return () => {
    requestAnimationFrame(() => {
      if (!heading?.isConnected) return;
      const current = document.activeElement;
      // A completed command does not own a newer keyboard or pointer target.
      if (current !== origin && current !== document.body) return;
      if (
        origin instanceof HTMLElement &&
        origin.isConnected &&
        !origin.matches(":disabled")
      ) {
        origin.focus();
      } else {
        heading.focus();
      }
    });
  };
}

function questionForType(
  type: SurveyDefinitionRequest["questions"][number]["type"],
  prompt: string,
  t: (key: MessageKey, variables?: MessageVariables) => string,
): SurveyDefinitionRequest["questions"][number] {
  const options = [
    { label: t("operator.survey.defaultOptionOne") },
    { label: t("operator.survey.defaultOptionTwo") },
  ];
  if (type === "single_choice" || type === "ranking") {
    return { type, prompt, required: true, options };
  }
  if (type === "multiple_choice") {
    return {
      type,
      prompt,
      required: true,
      options,
      multipleMin: 1,
      multipleMax: 2,
    };
  }
  if (type === "scale") {
    return {
      type,
      prompt,
      required: true,
      scaleMin: 1,
      scaleMax: 5,
      scaleStep: 1,
    };
  }
  return { type, prompt, required: false, freeTextMax: 500 };
}

function surveyStateKey(state: ExitPulse["state"]): MessageKey {
  const keys: Record<ExitPulse["state"], MessageKey> = {
    closed: "operator.survey.stateClosed",
    lobby: "operator.survey.stateLobby",
    locked: "operator.survey.stateLocked",
    open: "operator.survey.stateOpen",
  };
  return keys[state];
}

function streamUrl(scope: {
  readonly course_reference: string;
  readonly projection: string;
  readonly session_reference: string;
}) {
  const query = new URLSearchParams(scope);
  return `${apiBase.replace(/\/$/u, "")}/v1/realtime/projection-invalidations?${query.toString()}`;
}
