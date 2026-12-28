import { RangeTrack, type Locale } from '@sparkly/common';
import { LedType } from './color/Color8bit';
import { resolveEffectName, type EffectName, type EffectNameKey } from './effects/EffectName';
import {
  EffectParameterStorage,
  EffectParameterView,
  emptyParameterStorageView,
  MultiParameterStorageView,
  ParameterValue,
  prefixParameterLayout,
  type EffectParameterLayoutEntry,
} from './EffectParameters';
import { AnimationMode, EffectPreset, PixelPoint1D, PixelPoint2D, type AnyEffect } from './effects/Effect';
import { BooleanEffectParameter, OptionEffectParameter, ParameterType, RangeEffectParameter } from './ParameterTypes';
import { PixelLayout } from './render/PixelLayout';

export const enum MappingMode {
  UseXAsPosition = 'UseXAsPosition',
  UseYAsPosition = 'UseYAsPosition',
  UseDistanceAsPosition = 'UseDistanceAsPosition',
}

export const enum Rotation {
  Deg0 = '0',
  Deg90 = '90',
  Deg180 = '180',
  Deg270 = '270',
}

/** Stored mode keys for the white source effect parameter. */
export enum WhiteSource {
  Rgb = 'rgb',
  WhiteLed = 'white-led',
}

const WRAPPER_PREFIX = 'wrapper.';
const CUSTOM_PREFIX = 'custom.';

export class EffectWrapper {
  private readonly parameters = new EffectParameterStorage();
  // Geometry
  private readonly speed: RangeEffectParameter = this.parameters.register({
    id: 'speed',
    nameKey: 'effectParameters.effectWrapper.speed.label',
    descriptionKey: 'effectParameters.effectWrapper.speed.description',
    type: ParameterType.RANGE,
    value: 1.0,
    min: 0.0,
    max: 5.0,
    unitKey: 'units.multiplier',
    step: 0.1,
    presentation: {
      track: RangeTrack.SPEED,
      referenceValue: 1,
      referenceDescriptionKey: 'effectParameters.effectWrapper.speed.reference',
    },
  });
  private readonly mappingMode: OptionEffectParameter = this.parameters.register(
    {
      id: 'mode',
      nameKey: 'effectParameters.effectWrapper.mode.label',
      descriptionKey: 'effectParameters.effectWrapper.mode.description',
      type: ParameterType.OPTION,
      value: MappingMode.UseDistanceAsPosition,
      options: [
        {
          value: MappingMode.UseDistanceAsPosition,
          labelKey: 'effectParameters.effectWrapper.mode.options.useDistanceAsPosition.label',
          descriptionKey: 'effectParameters.effectWrapper.mode.options.useDistanceAsPosition.description',
          icon: { type: 'mapping', mode: 'sequence' },
        },
        {
          value: MappingMode.UseXAsPosition,
          labelKey: 'effectParameters.effectWrapper.mode.options.useXAsPosition.label',
          descriptionKey: 'effectParameters.effectWrapper.mode.options.useXAsPosition.description',
          icon: { type: 'mapping', mode: 'x' },
        },
        {
          value: MappingMode.UseYAsPosition,
          labelKey: 'effectParameters.effectWrapper.mode.options.useYAsPosition.label',
          descriptionKey: 'effectParameters.effectWrapper.mode.options.useYAsPosition.description',
          icon: { type: 'mapping', mode: 'y' },
        },
      ],
    },
    () => {
      for (const listener of this.mappingModeChangeListeners) {
        listener();
      }
    }
  );
  private readonly rotation: OptionEffectParameter = this.parameters.register({
    id: 'rotation',
    nameKey: 'effectParameters.effectWrapper.rotation.label',
    descriptionKey: 'effectParameters.effectWrapper.rotation.description',
    type: ParameterType.OPTION,
    value: Rotation.Deg0,
    options: [
      {
        value: Rotation.Deg0,
        labelKey: 'effectParameters.effectWrapper.rotation.options.deg0.label',
        descriptionKey: 'effectParameters.effectWrapper.rotation.options.deg0.description',
        icon: { type: 'rotation', degrees: 0 },
      },
      {
        value: Rotation.Deg90,
        labelKey: 'effectParameters.effectWrapper.rotation.options.deg90.label',
        descriptionKey: 'effectParameters.effectWrapper.rotation.options.deg90.description',
        icon: { type: 'rotation', degrees: 90 },
      },
      {
        value: Rotation.Deg180,
        labelKey: 'effectParameters.effectWrapper.rotation.options.deg180.label',
        descriptionKey: 'effectParameters.effectWrapper.rotation.options.deg180.description',
        icon: { type: 'rotation', degrees: 180 },
      },
      {
        value: Rotation.Deg270,
        labelKey: 'effectParameters.effectWrapper.rotation.options.deg270.label',
        descriptionKey: 'effectParameters.effectWrapper.rotation.options.deg270.description',
        icon: { type: 'rotation', degrees: 270 },
      },
    ],
  });
  private readonly mirror: BooleanEffectParameter = this.parameters.register({
    id: 'mirror',
    nameKey: 'effectParameters.effectWrapper.mirror.label',
    descriptionKey: 'effectParameters.effectWrapper.mirror.description',
    type: ParameterType.BOOLEAN,
    value: false,
    icon: 'reverse-led-order',
  });
  private readonly ledsPerPixel: RangeEffectParameter = this.parameters.register(
    {
      id: 'ledsPerPixel',
      nameKey: 'effectParameters.effectWrapper.ledsPerPixel.label',
      descriptionKey: 'effectParameters.effectWrapper.ledsPerPixel.description',
      type: ParameterType.RANGE,
      value: 1,
      min: 1,
      max: 100,
      step: 1,
      unitKey: 'units.leds',
      presentation: { endpointIcons: 'leds-per-pixel' },
    },
    () => {
      for (const listener of this.mappingModeChangeListeners) {
        listener();
      }
    }
  );
  // Color correction
  private readonly gamma: RangeEffectParameter = this.parameters.register({
    id: 'gamma',
    nameKey: 'effectParameters.effectWrapper.gamma.label',
    descriptionKey: 'effectParameters.effectWrapper.gamma.description',
    type: ParameterType.RANGE,
    value: 1.0,
    min: 0.1,
    max: 4.0,
    step: 0.1,
    unitKey: 'units.multiplier',
    presentation: {
      referenceValue: 1,
      referenceDescriptionKey: 'effectParameters.effectWrapper.gamma.reference',
      endpointIcons: 'gamma-curve',
    },
  });
  private readonly invertColors: BooleanEffectParameter = this.parameters.register({
    id: 'invertColors',
    nameKey: 'effectParameters.effectWrapper.invertColors.label',
    descriptionKey: 'effectParameters.effectWrapper.invertColors.description',
    type: ParameterType.BOOLEAN,
    value: false,
    icon: 'invert-colors',
  });
  private readonly whiteSource: OptionEffectParameter = this.parameters.register({
    id: 'whiteSource',
    nameKey: 'effectParameters.effectWrapper.whiteSource.label',
    descriptionKey: 'effectParameters.effectWrapper.whiteSource.description',
    type: ParameterType.OPTION,
    value: WhiteSource.Rgb,
    options: [
      { value: WhiteSource.Rgb, labelKey: 'effectParameters.effectWrapper.whiteSource.options.rgb.label' },
      { value: WhiteSource.WhiteLed, labelKey: 'effectParameters.effectWrapper.whiteSource.options.whiteLed.label' },
    ],
  });
  private readonly loopCycles: RangeEffectParameter = this.parameters.register({
    id: 'loopCycles',
    nameKey: 'effectParameters.effectWrapper.loopCycles.label',
    descriptionKey: 'effectParameters.effectWrapper.loopCycles.description',
    type: ParameterType.RANGE,
    value: 3,
    min: 1,
    max: 20,
    step: 1,
    unitKey: 'units.cycles',
    presentation: { endpointIcons: 'movie-loops' },
  });
  private readonly mappingModeChangeListeners = new Set<() => void>();

  constructor(
    public readonly id: string,
    public readonly effect: AnyEffect,
    private name: EffectName,
    public readonly canDelete: boolean = false
  ) {
    this.speed.hidden = effect.animationMode === AnimationMode.Static;
    this.mappingMode.hidden = effect.pointType !== '1D' || effect.isSpatiallyUniform === true;
    this.rotation.hidden = effect.pointType !== '2D' || effect.isSpatiallyUniform === true;
    this.mirror.hidden = effect.pointType === 'graph' || effect.isSpatiallyUniform === true;
    this.ledsPerPixel.hidden = !this.supportsPixelGrouping;
    this.loopCycles.hidden = effect.animationMode !== AnimationMode.Loop;
  }

  public getName(locale?: Locale): string {
    return resolveEffectName(this.name, locale);
  }

  public getNameSource(): EffectName {
    return this.name;
  }

  public setName(name: string): void {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      throw new Error('Effect name cannot be empty');
    }
    if (trimmed.length > 64) {
      throw new Error('Effect name cannot exceed 64 characters');
    }
    this.name = { custom: trimmed };
  }

  public addMappingModeChangeListener(listener: () => void): void {
    this.mappingModeChangeListeners.add(listener);
  }

  public removeMappingModeChangeListener(listener: () => void): void {
    this.mappingModeChangeListeners.delete(listener);
  }

  public get supportsPixelGrouping(): boolean {
    return (
      this.effect.pointType === '1D' && !this.effect.isSpatiallyUniform && this.effect.supportsPixelGrouping !== false
    );
  }

  public getPixelLayout(ledCount: number): PixelLayout {
    const value = this.ledsPerPixel.value;
    const ledsPerPixel = this.supportsPixelGrouping && Number.isFinite(value) ? Math.round(value) : 1;
    return new PixelLayout(ledCount, ledsPerPixel);
  }

  public async computePoints1D(
    layout: PixelLayout,
    getPoints2D?: () => Promise<PixelPoint2D[]>
  ): Promise<PixelPoint1D[]> {
    const mode = this.mappingMode.value as MappingMode;
    const points2D = mode === MappingMode.UseDistanceAsPosition ? undefined : await getPoints2D?.();
    return Array.from({ length: layout.pixelCount }, (_, index) => {
      // Sample projected coordinates at the first physical LED in each group.
      const point = points2D?.[index * layout.ledsPerPixel];
      const coordinate = mode === MappingMode.UseXAsPosition ? point?.x : point?.y;
      return { index, distance: coordinate ?? index / layout.pixelCount };
    });
  }

  public getEffectParameters(): EffectParameterView {
    if (this.effect.parameters) {
      return new MultiParameterStorageView(
        new Map<string, EffectParameterView>([
          [WRAPPER_PREFIX, this.parameters],
          [CUSTOM_PREFIX, this.effect.parameters],
        ])
      );
    }
    return this.parameters;
  }

  public getWhiteSourceParameterId(): string {
    return this.effect.parameters ? WRAPPER_PREFIX + this.whiteSource.id : this.whiteSource.id;
  }

  public supportsWhiteSource(ledType: LedType | undefined): boolean {
    return ledType === LedType.RGBW && this.effect.isWhiteOnly === true;
  }

  public usesWhiteLed(ledType: LedType): boolean {
    return this.whiteSource.value === WhiteSource.WhiteLed && this.supportsWhiteSource(ledType);
  }

  public getParameterLayout(showWhiteSource = false): EffectParameterLayoutEntry[] {
    const wrapperLayout: EffectParameterLayoutEntry[] = [
      { parameter: this.speed.id },
      { parameter: this.mappingMode.id },
      { parameter: this.rotation.id },
      { parameter: this.mirror.id },
      { parameter: this.ledsPerPixel.id },
      ...(showWhiteSource ? [{ parameter: this.whiteSource.id }] : []),
      {
        id: 'color-correction',
        labelKey: 'effectParameters.effectWrapper.sections.colorCorrection',
        icon: 'sliders',
        defaultExpanded: false,
        parameters: [this.gamma.id, this.invertColors.id],
      },
      { parameter: this.loopCycles.id },
    ];
    if (!this.effect.parameters) return wrapperLayout;

    return [
      ...prefixParameterLayout(WRAPPER_PREFIX, wrapperLayout),
      ...prefixParameterLayout(CUSTOM_PREFIX, this.effect.parameterLayout ?? []),
    ];
  }

  public getCurrentSpeedMultiplier(): number {
    return this.speed.value;
  }
  public getGamma(): number {
    return this.gamma.value;
  }
  public getMirror(): boolean {
    return this.mirror.value;
  }
  public getInvertColors(): boolean {
    return this.invertColors.value;
  }
  public getLoopCycles(): number {
    return this.loopCycles.value;
  }
  public getRotation(): Rotation {
    return this.rotation.value as Rotation;
  }

  /**
   * Rotate 2D points around the center (0.5, 0.5) of the normalized coordinate space.
   */
  public static rotatePoints2D(points: PixelPoint2D[], rotation: Rotation): PixelPoint2D[] {
    if (rotation === Rotation.Deg0) return points;
    return points.map((p) => {
      switch (rotation) {
        case Rotation.Deg90:
          return { index: p.index, x: 1 - p.y, y: p.x };
        case Rotation.Deg180:
          return { index: p.index, x: 1 - p.x, y: 1 - p.y };
        case Rotation.Deg270:
          return { index: p.index, x: p.y, y: 1 - p.x };
        default:
          return p;
      }
    });
  }

  /**
   * Create a clone of this EffectWrapper with a new ID and name.
   * A fresh effect instance is created and all parameter values are copied.
   */
  public clone(newId: string, newName: string): EffectWrapper {
    const newEffect = new (this.effect.constructor as new () => AnyEffect)();
    const cloned = new EffectWrapper(newId, newEffect, { custom: newName }, true);
    // Copy all parameter values from source to clone
    for (const param of this.getEffectParameters().list()) {
      cloned.getEffectParameters().setValue(param.id, param.value);
    }
    return cloned;
  }
}

export function createPresetFactoryForSingleParameter(
  parameterId: string
): (id: string, nameKey: EffectNameKey, value: ParameterValue) => EffectPreset {
  return (id, nameKey, value) => ({
    id,
    nameKey,
    config: new Map([[CUSTOM_PREFIX + parameterId, value]]),
  });
}
