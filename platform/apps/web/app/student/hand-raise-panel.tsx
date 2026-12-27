"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import {
  ApiClientError,
  type StudentHandRaiseSnapshot,
} from "@classroom-tool/api-client";
import { useCallback, useEffect, useRef, useState } from "react";

import { useHandRaiseRecovery } from "../../lib/realtime/use-hand-raise-recovery";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { useI18n, type Locale } from "../_components/i18n";
import {
  Button,
  ErrorSummary,
  Notice,
  StatusBadge,
  TaskCard,
} from "../_components/ui";
import {
  loadHandRaise,
  raiseHandActivity,
  readPendingStudentHandRaiseCommand,
  retryPendingStudentHandRaiseCommand,
  settleStudentHandRaiseCommand,
  type PendingStudentHandRaiseCommand,
  withdrawHandActivity,
} from "./student-client";

export function HandRaisePanel({
  accountId,
  classSessionId,
  courseId,
  courseReference,
  compact = false,
}: {
  readonly accountId: string;
  readonly classSessionId: string;
  readonly courseId: string;
  readonly courseReference: string;
  readonly compact?: boolean;
}) {
  const writeLease = useSessionWriteLease();

  const { locale } = useI18n();
  const copy = handRaiseCopy(locale);
  const restoredCommand = readPendingStudentHandRaiseCommand(accountId);
  const [pendingCommand, setPendingCommand] = useState<
    PendingStudentHandRaiseCommand | undefined
  >(restoredCommand);
  const [commandState, setCommandState] = useState<
    "idle" | "pending" | "unknown" | "confirmed" | "rejected"
  >(restoredCommand ? "unknown" : "idle");
  const [notice, setNotice] = useState<"error" | "success">();
  const operation = useRef(new AbortController());
  const errorSummary = useRef<HTMLElement>(null);
  const readSnapshot = useCallback(
    (signal: AbortSignal) => loadHandRaise(classSessionId, signal),
    [classSessionId],
  );
  const { restart, state } = useHandRaiseRecovery<StudentHandRaiseSnapshot>({
    authorityReference: accountId,
    classSessionId,
    courseReference,
    readSnapshot,
  });

  useEffect(() => {
    if (notice !== "error" && state.kind !== "error") return;
    requestAnimationFrame(() => errorSummary.current?.focus());
  }, [notice, state.kind]);

  useEffect(() => {
    const unsubscribe = subscribeSessionBoundary(() => {
      operation.current.abort();
      operation.current = new AbortController();
      setPendingCommand(undefined);
      setCommandState("idle");
      setNotice(undefined);
      restart();
    });
    return () => {
      unsubscribe();
      operation.current.abort();
    };
  }, [restart]);

  useEffect(() => {
    if (
      commandState === "unknown" &&
      pendingCommand &&
      state.kind === "ready" &&
      studentCommandEffectSatisfied(pendingCommand, state.value.own_item, {
        accountId,
        classSessionId,
        courseId,
      })
    ) {
      settleStudentHandRaiseCommand(pendingCommand);
      setPendingCommand(undefined);
      setCommandState("confirmed");
      setNotice("success");
    }
  }, [commandState, pendingCommand, state]);

  async function run(action: (signal: AbortSignal) => Promise<unknown>) {
    setCommandState("pending");
    setNotice(undefined);
    const signal = operation.current.signal;
    try {
      await action(signal);
      if (signal.aborted) return;
      setPendingCommand(undefined);
      setCommandState("confirmed");
      setNotice("success");
      restart();
    } catch (error) {
      if (signal.aborted) return;
      const stable =
        error instanceof ApiClientError &&
        error.status >= 400 &&
        error.status < 500;
      const unresolved = stable
        ? undefined
        : readPendingStudentHandRaiseCommand(accountId);
      setPendingCommand(unresolved);
      setCommandState(stable ? "rejected" : "unknown");
      setNotice(stable ? "error" : undefined);
      restart();
    }
  }

  const item = state.kind === "ready" ? state.value.own_item : null;
  const withdrawable =
    item?.state === "raised" || item?.state === "acknowledged";
  const frozen = commandState === "pending" || commandState === "unknown";
  if (compact) {
    const unknown = commandState === "unknown";
    const retryable = unknown && pendingCommand?.action !== "ambiguous";
    const failed = state.kind === "error" || notice === "error";
    return (
      <Button
        variant="secondary"
        aria-live="polite"
        aria-pressed={!!item}
        disabled={
          commandState === "pending" ||
          state.kind === "loading" ||
          (unknown && !retryable) ||
          (!!item && !withdrawable)
        }
        onClick={() => {
          if (retryable && pendingCommand)
            void run((signal) =>
              retryPendingStudentHandRaiseCommand(
                writeLease,
                pendingCommand,
                signal,
              ),
            );
          else if (failed) {
            setNotice(undefined);
            restart();
          } else if (withdrawable && item)
            void run((signal) =>
              withdrawHandActivity(
                writeLease,
                accountId,
                courseId,
                classSessionId,
                item.hand_raise_item_id,
                item.version,
                signal,
              ),
            );
          else if (!item)
            void run((signal) =>
              raiseHandActivity(
                writeLease,
                accountId,
                courseId,
                classSessionId,
                signal,
              ),
            );
        }}
      >
        {commandState === "pending"
          ? `${copy.title} · ${copy.loading}`
          : unknown
            ? copy.retryCommand
            : failed
              ? `${copy.title} · ${copy.reload}`
              : state.kind === "loading"
                ? `${copy.title} · ${copy.loading}`
                : item
                  ? `${studentState(item.state, locale)}${withdrawable ? ` · ${copy.withdraw}` : ""}`
                  : copy.raise}
      </Button>
    );
  }
  return (
    <TaskCard
      headingId="student-hand-raise-heading"
      headingTabIndex={-1}
      state={item ? "active" : "default"}
      title={copy.title}
    >
      <p>{copy.intro}</p>
      {notice === "error" || state.kind === "error" ? (
        <ErrorSummary
          heading={copy.notConfirmed}
          items={[
            {
              fieldId: "student-hand-raise-retry",
              label: copy.reload,
            },
          ]}
          ref={errorSummary}
        />
      ) : null}
      {notice === "success" ? (
        <Notice announce tone="success">
          {copy.updated}
        </Notice>
      ) : null}
      {commandState === "unknown" ? (
        <>
          <Notice tone="warning">{copy.unknown}</Notice>
          {pendingCommand?.action !== "ambiguous" ? (
            <Button
              onClick={() =>
                pendingCommand &&
                void run((signal) =>
                  retryPendingStudentHandRaiseCommand(
                    writeLease,
                    pendingCommand,
                    signal,
                  ),
                )
              }
              prominent
            >
              {copy.retryCommand}
            </Button>
          ) : null}
        </>
      ) : null}
      {state.kind === "loading" ? <p role="status">{copy.loading}</p> : null}
      {state.kind === "error" ? (
        <Button
          id="student-hand-raise-retry"
          onClick={() => {
            setNotice(undefined);
            restart();
          }}
          variant="secondary"
        >
          {copy.retry}
        </Button>
      ) : null}
      {state.kind === "ready" ? (
        <>
          <p aria-live="polite">
            <StatusBadge tone={item ? "warning" : "info"}>
              {item ? studentState(item.state, locale) : copy.notRaised}
            </StatusBadge>
          </p>
          {item === null ? (
            <Button
              disabled={frozen}
              id="student-hand-raise"
              onClick={() =>
                void run((signal) =>
                  raiseHandActivity(
                    writeLease,
                    accountId,
                    courseId,
                    classSessionId,
                    signal,
                  ),
                )
              }
            >
              {copy.raise}
            </Button>
          ) : withdrawable ? (
            <Button
              disabled={frozen}
              id="student-hand-withdraw"
              onClick={() =>
                void run((signal) =>
                  withdrawHandActivity(
                    writeLease,
                    accountId,
                    courseId,
                    classSessionId,
                    item.hand_raise_item_id,
                    item.version,
                    signal,
                  ),
                )
              }
              variant="secondary"
            >
              {copy.withdraw}
            </Button>
          ) : null}
        </>
      ) : null}
    </TaskCard>
  );
}

function studentCommandEffectSatisfied(
  command: PendingStudentHandRaiseCommand,
  item: StudentHandRaiseSnapshot["own_item"],
  scope: {
    readonly accountId: string;
    readonly classSessionId: string;
    readonly courseId: string;
  },
): boolean {
  if (
    command.action === "ambiguous" ||
    command.accountId !== scope.accountId ||
    command.courseId !== scope.courseId ||
    command.classSessionId !== scope.classSessionId
  )
    return false;
  if (command.action === "raise") return item !== null;
  if (command.action === "withdraw")
    return item === null || item.hand_raise_item_id !== command.itemId;
  return false;
}

function studentState(
  state: NonNullable<StudentHandRaiseSnapshot["own_item"]>["state"],
  locale: Locale,
) {
  if (locale === "zh-CN")
    return state === "raised"
      ? "已举手"
      : state === "acknowledged"
        ? "老师已看到"
        : "正在回应";
  return state === "raised"
    ? "Raised"
    : state === "acknowledged"
      ? "Acknowledged"
      : "Being served";
}

function handRaiseCopy(locale: Locale) {
  return locale === "zh-CN"
    ? {
        title: "举手",
        intro: "需要帮助时举手。",
        notConfirmed: "举手状态尚未确认",
        reload: "重新加载状态",
        updated: "举手状态已更新。",
        unknown: "操作结果尚未确认，请恢复状态。",
        retryCommand: "重试举手操作",
        loading: "正在加载…",
        retry: "重试",
        notRaised: "未举手",
        raise: "举手",
        withdraw: "放下手",
      }
    : {
        title: "Hand raise",
        intro: "Raise your hand when you need help.",
        notConfirmed: "Hand raise not confirmed",
        reload: "Reload status",
        updated: "Hand raise updated.",
        unknown: "The action is not confirmed. Recover the latest status.",
        retryCommand: "Retry hand raise",
        loading: "Loading…",
        retry: "Retry",
        notRaised: "Not raised",
        raise: "Raise hand",
        withdraw: "Withdraw",
      };
}
