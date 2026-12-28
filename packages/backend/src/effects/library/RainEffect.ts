import { type RgbFloat, BLACK, lerp } from '../../color/ColorFloat';
import { isNeutralColor } from '../../color/Color';
import { BLUE_HSL_COLOR, hslToRgbFloat, randomColorMaxSaturation } from '../../color/Hsl';
import { EffectParameterStorage } from '../../EffectParameters';
import { ParameterType, hslColorValue } from '../../ParameterTypes';
import {
  AnimationMode,
  type EffectSequence,
  type PixelPoint1D,
  EffectLogic,
  type EffectContextSequence,
} from '../Effect';
import { createBlackBuffer } from '../util/ArrayUtils';
import { createPaletteSection } from '../util/Palette';

abstract class BaseRainEffect implements EffectSequence<PixelPoint1D> {
  readonly usesRandomness = true;
  readonly animationMode = AnimationMode.Sequence;
  abstract readonly effectClassId: string;
  pointType: '1D' = '1D';
  isStateful: boolean = true;
  readonly parameters = new EffectParameterStorage();
  readonly probability = this.parameters.register({
    id: 'probability',
    nameKey: 'effectParameters.baseRain.probability.label',
    descriptionKey: 'effectParameters.baseRain.probability.description',
    type: ParameterType.RANGE,
    value: 50,
    min: 0,
    max: 100,
    unitKey: 'units.percent',
    presentation: { endpointIcons: 'raindrop-chance' },
  });
  createLogic: () => EffectLogic<AnimationMode.Sequence, PixelPoint1D> = () => new RainEffectLogic(this);
  abstract nextColor(): RgbFloat;
}

export class SingleColorRainEffect extends BaseRainEffect {
  get isWhiteOnly(): boolean {
    return isNeutralColor(this.color.color);
  }

  readonly effectClassId = 'rain_single_color';
  readonly effectId = 'rain_single_color';
  readonly effectNameKey = 'effects.rainSingleColor.name';
  readonly color = this.parameters.register({
    id: 'color',
    nameKey: 'effectParameters.common.color.label',
    descriptionKey: 'effectParameters.common.color.description',
    type: ParameterType.COLOR,
    value: hslColorValue(BLUE_HSL_COLOR),
  });
  readonly parameterLayout = [{ parameter: this.probability.id }, createPaletteSection(this.color.id)];

  nextColor(): RgbFloat {
    return this.color.color.asRgb();
  }
}

export class MultiColorRainEffect extends BaseRainEffect {
  readonly effectClassId = 'rain_multi_color';
  readonly effectId = 'rain_multi_color';
  readonly effectNameKey = 'effects.rainMultiColor.name';
  nextColor(): RgbFloat {
    return hslToRgbFloat(randomColorMaxSaturation());
  }
}
interface Particle {
  position: number;
  velocity: number;
  color: RgbFloat;
}
class RainEffectLogic implements EffectLogic<AnimationMode.Sequence, PixelPoint1D> {
  private particles: Particle[] = [];
  constructor(private readonly config: BaseRainEffect) {}
  renderGlobal(ctx: EffectContextSequence, points: PixelPoint1D[]): RgbFloat[] {
    // 1. Move existing particles based on velocity and time passed
    this.particles.forEach((p) => {
      p.position += (p.velocity * ctx.delta_time_ms) / 1000;
    });

    // 2. Remove off-screen particles
    this.particles = this.particles.filter((p) => p.position < ctx.pixelCount);

    // 3. Add new particles "randomly" using a Seeded PRNG
    if (Math.random() < this.config.probability.value / 100) {
      this.particles.push({ position: 0, velocity: Math.random() * 10, color: this.config.nextColor() });
    }

    const buffer = createBlackBuffer(points.length);

    // Draw particles
    for (const p of this.particles) {
      const idx = Math.floor(p.position);
      if (idx >= 0 && idx < buffer.length) {
        const previous = buffer[idx];
        buffer[idx] = previous === BLACK ? p.color : lerp(previous, p.color, 0.5); // Blend with existing color for a nicer look
      }
    }
    return buffer;
  }
}
