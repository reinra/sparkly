import type { Hsl } from '@sparkly/common';
import { Color, HslColor, RgbColor, isNeutralColor } from '../../color/Color';
import { EffectParameterStorage, type EffectParameterSection } from '../../EffectParameters';
import {
  MultiColorEffectParameter,
  OptionEffectParameter,
  RangeEffectParameter,
  ParameterType,
  hslColorValue,
} from '../../ParameterTypes';
import { BLUE_HSL_COLOR, DEFAULT_HSL_COLOR, GREEN_HSL_COLOR, RED_HSL_COLOR } from '../../color/Hsl';

export interface Palette {
  nextColor(): Color;
}

/** Build a Palette section from local parameter IDs in display order. */
export function createPaletteSection(...parameterIds: string[]): EffectParameterSection {
  return {
    id: 'palette',
    labelKey: 'effectParameters.common.palette.label',
    icon: 'palette',
    defaultExpanded: true,
    parameters: parameterIds,
  };
}

export enum PaletteType {
  Static = 'static',
  Multiple = 'multiple',
  RandomSaturatedHsl = 'random_saturated_hsl',
  RandomColorRgb = 'random_color_rgb',
}

export class StaticPalette implements Palette {
  constructor(private color: Color) {}
  nextColor(): Color {
    return this.color;
  }
}

export enum MultipleMode {
  Random = 'random',
  RoundRobin = 'round_robin',
}

export class RandomMultiplePalette implements Palette {
  constructor(private colors: Color[]) {
    if (colors.length === 0) {
      throw new Error('RandomMultiplePalette requires at least one color');
    }
  }
  nextColor(): Color {
    const index = Math.floor(Math.random() * this.colors.length);
    return this.colors[index];
  }
}

export class RoundRobinPalette implements Palette {
  private index = 0;
  constructor(private colors: Color[]) {
    if (colors.length === 0) {
      throw new Error('RoundRobinPalette requires at least one color');
    }
  }
  nextColor(): Color {
    const color = this.colors[this.index];
    this.index = (this.index + 1) % this.colors.length;
    return color;
  }
}

export enum RainbowMode {
  Rotate = 'rotate',
  Random = 'random',
}

export class RandomSaturatedHslPalette implements Palette {
  nextColor(): Color {
    const hsl: Hsl = {
      hue: Math.random(),
      saturation: 1,
      lightness: 0.5,
    };
    return new HslColor(hsl);
  }
}

export class RotatingRainbowPalette implements Palette {
  private hue = Math.random();
  constructor(private rateOfChange: number) {}
  nextColor(): Color {
    const hsl: Hsl = {
      hue: this.hue,
      saturation: 1,
      lightness: 0.5,
    };
    this.hue = (this.hue + this.rateOfChange) % 1;
    return new HslColor(hsl);
  }
}

export class RandomColorPalette implements Palette {
  nextColor(): Color {
    return new RgbColor({
      red: Math.random(),
      green: Math.random(),
      blue: Math.random(),
    });
  }
}

export class PaletteParameters {
  public readonly parameters = new EffectParameterStorage();
  private readonly type: OptionEffectParameter = this.parameters.register(
    {
      id: 'type',
      nameKey: 'effectParameters.common.palette.label',
      descriptionKey: 'effectParameters.paletteParameters.type.description',
      type: ParameterType.OPTION,
      value: PaletteType.RandomSaturatedHsl,
      options: [
        {
          value: PaletteType.Static,
          labelKey: 'effectParameters.paletteParameters.type.options.static.label',
          descriptionKey: 'effectParameters.paletteParameters.type.options.static.description',
          icon: { type: 'palette', design: 'solid' },
        },
        {
          value: PaletteType.Multiple,
          labelKey: 'effectParameters.paletteParameters.type.options.multiple.label',
          descriptionKey: 'effectParameters.paletteParameters.type.options.multiple.description',
          icon: { type: 'palette', design: 'multiple' },
        },
        {
          value: PaletteType.RandomSaturatedHsl,
          labelKey: 'effectParameters.paletteParameters.type.options.randomSaturatedHsl.label',
          descriptionKey: 'effectParameters.paletteParameters.type.options.randomSaturatedHsl.description',
          icon: { type: 'palette', design: 'rainbow' },
        },
        {
          value: PaletteType.RandomColorRgb,
          labelKey: 'effectParameters.paletteParameters.type.options.randomColorRgb.label',
          descriptionKey: 'effectParameters.paletteParameters.type.options.randomColorRgb.description',
          icon: { type: 'palette', design: 'spectrum' },
        },
      ],
    },
    () => this.onUpdate()
  );
  private readonly rainbowMode: OptionEffectParameter = this.parameters.register(
    {
      id: 'rainbowMode',
      nameKey: 'effectParameters.paletteParameters.rainbowMode.label',
      descriptionKey: 'effectParameters.paletteParameters.rainbowMode.description',
      type: ParameterType.OPTION,
      value: RainbowMode.Random,
      options: [
        {
          value: RainbowMode.Rotate,
          labelKey: 'effectParameters.paletteParameters.rainbowMode.options.rotate.label',
          descriptionKey: 'effectParameters.paletteParameters.rainbowMode.options.rotate.description',
          icon: { type: 'palette', design: 'rotate' },
        },
        {
          value: RainbowMode.Random,
          labelKey: 'effectParameters.common.randomOption.label',
          descriptionKey: 'effectParameters.paletteParameters.rainbowMode.options.random.description',
          icon: { type: 'palette', design: 'random' },
        },
      ],
      hidden: this.shouldHideRainbowParameters(),
    },
    () => this.onUpdate()
  );
  private readonly colorRateOfChange: RangeEffectParameter = this.parameters.register(
    {
      id: 'colorRateOfChange',
      nameKey: 'effectParameters.paletteParameters.colorRateOfChange.label',
      descriptionKey: 'effectParameters.paletteParameters.colorRateOfChange.description',
      type: ParameterType.RANGE,
      value: 1,
      min: 0.1,
      max: 50,
      step: 0.1,
      unitKey: 'units.percent',
      presentation: { endpointIcons: 'hue-step' },
      hidden: this.shouldHideColorRateOfChange(),
    },
    () => this.onUpdate()
  );
  private readonly multipleOrder: OptionEffectParameter = this.parameters.register(
    {
      id: 'multipleOrder',
      nameKey: 'effectParameters.paletteParameters.multipleOrder.label',
      descriptionKey: 'effectParameters.paletteParameters.multipleOrder.description',
      type: ParameterType.OPTION,
      value: MultipleMode.RoundRobin,
      options: [
        {
          value: MultipleMode.RoundRobin,
          labelKey: 'effectParameters.paletteParameters.multipleOrder.options.roundRobin.label',
          descriptionKey: 'effectParameters.paletteParameters.multipleOrder.options.roundRobin.description',
          icon: { type: 'palette', design: 'round-robin' },
        },
        {
          value: MultipleMode.Random,
          labelKey: 'effectParameters.common.randomOption.label',
          descriptionKey: 'effectParameters.paletteParameters.multipleOrder.options.random.description',
          icon: { type: 'palette', design: 'random' },
        },
      ],
      hidden: this.shouldHideColorsParameter(),
    },
    () => this.onUpdate()
  );
  private readonly color = this.parameters.register(
    {
      id: 'color',
      nameKey: 'effectParameters.common.color.label',
      descriptionKey: 'effectParameters.paletteParameters.color.description',
      type: ParameterType.HSL,
      value: DEFAULT_HSL_COLOR,
      hidden: this.shouldHideColorParameter(),
    },
    () => this.onUpdate()
  );
  private readonly colors: MultiColorEffectParameter = this.parameters.register(
    {
      id: 'colors',
      nameKey: 'effectParameters.common.colors.label',
      descriptionKey: 'effectParameters.paletteParameters.colors.description',
      type: ParameterType.MULTI_COLOR,
      value: [hslColorValue(RED_HSL_COLOR), hslColorValue(GREEN_HSL_COLOR), hslColorValue(BLUE_HSL_COLOR)],
      hidden: this.shouldHideColorsParameter(),
    },
    () => this.onUpdate()
  );
  public readonly parameterSection = createPaletteSection(
    this.type.id,
    this.rainbowMode.id,
    this.colorRateOfChange.id,
    this.multipleOrder.id,
    this.color.id,
    this.colors.id
  );

  public palette: Palette = this.newPalette();

  get isWhiteOnly(): boolean {
    switch (this.type.value) {
      case PaletteType.Static:
        return isNeutralColor(this.color.color);
      case PaletteType.Multiple:
        return this.colors.colors.every(isNeutralColor);
      default:
        return false;
    }
  }

  get usesRandomness(): boolean {
    return (
      this.palette instanceof RandomMultiplePalette ||
      this.palette instanceof RandomSaturatedHslPalette ||
      this.palette instanceof RandomColorPalette ||
      this.palette instanceof RotatingRainbowPalette
    );
  }

  onUpdate(): void {
    this.color.hidden = this.shouldHideColorParameter();
    this.colors.hidden = this.shouldHideColorsParameter();
    this.multipleOrder.hidden = this.shouldHideColorsParameter();
    this.rainbowMode.hidden = this.shouldHideRainbowParameters();
    this.colorRateOfChange.hidden = this.shouldHideColorRateOfChange();
    this.palette = this.newPalette();
  }
  private shouldHideColorParameter(): boolean {
    return this.type.value !== PaletteType.Static;
  }
  private shouldHideColorsParameter(): boolean {
    return this.type.value !== PaletteType.Multiple;
  }
  private shouldHideRainbowParameters(): boolean {
    return this.type.value !== PaletteType.RandomSaturatedHsl;
  }
  private shouldHideColorRateOfChange(): boolean {
    return this.type.value !== PaletteType.RandomSaturatedHsl || this.rainbowMode.value !== RainbowMode.Rotate;
  }
  private newPalette(): Palette {
    switch (this.type.value) {
      case PaletteType.Static:
        return new StaticPalette(new HslColor(this.color.value));
      case PaletteType.Multiple:
        return this.multipleOrder.value === MultipleMode.RoundRobin
          ? new RoundRobinPalette(this.colors.colors)
          : new RandomMultiplePalette(this.colors.colors);
      case PaletteType.RandomSaturatedHsl:
        return this.rainbowMode.value === RainbowMode.Rotate
          ? new RotatingRainbowPalette(this.colorRateOfChange.value / 100)
          : new RandomSaturatedHslPalette();
      case PaletteType.RandomColorRgb:
        return new RandomColorPalette();
      default:
        throw new Error(`Unsupported palette type: ${this.type.value}`);
    }
  }
}
