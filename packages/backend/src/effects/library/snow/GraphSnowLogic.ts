import { BLACK, lerp, type RgbFloat } from '../../../color/ColorFloat';
import { AnimationMode, type EffectContextSequence, type EffectLogic, type PixelPointGraph } from '../../Effect';
import { createBlackBuffer } from '../../util/ArrayUtils';
import type { GraphSnowEffect } from './GraphSnowEffect';
import {
  FULL_SNOW_WEIGHT,
  MAX_SNOW_TRAIL_LENGTH,
  SNOW_FADE_DURATION_MS,
  SNOW_SPAWN_INTERVAL_MS,
  getSnowTrailStrength,
} from './SnowParameters';

const REFERENCE_EDGE_DURATION_MS = 150;
const MIN_EDGE_DURATION_MS = 1;
const MIN_FLAKE_BRIGHTNESS = 0.6;

interface TravelingFlake {
  readonly weight: number;
  readonly from: number;
  /** The next LED, or null while the flake disappears at the end of its path. */
  readonly to: number | null;
  /** Previously traversed LED indices, newest first. */
  readonly history: readonly number[];
  readonly departureMs: number;
  readonly arrivalMs: number;
}

export class GraphSnowLogic implements EffectLogic<AnimationMode.Sequence, PixelPointGraph> {
  cycleJustCompleted = false;
  private points?: PixelPointGraph[];
  private startIndices: readonly number[] = [];
  private openStarts: number[] = [];
  private accumulates = true;
  private settledSnow = new Float64Array(0);
  private flakes: TravelingFlake[] = [];
  private elapsedMs = 0;
  private nextSpawnMs = SNOW_SPAWN_INTERVAL_MS;
  private msPerDistanceUnit = REFERENCE_EDGE_DURATION_MS;
  private fadeStartedMs?: number;

  constructor(private readonly effect: GraphSnowEffect) {}

  renderGlobal(ctx: EffectContextSequence, points: PixelPointGraph[]): RgbFloat[] {
    this.cycleJustCompleted = false;
    if (
      points !== this.points ||
      this.settledSnow.length !== ctx.pixelCount ||
      this.accumulates !== this.effect.snow.accumulates
    ) {
      this.points = points;
      this.startIndices = ctx.graphStartIndices ?? [];
      this.msPerDistanceUnit = REFERENCE_EDGE_DURATION_MS / (ctx.graphMedianEdgeDistance || 1);
      this.resetCycle(ctx.pixelCount);
    }
    if (!this.startIndices.length) return createBlackBuffer(ctx.pixelCount);

    this.advance(points, this.elapsedMs + ctx.delta_time_ms);
    return this.paintFrame();
  }

  private resetCycle(pixelCount: number): void {
    this.accumulates = this.effect.snow.accumulates;
    this.settledSnow = new Float64Array(pixelCount);
    this.flakes = [];
    this.openStarts = [...this.startIndices];
    this.elapsedMs = 0;
    this.nextSpawnMs = SNOW_SPAWN_INTERVAL_MS;
    this.fadeStartedMs = undefined;
  }

  private advance(points: PixelPointGraph[], timeMs: number): void {
    while (this.fadeStartedMs === undefined) {
      const arrivalIndex = this.nextArrivalIndex();
      const arrival = this.flakes[arrivalIndex];
      const eventTime = Math.min(this.nextSpawnMs, arrival?.arrivalMs ?? Infinity);
      if (eventTime > timeMs) break;

      if (arrival && arrival.arrivalMs === eventTime) {
        this.flakes.splice(arrivalIndex, 1);
        if (arrival.to === null) continue;
        // A different flake can fill the destination during this flight.
        const index = this.settledSnow[arrival.to] < FULL_SNOW_WEIGHT ? arrival.to : arrival.from;
        const history =
          index === arrival.from ? arrival.history : [arrival.from, ...arrival.history].slice(0, MAX_SNOW_TRAIL_LENGTH);
        this.moveOrSettle(points, index, arrival.weight, eventTime, history);
      } else {
        this.nextSpawnMs += SNOW_SPAWN_INTERVAL_MS;
        if (Math.random() * 100 < this.effect.snow.spawnChance.value) {
          const index = this.openStarts[Math.floor(Math.random() * this.openStarts.length)];
          this.moveOrSettle(points, index, this.effect.snow.getFlakeWeight(), eventTime);
        }
      }
    }

    this.elapsedMs = timeMs;
    if (this.fadeStartedMs !== undefined && timeMs - this.fadeStartedMs >= SNOW_FADE_DURATION_MS) {
      this.resetCycle(this.settledSnow.length);
      this.cycleJustCompleted = true;
    }
  }

  private nextArrivalIndex(): number {
    let earliest = -1;
    for (const [index, flake] of this.flakes.entries()) {
      if (flake.arrivalMs < (this.flakes[earliest]?.arrivalMs ?? Infinity)) earliest = index;
    }
    return earliest;
  }

  private moveOrSettle(
    points: PixelPointGraph[],
    index: number,
    weight: number,
    timeMs: number,
    history: readonly number[] = []
  ): void {
    if (this.settledSnow[index] >= FULL_SNOW_WEIGHT) return;
    const next = points[index].neighbors.find((neighbor) => this.settledSnow[neighbor.index] < FULL_SNOW_WEIGHT);
    if (next) {
      const duration = Math.max(MIN_EDGE_DURATION_MS, next.distance * this.msPerDistanceUnit);
      this.flakes.push({
        weight,
        from: index,
        to: next.index,
        history,
        departureMs: timeMs,
        arrivalMs: timeMs + duration,
      });
      return;
    }

    if (!this.accumulates) {
      this.flakes.push({
        weight,
        from: index,
        to: null,
        history,
        departureMs: timeMs,
        arrivalMs: timeMs + REFERENCE_EDGE_DURATION_MS,
      });
      return;
    }

    this.settledSnow[index] = Math.min(FULL_SNOW_WEIGHT, this.settledSnow[index] + weight);
    if (this.settledSnow[index] < FULL_SNOW_WEIGHT) return;
    const start = this.openStarts.indexOf(index);
    if (start === -1) return;
    this.openStarts.splice(start, 1);
    if (this.openStarts.length === 0) this.fadeStartedMs = timeMs;
  }

  private paintFrame(): RgbFloat[] {
    const levels = this.settledSnow.map((weight) => weight / FULL_SNOW_WEIGHT);
    const sampleMs = this.fadeStartedMs ?? this.elapsedMs;
    const { smooth, trailLength } = this.effect.snow;
    for (const { from, to, history, weight, departureMs, arrivalMs } of this.flakes) {
      const elapsedFraction = (sampleMs - departureMs) / (arrivalMs - departureMs);
      const progress = smooth ? elapsedFraction : 0;
      const level = weight / FULL_SNOW_WEIGHT;
      const brightness = this.accumulates ? MIN_FLAKE_BRIGHTNESS + (1 - MIN_FLAKE_BRIGHTNESS) * level : level;
      levels[from] += brightness * (1 - progress);
      if (to !== null) levels[to] += brightness * progress;

      const trailFade = to === null ? 1 - elapsedFraction : 1;
      for (let step = 1; step <= Math.min(trailLength, history.length + (to === null ? 0 : 1)); step++) {
        const strength = brightness * trailFade * getSnowTrailStrength(step, trailLength);
        const previous = history[step - 1];
        const next = step === 1 ? from : history[step - 2];
        if (previous !== undefined) levels[previous] += strength * (1 - progress);
        levels[next] += strength * progress;
      }
    }
    const fade = 1 - (this.elapsedMs - sampleMs) / SNOW_FADE_DURATION_MS;
    const color = this.effect.snow.color;
    return Array.from(levels, (level) => lerp(BLACK, color, Math.min(level, 1) * fade));
  }
}
