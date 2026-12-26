import { RangeTrack, type ParameterLayoutEntry } from '@sparkly/common';
import {
  EffectParameterStorage,
  EffectParameterView,
  emptyParameterStorageView,
  MultiParameterStorageView,
  ParameterValue,
  prefixParameterLayout,
} from './EffectParameters';
import {
  AnimationMode,
  EffectPreset,
  PixelPoint1D,
  PixelPoint2D,
  type AnyEffect,
  type EffectCategory,
} from './effects/Effect';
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

const WRAPPER_PREFIX = 'wrapper.';
const CUSTOM_PREFIX = 'custom.';

export class EffectWrapper {
  private readonly parameters = new EffectParameterStorage();
  // Geometry
  private readonly speed: RangeEffectParameter = this.parameters.register({
    id: 'speed',
    name: 'Speed',
    description: 'Playback speed multiplier. 1× plays at the original speed.',
    type: ParameterType.RANGE,
    value: 1.0,
    min: 0.0,
    max: 5.0,
    unit: '×',
    step: 0.1,
    presentation: { track: RangeTrack.SPEED, referenceValue: 1, referenceDescription: 'Normal speed' },
  });
  private readonly mappingMode: OptionEffectParameter = this.parameters.register(
    {
      id: 'mode',
      name: 'Mapping Mode',
      description: 'Mode for mapping 1D effect to 2D',
      type: ParameterType.OPTION,
      value: MappingMode.UseDistanceAsPosition,
      options: [
        {
          value: MappingMode.UseDistanceAsPosition,
          label: 'Sequence',
          description: 'Follow the LEDs in sequence order',
          icon: { type: 'mapping', mode: 'sequence' },
        },
        {
          value: MappingMode.UseXAsPosition,
          label: 'Horizontal',
          description: 'Map the X coordinate (0-1) to the 1D effect position',
          icon: { type: 'mapping', mode: 'x' },
        },
        {
          value: MappingMode.UseYAsPosition,
          label: 'Vertical',
          description: 'Map the Y coordinate (0-1) to the 1D effect position',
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
    name: 'Rotation',
    description: 'Rotate the 2D effect by a fixed angle',
    type: ParameterType.OPTION,
    value: Rotation.Deg0,
    options: [
      { value: Rotation.Deg0, label: '0°', description: 'No rotation', icon: { type: 'rotation', degrees: 0 } },
      {
        value: Rotation.Deg90,
        label: '90°',
        description: 'Rotate 90 degrees clockwise',
        icon: { type: 'rotation', degrees: 90 },
      },
      {
        value: Rotation.Deg180,
        label: '180°',
        description: 'Rotate 180 degrees',
        icon: { type: 'rotation', degrees: 180 },
      },
      {
        value: Rotation.Deg270,
        label: '270°',
        description: 'Rotate 270 degrees clockwise',
        icon: { type: 'rotation', degrees: 270 },
      },
    ],
  });
  private readonly mirror: BooleanEffectParameter = this.parameters.register({
    id: 'mirror',
    name: 'Mirror effect',
    description: 'Reverse the effect direction for this effect',
    type: ParameterType.BOOLEAN,
    value: false,
    icon: 'reverse-led-order',
  });
  private readonly ledsPerPixel: RangeEffectParameter = this.parameters.register(
    {
      id: 'ledsPerPixel',
      name: 'LEDs per pixel',
      description: 'Number of consecutive LEDs that share one virtual pixel and its color',
      type: ParameterType.RANGE,
      value: 1,
      min: 1,
      max: 100,
      step: 1,
      unit: 'LEDs',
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
    name: 'Extra gamma correction',
    description:
      'Multiplies device gamma for this effect. Values below 1× lighten midtones and values above 1× darken them.',
    type: ParameterType.RANGE,
    value: 1.0,
    min: 0.1,
    max: 4.0,
    step: 0.1,
    unit: '×',
    presentation: {
      referenceValue: 1,
      referenceDescription: 'No additional gamma correction',
      endpointIcons: 'gamma-curve',
    },
  });
  private readonly invertColors: BooleanEffectParameter = this.parameters.register({
    id: 'invertColors',
    name: 'Invert colors',
    description: 'Invert the RGB color output of this effect',
    type: ParameterType.BOOLEAN,
    value: false,
    icon: 'invert-colors',
  });
  private readonly loopCycles: RangeEffectParameter = this.parameters.register({
    id: 'loopCycles',
    name: 'Movie loops',
    description: 'Number of loop cycles to include when sending effect as a movie',
    type: ParameterType.RANGE,
    value: 3,
    min: 1,
    max: 20,
    step: 1,
    unit: 'cycles',
    presentation: { endpointIcons: 'movie-loops' },
  });
  private readonly defaultName: string;
  private readonly mappingModeChangeListeners = new Set<() => void>();

  constructor(
    public readonly id: string,
    public readonly effect: AnyEffect,
    private name: string,
    public readonly canDelete: boolean = false
  ) {
    this.defaultName = name;
    this.speed.hidden = effect.animationMode === AnimationMode.Static;
    this.mappingMode.hidden = effect.pointType !== '1D' || effect.isSpatiallyUniform === true;
    this.rotation.hidden = effect.pointType !== '2D' || effect.isSpatiallyUniform === true;
    this.mirror.hidden = effect.pointType === 'graph' || effect.isSpatiallyUniform === true;
    this.ledsPerPixel.hidden = !this.supportsPixelGrouping;
    this.loopCycles.hidden = effect.animationMode !== AnimationMode.Loop;
  }

  public getName(): string {
    return this.name;
  }

  public getCategory(): EffectCategory {
    return this.effect.category ?? 'animated';
  }

  public setName(name: string): void {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      throw new Error('Effect name cannot be empty');
    }
    if (trimmed.length > 64) {
      throw new Error('Effect name cannot exceed 64 characters');
    }
    this.name = trimmed;
  }

  public isDefaultName(): boolean {
    return this.name === this.defaultName;
  }

  public addMappingModeChangeListener(listener: () => void): void {
    this.mappingModeChangeListeners.add(listener);
  }

  public removeMappingModeChangeListener(listener: () => void): void {
    this.mappingModeChangeListeners.delete(listener);
  }

  private get supportsPixelGrouping(): boolean {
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

  public getParameterLayout(): ParameterLayoutEntry[] {
    const wrapperLayout: ParameterLayoutEntry[] = [
      { parameter: this.speed.id },
      { parameter: this.mappingMode.id },
      { parameter: this.rotation.id },
      { parameter: this.mirror.id },
      { parameter: this.ledsPerPixel.id },
      {
        id: 'color-correction',
        label: 'Color correction',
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
    const cloned = new EffectWrapper(newId, newEffect, newName, true);
    // Copy all parameter values from source to clone
    for (const param of this.getEffectParameters().list()) {
      cloned.getEffectParameters().setValue(param.id, param.value);
    }
    return cloned;
  }
}

export function createPresetFactoryForSingleParameter(
  parameterId: string
): (id: string, name: string, value: ParameterValue) => EffectPreset {
  return (id: string, name: string, value: ParameterValue) => ({
    id,
    name,
    config: new Map([[CUSTOM_PREFIX + parameterId, value]]),
  });
}
