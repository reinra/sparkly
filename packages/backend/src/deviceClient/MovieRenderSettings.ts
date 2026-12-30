import type { MovieOptionsResponse } from '@sparkly/common';
import type { DeviceHelper } from '../DeviceHelper';
import type { EffectWrapper } from '../EffectWrapper';
import { LedType } from '../color/Color8bit';
import { AnimationMode } from '../effects/Effect';
import { getFiniteEffectTiming } from '../render/Renderer';
import { DeviceRenderContext } from './DeviceRenderContext';

export const DEFAULT_MOVIE_LENGTH_LIMITS = { seconds: 600, cycles: 20 };

export async function getMovieRenderOptions(device: DeviceHelper, effect: EffectWrapper, maxFrames = 0) {
  const gestalt = await device.getGestalt();
  const maxFps = device.driver.loadMovie ? 60 : Math.max(1, Math.floor(gestalt.frame_rate || device.getMaxFps()));
  const fps = { min: 1, max: maxFps, value: Math.max(1, Math.min(maxFps, Math.floor(device.getMaxFps()))) };
  const speedMultiplier = effect.getCurrentSpeedMultiplier();
  const timing = getFiniteEffectTiming(new DeviceRenderContext(device, effect), gestalt.number_of_led, 1000);
  let length: MovieOptionsResponse['length'] = 'singleFrame';
  if (speedMultiplier > 0 && effect.effect.animationMode !== AnimationMode.Static) {
    if (timing.stopOnCycleEnd) {
      length = 'untilCycleEnds';
    } else if (timing.loopDurationMs > 0) {
      const secondsPerCycle = timing.loopDurationMs / (1000 * speedMultiplier);
      length = {
        cycles: {
          min: 1,
          max: Math.max(DEFAULT_MOVIE_LENGTH_LIMITS.cycles, Math.ceil(maxFrames / secondsPerCycle)),
          value: 3,
        },
        secondsPerCycle,
      };
    } else {
      length = { seconds: { min: 1, max: Math.max(DEFAULT_MOVIE_LENGTH_LIMITS.seconds, maxFrames), value: 30 } };
    }
  }
  return {
    speedMultiplier,
    fps,
    length,
    bytesPerFrame: gestalt.number_of_led * (gestalt.led_profile === LedType.RGB ? 3 : 4),
  };
}

export function resolveMovieOption(value: number | undefined, range: { min: number; max: number; value: number }) {
  if (value === undefined) return range.value;
  if (!Number.isInteger(value) || value < range.min || value > range.max) {
    throw new Error(`Movie setting must be an integer between ${range.min} and ${range.max}`);
  }
  return value;
}
