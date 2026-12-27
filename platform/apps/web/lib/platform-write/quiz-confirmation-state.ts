import {
  PlatformQuizClientError,
  type PlatformQuizAction,
  type PlatformQuizClientErrorCode,
  type PlatformQuizPort,
  type PlatformQuizProposal,
  type PlatformQuizProposalInput,
  type PlatformQuizReceipt,
  type PlatformQuizReplacementInput,
  type PlatformQuizTarget,
} from "@classroom-tool/api-client/platform-capabilities";

export interface QuizConfirmationBinding {
  readonly accountId: string;
  readonly courseId: string;
  readonly classSessionId: string;
  readonly instanceId: string;
  readonly pageEpoch: string;
  readonly action: PlatformQuizAction;
}
export type QuizConfirmationView =
  | "idle"
  | "loading"
  | "preview"
  | "replacing"
  | "executing"
  | "recovering"
  | "unknown"
  | "unavailable"
  | "stale"
  | "terminal";
export interface QuizConfirmationSnapshot {
  readonly view: QuizConfirmationView;
  readonly target?: PlatformQuizTarget;
  readonly proposal?: PlatformQuizProposal;
  readonly receipt?: PlatformQuizReceipt;
  readonly error?: PlatformQuizClientErrorCode;
  readonly decision?: "confirm" | "dismiss";
}
interface Attempt {
  readonly generation: number;
  target?: PlatformQuizTarget;
  request?: PlatformQuizProposalInput;
  proposal?: PlatformQuizProposal;
  replacement?: PlatformQuizReplacementInput;
  decision?: "confirm" | "dismiss";
}

/** One page owns one proposal and its explicit human decision. A new binding
 * needs a new controller; old asynchronous results cannot repopulate it. */
export class QuizConfirmationController {
  private state: QuizConfirmationSnapshot = Object.freeze({ view: "idle" });
  private readonly listeners = new Set<() => void>();
  private attempt: Attempt | undefined;
  private generation = 0;
  private disposed = false;
  private readonly abort = () => this.invalidate();

  constructor(
    private readonly port: PlatformQuizPort,
    readonly binding: QuizConfirmationBinding,
    private readonly newReference: () => string = () => crypto.randomUUID(),
  ) {
    if (port.signal?.aborted) this.invalidate();
  }
  getSnapshot = (): QuizConfirmationSnapshot => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    if (this.listeners.size === 1)
      this.port.signal?.addEventListener("abort", this.abort, { once: true });
    if (this.port.signal?.aborted) this.invalidate();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0)
        this.port.signal?.removeEventListener("abort", this.abort);
    };
  };
  private publish(value: QuizConfirmationSnapshot): void {
    if (this.disposed) return;
    this.state = Object.freeze(value);
    for (const listener of this.listeners) listener();
  }
  private owns(owner: Attempt): boolean {
    return (
      !this.disposed &&
      !this.port.signal?.aborted &&
      this.attempt === owner &&
      owner.generation === this.generation
    );
  }
  private update(
    owner: Attempt,
    view: QuizConfirmationView,
    error?: PlatformQuizClientErrorCode,
  ): void {
    if (this.owns(owner))
      this.publish({
        view,
        ...(owner.target ? { target: owner.target } : {}),
        ...(owner.proposal ? { proposal: owner.proposal } : {}),
        ...(owner.decision ? { decision: owner.decision } : {}),
        ...(error ? { error } : {}),
      });
  }
  private failure(owner: Attempt, error: unknown, mutation = true): void {
    const code =
      error instanceof PlatformQuizClientError
        ? error.code
        : mutation
          ? "outcome_unknown"
          : "unavailable";
    const rejected = [
      "request_invalid",
      "unauthenticated",
      "forbidden",
      "resource_not_found",
      "conflict",
      "consumer_disabled",
      "consumer_not_allowed",
      "unsupported_version",
      "consumer_changed",
      "stale_context",
    ].includes(code);
    this.update(owner, mutation && !rejected ? "unknown" : "unavailable", code);
  }
  private matches(receipt: PlatformQuizReceipt): boolean {
    return (
      receipt.action === this.binding.action &&
      receipt.target.course_id === this.binding.courseId &&
      receipt.target.class_session_id === this.binding.classSessionId &&
      receipt.target.instance_id === this.binding.instanceId
    );
  }
  private accept(owner: Attempt, receipt: PlatformQuizReceipt): void {
    if (!this.owns(owner)) return;
    if (
      !this.matches(receipt) ||
      receipt.operation_ref !== owner.proposal?.receipt.operation_ref
    )
      throw new PlatformQuizClientError("response_invalid");
    if (receipt.status === "awaiting_confirmation") {
      // Reading a pending receipt cannot recreate or renew a human approval.
      this.update(owner, owner.decision ? "unknown" : "preview");
      return;
    }
    this.publish({ view: "terminal", receipt });
  }
  private async create(owner: Attempt): Promise<void> {
    if (!owner.request) throw new PlatformQuizClientError("request_invalid");
    const proposal = await this.port.propose(owner.request);
    if (!this.owns(owner)) return;
    if (!this.matches(proposal.receipt))
      throw new PlatformQuizClientError("response_invalid");
    owner.proposal = proposal;
    this.accept(owner, proposal.receipt);
  }
  async begin(): Promise<void> {
    if (
      this.disposed ||
      this.port.signal?.aborted ||
      !["idle", "terminal", "unavailable"].includes(this.state.view)
    )
      return;
    const owner: Attempt = { generation: ++this.generation };
    this.attempt = owner;
    this.update(owner, "loading");
    try {
      const target = await this.port.target({
        action: this.binding.action,
        classSessionId: this.binding.classSessionId,
        instanceId: this.binding.instanceId,
      });
      if (!this.owns(owner)) return;
      if (
        target.action !== this.binding.action ||
        target.target.course_id !== this.binding.courseId ||
        target.target.class_session_id !== this.binding.classSessionId ||
        target.target.instance_id !== this.binding.instanceId
      )
        throw new PlatformQuizClientError("response_invalid");
      owner.target = target;
      if (!target.can_propose) {
        this.update(owner, "unavailable", "conflict");
        return;
      }
      owner.request = {
        action: this.binding.action,
        classSessionId: this.binding.classSessionId,
        instanceId: this.binding.instanceId,
        expectedVersion: target.instance_version,
        requestRef: this.newReference(),
        pageEpoch: this.binding.pageEpoch,
      };
      await this.create(owner);
    } catch (error) {
      this.failure(owner, error, owner.request !== undefined);
    }
  }
  private async replace(owner: Attempt): Promise<void> {
    if (!owner.replacement) return;
    const proposal = await this.port.replaceHuman(owner.replacement);
    if (!this.owns(owner)) return;
    if (!this.matches(proposal.receipt))
      throw new PlatformQuizClientError("response_invalid");
    if (
      proposal.preview &&
      (proposal.receipt.operation_ref === owner.replacement.operationRef ||
        proposal.preview.pause_student_assistant !==
          owner.replacement.pauseStudentAssistant)
    )
      throw new PlatformQuizClientError("response_invalid");
    owner.proposal = proposal;
    delete owner.replacement;
    this.accept(owner, proposal.receipt);
  }
  async changePause(paused: boolean): Promise<void> {
    const owner = this.attempt;
    if (
      !owner?.proposal?.preview ||
      !this.owns(owner) ||
      this.state.view !== "preview" ||
      this.binding.action !== "quiz.start" ||
      owner.proposal.preview.pause_student_assistant === paused
    )
      return;
    owner.replacement = {
      operationRef: owner.proposal.receipt.operation_ref,
      requestRef: this.newReference(),
      pageEpoch: this.binding.pageEpoch,
      pauseStudentAssistant: paused,
    };
    this.update(owner, "replacing");
    try {
      await this.replace(owner);
    } catch (error) {
      this.failure(owner, error);
    }
  }
  private async sendDecision(owner: Attempt): Promise<void> {
    if (!owner.proposal || !owner.decision || !this.owns(owner)) return;
    this.update(owner, "executing");
    try {
      const receipt = await this.port[
        owner.decision === "confirm" ? "confirmHuman" : "dismissHuman"
      ]({
        operationRef: owner.proposal.receipt.operation_ref,
        pageEpoch: this.binding.pageEpoch,
      });
      this.accept(owner, receipt);
    } catch (error) {
      this.failure(owner, error);
    }
  }
  async decide(decision: "confirm" | "dismiss"): Promise<void> {
    const owner = this.attempt;
    if (
      !owner?.proposal?.preview ||
      !this.owns(owner) ||
      this.state.view !== "preview"
    )
      return;
    owner.decision = decision;
    await this.sendDecision(owner);
  }
  async retryDecision(): Promise<void> {
    const owner = this.attempt;
    if (owner?.decision && this.owns(owner) && this.state.view === "unknown")
      await this.sendDecision(owner);
  }
  async recover(): Promise<void> {
    const owner = this.attempt;
    if (!owner || !this.owns(owner) || this.state.view !== "unknown") return;
    this.update(owner, "recovering");
    try {
      if (owner.replacement) await this.replace(owner);
      else if (!owner.proposal) await this.create(owner);
      else
        this.accept(
          owner,
          await this.port.readReceipt({
            operationRef: owner.proposal.receipt.operation_ref,
          }),
        );
    } catch (error) {
      this.failure(owner, error);
    }
  }
  invalidate(): void {
    this.generation++;
    this.attempt = undefined;
    this.publish({ view: "stale", error: "stale_context" });
  }
  dispose(): void {
    this.disposed = true;
    this.generation++;
    this.attempt = undefined;
    this.port.signal?.removeEventListener("abort", this.abort);
    this.listeners.clear();
  }
}
