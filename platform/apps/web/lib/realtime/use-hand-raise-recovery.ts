"use client";

import type { ProjectionScopeV1 } from "@classroom-tool/realtime";
import { useCallback, useEffect, useRef, useState } from "react";

import { createBrowserProjectionRecovery } from "./projection-recovery";

export type HandRaiseReadState<T> =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly value: T }
  | { readonly kind: "error" };

const AUTHORITATIVE_RECONCILIATION_MS = 5_000;

export function useHandRaiseRecovery<
  T extends { readonly projection_version: number },
>({
  authorityReference,
  classSessionId,
  courseReference,
  readSnapshot,
}: {
  readonly authorityReference: string;
  readonly classSessionId: string;
  readonly courseReference: string;
  readonly readSnapshot: (signal: AbortSignal) => Promise<T>;
}) {
  const scopeKey = `${authorityReference}\u0000${courseReference}\u0000${classSessionId}`;
  const [attempt, setAttempt] = useState(0);
  const recoveryKey = `${scopeKey}\u0000${attempt}`;
  const activeRecoveryKey = useRef(recoveryKey);
  const recoveryRef = useRef<{ requestSnapshot: () => void } | null>(null);
  activeRecoveryKey.current = recoveryKey;
  const [scoped, setScoped] = useState<{
    readonly scopeKey: string;
    readonly state: HandRaiseReadState<T>;
  }>({ scopeKey, state: { kind: "loading" } });

  const restart = useCallback(() => {
    setScoped({ scopeKey, state: { kind: "loading" } });
    setAttempt((value) => value + 1);
  }, [scopeKey]);

  useEffect(() => {
    let disposed = false;
    setScoped({ scopeKey, state: { kind: "loading" } });
    if (!courseReference) {
      setScoped({ scopeKey, state: { kind: "error" } });
      return;
    }
    const scope: Readonly<ProjectionScopeV1> = {
      course_reference: courseReference,
      projection: "hand-raise.v1",
      session_reference: classSessionId,
    };
    const query = new URLSearchParams({
      course_reference: courseReference,
      projection: "hand-raise.v1",
      session_reference: classSessionId,
    });
    const base =
      process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() ?? "/api";
    const recovery = createBrowserProjectionRecovery<T>({
      readSnapshot: async ({ signal }) => {
        const value = await readSnapshot(signal);
        return {
          scope,
          value,
          version: Math.max(1, value.projection_version),
        };
      },
      scope,
      streamUrl: `${base.replace(/\/$/u, "")}/v1/realtime/projection-invalidations?${query.toString()}`,
    });
    recoveryRef.current = recovery;
    const remove = recovery.subscribe((view) => {
      if (
        disposed ||
        activeRecoveryKey.current !== recoveryKey
      )
        return;
      if (
        view.failure ||
        view.state === "stale" ||
        view.state === "unauthorized"
      ) {
        setScoped({ scopeKey, state: { kind: "error" } });
      } else if (view.snapshot) {
        setScoped({
          scopeKey,
          state: { kind: "ready", value: view.snapshot.value },
        });
      }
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
    readSnapshot,
    recoveryKey,
    scopeKey,
  ]);

  const state: HandRaiseReadState<T> =
    scoped.scopeKey === scopeKey ? scoped.state : { kind: "loading" };

  useEffect(() => {
    if (state.kind !== "ready") return;
    const recovery = recoveryRef.current;
    if (!recovery) return;
    // A silent healthy stream may have dropped a best-effort invalidation.
    // The recovery client coalesces ticks with in-flight reads.
    const handle = window.setInterval(
      () => recovery.requestSnapshot(),
      AUTHORITATIVE_RECONCILIATION_MS,
    );
    return () => window.clearInterval(handle);
  }, [recoveryKey, state.kind]);

  return { restart, state } as const;
}
