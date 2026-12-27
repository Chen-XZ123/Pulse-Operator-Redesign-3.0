import type { ProjectionScopeV1 } from "./projection-invalidation.ts";

export type RealtimeAuthorizationDenyCode = "forbidden" | "unauthenticated";

export interface RealtimeAuthorizationAllow {
  readonly binding_key: string;
  readonly kind: "allow";
  readonly scope: Readonly<ProjectionScopeV1>;
}

export interface RealtimeAuthorizationDeny {
  readonly code: RealtimeAuthorizationDenyCode;
  readonly kind: "deny";
}

export type RealtimeAuthorizationDecision =
  | Readonly<RealtimeAuthorizationAllow>
  | Readonly<RealtimeAuthorizationDeny>;

export interface RealtimeAuthorizationPort<CredentialContext> {
  readonly authorize: (
    request: Readonly<{
      credentialContext: CredentialContext;
      scope: Readonly<ProjectionScopeV1>;
    }>,
  ) => Promise<RealtimeAuthorizationDecision>;
}
