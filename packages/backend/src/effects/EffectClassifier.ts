import {
  EffectAreaLayout,
  EffectContinuity,
  EffectPurpose,
  EffectRandomness,
  EffectSpace,
  EffectTime,
  type EffectClassification,
} from '@sparkly/common';
import type { EffectWrapper } from '../EffectWrapper';
import { AnimationMode, type EffectLoop, type EffectSequence, type PixelPoint, type PixelPointType } from './Effect';

const areaLayouts: Partial<Record<PixelPointType, EffectClassification['areaLayout']>> = {
  '2D': EffectAreaLayout.XY,
  '2D-grid': EffectAreaLayout.Curtain,
  graph: EffectAreaLayout.Graph,
};

const timeByMode: Record<AnimationMode, EffectClassification['time']> = {
  [AnimationMode.Static]: EffectTime.Static,
  [AnimationMode.Loop]: EffectTime.Cyclic,
  [AnimationMode.Sequence]: EffectTime.Ongoing,
};

export function classifyEffect(wrapper: EffectWrapper): EffectClassification {
  const { effect } = wrapper;
  const areaLayout = areaLayouts[effect.pointType] ?? null;
  const space = effect.isSpatiallyUniform ? EffectSpace.Uniform : areaLayout ? EffectSpace.Area : EffectSpace.String;
  const cycleReset =
    effect.animationMode === AnimationMode.Sequence && (effect as EffectSequence<PixelPoint>).hasCycleReset === true;
  return {
    time: effect.timeBehavior ?? (cycleReset ? EffectTime.Restarting : timeByMode[effect.animationMode]),
    space,
    areaLayout: space === EffectSpace.Area ? areaLayout : null,
    continuity: space === EffectSpace.Uniform ? null : (effect.spatialContinuity ?? EffectContinuity.Discrete),
    randomness: effect.usesRandomness ? EffectRandomness.Random : EffectRandomness.Deterministic,
    purpose: effect.purpose ?? EffectPurpose.Decorative,
    stateful: effect.isStateful,
    cycleReset,
    pixelGrouping: wrapper.supportsPixelGrouping,
    autoRotate: !effect.skipInAutoRotate,
  };
}

/**
 * Returns playback seconds for a fixed cycle whose duration the renderer exposes. Uses the virtual pixel count
 * after LED grouping and adjusts for playback speed. A Sequence can be classified as cyclic without exposing a duration.
 */
export function getEffectCycleSeconds(wrapper: EffectWrapper, ledCount: number): number | undefined {
  const { effect } = wrapper;
  if (effect.animationMode !== AnimationMode.Loop || (effect.timeBehavior ?? EffectTime.Cyclic) !== EffectTime.Cyclic) {
    return;
  }

  const { pixelCount } = wrapper.getPixelLayout(ledCount);
  const duration = (effect as EffectLoop<PixelPoint>).getLoopDurationSeconds(pixelCount);
  const seconds = duration / wrapper.getCurrentSpeedMultiplier();
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}
