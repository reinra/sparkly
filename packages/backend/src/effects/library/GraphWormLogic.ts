import { BLACK, lerp, type RgbFloat } from '../../color/ColorFloat';
import {
  AnimationMode,
  type EffectContextSequence,
  type EffectLogic,
  type GraphNeighbor,
  type PixelPointGraph,
} from '../Effect';
import { createBlackBuffer } from '../util/ArrayUtils';
import type { GraphWormEffect } from './GraphWormEffect';

const REFERENCE_EDGE_DURATION_MS = 125;
const MIN_EDGE_DURATION_MS = 1;
const BOUNCE_WAIT_OPTIONS = 3;

export class GraphWormLogic implements EffectLogic<AnimationMode.Sequence, PixelPointGraph> {
  private points?: PixelPointGraph[];
  private worms: Worm[] = [];
  private bounces = false;
  private elapsedMs = 0;
  private msPerDistanceUnit = REFERENCE_EDGE_DURATION_MS;

  constructor(private readonly effect: GraphWormEffect) {}

  renderGlobal(ctx: EffectContextSequence, points: PixelPointGraph[]): RgbFloat[] {
    const frame = createBlackBuffer(ctx.pixelCount);
    if (!points.length) return frame;

    const count = Math.min(points.length, this.effect.count);
    if (points !== this.points || count !== this.worms.length || this.effect.bounces !== this.bounces) {
      this.reset(points, ctx.graphMedianEdgeDistance || 1, ctx.graphStartIndex ?? points[0].index, count);
    } else if (points.length > 1) {
      this.elapsedMs += ctx.delta_time_ms;
      let nextEvent = this.nextEvent();
      while (nextEvent <= this.elapsedMs) {
        this.advance(points, nextEvent);
        nextEvent = this.nextEvent();
      }
    }

    const colors = this.effect.colors.slice(0, count).map((parameter) => parameter.color.asRgb());
    const trailDuration = this.effect.trailLength.value * REFERENCE_EDGE_DURATION_MS;
    const smooth = this.effect.smooth;
    // Paint higher indices first so the lowest-index worm wins where trails overlap.
    for (let index = count - 1; index >= 0; index--) {
      const worm = this.worms[index];
      worm.paintTrail(frame, colors[index], this.elapsedMs, trailDuration);
      if (!this.bounces) worm.paintHead(frame, colors[index], this.elapsedMs, trailDuration, smooth);
    }
    if (this.bounces) {
      // Keep the heads visible above other worms' trails.
      for (let index = count - 1; index >= 0; index--) {
        this.worms[index].paintHead(frame, colors[index], this.elapsedMs, trailDuration, smooth);
      }
    }
    return frame;
  }

  private reset(points: PixelPointGraph[], referenceDistance: number, startIndex: number, count: number) {
    this.points = points;
    this.bounces = this.effect.bounces;
    this.elapsedMs = 0;
    this.msPerDistanceUnit = REFERENCE_EDGE_DURATION_MS / referenceDistance;
    this.worms = getStartIndices(points, startIndex, count).map((index) => new Worm(index, points.length));
    this.advance(points, 0);
  }

  private nextEvent() {
    return Math.min(...this.worms.map((worm) => worm.nextEventAt));
  }

  private advance(points: PixelPointGraph[], timeMs: number) {
    const next = this.worms.map((worm) => (worm.nextEventAt === timeMs ? (worm.destination ?? worm.head) : worm.head));
    const waits = Array.from({ length: Math.max(BOUNCE_WAIT_OPTIONS, this.worms.length) }, (_, index) => index + 1);
    if (this.bounces) this.resolveArrivals(points, next, timeMs, waits);
    for (const worm of this.worms) {
      if (worm.nextEventAt !== timeMs) continue;
      worm.arrive(timeMs);
      worm.planTravel(points[worm.head].neighbors, this.msPerDistanceUnit, timeMs);
    }
    if (this.bounces) this.resolveHeadOnTravel(points, timeMs, waits);
  }

  private resolveArrivals(points: PixelPointGraph[], next: number[], timeMs: number, waits: number[]) {
    // A stopped worm still occupies its vertex and may block another proposed move.
    for (let collisions = this.findCollisions(next); collisions.size; collisions = this.findCollisions(next)) {
      for (const index of collisions) {
        const worm = this.worms[index];
        if (next[index] === worm.head) continue;
        this.bounceWorm(worm, points, next[index], timeMs, waits);
        next[index] = worm.head;
      }
    }
  }

  private resolveHeadOnTravel(points: PixelPointGraph[], timeMs: number, waits: number[]) {
    for (const [first, worm] of this.worms.entries()) {
      const opposing = this.worms.findIndex(
        (other, second) => second > first && worm.destination === other.head && other.destination === worm.head
      );
      if (opposing === -1) continue;
      const other = this.worms[opposing];
      this.bounceWorm(worm, points, other.head, timeMs, waits);
      this.bounceWorm(other, points, worm.head, timeMs, waits);
    }
  }

  private bounceWorm(worm: Worm, points: PixelPointGraph[], blocked: number, timeMs: number, waits: number[]) {
    // Pick without replacement so worms stopped together cannot retry in lockstep.
    const [wait] = waits.splice(Math.floor(Math.random() * waits.length), 1);
    worm.bounce(points[worm.head].neighbors, blocked, timeMs + wait * REFERENCE_EDGE_DURATION_MS);
  }

  private findCollisions(next: readonly number[]) {
    const collisions = new Set<number>();
    for (let first = 0; first < next.length; first++) {
      for (let second = first + 1; second < next.length; second++) {
        const swap = next[first] === this.worms[second].head && next[second] === this.worms[first].head;
        if (next[first] === next[second] || swap) {
          collisions.add(first);
          collisions.add(second);
        }
      }
    }
    return collisions;
  }
}

class Worm {
  nextEventAt = 0;
  private readonly visits: number[];
  private readonly lastVisit: number[];
  private target?: GraphNeighbor;
  private departureTimeMs = 0;
  private previous?: GraphNeighbor;
  private retreat?: GraphNeighbor;
  private retracing = false;

  constructor(
    public head: number,
    pointCount: number
  ) {
    this.visits = new Array<number>(pointCount).fill(0);
    this.lastVisit = new Array<number>(pointCount).fill(-Infinity);
    this.visits[head] = 1;
    this.lastVisit[head] = 0;
  }

  get destination() {
    return this.target?.index;
  }

  planTravel(neighbors: readonly GraphNeighbor[], msPerDistanceUnit: number, timeMs: number) {
    this.target = this.chooseNeighbor(neighbors);
    this.departureTimeMs = timeMs;
    this.nextEventAt = this.target
      ? timeMs + Math.max(MIN_EDGE_DURATION_MS, this.target.distance * msPerDistanceUnit)
      : Infinity;
  }

  private chooseNeighbor(neighbors: readonly GraphNeighbor[]) {
    if (this.retreat !== undefined) return this.retreat;
    if (this.previous !== undefined) {
      if (neighbors.length === 1) {
        this.retracing = true;
        return neighbors[0];
      }
      if (this.retracing && neighbors.length === 2) {
        return neighbors[0].index === this.previous.index ? neighbors[1] : neighbors[0];
      }
    }
    this.retracing = false;
    return this.leastVisited(neighbors);
  }

  bounce(neighbors: readonly GraphNeighbor[], blocked: number, resumeAtMs: number) {
    this.retracing = true;
    this.target = undefined;
    this.nextEventAt = resumeAtMs;
    const reverse = this.previous?.index !== blocked ? this.previous : undefined;
    this.retreat = reverse ?? this.leastVisited(neighbors.filter((neighbor) => neighbor.index !== blocked));
  }

  arrive(timeMs: number) {
    if (!this.target) return;
    const { index, distance } = this.target;
    this.previous = { index: this.head, distance };
    this.retreat = undefined;
    this.head = index;
    this.visits[index]++;
    this.lastVisit[index] = timeMs;
  }

  paintTrail(frame: RgbFloat[], color: RgbFloat, timeMs: number, trailDuration: number) {
    for (const index of this.lastVisit.keys()) {
      const brightness = this.trailBrightness(index, timeMs, trailDuration);
      if (brightness > 0) frame[index] = lerp(BLACK, color, brightness);
    }
  }

  paintHead(frame: RgbFloat[], color: RgbFloat, timeMs: number, trailDuration: number, smooth: boolean) {
    if (!smooth || !this.target) {
      frame[this.head] = color;
      return;
    }

    const fraction = (timeMs - this.departureTimeMs) / (this.nextEventAt - this.departureTimeMs);
    const departing = Math.max(1 - fraction, this.trailBrightness(this.head, timeMs, trailDuration));
    const arriving = Math.max(fraction, this.trailBrightness(this.target.index, timeMs, trailDuration));
    if (departing > 0) frame[this.head] = lerp(BLACK, color, departing);
    if (arriving > 0) frame[this.target.index] = lerp(BLACK, color, arriving);
  }

  private trailBrightness(index: number, timeMs: number, trailDuration: number) {
    return Math.max(0, 1 - (timeMs - this.lastVisit[index]) / trailDuration) ** 2;
  }

  private leastVisited(neighbors: readonly GraphNeighbor[]) {
    let fewestVisits = Infinity;
    let candidates: GraphNeighbor[] = [];
    for (const neighbor of neighbors) {
      const visits = this.visits[neighbor.index];
      if (visits < fewestVisits) {
        fewestVisits = visits;
        candidates = [neighbor];
      } else if (visits === fewestVisits) {
        candidates.push(neighbor);
      }
    }
    if (candidates.length < 2) return candidates[0];
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
}

function getStartIndices(points: PixelPointGraph[], start: number, count: number): number[] {
  const starts = [start];
  while (starts.length < count) {
    // A breadth-first search from existing starts ends at a vertex farthest from its nearest worm.
    const queue = [...starts];
    const seen = new Set(starts);
    for (const index of queue) {
      for (const { index: neighbor } of points[index].neighbors) {
        if (seen.has(neighbor)) continue;
        seen.add(neighbor);
        queue.push(neighbor);
      }
    }
    starts.push(queue[queue.length - 1]);
  }
  return starts;
}
