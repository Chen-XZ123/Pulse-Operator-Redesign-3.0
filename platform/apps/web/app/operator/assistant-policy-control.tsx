"use client";

import {
  ApiClientError,
  getOperatorAssistantPolicy,
  setManualAssistantPolicy,
  type OperatorAssistantPolicy,
} from "@classroom-tool/api-client";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../_components/i18n";
import { Button } from "../_components/ui";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";
import {
  readStoredIdempotentCommands,
  runStoredIdempotentCommand,
} from "../_components/auth/session-client";
import { assertSessionWriteLease } from "../_components/auth/write-lease";
import {
  AssistantPolicyStateOwner,
  type AssistantPolicyState,
} from "../../lib/assistant-policy/state";
import { connectAssistantPolicy } from "../../lib/assistant-policy/connection";
import {
  assistantPolicyClientOptions,
  readOwnedAssistantPolicy,
} from "../../lib/assistant-policy/client";
import styles from "./assistant-policy.module.css";

type ManualChange = { paused: boolean; expected_policy_version: number };
function manualChange(value: unknown): value is ManualChange {
  return (
    value !== null &&
    typeof value === "object" &&
    Object.keys(value).sort().join(",") === "expected_policy_version,paused" &&
    "paused" in value &&
    typeof value.paused === "boolean" &&
    "expected_policy_version" in value &&
    typeof value.expected_policy_version === "number" &&
    Number.isSafeInteger(value.expected_policy_version) &&
    value.expected_policy_version > 0
  );
}

export function AssistantPolicyControl({
  accountId,
  courseId,
  classSessionId,
  canManage,
  onAttentionChange,
}: {
  readonly accountId: string;
  readonly courseId: string;
  readonly classSessionId: string;
  /** Explicit course permission projection; an old API cannot infer this grant. */
  readonly canManage: boolean;
  readonly onAttentionChange?: (scope: string, attention: boolean) => void;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const lease = useSessionWriteLease();
  const key = JSON.stringify([accountId, courseId, classSessionId]);
  const currentKey = useRef(key);
  currentKey.current = key;
  const commandSlot = `assistant-policy.manual:${accountId}:${courseId}:${classSessionId}`;
  const active = useRef<{
    owner: AssistantPolicyStateOwner<OperatorAssistantPolicy>;
    refresh: () => void;
  } | null>(null);
  const [scoped, setScoped] = useState<{
    key: string;
    state: AssistantPolicyState<OperatorAssistantPolicy>;
  }>({ key, state: { kind: "unknown", generation: 0 } });
  const [pending, setPending] = useState<ManualChange | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const owner = new AssistantPolicyStateOwner<OperatorAssistantPolicy>();
    const saved = readStoredIdempotentCommands(commandSlot).find(
      (command) =>
        command.storageKey === commandSlot &&
        command.ownerAccount === accountId &&
        manualChange(command.payload),
    );
    setPending(saved ? (saved.payload as ManualChange) : null);
    setBusy(false);
    locked.current = false;
    setError("");
    setScoped({ key, state: owner.current() });
    const remove = owner.subscribe(() => {
      if (currentKey.current === key)
        setScoped({ key, state: owner.current() });
    });
    const connection = connectAssistantPolicy({
      owner,
      read: (signal) =>
        readOwnedAssistantPolicy(accountId, signal, (options) =>
          getOperatorAssistantPolicy(courseId, classSessionId, options),
        ),
    });
    const mounted = { owner, refresh: connection.refresh };
    active.current = mounted;
    return () => {
      remove();
      if (active.current === mounted) active.current = null;
      void connection.close().catch(() => undefined);
    };
  }, [accountId, courseId, classSessionId, commandSlot, key]);

  const state =
    scoped.key === key
      ? scoped.state
      : ({ kind: "unknown", generation: 0 } as const);
  const snapshot = state.kind === "unknown" ? undefined : state.snapshot;
  const allowed = Boolean(canManage && snapshot?.can_manage && snapshot.active);
  useEffect(() => {
    onAttentionChange?.(key, state.kind === "unknown" || !!pending || !!error);
  }, [key, state.kind, pending, error, onAttentionChange]);

  async function change(body: ManualChange) {
    if (!allowed || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setPending(body);
    try {
      assertSessionWriteLease(lease, accountId);
      await runStoredIdempotentCommand(
        lease,
        commandSlot,
        body,
        (csrf, idempotencyKey) =>
          setManualAssistantPolicy(
            courseId,
            classSessionId,
            body,
            csrf,
            idempotencyKey,
            assistantPolicyClientOptions,
          ),
        async () => {
          if (!lease) throw new Error("session_changed");
          await readOwnedAssistantPolicy(accountId, lease.signal, (options) =>
            getOperatorAssistantPolicy(courseId, classSessionId, options),
          );
        },
      );
      if (currentKey.current !== key) return;
      setPending(null);
      active.current?.refresh();
    } catch (failure) {
      if (currentKey.current !== key) return;
      const terminal =
        failure instanceof ApiClientError &&
        failure.status >= 400 &&
        failure.status < 500 &&
        ![401, 403].includes(failure.status);
      if (terminal) setPending(null);
      setError(
        terminal
          ? zh
            ? "操作未完成。请核对最新课堂政策后再操作。"
            : "The change was not applied. Review the latest class policy before trying again."
          : zh
            ? "尚未确认操作结果。重试会查询或完成原操作，不会覆盖其他教师的新设置。"
            : "The result is not confirmed. Retry the original change; another teacher’s newer setting will not be overwritten.",
      );
      active.current?.refresh();
    } finally {
      if (currentKey.current === key) {
        locked.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <section
      className={styles.control}
      aria-label={zh ? "学生助手使用政策" : "Student assistant policy"}
      aria-busy={busy}
    >
      <strong>{zh ? "学生助手" : "Student assistants"}</strong>
      {error ? <p role="alert">{error}</p> : null}
      <div className={styles.actions}>
        {state.kind === "unknown" ? (
          <Button variant="secondary" onClick={() => active.current?.refresh()}>
            {zh ? "重新核对政策" : "Check policy again"}
          </Button>
        ) : null}
        {canManage && snapshot?.can_manage ? (
          <Button
            variant="secondary"
            pending={busy}
            disabled={!allowed || (!pending && snapshot.quiz_causes.length > 0)}
            onClick={() => {
              if (!snapshot) return;
              void change(
                pending ?? {
                  paused: !snapshot.manual_paused,
                  expected_policy_version: snapshot.class_policy_version,
                },
              );
            }}
          >
            {pending
              ? zh
                ? "重试原政策操作"
                : "Retry policy change"
              : snapshot.quiz_causes.length > 0
                ? zh ? "考试期间暂停学生助手" : "Paused during exam"
                : snapshot.manual_paused
                ? zh
                  ? "开放学生助手"
                  : "Enable student assistants"
                : zh
                  ? "暂停学生助手"
                  : "Pause student assistants"}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
