import { EffectContinuity } from '@sparkly/common';
import { EffectParameterStorage } from '../../../EffectParameters';
import { BLACK, lerp, type RgbFloat } from '../../../color/ColorFloat';
import {
  AnimationMode,
  type EffectContextSequence,
  type EffectLogic,
  type EffectSequence,
  type PixelPoint2DGrid,
} from '../../Effect';
import { createBlackBuffer } from '../../util/ArrayUtils';
import {
  FULL_SNOW_WEIGHT as FULL_WEIGHT,
  SNOW_FADE_DURATION_MS as FADE_DURATION_MS,
  SNOW_SPAWN_INTERVAL_MS as SPAWN_INTERVAL_MS,
  getSnowPresets,
  getSnowTrailStrength,
  registerSnowParameters,
} from './SnowParameters';

const MIN_ROWS_PER_SECOND = 4;
const MAX_ROWS_PER_SECOND = 6;
const MAX_ROWS_PER_FRAME = 0.75;

export class GridSnowEffect implements EffectSequence<PixelPoint2DGrid> {
  readonly usesRandomness = true;
  readonly animationMode = AnimationMode.Sequence;
  readonly effectClassId = 'grid_snow';
  readonly effectId = this.effectClassId;
  readonly effectNameKey = 'effects.gridSnow.name';
  readonly pointType = '2D-grid';
  readonly isStateful = true;
  readonly parameters = new EffectParameterStorage();
  readonly snow = registerSnowParameters(this.parameters);
  readonly parameterLayout = this.snow.layout;

  get isWhiteOnly(): boolean {
    return this.snow.isWhiteOnly;
  }

  get hasCycleReset(): boolean {
    return this.snow.accumulates;
  }

  get spatialContinuity(): EffectContinuity {
    return this.snow.smooth ? EffectContinuity.Mixed : EffectContinuity.Discrete;
  }

  getPresets() {
    return getSnowPresets(this.effectId, {
      snow: this.effectNameKey,
      pile: 'effects.gridSnowPile.name',
      rain: 'effects.gridSnowRain.name',
      matrix: 'effects.gridSnowMatrix.name',
    });
  }

  createLogic() {
    return new GridSnowLogic(this);
  }
}

interface SnowColumn {
  surfaceRow: number;
  surfaceWeight: number;
}

interface Snowflake {
  readonly column: number;
  readonly weight: number;
  readonly rowsPerSecond: number;
  row: number;
}

class GridSnowLogic implements EffectLogic<AnimationMode.Sequence, PixelPoint2DGrid> {
  cycleJustCompleted = false;
  private columns: SnowColumn[] = [];
  private rowCount = 0;
  private accumulates = true;
  private flakes: Snowflake[] = [];
  private fullColumns = 0;
  private untilSpawnMs = SPAWN_INTERVAL_MS;
  private fadeElapsedMs?: number;

  constructor(private readonly effect: GridSnowEffect) {}

  renderGlobal(ctx: EffectContextSequence, points: PixelPoint2DGrid[]): RgbFloat[] {
    this.cycleJustCompleted = false;
    if (points.length === 0) return createBlackBuffer(ctx.pixelCount);

    let columns = 0;
    let rows = 0;
    for (const point of points) {
      columns = Math.max(columns, point.column + 1);
      rows = Math.max(rows, point.row + 1);
    }
    if (
      columns !== this.columns.length ||
      rows !== this.rowCount ||
      this.accumulates !== this.effect.snow.accumulates
    ) {
      this.reset(columns, rows);
    }

    this.advance(ctx.delta_time_ms);
    const color = this.effect.snow.color;
    if (this.fadeElapsedMs !== undefined) {
      const brightness = 1 - this.fadeElapsedMs / FADE_DURATION_MS;
      return new Array<RgbFloat>(ctx.pixelCount).fill(lerp(BLACK, color, brightness));
    }

    const weights = this.getPixelWeights();
    const colors = createBlackBuffer(ctx.pixelCount);
    for (const { index, column, row } of points) {
      const weight = weights[column * this.rowCount + row];
      if (weight > 0) colors[index] = lerp(BLACK, color, weight / FULL_WEIGHT);
    }
    return colors;
  }

  private reset(columns: number, rows: number): void {
    this.accumulates = this.effect.snow.accumulates;
    this.columns = Array.from({ length: columns }, () => ({ surfaceRow: rows - 1, surfaceWeight: 0 }));
    this.rowCount = rows;
    this.flakes = [];
    this.fullColumns = 0;
    this.untilSpawnMs = SPAWN_INTERVAL_MS;
    this.fadeElapsedMs = undefined;
  }

  private advance(deltaMs: number): void {
    if (this.fadeElapsedMs !== undefined) {
      this.fadeElapsedMs += deltaMs;
      if (this.fadeElapsedMs >= FADE_DURATION_MS) {
        this.reset(this.columns.length, this.rowCount);
        this.cycleJustCompleted = true;
      }
      return;
    }

    // Slow the snowfall when frames are late so every row gets a visible sample.
    deltaMs = Math.min(deltaMs, (MAX_ROWS_PER_FRAME / MAX_ROWS_PER_SECOND) * 1000);
    // Sample spawns at fixed intervals of simulation time.
    while (deltaMs > 0) {
      const step = Math.min(deltaMs, this.untilSpawnMs);
      this.advanceFlakes(step / 1000);
      if (this.fullColumns === this.columns.length) {
        this.fadeElapsedMs = 0;
        return;
      }
      deltaMs -= step;
      this.untilSpawnMs -= step;
      if (this.untilSpawnMs === 0) {
        this.untilSpawnMs = SPAWN_INTERVAL_MS;
        this.spawnFlake();
      }
    }
  }

  private spawnFlake(): void {
    if (Math.random() * 100 >= this.effect.snow.spawnChance.value) return;
    const openColumns = [...this.columns.keys()].filter((column) => this.columns[column].surfaceRow >= 0);
    const column = openColumns[Math.floor(Math.random() * openColumns.length)];
    this.flakes.push({
      column,
      row: 0,
      rowsPerSecond: MIN_ROWS_PER_SECOND + Math.random() * (MAX_ROWS_PER_SECOND - MIN_ROWS_PER_SECOND),
      weight: this.effect.snow.getFlakeWeight(),
    });
  }

  private advanceFlakes(seconds: number): void {
    for (const flake of this.flakes) flake.row += flake.rowsPerSecond * seconds;
    if (!this.accumulates) {
      const exitRow = this.rowCount + this.effect.snow.trailLength;
      this.flakes = this.flakes.filter((flake) => flake.row < exitRow);
      return;
    }
    // Settle the lowest flakes first when several reach the same surface in a frame.
    this.flakes.sort((first, second) => second.row - first.row);
    this.flakes = this.flakes.filter((flake) => {
      const column = this.columns[flake.column];
      if (flake.row < column.surfaceRow) return true;
      if (column.surfaceRow < 0) return false;
      column.surfaceWeight += flake.weight;
      if (column.surfaceWeight >= FULL_WEIGHT) {
        column.surfaceWeight = 0;
        column.surfaceRow--;
        if (column.surfaceRow < 0) this.fullColumns++;
      }
      return false;
    });
  }

  private getPixelWeights(): Float64Array {
    const weights = new Float64Array(this.columns.length * this.rowCount);
    for (const [column, { surfaceRow, surfaceWeight }] of this.columns.entries()) {
      const start = column * this.rowCount;
      weights.fill(FULL_WEIGHT, start + surfaceRow + 1, start + this.rowCount);
      if (surfaceRow >= 0) weights[start + surfaceRow] = surfaceWeight;
    }
    const { smooth, trailLength } = this.effect.snow;
    for (const flake of this.flakes) {
      const row = Math.floor(flake.row);
      const next = smooth ? flake.row - row : 0;
      const start = flake.column * this.rowCount;
      for (let step = 0; step <= Math.min(trailLength, row + 1); step++) {
        const trailRow = row - step;
        const weight = step === 0 ? flake.weight : flake.weight * getSnowTrailStrength(step, trailLength);
        if (trailRow >= 0 && trailRow < this.rowCount) weights[start + trailRow] += weight * (1 - next);
        if (next > 0 && trailRow + 1 < this.rowCount) weights[start + trailRow + 1] += weight * next;
      }
    }
    return weights;
  }
}
