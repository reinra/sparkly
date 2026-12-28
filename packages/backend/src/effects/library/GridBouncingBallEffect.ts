import { EffectTime } from '@sparkly/common';
import { EffectParameterStorage } from '../../EffectParameters';
import { createPresetFactoryForSingleParameter } from '../../EffectWrapper';
import { ParameterType, type OptionEffectParameter } from '../../ParameterTypes';
import { WHITE, type RgbFloat } from '../../color/ColorFloat';
import {
  AnimationMode,
  type EffectContextSequence,
  type EffectLogic,
  type EffectPreset,
  type EffectSequence,
  type PixelPoint2DGrid,
} from '../Effect';
import { createBlackBuffer, createShuffledIndices } from '../util/ArrayUtils';

const BOUNCE_DURATION_MS = 1600;
const TOP_STEP_DURATION_MS = 90;

enum ColumnMode {
  Incremental = 'incremental',
  Random = 'random',
}

export class GridBouncingBallEffect implements EffectSequence<PixelPoint2DGrid> {
  readonly isWhiteOnly = true;
  // The number of columns and the selected mode fix the duration even when the column order is random.
  readonly timeBehavior = EffectTime.Cyclic;
  get usesRandomness(): boolean {
    return this.usesRandomColumns;
  }
  readonly animationMode = AnimationMode.Sequence;
  readonly effectClassId = 'grid_bouncing_ball';
  readonly pointType = '2D-grid';
  readonly isStateful = true;
  readonly hasCycleReset = true;
  readonly parameters = new EffectParameterStorage();
  private readonly columnMode: OptionEffectParameter = this.parameters.register({
    id: 'column_mode',
    nameKey: 'effectParameters.gridBouncingBall.columnMode.label',
    descriptionKey: 'effectParameters.gridBouncingBall.columnMode.description',
    type: ParameterType.OPTION,
    value: ColumnMode.Incremental,
    options: [
      {
        value: ColumnMode.Incremental,
        labelKey: 'effectParameters.gridBouncingBall.columnMode.options.incremental.label',
      },
      { value: ColumnMode.Random, labelKey: 'effectParameters.common.randomOption.label' },
    ],
  });
  readonly parameterLayout = [{ parameter: this.columnMode.id }];

  getPresets(): EffectPreset[] {
    const preset = createPresetFactoryForSingleParameter(this.columnMode.id);
    return [
      preset('grid_bouncing_ball', 'effects.gridBouncingBall.name', ColumnMode.Incremental),
      preset('grid_bouncing_ball_random', 'effects.gridBouncingBallRandom.name', ColumnMode.Random),
    ];
  }

  get usesRandomColumns(): boolean {
    return this.columnMode.value === ColumnMode.Random;
  }

  createLogic() {
    return new GridBouncingBallLogic(this);
  }
}

class GridBouncingBallLogic implements EffectLogic<AnimationMode.Sequence, PixelPoint2DGrid> {
  cycleJustCompleted = false;
  private randomCycle?: { index: number; columns: number[] };

  constructor(private readonly effect: GridBouncingBallEffect) {}

  renderGlobal(ctx: EffectContextSequence, points: PixelPoint2DGrid[]): RgbFloat[] {
    let lastColumn = 0;
    let lastRow = 0;
    for (const point of points) {
      lastColumn = Math.max(lastColumn, point.column);
      lastRow = Math.max(lastRow, point.row);
    }

    const random = this.effect.usesRandomColumns;
    const bouncesPerCycle = random ? lastColumn + 1 : Math.max(1, lastColumn * 2);
    const bounceDuration = BOUNCE_DURATION_MS + (random ? lastColumn * TOP_STEP_DURATION_MS : 0);
    const cycleDuration = bouncesPerCycle * bounceDuration;
    const cycleTime = ctx.time_ms % cycleDuration;
    this.cycleJustCompleted = ctx.time_ms >= cycleDuration && cycleTime < ctx.delta_time_ms;

    const bounce = Math.floor(cycleTime / bounceDuration);
    const columns = random ? this.getRandomColumns(lastColumn, Math.floor(ctx.time_ms / cycleDuration)) : undefined;
    const from = columns?.[bounce] ?? Math.min(bounce, bouncesPerCycle - bounce);
    const to = columns?.[bounce + 1] ?? Math.min(bounce + 1, bouncesPerCycle - bounce - 1);
    const elapsed = cycleTime % bounceDuration;
    const topDuration = random ? Math.abs(to - from) * TOP_STEP_DURATION_MS : 0;
    const legDuration = (bounceDuration - topDuration) / 2;
    const topElapsed = elapsed - legDuration;
    const columnProgress =
      topDuration > 0 ? Math.min(1, Math.max(0, topElapsed / topDuration)) : Number(topElapsed >= 0);
    const column = Math.round(from + (to - from) * columnProgress);
    const distanceFromApex = Math.max(0, -topElapsed, topElapsed - topDuration) / legDuration;
    const row = Math.round(lastRow * distanceFromApex ** 2);

    const colors = createBlackBuffer(ctx.pixelCount);
    const ball = points.find((point) => point.column === column && point.row === row);
    if (ball) colors[ball.index] = WHITE;
    return colors;
  }

  private getRandomColumns(lastColumn: number, cycleIndex: number): number[] {
    if (this.randomCycle?.index === cycleIndex && this.randomCycle.columns.length === lastColumn + 2) {
      return this.randomCycle.columns;
    }

    // Visit every column in a shuffled order and return to the start for seamless movie loops.
    const columns = [0, ...createShuffledIndices(lastColumn).map((index) => index + 1), 0];
    this.randomCycle = { index: cycleIndex, columns };
    return columns;
  }
}
