import {
  decodeProjectionInvalidationV1,
  decodeProjectionScopeV1,
  projectionScopesEqual,
  type ProjectionScopeV1,
} from "@classroom-tool/realtime";
import type { StudentAssistantPolicy } from "@classroom-tool/api-client";

export type AssistantPolicyState<T extends StudentAssistantPolicy> =
  | { readonly kind: "unknown"; readonly generation: number }
  | {
      readonly kind: "allowed" | "paused";
      readonly generation: number;
      readonly snapshot: T;
    };

/** A browser cancellation handle, never a server authorization credential. */
export interface AssistantPolicyRequest {
  readonly generation: number;
  readonly policyVersion: number;
  readonly signal: AbortSignal;
}

export function validateAssistantPolicy<T extends StudentAssistantPolicy>(
  value: T,
): Readonly<ProjectionScopeV1> {
  if (
    value?.contract_version !== 1 ||
    !["allowed", "paused"].includes(value.status) ||
    !Number.isSafeInteger(value.policy_version) ||
    value.policy_version < 1 ||
    value.policy_version > 2_147_483_647 ||
    value.projection_version !== value.policy_version ||
    typeof value.observed_at !== "string" ||
    !Number.isFinite(Date.parse(value.observed_at))
  )
    throw new Error("assistant_policy_unavailable");
  const scope = decodeProjectionScopeV1(value.projection_scope);
  if (
    scope.projection !== "assistant-policy.v1" ||
    scope.session_reference !== null
  )
    throw new Error("assistant_policy_unavailable");
  return scope;
}

/**
 * Owns one mounted account/course/purpose context. Snapshots are hints for UI
 * cancellation only; the server rechecks authority at every consumer boundary.
 */
export class AssistantPolicyStateOwner<T extends StudentAssistantPolicy> {
  private state: AssistantPolicyState<T> = { kind: "unknown", generation: 0 };
  private readonly listeners = new Set<() => void>();
  private readonly requests = new Map<
    AssistantPolicyRequest,
    AbortController
  >();
  private scope: Readonly<ProjectionScopeV1> | undefined;
  private highestVersion = 0;
  private stopped = false;

  current = (): AssistantPolicyState<T> => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  accept(snapshot: T): void {
    if (this.stopped) return;
    try {
      const scope = validateAssistantPolicy(snapshot);
      if (this.scope && !projectionScopesEqual(scope, this.scope))
        throw new Error("assistant_policy_scope_changed");
      this.scope = scope;
      if (snapshot.policy_version < this.highestVersion)
        throw new Error("assistant_policy_stale");
      if (
        this.state.kind !== "unknown" &&
        this.state.snapshot.policy_version === snapshot.policy_version &&
        this.state.kind !== snapshot.status
      )
        throw new Error("assistant_policy_inconsistent");
      if (
        this.state.kind !== "unknown" &&
        (this.state.kind !== snapshot.status ||
          this.state.snapshot.policy_version !== snapshot.policy_version)
      )
        this.invalidate();
      this.highestVersion = snapshot.policy_version;
      this.state = {
        kind: snapshot.status,
        generation: this.state.generation,
        snapshot,
      };
      this.emit();
    } catch {
      this.invalidate();
    }
  }

  /** Advance immediately on a meaningful hint; no delayed REST can revive work. */
  observe(notice: unknown): void {
    if (this.stopped) return;
    try {
      const parsed = decodeProjectionInvalidationV1(notice);
      if (this.scope && !projectionScopesEqual(parsed.scope, this.scope))
        return;
      if (parsed.version <= this.highestVersion) return;
      this.highestVersion = parsed.version;
      this.invalidate();
    } catch {
      this.invalidate();
    }
  }

  invalidate(): void {
    for (const controller of this.requests.values()) controller.abort();
    this.requests.clear();
    this.state = {
      kind: "unknown",
      generation: this.state.generation + 1,
    };
    this.emit();
  }

  beginRequest(): AssistantPolicyRequest | undefined {
    if (this.stopped || this.state.kind !== "allowed") return undefined;
    const controller = new AbortController();
    const request = Object.freeze({
      generation: this.state.generation,
      policyVersion: this.state.snapshot.policy_version,
      signal: controller.signal,
    });
    this.requests.set(request, controller);
    return request;
  }

  isCurrent(request: AssistantPolicyRequest): boolean {
    return (
      !this.stopped &&
      this.requests.has(request) &&
      !request.signal.aborted &&
      this.state.kind === "allowed" &&
      request.generation === this.state.generation &&
      request.policyVersion === this.state.snapshot.policy_version
    );
  }

  finishRequest(request: AssistantPolicyRequest): void {
    this.requests.get(request)?.abort();
    this.requests.delete(request);
  }

  close(): void {
    this.stopped = true;
    this.invalidate();
    this.listeners.clear();
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}
