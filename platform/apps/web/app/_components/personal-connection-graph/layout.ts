import {
  forceCollide,
  forceRadial,
  forceSimulation,
  type SimulationNodeDatum,
} from "d3-force";
import type { ConnectionGraphModel } from "./model";

export const PERSON_SIZE = 72;
export const LAYOUT_TICKS = 80;
interface Point extends SimulationNodeDatum {
  id: string;
  x: number;
  y: number;
  radius: number;
}

/** Lay out the whole supplied projection so expanding/collapsing does not move existing people. */
export function layoutConnections(
  model: ConnectionGraphModel,
): ReadonlyMap<string, { x: number; y: number }> {
  if (model.selfId === null) return new Map();
  const direct = [...model.directIds].sort();
  const second = [...model.people.keys()]
    .filter((id) => id !== model.selfId && !model.directIds.has(id))
    .sort();
  const directRadius = Math.max(190, (direct.length * 160) / (2 * Math.PI));
  const secondRadius = Math.max(
    directRadius + 190,
    (second.length * 160) / (2 * Math.PI),
  );
  const points: Point[] = [
    { id: model.selfId, x: 0, y: 0, fx: 0, fy: 0, radius: 0 },
  ];
  for (const [ids, radius] of [
    [direct, directRadius],
    [second, secondRadius],
  ] as const) {
    ids.forEach((id, index) => {
      const angle = (index / ids.length) * 2 * Math.PI - Math.PI / 2;
      points.push({
        id,
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
        radius,
      });
    });
  }
  const simulation = forceSimulation(points)
    .stop()
    .force("radial", forceRadial<Point>((point) => point.radius).strength(1))
    .force("collide", forceCollide<Point>(70).iterations(2));
  for (let tick = 0; tick < LAYOUT_TICKS; tick += 1) simulation.tick();
  simulation.stop();
  return new Map(
    points.map((point) => [
      point.id,
      { x: point.x - PERSON_SIZE / 2, y: point.y - PERSON_SIZE / 2 },
    ]),
  );
}
