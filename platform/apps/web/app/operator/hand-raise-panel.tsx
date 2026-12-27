"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import type {
  OperatorHandRaiseItem,
  OperatorHandRaiseQueue,
} from "@classroom-tool/api-client";
import { ApiClientError } from "@classroom-tool/api-client";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { useHandRaiseRecovery } from "../../lib/realtime/use-hand-raise-recovery";
import { useI18n, type Locale } from "../_components/i18n";
import { Button, ErrorSummary, Notice, StatusBadge } from "../_components/ui";
import {
  acknowledgeHandRaiseActivity,
  clearHandRaiseActivity,
  loadHandRaiseQueue,
  readPendingOperatorHandRaiseCommand,
  retryPendingOperatorHandRaiseCommand,
  settleOperatorHandRaiseCommand,
  serveHandRaiseActivity,
  type PendingOperatorHandRaiseCommand,
} from "./operator-client";

import styles from "./course-deck.module.css";
import { TeacherPanel } from "../_components/teaching-console/teacher-panel";

export function HandRaisePanel({
  accountId,
  classSessionId,
  courseId,
  courseReference,
}: {
  readonly accountId: string;
  readonly classSessionId: string;
  readonly courseId: string;
  readonly courseReference: string;
}) {
  const writeLease = useSessionWriteLease();

  const { locale } = useI18n();
  const copy = handRaiseCopy(locale);
  const queueBodyId = useId();
  const restoredCommand = readPendingOperatorHandRaiseCommand(accountId);
  const [pendingCommand, setPendingCommand] = useState<
    PendingOperatorHandRaiseCommand | undefined
  >(restoredCommand);
  const [commandState, setCommandState] = useState<
    "idle" | "pending" | "unknown" | "confirmed" | "rejected"
  >(restoredCommand ? "unknown" : "idle");
  const [busyItem, setBusyItem] = useState<string>();
  const [notice, setNotice] = useState<"error" | "success">();
  const errorSummary = useRef<HTMLElement>(null);
  const actionOrigin = useRef<Element | null>(null);
  const readSnapshot = useCallback(
    (signal: AbortSignal) =>
      loadHandRaiseQueue(courseId, classSessionId, signal),
    [classSessionId, courseId],
  );
  const { restart, state } = useHandRaiseRecovery<OperatorHandRaiseQueue>({
    authorityReference: courseId,
    classSessionId,
    courseReference,
    readSnapshot,
  });

  useEffect(() => {
    if (notice !== "error") return;
    const origin = actionOrigin.current;
    const frame = requestAnimationFrame(() => {
      if (
        document.activeElement === origin ||
        document.activeElement === document.body
      ) {
        if (!errorSummary.current?.closest("[hidden]"))
          errorSummary.current?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [notice]);

  useEffect(() => {
    if (
      commandState === "unknown" &&
      pendingCommand &&
      state.kind === "ready" &&
      operatorCommandEffectSatisfied(pendingCommand, state.value.items, {
        accountId,
        classSessionId,
        courseId,
      })
    ) {
      settleOperatorHandRaiseCommand(pendingCommand);
      setPendingCommand(undefined);
      setCommandState("confirmed");
      setNotice("success");
    }
  }, [commandState, pendingCommand, state]);

  async function run(itemId: string, action: () => Promise<unknown>) {
    actionOrigin.current = document.activeElement;
    setCommandState("pending");
    setBusyItem(itemId);
    setNotice(undefined);
    try {
      await action();
      setPendingCommand(undefined);
      setCommandState("confirmed");
      setNotice("success");
      restart();
    } catch (error) {
      const stable =
        error instanceof ApiClientError &&
        error.status >= 400 &&
        error.status < 500;
      const unresolved = stable
        ? undefined
        : readPendingOperatorHandRaiseCommand(accountId);
      setPendingCommand(unresolved);
      setCommandState(stable ? "rejected" : "unknown");
      setNotice(stable ? "error" : undefined);
      restart();
    } finally {
      setBusyItem(undefined);
    }
  }

  const items = state.kind === "ready" ? state.value.items : [];
  const frozen = commandState === "pending" || commandState === "unknown";
  return (
    <div className={styles.handQueue}>
      <TeacherPanel
        panel="hands"
        headingId="operator-hand-raise-heading"
        title={copy.title}
        count={state.kind === "ready" ? items.length : undefined}
        summary={
          frozen
            ? copy.unknown
            : state.kind === "ready"
              ? undefined
              : state.kind === "error"
                ? copy.notConfirmed
                : copy.loading
        }
      >
        <span role="status" aria-live="polite" className={styles.srOnly}>
          {state.kind === "ready" ? copy.waiting(items.length) : copy.loading}
        </span>
        {notice === "error" || state.kind === "error" ? (
          <ErrorSummary
            heading={copy.notConfirmed}
            items={[
              {
                fieldId: "operator-hand-raise-retry",
                label: copy.reload,
              },
            ]}
            ref={errorSummary}
          />
        ) : null}
        {notice === "success" ? (
          <Notice transient announce tone="success">
            {copy.updated}
          </Notice>
        ) : null}
        {commandState === "pending" ? (
          <p role="status">{copy.pending}</p>
        ) : null}
        {commandState === "unknown" ? (
          <>
            <Notice tone="warning">{copy.unknown}</Notice>
            {pendingCommand?.action !== "ambiguous" ? (
              <Button
                onClick={() =>
                  pendingCommand &&
                  void run(pendingCommand.itemId, () =>
                    retryPendingOperatorHandRaiseCommand(
                      writeLease,
                      pendingCommand,
                    ),
                  )
                }
                prominent
              >
                {copy.retryExact}
              </Button>
            ) : null}
          </>
        ) : null}
        {state.kind === "loading" ? <p>{copy.loading}</p> : null}
        {state.kind === "error" ? (
          <Button
            id="operator-hand-raise-retry"
            onClick={() => {
              setNotice(undefined);
              restart();
            }}
            variant="secondary"
          >
            {copy.retry}
          </Button>
        ) : null}
        <div id={queueBodyId} data-rail-queue-body>
          {state.kind === "ready" && items.length === 0 ? (
            <p>{copy.empty}</p>
          ) : null}
          {items.length > 0 ? (
            <ol>
              {items.map((item) => (
                <li key={item.hand_raise_item_id}>
                  <strong>{item.display_name}</strong>{" "}
                  <StatusBadge tone="warning">
                    {operatorState(item.state, copy)}
                  </StatusBadge>
                  <div>
                    {item.state === "raised" ? (
                      <Button
                        aria-label={copy.acknowledgeName(item.display_name)}
                        disabled={
                          frozen || busyItem === item.hand_raise_item_id
                        }
                        onClick={() =>
                          void run(item.hand_raise_item_id, () =>
                            acknowledgeHandRaiseActivity(
                              writeLease,
                              accountId,
                              courseId,
                              classSessionId,
                              item.hand_raise_item_id,
                              item.version,
                            ),
                          )
                        }
                        variant="secondary"
                      >
                        {copy.acknowledge}
                      </Button>
                    ) : null}
                    {item.state === "acknowledged" ? (
                      <Button
                        aria-label={copy.serveName(item.display_name)}
                        disabled={
                          frozen || busyItem === item.hand_raise_item_id
                        }
                        onClick={() =>
                          void run(item.hand_raise_item_id, () =>
                            serveHandRaiseActivity(
                              writeLease,
                              accountId,
                              courseId,
                              classSessionId,
                              item.hand_raise_item_id,
                              item.version,
                            ),
                          )
                        }
                      >
                        {copy.serve}
                      </Button>
                    ) : null}
                    <Button
                      aria-label={copy.clearName(item.display_name)}
                      disabled={frozen || busyItem === item.hand_raise_item_id}
                      onClick={() =>
                        void run(item.hand_raise_item_id, () =>
                          clearHandRaiseActivity(
                            writeLease,
                            accountId,
                            courseId,
                            classSessionId,
                            item.hand_raise_item_id,
                            item.version,
                          ),
                        )
                      }
                      variant="secondary"
                    >
                      {copy.clear}
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      </TeacherPanel>
    </div>
  );
}

function operatorCommandEffectSatisfied(
  command: PendingOperatorHandRaiseCommand,
  items: readonly OperatorHandRaiseItem[],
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
  const item = items.find(
    (candidate) => candidate.hand_raise_item_id === command.itemId,
  );
  if (command.action === "clear") return item === undefined;
  if (!item) return false;
  return command.action === "acknowledge"
    ? item.state === "acknowledged" || item.state === "served"
    : item.state === "served";
}

function operatorState(
  state: OperatorHandRaiseItem["state"],
  copy: ReturnType<typeof handRaiseCopy>,
) {
  return state === "raised"
    ? copy.raised
    : state === "acknowledged"
      ? copy.acknowledged
      : copy.serving;
}

function handRaiseCopy(locale: Locale) {
  return locale === "zh-CN"
    ? {
        title: "举手队列",
        intro: "按举手顺序处理；姓名仅在教师端显示。",
        waiting: (count: number) => `当前 ${count} 人等待`,
        notConfirmed: "队列状态尚未确认",
        reload: "请从服务器重新读取队列",
        updated: "举手队列已更新。",
        pending: "正在处理队列操作…",
        unknown: "队列命令结果尚未确认，只能重试同一命令。",
        retryExact: "重试同一队列命令",
        loading: "正在读取举手队列…",
        retry: "重试",
        empty: "暂时没有学生举手。",
        acknowledgeName: (name: string) => `已看到 ${name}`,
        acknowledge: "已看到",
        serveName: (name: string) => `开始回应 ${name}`,
        serve: "开始回应",
        clearName: (name: string) => `清除 ${name}`,
        clear: "清除",
        raised: "等待",
        acknowledged: "已看到",
        serving: "回应中",
      }
    : {
        title: "Hand raise queue",
        intro:
          "Respond in arrival order. Names are visible only to the teacher.",
        waiting: (count: number) => `${count} waiting`,
        notConfirmed: "Queue state not confirmed",
        reload: "Reload the queue from the server",
        updated: "Hand raise queue updated.",
        pending: "Applying the queue action…",
        unknown:
          "The queue command is not confirmed. Only retry the same command.",
        retryExact: "Retry the same queue command",
        loading: "Loading hand raise queue…",
        retry: "Retry",
        empty: "No raised hands.",
        acknowledgeName: (name: string) => `Acknowledge ${name}`,
        acknowledge: "Acknowledge",
        serveName: (name: string) => `Serve ${name}`,
        serve: "Serve",
        clearName: (name: string) => `Clear ${name}`,
        clear: "Clear",
        raised: "Raised",
        acknowledged: "Acknowledged",
        serving: "Serving",
      };
}
