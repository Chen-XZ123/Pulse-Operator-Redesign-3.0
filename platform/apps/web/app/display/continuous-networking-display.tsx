"use client";

import {
  ApiClientError,
  getDisplayContinuousSpeedNetworking,
  getDisplaySessionProjection,
  type ApiClientOptions,
  type ContinuousNetworkingDisplaySnapshot,
} from "@classroom-tool/api-client";
import { useEffect, useMemo, useState } from "react";

import { useI18n } from "../_components/i18n";
import {
  createBrowserProjectionRecovery,
  createFetchProjectionRecoveryStream,
} from "../../lib/realtime/projection-recovery";
import styles from "./display.module.css";

const injectedBaseUrl =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();
const clientOptions = injectedBaseUrl ? { baseUrl: injectedBaseUrl } : {};
const projection = "speed-networking.continuous.v1" as const;
// Recovery snapshots require a positive version; polling admits the first v1
// Activity even when no invalidation hint arrives.
const absenceVersion = 1;

type DisplayAuthority = {
  readonly courseReference: string;
  readonly generation: number;
  readonly grant: string;
  readonly sessionId: string;
};
type Projection =
  | { readonly kind: "absent" }
  | {
      readonly kind: "ready";
      readonly value: ContinuousNetworkingDisplaySnapshot;
    };
export type ContinuousDisplayRecoveryResult =
  | { readonly kind: "absent" }
  | {
      readonly kind: "ready";
      readonly snapshot: ContinuousNetworkingDisplaySnapshot;
    }
  | { readonly kind: "recovering" }
  | { readonly kind: "unauthorized" };

export function useContinuousNetworkingDisplayRecovery({
  authority,
  onDenied,
  onStatus,
}: {
  readonly authority: DisplayAuthority | undefined;
  readonly onDenied: () => void;
  readonly onStatus: (
    status: "clear" | "live" | "polling" | "recovering",
  ) => void;
}) {
  const scopeKey = authority
    ? `${authority.courseReference}\u0000${authority.sessionId}\u0000${authority.generation}`
    : "unauthorized";
  const [scoped, setScoped] = useState<{
    readonly scope: string;
    readonly result: ContinuousDisplayRecoveryResult;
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
          const value = await getDisplayContinuousSpeedNetworking(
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
      onStatus("clear");
      void recovery.close().catch(() => undefined);
    };
  }, [authority, onDenied, onStatus, scopeKey]);

  return scoped.scope === scopeKey
    ? scoped.result
    : authority
      ? ({ kind: "recovering" } as const)
      : ({ kind: "unauthorized" } as const);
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

export function ContinuousNetworkingDisplay({
  recovering,
  snapshot,
}: {
  readonly recovering: boolean;
  readonly snapshot: ContinuousNetworkingDisplaySnapshot;
}) {
  const { t } = useI18n();
  const points = useMemo(
    () =>
      snapshot.nodes.map(({ node_id }) => ({
        nodeId: node_id,
        ...pointFor(node_id),
      })),
    [snapshot.nodes],
  );
  const positions = useMemo(
    () => new Map(points.map((point) => [point.nodeId, point])),
    [points],
  );
  const edges = useMemo(
    () =>
      snapshot.edges
        .map((edge) => {
          const source =
            edge.source_node_id < edge.target_node_id
              ? edge.source_node_id
              : edge.target_node_id;
          const target =
            edge.source_node_id < edge.target_node_id
              ? edge.target_node_id
              : edge.source_node_id;
          return { key: `${source}:${target}`, source, target };
        })
        .sort((left, right) => left.key.localeCompare(right.key)),
    [snapshot.edges],
  );
  const stateMessage = recovering
    ? t("display.projection.networkRecovery")
    : snapshot.state === "paused"
      ? t("display.networking.continuous.paused")
      : snapshot.state === "ended"
        ? t("display.networking.continuous.ended")
        : t("display.projection.connected");

  return (
    <section
      className={styles.a1Display}
      data-state={snapshot.state}
      aria-labelledby="continuous-display-title"
    >
      <header className={styles.a1DisplayHeader}>
        <div className={styles.a1DisplayIdentity}>
          <p className={styles.productMark}>
            {t("display.networking.continuous.kicker")}
          </p>
          <h1 id="continuous-display-title">
            {t("display.networking.continuous.title")}
          </h1>
          <p className={styles.a1DisplayStatus} role="status">
            {stateMessage}
          </p>
        </div>
      </header>
      <figure className={styles.a1Graph}>
        <svg
          aria-hidden="true"
          focusable="false"
          preserveAspectRatio="xMidYMid meet"
          viewBox="0 0 1000 560"
        >
          <rect
            className={styles.continuousGraphSurface}
            height="520"
            rx="28"
            width="960"
            x="20"
            y="20"
          />
          <g className={styles.a1Edges}>
            {edges.map((edge) => {
              const source = positions.get(edge.source);
              const target = positions.get(edge.target);
              return source && target ? (
                <line
                  data-edge="anonymous"
                  key={edge.key}
                  vectorEffect="non-scaling-stroke"
                  x1={source.x}
                  x2={target.x}
                  y1={source.y}
                  y2={target.y}
                />
              ) : null;
            })}
          </g>
          <g className={styles.a1Nodes}>
            {points.map((point) => (
              <circle
                data-node="anonymous"
                key={point.nodeId}
                cx={point.x}
                cy={point.y}
                r="13"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
        </svg>
        <figcaption>{t("display.networking.continuous.intro")}</figcaption>
      </figure>
      <dl className={styles.continuousGraphFacts}>
        <GraphFact
          label={t("display.networking.continuous.participants")}
          value={snapshot.aggregate.participant_count}
        />
        <GraphFact
          label={t("display.networking.continuous.connections")}
          value={snapshot.aggregate.connection_count}
        />
      </dl>
    </section>
  );
}

function pointFor(id: string) {
  let hash = 2166136261;
  for (const character of id) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  const angle = ((hash >>> 0) / 0xffffffff) * Math.PI * 2;
  const ring = 150 + (((hash >>> 8) & 0xff) / 255) * 80;
  return { x: 500 + Math.cos(angle) * ring, y: 280 + Math.sin(angle) * ring };
}

function GraphFact({
  label,
  value,
}: {
  readonly label: string;
  readonly value: number;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
