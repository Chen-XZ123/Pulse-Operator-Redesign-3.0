"use client";

import "@xyflow/react/dist/style.css";

import {
  Background,
  Handle,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getViewportForBounds,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
} from "d3-force";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";

import "./profile-graph.css";
import {
  DENSE_DISPLAY_NODE_BOX,
  createDenseDisplayProfileGraphLayout,
} from "./profile-graph-dense-layout";
import {
  LOCAL_RELAXATION_MS,
  NAME_LABEL_ZOOM,
  assignProfileGraphColors,
  profileGraphDrift,
  relaxProfileGraphNeighbourhood,
  type ProfileGraphColorIndex,
} from "./profile-graph-presentation";

export const MAX_PROFILE_GRAPH_NODES = 200;

export type ProfileGraphLocale = "zh-CN" | "en";
export type ProfileGraphGender = "not_disclosed" | "male" | "female";
export type ProfileGraphProvince =
  | "guangdong"
  | "guangxi"
  | "henan"
  | "hunan"
  | "hubei"
  | "hong_kong_macao";

/**
 * A small view model deliberately mirrors only authorized projection fields.
 * Pages adapt generated client snapshots before they reach this component.
 */
export interface ProfileGraphNodeView {
  readonly nodeId: string;
  readonly realName: string;
  readonly gender?: ProfileGraphGender;
  readonly province?: ProfileGraphProvince;
}

export interface ProfileGraphEdgeView {
  readonly sourceNodeId: string;
  readonly targetNodeId: string;
}

export interface ProfileGraphStudentFilters {
  readonly province?: ProfileGraphProvince;
  readonly gender?: ProfileGraphGender;
}

export interface ProfileGraphProps {
  readonly locale: ProfileGraphLocale;
  readonly mode: "student" | "display";
  readonly nodes: readonly ProfileGraphNodeView[];
  readonly edges: readonly ProfileGraphEdgeView[];
  /** `null` is an explicit controlled cleared selection. */
  readonly selectedNodeId?: string | null;
  readonly onSelectedNodeChange?: (nodeId: string | undefined) => void;
  readonly studentFilters?: ProfileGraphStudentFilters;
  readonly onStudentFiltersChange?: (
    filters: ProfileGraphStudentFilters,
  ) => void;
  readonly pokingNodeIds?: readonly string[];
  readonly className?: string;
}

type LayoutPoint = { readonly x: number; readonly y: number };
type LayoutNode = { id: string; x: number; y: number };

type GraphNodeData = {
  readonly node: ProfileGraphNodeView;
  readonly colorIndex: ProfileGraphColorIndex;
  readonly connected: boolean;
  readonly interactive: boolean;
  readonly selected: boolean;
  readonly neighbour: boolean;
  readonly poking: boolean;
  readonly showPersistentName: boolean;
  readonly label: string;
  readonly onSelect: (nodeId: string | undefined) => void;
  readonly onFocusChange: (nodeId: string | undefined) => void;
  readonly onHoverChange: (nodeId: string | undefined) => void;
};

const graphWidth = 960;
const graphHeight = 560;
const graphNodeSize = 44;
const graphNodeCollisionRadius = 76;
const denseDisplayThreshold = 48;

type ProfileGraphLayoutOptions = {
  readonly collisionRadius?: number;
  readonly nodeInset?: number;
  readonly denseDisplay?: boolean;
};

const copy = {
  "zh-CN": {
    zoomIn: "放大",
    zoomOut: "缩小",
    fit: "适应图形",
    filters: "筛选",
    province: "省份",
    gender: "性别",
    all: "全部",
    profileList: "资料列表",
    participants: "参与者",
    connections: "连接",
    results: "筛选结果",
    connected: "已连接",
    notConnected: "未连接",
    graph: "资料关系图",
    controls: "图形控制",
    node: "资料节点",
    edge: "连接",
  },
  en: {
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    fit: "Fit graph",
    filters: "Filters",
    province: "Province",
    gender: "Gender",
    all: "All",
    profileList: "Profile list",
    participants: "Participants",
    connections: "Connections",
    results: "Filter results",
    connected: "connected",
    notConnected: "not connected",
    graph: "Profile graph",
    controls: "Graph controls",
    node: "Profile node",
    edge: "Connection",
  },
} as const;

const provinceLabels: Record<
  ProfileGraphLocale,
  Record<ProfileGraphProvince, string>
> = {
  "zh-CN": {
    guangdong: "广东",
    guangxi: "广西",
    henan: "河南",
    hunan: "湖南",
    hubei: "湖北",
    hong_kong_macao: "港澳",
  },
  en: {
    guangdong: "Guangdong",
    guangxi: "Guangxi",
    henan: "Henan",
    hunan: "Hunan",
    hubei: "Hubei",
    hong_kong_macao: "Hong Kong/Macao",
  },
};

const genderLabels: Record<
  ProfileGraphLocale,
  Record<ProfileGraphGender, string>
> = {
  "zh-CN": { not_disclosed: "不透露", male: "男", female: "女" },
  en: { not_disclosed: "Not disclosed", male: "Male", female: "Female" },
};

const provinces = Object.keys(provinceLabels.en) as ProfileGraphProvince[];
const genders = Object.keys(genderLabels.en) as ProfileGraphGender[];

/** Both layouts use the same deterministic simulation; the UI yields between short batches. */
function prepareProfileGraphForceLayout(
  nodes: readonly ProfileGraphNodeView[],
  edges: readonly ProfileGraphEdgeView[],
  {
    collisionRadius = graphNodeCollisionRadius,
    nodeInset = graphNodeSize,
  }: ProfileGraphLayoutOptions = {},
) {
  const acceptedNodes = [...nodes]
    .sort((left, right) => left.nodeId.localeCompare(right.nodeId))
    .slice(0, MAX_PROFILE_GRAPH_NODES);
  const nodeIds = new Set(acceptedNodes.map(({ nodeId }) => nodeId));
  const points = acceptedNodes.map<LayoutNode>(({ nodeId }) => ({
    id: nodeId,
    x: seededCoordinate(`${nodeId}:x`, graphWidth),
    y: seededCoordinate(`${nodeId}:y`, graphHeight),
  }));
  const links = canonicalUndirectedEdges(edges, nodeIds).map(
    ({ source, target }) => ({
      source,
      target,
    }),
  );
  const simulation = forceSimulation(points)
    .force("charge", forceManyBody().strength(-145))
    .force("center", forceCenter(graphWidth / 2, graphHeight / 2))
    .force("collide", forceCollide(collisionRadius).strength(0.96))
    .force(
      "link",
      forceLink<LayoutNode, { source: string; target: string }>(links)
        .id((node) => node.id)
        .distance(150)
        .strength(0.52),
    )
    .stop();

  return { points, simulation, nodeInset };
}
function finishProfileGraphLayout(
  points: readonly LayoutNode[],
  nodeInset: number,
): ReadonlyMap<string, LayoutPoint> {
  return new Map(
    points.map(({ id, x, y }) => [
      id,
      {
        x: clamp(x, nodeInset, graphWidth - nodeInset),
        y: clamp(y, nodeInset, graphHeight - nodeInset),
      },
    ]),
  );
}
/** Synchronous compatibility entry point for deterministic snapshots and small external callers. */
export function createStableProfileGraphLayout(
  nodes: readonly ProfileGraphNodeView[],
  edges: readonly ProfileGraphEdgeView[],
  options: ProfileGraphLayoutOptions = {},
): ReadonlyMap<string, LayoutPoint> {
  if (options.denseDisplay) return createDenseDisplayProfileGraphLayout(nodes);
  const { points, simulation, nodeInset } = prepareProfileGraphForceLayout(
    nodes,
    edges,
    options,
  );
  for (let tick = 0; tick < 180; tick += 1) simulation.tick();
  return finishProfileGraphLayout(points, nodeInset);
}
/** Preserve exact coordinates while bounding each main-thread batch to about eight milliseconds. */
export async function createProfileGraphLayoutAsync(
  nodes: readonly ProfileGraphNodeView[],
  edges: readonly ProfileGraphEdgeView[],
  signal: AbortSignal,
  yieldControl: () => Promise<void> = () =>
    new Promise((resolve) => setTimeout(resolve, 0)),
): Promise<ReadonlyMap<string, LayoutPoint>> {
  const { points, simulation, nodeInset } = prepareProfileGraphForceLayout(
    nodes,
    edges,
  );
  let tick = 0;
  while (tick < 180) {
    if (signal.aborted)
      throw new DOMException("Layout cancelled", "AbortError");
    const deadline = performance.now() + 8;
    do {
      simulation.tick();
      tick += 1;
    } while (tick < 180 && performance.now() < deadline);
    if (tick < 180) await yieldControl();
  }
  if (signal.aborted) throw new DOMException("Layout cancelled", "AbortError");
  return finishProfileGraphLayout(points, nodeInset);
}

export function canonicalUndirectedEdges(
  edges: readonly ProfileGraphEdgeView[],
  nodeIds: ReadonlySet<string>,
): readonly {
  readonly id: string;
  readonly source: string;
  readonly target: string;
}[] {
  const canonical = new Map<
    string,
    { readonly id: string; readonly source: string; readonly target: string }
  >();
  for (const { sourceNodeId, targetNodeId } of edges) {
    if (
      sourceNodeId === targetNodeId ||
      !nodeIds.has(sourceNodeId) ||
      !nodeIds.has(targetNodeId)
    )
      continue;
    const [source, target] = [sourceNodeId, targetNodeId].sort();
    const id = `${source}\u0000${target}`;
    canonical.set(id, { id, source: source!, target: target! });
  }
  return [...canonical.values()].sort((left, right) =>
    left.id.localeCompare(right.id),
  );
}

export function ProfileGraph(props: ProfileGraphProps) {
  return (
    <ReactFlowProvider>
      <ProfileGraphCanvas {...props} />
    </ReactFlowProvider>
  );
}

function ProfileGraphCanvas({
  className,
  edges,
  locale,
  mode,
  nodes,
  onSelectedNodeChange,
  onStudentFiltersChange,
  pokingNodeIds = [],
  selectedNodeId,
  studentFilters,
}: ProfileGraphProps) {
  const text = copy[locale];
  const { setViewport } = useReactFlow();
  const positions = useRef(new Map<string, LayoutPoint>());
  const colorAssignments = useRef(new Map<string, ProfileGraphColorIndex>());
  const previousEdgeIds = useRef<ReadonlySet<string> | undefined>(undefined);
  const appliedDenseLayoutKey = useRef<string | undefined>(undefined);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [internalSelection, setInternalSelection] = useState<string>();
  const [focusedNodeId, setFocusedNodeId] = useState<string>();
  const [hoveredNodeId, setHoveredNodeId] = useState<string>();
  const [zoom, setZoom] = useState(1);
  const [localStudentFilters, setLocalStudentFilters] =
    useState<ProfileGraphStudentFilters>({});
  const activeStudentFilters = studentFilters ?? localStudentFilters;
  const activeSelection =
    selectedNodeId === undefined
      ? internalSelection
      : (selectedNodeId ?? undefined);
  const visibleNodes = useMemo(() => {
    const allowed = [...nodes]
      .sort((left, right) =>
        left.realName.localeCompare(right.realName, locale),
      )
      .slice(0, MAX_PROFILE_GRAPH_NODES);
    if (mode !== "student") return allowed;
    return allowed.filter(
      (node) =>
        (!activeStudentFilters.province ||
          node.province === activeStudentFilters.province) &&
        (!activeStudentFilters.gender ||
          node.gender === activeStudentFilters.gender),
    );
  }, [
    activeStudentFilters.gender,
    activeStudentFilters.province,
    locale,
    mode,
    nodes,
  ]);
  const visibleNodeIds = useMemo(
    () => new Set(visibleNodes.map(({ nodeId }) => nodeId)),
    [visibleNodes],
  );
  const denseDisplay =
    mode === "display" && visibleNodes.length >= denseDisplayThreshold;
  const nodeWidth = denseDisplay ? DENSE_DISPLAY_NODE_BOX : graphNodeSize;
  const nodeHeight = denseDisplay ? DENSE_DISPLAY_NODE_BOX : graphNodeSize;
  const graphEdges = useMemo(
    () => canonicalUndirectedEdges(edges, visibleNodeIds),
    [edges, visibleNodeIds],
  );
  const connectedNodeIds = useMemo(
    () => new Set(graphEdges.flatMap(({ source, target }) => [source, target])),
    [graphEdges],
  );
  const neighbourNodeIds = useMemo(() => {
    const neighbours = new Set<string>();
    for (const { source, target } of graphEdges) {
      if (source === activeSelection) neighbours.add(target);
      if (target === activeSelection) neighbours.add(source);
    }
    return neighbours;
  }, [activeSelection, graphEdges]);
  const poking = useMemo(() => new Set(pokingNodeIds), [pokingNodeIds]);
  const pinnedNodeIds = useMemo(
    () =>
      new Set(
        [
          activeSelection,
          focusedNodeId,
          hoveredNodeId,
          ...pokingNodeIds,
        ].filter((nodeId): nodeId is string => nodeId !== undefined),
      ),
    [activeSelection, focusedNodeId, hoveredNodeId, pokingNodeIds],
  );
  // Identity and confirmed links determine coordinates; new projection arrays do not force a relayout.
  const layoutKey = JSON.stringify([
    denseDisplay,
    visibleNodes.map(({ nodeId }) => nodeId).sort(),
    graphEdges.map(({ id }) => id),
  ]);
  const layoutCache = useRef(
    new Map<string, ReadonlyMap<string, LayoutPoint>>(),
  );
  const [completedLayout, setCompletedLayout] = useState<{
    key: string;
    points: ReadonlyMap<string, LayoutPoint>;
  }>();
  const initialViewportHandled = useRef(false);
  const viewportInteracted = useRef(false);
  const [flowInitialized, setFlowInitialized] = useState(false);
  const provisionalLayout = useMemo(
    () =>
      denseDisplay
        ? createStableProfileGraphLayout(visibleNodes, edges, {
            denseDisplay: true,
          })
        : new Map(
            visibleNodes.map(({ nodeId }) => [
              nodeId,
              {
                x: seededCoordinate(`${nodeId}:x`, graphWidth),
                y: seededCoordinate(`${nodeId}:y`, graphHeight),
              },
            ]),
          ),
    // This structural key intentionally ignores labels and array identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layoutKey],
  );
  const layoutReady = denseDisplay || completedLayout?.key === layoutKey;
  const layout =
    completedLayout?.key === layoutKey
      ? completedLayout.points
      : provisionalLayout;
  useEffect(() => {
    if (denseDisplay) return;
    const cached = layoutCache.current.get(layoutKey);
    if (cached) {
      setCompletedLayout({ key: layoutKey, points: cached });
      return;
    }
    const controller = new AbortController();
    void createProfileGraphLayoutAsync(visibleNodes, edges, controller.signal)
      .then((points) => {
        if (controller.signal.aborted) return;
        const cache = layoutCache.current;
        cache.set(layoutKey, points);
        if (cache.size > 8) cache.delete(cache.keys().next().value!);
        setCompletedLayout({ key: layoutKey, points });
      })
      .catch(() => {
        /* Cancelled projections must never install late coordinates. */
      });
    return () => controller.abort();
    // Coordinates are keyed by the authorized projection structure, not its object identities.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);
  const denseLayoutKey = denseDisplay
    ? visibleNodes
        .map(({ nodeId }) => nodeId)
        .sort()
        .join("\u0000")
    : undefined;
  if (denseLayoutKey && appliedDenseLayoutKey.current !== denseLayoutKey) {
    // Dense projection positions belong to the complete current node set. A
    // partial cache would otherwise mix old force coordinates with new grid
    // coordinates as live Profile Graph membership grows.
    positions.current = new Map(layout);
    appliedDenseLayoutKey.current = denseLayoutKey;
  } else if (!denseDisplay && appliedDenseLayoutKey.current !== undefined) {
    // Leaving dense mode restores the complete current force layout once;
    // ordinary standard/Student updates retain their established cache.
    if (layoutReady) {
      positions.current = new Map(layout);
      appliedDenseLayoutKey.current = undefined;
    }
  } else if (!denseDisplay && layoutReady) {
    for (const [nodeId, point] of layout) {
      if (!positions.current.has(nodeId)) positions.current.set(nodeId, point);
    }
  }
  const currentEdgeIds = new Set(graphEdges.map(({ id }) => id));
  if (previousEdgeIds.current === undefined) {
    previousEdgeIds.current = currentEdgeIds;
  } else if (denseDisplay || layoutReady) {
    const addedEdges = graphEdges
      .filter(({ id }) => !previousEdgeIds.current!.has(id))
      .map(({ source, target }) => ({
        sourceNodeId: source,
        targetNodeId: target,
      }));
    if (!denseDisplay && addedEdges.length > 0)
      positions.current = new Map(
        relaxProfileGraphNeighbourhood(
          positions.current,
          layout,
          graphEdges.map(({ source, target }) => ({
            sourceNodeId: source,
            targetNodeId: target,
          })),
          addedEdges,
          pinnedNodeIds,
        ),
      );
    previousEdgeIds.current = currentEdgeIds;
  }
  colorAssignments.current = new Map(
    assignProfileGraphColors(nodes, edges, colorAssignments.current),
  );

  const selectNode = useCallback(
    (nodeId: string | undefined) => {
      if (mode !== "student") return;
      setInternalSelection(nodeId);
      onSelectedNodeChange?.(nodeId);
    },
    [mode, onSelectedNodeChange],
  );
  const flowNodes = useMemo<Node<GraphNodeData>[]>(
    () =>
      visibleNodes.map((node) => {
        const connected = connectedNodeIds.has(node.nodeId);
        const drift = profileGraphDrift(node.nodeId);
        return {
          id: node.nodeId,
          type: "profile",
          position: positions.current.get(node.nodeId) ??
            layout.get(node.nodeId) ?? { x: 0, y: 0 },
          initialWidth: nodeWidth,
          initialHeight: nodeHeight,
          style: {
            "--profile-graph-drift-duration": `${drift.durationSeconds}s`,
            "--profile-graph-drift-x": `${drift.x}px`,
            "--profile-graph-drift-y": `${drift.y}px`,
            "--profile-graph-local-relaxation": `${LOCAL_RELAXATION_MS}ms`,
          } as CSSProperties,
          handles: [
            {
              id: "profile-target",
              type: "target",
              position: Position.Left,
              x: nodeWidth / 2,
              y: nodeHeight / 2,
              width: 1,
              height: 1,
            },
            {
              id: "profile-source",
              type: "source",
              position: Position.Right,
              x: nodeWidth / 2,
              y: nodeHeight / 2,
              width: 1,
              height: 1,
            },
          ],
          focusable: false,
          selectable: false,
          draggable: false,
          ariaLabel: `${node.realName}, ${connected ? text.connected : text.notConnected}`,
          data: {
            node,
            colorIndex: colorAssignments.current.get(node.nodeId) ?? 0,
            connected,
            interactive: mode === "student",
            selected: node.nodeId === activeSelection,
            neighbour: neighbourNodeIds.has(node.nodeId),
            poking: poking.has(node.nodeId),
            showPersistentName: zoom >= NAME_LABEL_ZOOM,
            label: `${node.realName}, ${connected ? text.connected : text.notConnected}`,
            onSelect: (nextNodeId) => selectNode(nextNodeId),
            onFocusChange: setFocusedNodeId,
            onHoverChange: setHoveredNodeId,
          },
        };
      }),
    [
      layout,
      activeSelection,
      connectedNodeIds,
      neighbourNodeIds,
      mode,
      poking,
      selectNode,
      nodeHeight,
      nodeWidth,
      text.connected,
      text.notConnected,
      visibleNodes,
      zoom,
    ],
  );
  const flowEdges = useMemo<Edge[]>(
    () =>
      graphEdges.map(({ id, source, target }) => ({
        id,
        source,
        target,
        selectable: false,
        focusable: false,
        type: "straight",
        className:
          source === activeSelection || target === activeSelection
            ? "profileGraph__edge--selected"
            : "profileGraph__edge",
      })),
    [activeSelection, graphEdges],
  );

  useEffect(() => {
    if (activeSelection && !visibleNodeIds.has(activeSelection))
      selectNode(undefined);
  }, [activeSelection, selectNode, visibleNodeIds]);

  const fitDeterministicGraph = useCallback(() => {
    const viewport = viewportRef.current;
    const points = visibleNodes
      .map(({ nodeId }) => positions.current.get(nodeId))
      .filter((point): point is LayoutPoint => point !== undefined);
    if (!viewport || points.length === 0) return;
    const left = Math.min(...points.map(({ x }) => x));
    const top = Math.min(...points.map(({ y }) => y));
    const right = Math.max(...points.map(({ x }) => x + nodeWidth));
    const bottom = Math.max(...points.map(({ y }) => y + nodeHeight));
    const nextViewport = getViewportForBounds(
      { x: left, y: top, width: right - left, height: bottom - top },
      viewport.clientWidth,
      viewport.clientHeight,
      0.25,
      2.5,
      0.2,
    );
    void setViewport(nextViewport, { duration: 0 });
  }, [nodeHeight, nodeWidth, setViewport, visibleNodes]);
  useEffect(() => {
    if (
      !layoutReady ||
      !flowInitialized ||
      visibleNodes.length === 0 ||
      initialViewportHandled.current
    )
      return;
    initialViewportHandled.current = true;
    if (!viewportInteracted.current) fitDeterministicGraph();
  }, [
    fitDeterministicGraph,
    flowInitialized,
    layoutReady,
    visibleNodes.length,
  ]);
  return (
    <section
      className={[
        "profileGraph",
        `profileGraph--${mode}`,
        denseDisplay ? "profileGraph--dense" : undefined,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      aria-label={text.graph}
      data-profile-graph-density={denseDisplay ? "dense" : "standard"}
      data-profile-layout-ready={layoutReady ? "true" : "false"}
      data-profile-graph-zoom={zoom}
    >
      {mode === "student" ? (
        <>
          <p className={"profileGraph__summary"} aria-atomic="true">
            <span>
              {text.participants}: {nodes.length}
            </span>
            <span>
              {text.connections}:{" "}
              {
                canonicalUndirectedEdges(
                  edges,
                  new Set(nodes.map(({ nodeId }) => nodeId)),
                ).length
              }
            </span>
            <span>
              {text.results}: {visibleNodes.length}
            </span>
          </p>
          <StudentFilters
            filters={activeStudentFilters}
            locale={locale}
            onChange={(filters) => {
              setLocalStudentFilters(filters);
              onStudentFiltersChange?.(filters);
            }}
            text={text}
          />
        </>
      ) : null}
      <div
        className={"profileGraph__viewport"}
        ref={viewportRef}
        onPointerDownCapture={() => {
          viewportInteracted.current = true;
        }}
        onWheelCapture={() => {
          viewportInteracted.current = true;
        }}
        onKeyDownCapture={() => {
          viewportInteracted.current = true;
        }}
      >
        <ReactFlow
          ariaLabelConfig={{
            "node.a11yDescription.default":
              locale === "zh-CN"
                ? "按 Enter 或空格选择资料节点。按 Escape 取消选择。"
                : "Press Enter or Space to select a profile node. Press Escape to clear the selection.",
            "node.a11yDescription.keyboardDisabled":
              locale === "zh-CN"
                ? "使用资料节点中的按钮选择。"
                : "Use the button in the profile node to select it.",
            "edge.a11yDescription.default":
              locale === "zh-CN" ? "确认的连接。" : "Confirmed connection.",
            "controls.ariaLabel": text.controls,
            "controls.zoomIn.ariaLabel": text.zoomIn,
            "controls.zoomOut.ariaLabel": text.zoomOut,
            "controls.fitView.ariaLabel": text.fit,
          }}
          aria-label={text.graph}
          edges={flowEdges}
          fitViewOptions={{ includeHiddenNodes: true, padding: 0.2 }}
          maxZoom={2.5}
          minZoom={0.25}
          nodes={flowNodes}
          nodeTypes={profileNodeTypes}
          nodesConnectable={false}
          nodesDraggable={false}
          nodesFocusable={false}
          panOnDrag
          panOnScroll
          selectionOnDrag={false}
          zoomOnDoubleClick={false}
          zoomOnPinch
          zoomOnScroll
          deleteKeyCode={null}
          multiSelectionKeyCode={null}
          onInit={(instance) => {
            setZoom(instance.getZoom());
            setFlowInitialized(true);
          }}
          onMove={(_event, viewport) => setZoom(viewport.zoom)}
          {...(mode === "student"
            ? {
                onNodeClick: (_event, node) => selectNode(node.id),
                onPaneClick: () => selectNode(undefined),
              }
            : {})}
        >
          <Background gap={20} size={1} />
          <GraphControls
            locale={locale}
            onFit={fitDeterministicGraph}
            text={text}
          />
        </ReactFlow>
      </div>
      {mode === "student" ? (
        <details className={"profileGraph__list"}>
          <summary>{text.profileList}</summary>
          <ul>
            {visibleNodes.map((node) => {
              const connected = connectedNodeIds.has(node.nodeId);
              return (
                <li key={node.nodeId}>
                  <button
                    aria-pressed={node.nodeId === activeSelection}
                    onClick={() => selectNode(node.nodeId)}
                    type="button"
                  >
                    {node.realName} —{" "}
                    {connected ? text.connected : text.notConnected}
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function ProfileNode({ data }: NodeProps<Node<GraphNodeData>>) {
  const select = () => data.onSelect(data.node.nodeId);
  const dot = (
    <>
      <span aria-hidden="true" className={"profileGraph__nodeMark"} />
      <span className={"profileGraph__nodeLabel"}>{data.node.realName}</span>
    </>
  );
  const appearance = {
    "aria-label": data.label,
    className: "profileGraph__node",
    "data-color": data.colorIndex,
    "data-connected": data.connected,
    "data-interactive": data.interactive,
    "data-neighbour": data.neighbour,
    "data-poking": data.poking,
    "data-selected": data.selected,
    "data-show-label": data.showPersistentName,
  } as const;
  return (
    <>
      <Handle
        className="profileGraph__handle"
        id="profile-target"
        position={Position.Left}
        style={centeredHandleStyle}
        type="target"
      />
      {data.interactive ? (
        <button
          {...appearance}
          aria-pressed={data.selected}
          onBlur={() => data.onFocusChange(undefined)}
          onClick={select}
          onFocus={() => data.onFocusChange(data.node.nodeId)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              data.onSelect(undefined);
            }
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              select();
            }
          }}
          onMouseEnter={() => data.onHoverChange(data.node.nodeId)}
          onMouseLeave={() => data.onHoverChange(undefined)}
          type="button"
        >
          {dot}
        </button>
      ) : (
        <div {...appearance} role="img">
          {dot}
        </div>
      )}
      <Handle
        className="profileGraph__handle"
        id="profile-source"
        position={Position.Right}
        style={centeredHandleStyle}
        type="source"
      />
    </>
  );
}

const profileNodeTypes = { profile: ProfileNode };
const centeredHandleStyle = {
  height: 1,
  left: "50%",
  opacity: 0,
  top: "50%",
  transform: "translate(-50%, -50%)",
  width: 1,
} satisfies CSSProperties;

function GraphControls({
  locale,
  onFit,
  text,
}: {
  readonly locale: ProfileGraphLocale;
  readonly onFit: () => void;
  readonly text: (typeof copy)[ProfileGraphLocale];
}) {
  const { zoomIn, zoomOut } = useReactFlow();
  return (
    <Panel
      aria-label={text.controls}
      className="profileGraph__controls"
      position="top-right"
      role="group"
    >
      <button
        aria-label={text.zoomIn}
        onClick={() => void zoomIn()}
        type="button"
      >
        +
      </button>
      <button
        aria-label={text.zoomOut}
        onClick={() => void zoomOut()}
        type="button"
      >
        −
      </button>
      <button aria-label={text.fit} onClick={onFit} type="button">
        {locale === "zh-CN" ? "适应" : "Fit"}
      </button>
    </Panel>
  );
}

function StudentFilters({
  filters,
  locale,
  onChange,
  text,
}: {
  readonly filters: ProfileGraphStudentFilters;
  readonly locale: ProfileGraphLocale;
  readonly onChange: (filters: ProfileGraphStudentFilters) => void;
  readonly text: (typeof copy)[ProfileGraphLocale];
}) {
  return (
    <fieldset className={"profileGraph__filters"}>
      <legend>{text.filters}</legend>
      <label>
        <span>{text.province}</span>
        <select
          value={filters.province ?? ""}
          onChange={(event) => {
            const province = event.target.value as ProfileGraphProvince;
            onChange(
              province ? { ...filters, province } : withoutProvince(filters),
            );
          }}
        >
          <option value="">{text.all}</option>
          {provinces.map((province) => (
            <option key={province} value={province}>
              {provinceLabels[locale][province]}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{text.gender}</span>
        <select
          value={filters.gender ?? ""}
          onChange={(event) => {
            const gender = event.target.value as ProfileGraphGender;
            onChange(gender ? { ...filters, gender } : withoutGender(filters));
          }}
        >
          <option value="">{text.all}</option>
          {genders.map((gender) => (
            <option key={gender} value={gender}>
              {genderLabels[locale][gender]}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  );
}

function withoutProvince(
  filters: ProfileGraphStudentFilters,
): ProfileGraphStudentFilters {
  return filters.gender ? { gender: filters.gender } : {};
}

function withoutGender(
  filters: ProfileGraphStudentFilters,
): ProfileGraphStudentFilters {
  return filters.province ? { province: filters.province } : {};
}

function seededCoordinate(value: string, limit: number): number {
  return (
    graphNodeSize + (stableHash(value) % Math.max(1, limit - graphNodeSize * 2))
  );
}

function stableHash(value: string): number {
  let hash = 2_166_136_261;
  for (const character of value) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}
