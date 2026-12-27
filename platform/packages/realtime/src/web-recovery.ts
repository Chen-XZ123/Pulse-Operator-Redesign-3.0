import {
  decodeProjectionInvalidationV1,
  decodeProjectionScopeV1,
  projectionScopesEqual,
  type ProjectionScopeV1,
} from "./projection-invalidation.ts";

export interface ProjectionSnapshot<T> {
  readonly scope: Readonly<ProjectionScopeV1>;
  readonly version: number;
  readonly value: T;
}
export type ProjectionRecoveryState =
  | "connecting"
  | "recovering"
  | "live"
  | "polling"
  | "stale"
  | "unauthorized"
  | "closed";
export interface ProjectionRecoveryView<T> {
  readonly failure: Readonly<ProjectionRecoveryFailure> | undefined;
  readonly snapshot: Readonly<ProjectionSnapshot<T>> | undefined;
  readonly state: ProjectionRecoveryState;
}
export interface ProjectionRecoveryFailure {
  readonly cleanup_failed: boolean;
  readonly code:
    | "authorization_denied"
    | "cleanup_failed"
    | "snapshot_unavailable";
}
export type ProjectionRecoveryAuthorizationCode =
  | "authorization_adapter_unavailable"
  | "forbidden"
  | "unauthenticated";
export interface ProjectionRecoveryAuthorizationFailure {
  readonly code: ProjectionRecoveryAuthorizationCode;
}
export interface ProjectionRecoveryStream {
  readonly close: () => void | Promise<void>;
  readonly onClose: (listener: () => void) => () => void;
  readonly onInvalidation: (listener: (notice: unknown) => void) => () => void;
  readonly onReady: (listener: () => void) => () => void;
}
export interface ProjectionRecoveryClock {
  readonly clearTimeout: (handle: unknown) => void;
  readonly now: () => number;
  readonly setTimeout: (callback: () => void, milliseconds: number) => unknown;
}
export interface ProjectionRecoveryPolicy {
  readonly maximum_poll_ms?: number;
  readonly maximum_stream_failures?: number;
  readonly polling_initial_ms?: number;
  readonly reconnect_delay_ms?: number;
  readonly unavailable_after_ms?: number;
}
export interface ProjectionRecoveryVisibility {
  readonly hidden: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
}
export interface ProjectionRecoveryOnline {
  readonly online: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
}
export interface ProjectionRecoveryClientOptions<T> {
  /** Read REST immediately while the optional hint transport connects. */
  readonly initialPolling?: boolean;
  readonly clock?: ProjectionRecoveryClock;
  readonly online?: ProjectionRecoveryOnline;
  readonly policy?: ProjectionRecoveryPolicy;
  readonly random?: () => number;
  readonly scope: Readonly<ProjectionScopeV1>;
  readonly stream: () => ProjectionRecoveryStream;
  readonly readSnapshot: (input: {
    readonly scope: Readonly<ProjectionScopeV1>;
    readonly signal: AbortSignal;
  }) => Promise<Readonly<ProjectionSnapshot<T>>>;
  readonly visibility?: ProjectionRecoveryVisibility;
}

type TimerKind = "poll" | "reconnect" | "unavailable";
interface RecoveryRequest {
  readonly controller: AbortController;
  deadline?: unknown;
  readonly fullReadEpoch: number;
  readonly generation: number;
}
const MAX_POLL_MS = 30_000;
const SNAPSHOT_READ_TIMEOUT_MS = 5_000;
const MAX_STREAM_FAILURES = 3;
const INITIAL_POLL_MS = 2_000;
const UNAVAILABLE_AFTER_MS = 15_000;
const HIDDEN_POLL_MINIMUM_MS = 60_000;
const MAX_IMMEDIATE_LOWER_VERSION_REREADS = 1;

/**
 * REST is authoritative. A generation is created only after a fresh SSE
 * connection is authorized, so an aborted/delayed older request cannot satisfy
 * the mandatory post-ready snapshot of a reconnection.
 */
export class ProjectionRecoveryClient<T> {
  private readonly listeners = new Set<
    (view: ProjectionRecoveryView<T>) => void
  >();
  private readonly clock: ProjectionRecoveryClock;
  private readonly online: ProjectionRecoveryOnline;
  private readonly policy: Required<ProjectionRecoveryPolicy>;
  private readonly random: () => number;
  private readonly visibility: ProjectionRecoveryVisibility;
  private adapterRemove: readonly (() => void)[] = [];
  private browserFallbackReadPending = false;
  private failure: Readonly<ProjectionRecoveryFailure> | undefined;
  private failures = 0;
  private fullReadEpoch = 0;
  private generation = 0;
  private immediateLowerVersionRereads = 0;
  private observedVersion = 0;
  private immediateRetry = false;
  private pendingReadGeneration: number | undefined;
  private pollDelay = 0;
  private polling = false;
  private request: RecoveryRequest | undefined;
  private reconnectDelay = 0;
  private remove: readonly (() => void)[] = [];
  private snapshot: Readonly<ProjectionSnapshot<T>> | undefined;
  private started = false;
  private state: ProjectionRecoveryState = "closed";
  private stream: ProjectionRecoveryStream | undefined;
  private streamReadyGeneration = 0;
  private transportCleanup: Promise<void> | undefined;
  private transportCleanupErrors: unknown[] | undefined;
  private teardownInProgress = false;
  private teardownUncertain = false;
  private terminal = false;
  private timer: unknown;
  private timerKind: TimerKind | undefined;
  private unavailableSince: number | undefined;

  constructor(private readonly options: ProjectionRecoveryClientOptions<T>) {
    decodeProjectionScopeV1(options.scope);
    this.clock = options.clock ?? defaultClock;
    this.policy = validatePolicy(options.policy);
    this.random = options.random ?? Math.random;
    this.online = options.online ?? alwaysOnline;
    this.visibility = options.visibility ?? alwaysVisible;
    this.reconnectDelay = this.policy.reconnect_delay_ms;
  }

  connect(): void {
    this.start();
  }
  start(): void {
    if (this.started || this.terminal) return;
    this.started = true;
    this.adapterRemove = [
      this.online.subscribe(() => this.networkChanged()),
      this.visibility.subscribe(() => this.visibilityChanged()),
    ];
    this.state = "connecting";
    this.emit();
    this.unavailableSince = this.clock.now();
    if (this.options.initialPolling && this.online.online()) {
      this.beginPolling();
      this.requestBrowserFallbackRead();
    }
    this.open();
  }
  current(): Readonly<ProjectionRecoveryView<T>> {
    return Object.freeze({
      failure: this.failure,
      snapshot: this.snapshot,
      state: this.state,
    });
  }
  requestSnapshot(): void {
    if (this.terminal || this.state === "unauthorized" || !this.online.online())
      return;
    const generation = this.streamReadyGeneration;
    if (generation === 0 && !this.polling) return;
    this.requestRead(generation, true);
  }
  subscribe(listener: (view: ProjectionRecoveryView<T>) => void): () => void {
    this.listeners.add(listener);
    listener(this.current());
    return () => void this.listeners.delete(listener);
  }
  async close(): Promise<void> {
    if (this.terminal) return;
    this.terminal = true;
    const errors = await this.stopAll();
    this.state = "closed";
    this.emit();
    if (errors.length > 0) {
      this.failure = Object.freeze({
        cleanup_failed: true,
        code: "cleanup_failed",
      });
      this.emit();
      throw new AggregateError(errors, "Projection recovery cleanup failed");
    }
  }

  private open(): void {
    if (
      this.terminal ||
      !this.online.online() ||
      this.stream !== undefined ||
      this.teardownInProgress ||
      this.teardownUncertain
    )
      return;
    const generation = ++this.generation;
    let stream: ProjectionRecoveryStream;
    try {
      stream = this.options.stream();
    } catch (error) {
      if (isAuthorizationDenial(error)) void this.deny();
      else this.failedStream();
      return;
    }
    this.stream = stream;
    this.remove = [
      stream.onReady(() => this.ready(generation, stream)),
      stream.onInvalidation((notice) => this.observe(generation, notice)),
      stream.onClose(() => this.reconnect(generation, stream)),
    ];
    if (this.polling) this.schedulePoll();
    else this.armUnavailableTimer();
  }
  private ready(generation: number, stream: ProjectionRecoveryStream): void {
    if (
      this.terminal ||
      this.stream !== stream ||
      generation !== this.generation
    )
      return;
    this.browserFallbackReadPending = false;
    this.streamReadyGeneration = generation;
    this.unavailableSince = undefined;
    this.requestRead(generation, true);
  }
  private requestRead(
    generation = this.streamReadyGeneration,
    mandatoryReadyRead = false,
  ): void {
    if (
      this.terminal ||
      this.state === "unauthorized" ||
      (generation === 0 && !this.polling)
    )
      return;
    if (this.request !== undefined) {
      if (mandatoryReadyRead)
        this.pendingReadGeneration = Math.max(
          this.pendingReadGeneration ?? 0,
          generation,
        );
      return;
    }
    void this.readSnapshot(generation);
  }
  private requestBrowserFallbackRead(): void {
    if (
      this.terminal ||
      this.state === "unauthorized" ||
      !this.polling ||
      this.streamReadyGeneration !== 0
    )
      return;
    if (this.request !== undefined) {
      if (this.request.controller.signal.aborted)
        this.browserFallbackReadPending = true;
      return;
    }
    void this.readSnapshot(0);
  }
  private async readSnapshot(generation: number): Promise<void> {
    if (
      this.terminal ||
      (generation !== this.streamReadyGeneration &&
        !(this.polling && generation === 0))
    )
      return;
    this.state = "recovering";
    this.emit();
    const request: RecoveryRequest = {
      controller: new AbortController(),
      fullReadEpoch: this.fullReadEpoch,
      generation,
    };
    this.request = request;
    let timedOut = false;
    try {
      // A missing response must not hold the single authoritative-read slot
      // forever. Race even an adapter that ignores AbortSignal; its eventual
      // value cannot satisfy this request after the deadline has won.
      const deadline = new Promise<never>((_, reject) => {
        request.deadline = this.clock.setTimeout(() => {
          timedOut = true;
          request.controller.abort();
          reject(new Error("Projection snapshot deadline exceeded"));
        }, SNAPSHOT_READ_TIMEOUT_MS);
      });
      const snapshot = await Promise.race([
        this.options.readSnapshot({
          scope: this.options.scope,
          signal: request.controller.signal,
        }),
        deadline,
      ]);
      if (
        request.controller.signal.aborted ||
        this.terminal ||
        (request.generation !== this.streamReadyGeneration &&
          !(this.polling && request.generation === 0)) ||
        this.current().state === "unauthorized"
      )
        return;
      if (!validSnapshot(snapshot, this.options.scope))
        throw new Error("Projection snapshot is invalid");
      const requiredVersion = Math.max(
        this.observedVersion,
        this.snapshot?.version ?? 0,
      );
      if (snapshot.version < requiredVersion) {
        if (
          this.immediateLowerVersionRereads <
          MAX_IMMEDIATE_LOWER_VERSION_REREADS
        ) {
          this.immediateLowerVersionRereads += 1;
          this.immediateRetry = true;
        }
        this.snapshotUnavailable();
        return;
      }
      this.snapshot = Object.freeze({ ...snapshot });
      if (request.fullReadEpoch !== this.fullReadEpoch) {
        this.snapshotUnavailable();
        return;
      }
      if (!this.teardownUncertain) this.failure = undefined;
      if (snapshot.version >= this.observedVersion) {
        this.immediateLowerVersionRereads = 0;
        if (
          request.generation !== 0 &&
          request.generation === this.streamReadyGeneration &&
          this.stream !== undefined
        ) {
          this.polling = false;
          this.failures = 0;
          this.reconnectDelay = this.policy.reconnect_delay_ms;
          this.clearTimer();
          this.state = "live";
          this.emit();
        } else if (this.polling) {
          this.state = "polling";
          this.emit();
        }
      }
    } catch (error) {
      if (this.terminal) return;
      if (timedOut) this.snapshotUnavailable();
      else if (isAuthorizationDenial(error)) await this.deny();
      else if (request.controller.signal.aborted) return;
      else this.snapshotUnavailable();
    } finally {
      try {
        this.clearRequestDeadline(request);
      } catch {
        this.teardownUncertain = true;
        this.cleanupFailure();
      }
      if (this.request === request) {
        this.request = undefined;
        const pending = this.pendingReadGeneration;
        const immediateRetry = this.immediateRetry;
        this.pendingReadGeneration =
          !this.terminal &&
          this.current().state !== "unauthorized" &&
          this.polling &&
          !this.teardownUncertain &&
          this.teardownInProgress &&
          pending === 0
            ? 0
            : undefined;
        this.immediateRetry = false;
        if (
          !this.terminal &&
          this.current().state !== "unauthorized" &&
          !this.teardownInProgress &&
          this.online.online()
        ) {
          if (pending !== undefined) {
            this.browserFallbackReadPending = false;
            this.requestRead(pending);
          } else if (
            this.browserFallbackReadPending &&
            this.polling &&
            this.streamReadyGeneration === 0
          ) {
            this.browserFallbackReadPending = false;
            this.requestBrowserFallbackRead();
          } else if (immediateRetry) {
            this.requestRead(
              this.streamReadyGeneration ||
                (this.polling ? 0 : this.streamReadyGeneration),
            );
          } else if (this.polling) {
            // A polling REST read must settle before another stream attempt.
            // Otherwise an immediately-closing transport aborts the same
            // fallback read forever and the client can never converge.
            if (this.stream === undefined) this.open();
            this.schedulePoll();
          }
        }
      }
    }
  }
  private observe(generation: number, value: unknown): void {
    if (this.terminal || generation !== this.streamReadyGeneration) return;
    try {
      const invalidation = decodeProjectionInvalidationV1(value);
      if (!projectionScopesEqual(invalidation.scope, this.options.scope))
        return;
      if (
        this.snapshot !== undefined &&
        invalidation.version <= this.snapshot.version
      )
        return;
      this.observedVersion = Math.max(
        this.observedVersion,
        invalidation.version,
      );
    } catch {
      // A malformed notice requires a full read after any older request settles.
      this.fullReadEpoch += 1;
    }
    if (this.polling) return;
    this.requestRead(generation);
  }
  private reconnect(
    generation: number,
    stream: ProjectionRecoveryStream,
  ): void {
    if (
      this.terminal ||
      this.state === "unauthorized" ||
      this.stream !== stream
    )
      return;
    const preservePollingRead =
      this.polling &&
      this.online.online() &&
      this.streamReadyGeneration === 0 &&
      this.request?.generation === 0;
    this.browserFallbackReadPending = false;
    this.streamReadyGeneration = 0;
    // An unready hint transport does not own an independent REST read.
    // Ready-generation reads still belong to the failed connection.
    if (!preservePollingRead) {
      this.pendingReadGeneration = undefined;
      this.abortRequest();
    }
    this.teardownInProgress = true;
    const errors: unknown[] = [];
    const closing = this.startTransportCleanup(errors);
    if (closing !== undefined) {
      void closing.then(() => this.finishReconnect(errors, closing));
      return;
    }
    this.finishReconnect(errors);
  }
  private finishReconnect(errors: unknown[], cleanup?: Promise<void>): void {
    this.teardownInProgress = false;
    if (this.terminal || this.state === "unauthorized") return;
    this.finishTransportCleanup(cleanup);
    if (errors.length > 0) {
      this.pendingReadGeneration = undefined;
      this.state = "stale";
      this.emit();
      this.teardownUncertain = true;
      this.cleanupFailure();
      return;
    }
    this.unavailableSince = this.clock.now();
    if (!this.online.online()) {
      this.state = "stale";
      this.emit();
      return;
    }
    this.failures += 1;
    if (this.failures >= this.policy.maximum_stream_failures)
      this.beginPolling();
    else this.scheduleReconnect();
    if (
      this.polling &&
      this.request === undefined &&
      this.pendingReadGeneration === 0
    ) {
      this.pendingReadGeneration = undefined;
      this.requestRead(0, true);
    }
  }
  private failedStream(): void {
    if (this.terminal || this.state === "unauthorized") return;
    this.failures += 1;
    if (!this.online.online()) {
      this.state = "stale";
      this.emit();
      return;
    }
    if (this.failures >= this.policy.maximum_stream_failures)
      this.beginPolling();
    else this.scheduleReconnect();
  }
  private snapshotUnavailable(): void {
    if (this.terminal || this.state === "unauthorized") return;
    this.failure = Object.freeze({
      cleanup_failed: false,
      code: "snapshot_unavailable",
    });
    this.state = this.polling ? "polling" : "stale";
    this.emit();
    this.beginPolling();
  }
  private beginPolling(): void {
    if (this.terminal || this.state === "unauthorized") return;
    if (!this.polling) {
      this.polling = true;
      this.pollDelay = this.policy.polling_initial_ms;
      this.clearTimer();
      this.state = "polling";
      this.emit();
    }
    this.schedulePoll();
  }
  private scheduleReconnect(): void {
    this.state = "stale";
    this.emit();
    this.clearTimer();
    const unavailableRemaining = this.unavailableRemaining();
    const delay = Math.min(this.reconnectDelay, unavailableRemaining);
    this.reconnectDelay = Math.min(
      this.policy.maximum_poll_ms,
      this.reconnectDelay * 2,
    );
    this.setTimer(
      "reconnect",
      () => {
        if (this.terminal || this.state === "unauthorized") return;
        if (this.unavailableRemaining() === 0) {
          this.beginPolling();
          return;
        }
        this.state = "connecting";
        this.emit();
        this.open();
      },
      delay,
    );
  }
  private schedulePoll(): void {
    if (
      !this.polling ||
      this.timer !== undefined ||
      this.terminal ||
      this.state === "unauthorized"
    )
      return;
    const jitter = 0.5 + Math.max(0, Math.min(1, this.random()));
    const delay = Math.max(
      this.visibility.hidden() ? HIDDEN_POLL_MINIMUM_MS : 1,
      Math.min(
        this.policy.maximum_poll_ms,
        Math.round(this.pollDelay * jitter),
      ),
    );
    this.pollDelay = Math.min(this.policy.maximum_poll_ms, this.pollDelay * 2);
    this.setTimer(
      "poll",
      () => {
        if (this.terminal || this.state === "unauthorized") return;
        if (!this.online.online()) {
          this.schedulePoll();
          return;
        }
        if (this.streamReadyGeneration === 0) this.requestBrowserFallbackRead();
        else this.requestRead(this.streamReadyGeneration);
      },
      delay,
    );
  }
  private armUnavailableTimer(): void {
    if (
      this.streamReadyGeneration !== 0 ||
      this.timer !== undefined ||
      this.terminal
    )
      return;
    this.setTimer(
      "unavailable",
      () => {
        if (this.streamReadyGeneration === 0) this.beginPolling();
      },
      this.unavailableRemaining(),
    );
  }
  private unavailableRemaining(): number {
    if (this.unavailableSince === undefined)
      return this.policy.unavailable_after_ms;
    return Math.max(
      0,
      this.unavailableSince +
        this.policy.unavailable_after_ms -
        this.clock.now(),
    );
  }
  private setTimer(
    kind: TimerKind,
    callback: () => void,
    milliseconds: number,
  ): void {
    this.timerKind = kind;
    this.timer = this.clock.setTimeout(() => {
      this.timer = undefined;
      this.timerKind = undefined;
      callback();
    }, milliseconds);
  }
  private clearTimer(): void {
    if (this.timer === undefined) return;
    const timer = this.timer;
    this.timer = undefined;
    this.timerKind = undefined;
    this.clock.clearTimeout(timer);
  }
  private networkChanged(): void {
    if (this.terminal || this.state === "unauthorized") return;
    if (!this.online.online()) {
      void this.goOffline();
      return;
    }
    this.recoverFromBrowserChange();
  }
  private goOffline(): void {
    const alreadyCleaning = this.teardownInProgress;
    this.teardownInProgress = true;
    const errors: unknown[] = [];
    this.capture(errors, () => this.abortRequest());
    this.capture(errors, () => this.clearTimer());
    this.streamReadyGeneration = 0;
    this.pendingReadGeneration = undefined;
    this.browserFallbackReadPending = false;
    this.state = "stale";
    this.emit();
    if (alreadyCleaning) {
      if (errors.length > 0) {
        this.teardownUncertain = true;
        this.cleanupFailure();
      }
      return;
    }
    const closing = this.startTransportCleanup(errors);
    if (closing !== undefined) {
      void closing.then(() => this.finishOffline(errors, closing));
      return;
    }
    this.finishOffline(errors);
  }
  private finishOffline(errors: unknown[], cleanup?: Promise<void>): void {
    this.teardownInProgress = false;
    if (this.terminal || this.state === "unauthorized") return;
    this.finishTransportCleanup(cleanup);
    if (errors.length > 0) {
      this.teardownUncertain = true;
      this.cleanupFailure();
      return;
    }
    if (this.online.online()) {
      this.unavailableSince = this.clock.now();
      this.recoverFromBrowserChange();
    }
  }
  private visibilityChanged(): void {
    if (this.terminal || this.state === "unauthorized") return;
    if (this.visibility.hidden()) {
      if (this.polling && this.timerKind === "poll") {
        this.clearTimer();
        this.schedulePoll();
      }
      return;
    }
    if (!this.online.online()) return;
    this.recoverFromBrowserChange();
  }
  private recoverFromBrowserChange(): void {
    if (
      this.terminal ||
      this.state === "unauthorized" ||
      !this.online.online() ||
      this.teardownInProgress
    )
      return;
    if (this.stream === undefined) {
      this.state = "connecting";
      this.emit();
    }
    this.open();
    if (
      this.options.initialPolling &&
      this.streamReadyGeneration === 0 &&
      !this.polling
    )
      this.beginPolling();
    if (this.polling && this.timerKind === "poll") this.clearTimer();
    if (this.polling && this.streamReadyGeneration === 0) {
      this.requestBrowserFallbackRead();
    } else if (this.streamReadyGeneration !== 0) this.requestRead();
  }
  private async deny(): Promise<void> {
    if (this.terminal || this.state === "unauthorized") return;
    this.snapshot = undefined;
    this.polling = false;
    this.pendingReadGeneration = undefined;
    this.browserFallbackReadPending = false;
    this.state = "unauthorized";
    this.failure = Object.freeze({
      cleanup_failed: false,
      code: "authorization_denied",
    });
    this.emit();
    const errors = await this.stopAll();
    if (errors.length > 0) {
      this.failure = Object.freeze({
        cleanup_failed: true,
        code: "authorization_denied",
      });
      this.emit();
    }
  }
  private async stopAll(): Promise<unknown[]> {
    const errors: unknown[] = [];
    this.browserFallbackReadPending = false;
    this.capture(errors, () => this.abortRequest());
    const request = this.request;
    if (request) this.capture(errors, () => this.clearRequestDeadline(request));
    this.capture(errors, () => this.clearTimer());
    this.captureAll(errors, this.adapterRemove);
    this.adapterRemove = [];
    const activeCleanup = this.transportCleanup;
    if (activeCleanup !== undefined) {
      await activeCleanup;
      if (this.transportCleanup === activeCleanup) {
        errors.push(...(this.transportCleanupErrors ?? []));
        this.finishTransportCleanup(activeCleanup);
      }
    }
    const closing = this.startTransportCleanup(errors);
    if (closing !== undefined) await closing;
    return errors;
  }
  private clearRequestDeadline(request: RecoveryRequest): void {
    const deadline = request.deadline;
    request.deadline = undefined;
    if (deadline !== undefined) this.clock.clearTimeout(deadline);
  }
  private abortRequest(): void {
    this.request?.controller.abort();
  }
  private closeDetachedStream(
    errors: unknown[] = [],
  ): Promise<void> | undefined {
    const stream = this.stream;
    this.captureAll(errors, this.remove);
    this.remove = [];
    this.stream = undefined;
    if (stream !== undefined)
      try {
        const close = stream.close();
        if (close instanceof Promise)
          return close.catch((error: unknown) => void errors.push(error));
      } catch (error) {
        errors.push(error);
      }
  }
  private startTransportCleanup(errors: unknown[]): Promise<void> | undefined {
    const closing = this.closeDetachedStream(errors);
    if (closing === undefined) return undefined;
    const cleanup = closing.then(() => undefined);
    this.transportCleanup = cleanup;
    this.transportCleanupErrors = errors;
    return cleanup;
  }
  private finishTransportCleanup(cleanup?: Promise<void>): void {
    if (cleanup !== undefined && this.transportCleanup !== cleanup) return;
    this.transportCleanup = undefined;
    this.transportCleanupErrors = undefined;
  }
  private captureAll(
    errors: unknown[],
    listeners: readonly (() => void)[],
  ): void {
    listeners.forEach((listener) => this.capture(errors, listener));
  }
  private capture(errors: unknown[], work: () => void): void {
    try {
      work();
    } catch (error) {
      errors.push(error);
    }
  }
  private cleanupFailure(): void {
    if (this.terminal || this.state === "unauthorized") return;
    this.failure = Object.freeze({
      cleanup_failed: true,
      code: "cleanup_failed",
    });
    this.emit();
  }
  private emit(): void {
    const view = this.current();
    this.listeners.forEach((listener) => listener(view));
  }
}

function validSnapshot<T>(
  snapshot: Readonly<ProjectionSnapshot<T>>,
  scope: Readonly<ProjectionScopeV1>,
): boolean {
  return (
    projectionScopesEqual(snapshot.scope, scope) &&
    Number.isSafeInteger(snapshot.version) &&
    snapshot.version >= 1
  );
}
function validatePolicy(
  policy: ProjectionRecoveryPolicy | undefined,
): Required<ProjectionRecoveryPolicy> {
  const value = {
    maximum_poll_ms: policy?.maximum_poll_ms ?? MAX_POLL_MS,
    maximum_stream_failures:
      policy?.maximum_stream_failures ?? MAX_STREAM_FAILURES,
    polling_initial_ms: policy?.polling_initial_ms ?? INITIAL_POLL_MS,
    reconnect_delay_ms: policy?.reconnect_delay_ms ?? 1_000,
    unavailable_after_ms: policy?.unavailable_after_ms ?? UNAVAILABLE_AFTER_MS,
  };
  Object.values(value).forEach((number) => {
    if (!Number.isSafeInteger(number) || number < 0)
      throw new RangeError(
        "Projection recovery policy values must be non-negative integers",
      );
  });
  if (
    value.maximum_stream_failures < 1 ||
    value.maximum_stream_failures > MAX_STREAM_FAILURES ||
    value.unavailable_after_ms !== UNAVAILABLE_AFTER_MS ||
    value.polling_initial_ms !== INITIAL_POLL_MS ||
    value.reconnect_delay_ms > UNAVAILABLE_AFTER_MS ||
    value.maximum_poll_ms < value.polling_initial_ms ||
    value.maximum_poll_ms > MAX_POLL_MS
  )
    throw new RangeError("Projection recovery policy weakens a frozen bound");
  return value;
}
const defaultClock: ProjectionRecoveryClock = {
  clearTimeout: (handle) =>
    clearTimeout(handle as ReturnType<typeof setTimeout>),
  now: () => Date.now(),
  setTimeout: (callback, milliseconds) => setTimeout(callback, milliseconds),
};
const alwaysOnline: ProjectionRecoveryOnline = {
  online: () => true,
  subscribe: () => () => undefined,
};
const alwaysVisible: ProjectionRecoveryVisibility = {
  hidden: () => false,
  subscribe: () => () => undefined,
};
function isAuthorizationDenial(
  error: unknown,
): error is ProjectionRecoveryAuthorizationFailure {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (
      [
        "authorization_adapter_unavailable",
        "forbidden",
        "unauthenticated",
      ] as const
    ).some((code) => (error as { readonly code: unknown }).code === code)
  );
}
