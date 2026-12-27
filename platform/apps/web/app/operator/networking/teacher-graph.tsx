"use client";
import "@xyflow/react/dist/style.css";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Handle,
  Position,
  useReactFlow,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCenter,
  forceCollide,
  type SimulationNodeDatum,
} from "d3-force";
import { useMemo, useState } from "react";
import type { NetworkingTeacherGraph } from "@classroom-tool/api-client/networking-teacher";
import { Button } from "../../_components/ui";
import styles from "./networking.module.css";
type PersonNode = Node<
  { name: string; number: string; select: () => void; active: boolean },
  "person"
>;
function Person({ data }: NodeProps<PersonNode>) {
  return (
    <div className={styles.personNode}>
      <Handle
        type="target"
        position={Position.Top}
        className={styles.handle}
        isConnectable={false}
      />
      <button
        className={`${styles.person} nodrag nopan`}
        aria-label={`${data.name} ${data.number}`}
        aria-pressed={data.active}
        onClick={data.select}
      >
        <span aria-hidden="true">{Array.from(data.name).at(-1)}</span>
        <small>{data.name}</small>
      </button>
      <Handle
        type="source"
        position={Position.Top}
        className={styles.handle}
        isConnectable={false}
      />
    </div>
  );
}
const nodeTypes = { person: Person };
interface Point extends SimulationNodeDatum {
  id: string;
  x: number;
  y: number;
}
export function TeacherGraph({
  graph,
  zh,
}: {
  graph: NetworkingTeacherGraph;
  zh: boolean;
}) {
  return (
    <ReactFlowProvider>
      <Canvas graph={graph} zh={zh} />
    </ReactFlowProvider>
  );
}
function Canvas({ graph, zh }: { graph: NetworkingTeacherGraph; zh: boolean }) {
  const [selected, setSelected] = useState<string>();
  const flow = useReactFlow();
  const positions = useMemo(() => {
    const points: Point[] = [...graph.nodes]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((p, i) => ({
        id: p.id,
        x: Math.cos(i * 2.39996) * Math.sqrt(i + 1) * 60,
        y: Math.sin(i * 2.39996) * Math.sqrt(i + 1) * 60,
      }));
    const links = graph.edges.map((e) => ({
      source: e.source,
      target: e.target,
    }));
    const sim = forceSimulation(points)
      .stop()
      .force(
        "link",
        forceLink<Point, (typeof links)[number]>(links)
          .id((p) => p.id)
          .distance(150),
      )
      .force("charge", forceManyBody().strength(-500))
      .force("center", forceCenter(0, 0))
      .force("collide", forceCollide(65));
    sim.tick(180);
    sim.stop();
    return new Map(points.map((p) => [p.id, { x: p.x, y: p.y }]));
  }, [graph]);
  const person = graph.nodes.find((p) => p.id === selected);
  const peers = graph.edges.filter(
    (e) => e.source === selected || e.target === selected,
  );
  const connected = new Set(peers.flatMap((e) => [e.source, e.target]));
  const nodes: PersonNode[] = graph.nodes.map((p) => ({
    id: p.id,
    type: "person",
    position: positions.get(p.id)!,
    origin: [0.5, 0.5],
    data: {
      name: p.name,
      number: p.studentNumber,
      active: p.id === selected,
      select: () => setSelected(p.id),
    },
    style: { opacity: !selected || connected.has(p.id) ? 1 : 0.3 },
    draggable: false,
  }));
  return (
    <>
      <div className={styles.graphLayout}>
        <div>
          <div
            className={styles.canvas}
            aria-label={zh ? "当前连接图" : "Current connections graph"}
          >
            <ReactFlow
              nodes={nodes}
              edges={graph.edges.map((e) => ({
                ...e,
                type: "straight",
                style: {
                  stroke:
                    connected.has(e.source) && connected.has(e.target)
                      ? "#0d00b2"
                      : "#a6acc8",
                },
              }))}
              nodeTypes={nodeTypes}
              fitView
              minZoom={0.05}
              maxZoom={2.5}
              nodesConnectable={false}
              nodesFocusable={false}
              edgesFocusable={false}
              proOptions={{ hideAttribution: true }}
            >
              <Background />
            </ReactFlow>
          </div>
          <div className={styles.tools}>
            <Button
              variant="secondary"
              onClick={() => void flow.zoomOut({ duration: 0 })}
              aria-label={zh ? "缩小连接图" : "Zoom out"}
            >
              −
            </Button>
            <Button
              variant="secondary"
              onClick={() => void flow.fitView({ duration: 0, padding: 0.18 })}
            >
              {zh ? "适配视图" : "Fit view"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => void flow.zoomIn({ duration: 0 })}
              aria-label={zh ? "放大连接图" : "Zoom in"}
            >
              ＋
            </Button>
            <Button variant="secondary" onClick={() => setSelected(undefined)}>
              {zh ? "取消选择" : "Clear selection"}
            </Button>
          </div>
        </div>
        <aside className={styles.personDetail} aria-live="polite">
          {person ? (
            <>
              <h3>{person.name}</h3>
              <p>{person.studentNumber}</p>
              <p>
                {person.accountState !== "active"
                  ? zh
                    ? "账号已停用"
                    : "Account inactive"
                  : person.identityStatus !== "current"
                    ? zh
                      ? "最近参与时的身份"
                      : "Last participation identity"
                    : zh
                      ? "当前名单身份"
                      : "Current roster identity"}
              </p>
              <h4>
                {zh ? "此图中的直接连接" : "Direct connections in this graph"} ·{" "}
                {peers.length}
              </h4>
              <ul>
                {peers.map((e) => {
                  const other = graph.nodes.find(
                    (p) =>
                      p.id === (e.source === selected ? e.target : e.source),
                  )!;
                  return (
                    <li key={e.id}>
                      <button onClick={() => setSelected(other.id)}>
                        {other.name} · {other.studentNumber}
                      </button>
                      <small>
                        {new Date(e.establishedAt).toLocaleString(
                          zh ? "zh-CN" : "en-GB",
                          { timeZone: "Asia/Shanghai" },
                        )}
                      </small>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <>
              <h3>{zh ? "查看连接情况" : "Inspect connections"}</h3>
              <p>
                {zh
                  ? "选择图中的同学，或使用下方身份列表。"
                  : "Select a person in the graph or in the list below."}
              </p>
            </>
          )}
        </aside>
      </div>
      <details className={styles.identityList}>
        <summary>
          {zh
            ? "身份与当前连接列表（键盘可用）"
            : "People and current connections (keyboard accessible)"}
        </summary>
        <ul>
          {graph.nodes.map((p) => (
            <li key={p.id}>
              <button
                onClick={() => setSelected(p.id)}
                aria-pressed={selected === p.id}
              >
                {p.name} · {p.studentNumber}
              </button>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}
