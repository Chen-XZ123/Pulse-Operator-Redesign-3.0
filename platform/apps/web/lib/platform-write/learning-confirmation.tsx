"use client";
import { useEffect, useRef, useState } from "react";
import { Button, Notice } from "../../app/_components/ui";
import {
  LearningWriteCoordinator,
  type LearningCapture,
  type LearningField,
} from "../../app/student/learning-write-coordinator";
import type {
  PlatformLearningPort,
  LearningChanges,
  LearningProposal,
  LearningProposalInput,
  LearningReceipt,
} from "./client";

type Decision = "confirm" | "dismiss";
interface Attempt {
  readonly capture: LearningCapture;
  readonly request: LearningProposalInput;
  proposal?: LearningProposal;
  decision?: Decision;
}
type View =
  | "idle"
  | "loading"
  | "preview"
  | "executing"
  | "unknown"
  | "stale"
  | "terminal";

/** One attempt owns its creation key, proposal and human decision throughout
 * recovery. Neither an older result nor a new key can settle this attempt. */
export function LearningConfirmation({
  port,
  coordinator,
  target,
  changes,
}: {
  port: PlatformLearningPort;
  coordinator: LearningWriteCoordinator;
  target: { classSessionId: string; deckId: string; versionId: string };
  changes: LearningChanges;
}) {
  const [state, setState] = useState<View>("idle");
  const [result, setResult] = useState<LearningReceipt>();
  const [, redraw] = useState(0);
  const attempt = useRef<Attempt | undefined>(undefined);
  const alive = useRef(true);
  const specification = JSON.stringify([
    target.classSessionId,
    target.deckId,
    target.versionId,
    changes.bookmarked,
    changes.slide_id,
  ]);
  const binding = useRef({ port, specification });
  // Re-rendering equivalent inputs is harmless; changed target, parameters or
  // trusted transport invalidates this card's execute/retry authority.
  if (
    binding.current.port !== port ||
    binding.current.specification !== specification
  ) {
    binding.current = { port, specification };
    attempt.current = undefined;
  }
  useEffect(() => {
    setState("idle");
    setResult(undefined);
  }, [port, specification]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(
    () => coordinator.subscribe(() => redraw((v) => v + 1)),
    [coordinator],
  );
  const owns = (owner: Attempt) =>
    attempt.current === owner && coordinator.owns(owner.capture);
  const display = (owner: Attempt, view: View) => {
    if (alive.current && owns(owner)) setState(view);
  };
  async function settle(owner: Attempt, receipt: LearningReceipt) {
    if (!owns(owner)) return;
    if (owner.proposal?.receipt.operation_ref !== receipt.operation_ref)
      throw new Error("receipt_mismatch");
    if (receipt.status === "awaiting_confirmation") {
      display(
        owner,
        owner.decision
          ? "unknown"
          : coordinator.matches(owner.capture)
            ? "preview"
            : "stale",
      );
      return;
    }
    await coordinator.acceptRecovery(receipt);
    if (alive.current && owns(owner)) {
      setResult(receipt);
      setState("terminal");
    }
  }
  async function create(owner: Attempt) {
    const proposal = await port.propose(owner.request);
    if (!owns(owner)) return;
    owner.proposal = proposal;
    if (proposal.receipt.status !== "awaiting_confirmation")
      await settle(owner, proposal.receipt);
    else
      display(owner, coordinator.matches(owner.capture) ? "preview" : "stale");
  }
  async function propose() {
    const fields: LearningField[] = [
      ...(changes.bookmarked === undefined ? [] : ["bookmarked" as const]),
      ...(changes.slide_id === undefined ? [] : ["position" as const]),
    ];
    const capture = coordinator.capture(fields);
    if (!capture) return;
    const owner: Attempt = {
      capture,
      request: {
        ...target,
        changes,
        pageEpoch: capture.epoch,
        requestRef: crypto.randomUUID(),
      },
    };
    attempt.current = owner;
    setResult(undefined);
    setState("loading");
    try {
      await create(owner);
    } catch {
      display(owner, "unknown");
    }
  }
  async function sendDecision(owner: Attempt) {
    if (!owner.proposal || !owner.decision || !owns(owner)) return;
    display(owner, "executing");
    try {
      const receipt = await (
        owner.decision === "confirm" ? port.confirm : port.dismiss
      )({
        operationRef: owner.proposal.receipt.operation_ref,
        pageEpoch: owner.capture.epoch,
      });
      await coordinator.acceptRecovery(receipt);
      await settle(owner, receipt);
    } catch {
      display(owner, "unknown");
    }
  }
  async function decide(decision: Decision) {
    const owner = attempt.current;
    if (!owner?.proposal || !owns(owner)) return;
    if (decision === "confirm" && !coordinator.begin(owner.capture)) {
      display(owner, "stale");
      return;
    }
    owner.decision = decision;
    const operationRef = owner.proposal.receipt.operation_ref;
    coordinator.trackRecovery({
      capture: owner.capture,
      operationRef,
      read: () => port.read(operationRef),
      dismiss: () =>
        port.dismiss({ operationRef, pageEpoch: owner.capture.epoch }),
    });
    await sendDecision(owner);
  }
  async function recover() {
    const owner = attempt.current;
    if (!owner || !owns(owner)) return;
    try {
      if (owner.proposal)
        await settle(
          owner,
          await port.read(owner.proposal.receipt.operation_ref),
        );
      else await create(owner); // Same creation key, never a human decision.
    } catch {
      display(owner, "unknown");
    }
  }
  const owner = attempt.current;
  const contextStale = Boolean(owner && !coordinator.owns(owner.capture));
  const view = contextStale ? "stale" : state;
  const proposal = contextStale ? undefined : owner?.proposal;
  const valid = Boolean(owner && coordinator.matches(owner.capture));
  return (
    <section aria-label="学习记录操作确认">
      <h2>学习记录</h2>
      {(view === "idle" || view === "terminal" || view === "stale") && (
        <Button disabled={!coordinator.idle} onClick={() => void propose()}>
          预览修改
        </Button>
      )}
      {view === "loading" && <p role="status">正在读取当前记录…</p>}
      {proposal && (view === "preview" || view === "stale") && (
        <>
          <h3>{proposal.preview.title}</h3>
          <p>只更新保存的记录，当前阅读页面保持不变。</p>
          <ul>
            {proposal.preview.changes.bookmarked !== undefined && (
              <li>
                整份课件收藏：
                {proposal.preview.before.bookmarked
                  ? "已收藏"
                  : "未收藏"} →{" "}
                {proposal.preview.changes.bookmarked ? "已收藏" : "未收藏"}
              </li>
            )}
            {proposal.preview.changes.slide_id !== undefined && (
              <li>
                继续阅读位置：{proposal.preview.before.slide_id ?? "尚未保存"} →
                第 {proposal.preview.target_page} 页
              </li>
            )}
          </ul>
          {!valid && <Notice announce>阅读状态已变化，请重新预览。</Notice>}
          <Button
            disabled={!valid || view !== "preview"}
            onClick={() => void decide("confirm")}
          >
            确认全部修改
          </Button>
          <Button variant="secondary" onClick={() => void decide("dismiss")}>
            取消
          </Button>
        </>
      )}
      {view === "executing" && <p role="status">正在核验并保存…</p>}
      {view === "unknown" && (
        <>
          <Notice announce>暂时无法确认结果，请查询原操作。</Notice>
          <Button onClick={() => void recover()}>查询原操作</Button>
          {owner?.decision && (
            <Button onClick={() => void sendDecision(owner)}>
              {owner.decision === "confirm" ? "重试原确认" : "重试原取消"}
            </Button>
          )}
        </>
      )}
      {result && view === "terminal" && (
        <p role="status">
          {
            {
              succeeded: "已保存",
              conflict: "记录已变化，整组未执行",
              expired: "确认已过期，未执行",
              dismissed: "已取消，未执行",
              invalidated: "课件状态已变化，未执行",
              awaiting_confirmation: "等待确认",
            }[result.status]
          }
        </p>
      )}
    </section>
  );
}
