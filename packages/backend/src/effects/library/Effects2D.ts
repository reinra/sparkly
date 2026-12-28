import { EffectContinuity, EffectPurpose, RangeTrack } from '@sparkly/common';
import { ParameterType, hslColorValue, type RangeEffectParameter } from '../../ParameterTypes';
import { BLACK, type RgbFloat, lerp, blend } from '../../color/ColorFloat';
import { hslToRgbFloat, isNeutralWhenDimmed, multiplyIntensity } from '../../color/Hsl';
import { EffectParameterStorage } from '../../EffectParameters';
import {
  PixelPoint2D,
  type EffectContextLoop,
  type EffectContextSequence,
  EffectLogic,
  AnimationMode,
} from '../Effect';
import { PerPixelEffect, type StatelessEffect } from '../BaseEffects';
import type { EffectNameKey } from '../EffectName';
import { createBlackBuffer } from '../util/ArrayUtils';
import { NoiseGenerator } from '../util/NoiseUtils';
import { createPaletteSection } from '../util/Palette';

export class RainbowGradientEffect2D extends PerPixelEffect<AnimationMode.Loop, PixelPoint2D> {
  readonly purpose = EffectPurpose.Test;
  readonly skipInAutoRotate = true;
  readonly spatialContinuity = EffectContinuity.Continuous;
  readonly animationMode = AnimationMode.Loop;
  readonly effectClassId = 'rainbow_gradient_2d';
  pointType: '2D' = '2D';
  readonly effectId = 'rainbow_2d';
  readonly effectNameKey = 'effects.rainbow2d.name';
  getLoopDurationSeconds(ledCount: number): number {
    return 10;
  }
  renderPixel(ctx: EffectContextLoop, point: PixelPoint2D): RgbFloat {
    // We use the normalized 'distance' for a smooth gradient
    const hue = (ctx.phase + point.x) % 1.0;
    return hslToRgbFloat({ hue, saturation: point.y, lightness: 0.5 });
  }
}

export class PulseScanner implements StatelessEffect<AnimationMode.Loop, PixelPoint2D> {
  get isWhiteOnly(): boolean {
    return isNeutralWhenDimmed(this.color.color.asHsl());
  }

  readonly spatialContinuity = EffectContinuity.Continuous;
  readonly animationMode = AnimationMode.Loop;
  readonly effectClassId = 'pulse_scanner';
  pointType: '2D' = '2D';
  readonly isStateful: false = false;
  readonly effectId = 'pulse_scanner';
  readonly effectNameKey = 'effects.pulseScanner.name';
  readonly parameters = new EffectParameterStorage();
  private readonly color = this.parameters.register({
    id: 'color',
    nameKey: 'effectParameters.common.color.label',
    descriptionKey: 'effectParameters.common.color.description',
    type: ParameterType.COLOR,
    value: hslColorValue({ hue: 0.6, saturation: 1.0, lightness: 0.5 }),
  });
  readonly parameterLayout = [createPaletteSection(this.color.id)];

  getLoopDurationSeconds(ledCount: number): number {
    return 5;
  }
  createLogic: () => EffectLogic<AnimationMode.Loop, PixelPoint2D> = () => this;
  renderGlobal(ctx: EffectContextLoop, points: PixelPoint2D[]): RgbFloat[] {
    const centerX = 0.5,
      centerY = 0.5;
    const maxRadius = 0.7; // Reach the corners
    const currentRadius = ctx.phase * maxRadius;
    const thickness = 0.1;

    const buffer = createBlackBuffer(points.length);
    for (const pt of points) {
      const dist = Math.sqrt((pt.x - centerX) ** 2 + (pt.y - centerY) ** 2);

      // Calculate how close the LED is to the ring edge
      // This creates a "peak" of brightness at currentRadius
      const edgeDist = Math.abs(dist - currentRadius);
      const intensity = Math.max(0, 1.0 - edgeDist / thickness);

      // Fade out as the ring gets larger
      const alpha = intensity * (1.0 - ctx.phase);

      buffer[pt.index] = hslToRgbFloat(multiplyIntensity(this.color.color.asHsl(), alpha));
    }
    return buffer;
  }
}

type NoiseAnimationMode = AnimationMode.Loop | AnimationMode.Sequence;
type NoiseAnimationContext = EffectContextLoop | EffectContextSequence;

export class Slime implements StatelessEffect<NoiseAnimationMode, PixelPoint2D> {
  readonly spatialContinuity = EffectContinuity.Continuous;
  readonly usesRandomness = true;
  readonly animationMode: NoiseAnimationMode = AnimationMode.Loop;
  readonly effectClassId: string = 'slime';
  pointType: '2D' = '2D';
  readonly isStateful: false = false;
  readonly effectId: string = 'slime';
  readonly effectNameKey: EffectNameKey = 'effects.slime.name';
  readonly parameters = new EffectParameterStorage();
  private readonly hueShift = this.parameters.register({
    id: 'hueShift',
    nameKey: 'effectParameters.common.hueShift.label',
    descriptionKey: 'effectParameters.slime.hueShift.description',
    type: ParameterType.RANGE,
    value: 0,
    min: 0,
    max: 1,
    step: 0.01,
    presentation: {
      track: RangeTrack.HUE,
      referenceValue: 0,
      referenceDescriptionKey: 'effectParameters.common.hueShift.reference',
    },
  });
  private readonly darkAreas = this.parameters.register(createDarkAreasParameter());
  private readonly noise = new NoiseGenerator();
  private readonly darkAreaNoise = new NoiseGenerator();

  getLoopDurationSeconds(ledCount: number): number {
    return 5;
  }
  createLogic: () => EffectLogic<NoiseAnimationMode, PixelPoint2D> = () => this;
  renderGlobal(ctx: NoiseAnimationContext, points: PixelPoint2D[]): RgbFloat[] {
    const [nz, nw] = getNoiseAnimationCoordinates(this.noise, ctx, this.getLoopDurationSeconds(points.length));

    const buffer = createBlackBuffer(points.length);
    for (const pt of points) {
      // Scale coordinates to control "blob" size
      const noiseVal = this.noise.get4D(pt.x * 2, pt.y * 2, nz, nw);

      // Use noise to pick a Hue with hue shift
      const hue = (this.noise.normalize(noiseVal) + this.hueShift.value) % 1.0;
      const lightness = getDarkAreaLightness(this.darkAreaNoise, pt, nz, nw, this.darkAreas.value);
      buffer[pt.index] = hslToRgbFloat({ hue, saturation: 0.8, lightness });
    }
    return buffer;
  }
}

export class ContinuousSlime extends Slime {
  override readonly animationMode = AnimationMode.Sequence;
  override readonly effectClassId = 'slime_continuous';
  override readonly effectId = this.effectClassId;
  override readonly effectNameKey = 'effects.slimeContinuous.name';
}

export class CloudsEffect implements StatelessEffect<AnimationMode.Sequence, PixelPoint2D> {
  get isWhiteOnly(): boolean {
    return isNeutralWhenDimmed(this.color.color.asHsl());
  }

  readonly spatialContinuity = EffectContinuity.Continuous;
  readonly usesRandomness = true;
  readonly animationMode = AnimationMode.Sequence;
  readonly effectClassId = 'clouds';
  pointType: '2D' = '2D';
  readonly effectId = 'clouds';
  readonly effectNameKey = 'effects.clouds.name';
  readonly parameters = new EffectParameterStorage();
  private readonly color = this.parameters.register({
    id: 'color',
    nameKey: 'effectParameters.common.color.label',
    descriptionKey: 'effectParameters.clouds.color.description',
    type: ParameterType.COLOR,
    value: hslColorValue({ hue: 0.55, saturation: 0.3, lightness: 0.8 }),
  });
  readonly parameterLayout = [createPaletteSection(this.color.id)];

  readonly isStateful: false = false;
  private noise = new NoiseGenerator();

  createLogic: () => EffectLogic<AnimationMode.Sequence, PixelPoint2D> = () => this;
  renderGlobal(ctx: EffectContextSequence, points: PixelPoint2D[]): RgbFloat[] {
    const buffer = createBlackBuffer(points.length);

    for (const pt of points) {
      // Animate by scrolling through the Z dimension of 3D noise
      const noiseVal = this.noise.get3D(pt.x * 3, pt.y * 3, ctx.time_ms * 0.0002);

      // Use noise for brightness (clouds are white/blue)
      const brightness = this.noise.map(noiseVal, 0.2, 1.0);

      buffer[pt.index] = hslToRgbFloat(multiplyIntensity(this.color.color.asHsl(), brightness));
    }
    return buffer;
  }
}

export class PlasmaEffect implements StatelessEffect<NoiseAnimationMode, PixelPoint2D> {
  readonly spatialContinuity = EffectContinuity.Continuous;
  readonly usesRandomness = true;
  readonly animationMode: NoiseAnimationMode = AnimationMode.Loop;
  readonly effectClassId: string = 'plasma';
  pointType: '2D' = '2D';
  readonly isStateful: false = false;
  readonly effectId: string = 'plasma';
  readonly effectNameKey: EffectNameKey = 'effects.plasma.name';
  readonly parameters = new EffectParameterStorage();
  private readonly hueShift = this.parameters.register({
    id: 'hueShift',
    nameKey: 'effectParameters.common.hueShift.label',
    descriptionKey: 'effectParameters.plasma.hueShift.description',
    type: ParameterType.RANGE,
    value: 0,
    min: 0,
    max: 1,
    step: 0.01,
    presentation: {
      track: RangeTrack.HUE,
      referenceValue: 0,
      referenceDescriptionKey: 'effectParameters.common.hueShift.reference',
    },
  });
  private readonly darkAreas = this.parameters.register(createDarkAreasParameter());
  private readonly noise = new NoiseGenerator();
  private readonly darkAreaNoise = new NoiseGenerator();

  getLoopDurationSeconds(ledCount: number): number {
    return 8;
  }
  createLogic: () => EffectLogic<NoiseAnimationMode, PixelPoint2D> = () => this;
  renderGlobal(ctx: NoiseAnimationContext, points: PixelPoint2D[]): RgbFloat[] {
    const buffer = createBlackBuffer(points.length);
    const [nz, nw] = getNoiseAnimationCoordinates(this.noise, ctx, this.getLoopDurationSeconds(points.length));

    for (const pt of points) {
      // Combine multiple noise layers at different scales for complex patterns
      const noise1 = this.noise.get4D(pt.x * 2, pt.y * 2, nz, nw);
      const noise2 = this.noise.get4D(pt.x * 4, pt.y * 4, nz * 0.5, nw * 0.5);
      const noise3 = this.noise.get4D(pt.x * 8, pt.y * 8, nz * 0.25, nw * 0.25);

      // Blend the noise layers
      const combined = (noise1 + noise2 * 0.5 + noise3 * 0.25) / 1.75;

      // Map to rainbow colors with hue shift
      const hue = (this.noise.normalize(combined) + this.hueShift.value) % 1.0;
      const lightness = getDarkAreaLightness(this.darkAreaNoise, pt, nz, nw, this.darkAreas.value);
      buffer[pt.index] = hslToRgbFloat({ hue, saturation: 1.0, lightness });
    }
    return buffer;
  }
}

export class ContinuousPlasmaEffect extends PlasmaEffect {
  override readonly animationMode = AnimationMode.Sequence;
  override readonly effectClassId = 'plasma_continuous';
  override readonly effectId = this.effectClassId;
  override readonly effectNameKey = 'effects.plasmaContinuous.name';
}

function getNoiseAnimationCoordinates(
  noise: NoiseGenerator,
  ctx: NoiseAnimationContext,
  loopDurationSeconds: number
): [number, number] {
  if ('phase' in ctx) return noise.getLoopCoordinates(ctx.phase);

  const loopDurationMs = loopDurationSeconds * 1000;
  const movieDurationMs = ctx.movie_loop_duration_ms;
  if (movieDurationMs) {
    // Scale the circle to the clip length to keep the same travel speed as live motion.
    const radius = (movieDurationMs / loopDurationMs) * 0.5;
    const phase = (ctx.time_ms % movieDurationMs) / movieDurationMs;
    const [nz, nw] = noise.getLoopCoordinates(phase, radius);
    return [nz, 0.5 + (nw - radius)];
  }
  return [(ctx.time_ms / loopDurationMs) * Math.PI, 0.5];
}

function createDarkAreasParameter(): RangeEffectParameter {
  return {
    id: 'darkAreas',
    nameKey: 'effectParameters.common.darkAreas.label',
    descriptionKey: 'effectParameters.common.darkAreas.description',
    type: ParameterType.RANGE,
    value: 0,
    min: 0,
    max: 100,
    step: 1,
    unitKey: 'units.percent',
    presentation: { track: RangeTrack.DARK_AREAS, endpointIcons: 'dark-areas' },
  };
}

function getDarkAreaLightness(
  noise: NoiseGenerator,
  point: PixelPoint2D,
  nz: number,
  nw: number,
  darkAreas: number
): number {
  if (darkAreas === 0) return 0.5;
  if (darkAreas === 100) return 0;

  // Keep the mask's loop boundary away from a simplex lattice plane shared by the grid.
  const mask = noise.normalize(noise.get4D(point.x * 2, point.y * 2, nz + 0.37, nw + 0.19));
  const edgeWidth = 0.1;
  // Move the entire fade across the noise range, from fully lit to fully dark.
  const blackThreshold = (darkAreas / 100) * (1 + edgeWidth) - edgeWidth;
  const edge = Math.max(0, Math.min(1, (mask - blackThreshold) / edgeWidth));
  return 0.5 * edge * edge * (3 - 2 * edge);
}
