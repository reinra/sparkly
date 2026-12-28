import { RangeTrack } from '@sparkly/common';
import { type RgbFloat, BLACK, lerp } from '../../color/ColorFloat';
import {
  EffectParameterStorage,
  EffectParameterView,
  MultiParameterStorageView,
  prefixParameterLayout,
} from '../../EffectParameters';
import { ParameterType } from '../../ParameterTypes';
import { AnimationMode, type EffectLoop, type EffectContextLoop, type PixelPoint1D, type EffectLogic } from '../Effect';
import { createBlackBuffer, createShuffledIndices, shuffleParallel } from '../util/ArrayUtils';
import { EasingParameters } from '../util/EasingMode';
import { PaletteParameters } from '../util/Palette';

const CUSTOM_PREFIX = 'custom.';
const PALETTE_PREFIX = 'palette.';
const EASING_PREFIX = 'easing.';

/** Number of snapshots (and transition segments) per loop. */
const SEGMENT_COUNT = 2;

/**
 * Phase-based random dots that loops seamlessly.
 * Pre-generates SEGMENT_COUNT random snapshots and crossfades between them.
 * The last segment transitions back to the first snapshot, ensuring a seamless loop.
 */
export class RandomDotsLoopEffect implements EffectLoop<PixelPoint1D> {
  get isWhiteOnly(): boolean {
    return this.palette.isWhiteOnly;
  }

  readonly usesRandomness = true;
  readonly animationMode = AnimationMode.Loop;
  readonly effectClassId = 'random_dots_loop';
  pointType: '1D' = '1D';
  isStateful: boolean = true;
  readonly effectId = 'random_dots_loop';
  readonly effectNameKey = 'effects.randomDotsLoop.name';

  readonly customParams = new EffectParameterStorage();
  private readonly coverage = this.customParams.register({
    id: 'coverage',
    nameKey: 'effectParameters.common.coverage.label',
    descriptionKey: 'effectParameters.common.approximateCoverage.description',
    type: ParameterType.RANGE,
    value: 50,
    min: 0,
    max: 100,
    unitKey: 'units.percent',
    presentation: { track: RangeTrack.DENSITY, minLabel: 'Sparse', maxLabel: 'Dense' },
  });

  readonly palette = new PaletteParameters();
  readonly easing = new EasingParameters();

  public readonly parameters = new MultiParameterStorageView(
    new Map<string, EffectParameterView>([
      [CUSTOM_PREFIX, this.customParams],
      [PALETTE_PREFIX, this.palette.parameters],
      [EASING_PREFIX, this.easing.parameters],
    ])
  );

  readonly parameterLayout = [
    ...prefixParameterLayout(CUSTOM_PREFIX, [{ parameter: this.coverage.id }]),
    ...prefixParameterLayout(PALETTE_PREFIX, [this.palette.parameterSection]),
    ...prefixParameterLayout(EASING_PREFIX, this.easing.parameterLayout),
  ];

  getLoopDurationSeconds(ledCount: number): number {
    return ledCount / 2;
  }

  getMaxLitCount(ledCount: number): number {
    return Math.max(1, Math.round(ledCount * (this.coverage.value / 100)));
  }

  createLogic: () => EffectLogic<AnimationMode.Loop, PixelPoint1D> = () => new RandomDotsLoopLogic(this);
}

/** Pre-computed transition info for one segment. */
interface SegmentTransition {
  /** LED indices that change between snapshots, in shuffled order. */
  readonly indices: number[];
  /** From-color for each changing LED (parallel to indices). */
  readonly fromColors: RgbFloat[];
  /** To-color for each changing LED (parallel to indices). */
  readonly toColors: RgbFloat[];
}

class RandomDotsLoopLogic implements EffectLogic<AnimationMode.Loop, PixelPoint1D> {
  private snapshots: RgbFloat[][] = [];
  private transitions: SegmentTransition[] = [];
  private initialized = false;
  private lastLedCount = 0;

  constructor(private readonly config: RandomDotsLoopEffect) {}

  private generateSnapshot(total: number): RgbFloat[] {
    const litCount = this.config.getMaxLitCount(total);
    const buffer = createBlackBuffer(total);

    const indices = createShuffledIndices(total);

    for (let i = 0; i < litCount; i++) {
      buffer[indices[i]] = this.config.palette.palette.nextColor().asRgb();
    }

    return buffer;
  }

  /** Build a shuffled list of LED indices that differ between two snapshots. */
  private buildTransition(from: RgbFloat[], to: RgbFloat[]): SegmentTransition {
    const indices: number[] = [];
    const fromColors: RgbFloat[] = [];
    const toColors: RgbFloat[] = [];

    for (let i = 0; i < from.length; i++) {
      if (from[i] !== to[i]) {
        indices.push(i);
        fromColors.push(from[i]);
        toColors.push(to[i]);
      }
    }

    // Shuffle the change order
    shuffleParallel(indices, fromColors, toColors);

    return { indices, fromColors, toColors };
  }

  private initialize(total: number): void {
    this.snapshots = [];
    for (let i = 0; i < SEGMENT_COUNT; i++) {
      this.snapshots.push(this.generateSnapshot(total));
    }

    this.transitions = [];
    for (let i = 0; i < SEGMENT_COUNT; i++) {
      this.transitions.push(this.buildTransition(this.snapshots[i], this.snapshots[(i + 1) % SEGMENT_COUNT]));
    }

    this.initialized = true;
    this.lastLedCount = total;
  }

  renderGlobal(ctx: EffectContextLoop, _points: PixelPoint1D[]): RgbFloat[] {
    const total = ctx.pixelCount;
    if (!this.initialized || this.lastLedCount !== total) {
      this.initialize(total);
    }

    // Determine which segment we're in and the progress within it
    const segPhase = ctx.phase * SEGMENT_COUNT;
    const segIndex = Math.min(Math.floor(segPhase), SEGMENT_COUNT - 1);
    const progress = segPhase - segIndex;

    // Start from the "from" snapshot
    const from = this.snapshots[segIndex];
    const buffer: RgbFloat[] = from.slice();

    const transition = this.transitions[segIndex];
    const changeCount = transition.indices.length;
    if (changeCount === 0) return buffer;

    const easingIn = this.config.easing.getInEasingFunction();
    const easingOut = this.config.easing.getOutEasingFunction();

    // Each LED gets an equal window within the segment to transition
    const scaledProgress = progress * changeCount;
    const currentLedIdx = Math.min(Math.floor(scaledProgress), changeCount - 1);
    const ledProgress = scaledProgress - currentLedIdx;

    // LEDs before current: already fully transitioned to target
    for (let i = 0; i < currentLedIdx; i++) {
      buffer[transition.indices[i]] = transition.toColors[i];
    }

    // Current LED: transitioning with easing
    {
      const idx = transition.indices[currentLedIdx];
      const fromColor = transition.fromColors[currentLedIdx];
      const toColor = transition.toColors[currentLedIdx];

      if (fromColor === BLACK) {
        const t = easingIn(ledProgress);
        buffer[idx] = lerp(BLACK, toColor, t);
      } else if (toColor === BLACK) {
        const brightness = easingOut(ledProgress);
        buffer[idx] = brightness > 0 ? lerp(BLACK, fromColor, brightness) : BLACK;
      } else {
        const t = easingIn(ledProgress);
        buffer[idx] = lerp(fromColor, toColor, t);
      }
    }

    // LEDs after current: still at from-color (already in buffer from slice)

    return buffer;
  }
}
