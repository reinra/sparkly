import { EffectParameterStorage } from '../../EffectParameters';
import { ParameterType } from '../../ParameterTypes';
import type { RgbFloat } from '../../color/ColorFloat';
import {
  AnimationMode,
  type EffectContextSequence,
  type EffectLogic,
  type EffectSequence,
  type PixelPoint2DGrid,
} from '../Effect';
import { createBlackBuffer } from '../util/ArrayUtils';

const SPAWN_INTERVAL_MS = 100;
const FADE_DURATION_MS = 2000;
const FULL_WEIGHT = 100;

export class GridSnowEffect implements EffectSequence<PixelPoint2DGrid> {
  readonly usesRandomness = true;
  readonly animationMode = AnimationMode.Sequence;
  readonly effectClassId = 'grid_snow';
  readonly effectId = this.effectClassId;
  readonly effectNameKey = 'effects.gridSnow.name';
  readonly pointType = '2D-grid';
  readonly isStateful = true;
  readonly hasCycleReset = true;
  readonly parameters = new EffectParameterStorage();
  readonly spawnChance = this.parameters.register({
    id: 'spawn_chance',
    nameKey: 'effectParameters.gridSnow.spawnChance.label',
    descriptionKey: 'effectParameters.gridSnow.spawnChance.description',
    type: ParameterType.RANGE,
    value: 60,
    min: 0,
    max: 100,
    step: 1,
    unitKey: 'units.percent',
  });
  private readonly minWeight = this.parameters.register({
    id: 'min_weight',
    nameKey: 'effectParameters.gridSnow.minWeight.label',
    descriptionKey: 'effectParameters.gridSnow.minWeight.description',
    type: ParameterType.RANGE,
    value: 25,
    min: 1,
    max: 100,
    step: 1,
    unitKey: 'units.percent',
  });
  private readonly maxWeight = this.parameters.register({
    id: 'max_weight',
    nameKey: 'effectParameters.gridSnow.maxWeight.label',
    descriptionKey: 'effectParameters.gridSnow.maxWeight.description',
    type: ParameterType.RANGE,
    value: 65,
    min: 1,
    max: 100,
    step: 1,
    unitKey: 'units.percent',
    presentation: { minimumParameterId: 'min_weight' },
  });
  readonly parameterLayout = [
    { parameter: this.spawnChance.id },
    { parameter: this.minWeight.id },
    { parameter: this.maxWeight.id },
  ];

  createLogic() {
    return new GridSnowLogic(this);
  }

  getFlakeWeight(): number {
    const min = Math.round(this.minWeight.value);
    const max = Math.max(min, Math.round(this.maxWeight.value));
    return min + Math.floor(Math.random() * (max - min + 1));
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
    if (columns !== this.columns.length || rows !== this.rowCount) this.reset(columns, rows);

    this.advance(ctx.delta_time_ms);
    if (this.fadeElapsedMs !== undefined) {
      const brightness = 1 - this.fadeElapsedMs / FADE_DURATION_MS;
      return new Array<RgbFloat>(ctx.pixelCount).fill(whiteShade(brightness));
    }

    const weights = this.getPixelWeights();
    const colors = createBlackBuffer(ctx.pixelCount);
    for (const { index, column, row } of points) {
      const weight = weights[column * this.rowCount + row];
      if (weight > 0) colors[index] = whiteShade(Math.min(weight, FULL_WEIGHT) / FULL_WEIGHT);
    }
    return colors;
  }

  private reset(columns: number, rows: number): void {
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

    // Sample spawn chance on a fixed clock, independently of the render frame rate.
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
    if (Math.random() * 100 >= this.effect.spawnChance.value) return;
    const openColumns = [...this.columns.keys()].filter((column) => this.columns[column].surfaceRow >= 0);
    const column = openColumns[Math.floor(Math.random() * openColumns.length)];
    this.flakes.push({
      column,
      row: 0,
      rowsPerSecond: 4 + Math.random() * 6,
      weight: this.effect.getFlakeWeight(),
    });
  }

  private advanceFlakes(seconds: number): void {
    for (const flake of this.flakes) flake.row += flake.rowsPerSecond * seconds;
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
    for (const flake of this.flakes) {
      const row = Math.floor(flake.row);
      const next = flake.row - row;
      const index = flake.column * this.rowCount + row;
      weights[index] += flake.weight * (1 - next);
      if (next > 0 && row + 1 < this.rowCount) weights[index + 1] += flake.weight * next;
    }
    return weights;
  }
}

function whiteShade(brightness: number): RgbFloat {
  return { red: brightness, green: brightness, blue: brightness };
}
