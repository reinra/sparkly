import { EffectContinuity, EffectPurpose, EffectTime } from '@sparkly/common';
import { createPresetFactoryForSingleParameter } from '../../EffectWrapper';
import { ColorMode, ParameterType, hslColorValue } from '../../ParameterTypes';
import { BLACK, lerp, WHITE, RED, type RgbFloat } from '../../color/ColorFloat';
import { isNeutralColor } from '../../color/Color';
import {
  BLACK_HSL_COLOR,
  BLUE_HSL_COLOR,
  DEFAULT_HSL_COLOR,
  GREEN_HSL_COLOR,
  hslToRgbFloat,
  isNeutralWhenDimmed,
  lerpHsl,
  multiplyIntensity,
  RED_HSL_COLOR,
  WHITE_HSL_COLOR,
  YELLOW_HSL_COLOR,
} from '../../color/Hsl';
import {
  EffectParameterStorage,
  type EffectParameterView,
  MultiParameterStorageView,
  prefixParameterLayout,
} from '../../EffectParameters';
import {
  AnimationMode,
  type EffectContextStatic,
  type EffectContextLoop,
  type EffectContextSequence,
  type EffectLoop,
  type PixelPoint1D,
  EffectLogic,
  PixelPointType,
  EffectPreset,
} from '../Effect';
import { BaseSameColorEffect, PerPixelEffect, type StatelessEffect } from '../BaseEffects';
import { createBlackBuffer } from '../util/ArrayUtils';
import { backAndForthPhaseWithPause } from '../util/PhaseUtis';
import { createPaletteSection, PaletteParameters } from '../util/Palette';

const CUSTOM_PREFIX = 'custom.';
const PALETTE_PREFIX = 'palette.';

export class StaticSingleColorEffect extends BaseSameColorEffect<AnimationMode.Static> {
  get isWhiteOnly(): boolean {
    return isNeutralColor(this.color.color);
  }

  readonly animationMode = AnimationMode.Static;
  readonly effectClassId = 'static_single_color';
  readonly parameters = new EffectParameterStorage();
  private readonly color = this.parameters.register({
    id: 'color',
    nameKey: 'effectParameters.common.color.label',
    descriptionKey: 'effectParameters.common.color.description',
    type: ParameterType.COLOR,
    value: hslColorValue(DEFAULT_HSL_COLOR),
  });
  readonly parameterLayout = [createPaletteSection(this.color.id)];

  getPresets(): EffectPreset[] {
    const factory = createPresetFactoryForSingleParameter(this.color.id);
    return [
      factory('red', 'effects.red.name', hslColorValue(RED_HSL_COLOR)),
      factory('green', 'effects.green.name', hslColorValue(GREEN_HSL_COLOR)),
      factory('blue', 'effects.blue.name', hslColorValue(BLUE_HSL_COLOR)),
      factory('white', 'effects.white.name', hslColorValue(WHITE_HSL_COLOR)),
      factory('choose_hsl', 'effects.chooseHsl.name', hslColorValue(DEFAULT_HSL_COLOR)),
    ];
  }
  renderColor(ctx: EffectContextStatic): RgbFloat {
    return this.color.color.asRgb();
  }
}

export class StaticAlternatingColorEffect extends PerPixelEffect<AnimationMode.Static, PixelPoint1D> {
  get isWhiteOnly(): boolean {
    return this.colors.colors.every(isNeutralColor);
  }

  readonly spatialContinuity = EffectContinuity.Alternating;
  readonly animationMode = AnimationMode.Static;
  readonly effectClassId = 'static_alternating_color';
  pointType: PixelPointType = '1D';
  readonly parameters = new EffectParameterStorage();
  private readonly colors = this.parameters.register({
    id: 'colors',
    nameKey: 'effectParameters.common.colors.label',
    descriptionKey: 'effectParameters.staticAlternatingColor.colors.description',
    type: ParameterType.MULTI_COLOR,
    value: [hslColorValue(RED_HSL_COLOR), hslColorValue(GREEN_HSL_COLOR), hslColorValue(BLUE_HSL_COLOR)],
  });
  readonly parameterLayout = [createPaletteSection(this.colors.id)];

  getPresets(): EffectPreset[] {
    const factory = createPresetFactoryForSingleParameter(this.colors.id);
    return [
      factory('alternate_rgb', 'effects.alternateRgb.name', [
        hslColorValue(RED_HSL_COLOR),
        hslColorValue(GREEN_HSL_COLOR),
        hslColorValue(BLUE_HSL_COLOR),
      ]),
      factory('alternate_rgby', 'effects.alternateRgby.name', [
        hslColorValue(RED_HSL_COLOR),
        hslColorValue(GREEN_HSL_COLOR),
        hslColorValue(BLUE_HSL_COLOR),
        hslColorValue(YELLOW_HSL_COLOR),
      ]),
      factory('alternate_wb', 'effects.alternateWb.name', [
        hslColorValue(WHITE_HSL_COLOR),
        hslColorValue(BLACK_HSL_COLOR),
      ]),
    ];
  }
  renderPixel(ctx: EffectContextStatic, point: PixelPoint1D): RgbFloat {
    const colors = this.colors.colors;
    const index = point.index % colors.length;
    return colors[index].asRgb();
  }
}

export class StaticColorGradientEffect extends PerPixelEffect<AnimationMode.Static, PixelPoint1D> {
  get isWhiteOnly(): boolean {
    return this.colors.colors.every(isNeutralColor);
  }

  readonly spatialContinuity = EffectContinuity.Continuous;
  readonly animationMode = AnimationMode.Static;
  readonly effectClassId = 'static_color_gradient';
  pointType: '1D' = '1D';
  readonly parameters = new EffectParameterStorage();
  private readonly colors = this.parameters.register({
    id: 'colors',
    nameKey: 'effectParameters.common.colors.label',
    descriptionKey: 'effectParameters.common.gradientColors.description',
    type: ParameterType.MULTI_COLOR,
    value: [hslColorValue(RED_HSL_COLOR), hslColorValue(GREEN_HSL_COLOR), hslColorValue(BLUE_HSL_COLOR)],
  });
  readonly parameterLayout = [createPaletteSection(this.colors.id)];

  getPresets(): EffectPreset[] {
    const factory = createPresetFactoryForSingleParameter(this.colors.id);
    return [
      factory('gradient_red_yellow', 'effects.gradientRedYellow.name', [
        hslColorValue(RED_HSL_COLOR),
        hslColorValue(YELLOW_HSL_COLOR),
      ]),
      factory('gradient_rgb', 'effects.gradientRgb.name', [
        hslColorValue(RED_HSL_COLOR),
        hslColorValue(GREEN_HSL_COLOR),
        hslColorValue(BLUE_HSL_COLOR),
      ]),
      factory('gradient_rgbr', 'effects.gradientRgbr.name', [
        hslColorValue(RED_HSL_COLOR),
        hslColorValue(GREEN_HSL_COLOR),
        hslColorValue(BLUE_HSL_COLOR),
        hslColorValue(RED_HSL_COLOR),
      ]),
      factory('gradient_black_red', 'effects.gradientBlackRed.name', [
        hslColorValue(BLACK_HSL_COLOR),
        hslColorValue(RED_HSL_COLOR),
      ]),
      factory('gradient_black_green', 'effects.gradientBlackGreen.name', [
        hslColorValue(BLACK_HSL_COLOR),
        hslColorValue(GREEN_HSL_COLOR),
      ]),
      factory('gradient_black_blue', 'effects.gradientBlackBlue.name', [
        hslColorValue(BLACK_HSL_COLOR),
        hslColorValue(BLUE_HSL_COLOR),
      ]),
      factory('gradient_black_white', 'effects.gradientBlackWhite.name', [
        hslColorValue(BLACK_HSL_COLOR),
        hslColorValue(WHITE_HSL_COLOR),
      ]),
    ];
  }
  renderPixel(ctx: EffectContextStatic, point: PixelPoint1D): RgbFloat {
    // Map point.distance (0.0 to 1.0) to the color gradient
    const colors = this.colors.colors;
    const scaledPos = point.distance * (colors.length - 1);
    const fromIndex = Math.floor(scaledPos);
    const toIndex = Math.min(fromIndex + 1, colors.length - 1);
    const t = scaledPos - fromIndex; // Interpolation factor 0 to 1
    return lerp(colors[fromIndex].asRgb(), colors[toIndex].asRgb(), t);
  }
}

export class StaticCustomColorGradientEffect extends PerPixelEffect<AnimationMode.Static, PixelPoint1D> {
  get isWhiteOnly(): boolean {
    return isNeutralColor(this.color1.color) && isNeutralColor(this.color2.color);
  }

  readonly spatialContinuity = EffectContinuity.Continuous;
  readonly animationMode = AnimationMode.Static;
  readonly effectClassId = 'static_custom_color_gradient';
  pointType: '1D' = '1D';
  readonly effectId = 'gradient_custom';
  readonly effectNameKey = 'effects.gradientCustom.name';
  readonly parameters = new EffectParameterStorage();
  private readonly color1 = this.parameters.register({
    id: 'color1',
    nameKey: 'effectParameters.staticCustomColorGradient.color1.label',
    descriptionKey: 'effectParameters.common.firstColor.description',
    type: ParameterType.COLOR,
    value: hslColorValue(RED_HSL_COLOR),
  });
  private readonly color2 = this.parameters.register({
    id: 'color2',
    nameKey: 'effectParameters.staticCustomColorGradient.color2.label',
    descriptionKey: 'effectParameters.common.secondColor.description',
    type: ParameterType.COLOR,
    value: hslColorValue(BLUE_HSL_COLOR),
  });
  readonly parameterLayout = [createPaletteSection(this.color1.id, this.color2.id)];

  renderPixel(ctx: EffectContextStatic, point: PixelPoint1D): RgbFloat {
    // Map point.distance (0.0 to 1.0) to the color gradient
    return lerp(this.color1.color.asRgb(), this.color2.color.asRgb(), point.distance);
  }
}

export class RotatingColorGradientEffect extends PerPixelEffect<AnimationMode.Loop, PixelPoint1D> {
  get isWhiteOnly(): boolean {
    return this.colors.colors.every(isNeutralColor);
  }

  readonly spatialContinuity = EffectContinuity.Continuous;
  readonly animationMode = AnimationMode.Loop;
  readonly effectClassId = 'rotating_color_gradient';
  pointType: '1D' = '1D';
  readonly parameters = new EffectParameterStorage();
  private readonly colors = this.parameters.register({
    id: 'colors',
    nameKey: 'effectParameters.common.colors.label',
    descriptionKey: 'effectParameters.common.gradientColors.description',
    type: ParameterType.MULTI_COLOR,
    value: [
      hslColorValue(RED_HSL_COLOR),
      hslColorValue(GREEN_HSL_COLOR),
      hslColorValue(BLUE_HSL_COLOR),
      hslColorValue(RED_HSL_COLOR),
    ],
  });
  readonly parameterLayout = [createPaletteSection(this.colors.id)];

  getPresets(): EffectPreset[] {
    const factory = createPresetFactoryForSingleParameter(this.colors.id);
    return [
      factory('rotating_gradient_rgbr', 'effects.rotatingGradientRgbr.name', [
        hslColorValue(RED_HSL_COLOR),
        hslColorValue(GREEN_HSL_COLOR),
        hslColorValue(BLUE_HSL_COLOR),
        hslColorValue(RED_HSL_COLOR),
      ]),
      factory('rotating_gradient_rgb', 'effects.rotatingGradientRgb.name', [
        hslColorValue(RED_HSL_COLOR),
        hslColorValue(GREEN_HSL_COLOR),
        hslColorValue(BLUE_HSL_COLOR),
      ]),
    ];
  }
  getLoopDurationSeconds(ledCount: number): number {
    return 5; // Rotating effect has a loop duration
  }
  renderPixel(ctx: EffectContextLoop, point: PixelPoint1D): RgbFloat {
    // Map point.distance (0.0 to 1.0) to the color gradient
    const colors = this.colors.colors;
    const scaledPos = ((point.distance + ctx.phase) % 1.0) * (colors.length - 1);
    const fromIndex = Math.floor(scaledPos);
    const toIndex = Math.min(fromIndex + 1, colors.length - 1);
    const t = scaledPos - fromIndex; // Interpolation factor 0 to 1
    return lerp(colors[fromIndex].asRgb(), colors[toIndex].asRgb(), t);
  }
}

export class AlternatingColorFadingEffect extends PerPixelEffect<AnimationMode.Loop, PixelPoint1D> {
  get isWhiteOnly(): boolean {
    return isNeutralColor(this.colorBg.color) && this.colors.colors.every(isNeutralColor);
  }

  readonly spatialContinuity = EffectContinuity.Alternating;
  readonly animationMode = AnimationMode.Loop;
  readonly effectClassId = 'alternating_color_fading';
  pointType: '1D' = '1D';
  readonly parameters = new EffectParameterStorage();
  private readonly colors = this.parameters.register({
    id: 'colors',
    nameKey: 'effectParameters.common.colors.label',
    descriptionKey: 'effectParameters.alternatingColorFading.colors.description',
    type: ParameterType.MULTI_COLOR,
    value: [hslColorValue(RED_HSL_COLOR), hslColorValue(BLUE_HSL_COLOR)],
  });
  private readonly colorBg = this.parameters.register({
    id: 'colorBg',
    nameKey: 'effectParameters.alternatingColorFading.colorBg.label',
    descriptionKey: 'effectParameters.alternatingColorFading.colorBg.description',
    type: ParameterType.COLOR,
    value: hslColorValue(BLACK_HSL_COLOR),
  });
  readonly parameterLayout = [createPaletteSection(this.colors.id, this.colorBg.id)];

  getPresets(): EffectPreset[] {
    const factory = createPresetFactoryForSingleParameter(this.colors.id);
    return [
      factory('alternating_rb', 'effects.alternatingRb.name', [
        hslColorValue(RED_HSL_COLOR),
        hslColorValue(BLUE_HSL_COLOR),
      ]),
      factory('alternating_rgb', 'effects.alternatingRgb.name', [
        hslColorValue(RED_HSL_COLOR),
        hslColorValue(GREEN_HSL_COLOR),
        hslColorValue(BLUE_HSL_COLOR),
      ]),
    ];
  }
  getLoopDurationSeconds(ledCount: number): number {
    return 10;
  }
  renderPixel(ctx: EffectContextLoop, point: PixelPoint1D): RgbFloat {
    const colors = this.colors.colors;
    const totalColors = colors.length;
    const index = point.index % totalColors;
    // Divide phase into N segments, one per color — only the active color's LEDs light up
    const activeIndex = Math.floor(ctx.phase * totalColors);
    const bgColor = this.colorBg.color;
    if (index !== activeIndex) {
      return bgColor.asRgb();
    }
    const segmentPhase = (ctx.phase * totalColors) % 1.0;
    const fadeFactor = backAndForthPhaseWithPause(segmentPhase);
    return lerp(bgColor.asRgb(), colors[index].asRgb(), fadeFactor);
  }
}

// Also called "Marquee" if it runs a bit faster
export class TestPerLedEffect implements StatelessEffect<AnimationMode.Loop, PixelPoint1D> {
  readonly isWhiteOnly = true;
  readonly animationMode = AnimationMode.Loop;
  readonly effectClassId = 'test_per_led';
  readonly purpose = EffectPurpose.Test;
  pointType: '1D' = '1D';
  isStateful: false = false;
  readonly effectId = 'test_per_led';
  readonly effectNameKey = 'effects.testPerLed.name';
  readonly skipInAutoRotate = true;
  getLoopDurationSeconds(ledCount: number): number {
    return ledCount / 2;
  }
  createLogic: () => EffectLogic<AnimationMode.Loop, PixelPoint1D> = () => this;
  renderGlobal(ctx: EffectContextLoop, points: PixelPoint1D[]): RgbFloat[] {
    const result = createBlackBuffer(points.length);
    const index = Math.floor(ctx.phase * points.length);
    result[index] = WHITE;
    return result;
  }
}

// Also called "Marquee" if it runs a bit faster
export class TestAllLedsFlash implements EffectLoop<PixelPoint1D> {
  readonly isWhiteOnly = true;
  // Toggles once per rendered frame. The loop phase does not control the flash cadence.
  readonly timeBehavior = EffectTime.Ongoing;
  readonly animationMode = AnimationMode.Loop;
  readonly effectClassId = 'test_all_leds_flash';
  readonly isSpatiallyUniform = true;
  readonly purpose = EffectPurpose.Test;
  pointType: '1D' = '1D';
  isStateful: boolean = true;
  readonly effectId = 'test_all_leds_flash';
  readonly effectNameKey = 'effects.testAllLedsFlash.name';
  readonly skipInAutoRotate = true;
  getLoopDurationSeconds(ledCount: number): number {
    return 1;
  }
  createLogic: () => EffectLogic<AnimationMode.Loop, PixelPoint1D> = () => new TestAllLedsFlashLogic();
}

class TestAllLedsFlashLogic implements EffectLogic<AnimationMode.Loop, PixelPoint1D> {
  private isOn: boolean = true;

  renderGlobal(ctx: EffectContextLoop, points: PixelPoint1D[]): RgbFloat[] {
    const color = this.isOn ? WHITE : BLACK;
    this.isOn = !this.isOn;
    return new Array(points.length).fill(color);
  }
}

export class RainbowGradientEffect extends PerPixelEffect<AnimationMode.Loop, PixelPoint1D> {
  readonly spatialContinuity = EffectContinuity.Continuous;
  readonly animationMode = AnimationMode.Loop;
  readonly effectClassId = 'rainbow_gradient';
  pointType: '1D' = '1D';
  readonly effectId = 'rainbow';
  readonly effectNameKey = 'effects.rainbow.name';
  getLoopDurationSeconds(ledCount: number): number {
    return 10;
  }
  renderPixel(ctx: EffectContextLoop, point: PixelPoint1D): RgbFloat {
    // We use the normalized 'distance' for a smooth gradient
    const hue = (ctx.phase + point.distance) % 1.0;
    return hslToRgbFloat({ hue, saturation: 1, lightness: 0.5 });
  }
}

export class MeteorEffect implements EffectLoop<PixelPoint1D> {
  get isWhiteOnly(): boolean {
    return this.palette.isWhiteOnly;
  }

  get usesRandomness(): boolean {
    return this.palette.usesRandomness;
  }
  readonly animationMode = AnimationMode.Loop;
  readonly effectClassId = 'meteor';
  readonly supportsPixelGrouping = false;
  readonly customParams = new EffectParameterStorage();
  readonly fadeFactor = this.customParams.register({
    id: 'fade_factor',
    nameKey: 'effectParameters.meteor.fadeFactor.label',
    descriptionKey: 'effectParameters.meteor.fadeFactor.description',
    type: ParameterType.RANGE,
    value: 10,
    min: 1,
    max: 50,
    presentation: { minLabel: 'Long trail', maxLabel: 'Short trail' },
  });
  readonly palette = new PaletteParameters();
  public readonly parameters: EffectParameterView = new MultiParameterStorageView(
    new Map<string, EffectParameterView>([
      [CUSTOM_PREFIX, this.customParams],
      [PALETTE_PREFIX, this.palette.parameters],
    ])
  );
  readonly parameterLayout = [
    ...prefixParameterLayout(CUSTOM_PREFIX, [{ parameter: this.fadeFactor.id }]),
    ...prefixParameterLayout(PALETTE_PREFIX, [this.palette.parameterSection]),
  ];
  pointType: '1D' = '1D';
  isStateful: boolean = true;
  readonly effectId = 'meteor';
  readonly effectNameKey = 'effects.meteor.name';
  getLoopDurationSeconds(ledCount: number): number {
    return 5;
  }
  createLogic: () => EffectLogic<AnimationMode.Loop, PixelPoint1D> = () => new MeteorEffectLogic(this);
}

class MeteorEffectLogic implements EffectLogic<AnimationMode.Loop, PixelPoint1D> {
  private lastBuffer: RgbFloat[] | null = null;
  private previousPhase: number = -1;
  private previousHeadIndex: number = -1;
  private currentColor: RgbFloat;

  constructor(private readonly config: MeteorEffect) {
    this.currentColor = config.palette.palette.nextColor().asRgb();
  }

  renderGlobal(ctx: EffectContextLoop, points: PixelPoint1D[]): RgbFloat[] {
    if (this.lastBuffer === null || this.lastBuffer.length !== ctx.pixelCount) {
      this.lastBuffer = createBlackBuffer(ctx.pixelCount);
      this.previousPhase = ctx.phase;
      this.previousHeadIndex = -1;
    }

    // 1. Fade proportional to phase progress
    let deltaPhase = ctx.phase - this.previousPhase;
    if (deltaPhase < 0) deltaPhase += 1; // handle wrap-around
    const fadeFactor = Math.max(0, 1.0 - deltaPhase * this.config.fadeFactor.value);

    for (let i = 0; i < this.lastBuffer.length; i++) {
      this.lastBuffer[i] = lerp(BLACK, this.lastBuffer[i], fadeFactor);
    }

    // 2. Draw the "Head" of the meteor, filling gaps if running fast
    const headIndex = Math.floor(ctx.phase * ctx.pixelCount);
    const color = this.currentColor;

    // Fill all LEDs from previous position to current position to avoid gaps
    // But detect wrapping (when headIndex jumps back to start)
    if (this.previousHeadIndex >= 0 && headIndex >= this.previousHeadIndex) {
      // Normal forward movement - fill the gap
      for (let i = this.previousHeadIndex; i <= headIndex && i < this.lastBuffer.length; i++) {
        this.lastBuffer[i] = color;
      }
    } else if (headIndex < this.lastBuffer.length) {
      // Wrapped around — advance to next color from palette
      if (this.previousHeadIndex >= 0) {
        this.currentColor = this.config.palette.palette.nextColor().asRgb();
      }
      this.lastBuffer[headIndex] = this.currentColor;
    }

    this.previousHeadIndex = headIndex;
    this.previousPhase = ctx.phase;

    return this.lastBuffer;
  }
}

export class TwinkleEffect extends PerPixelEffect<AnimationMode.Sequence, PixelPoint1D> {
  get isWhiteOnly(): boolean {
    return isNeutralColor(this.color.color);
  }

  readonly usesRandomness = true;
  readonly animationMode = AnimationMode.Sequence;
  readonly effectClassId = 'twinkle';
  pointType: '1D' = '1D';
  readonly effectId = 'twinkle';
  readonly effectNameKey = 'effects.twinkle.name';
  readonly parameters = new EffectParameterStorage();
  private readonly probability = this.parameters.register({
    id: 'twinkle_probability',
    nameKey: 'effectParameters.twinkle.twinkleProbability.label',
    descriptionKey: 'effectParameters.twinkle.twinkleProbability.description',
    type: ParameterType.RANGE,
    value: 1,
    min: 0,
    max: 100,
    unitKey: 'units.percent',
    presentation: { endpointIcons: 'twinkle-chance' },
  });
  private readonly color = this.parameters.register({
    id: 'color',
    nameKey: 'effectParameters.common.color.label',
    descriptionKey: 'effectParameters.common.color.description',
    type: ParameterType.COLOR,
    value: hslColorValue(WHITE_HSL_COLOR),
  });
  readonly parameterLayout = [{ parameter: this.probability.id }, createPaletteSection(this.color.id)];

  renderPixel(ctx: EffectContextSequence, point: PixelPoint1D): RgbFloat {
    if (Math.random() < this.probability.value / 100) {
      return this.color.color.asRgb();
    }
    return BLACK;
  }
}

export class PingPongEffect extends PerPixelEffect<AnimationMode.Loop, PixelPoint1D> {
  get isWhiteOnly(): boolean {
    return isNeutralWhenDimmed(this.color1.color.asHsl()) && isNeutralWhenDimmed(this.color2.color.asHsl());
  }

  readonly spatialContinuity = EffectContinuity.Continuous;
  readonly animationMode = AnimationMode.Loop;
  readonly effectClassId = 'ping_pong';
  pointType: '1D' = '1D';
  readonly effectId = 'ping_pong';
  readonly effectNameKey = 'effects.pingPong.name';
  readonly parameters = new EffectParameterStorage();
  private readonly color1 = this.parameters.register({
    id: 'color1',
    nameKey: 'effectParameters.pingPong.color1.label',
    descriptionKey: 'effectParameters.common.firstColor.description',
    type: ParameterType.COLOR,
    value: hslColorValue({ hue: 0.6, saturation: 1.0, lightness: 0.5 }),
  });
  private readonly color2 = this.parameters.register({
    id: 'color2',
    nameKey: 'effectParameters.pingPong.color2.label',
    descriptionKey: 'effectParameters.common.secondColor.description',
    type: ParameterType.COLOR,
    value: hslColorValue({ hue: 0.0, saturation: 1.0, lightness: 0.5 }),
  });
  readonly parameterLayout = [createPaletteSection(this.color1.id, this.color2.id)];

  getLoopDurationSeconds(ledCount: number): number {
    return 5;
  }
  renderPixel(ctx: EffectContextLoop, point: PixelPoint1D): RgbFloat {
    // Convert 0...1 phase into 0...1...0 bounce
    const bounce = 1.0 - Math.abs(ctx.phase * 2 - 1);

    const pulseWidth = 0.1;

    // Calculate distance from LED to the current bounce position
    const dist = Math.abs(point.distance - bounce);

    // Create a sharp pulse with soft edges
    const intensity = Math.max(0, 1.0 - dist / pulseWidth);

    // Shift hue based on direction
    const color = ctx.phase < 0.5 ? this.color1.color : this.color2.color;

    return hslToRgbFloat(multiplyIntensity(color.asHsl(), intensity));
  }
}

export class TestRgbPickerEffect extends BaseSameColorEffect<AnimationMode.Static> {
  get isWhiteOnly(): boolean {
    return isNeutralColor(this.color.color);
  }

  readonly animationMode = AnimationMode.Static;
  readonly effectClassId = 'test_rgb_picker';
  readonly purpose = EffectPurpose.Test;
  readonly effectId = 'test_rgb_picker';
  readonly effectNameKey = 'effects.testRgbPicker.name';
  readonly skipInAutoRotate = true;
  readonly parameters = new EffectParameterStorage();
  private readonly color = this.parameters.register({
    id: 'color',
    nameKey: 'effectParameters.common.color.label',
    descriptionKey: 'effectParameters.testRgbPicker.color.description',
    type: ParameterType.RGB,
    value: RED,
  });
  readonly parameterLayout = [createPaletteSection(this.color.id)];

  renderColor(ctx: EffectContextStatic): RgbFloat {
    return this.color.color.asRgb();
  }
}

export class TestColorPickerEffect extends BaseSameColorEffect<AnimationMode.Static> {
  get isWhiteOnly(): boolean {
    return isNeutralColor(this.color.color);
  }

  readonly animationMode = AnimationMode.Static;
  readonly effectClassId = 'test_color_picker';
  readonly purpose = EffectPurpose.Test;
  readonly effectId = 'test_color_picker';
  readonly effectNameKey = 'effects.testColorPicker.name';
  readonly skipInAutoRotate = true;
  readonly parameters = new EffectParameterStorage();
  private readonly color = this.parameters.register({
    id: 'color',
    nameKey: 'effectParameters.common.color.label',
    descriptionKey: 'effectParameters.testColorPicker.color.description',
    type: ParameterType.COLOR,
    value: { mode: ColorMode.HSL, hsl: DEFAULT_HSL_COLOR },
  });
  readonly parameterLayout = [createPaletteSection(this.color.id)];

  renderColor(ctx: EffectContextStatic): RgbFloat {
    return this.color.color.asRgb();
  }
}
