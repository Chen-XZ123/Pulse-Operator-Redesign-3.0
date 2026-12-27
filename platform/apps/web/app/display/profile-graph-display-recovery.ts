"use client";

import {
  ApiClientError,
  getDisplayProfileGraphNetworking,
  getDisplaySessionProjection,
  type ApiClientOptions,
  type ProfileGraphDisplaySnapshot,
} from "@classroom-tool/api-client";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  createBrowserProjectionRecovery,
  createFetchProjectionRecoveryStream,
} from "../../lib/realtime/projection-recovery";

const injectedBaseUrl =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();
const clientOptions = injectedBaseUrl ? { baseUrl: injectedBaseUrl } : {};
const projection = "speed-networking.profile-graph.v1" as const;
const absenceVersion = 1;

export type ProfileGraphDisplayAuthority = {
  readonly courseReference: string;
  readonly generation: number;
  readonly grant: string;
  readonly sessionId: string;
};

type Projection =
  | { readonly kind: "absent" }
  | { readonly kind: "ready"; readonly value: ProfileGraphDisplaySnapshot };

export type ProfileGraphDisplayRecoveryResult =
  | { readonly kind: "absent" }
  | { readonly kind: "ready"; readonly snapshot: ProfileGraphDisplaySnapshot }
  | { readonly kind: "recovering" }
  | { readonly kind: "unauthorized" };

export function useProfileGraphDisplayRecovery({
  authority,
  onDenied,
  onStatus,
}: {
  readonly authority: ProfileGraphDisplayAuthority | undefined;
  readonly onDenied: () => void;
  readonly onStatus: (
    status: "clear" | "live" | "polling" | "recovering",
  ) => void;
}) {
  const recoveryRef = useRef<{ requestSnapshot: () => void } | null>(null);
  const requestSnapshot = useCallback(
    () => recoveryRef.current?.requestSnapshot(),
    [],
  );
  const scopeKey = authority
    ? `${authority.courseReference}\u0000${authority.sessionId}\u0000${authority.generation}`
    : "unauthorized";
  const [scoped, setScoped] = useState<{
    readonly scope: string;
    readonly result: ProfileGraphDisplayRecoveryResult;
  }>({
    scope: scopeKey,
    result: authority ? { kind: "recovering" } : { kind: "unauthorized" },
  });

  useEffect(() => {
    setScoped({
      scope: scopeKey,
      result: authority ? { kind: "recovering" } : { kind: "unauthorized" },
    });
    if (!authority?.courseReference) {
      onStatus("clear");
      return;
    }
    let disposed = false;
    const scope = {
      course_reference: authority.courseReference,
      projection,
      session_reference: authority.sessionId,
    } as const;
    const query = new URLSearchParams(scope);
    const base = (injectedBaseUrl ?? "/api").replace(/\/$/u, "");
    const recovery = createBrowserProjectionRecovery<Projection>({
      policy: { maximum_stream_failures: 1, polling_initial_ms: 2_000 },
      readSnapshot: async ({ signal }) => {
        try {
          const value = await getDisplayProfileGraphNetworking(
            authority.sessionId,
            authority.grant,
            bearerOptions(signal),
          );
          return {
            scope,
            value: { kind: "ready", value } as const,
            version: value.projection_version,
          };
        } catch (error) {
          if (isDenied(error)) throw { cause: error, code: "forbidden" };
          if (!isAbsent(error)) throw error;
          await getDisplaySessionProjection(
            authority.sessionId,
            authority.grant,
            bearerOptions(signal),
          );
          return {
            scope,
            value: { kind: "absent" } as const,
            version: absenceVersion,
          };
        }
      },
      scope,
      stream: () =>
        createFetchProjectionRecoveryStream({
          authorization: `Bearer ${authority.grant}`,
          url: `${base}/v1/realtime/projection-invalidations?${query.toString()}`,
        }),
      streamUrl: `${base}/v1/realtime/projection-invalidations?${query.toString()}`,
    });
    recoveryRef.current = recovery;
    const remove = recovery.subscribe((view) => {
      if (disposed) return;
      if (
        view.state === "unauthorized" ||
        view.failure?.code === "authorization_denied"
      ) {
        setScoped({ scope: scopeKey, result: { kind: "unauthorized" } });
        onDenied();
        return;
      }
      if (view.failure || view.state === "stale") {
        setScoped({ scope: scopeKey, result: { kind: "recovering" } });
        onStatus("recovering");
        return;
      }
      if (view.snapshot?.value.kind === "ready")
        setScoped({
          scope: scopeKey,
          result: { kind: "ready", snapshot: view.snapshot.value.value },
        });
      else if (view.snapshot?.value.kind === "absent")
        setScoped({ scope: scopeKey, result: { kind: "absent" } });
      if (view.state === "live" || view.state === "polling")
        onStatus(view.state);
      else onStatus("recovering");
    });
    recovery.start();
    const reconcile = window.setInterval(
      () => recovery.requestSnapshot(),
      5_000,
    );
    return () => {
      disposed = true;
      window.clearInterval(reconcile);
      remove();
      if (recoveryRef.current === recovery) recoveryRef.current = null;
      onStatus("clear");
      void recovery.close().catch(() => undefined);
    };
  }, [authority, onDenied, onStatus, scopeKey]);

  const result =
    scoped.scope === scopeKey
      ? scoped.result
      : authority
        ? ({ kind: "recovering" } as const)
        : ({ kind: "unauthorized" } as const);
  return { ...result, requestSnapshot };
}

function bearerOptions(signal: AbortSignal): ApiClientOptions {
  const transport = globalThis.fetch;
  return {
    ...clientOptions,
    signal,
    fetch: (input, init) => transport(input, { ...init, credentials: "omit" }),
  };
}

function isAbsent(error: unknown) {
  return (
    error instanceof ApiClientError &&
    error.status === 404 &&
    error.code === "resource_not_found"
  );
}

function isDenied(error: unknown) {
  return (
    error instanceof ApiClientError &&
    ["display_grant_expired", "forbidden"].includes(error.code ?? "")
  );
}
