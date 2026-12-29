import type { DeviceLayout } from '../deviceClient/DeviceDriver';
import type { GraphEdge, GraphNeighbor, PixelPointGraph } from '../effects/Effect';

/** Longest direct connection, as a multiple of the median distance between nearest LEDs. */
const MAX_EDGE_LENGTH_RATIO = 6;
const ROUNDING_TOLERANCE = 16 * Number.EPSILON;

interface LedGraph {
  startIndex: number;
  points: PixelPointGraph[];
  edges: GraphEdge[];
  medianEdgeDistance: number;
  bridgeEdges: [number, number][];
}

const layoutGraphs = new WeakMap<DeviceLayout, LedGraph>();

export function getLayoutGraph(layout: DeviceLayout): LedGraph {
  let graph = layoutGraphs.get(layout);
  if (!graph) {
    graph = buildLedGraph(layout.coordinates);
    layoutGraphs.set(layout, graph);
  }
  return graph;
}

function buildLedGraph(coordinates: DeviceLayout['coordinates']): LedGraph {
  if (!coordinates.length) throw new Error('A graph requires at least one LED position');

  let startIndex = 0;
  const candidates: GraphEdge[] = [];
  const nearest = new Array<number>(coordinates.length).fill(Infinity);
  for (const [from, point] of coordinates.entries()) {
    const start = coordinates[startIndex];
    if (point.y > start.y || (point.y === start.y && point.x < start.x)) startIndex = from;
    for (let to = from + 1; to < coordinates.length; to++) {
      const other = coordinates[to];
      const distance = Math.hypot(point.x - other.x, point.y - other.y);
      const edge = { from, to, distance };
      candidates.push(edge);
      if (distance === 0) continue;
      nearest[from] = Math.min(nearest[from], distance);
      nearest[to] = Math.min(nearest[to], distance);
    }
  }

  const neighbors = coordinates.map(() => new Array<GraphNeighbor>());
  const edges: GraphEdge[] = [];
  const parents = coordinates.map((_, index) => index);
  let componentCount = coordinates.length;

  function findRoot(index: number) {
    while (parents[index] !== index) {
      parents[index] = parents[parents[index]];
      index = parents[index];
    }
    return index;
  }

  function addEdge(edge: GraphEdge) {
    const { from, to, distance } = edge;
    edges.push(edge);
    neighbors[from].push({ index: to, distance });
    neighbors[to].push({ index: from, distance });
    const fromRoot = findRoot(from);
    const toRoot = findRoot(to);
    if (fromRoot === toRoot) return;
    parents[toRoot] = fromRoot;
    componentCount--;
  }

  const maxLength = MAX_EDGE_LENGTH_RATIO * median(nearest.filter(Number.isFinite));
  for (const edge of candidates) {
    if (edge.distance <= maxLength && !hasPointBetween(coordinates, edge)) addEdge(edge);
  }

  const bridgeEdges: LedGraph['bridgeEdges'] = [];
  if (componentCount > 1) {
    candidates.sort((a, b) => a.distance - b.distance || a.from - b.from || a.to - b.to);
    for (const edge of candidates) {
      if (findRoot(edge.from) === findRoot(edge.to)) continue;
      addEdge(edge);
      bridgeEdges.push([edge.from, edge.to]);
      if (componentCount === 1) break;
    }
  }

  const points = neighbors.map((adjacent, index) => ({ index, neighbors: adjacent.sort((a, b) => a.index - b.index) }));
  return { startIndex, points, edges, bridgeEdges, medianEdgeDistance: medianPositiveDistance(edges) };
}

/** Whether another LED lies inside or on the circle that has the edge as its diameter. */
function hasPointBetween(coordinates: DeviceLayout['coordinates'], { from, to, distance }: GraphEdge) {
  const start = coordinates[from];
  const end = coordinates[to];
  const limit = distance * distance * (1 + ROUNDING_TOLERANCE);
  return coordinates.some((point) => {
    const toStart = (point.x - start.x) ** 2 + (point.y - start.y) ** 2;
    const toEnd = (point.x - end.x) ** 2 + (point.y - end.y) ** 2;
    // LEDs sharing a position with an end do not separate the ends.
    return toStart > 0 && toEnd > 0 && toStart + toEnd <= limit;
  });
}

export function medianPositiveDistance(edges: readonly GraphEdge[]): number {
  return median(edges.map(({ distance }) => distance).filter((distance) => distance > 0));
}

function median(values: number[]): number {
  if (!values.length) return 0;
  values.sort((a, b) => a - b);
  return (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2;
}
