import type { RealtimeAuthorizationPort } from "./authorization-port.ts";
import type {
  ProjectionInvalidationSubscriber,
  ProjectionInvalidationSubscription,
} from "./pubsub-port.ts";
import {
  decodeProjectionInvalidationV1,
  decodeProjectionScopeV1,
  encodeProjectionInvalidationV1,
  projectionScopeKey,
  projectionScopesEqual,
  type ProjectionInvalidationV1,
  type ProjectionScopeV1,
} from "./projection-invalidation.ts";

export const SSE_HEARTBEAT_MS = 15_000;
// A 200-Student class uses several distinct projection scopes per browser.
export const SSE_GLOBAL_CONNECTION_LIMIT = 1_024;
export const SSE_PER_BINDING_SCOPE_CONNECTION_LIMIT = 2;
export const SSE_MAX_PENDING_SCOPES = 64;
export const SSE_DRAIN_TIMEOUT_MS = 10_000;

export type RealtimeSseErrorCode =
  | "authorization_adapter_unavailable"
  | "forbidden"
  | "realtime_capacity_exceeded"
  | "realtime_cleanup_failed"
  | "realtime_dependency_unavailable"
  | "realtime_pending_scope_overflow"
  | "realtime_slow_client"
  | "unauthenticated";

export interface RealtimeSseCleanupError {
  readonly code: "realtime_cleanup_failed";
  readonly component: "abort" | "subscriber" | "transport";
}

export class RealtimeSseError extends Error {
  readonly cleanup_errors: readonly Readonly<RealtimeSseCleanupError>[];
  readonly code: RealtimeSseErrorCode;

  constructor(
    code: RealtimeSseErrorCode,
    cleanupErrors: readonly Readonly<RealtimeSseCleanupError>[] = [],
  ) {
    super("Realtime SSE operation failed");
    this.name = "RealtimeSseError";
    this.code = code;
    this.cleanup_errors = Object.freeze([...cleanupErrors]);
  }
}

export interface RealtimeSseTransport {
  readonly close: () => Promise<void>;
  /** Commit protocol headers only after authorization and subscriptions succeed. */
  readonly commit: () => Promise<void>;
  readonly write: (chunk: string) => Promise<void>;
}

export interface RealtimeSseConnection {
  readonly close: () => Promise<void>;
}

export interface RealtimeSseConnectRequest<CredentialContext> {
  readonly credential_context: CredentialContext;
  readonly scope: Readonly<ProjectionScopeV1>;
  readonly signal?: AbortSignal;
  readonly transport: RealtimeSseTransport;
}

export interface RealtimeSseLimits {
  readonly drain_timeout_ms?: number;
  readonly global_connections?: number;
  readonly heartbeat_ms?: number;
  readonly max_pending_scopes?: number;
  readonly per_binding_scope_connections?: number;
}

export interface RealtimeSseTimer {
  readonly clearInterval: (handle: NodeJS.Timeout) => void;
  readonly setInterval: (
    callback: () => void,
    milliseconds: number,
  ) => NodeJS.Timeout;
}

export interface CreateRealtimeSseRuntimeOptions<CredentialContext> {
  readonly authorization:
    | RealtimeAuthorizationPort<CredentialContext>
    | undefined;
  readonly limits?: RealtimeSseLimits;
  readonly subscriber: ProjectionInvalidationSubscriber;
  readonly timer?: RealtimeSseTimer;
}

interface ResolvedLimits {
  readonly drain_timeout_ms: number;
  readonly global_connections: number;
  readonly heartbeat_ms: number;
  readonly max_pending_scopes: number;
  readonly per_binding_scope_connections: number;
}

export interface ProjectionInvalidationCoalescer {
  readonly drain: () => readonly Readonly<ProjectionInvalidationV1>[];
  readonly push: (
    invalidation: Readonly<ProjectionInvalidationV1>,
  ) => "accepted" | "overflow";
  readonly size: () => number;
}

export function createProjectionInvalidationCoalescer(
  maximumScopes = SSE_MAX_PENDING_SCOPES,
): Readonly<ProjectionInvalidationCoalescer> {
  if (!positiveBounded(maximumScopes, 1, SSE_MAX_PENDING_SCOPES)) {
    throw new RealtimeSseError("realtime_pending_scope_overflow");
  }
  const pending = new Map<string, Readonly<ProjectionInvalidationV1>>();
  return Object.freeze({
    drain: () => {
      const values = [...pending.values()];
      pending.clear();
      return values;
    },
    push: (value: Readonly<ProjectionInvalidationV1>) => {
      const invalidation = decodeProjectionInvalidationV1(value);
      const key = projectionScopeKey(invalidation.scope);
      const current = pending.get(key);
      if (current !== undefined || pending.size < maximumScopes) {
        if (current === undefined || invalidation.version > current.version) {
          pending.set(key, invalidation);
        }
        return "accepted";
      }
      return "overflow";
    },
    size: () => pending.size,
  });
}

export function createRealtimeSseRuntime<CredentialContext>(
  options: CreateRealtimeSseRuntimeOptions<CredentialContext>,
): Readonly<{
  close: () => Promise<void>;
  connect: (
    request: RealtimeSseConnectRequest<CredentialContext>,
  ) => Promise<Readonly<RealtimeSseConnection>>;
  live_connections: () => number;
}> {
  const limits = resolveLimits(options.limits);
  const timer = options.timer ?? { clearInterval, setInterval };
  let closed = false;
  let liveConnections = 0;
  const bindingScopeConnections = new Map<string, number>();
  const connections = new Set<RealtimeSseConnection>();

  const connect = async (
    request: RealtimeSseConnectRequest<CredentialContext>,
  ): Promise<Readonly<RealtimeSseConnection>> => {
    if (closed || options.authorization === undefined) {
      throw new RealtimeSseError("authorization_adapter_unavailable");
    }
    const scope = safeScope(request.scope);
    const allowed = await authorize(
      options.authorization,
      request.credential_context,
      scope,
    );
    if (closed) {
      throw new RealtimeSseError("realtime_dependency_unavailable");
    }
    const bindingScopeKey = `${allowed.binding_key}\u0000${projectionScopeKey(scope)}`;
    reserve(bindingScopeKey);

    let subscription: ProjectionInvalidationSubscription | undefined;
    let heartbeat: NodeJS.Timeout | undefined;
    let removeAbort: (() => void) | undefined;
    let closing: Promise<void> | undefined;
    let isClosed = false;
    let checkingAuthorization = false;
    let cancelAuthorization: (() => void) | undefined;
    let flushing = false;
    let scheduled = false;
    const coalescer = createProjectionInvalidationCoalescer(
      limits.max_pending_scopes,
    );

    const close = (primary?: RealtimeSseError): Promise<void> => {
      if (closing !== undefined) return closing;
      closing = (async () => {
        if (isClosed) return;
        isClosed = true;
        if (heartbeat !== undefined) timer.clearInterval(heartbeat);
        cancelAuthorization?.();
        removeAbort?.();
        connections.delete(connection);
        release(bindingScopeKey);
        const cleanupErrors: RealtimeSseCleanupError[] = [];
        if (subscription !== undefined) {
          try {
            await subscription.close();
          } catch {
            cleanupErrors.push({
              code: "realtime_cleanup_failed",
              component: "subscriber",
            });
          }
        }
        try {
          await request.transport.close();
        } catch {
          cleanupErrors.push({
            code: "realtime_cleanup_failed",
            component: "transport",
          });
        }
        if (primary !== undefined && cleanupErrors.length > 0) {
          throw new RealtimeSseError(primary.code, cleanupErrors);
        }
        if (primary !== undefined) throw primary;
        if (cleanupErrors.length > 0) {
          throw new RealtimeSseError("realtime_cleanup_failed", cleanupErrors);
        }
      })();
      return closing;
    };

    const flush = async (): Promise<void> => {
      scheduled = false;
      if (flushing || isClosed) return;
      flushing = true;
      try {
        while (!isClosed) {
          const pending = coalescer.drain();
          if (pending.length === 0) return;
          for (const invalidation of pending) {
            await writeWithin(
              request.transport,
              formatSse(invalidation),
              limits.drain_timeout_ms,
            );
          }
        }
      } catch {
        void close(new RealtimeSseError("realtime_slow_client")).catch(
          () => undefined,
        );
      } finally {
        flushing = false;
      }
    };

    const listener = (value: Readonly<ProjectionInvalidationV1>): void => {
      if (isClosed) return;
      let invalidation: Readonly<ProjectionInvalidationV1>;
      try {
        invalidation = decodeProjectionInvalidationV1(value);
      } catch {
        void close(
          new RealtimeSseError("realtime_dependency_unavailable"),
        ).catch(() => undefined);
        return;
      }
      if (!projectionScopesEqual(invalidation.scope, scope)) return;
      if (coalescer.push(invalidation) === "overflow") {
        void close(
          new RealtimeSseError("realtime_pending_scope_overflow"),
        ).catch(() => undefined);
        return;
      }
      if (!scheduled) {
        scheduled = true;
        queueMicrotask(() => void flush());
      }
    };

    const connection: RealtimeSseConnection = Object.freeze({
      close: () => close(),
    });
    try {
      subscription = await options.subscriber.subscribe(listener, () => {
        void close(
          new RealtimeSseError("realtime_dependency_unavailable"),
        ).catch(() => undefined);
      });
      if (closed || isClosed) {
        try {
          await subscription.close();
        } catch {
          // The stream is already closed; do not commit its transport.
        }
        throw new RealtimeSseError("realtime_dependency_unavailable");
      }
      if (request.signal?.aborted) {
        await close(new RealtimeSseError("realtime_dependency_unavailable"));
        throw new RealtimeSseError("realtime_dependency_unavailable");
      }
      if (request.signal !== undefined) {
        const onAbort = (): void => {
          void close().catch(() => undefined);
        };
        request.signal.addEventListener("abort", onAbort, { once: true });
        removeAbort = () =>
          request.signal?.removeEventListener("abort", onAbort);
      }
      if (closed || isClosed) {
        throw new RealtimeSseError("realtime_dependency_unavailable");
      }
      await request.transport.commit();
      if (closed || isClosed || request.signal?.aborted) {
        throw new RealtimeSseError("realtime_dependency_unavailable");
      }
      heartbeat = timer.setInterval(() => {
        if (isClosed || checkingAuthorization) return;
        checkingAuthorization = true;
        void (async () => {
          let deadline: NodeJS.Timeout | undefined;
          try {
            // Idle streams must lose revoked authority without waiting for an
            // invalidation or relying on a cooperative browser to disconnect.
            const current = await Promise.race([
              authorize(
                options.authorization!,
                request.credential_context,
                scope,
              ),
              new Promise<never>((_resolve, reject) => {
                const fail = () =>
                  reject(
                    new RealtimeSseError("authorization_adapter_unavailable"),
                  );
                cancelAuthorization = fail;
                deadline = setTimeout(fail, 5000);
              }),
            ]);
            if (isClosed) return;
            if (current.binding_key !== allowed.binding_key)
              throw new RealtimeSseError("unauthenticated");
            await writeWithin(
              request.transport,
              ": heartbeat\n\n",
              limits.drain_timeout_ms,
            );
          } catch (error: unknown) {
            if (!isClosed)
              void close(
                error instanceof RealtimeSseError
                  ? error
                  : new RealtimeSseError("realtime_slow_client"),
              ).catch(() => undefined);
          } finally {
            if (deadline !== undefined) clearTimeout(deadline);
            cancelAuthorization = undefined;
            checkingAuthorization = false;
          }
        })();
      }, limits.heartbeat_ms);
      connections.add(connection);
      return connection;
    } catch (error: unknown) {
      await close().catch(() => undefined);
      if (error instanceof RealtimeSseError) throw error;
      throw new RealtimeSseError("realtime_dependency_unavailable");
    }
  };

  const reserve = (bindingScopeKey: string): void => {
    if (liveConnections >= limits.global_connections) {
      throw new RealtimeSseError("realtime_capacity_exceeded");
    }
    const bound = bindingScopeConnections.get(bindingScopeKey) ?? 0;
    if (bound >= limits.per_binding_scope_connections) {
      throw new RealtimeSseError("realtime_capacity_exceeded");
    }
    liveConnections += 1;
    bindingScopeConnections.set(bindingScopeKey, bound + 1);
  };

  const release = (bindingScopeKey: string): void => {
    liveConnections = Math.max(0, liveConnections - 1);
    const bound = bindingScopeConnections.get(bindingScopeKey) ?? 0;
    if (bound <= 1) bindingScopeConnections.delete(bindingScopeKey);
    else bindingScopeConnections.set(bindingScopeKey, bound - 1);
  };

  return Object.freeze({
    close: async () => {
      if (closed) return;
      closed = true;
      await Promise.all(
        [...connections].map((connection) => connection.close()),
      );
    },
    connect,
    live_connections: () => liveConnections,
  });
}

function safeScope(value: ProjectionScopeV1): Readonly<ProjectionScopeV1> {
  try {
    return decodeProjectionScopeV1(value);
  } catch {
    throw new RealtimeSseError("forbidden");
  }
}

async function authorize<CredentialContext>(
  port: RealtimeAuthorizationPort<CredentialContext>,
  credentialContext: CredentialContext,
  scope: Readonly<ProjectionScopeV1>,
): Promise<Readonly<{ binding_key: string }>> {
  let decision: Awaited<
    ReturnType<RealtimeAuthorizationPort<CredentialContext>["authorize"]>
  >;
  try {
    decision = await port.authorize({
      credentialContext,
      scope,
    });
  } catch {
    throw new RealtimeSseError("authorization_adapter_unavailable");
  }
  if (
    decision?.kind === "deny" &&
    (decision.code === "forbidden" || decision.code === "unauthenticated")
  ) {
    throw new RealtimeSseError(decision.code);
  }
  if (
    decision?.kind !== "allow" ||
    typeof decision.binding_key !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/u.test(decision.binding_key)
  ) {
    throw new RealtimeSseError("forbidden");
  }
  try {
    if (!projectionScopesEqual(decision.scope, scope)) {
      throw new RealtimeSseError("forbidden");
    }
  } catch (error: unknown) {
    if (error instanceof RealtimeSseError) throw error;
    throw new RealtimeSseError("forbidden");
  }
  return Object.freeze({ binding_key: decision.binding_key });
}

function resolveLimits(
  value: RealtimeSseLimits | undefined,
): Readonly<ResolvedLimits> {
  const limits = {
    drain_timeout_ms: value?.drain_timeout_ms ?? SSE_DRAIN_TIMEOUT_MS,
    global_connections:
      value?.global_connections ?? SSE_GLOBAL_CONNECTION_LIMIT,
    heartbeat_ms: value?.heartbeat_ms ?? SSE_HEARTBEAT_MS,
    max_pending_scopes: value?.max_pending_scopes ?? SSE_MAX_PENDING_SCOPES,
    per_binding_scope_connections:
      value?.per_binding_scope_connections ??
      SSE_PER_BINDING_SCOPE_CONNECTION_LIMIT,
  };
  if (
    !positiveBounded(limits.drain_timeout_ms, 1, SSE_DRAIN_TIMEOUT_MS) ||
    !positiveBounded(
      limits.global_connections,
      1,
      SSE_GLOBAL_CONNECTION_LIMIT,
    ) ||
    !positiveBounded(limits.heartbeat_ms, 1, SSE_HEARTBEAT_MS) ||
    !positiveBounded(limits.max_pending_scopes, 1, SSE_MAX_PENDING_SCOPES) ||
    !positiveBounded(
      limits.per_binding_scope_connections,
      1,
      SSE_PER_BINDING_SCOPE_CONNECTION_LIMIT,
    )
  ) {
    throw new RealtimeSseError("realtime_capacity_exceeded");
  }
  return Object.freeze(limits);
}

async function writeWithin(
  transport: RealtimeSseTransport,
  chunk: string,
  timeoutMs: number,
): Promise<void> {
  let timeout: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      transport.write(chunk),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(
          () => reject(new Error("drain timeout")),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

function formatSse(invalidation: Readonly<ProjectionInvalidationV1>): string {
  return `id: ${invalidation.event_id}\nevent: projection-invalidation.v1\ndata: ${encodeProjectionInvalidationV1(invalidation)}\n\n`;
}

function positiveBounded(
  value: unknown,
  minimum: number,
  maximum: number,
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= minimum &&
    value <= maximum
  );
}
