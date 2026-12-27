"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import type { ActivitySummary } from "./activity-summary";
import { armTimerSound } from "../_components/timer-sound";

import {
  teacherControlProfileGraphNetworking,
  type TeacherControlNetworkingRequest,
  ApiClientError,
  addMinuteToProfileGraphNetworking,
  createProfileGraphNetworking,
  endProfileGraphNetworking,
  getOperatorProfileGraphNetworking,
  openProfileGraphNetworking,
  startProfileGraphNetworking,
  restartProfileGraphNetworking,
  pauseProfileGraphNetworking,
  resumeProfileGraphNetworking,
  type ProfileGraphOperatorSnapshot,
} from "@classroom-tool/api-client";
import { useCallback, useEffect, useRef, useState } from "react";

import { readSessionCsrfToken } from "../_components/auth/session-client";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { useI18n } from "../_components/i18n";
import { ProfileGraphDeadline } from "../_components/profile-graph";
import {
  Button,
  ConfirmDialog,
  Metric,
  Notice,
  TaskCard,
} from "../_components/ui";
import { useProfileGraphRecovery } from "../../lib/realtime/use-profile-graph-recovery";
import { clientOptions } from "./operator-client";

export type ProfileGraphPresentationState =
  | "absent"
  | "closed"
  | "draft"
  | "error"
  | "loading"
  | "open";

type Operation =
  | "teacher-control"
  | "start"
  | "restart"
  | "create"
  | "open"
  | "add-minute"
  | "pause"
  | "resume"
  | "end";
type StoredCommand = {
  readonly recordVersion: 1;
  readonly scope: string;
  readonly operation: Operation;
  readonly teacherAction?: TeacherControlNetworkingRequest["action"];
  readonly seconds?: number;
  readonly idempotencyKey: string;
  readonly activityId?: string;
  readonly expectedVersion?: number;
};

const storagePrefix = "classroom-tool.profile-graph.operator.v1:";

export function ProfileGraphNetworkingPanel({
  accountId,
  classSessionId,
  classSessionVersion,
  courseId,
  courseReference,
  onPresentationStateChange,
  onReauthorize,
  sessionActive,
  studentInputAvailable,
}: {
  readonly accountId: string;
  readonly classSessionId: string;
  readonly classSessionVersion: number;
  readonly courseId: string;
  readonly courseReference: string;
  readonly onPresentationStateChange: (
    state: ProfileGraphPresentationState,
    summary?: ActivitySummary,
  ) => void;
  readonly onReauthorize: () => Promise<void>;
  readonly sessionActive: boolean;
  readonly studentInputAvailable: boolean;
}) {
  const writeLease = useSessionWriteLease();

  const { t } = useI18n();
  const scope = `${accountId}\u0000${courseReference}\u0000${classSessionId}`;
  const storageKey = `${storagePrefix}${scope}`;
  const readSnapshot = useCallback(
    (signal: AbortSignal) =>
      getOperatorProfileGraphNetworking(courseId, classSessionId, {
        ...clientOptions,
        signal,
      }),
    [classSessionId, courseId],
  );
  const recovery = useProfileGraphRecovery({
    accountId,
    classSessionId,
    courseReference,
    readSnapshot,
  });
  const [pending, setPending] = useState<StoredCommand>();
  const [message, setMessage] = useState<"failed" | "updated">();
  const [confirmEnd, setConfirmEnd] = useState(false);
  const activeScope = useRef(scope);
  activeScope.current = scope;
  const snapshot =
    recovery.state.kind === "ready" ? recovery.state.snapshot : undefined;

  useEffect(() => {
    setPending(undefined);
    setMessage(undefined);
    setConfirmEnd(false);
    clearOtherCommands(storageKey);
  }, [storageKey]);

  useEffect(
    () =>
      subscribeSessionBoundary(() => {
        clearAllCommands();
        setPending(undefined);
        setMessage(undefined);
        setConfirmEnd(false);
        recovery.deny();
      }),
    [recovery.deny],
  );

  useEffect(() => {
    if (recovery.state.kind !== "ready" && recovery.state.kind !== "absent")
      return;
    const restored = readStoredCommand(storageKey, scope);
    if (restored?.operation === "end") {
      setPending(restored);
      setMessage("failed");
    }
  }, [recovery.state.kind, scope, storageKey]);

  useEffect(() => {
    if (
      !pending ||
      !snapshot ||
      !commandReachedAuthoritativeState(pending, snapshot)
    )
      return;
    window.sessionStorage.removeItem(storageKey);
    setPending(undefined);
    setMessage("updated");
    setConfirmEnd(false);
  }, [pending, snapshot, storageKey]);

  useEffect(() => {
    const next: ProfileGraphPresentationState =
      recovery.state.kind === "ready"
        ? recovery.state.snapshot.activity.state === "ended"
          ? "closed"
          : recovery.state.snapshot.activity.state === "draft"
            ? "draft"
            : "open"
        : recovery.state.kind === "absent"
          ? "absent"
          : recovery.state.kind === "loading"
            ? "loading"
            : "error";
    const activity =
      recovery.state.kind === "ready"
        ? recovery.state.snapshot.activity
        : undefined;
    onPresentationStateChange(
      next,
      next === "open" && activity
        ? {
            label: `${t("operator.networking.profileGraph.section")} · ${t(`operator.networking.profileGraph.state.${activity.state}`)}`,
            closesAt: activity.profile_closes_at,
            serverTime: activity.server_time,
            teacherControl: activity.teacher_control,
          }
        : undefined,
    );
  }, [onPresentationStateChange, recovery.state, t]);

  const execute = useCallback(
    async (command: StoredCommand) => {
      if (!isEndCommand(command)) return;
      armTimerSound();
      setPending(command);
      setMessage(undefined);
      writeStoredCommand(storageKey, command);
      try {
        const csrf = readSessionCsrfToken(writeLease);
        if (command.operation === "create") {
          await createProfileGraphNetworking(
            courseId,
            classSessionId,
            { expected_class_session_version: classSessionVersion },
            csrf,
            command.idempotencyKey,
            clientOptions,
          );
        } else {
          if (!command.activityId || command.expectedVersion === undefined)
            throw new Error("missing command target");
          const body = {
            class_session_id: classSessionId,
            expected_version: command.expectedVersion,
          };
          if (command.operation === "teacher-control") {
            if (!command.teacherAction)
              throw new Error("Missing teacher action");
            await teacherControlProfileGraphNetworking(
              courseId,
              command.activityId,
              {
                ...body,
                action: command.teacherAction,
                ...(command.seconds === undefined
                  ? {}
                  : { seconds: command.seconds }),
              },
              csrf,
              command.idempotencyKey,
              clientOptions,
            );
          } else if (command.operation === "open")
            await openProfileGraphNetworking(
              courseId,
              command.activityId,
              body,
              csrf,
              command.idempotencyKey,
              clientOptions,
            );
          else if (command.operation === "start")
            await startProfileGraphNetworking(
              courseId,
              command.activityId,
              body,
              csrf,
              command.idempotencyKey,
              clientOptions,
            );
          else if (command.operation === "restart")
            await restartProfileGraphNetworking(
              courseId,
              command.activityId,
              { ...body, confirmed: true },
              csrf,
              command.idempotencyKey,
              clientOptions,
            );
          else if (command.operation === "add-minute")
            await addMinuteToProfileGraphNetworking(
              courseId,
              command.activityId,
              body,
              csrf,
              command.idempotencyKey,
              clientOptions,
            );
          else if (command.operation === "pause")
            await pauseProfileGraphNetworking(
              courseId,
              command.activityId,
              body,
              csrf,
              command.idempotencyKey,
              clientOptions,
            );
          else if (command.operation === "resume")
            await resumeProfileGraphNetworking(
              courseId,
              command.activityId,
              body,
              csrf,
              command.idempotencyKey,
              clientOptions,
            );
          else
            await endProfileGraphNetworking(
              courseId,
              command.activityId,
              { ...body, confirmed: true },
              csrf,
              command.idempotencyKey,
              clientOptions,
            );
        }
        if (activeScope.current !== scope) return;
        window.sessionStorage.removeItem(storageKey);
        setPending(undefined);
        setMessage("updated");
        setConfirmEnd(false);
        await onReauthorize();
        recovery.restart();
      } catch (error) {
        if (activeScope.current !== scope) return;
        if (error instanceof ApiClientError && error.status < 500) {
          window.sessionStorage.removeItem(storageKey);
          setPending(undefined);
          if (error.status === 403) {
            clearAllCommands();
            recovery.deny();
          }
        }
        setMessage("failed");
        recovery.requestSnapshot();
      }
    },
    [
      classSessionId,
      classSessionVersion,
      courseId,
      onReauthorize,
      recovery,
      scope,
      storageKey,
    ],
  );

  const issue = (
    operation: Operation,
    teacherAction?: TeacherControlNetworkingRequest["action"],
    seconds?: number,
  ) => {
    if (pending) return void execute(pending);
    const activity = snapshot?.activity;
    if (operation !== "create" && !activity) return;
    void execute({
      recordVersion: 1,
      scope,
      operation,
      ...(teacherAction ? { teacherAction } : {}),
      ...(seconds === undefined ? {} : { seconds }),
      idempotencyKey: crypto.randomUUID(),
      ...(activity
        ? {
            activityId: activity.profile_graph_activity_id,
            expectedVersion: activity.version,
          }
        : {}),
    });
  };

  const state = snapshot?.activity.state;
  const canEnd = state && state !== "draft" && state !== "ended";
  return (
    <TaskCard
      state={
        pending
          ? "pending"
          : recovery.state.kind === "stale"
            ? "error"
            : "default"
      }
      title={t("operator.networking.profileGraph.section")}
    >
      {message ? (
        <Notice transient tone={message === "updated" ? "success" : "warning"}>
          {t(`operator.networking.profileGraph.${message}`)}
        </Notice>
      ) : null}
      {recovery.state.kind === "loading" ? (
        <p>{t("operator.networking.profileGraph.loading")}</p>
      ) : null}
      {recovery.state.kind === "stale" ||
      recovery.state.kind === "unauthorized" ? (
        <Notice tone="warning">
          {t("operator.networking.profileGraph.recovery")}
        </Notice>
      ) : null}
      {snapshot ? (
        <div>
          <p>
            {t("operator.networking.profileGraph.round", {
              round: snapshot.activity.round_number,
            })}
          </p>
          <p>
            <strong>
              {t(
                `operator.networking.profileGraph.state.${snapshot.activity.state}`,
              )}
            </strong>
          </p>
          {state !== "draft" && state !== "ended" ? (
            <ProfileGraphDeadline
              closesAt={snapshot.activity.profile_closes_at}
              teacherControl={snapshot.activity.teacher_control}
              sound
              confirmingLabel={t(
                "operator.networking.profileGraph.confirmingTime",
              )}
              label={t("operator.networking.profileGraph.remaining")}
              onElapsed={recovery.requestSnapshot}
              pausedRemainingMs={snapshot.activity.profile_remaining_ms}
              serverTime={snapshot.activity.server_time}
            />
          ) : null}
          {state === "profile_open" || state === "profile_paused" ? (
            <>
              <p>
                {t("operator.networking.profileGraph.progress", {
                  checkedIn: snapshot.aggregate.checked_in_count,
                  joined: snapshot.aggregate.profile_count,
                })}
              </p>
            </>
          ) : null}
          <div>
            <Metric
              label={t("operator.networking.profileGraph.participants")}
              value={snapshot.aggregate.profile_count}
            />
            <Metric
              label={t("operator.networking.profileGraph.pending")}
              value={snapshot.aggregate.pending_invitation_count}
            />
            <Metric
              label={t("operator.networking.profileGraph.connections")}
              value={snapshot.aggregate.connection_count}
            />
          </div>
        </div>
      ) : null}
      {snapshot?.history?.length ? (
        <details>
          <summary>{t("operator.networking.profileGraph.history")}</summary>
          <ul>
            {snapshot.history.map((round) => (
              <li key={round.activity_id}>
                {t("operator.networking.profileGraph.historyRound", {
                  round: round.round_number,
                  participants: round.profile_count,
                  connections: round.connection_count,
                })}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {canEnd ? (
        <Button variant="destructive" onClick={() => setConfirmEnd(true)}>
          {t("operator.networking.profileGraph.end")}
        </Button>
      ) : null}
      <ConfirmDialog
        cancelLabel={t("common.cancel")}
        confirmLabel={t("operator.networking.profileGraph.confirmEnd")}
        description={t("operator.networking.profileGraph.endImpact")}
        onCancel={() => setConfirmEnd(false)}
        onConfirm={() => issue("end")}
        open={confirmEnd}
        pending={pending?.operation === "end"}
        title={t("operator.networking.profileGraph.confirmEnd")}
      />
    </TaskCard>
  );
}

function commandReachedAuthoritativeState(
  command: StoredCommand,
  snapshot: ProfileGraphOperatorSnapshot,
) {
  const state = snapshot.activity.state;
  if (command.operation === "teacher-control") return false;
  if (command.operation === "create") return true;
  if (command.operation === "restart")
    return snapshot.activity.profile_graph_activity_id !== command.activityId;
  if (snapshot.activity.profile_graph_activity_id !== command.activityId)
    return true;
  if (command.operation === "start")
    return state === "active" || state === "active_paused" || state === "ended";
  if (command.operation === "open") return state !== "draft";
  if (command.operation === "add-minute")
    return snapshot.activity.profile_extended;
  if (command.operation === "pause")
    return (
      state === "profile_paused" ||
      state === "active_paused" ||
      state === "ended"
    );
  if (command.operation === "resume")
    return state === "profile_open" || state === "active" || state === "ended";
  return state === "ended";
}

function readStoredCommand(
  key: string,
  scope: string,
): StoredCommand | undefined {
  try {
    const value = window.sessionStorage.getItem(key);
    if (!value) return undefined;
    const parsed = JSON.parse(value) as StoredCommand;
    if (parsed.recordVersion !== 1 || parsed.scope !== scope) {
      window.sessionStorage.removeItem(key);
      return undefined;
    }
    return parsed;
  } catch {
    window.sessionStorage.removeItem(key);
    return undefined;
  }
}

function writeStoredCommand(key: string, command: StoredCommand) {
  window.sessionStorage.setItem(key, JSON.stringify(command));
}

function clearOtherCommands(keep: string) {
  for (let index = window.sessionStorage.length - 1; index >= 0; index -= 1) {
    const key = window.sessionStorage.key(index);
    if (key?.startsWith(storagePrefix) && key !== keep)
      window.sessionStorage.removeItem(key);
  }
}

function clearAllCommands() {
  for (let index = window.sessionStorage.length - 1; index >= 0; index -= 1) {
    const key = window.sessionStorage.key(index);
    if (key?.startsWith(storagePrefix)) window.sessionStorage.removeItem(key);
  }
}

function isEndCommand(command: StoredCommand): boolean {
  return command.operation === "end";
}
