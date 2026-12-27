"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import {
  ApiClientError,
  createContinuousSpeedNetworking,
  endContinuousSpeedNetworking,
  endTeacherA1SpeedNetworking,
  getOperatorContinuousSpeedNetworking,
  getOperatorTeacherA1SpeedNetworking,
  pauseContinuousSpeedNetworking,
  resumeContinuousSpeedNetworking,
  retireTeacherA1SpeedNetworking,
  startContinuousSpeedNetworking,
  type ContinuousNetworkingOperatorSnapshot,
  type TeacherA1OperatorSnapshot,
} from "@classroom-tool/api-client";
import { useCallback, useEffect, useRef, useState } from "react";

import { readSessionCsrfToken } from "../_components/auth/session-client";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { useI18n } from "../_components/i18n";
import {
  Button,
  ConfirmDialog,
  Metric,
  Notice,
  TaskCard,
} from "../_components/ui";
import { useContinuousNetworkingRecovery } from "../../lib/realtime/use-continuous-networking-recovery";
import { clientOptions } from "./operator-client";

export type SpeedNetworkingPresentationState =
  | "absent"
  | "closed"
  | "draft"
  | "error"
  | "loading"
  | "open";

type Operation = "start" | "pause" | "resume" | "end";
type StoredCommand = {
  readonly recordVersion: 1;
  readonly scope: string;
  readonly operation: Operation;
  readonly idempotencyKey: string;
  readonly createIdempotencyKey?: string;
  readonly activityId?: string;
  readonly expectedVersion?: number;
};

const storagePrefix = "classroom-tool.continuous-networking.operator.v1:";

export function ContinuousNetworkingPanel({
  accountId,
  classSessionId,
  classSessionVersion,
  courseId,
  courseReference,
  historicalOnly = false,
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
  readonly historicalOnly?: boolean;
  readonly onPresentationStateChange: (
    state: SpeedNetworkingPresentationState,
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
      getOperatorContinuousSpeedNetworking(courseId, classSessionId, {
        ...clientOptions,
        signal,
      }),
    [classSessionId, courseId],
  );
  const recovery = useContinuousNetworkingRecovery({
    accountId,
    classSessionId,
    courseReference,
    readSnapshot,
  });
  const [legacy, setLegacy] = useState<TeacherA1OperatorSnapshot>();
  const [legacyRetired, setLegacyRetired] = useState(false);
  const [pending, setPending] = useState<StoredCommand>();
  const [message, setMessage] = useState<"failed" | "updated">();
  const [confirmEnd, setConfirmEnd] = useState(false);
  const activeScope = useRef(scope);
  activeScope.current = scope;
  const snapshot =
    recovery.state.kind === "ready" ? recovery.state.snapshot : undefined;
  const deny = recovery.deny;
  const requestSnapshot = recovery.requestSnapshot;
  const restart = recovery.restart;

  useEffect(() => {
    setPending(undefined);
    setMessage(undefined);
    setLegacy(undefined);
    setLegacyRetired(false);
    setConfirmEnd(false);
    clearOtherCommands(storageKey);
  }, [storageKey]);

  useEffect(
    () =>
      subscribeSessionBoundary(() => {
        clearAllCommands();
        setPending(undefined);
        setMessage(undefined);
        setLegacy(undefined);
        setConfirmEnd(false);
        deny();
      }),
    [deny],
  );

  useEffect(() => {
    if (recovery.state.kind !== "unauthorized") return;
    clearAllCommands();
    setPending(undefined);
    setMessage(undefined);
    setLegacy(undefined);
    setConfirmEnd(false);
  }, [recovery.state.kind]);

  useEffect(() => {
    if (recovery.state.kind !== "absent") {
      setLegacy(undefined);
      return;
    }
    const controller = new AbortController();
    void getOperatorTeacherA1SpeedNetworking(courseId, classSessionId, {
      ...clientOptions,
      signal: controller.signal,
    }).then(setLegacy, (error) => {
      if (
        !(error instanceof ApiClientError) ||
        error.code !== "resource_not_found"
      )
        setMessage("failed");
      setLegacy(undefined);
    });
    return () => controller.abort();
  }, [classSessionId, courseId, recovery.state.kind]);

  useEffect(() => {
    if (recovery.state.kind !== "ready" && recovery.state.kind !== "absent")
      return;
    const restored = readStoredCommand(storageKey, scope);
    if (restored) {
      setPending(restored);
      setMessage("failed");
    }
  }, [recovery.state.kind, scope, storageKey]);

  useEffect(() => {
    if (!pending || !snapshot) return;
    if (
      pending.activityId !== undefined &&
      pending.activityId !== snapshot.activity.continuous_networking_activity_id
    ) {
      window.sessionStorage.removeItem(storageKey);
      setPending(undefined);
      setMessage("failed");
      return;
    }
    if (!commandReachedAuthoritativeState(pending, snapshot)) return;
    window.sessionStorage.removeItem(storageKey);
    setPending(undefined);
    setMessage("updated");
    setConfirmEnd(false);
  }, [pending, snapshot, storageKey]);

  useEffect(() => {
    const next: SpeedNetworkingPresentationState =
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
    onPresentationStateChange(next);
  }, [onPresentationStateChange, recovery.state]);

  const execute = useCallback(
    async (command: StoredCommand) => {
      setPending(command);
      setMessage(undefined);
      writeStoredCommand(storageKey, command);
      try {
        let activityId = command.activityId;
        let expectedVersion = command.expectedVersion;
        const csrf = readSessionCsrfToken(writeLease);
        if (command.operation === "start" && !activityId) {
          const created = await createContinuousSpeedNetworking(
            courseId,
            classSessionId,
            { expected_class_session_version: classSessionVersion },
            csrf,
            command.createIdempotencyKey ?? command.idempotencyKey,
            clientOptions,
          );
          activityId = created.continuous_networking_activity_id;
          expectedVersion = created.version;
          command = { ...command, activityId, expectedVersion };
          setPending(command);
          writeStoredCommand(storageKey, command);
        }
        if (!activityId || expectedVersion === undefined)
          throw new Error("missing command target");
        const body = {
          class_session_id: classSessionId,
          expected_version: expectedVersion,
        };
        if (command.operation === "start")
          await startContinuousSpeedNetworking(
            courseId,
            activityId,
            body,
            csrf,
            command.idempotencyKey,
            clientOptions,
          );
        else if (command.operation === "pause")
          await pauseContinuousSpeedNetworking(
            courseId,
            activityId,
            body,
            csrf,
            command.idempotencyKey,
            clientOptions,
          );
        else if (command.operation === "resume")
          await resumeContinuousSpeedNetworking(
            courseId,
            activityId,
            body,
            csrf,
            command.idempotencyKey,
            clientOptions,
          );
        else
          await endContinuousSpeedNetworking(
            courseId,
            activityId,
            { ...body, confirmed: true },
            csrf,
            command.idempotencyKey,
            clientOptions,
          );
        if (activeScope.current !== scope) return;
        window.sessionStorage.removeItem(storageKey);
        setPending(undefined);
        setMessage("updated");
        setConfirmEnd(false);
        await onReauthorize();
        restart();
      } catch (error) {
        if (activeScope.current !== scope) return;
        if (isStableFailure(error)) {
          window.sessionStorage.removeItem(storageKey);
          setPending(undefined);
          if (error instanceof ApiClientError && error.status === 403) {
            clearAllCommands();
            deny();
          }
        }
        setMessage("failed");
        requestSnapshot();
      }
    },
    [
      classSessionId,
      classSessionVersion,
      courseId,
      deny,
      onReauthorize,
      requestSnapshot,
      restart,
      scope,
      storageKey,
    ],
  );

  const issue = (operation: Operation) => {
    if (pending) return void execute(pending);
    const activity = snapshot?.activity;
    if (operation !== "start" && !activity) return;
    void execute({
      recordVersion: 1,
      scope,
      operation,
      idempotencyKey: crypto.randomUUID(),
      ...(operation === "start" && !activity
        ? { createIdempotencyKey: crypto.randomUUID() }
        : {
            activityId: activity!.continuous_networking_activity_id,
            expectedVersion: activity!.version,
          }),
    });
  };

  const runLegacy = async (operation: "end" | "retire") => {
    if (!legacy) return;
    setMessage(undefined);
    try {
      const body = {
        class_session_id: classSessionId,
        expected_version: legacy.activity.version,
        confirmed: true as const,
      };
      if (operation === "retire")
        await retireTeacherA1SpeedNetworking(
          courseId,
          legacy.activity.activity_id,
          body,
          readSessionCsrfToken(writeLease),
          crypto.randomUUID(),
          clientOptions,
        );
      else
        await endTeacherA1SpeedNetworking(
          courseId,
          legacy.activity.activity_id,
          body,
          readSessionCsrfToken(writeLease),
          crypto.randomUUID(),
          clientOptions,
        );
      if (operation === "retire") setLegacyRetired(true);
      setLegacy(undefined);
      setMessage("updated");
      restart();
    } catch {
      setMessage("failed");
    }
  };

  const state = snapshot?.activity.state;
  const legacyBlocks =
    legacy && !legacyRetired && legacy.activity.state !== "closed";
  if (historicalOnly && !snapshot && !legacyBlocks) return null;
  return (
    <TaskCard
      state={
        pending
          ? "pending"
          : recovery.state.kind === "stale"
            ? "error"
            : "default"
      }
      title={t("operator.networking.continuous.section")}
    >
      <p>{t("operator.networking.continuous.intro")}</p>
      {message ? (
        <Notice transient tone={message === "updated" ? "success" : "warning"}>
          {t(`operator.networking.continuous.${message}`)}
        </Notice>
      ) : null}
      {recovery.state.kind === "loading" ? (
        <p>{t("operator.networking.continuous.loading")}</p>
      ) : null}
      {recovery.state.kind === "stale" ||
      recovery.state.kind === "unauthorized" ? (
        <Notice tone="warning">
          {t("operator.networking.continuous.recovery")}
        </Notice>
      ) : null}
      {legacyBlocks ? (
        <Notice tone="warning">
          {t(
            legacy.activity.state === "draft"
              ? "operator.networking.continuous.historicalDraft"
              : "operator.networking.continuous.historicalLive",
          )}
          <Button
            onClick={() =>
              void runLegacy(
                legacy.activity.state === "draft" ? "retire" : "end",
              )
            }
          >
            {t(
              legacy.activity.state === "draft"
                ? "operator.networking.continuous.retire"
                : "operator.networking.continuous.endHistorical",
            )}
          </Button>
        </Notice>
      ) : null}
      {snapshot ? (
        <div>
          <p>
            <strong>
              {t(
                `operator.networking.continuous.state.${snapshot.activity.state}`,
              )}
            </strong>
          </p>
          <div>
            <Metric
              label={t("operator.networking.continuous.participants")}
              value={snapshot.aggregate.participant_count}
            />
            <Metric
              label={t("operator.networking.continuous.encounters")}
              value={snapshot.aggregate.encounter_count}
            />
            <Metric
              label={t("operator.networking.continuous.connections")}
              value={snapshot.aggregate.connection_count}
            />
          </div>
        </div>
      ) : null}
      {!legacyBlocks &&
      !historicalOnly &&
      (recovery.state.kind === "absent" || state === "draft") ? (
        <Button
          disabled={!sessionActive || !studentInputAvailable}
          onClick={() => issue("start")}
          pending={pending?.operation === "start"}
          pendingLabel={t("common.working")}
        >
          {t("operator.networking.continuous.start")}
        </Button>
      ) : null}
      {state === "active" ? (
        <Button
          onClick={() => issue("pause")}
          pending={pending?.operation === "pause"}
        >
          {t("operator.networking.continuous.pause")}
        </Button>
      ) : null}
      {state === "paused" ? (
        <Button
          onClick={() => issue("resume")}
          pending={pending?.operation === "resume"}
        >
          {t("operator.networking.continuous.resume")}
        </Button>
      ) : null}
      {state === "active" || state === "paused" ? (
        <Button variant="destructive" onClick={() => setConfirmEnd(true)}>
          {t("operator.networking.continuous.end")}
        </Button>
      ) : null}
      <ConfirmDialog
        cancelLabel={t("common.cancel")}
        confirmLabel={t("operator.networking.continuous.confirmEnd")}
        description={t("operator.networking.continuous.intro")}
        onCancel={() => setConfirmEnd(false)}
        onConfirm={() => issue("end")}
        open={confirmEnd}
        pending={pending?.operation === "end"}
        title={t("operator.networking.continuous.confirmEnd")}
      />
    </TaskCard>
  );
}

function isStableFailure(error: unknown) {
  return error instanceof ApiClientError && error.status < 500;
}

function commandReachedAuthoritativeState(
  command: StoredCommand,
  snapshot: ContinuousNetworkingOperatorSnapshot,
) {
  const state = snapshot.activity.state;
  if (command.operation === "start") return state !== "draft";
  if (command.operation === "pause")
    return state === "paused" || state === "ended";
  if (command.operation === "resume")
    return state === "active" || state === "ended";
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
