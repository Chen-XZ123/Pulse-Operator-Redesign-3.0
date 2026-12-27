import type { TeacherA1DisplaySnapshot } from "@classroom-tool/api-client";

export type AnonymousGraphPoint = {
  readonly nodeId: string;
  readonly x: number;
  readonly y: number;
  readonly zone: "blue" | "orange";
};

export type AnonymousGraphEdge = {
  readonly key: string;
  readonly source: string;
  readonly target: string;
};

export type StableOpaqueNodeAssignment = {
  readonly assign: (
    nodes: TeacherA1DisplaySnapshot["nodes"],
  ) => readonly AnonymousGraphPoint[];
};

const viewWidth = 1_000;
const viewHeight = 560;
const zoneInset = 55;
const zoneGap = 70;
const columns = 10;
const rows = 8;
const cellsPerZone = columns * rows;

/**
 * Opaque identifiers map directly to fixed grid cells. The mapping does not
 * depend on array order, phase, edges, or any private participant attribute.
 */
export function stableOpaqueNodePosition(nodeId: string): AnonymousGraphPoint {
  const zone = stableZone(nodeId);
  const cell = stableHash(`${nodeId}:cell`) % cellsPerZone;
  return pointForCell(nodeId, zone, cell);
}

function pointForCell(
  nodeId: string,
  zone: "blue" | "orange",
  cell: number,
): AnonymousGraphPoint {
  const column = cell % columns;
  const row = Math.floor(cell / columns);
  const zoneWidth = (viewWidth - zoneInset * 2 - zoneGap) / 2;
  const zoneStart =
    zone === "blue" ? zoneInset : zoneInset + zoneWidth + zoneGap;
  const x = zoneStart + ((column + 0.5) / columns) * zoneWidth;
  const y = zoneInset + ((row + 0.5) / rows) * (viewHeight - zoneInset * 2);
  return { nodeId, x, y, zone };
}

export function stableOpaqueNodePositions(
  nodes: TeacherA1DisplaySnapshot["nodes"],
): readonly AnonymousGraphPoint[] {
  return createStableOpaqueNodeAssignment().assign(nodes);
}

/**
 * Keeps cell ownership for one mounted, authorized Display scope. A node that
 * temporarily disappears keeps its cell reserved until that scope is reset,
 * so additions and projection ordering cannot move an existing node.
 */
export function createStableOpaqueNodeAssignment(): StableOpaqueNodeAssignment {
  const occupied = {
    blue: new Set<number>(),
    orange: new Set<number>(),
  };
  const assignments = new Map<string, AnonymousGraphPoint>();
  return {
    assign(nodes) {
      for (const { node_id } of [...nodes].sort((left, right) =>
        left.node_id.localeCompare(right.node_id),
      )) {
        if (assignments.has(node_id)) continue;
        const zone = stableZone(node_id);
        const preferred = stableHash(`${node_id}:cell`) % cellsPerZone;
        const step = probeStep(stableHash(`${node_id}:probe`));
        for (let offset = 0; offset < cellsPerZone; offset += 1) {
          const cell = (preferred + offset * step) % cellsPerZone;
          if (occupied[zone].has(cell)) continue;
          occupied[zone].add(cell);
          assignments.set(node_id, pointForCell(node_id, zone, cell));
          break;
        }
        if (!assignments.has(node_id))
          // A normal classroom has at most 80 participants, so one zone always
          // has enough cells. This deterministic fallback preserves rendering
          // for malformed oversized snapshots without introducing private facts.
          assignments.set(node_id, pointForCell(node_id, zone, preferred));
      }
      return [...nodes]
        .sort((left, right) => left.node_id.localeCompare(right.node_id))
        .map(({ node_id }) => assignments.get(node_id)!);
    },
  };
}

/** Canonicalizes an authoritative undirected edge set without inventing edges. */
export function canonicalUndirectedEdges(
  nodes: TeacherA1DisplaySnapshot["nodes"],
  edges: TeacherA1DisplaySnapshot["edges"],
): readonly AnonymousGraphEdge[] {
  const nodeIds = new Set(nodes.map(({ node_id }) => node_id));
  const canonical = new Map<string, AnonymousGraphEdge>();
  for (const edge of edges) {
    if (
      edge.source_node_id === edge.target_node_id ||
      !nodeIds.has(edge.source_node_id) ||
      !nodeIds.has(edge.target_node_id)
    )
      continue;
    const [source, target] = [edge.source_node_id, edge.target_node_id].sort();
    const key = `${source}\u0000${target}`;
    canonical.set(key, { key, source: source!, target: target! });
  }
  return [...canonical.values()].sort((left, right) =>
    left.key.localeCompare(right.key),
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

function stableZone(nodeId: string): "blue" | "orange" {
  return stableHash(`${nodeId}:zone`) % 2 === 0 ? "blue" : "orange";
}

function probeStep(hash: number): number {
  const candidates = [1, 3, 7, 9, 11, 13, 17, 19, 21, 23, 27, 29, 31, 33];
  return candidates[hash % candidates.length]!;
}
