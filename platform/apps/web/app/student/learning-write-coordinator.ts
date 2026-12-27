/** Local coordination only; the database owns authorization and field CAS. */
export type LearningField = "bookmarked" | "position";
export interface LearningCapture {
  readonly epoch: string;
  readonly target: string;
  readonly contextGeneration: number;
  readonly generations: Readonly<Partial<Record<LearningField, number>>>;
}
interface PendingOperation {
  capture: LearningCapture;
  operationRef: string;
  read: () => Promise<RecoveryReceipt>;
  dismiss: () => Promise<RecoveryReceipt>;
}
interface RecoveryReceipt {
  operation_ref: string;
  status: string;
  result: { revision: number } | null;
}
export class LearningWriteCoordinator {
  readonly epoch = crypto.randomUUID();
  private target = "";
  private contextGeneration = 0;
  private recovery: PendingOperation | undefined;
  private generations = { bookmarked: 0, position: 0 };
  private pending = false;
  private controlled = false;
  private minimumRevision: number | undefined;
  private listeners = new Set<() => void>();
  private refresh: (() => Promise<void>) | undefined;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  get hasRecovery() {
    return this.recovery !== undefined;
  }
  get blocked() {
    return this.controlled;
  }
  get idle() {
    return Boolean(this.target) && !this.pending && !this.controlled;
  }
  connect(refresh: () => Promise<void>) {
    this.refresh = refresh;
    return () => {
      this.refresh = undefined;
      this.invalidate();
    };
  }
  observe(target: string, revision: number) {
    if (this.target !== target) {
      this.contextGeneration++;
      this.recovery = undefined;
      this.target = target;
      this.controlled = false;
      this.minimumRevision = undefined;
      this.generations.bookmarked++;
      this.generations.position++;
    }
    if (
      this.minimumRevision !== undefined &&
      revision >= this.minimumRevision
    ) {
      this.controlled = false;
      this.minimumRevision = undefined;
    }
    this.emit();
  }
  invalidate() {
    this.contextGeneration++;
    this.recovery = undefined;
    this.controlled = false;
    this.minimumRevision = undefined;
    this.target = "";
    this.generations.bookmarked++;
    this.generations.position++;
    this.emit();
  }
  queue(pending: boolean) {
    if (this.pending !== pending) {
      this.pending = pending;
      this.emit();
    }
  }
  gesture(fields: readonly LearningField[]) {
    for (const field of fields) this.generations[field]++;
    this.emit();
  }
  capture(fields: readonly LearningField[]): LearningCapture | undefined {
    if (!this.idle) return undefined;
    return {
      epoch: this.epoch,
      contextGeneration: this.contextGeneration,
      target: this.target,
      generations: Object.fromEntries(
        fields.map((f) => [f, this.generations[f]]),
      ),
    };
  }
  owns(capture: LearningCapture) {
    return (
      capture.epoch === this.epoch &&
      capture.target === this.target &&
      capture.contextGeneration === this.contextGeneration
    );
  }
  matches(capture: LearningCapture) {
    return (
      this.idle &&
      this.owns(capture) &&
      Object.entries(capture.generations).every(
        ([f, g]) => this.generations[f as LearningField] === g,
      )
    );
  }
  begin(capture: LearningCapture) {
    if (!this.matches(capture)) return false;
    this.controlled = true;
    this.emit();
    return true;
  }
  trackRecovery(operation: PendingOperation) {
    if (!this.owns(operation.capture)) return;
    this.recovery = operation;
    this.emit();
  }
  async acceptRecovery(receipt: RecoveryReceipt) {
    const recovery = this.recovery;
    if (
      !recovery ||
      !this.owns(recovery.capture) ||
      recovery.operationRef !== receipt.operation_ref ||
      receipt.status === "awaiting_confirmation"
    )
      return;
    this.recovery = undefined;
    await this.settled(receipt.result?.revision);
  }
  /** The reader owns recovery if its child confirmation card disappears. It
   * can read or explicitly cancel this operation, never renew its confirmation. */
  async recoverPending(cancel = false) {
    const recovery = this.recovery;
    if (!recovery || !this.owns(recovery.capture)) return;
    const receipt = await (cancel ? recovery.dismiss() : recovery.read());
    if (this.recovery !== recovery || !this.owns(recovery.capture)) return;
    await this.acceptRecovery(receipt);
    return receipt.status;
  }
  async settled(revision?: number) {
    this.minimumRevision = revision;
    if (revision === undefined) this.controlled = false;
    this.emit();
    await this.refresh?.();
  }
  private emit() {
    for (const listener of this.listeners) listener();
  }
}

/** Rebase only the next queued gesture's matching field on this exact preceding
 * command's result. Polling and recovered remote results never call this. */
export function continueLearningQueue<
  T extends {
    expected_bookmark_revision?: number;
    expected_position_revision?: number;
  },
>(
  queued: T,
  command: T,
  result: { bookmark_revision?: number; position_revision?: number },
): T {
  const next = { ...queued };
  for (const [expected, version] of [
    ["expected_bookmark_revision", "bookmark_revision"],
    ["expected_position_revision", "position_revision"],
  ] as const) {
    if (
      command[expected] !== undefined &&
      next[expected] === command[expected] &&
      result[version] !== undefined
    )
      next[expected] = result[version];
  }
  return next;
}
