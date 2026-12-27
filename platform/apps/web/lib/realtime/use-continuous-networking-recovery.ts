"use client";

import { ApiClientError } from "@classroom-tool/api-client";
import type { ProjectionScopeV1 } from "@classroom-tool/realtime";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { createBrowserProjectionRecovery } from "./projection-recovery";

export type ContinuousRecoveryModel<T> =
  | { readonly kind: "loading"; readonly scopeKey: string }
  | { readonly kind: "absent"; readonly scopeKey: string }
  | { readonly kind: "ready"; readonly scopeKey: string; readonly snapshot: T }
  | { readonly kind: "stale"; readonly scopeKey: string }
  | { readonly kind: "unauthorized"; readonly scopeKey: string };

type Action<T> =
  | { readonly type: "scope"; readonly scopeKey: string }
  | { readonly type: "loading"; readonly scopeKey: string }
  | { readonly type: "absent"; readonly scopeKey: string }
  | { readonly type: "ready"; readonly scopeKey: string; readonly snapshot: T }
  | { readonly type: "stale"; readonly scopeKey: string }
  | { readonly type: "unauthorized"; readonly scopeKey: string };

type Projection<T> =
  | { readonly kind: "absent" }
  | { readonly kind: "ready"; readonly snapshot: T };

const projection = "speed-networking.continuous.v1" as const;
// Recovery snapshots require a positive version. Same-version authoritative
// REST reads still replace this absence when the first Activity is created.
const absenceVersion = 1;

function reduce<T>(
  state: ContinuousRecoveryModel<T>,
  action: Action<T>,
): ContinuousRecoveryModel<T> {
  if (action.type === "scope")
    return { kind: "loading", scopeKey: action.scopeKey };
  if (action.scopeKey !== state.scopeKey) return state;
  if (action.type === "ready")
    return {
      kind: "ready",
      scopeKey: action.scopeKey,
      snapshot: action.snapshot,
    };
  return { kind: action.type, scopeKey: action.scopeKey };
}

export function useContinuousNetworkingRecovery<
  T extends { readonly activity: { readonly projection_version: number } },
>({
  accountId,
  classSessionId,
  courseReference,
  readSnapshot,
}: {
  readonly accountId: string;
  readonly classSessionId: string;
  readonly courseReference: string;
  readonly readSnapshot: (signal: AbortSignal) => Promise<T>;
}) {
  const scopeKey = `${accountId}\u0000${courseReference}\u0000${classSessionId}`;
  const [generation, setGeneration] = useState(0);
  const recoveryKey = `${scopeKey}\u0000${generation}`;
  const activeKey = useRef(recoveryKey);
  const denied = useRef(false);
  const recoveryRef = useRef<{
    close: () => Promise<void>;
    requestSnapshot: () => void;
  } | null>(null);
  const [model, dispatch] = useReducer(reduce<T>, {
    kind: "loading",
    scopeKey,
  });
  activeKey.current = recoveryKey;

  const restart = useCallback(() => {
    denied.current = false;
    setGeneration((value) => value + 1);
  }, []);
  const requestSnapshot = useCallback(
    () => recoveryRef.current?.requestSnapshot(),
    [],
  );
  const deny = useCallback(() => {
    denied.current = true;
    dispatch({ type: "unauthorized", scopeKey });
    void recoveryRef.current?.close().catch(() => undefined);
  }, [scopeKey]);

  useEffect(() => dispatch({ type: "scope", scopeKey }), [scopeKey]);
  useEffect(() => {
    denied.current = false;
    if (!accountId || !classSessionId || !courseReference) {
      dispatch({ type: "unauthorized", scopeKey });
      return;
    }
    let disposed = false;
    dispatch({ type: "loading", scopeKey });
    const scope: Readonly<ProjectionScopeV1> = {
      course_reference: courseReference,
      projection,
      session_reference: classSessionId,
    };
    const base =
      process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() ?? "/api";
    const query = new URLSearchParams({
      course_reference: courseReference,
      projection,
      session_reference: classSessionId,
    });
    const recovery = createBrowserProjectionRecovery<Projection<T>>({
      readSnapshot: async ({ signal }) => {
        try {
          const snapshot = await readSnapshot(signal);
          return {
            scope,
            value: { kind: "ready", snapshot } as const,
            version: snapshot.activity.projection_version,
          };
        } catch (error) {
          if (
            error instanceof ApiClientError &&
            error.code === "resource_not_found"
          )
            return {
              scope,
              value: { kind: "absent" } as const,
              version: absenceVersion,
            };
          throw error;
        }
      },
      scope,
      streamUrl: `${base.replace(/\/$/u, "")}/v1/realtime/projection-invalidations?${query.toString()}`,
    });
    recoveryRef.current = recovery;
    const remove = recovery.subscribe((view) => {
      if (disposed || denied.current || activeKey.current !== recoveryKey)
        return;
      if (view.state === "unauthorized") {
        denied.current = true;
        dispatch({ type: "unauthorized", scopeKey });
      } else if (view.failure || view.state === "stale") {
        dispatch({ type: "stale", scopeKey });
      } else if (view.snapshot?.value.kind === "ready") {
        dispatch({
          type: "ready",
          scopeKey,
          snapshot: view.snapshot.value.snapshot,
        });
      } else if (view.snapshot?.value.kind === "absent") {
        dispatch({ type: "absent", scopeKey });
      }
    });
    recovery.start();
    const reconcile = window.setInterval(
      () => recovery.requestSnapshot(),
      5_000,
    );
    return () => {
      disposed = true;
      window.clearInterval(reconcile);
      if (recoveryRef.current === recovery) recoveryRef.current = null;
      remove();
      void recovery.close().catch(() => undefined);
    };
  }, [
    accountId,
    classSessionId,
    courseReference,
    readSnapshot,
    recoveryKey,
    scopeKey,
  ]);

  return {
    deny,
    requestSnapshot,
    restart,
    state:
      model.scopeKey === scopeKey
        ? model
        : ({ kind: "loading", scopeKey } as const),
  } as const;
}
