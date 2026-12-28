import type { DeviceLayout } from '../deviceClient/DeviceDriver';
import type { GraphEdge, GraphNeighbor, PixelPointGraph } from '../effects/Effect';

const NEIGHBOR_DISTANCE_RATIO = 1.2;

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
  const nearest = new Array<GraphEdge | undefined>(coordinates.length);
  for (const [from, point] of coordinates.entries()) {
    const start = coordinates[startIndex];
    if (point.y > start.y || (point.y === start.y && point.x < start.x)) startIndex = from;
    for (let to = from + 1; to < coordinates.length; to++) {
      const other = coordinates[to];
      const distance = Math.hypot(point.x - other.x, point.y - other.y);
      const edge = { from, to, distance };
      candidates.push(edge);
      // Pair iteration orders equal-distance neighbors by LED index.
      if (distance < (nearest[from]?.distance ?? Infinity)) nearest[from] = edge;
      if (distance < (nearest[to]?.distance ?? Infinity)) nearest[to] = edge;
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

  for (const edge of candidates) {
    const fromNearest = nearest[edge.from]!;
    const toNearest = nearest[edge.to]!;
    const threshold = NEIGHBOR_DISTANCE_RATIO * Math.max(fromNearest.distance, toNearest.distance);
    if (edge === fromNearest || edge === toNearest || edge.distance < threshold) addEdge(edge);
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

export function medianPositiveDistance(edges: readonly GraphEdge[]): number {
  const distances = edges.map(({ distance }) => distance).filter((distance) => distance > 0);
  if (!distances.length) return 0;
  distances.sort((a, b) => a - b);
  return (distances[Math.floor((distances.length - 1) / 2)] + distances[Math.floor(distances.length / 2)]) / 2;
}
