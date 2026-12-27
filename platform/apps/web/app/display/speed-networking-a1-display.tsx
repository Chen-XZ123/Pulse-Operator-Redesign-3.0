"use client";

import {
  ApiClientError,
  getDisplaySessionProjection,
  getDisplayTeacherA1SpeedNetworking,
  type ApiClientOptions,
  type TeacherA1DisplaySnapshot,
} from "@classroom-tool/api-client";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  canonicalUndirectedEdges,
  createStableOpaqueNodeAssignment,
  type StableOpaqueNodeAssignment,
} from "../_components/speed-networking-a1-graph";
import {
  createBrowserProjectionRecovery,
  createFetchProjectionRecoveryStream,
} from "../../lib/realtime/projection-recovery";
import styles from "./display.module.css";

const directedWaves = new Set(["H1", "H2", "V1", "V2"]);
const reconciliationMs = 5_000;
const authoritativeAbsenceVersion = Number.MAX_SAFE_INTEGER;
const injectedBaseUrl =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();
const clientOptions = injectedBaseUrl ? { baseUrl: injectedBaseUrl } : {};

type DisplayAuthority = {
  readonly courseReference: string;
  readonly generation: number;
  readonly grant: string;
  readonly sessionId: string;
};
type A1Projection =
  | { readonly kind: "absent" }
  | { readonly kind: "ready"; readonly value: TeacherA1DisplaySnapshot };
export type TeacherA1DisplayRecoveryResult =
  | { readonly kind: "absent" }
  | { readonly kind: "failed" }
  | { readonly kind: "ready"; readonly snapshot: TeacherA1DisplaySnapshot }
  | { readonly kind: "recovering" }
  | { readonly kind: "stale" }
  | { readonly kind: "unauthorized" };
type ScopedA1DisplayRecoveryResult = {
  readonly result: TeacherA1DisplayRecoveryResult;
  readonly scope: string;
};

export function useSpeedNetworkingA1DisplayRecovery({
  authority,
  onDenied,
  onStatus,
}: {
  readonly authority: DisplayAuthority | undefined;
  readonly onDenied: () => void;
  readonly onStatus: (
    status: "clear" | "live" | "polling" | "recovering",
  ) => void;
}): {
  readonly assignment: StableOpaqueNodeAssignment;
  readonly result: TeacherA1DisplayRecoveryResult;
} {
  const [attempt, setAttempt] = useState(0);
  const assignmentScope = authority
    ? `${authority.courseReference}\u0000${authority.sessionId}\u0000${authority.generation}`
    : "unauthorized";
  const [recoveryResult, setRecoveryResult] =
    useState<ScopedA1DisplayRecoveryResult>(() => ({
      result: authority ? { kind: "recovering" } : { kind: "unauthorized" },
      scope: assignmentScope,
    }));
  const assignment = useRef({
    scope: assignmentScope,
    value: createStableOpaqueNodeAssignment(),
  });
  if (assignment.current.scope !== assignmentScope)
    assignment.current = {
      scope: assignmentScope,
      value: createStableOpaqueNodeAssignment(),
    };

  useEffect(() => {
    const resetAssignment = () => {
      assignment.current = {
        scope: assignmentScope,
        value: createStableOpaqueNodeAssignment(),
      };
    };
    setRecoveryResult((current) =>
      current.scope === assignmentScope &&
      (current.result.kind === "absent" || current.result.kind === "ready")
        ? current
        : {
            result: authority
              ? { kind: "recovering" }
              : { kind: "unauthorized" },
            scope: assignmentScope,
          },
    );
    if (!authority?.courseReference) {
      onStatus("clear");
      return;
    }
    let disposed = false;
    let authoritativeAbsent = false;
    let pollingAdmission:
      | {
          readonly baseline: {
            readonly snapshot: object | undefined;
            readonly version: number | undefined;
          };
          confirmed: boolean;
        }
      | undefined;
    const resetPollingAdmission = () => {
      pollingAdmission = undefined;
    };
    const pollingSnapshotIsConfirmed = (
      snapshot: object | undefined,
      version: number | undefined,
    ) => {
      if (!pollingAdmission) {
        pollingAdmission = {
          baseline: { snapshot, version },
          confirmed: false,
        };
        return false;
      }
      // ProjectionRecoveryClient publishes a new snapshot wrapper only after
      // validating abort, scope, version and full-read epoch. Object identity,
      // rather than REST completion or a version increase, therefore admits a
      // same-version authoritative polling reread without crediting a
      // suppressed or aborted read.
      if (
        !pollingAdmission.confirmed &&
        snapshot !== undefined &&
        snapshot !== pollingAdmission.baseline.snapshot
      )
        pollingAdmission.confirmed = true;
      return pollingAdmission.confirmed;
    };
    onStatus("recovering");
    const scope = {
      course_reference: authority.courseReference,
      projection: "speed-networking.teacher-a1.v1",
      session_reference: authority.sessionId,
    } as const;
    const base = (injectedBaseUrl ?? "/api").replace(/\/$/u, "");
    const streamUrl = `${base}/v1/realtime/projection-invalidations?${new URLSearchParams(scope).toString()}`;
    const recovery = createBrowserProjectionRecovery<A1Projection>({
      policy: {
        maximum_stream_failures: 1,
        polling_initial_ms: 2_000,
      },
      readSnapshot: async ({ signal }) => {
        try {
          const value = await readAuthorizedProjection(authority, signal);
          return {
            scope,
            value,
            version:
              value.kind === "ready"
                ? value.value.projection_version
                : authoritativeAbsenceVersion,
          };
        } catch (error) {
          if (isGrantDenied(error)) throw { cause: error, code: "forbidden" };
          throw error;
        }
      },
      scope,
      stream: () =>
        createFetchProjectionRecoveryStream({
          authorization: `Bearer ${authority.grant}`,
          url: streamUrl,
        }),
      streamUrl,
    });
    const remove = recovery.subscribe((view) => {
      if (disposed) return;
      if (
        view.state === "unauthorized" ||
        view.failure?.code === "authorization_denied"
      ) {
        resetPollingAdmission();
        resetAssignment();
        setRecoveryResult({
          result: { kind: "unauthorized" },
          scope: assignmentScope,
        });
        onDenied();
        return;
      }
      if (view.failure) {
        resetPollingAdmission();
        resetAssignment();
        setRecoveryResult({
          result: { kind: "failed" },
          scope: assignmentScope,
        });
        onStatus("recovering");
        return;
      }
      if (view.state === "stale") {
        resetPollingAdmission();
        resetAssignment();
        setRecoveryResult({
          result: { kind: "stale" },
          scope: assignmentScope,
        });
        onStatus("recovering");
        return;
      }
      if (view.state === "connecting" || view.state === "recovering") {
        onStatus("recovering");
        return;
      }
      if (view.state === "polling" || view.state === "live") {
        if (view.snapshot) {
          authoritativeAbsent = view.snapshot.value.kind === "absent";
          if (authoritativeAbsent) resetAssignment();
          setRecoveryResult({
            result:
              view.snapshot.value.kind === "ready"
                ? {
                    kind: "ready",
                    snapshot: view.snapshot.value.value,
                  }
                : { kind: "absent" },
            scope: assignmentScope,
          });
        }
        if (view.state === "live") {
          resetPollingAdmission();
          onStatus("live");
        } else {
          onStatus(
            pollingSnapshotIsConfirmed(view.snapshot, view.snapshot?.version)
              ? "polling"
              : "recovering",
          );
        }
      }
    });
    recovery.start();
    const reconcile = window.setInterval(() => {
      if (!authoritativeAbsent) recovery.requestSnapshot();
    }, reconciliationMs);
    return () => {
      disposed = true;
      resetPollingAdmission();
      window.clearInterval(reconcile);
      remove();
      onStatus("clear");
      void recovery.close().catch(() => undefined);
    };
  }, [assignmentScope, attempt, authority, onDenied, onStatus]);

  const result =
    recoveryResult.scope === assignmentScope
      ? recoveryResult.result
      : authority
        ? { kind: "recovering" as const }
        : { kind: "unauthorized" as const };
  useEffect(() => {
    if (!authority || result.kind !== "absent") return;
    const handle = window.setInterval(
      () => setAttempt((current) => current + 1),
      reconciliationMs,
    );
    return () => window.clearInterval(handle);
  }, [authority, result.kind]);
  return { assignment: assignment.current.value, result };
}

async function readAuthorizedProjection(
  authority: DisplayAuthority,
  signal: AbortSignal,
): Promise<A1Projection> {
  try {
    const value = await getDisplayTeacherA1SpeedNetworking(
      authority.sessionId,
      authority.grant,
      displayBearerOptions(signal),
    );
    return { kind: "ready", value };
  } catch (error) {
    if (!isProjectionAbsent(error)) throw error;
    await getDisplaySessionProjection(
      authority.sessionId,
      authority.grant,
      displayBearerOptions(signal),
    );
    return { kind: "absent" };
  }
}

function displayBearerOptions(signal: AbortSignal): ApiClientOptions {
  const transport = globalThis.fetch;
  return {
    ...clientOptions,
    signal,
    fetch: (input, init) => transport(input, { ...init, credentials: "omit" }),
  };
}

function isProjectionAbsent(error: unknown): boolean {
  return (
    error instanceof ApiClientError &&
    error.status === 404 &&
    error.code === "resource_not_found"
  );
}

function isGrantDenied(error: unknown): boolean {
  return (
    error instanceof ApiClientError &&
    ["display_grant_expired", "forbidden"].includes(error.code ?? "")
  );
}

export function SpeedNetworkingA1Display({
  assignment,
  recovering,
  snapshot,
}: {
  readonly assignment: StableOpaqueNodeAssignment;
  readonly recovering: boolean;
  readonly snapshot: TeacherA1DisplaySnapshot;
}) {
  const previousEdges = useRef<ReadonlySet<string>>(new Set());
  const points = useMemo(
    () => assignment.assign(snapshot.nodes),
    [assignment, snapshot.nodes],
  );
  const edges = useMemo(
    () => canonicalUndirectedEdges(snapshot.nodes, snapshot.edges),
    [snapshot.edges, snapshot.nodes],
  );
  const positions = useMemo(
    () => new Map(points.map((point) => [point.nodeId, point])),
    [points],
  );
  const prior = previousEdges.current;
  previousEdges.current = new Set(edges.map(({ key }) => key));
  const phaseKind = directedWaves.has(snapshot.wave)
    ? "Directed grid / 定向网格"
    : snapshot.wave === "G2"
      ? "G2 checkpoint / G2 检查点"
      : snapshot.wave === "B1"
        ? "Cross-zone bridge / 跨区桥接"
        : snapshot.wave === "O1"
          ? "Guided open / 引导开放"
          : "Wrap / 收尾";

  return (
    <section
      aria-labelledby="teacher-a1-display-title"
      className={styles.a1Display}
      data-state={snapshot.state}
      data-wave={snapshot.wave}
    >
      <header className={styles.a1DisplayHeader}>
        <div className={styles.a1DisplayIdentity}>
          <p className={styles.productMark}>
            Speed Networking A1 / 快速社交 A1
          </p>
          <h1 id="teacher-a1-display-title">
            Connections growing together / 共同成长的连接
          </h1>
          <p className={styles.a1DisplayStatus} role="status">
            {recovering
              ? "Reconnecting — cached graph may be out of date. / 正在重新连接——缓存的连接图可能不是最新状态。"
              : snapshot.state === "paused"
                ? "Paused — the graph remains visible. / 已暂停——连接图保持可见。"
                : snapshot.state === "closed"
                  ? "Final confirmed graph / 最终已确认连接图"
                  : "Live confirmed graph / 实时已确认连接图"}
          </p>
        </div>
        <p className={styles.a1Wave}>
          <strong>{snapshot.wave}</strong>
          <span>{phaseKind}</span>
        </p>
      </header>

      <figure className={styles.a1Graph}>
        <svg
          aria-hidden="true"
          focusable="false"
          preserveAspectRatio="xMidYMid meet"
          viewBox="0 0 1000 560"
        >
          <rect
            className={styles.a1BlueZone}
            height="500"
            rx="24"
            width="430"
            x="30"
            y="30"
          />
          <rect
            className={styles.a1OrangeZone}
            height="500"
            rx="24"
            width="430"
            x="540"
            y="30"
          />
          <path
            className={styles.a1ZoneDivider}
            d="M500 40v480"
            vectorEffect="non-scaling-stroke"
          />
          <text className={styles.a1ZoneLabel} x="55" y="64">
            BLUE ZONE / 蓝区
          </text>
          <text className={styles.a1ZoneLabel} x="565" y="64">
            ORANGE ZONE / 橙区
          </text>
          <g className={styles.a1Edges}>
            {edges.map((edge) => {
              const source = positions.get(edge.source);
              const target = positions.get(edge.target);
              if (!source || !target) return null;
              return (
                <line
                  className={prior.has(edge.key) ? undefined : styles.a1NewEdge}
                  data-edge="confirmed"
                  key={edge.key}
                  vectorEffect="non-scaling-stroke"
                  x1={source.x}
                  x2={target.x}
                  y1={source.y}
                  y2={target.y}
                />
              );
            })}
          </g>
          <g className={styles.a1Nodes}>
            {points.map((point) => (
              <g
                data-node="anonymous"
                key={point.nodeId}
                transform={`translate(${point.x} ${point.y})`}
              >
                <circle r="13" vectorEffect="non-scaling-stroke" />
                <path d="M-5 0h10M0-5v10" vectorEffect="non-scaling-stroke" />
              </g>
            ))}
          </g>
        </svg>
        <figcaption>
          Anonymous confirmed connections only. Positions stay fixed as waves
          change. / 仅显示匿名的已确认连接；各轮次中位置保持固定。
        </figcaption>
      </figure>

      <dl className={styles.a1GraphFacts} aria-label="Graph text equivalent">
        <GraphFact
          label="Participants / 参与者"
          value={snapshot.aggregate.participant_count}
        />
        <GraphFact
          label="Confirmed connections / 已确认连接"
          value={snapshot.aggregate.edge_count}
        />
        <GraphFact
          label="Connected groups / 连通组"
          value={snapshot.aggregate.component_count}
        />
        <GraphFact
          label="Isolated participants / 暂无连接参与者"
          value={snapshot.aggregate.isolated_count}
        />
        <GraphFact
          label="Largest group / 最大连通组"
          suffix="%"
          value={snapshot.aggregate.largest_component_percentage}
        />
      </dl>
    </section>
  );
}

function GraphFact({
  label,
  suffix = "",
  value,
}: {
  readonly label: string;
  readonly suffix?: string;
  readonly value: number;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {value}
        {suffix}
      </dd>
    </div>
  );
}
