import type { RgbFloat } from '../color/ColorFloat';
import type { LedType, Rgb24 } from '../color/Color8bit';
import type { PixelPoint1D, PixelPoint2D, AnyEffect } from '../effects/Effect';
import type { LedMapper, LedMappingOutput } from './LedMapper';
import type { PixelLayout } from './PixelLayout';

// ── Interface ─────────────────────────────────────────────────────────

/**
 * Rendering-level abstraction that bundles everything the renderer and
 * effect launcher need without knowing *where* a value is stored
 * (per-device, per-effect, or per-device+effect combination).
 */
export interface RenderContext {
  /** The effect to render. */
  readonly effect: AnyEffect;

  /** Human-readable name of the effect. */
  readonly effectName: string;

  /** Number of LEDs on the device. */
  getNumberOfLeds(): Promise<number>;

  /** LED profile type (rgb, rgbw, …). */
  getLedProfile(): Promise<LedType>;

  /** LED points appropriate for the current effect type and mapping mode. */
  getPoints(layout: PixelLayout): Promise<PixelPoint1D[] | PixelPoint2D[]>;
  /** Map the effect's virtual pixels to the device's physical LEDs. */
  getPixelLayout(ledCount: number): PixelLayout;

  /** Convert float colours to 8-bit applying gamma / temperature corrections. */
  floatTo8bitColor(colors: RgbFloat[]): Rgb24[];

  /** Minimum time between frames in milliseconds (derived from max FPS). */
  getMinFrameTimeMs(): number;

  /** Current speed multiplier for the effect. */
  getCurrentSpeedMultiplier(): number;

  /** Number of loop cycles to render when sending effect as a movie. */
  getLoopCycles(): number;

  /** Get the LED index mapping for the chosen output. */
  getLedMapper(output: LedMappingOutput): Promise<LedMapper>;
}
