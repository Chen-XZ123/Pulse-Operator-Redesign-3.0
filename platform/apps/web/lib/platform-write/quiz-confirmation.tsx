"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type {
  PlatformQuizPort,
  PlatformQuizReceipt,
} from "@classroom-tool/api-client/platform-capabilities";
import { Button, Notice } from "../../app/_components/ui";
import {
  QuizConfirmationController,
  type QuizConfirmationBinding,
} from "./quiz-confirmation-state";

export function quizReceiptMessage(receipt: PlatformQuizReceipt): string {
  switch (receipt.status) {
    case "succeeded":
      return receipt.action === "quiz.start"
        ? "Quiz 已开始。"
        : "Quiz 已结束，已按原规则处理已接收的答卷。";
    case "awaiting_confirmation":
      return "尚未执行。此处只能查询结果，不能恢复旧确认。";
    case "conflict":
      return "课堂或 Quiz 状态已变化，本次操作未执行。请重新预览。";
    case "expired":
      return "确认已过期，本次操作未执行。请重新预览。";
    case "dismissed":
      return "已取消，本次操作未执行。";
    case "invalidated":
      return "原确认已失效，本次操作未执行。请重新预览。";
  }
}

/** Reusable trusted human component, imported only by the test fixture today. */
export function QuizConfirmation({
  port,
  binding,
}: {
  port: PlatformQuizPort;
  binding: QuizConfirmationBinding;
}) {
  const { accountId, courseId, classSessionId, instanceId, pageEpoch, action } =
    binding;
  const controller = useMemo(
    () =>
      new QuizConfirmationController(port, {
        accountId,
        courseId,
        classSessionId,
        instanceId,
        pageEpoch,
        action,
      }),
    [port, accountId, courseId, classSessionId, instanceId, pageEpoch, action],
  );
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  const preview = state.proposal?.preview;
  const start = action === "quiz.start";
  const ready = state.view === "preview";
  const pending = ["loading", "replacing", "executing", "recovering"].includes(
    state.view,
  );
  return (
    <section
      aria-label={start ? "开始 Quiz 操作确认" : "结束 Quiz 操作确认"}
      aria-busy={pending}
    >
      <h2>{start ? "开始 Quiz" : "结束 Quiz"}</h2>
      {["idle", "terminal", "unavailable"].includes(state.view) && (
        <Button onClick={() => void controller.begin()}>
          预览{start ? "开始" : "结束"}
        </Button>
      )}
      {state.view === "loading" && <p role="status">正在核验当前 Quiz…</p>}
      {preview && ["preview", "replacing"].includes(state.view) && (
        <div>
          <h3>{preview.title["zh-CN"]}</h3>
          <p>
            目标为当前课堂的这一个 Quiz。
            {start
              ? `总时长 ${preview.duration_seconds} 秒。`
              : "操作会立即结束本 Quiz。"}
          </p>
          {start ? (
            <>
              <p>
                开始后，全班可按原规则进入答题。已有其他输入活动时，平台会拒绝开始。
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={preview.pause_student_assistant === true}
                  disabled={!ready}
                  onChange={(event) =>
                    void controller.changePause(event.target.checked)
                  }
                />
                暂停学生助手
              </label>
              <p>更改选项后会重新生成预览。确认按钮只执行当前展示的选择。</p>
            </>
          ) : (
            <p>
              只处理服务器已接收的答案，按原规则自动交卷和计分。未进入的学生不会生成答卷，简答题可能仍待评分。结果不会自动发布。
            </p>
          )}
          <p>
            请在{" "}
            <time dateTime={preview.expires_at}>
              {new Date(preview.expires_at).toLocaleTimeString("zh-CN", {
                hour12: false,
              })}
            </time>{" "}
            前确认；平台执行时会再次核验状态。
          </p>
          <Button
            disabled={!ready}
            variant={start ? "primary" : "destructive"}
            onClick={() => void controller.decide("confirm")}
          >
            确认{start ? "开始" : "结束"}
          </Button>
          <Button
            disabled={!ready}
            variant="secondary"
            onClick={() => void controller.decide("dismiss")}
          >
            取消本次操作
          </Button>
        </div>
      )}
      {state.view === "replacing" && <p role="status">正在更新确认预览…</p>}
      {state.view === "executing" && <p role="status">正在核验并处理原操作…</p>}
      {state.view === "recovering" && <p role="status">正在查询原操作…</p>}
      {state.view === "unknown" && (
        <>
          <Notice announce tone="warning">
            暂时无法确认结果。请查询原操作，勿另建一次操作。
          </Notice>
          <Button onClick={() => void controller.recover()}>查询原操作</Button>
          {state.decision && (
            <Button
              variant="secondary"
              onClick={() => void controller.retryDecision()}
            >
              {state.decision === "confirm" ? "重试原确认" : "重试原取消"}
            </Button>
          )}
        </>
      )}
      {state.view === "unavailable" && (
        <Notice announce tone="warning">
          {state.target?.unavailable_reason ===
          "student_input_activity_conflict"
            ? "当前有其他输入活动，无法开始。请在原课堂界面查看活动状态。"
            : state.target?.review_required
              ? "该 Quiz 需要先在原界面复核计时，当前不能开始。"
              : ["unavailable", "response_invalid"].includes(state.error ?? "")
                ? "当前服务无法提供此操作，请核对服务版本与连接后重试。"
                : "当前无法生成确认预览。请核对 Quiz 状态与服务连接后重试。"}
        </Notice>
      )}
      {state.view === "stale" && (
        <Notice announce tone="warning">
          页面或登录状态已变化，原确认已清除。请在当前页面重新预览。
        </Notice>
      )}
      {state.view === "terminal" && state.receipt && (
        <Notice
          announce
          tone={state.receipt.status === "succeeded" ? "success" : "info"}
        >
          {quizReceiptMessage(state.receipt)}
        </Notice>
      )}
    </section>
  );
}

/** A refresh or new login can recover receipts, never old execute authority. */
export function QuizReceiptRecovery({ port }: { port: PlatformQuizPort }) {
  type RecoveryState = {
    port: PlatformQuizPort;
    receipts: PlatformQuizReceipt[];
    state: "idle" | "loading" | "ready" | "error";
  };
  const [saved, setSaved] = useState<RecoveryState>({
    port,
    receipts: [],
    state: "idle",
  });
  // Render a changed identity/transport with no old receipts, even before effects run.
  const { receipts, state } =
    saved.port === port ? saved : { receipts: [], state: "idle" };
  const owner = useMemo(() => ({ current: true }), [port]);
  useEffect(() => {
    owner.current = true;
    const invalidate = () => {
      owner.current = false;
      setSaved({ port, receipts: [], state: "error" });
    };
    port.signal?.addEventListener("abort", invalidate, { once: true });
    if (port.signal?.aborted) invalidate();
    return () => {
      owner.current = false;
      port.signal?.removeEventListener("abort", invalidate);
    };
  }, [port, owner]);
  async function read() {
    setSaved({ port, receipts: [], state: "loading" });
    try {
      const result = await port.listReceipts({ limit: 20 });
      if (!owner.current || port.signal?.aborted) return;
      setSaved({ port, receipts: result.receipts, state: "ready" });
    } catch {
      if (!owner.current) return;
      setSaved({ port, receipts: [], state: "error" });
    }
  }
  return (
    <section aria-label="本人 Quiz 操作结果">
      <h2>本人操作结果</h2>
      <Button
        variant="secondary"
        disabled={state === "loading" || port.signal?.aborted}
        onClick={() => void read()}
      >
        找回本人操作结果
      </Button>
      {state === "loading" && <p role="status">正在读取原操作结果…</p>}
      {state === "error" && (
        <Notice announce tone="warning">
          当前无法读取结果，请核对登录与连接后重试。
        </Notice>
      )}
      {state === "ready" && receipts.length === 0 && (
        <p role="status">没有可恢复的操作记录。</p>
      )}
      <ul data-testid="quiz-receipts">
        {receipts.map((receipt) => (
          <li
            key={receipt.operation_ref}
            data-operation-ref={receipt.operation_ref}
          >
            {receipt.action === "quiz.start" ? "开始 Quiz" : "结束 Quiz"}：
            {quizReceiptMessage(receipt)}
          </li>
        ))}
      </ul>
    </section>
  );
}
