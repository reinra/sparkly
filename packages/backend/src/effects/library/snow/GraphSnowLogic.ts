import type { RgbFloat } from '../../../color/ColorFloat';
import { AnimationMode, type EffectContextSequence, type EffectLogic, type PixelPointGraph } from '../../Effect';
import { createBlackBuffer } from '../../util/ArrayUtils';
import type { GraphSnowEffect } from './GraphSnowEffect';
import { FULL_SNOW_WEIGHT, SNOW_FADE_DURATION_MS, SNOW_SPAWN_INTERVAL_MS } from './SnowParameters';

const REFERENCE_EDGE_DURATION_MS = 150;
const MIN_EDGE_DURATION_MS = 1;
const MIN_FLAKE_BRIGHTNESS = 0.6;

interface TravelingFlake {
  readonly weight: number;
  readonly from: number;
  readonly to: number;
  readonly departureMs: number;
  readonly arrivalMs: number;
}

export class GraphSnowLogic implements EffectLogic<AnimationMode.Sequence, PixelPointGraph> {
  cycleJustCompleted = false;
  private points?: PixelPointGraph[];
  private startIndices: readonly number[] = [];
  private openStarts: number[] = [];
  private settledSnow = new Float64Array(0);
  private flakes: TravelingFlake[] = [];
  private elapsedMs = 0;
  private nextSpawnMs = SNOW_SPAWN_INTERVAL_MS;
  private msPerDistanceUnit = REFERENCE_EDGE_DURATION_MS;
  private fadeStartedMs?: number;

  constructor(private readonly effect: GraphSnowEffect) {}

  renderGlobal(ctx: EffectContextSequence, points: PixelPointGraph[]): RgbFloat[] {
    this.cycleJustCompleted = false;
    if (points !== this.points || this.settledSnow.length !== ctx.pixelCount) {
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
        // A different flake can fill the destination during this flight.
        const index = this.settledSnow[arrival.to] < FULL_SNOW_WEIGHT ? arrival.to : arrival.from;
        this.moveOrSettle(points, index, arrival.weight, eventTime);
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

  private moveOrSettle(points: PixelPointGraph[], index: number, weight: number, timeMs: number): void {
    if (this.settledSnow[index] >= FULL_SNOW_WEIGHT) return;
    const next = points[index].neighbors.find((neighbor) => this.settledSnow[neighbor.index] < FULL_SNOW_WEIGHT);
    if (next) {
      const duration = Math.max(MIN_EDGE_DURATION_MS, next.distance * this.msPerDistanceUnit);
      this.flakes.push({ weight, from: index, to: next.index, departureMs: timeMs, arrivalMs: timeMs + duration });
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
    const smooth = this.effect.smooth;
    for (const { from, to, weight, departureMs, arrivalMs } of this.flakes) {
      const progress = smooth ? (sampleMs - departureMs) / (arrivalMs - departureMs) : 0;
      const brightness = MIN_FLAKE_BRIGHTNESS + (1 - MIN_FLAKE_BRIGHTNESS) * (weight / FULL_SNOW_WEIGHT);
      levels[from] += brightness * (1 - progress);
      levels[to] += brightness * progress;
    }
    const fade = 1 - (this.elapsedMs - sampleMs) / SNOW_FADE_DURATION_MS;
    return Array.from(levels, (level) => {
      const brightness = Math.min(level, 1) * fade;
      return { red: brightness, green: brightness, blue: brightness };
    });
  }
}
