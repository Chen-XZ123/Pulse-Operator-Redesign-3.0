"use client";

import { ApiClientError } from "@classroom-tool/api-client";
import type { ProjectionScopeV1 } from "@classroom-tool/realtime";
import { useCallback, useEffect, useRef, useState } from "react";

import { createBrowserProjectionRecovery } from "./projection-recovery";

export type LivePollReadState<T> =
  | { readonly kind: "loading" | "absent" | "error" }
  | { readonly kind: "ready"; readonly value: T };

type Projection<T> =
  | { readonly kind: "absent" }
  | { readonly kind: "ready"; readonly value: T };

const AUTHORITATIVE_RECONCILIATION_MS = 5_000;

export function useLivePollRecovery<
  T extends {
    readonly activity_kind: "live_poll";
    readonly live_poll_instance_id?: string;
    readonly projection_version: number;
    readonly version: number;
  },
>({
  authorityReference,
  classSessionId,
  courseReference,
  readAuthority,
  readSnapshot,
  shareForAccount,
}: {
  readonly authorityReference: string;
  readonly classSessionId: string;
  readonly courseReference: string;
  readonly readAuthority: (signal: AbortSignal) => Promise<{
    readonly confirmsAbsent: boolean;
    readonly projectionVersion: number;
  }>;
  readonly readSnapshot: (signal: AbortSignal) => Promise<T>;
  readonly shareForAccount?: string;
}) {
  const scopeKey = `${authorityReference}\u0000${courseReference}\u0000${classSessionId}`;
  const [attempt, setAttempt] = useState(0);
  const recoveryKey = `${scopeKey}\u0000${attempt}`;
  const activeRecoveryKey = useRef(recoveryKey);
  const failedRecoveryKey = useRef<string | undefined>(undefined);
  const recoveryRef = useRef<{ requestSnapshot: () => void } | null>(null);
  activeRecoveryKey.current = recoveryKey;
  const [scopedState, setScopedState] = useState<{
    readonly scopeKey: string;
    readonly value: LivePollReadState<T>;
  }>({ scopeKey, value: { kind: "loading" } });

  const restart = useCallback(() => {
    failedRecoveryKey.current = undefined;
    setScopedState({ scopeKey, value: { kind: "loading" } });
    setAttempt((value) => value + 1);
  }, [scopeKey]);
  const failClosed = useCallback(() => {
    failedRecoveryKey.current = recoveryKey;
    setScopedState({ scopeKey, value: { kind: "error" } });
  }, [recoveryKey, scopeKey]);

  useEffect(() => {
    let disposed = false;
    if (failedRecoveryKey.current !== recoveryKey)
      failedRecoveryKey.current = undefined;
    setScopedState({ scopeKey, value: { kind: "loading" } });
    if (!courseReference) {
      setScopedState({ scopeKey, value: { kind: "error" } });
      return;
    }
    const scope: Readonly<ProjectionScopeV1> = {
      course_reference: courseReference,
      projection: "class-session.v1",
      session_reference: classSessionId,
    };
    const query = new URLSearchParams({
      course_reference: courseReference,
      projection: "class-session.v1",
      session_reference: classSessionId,
    });
    const base =
      process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() ?? "/api";
    const recovery = createBrowserProjectionRecovery<Projection<T>>({
      shareForAccount,
      readSnapshot: async ({ signal }) => {
        const authority = await readAuthority(signal);
        try {
          const value = await readSnapshot(signal);
          return {
            scope,
            value: { kind: "ready", value } as const,
            version: authority.projectionVersion,
          };
        } catch (error) {
          if (
            error instanceof ApiClientError &&
            error.code === "resource_not_found" &&
            authority.confirmsAbsent
          ) {
            return {
              scope,
              value: { kind: "absent" } as const,
              version: authority.projectionVersion,
            };
          }
          throw error;
        }
      },
      scope,
      streamUrl: `${base.replace(/\/$/u, "")}/v1/realtime/projection-invalidations?${query.toString()}`,
    });
    recoveryRef.current = recovery;
    const remove = recovery.subscribe((view) => {
      if (
        disposed ||
        activeRecoveryKey.current !== recoveryKey ||
        failedRecoveryKey.current === recoveryKey
      )
        return;
      if (
        view.failure ||
        view.state === "stale" ||
        view.state === "unauthorized"
      ) {
        setScopedState({ scopeKey, value: { kind: "error" } });
        return;
      }
      const value = view.snapshot?.value;
      if (value?.kind === "ready")
        setScopedState({
          scopeKey,
          value: { kind: "ready", value: value.value },
        });
      if (value?.kind === "absent")
        setScopedState({ scopeKey, value: { kind: "absent" } });
    });
    recovery.start();
    return () => {
      disposed = true;
      if (recoveryRef.current === recovery) recoveryRef.current = null;
      remove();
      void recovery.close().catch(() => undefined);
    };
  }, [
    attempt,
    classSessionId,
    courseReference,
    readAuthority,
    readSnapshot,
    recoveryKey,
    scopeKey,
    shareForAccount,
  ]);

  const state =
    scopedState.scopeKey === scopeKey
      ? scopedState.value
      : ({ kind: "loading" } as const);

  useEffect(() => {
    if (state.kind !== "absent" && state.kind !== "ready") return;
    const recovery = recoveryRef.current;
    if (!recovery) return;
    // An authorized SSE connection is a best-effort hint channel, not proof
    // that no invalidation was lost. ProjectionRecoveryClient coalesces a tick
    // with any in-flight read, so this bounded REST cadence cannot pile up.
    const handle = window.setInterval(
      () => recovery.requestSnapshot(),
      AUTHORITATIVE_RECONCILIATION_MS,
    );
    return () => window.clearInterval(handle);
  }, [recoveryKey, state.kind]);

  return { failClosed, restart, state } as const;
}
