/**
 * The projection's dense graph is an overview, not an interactive force
 * simulation. A deterministic grid keeps every public marker distinct after
 * React Flow fits the graph to the display viewport.
 */
export const DENSE_DISPLAY_NODE_BOX = 24;

const graphWidth = 960;
const graphHeight = 560;
const maxNodes = 200;

type DenseNode = { readonly nodeId: string };
type LayoutPoint = { readonly x: number; readonly y: number };

export function createDenseDisplayProfileGraphLayout(
  nodes: readonly DenseNode[],
): ReadonlyMap<string, LayoutPoint> {
  const acceptedNodes = [...nodes]
    .sort((left, right) => left.nodeId.localeCompare(right.nodeId))
    .slice(0, maxNodes);
  if (acceptedNodes.length === 0) return new Map();

  // Match the graph's 960×560 model aspect ratio while keeping 24px markers
  // separated on both axes. The final row is intentionally left-aligned: its
  // stable order matters more than cosmetic centering in a live projection.
  const columns = Math.ceil(
    Math.sqrt((acceptedNodes.length * graphWidth) / graphHeight),
  );
  const rows = Math.ceil(acceptedNodes.length / columns);
  const horizontalStep =
    columns === 1 ? 0 : (graphWidth - DENSE_DISPLAY_NODE_BOX) / (columns - 1);
  const verticalStep =
    rows === 1 ? 0 : (graphHeight - DENSE_DISPLAY_NODE_BOX) / (rows - 1);

  return new Map(
    acceptedNodes.map(({ nodeId }, index) => [
      nodeId,
      {
        x: (index % columns) * horizontalStep,
        y: Math.floor(index / columns) * verticalStep,
      },
    ]),
  );
}
