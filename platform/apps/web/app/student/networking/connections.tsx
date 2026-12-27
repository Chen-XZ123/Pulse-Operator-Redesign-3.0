"use client";
import { useEffect, useRef, useState } from "react";
import type { NetworkingGraph } from "@classroom-tool/api-client/networking-student";
import { PersonalConnectionGraph } from "../../_components/personal-connection-graph/personal-connection-graph";
import {
  networkingError,
  type NetworkingState,
  type Snapshot,
} from "./use-networking";
import { PersonDetails } from "./discover";
import s from "./networking.module.css";
export function Connections({
  state,
  data,
}: {
  state: NetworkingState;
  data: Snapshot;
}) {
  const [graph, setGraph] = useState<NetworkingGraph>();
  const [expanded, setExpanded] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  async function load(ids: string[]) {
    const ticket = ++generation.current;
    setLoading(true);
    setError("");
    setExpanded([]);
    setGraph(undefined);
    try {
      // A single friend is fetched on demand; an all projection preserves shared nodes and source edges for multiple expanded groups.
      const value = await state.read<NetworkingGraph>(
        ids.length === 1
          ? `/graph?expand=${encodeURIComponent(ids[0]!)}`
          : ids.length
            ? "/graph?expand=all"
            : "/graph",
      );
      if (ticket === generation.current && state.live()) {
        setGraph(value);
        setExpanded(ids);
        setSelected((previous) =>
          value.nodes.some((n) => n.id === previous) ? previous : null,
        );
      }
    } catch (e) {
      if (ticket === generation.current && state.live())
        setError(networkingError(e));
    } finally {
      if (ticket === generation.current) setLoading(false);
    }
  }
  useEffect(() => {
    void load([]);
    return () => {
      generation.current++;
    };
  }, [state.read, state.live]);
  const edge = graph?.edges.find(
    (e) =>
      e.kind === "second_degree" &&
      e.target === selected &&
      expanded.includes(e.source),
  );
  return (
    <div className={s.connections}>
      <div>
        {graph ? (
          <PersonalConnectionGraph
            view={graph}
            expandedIds={expanded}
            onExpansionChange={(ids) => {
              void load(ids);
            }}
            selectedId={selected}
            onSelectionChange={setSelected}
            expansionLoading={loading}
            expansionError={error}
          />
        ) : (
          <div className={s.card}>
            {loading ? (
              <p role="status">正在读取连接图…</p>
            ) : (
              <>
                <p role="alert">{error}</p>
                <button onClick={() => void load([])}>重试连接图</button>
              </>
            )}
          </div>
        )}
        {selected &&
          edge?.sourceId &&
          !data.connections.some((c) => c.accountId === selected) && (
            <PersonDetails
              key={edge.sourceId}
              state={state}
              id={selected}
              sourceId={edge.sourceId}
              channel="second_degree"
              onClose={() => setSelected(null)}
            />
          )}
      </div>
      <section>
        <h2>已认识的同学</h2>
        <p>已交换的微信仅双方可见。</p>
        {!data.connections.length && (
          <div className={s.card}>
            还没有连接。去发现同学，发出第一份认识邀请。
          </div>
        )}
        {data.connections.map((c) => (
          <article
            key={c.connectionId}
            className={`${s.card} ${selected === c.accountId ? s.selected : ""}`}
          >
            <h3>
              <button onClick={() => setSelected(c.accountId)}>
                {c.realName}
              </button>
            </h3>
            <p>
              {c.studentNumber} ·{" "}
              {c.identityStatus === "current"
                ? "当前名单身份"
                : c.identityStatus === "conflict"
                  ? "身份待核对"
                  : "历史参与身份"}
            </p>
            <p>{c.introduction}</p>
            <div className={s.tags}>
              {c.interests.map((i) => (
                <span className={s.tag} key={JSON.stringify(i)}>
                  {i.category} · {i.label}
                </span>
              ))}
            </div>
            <p>
              已授权微信：<span data-private="wechat">{c.wechat}</span>
            </p>
            <div className={s.actions}>
              <button
                disabled={state.busy || state.unknown}
                onClick={() => {
                  if (
                    window.confirm(
                      "解除连接？平台将停止展示双方已交换的微信，已复制到平台外的信息无法收回。",
                    )
                  )
                    void state.command({
                      op: "disconnect",
                      targetId: c.accountId,
                      connectionId: c.connectionId,
                    });
                }}
              >
                解除连接
              </button>
              <button
                disabled={state.busy || state.unknown}
                onClick={() => {
                  if (
                    window.confirm(
                      "屏蔽这位同学？将解除连接并使待处理邀请失效。",
                    )
                  )
                    void state.command({ op: "block", targetId: c.accountId });
                }}
              >
                屏蔽
              </button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
