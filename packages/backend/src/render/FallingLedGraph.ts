import type { DeviceLayout } from '../deviceClient/DeviceDriver';
import type { GraphEdge, PixelPointGraph } from '../effects/Effect';
import { medianPositiveDistance } from './LedGraph';

const NEIGHBOR_DISTANCE_RATIO = 3;
const SHORTCUT_CORRIDOR_RATIO = 0.1;
const ROUNDING_TOLERANCE = 16 * Number.EPSILON;

interface FallingLedGraph {
  edges: GraphEdge[];
  startIndices: number[];
  points: PixelPointGraph[];
  medianEdgeDistance: number;
}

type Coordinates = DeviceLayout['coordinates'];

const layoutGraphs = new WeakMap<DeviceLayout, FallingLedGraph>();

export function getFallingLayoutGraph(layout: DeviceLayout): FallingLedGraph {
  let graph = layoutGraphs.get(layout);
  if (!graph) {
    graph = buildFallingGraph(layout.coordinates);
    layoutGraphs.set(layout, graph);
  }
  return graph;
}

function getNearestDistances(coordinates: Coordinates): Float64Array {
  const nearest = new Float64Array(coordinates.length).fill(Infinity);
  for (const [from, point] of coordinates.entries()) {
    for (let to = from + 1; to < coordinates.length; to++) {
      const other = coordinates[to];
      const distance = Math.hypot(point.x - other.x, point.y - other.y);
      if (distance === 0) continue;
      nearest[from] = Math.min(nearest[from], distance);
      nearest[to] = Math.min(nearest[to], distance);
    }
  }
  return nearest;
}

function buildFallingGraph(coordinates: Coordinates): FallingLedGraph {
  const nearest = getNearestDistances(coordinates);
  const edges: GraphEdge[] = [];
  for (const [from, point] of coordinates.entries()) {
    const outgoing: (GraphEdge & { slope: number })[] = [];
    for (const [to, other] of coordinates.entries()) {
      const drop = point.y - other.y;
      if (drop <= 0) continue;
      const sideways = Math.abs(point.x - other.x);
      if (sideways > drop * (1 + ROUNDING_TOLERANCE)) continue;
      const distance = Math.hypot(sideways, drop);
      if (distance < NEIGHBOR_DISTANCE_RATIO * Math.max(nearest[from], nearest[to])) {
        outgoing.push({ from, to, distance, slope: sideways / drop });
      }
    }
    outgoing.sort((a, b) => a.slope - b.slope || a.distance - b.distance || a.to - b.to);
    for (const { to, distance } of outgoing) edges.push({ from, to, distance });
  }
  const remainingEdges = removeShortcuts(coordinates, edges);
  const points: PixelPointGraph[] = coordinates.map((_, index) => ({ index, neighbors: [] }));
  const incoming = new Set<number>();
  for (const { from, to, distance } of remainingEdges) {
    points[from].neighbors.push({ index: to, distance });
    incoming.add(to);
  }
  const startIndices = points
    .filter(({ index, neighbors }) => neighbors.length && !incoming.has(index))
    .map(({ index }) => index);
  return { edges: remainingEdges, startIndices, points, medianEdgeDistance: medianPositiveDistance(remainingEdges) };
}

function removeShortcuts(coordinates: Coordinates, edges: GraphEdge[]): GraphEdge[] {
  const destinations = coordinates.map(() => new Set<number>());
  for (const { from, to } of edges) destinations[from].add(to);

  // Both steps must be valid in the original downhill graph. Each step drops
  // less than the shortcut, so pruning those steps also leaves a finite route.
  return edges.filter(({ from, to }) => {
    const start = coordinates[from];
    const end = coordinates[to];
    for (const middle of destinations[from]) {
      if (destinations[middle].has(to) && liesInShortcutCorridor(start, coordinates[middle], end)) return false;
    }
    return true;
  });
}

function liesInShortcutCorridor(start: Coordinates[number], middle: Coordinates[number], end: Coordinates[number]) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const mx = middle.x - start.x;
  const my = middle.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  const projection = mx * dx + my * dy;
  const cross = Math.abs(dx * my - dy * mx);
  return projection > 0 && projection < lengthSquared && cross <= SHORTCUT_CORRIDOR_RATIO * lengthSquared;
}
