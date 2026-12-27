export const NAME_LABEL_ZOOM = 1.8;
export const AMBIENT_DRIFT_PX = 2;
export const LOCAL_RELAXATION_MS = 750;
export const LOCAL_RELAXATION_MAX_PX = 16;

export type ProfileGraphColorIndex = 0 | 1 | 2 | 3 | 4;
export type ProfileGraphPoint = { readonly x: number; readonly y: number };

type NodeLike = { readonly nodeId: string };
type EdgeLike = {
  readonly sourceNodeId: string;
  readonly targetNodeId: string;
};

const baseColors = [0, 1, 2, 3] as const;
const fallbackColor = 4 as const;
const paletteColors = [...baseColors, fallbackColor] as const;

export function assignProfileGraphColors(
  nodes: readonly NodeLike[],
  edges: readonly EdgeLike[],
  previous: ReadonlyMap<string, ProfileGraphColorIndex> = new Map(),
): ReadonlyMap<string, ProfileGraphColorIndex> {
  const nodeIds = new Set(nodes.map(({ nodeId }) => nodeId));
  const adjacency = new Map(
    [...nodeIds].map((nodeId) => [nodeId, new Set<string>()]),
  );
  for (const { sourceNodeId, targetNodeId } of edges) {
    if (
      sourceNodeId === targetNodeId ||
      !nodeIds.has(sourceNodeId) ||
      !nodeIds.has(targetNodeId)
    )
      continue;
    adjacency.get(sourceNodeId)!.add(targetNodeId);
    adjacency.get(targetNodeId)!.add(sourceNodeId);
  }

  const assignments = new Map<string, ProfileGraphColorIndex>();
  if (isValidCompleteColoring(nodeIds, adjacency, previous)) {
    for (const nodeId of [...nodeIds].sort(compareNodeIds))
      assignments.set(nodeId, previous.get(nodeId)!);
    return assignments;
  }

  const reused = colorProfileGraph(adjacency, previous);
  return isValidCompleteColoring(nodeIds, adjacency, reused)
    ? reused
    : colorProfileGraph(adjacency, new Map());
}

function colorProfileGraph(
  adjacency: ReadonlyMap<string, ReadonlySet<string>>,
  preferred: ReadonlyMap<string, ProfileGraphColorIndex>,
): ReadonlyMap<string, ProfileGraphColorIndex> {
  const assignments = new Map<string, ProfileGraphColorIndex>();
  const unassignedNodeIds = new Set([...adjacency.keys()].sort(compareNodeIds));
  while (unassignedNodeIds.size > 0) {
    let selectedNodeId: string | undefined;
    let selectedSaturation = -1;
    let selectedDegree = -1;
    for (const nodeId of unassignedNodeIds) {
      const saturation = new Set(
        [...adjacency.get(nodeId)!]
          .map((neighbourId) => assignments.get(neighbourId))
          .filter(
            (color): color is ProfileGraphColorIndex => color !== undefined,
          ),
      ).size;
      const degree = adjacency.get(nodeId)!.size;
      if (
        saturation > selectedSaturation ||
        (saturation === selectedSaturation && degree > selectedDegree) ||
        (saturation === selectedSaturation &&
          degree === selectedDegree &&
          selectedNodeId !== undefined &&
          compareNodeIds(nodeId, selectedNodeId) < 0)
      ) {
        selectedNodeId = nodeId;
        selectedSaturation = saturation;
        selectedDegree = degree;
      }
    }

    const nodeId = selectedNodeId!;
    const neighbourColors = new Set(
      [...adjacency.get(nodeId)!]
        .map((neighbourId) => assignments.get(neighbourId))
        .filter(
          (color): color is ProfileGraphColorIndex => color !== undefined,
        ),
    );
    const preferredColor = preferred.get(nodeId);
    if (preferredColor !== undefined && !neighbourColors.has(preferredColor)) {
      assignments.set(nodeId, preferredColor);
    } else {
      assignments.set(
        nodeId,
        paletteColors.find((color) => !neighbourColors.has(color)) ??
          fallbackColor,
      );
    }
    unassignedNodeIds.delete(nodeId);
  }
  return assignments;
}

function isValidCompleteColoring(
  nodeIds: ReadonlySet<string>,
  adjacency: ReadonlyMap<string, ReadonlySet<string>>,
  colors: ReadonlyMap<string, ProfileGraphColorIndex>,
): boolean {
  for (const nodeId of nodeIds) {
    const color = colors.get(nodeId);
    if (color === undefined || !paletteColors.includes(color)) return false;
    for (const neighbourId of adjacency.get(nodeId)!) {
      if (colors.get(neighbourId) === color) return false;
    }
  }
  return true;
}

function compareNodeIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function relaxProfileGraphNeighbourhood(
  positions: ReadonlyMap<string, ProfileGraphPoint>,
  targetLayout: ReadonlyMap<string, ProfileGraphPoint>,
  graphEdges: readonly EdgeLike[],
  addedEdges: readonly EdgeLike[],
  pinnedNodeIds: ReadonlySet<string>,
): ReadonlyMap<string, ProfileGraphPoint> {
  if (addedEdges.length === 0) return positions;
  const endpointNodeIds = new Set(
    addedEdges.flatMap(({ sourceNodeId, targetNodeId }) => [
      sourceNodeId,
      targetNodeId,
    ]),
  );
  const localNodeIds = new Set(endpointNodeIds);
  for (const { sourceNodeId, targetNodeId } of graphEdges) {
    if (endpointNodeIds.has(sourceNodeId)) localNodeIds.add(targetNodeId);
    if (endpointNodeIds.has(targetNodeId)) localNodeIds.add(sourceNodeId);
  }

  const relaxed = new Map(positions);
  for (const nodeId of localNodeIds) {
    if (pinnedNodeIds.has(nodeId)) continue;
    const current = positions.get(nodeId);
    const target = targetLayout.get(nodeId);
    if (!current || !target) continue;
    const deltaX = target.x - current.x;
    const deltaY = target.y - current.y;
    const distance = Math.hypot(deltaX, deltaY);
    const scale =
      distance > LOCAL_RELAXATION_MAX_PX
        ? LOCAL_RELAXATION_MAX_PX / distance
        : 1;
    relaxed.set(nodeId, {
      x: current.x + deltaX * scale,
      y: current.y + deltaY * scale,
    });
  }
  return relaxed;
}

export function profileGraphDrift(nodeId: string): {
  readonly durationSeconds: number;
  readonly x: number;
  readonly y: number;
} {
  const hash = stableHash(nodeId);
  const amplitude = 1 + (hash % AMBIENT_DRIFT_PX);
  return {
    durationSeconds: 8 + (hash % 5),
    x: (hash & 1) === 0 ? amplitude : -amplitude,
    y: (hash & 2) === 0 ? -amplitude : amplitude,
  };
}

function stableHash(value: string): number {
  let hash = 2_166_136_261;
  for (const character of value) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}
