import { RangeTrack } from '@sparkly/common';
import { type RgbFloat, BLACK } from '../../color/ColorFloat';
import {
  EffectParameterStorage,
  EffectParameterView,
  MultiParameterStorageView,
  prefixParameterLayout,
} from '../../EffectParameters';
import { ParameterType } from '../../ParameterTypes';
import {
  AnimationMode,
  type EffectStatic,
  type EffectContextStatic,
  type PixelPoint1D,
  type EffectLogic,
} from '../Effect';
import { createBlackBuffer, createShuffledIndices } from '../util/ArrayUtils';
import { PaletteParameters } from '../util/Palette';

const CUSTOM_PREFIX = 'custom.';
const PALETTE_PREFIX = 'palette.';

/**
 * Static random dots — generates a single frame with randomly placed colored dots.
 * Coverage controls what percentage of LEDs are lit.
 */
export class RandomDotsStaticEffect implements EffectStatic<PixelPoint1D> {
  get isWhiteOnly(): boolean {
    return this.palette.isWhiteOnly;
  }

  readonly usesRandomness = true;
  readonly animationMode = AnimationMode.Static;
  readonly effectClassId = 'random_dots_static';
  pointType: '1D' = '1D';
  isStateful: boolean = true;
  readonly effectId = 'random_dots_static';
  readonly effectNameKey = 'effects.randomDotsStatic.name';

  private dirty: boolean = true;
  private readonly invalidate = () => {
    this.dirty = true;
  };

  readonly customParams = new EffectParameterStorage();
  private readonly coverage = this.customParams.register(
    {
      id: 'coverage',
      nameKey: 'effectParameters.common.coverage.label',
      descriptionKey: 'effectParameters.common.approximateCoverage.description',
      type: ParameterType.RANGE,
      value: 50,
      min: 0,
      max: 100,
      unitKey: 'units.percent',
      presentation: { track: RangeTrack.DENSITY, minLabel: 'Sparse', maxLabel: 'Dense' },
    },
    this.invalidate
  );

  readonly palette = new PaletteParameters();

  public readonly parameters = new MultiParameterStorageView(
    new Map<string, EffectParameterView>([
      [CUSTOM_PREFIX, this.customParams],
      [PALETTE_PREFIX, this.palette.parameters],
    ])
  );

  readonly parameterLayout = [
    ...prefixParameterLayout(CUSTOM_PREFIX, [{ parameter: this.coverage.id }]),
    ...prefixParameterLayout(PALETTE_PREFIX, [this.palette.parameterSection]),
  ];

  constructor() {
    const origOnUpdate = this.palette.onUpdate.bind(this.palette);
    this.palette.onUpdate = () => {
      origOnUpdate();
      this.invalidate();
    };
  }

  createLogic(): EffectLogic<AnimationMode.Static, PixelPoint1D> {
    let cachedBuffer: RgbFloat[] | null = null;
    let cachedTotal: number = 0;

    return {
      renderGlobal: (_ctx: EffectContextStatic, points: PixelPoint1D[]): RgbFloat[] => {
        const total = points.length;

        if (cachedBuffer && cachedTotal === total && !this.dirty) {
          return cachedBuffer;
        }
        this.dirty = false;

        const litCount = Math.max(1, Math.round(total * (this.coverage.value / 100)));
        const buffer = createBlackBuffer(total);

        // Build shuffled indices and pick the first litCount
        const indices = createShuffledIndices(total);

        for (let i = 0; i < litCount; i++) {
          buffer[indices[i]] = this.palette.palette.nextColor().asRgb();
        }

        cachedBuffer = buffer;
        cachedTotal = total;
        return buffer;
      },
    };
  }
}
