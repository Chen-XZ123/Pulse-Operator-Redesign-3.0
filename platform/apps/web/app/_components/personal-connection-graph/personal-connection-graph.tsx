"use client";

import "@xyflow/react/dist/style.css";
import {
  Background,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  allGroupsExpanded,
  normalizeConnections,
  toggleAllGroups,
  validExpanded,
  visibleConnections,
  type PersonalConnectionView,
} from "./model";
import { layoutConnections, PERSON_SIZE } from "./layout";
import "./personal-connection-graph.css";

export interface PersonalConnectionGraphProps {
  readonly view: PersonalConnectionView;
  readonly expandedIds?: readonly string[];
  readonly onExpansionChange?: (ids: string[]) => void;
  readonly expansionLoading?: boolean;
  readonly expansionError?: string;
  /** undefined = internal selection; null = controlled empty selection. */
  readonly selectedId?: string | null | undefined;
  /** Click/keyboard selection, or null when selection disappears from the visible input. */
  readonly onSelectionChange?: (id: string | null) => void;
}

type PersonNode = Node<
  {
    name: string;
    role: string;
    selected: boolean;
    expanded: boolean | undefined;
    select: () => void;
  },
  "person"
>;

function Person({ data }: NodeProps<PersonNode>) {
  return (
    <>
      <Handle
        isConnectable={false}
        type="target"
        position={Position.Top}
        className="personalConnections__handle"
      />
      <button
        type="button"
        className="personalConnections__person nodrag nopan"
        aria-label={`${data.name}，${data.role}`}
        aria-pressed={data.selected}
        aria-expanded={data.expanded}
        onClick={data.select}
      >
        <span className="personalConnections__initial" aria-hidden="true">
          {Array.from(data.name)[0] || "·"}
        </span>
        <span className="personalConnections__name">{data.name}</span>
        <span className="personalConnections__role">{data.role}</span>
      </button>
      <Handle
        isConnectable={false}
        type="source"
        position={Position.Bottom}
        className="personalConnections__handle"
      />
    </>
  );
}
const nodeTypes = { person: Person };

export function PersonalConnectionGraph(props: PersonalConnectionGraphProps) {
  const owner = props.view.self?.id ?? null;
  const previousOwner = useRef(owner);
  useEffect(() => {
    if (previousOwner.current !== owner) {
      previousOwner.current = owner;
      props.onSelectionChange?.(null);
    }
  }, [owner, props.onSelectionChange]);
  return (
    <ReactFlowProvider key={JSON.stringify(owner)}>
      <ConnectionCanvas {...props} />
    </ReactFlowProvider>
  );
}

function ConnectionCanvas({
  view,
  selectedId,
  onSelectionChange,
  expandedIds,
  onExpansionChange,
  expansionLoading,
  expansionError,
}: PersonalConnectionGraphProps) {
  const heading = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const model = useMemo(() => normalizeConnections(view), [view]);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [internalSelection, setInternalSelection] = useState<string | null>(
    null,
  );
  const requested = expandedIds ?? expanded;
  const activeGroups = validExpanded(model, requested);
  const allExpanded = onExpansionChange
    ? model.directIds.size > 0 &&
      [...model.directIds].every((id) => requested.includes(id))
    : allGroupsExpanded(model, activeGroups);
  const visible = visibleConnections(model, activeGroups);
  const candidateSelection =
    selectedId === undefined ? internalSelection : selectedId;
  const selection = visible.people.some(
    (person) => person.id === candidateSelection,
  )
    ? candidateSelection
    : null;
  const clearedSelection = useRef<string | null>(null);
  const { fitView, zoomIn, zoomOut } = useReactFlow();
  // Stable primitive key prevents new-but-equivalent snapshots from rerunning the simulation.
  const layoutKey = JSON.stringify([
    model.selfId,
    [...model.directIds].sort(),
    [...model.people.keys()].sort(),
  ]);
  const layoutCache = useRef<{
    key: string;
    positions: ReturnType<typeof layoutConnections>;
  } | null>(null);
  if (layoutCache.current?.key !== layoutKey)
    layoutCache.current = {
      key: layoutKey,
      positions: layoutConnections(model),
    };
  const positions = layoutCache.current.positions;

  useEffect(() => {
    setExpanded((previous) => {
      const next = validExpanded(model, previous);
      return JSON.stringify(previous) === JSON.stringify(next)
        ? previous
        : next;
    });
  }, [model]);
  useEffect(() => {
    if (candidateSelection !== null && selection === null) {
      setInternalSelection(null);
      if (clearedSelection.current !== candidateSelection) {
        clearedSelection.current = candidateSelection;
        onSelectionChange?.(null);
      }
    } else clearedSelection.current = null;
  }, [candidateSelection, selection, onSelectionChange]);

  const select = (id: string) => {
    setInternalSelection(id);
    onSelectionChange?.(id);
    if (onExpansionChange && model.directIds.has(id)) {
      onExpansionChange(
        requested.includes(id)
          ? requested.filter((value) => value !== id)
          : [...requested, id],
      );
    } else if (model.groups.has(id))
      setExpanded((previous) =>
        previous.includes(id)
          ? previous.filter((value) => value !== id)
          : [...previous, id],
      );
  };
  const role = (id: string) =>
    id === model.selfId
      ? "本人"
      : model.directIds.has(id)
        ? "直接联系人"
        : "二级联系人";
  const nodes: PersonNode[] = visible.people.map((person) => ({
    id: person.id,
    type: "person",
    position: positions.get(person.id)!,
    width: PERSON_SIZE,
    height: PERSON_SIZE,
    initialWidth: PERSON_SIZE,
    initialHeight: PERSON_SIZE,
    focusable: false,
    draggable: false,
    selectable: false,
    data: {
      name: person.name,
      role: role(person.id),
      selected: selection === person.id,
      expanded: (
        onExpansionChange
          ? model.directIds.has(person.id)
          : model.groups.has(person.id)
      )
        ? activeGroups.includes(person.id)
        : undefined,
      select: () => select(person.id),
    },
  }));
  const visibleKey = JSON.stringify(visible.people.map((person) => person.id));
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        void fitView({ padding: 0.25, duration: 0, maxZoom: 1 });
      });
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [fitView, model.selfId]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      void fitView({ padding: 0.25, duration: 0, maxZoom: 1 });
    });
    return () => cancelAnimationFrame(frame);
  }, [visibleKey, layoutKey, fitView]);

  return (
    <section
      className="personalConnections"
      aria-labelledby={heading}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setInternalSelection(null);
          onSelectionChange?.(null);
        }
      }}
    >
      <header className="personalConnections__header">
        <div>
          <h2 id={heading}>我的连接图</h2>
          <p>点选直接联系人，展开或收起其二级关系。</p>
        </div>
        <button
          type="button"
          disabled={
            expansionLoading ||
            (onExpansionChange
              ? model.directIds.size === 0
              : model.groups.size === 0)
          }
          onClick={() =>
            onExpansionChange
              ? onExpansionChange(allExpanded ? [] : [...model.directIds])
              : setExpanded(toggleAllGroups(model, activeGroups))
          }
        >
          {allExpanded ? "收起二级关系" : "一键展开二级关系"}
        </button>
      </header>
      <p className="personalConnections__summary" aria-live="polite">
        {model.directIds.size} 位直接联系人 · 当前显示 {visible.people.length}{" "}
        人
      </p>
      {expansionLoading && <p role="status">正在读取允许展示的关系…</p>}
      {expansionError && <p role="alert">{expansionError}</p>}
      {onExpansionChange &&
        requested.length > 0 &&
        activeGroups.length === 0 &&
        !expansionLoading &&
        !expansionError && <p>当前展开的联系人没有可展示的二级关系。</p>}
      {!onExpansionChange && model.groups.size === 0 && (
        <p>暂无可展开的二级关系。</p>
      )}
      {model.selfId === null ? (
        <p className="personalConnections__empty">暂无连接图数据。</p>
      ) : (
        <>
          {model.directIds.size === 0 && (
            <p>还没有直接联系人，图中仅显示本人。</p>
          )}
          <div
            className="personalConnections__tools"
            role="group"
            aria-label="图形控制"
          >
            <button type="button" onClick={() => void zoomIn({ duration: 0 })}>
              放大
            </button>
            <button type="button" onClick={() => void zoomOut({ duration: 0 })}>
              缩小
            </button>
            <button
              type="button"
              onClick={() =>
                void fitView({ padding: 0.25, duration: 0, maxZoom: 1 })
              }
            >
              适配视图
            </button>
          </div>
          <div
            ref={viewport}
            className="personalConnections__viewport"
            aria-label="个人连接图"
          >
            <ReactFlow
              nodes={nodes}
              edges={visible.edges.map((edge) => ({
                ...edge,
                type: "straight",
              }))}
              nodeTypes={nodeTypes}
              fitView
              fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
              minZoom={0.02}
              maxZoom={2}
              nodesDraggable={false}
              nodesConnectable={false}
              nodesFocusable={false}
              edgesFocusable={false}
              elementsSelectable={false}
              deleteKeyCode={null}
              selectionOnDrag={false}
              preventScrolling={false}
            >
              <Background gap={24} />
            </ReactFlow>
          </div>
          <details className="personalConnections__list" open>
            <summary>联系人列表（{visible.people.length} 人）</summary>
            <ul>
              {visible.people.map((person) => {
                const sources = activeGroups
                  .filter((id) => model.groups.get(id)?.includes(person.id))
                  .map((id) => model.people.get(id)!.name);
                return (
                  <li key={person.id}>
                    <button
                      type="button"
                      aria-pressed={selection === person.id}
                      aria-expanded={
                        model.groups.has(person.id)
                          ? activeGroups.includes(person.id)
                          : undefined
                      }
                      onClick={() => select(person.id)}
                    >
                      {person.name} · {role(person.id)}
                    </button>
                    {model.groups.has(person.id) && (
                      <span>
                        {activeGroups.includes(person.id)
                          ? "二级关系已展开"
                          : "可展开二级关系"}
                      </span>
                    )}
                    {sources.length > 0 && (
                      <span>经由：{sources.join("、")}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </details>
        </>
      )}
    </section>
  );
}
