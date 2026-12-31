import { RangeTrack } from '@sparkly/common';
import type { EffectParameterStorage, ParameterValue } from '../../../EffectParameters';
import { ParameterType, hslColorValue, type Hsl, type RangeEffectParameter } from '../../../ParameterTypes';
import { isNeutralColor } from '../../../color/Color';
import { BLUE_HSL_COLOR, GREEN_HSL_COLOR, WHITE_HSL_COLOR } from '../../../color/Hsl';
import type { EffectPreset } from '../../Effect';
import type { EffectNameKey } from '../../EffectName';

export const SNOW_SPAWN_INTERVAL_MS = 100;
export const SNOW_FADE_DURATION_MS = 2000;
export const FULL_SNOW_WEIGHT = 100;
export const MAX_SNOW_TRAIL_LENGTH = 16;

export function getSnowTrailStrength(step: number, length: number): number {
  return 0.6 * ((length - step + 1) / length);
}

enum MovementStyle {
  Stepped = 'stepped',
  Smooth = 'smooth',
}

enum SnowfallMode {
  Accumulate = 'accumulate',
  Endless = 'endless',
}

export function getSnowPresets(
  effectId: string,
  names: { snow: EffectNameKey; pile: EffectNameKey; rain: EffectNameKey; matrix: EffectNameKey }
): EffectPreset[] {
  function preset(
    id: string,
    nameKey: EffectNameKey,
    mode: SnowfallMode,
    color: Hsl,
    trailLength: number
  ): EffectPreset {
    return {
      id,
      nameKey,
      config: new Map<string, ParameterValue>([
        ['wrapper.speed', 0.5],
        ['custom.snowfall_mode', mode],
        ['custom.color', hslColorValue(color)],
        ['custom.trail_length', trailLength],
      ]),
    };
  }

  return [
    preset(effectId, names.snow, SnowfallMode.Endless, WHITE_HSL_COLOR, 0),
    preset(`${effectId}_pile`, names.pile, SnowfallMode.Accumulate, WHITE_HSL_COLOR, 0),
    preset(`${effectId}_rain`, names.rain, SnowfallMode.Endless, BLUE_HSL_COLOR, 0),
    preset(`${effectId}_matrix`, names.matrix, SnowfallMode.Endless, GREEN_HSL_COLOR, 5),
  ];
}

export function registerSnowParameters(parameters: EffectParameterStorage) {
  const spawnChance = parameters.register({
    id: 'spawn_chance',
    nameKey: 'effectParameters.gridSnow.spawnChance.label',
    descriptionKey: 'effectParameters.gridSnow.spawnChance.description',
    type: ParameterType.RANGE,
    value: 60,
    min: 0,
    max: 100,
    step: 1,
    unitKey: 'units.percent',
  });
  const minWeight = parameters.register<RangeEffectParameter>({
    id: 'min_weight',
    nameKey: 'effectParameters.gridSnow.minWeight.label',
    descriptionKey: 'effectParameters.gridSnow.minWeight.description',
    type: ParameterType.RANGE,
    value: 25,
    min: 1,
    max: FULL_SNOW_WEIGHT,
    step: 1,
    unitKey: 'units.percent',
  });
  const maxWeight = parameters.register<RangeEffectParameter>({
    id: 'max_weight',
    nameKey: 'effectParameters.gridSnow.maxWeight.label',
    descriptionKey: 'effectParameters.gridSnow.maxWeight.description',
    type: ParameterType.RANGE,
    value: 65,
    min: 1,
    max: FULL_SNOW_WEIGHT,
    step: 1,
    unitKey: 'units.percent',
    presentation: { minimumParameterId: 'min_weight' },
  });
  const snowfallMode = parameters.register(
    {
      id: 'snowfall_mode',
      nameKey: 'effectParameters.snow.mode.label',
      descriptionKey: 'effectParameters.snow.mode.description',
      type: ParameterType.OPTION,
      // Older clones may omit this setting. The library presets set their own defaults.
      value: SnowfallMode.Accumulate,
      options: [
        {
          value: SnowfallMode.Accumulate,
          labelKey: 'effectParameters.snow.mode.accumulate.label',
          descriptionKey: 'effectParameters.snow.mode.accumulate.description',
          icon: { type: 'snowfall', design: 'pile' },
        },
        {
          value: SnowfallMode.Endless,
          labelKey: 'effectParameters.snow.mode.endless.label',
          descriptionKey: 'effectParameters.snow.mode.endless.description',
          icon: { type: 'snowfall', design: 'falling' },
        },
      ],
    },
    (_parameter, _oldValue, mode) => {
      const accumulates = mode === SnowfallMode.Accumulate;
      minWeight.nameKey = accumulates
        ? 'effectParameters.gridSnow.minWeight.label'
        : 'effectParameters.snow.minBrightness.label';
      minWeight.descriptionKey = accumulates
        ? 'effectParameters.gridSnow.minWeight.description'
        : 'effectParameters.snow.minBrightness.description';
      maxWeight.nameKey = accumulates
        ? 'effectParameters.gridSnow.maxWeight.label'
        : 'effectParameters.snow.maxBrightness.label';
      maxWeight.descriptionKey = accumulates
        ? 'effectParameters.gridSnow.maxWeight.description'
        : 'effectParameters.snow.maxBrightness.description';
    }
  );
  const movement = parameters.register({
    id: 'movement',
    nameKey: 'effectParameters.graphSnow.movement.label',
    descriptionKey: 'effectParameters.graphSnow.movement.description',
    type: ParameterType.OPTION,
    value: MovementStyle.Smooth,
    options: [
      {
        value: MovementStyle.Stepped,
        labelKey: 'effectParameters.graphWorm.movement.options.stepped.label',
        icon: { type: 'motion', design: 'stepped' },
      },
      {
        value: MovementStyle.Smooth,
        labelKey: 'effectParameters.graphWorm.movement.options.smooth.label',
        icon: { type: 'motion', design: 'smooth' },
      },
    ],
  });
  const color = parameters.register({
    id: 'color',
    nameKey: 'effectParameters.snow.color.label',
    descriptionKey: 'effectParameters.snow.color.description',
    type: ParameterType.COLOR,
    value: hslColorValue(WHITE_HSL_COLOR),
  });
  const trailLength = parameters.register({
    id: 'trail_length',
    nameKey: 'effectParameters.snow.trailLength.label',
    descriptionKey: 'effectParameters.snow.trailLength.description',
    type: ParameterType.RANGE,
    value: 0,
    min: 0,
    max: MAX_SNOW_TRAIL_LENGTH,
    step: 1,
    unitKey: 'units.steps',
    presentation: { track: RangeTrack.TRAIL, trackColorParameterId: color.id, endpointIcons: 'snow-trail-length' },
  });
  return {
    spawnChance,
    layout: [
      { parameter: snowfallMode.id },
      { parameter: movement.id },
      { parameter: color.id },
      { parameter: trailLength.id },
      { parameter: spawnChance.id },
      { parameter: minWeight.id },
      { parameter: maxWeight.id },
    ],
    get accumulates(): boolean {
      return snowfallMode.value === SnowfallMode.Accumulate;
    },
    get smooth(): boolean {
      return movement.value === MovementStyle.Smooth;
    },
    get color() {
      return color.color.asRgb();
    },
    get trailLength(): number {
      return Math.round(trailLength.value);
    },
    get isWhiteOnly(): boolean {
      return isNeutralColor(color.color);
    },
    getFlakeWeight(): number {
      const min = Math.round(minWeight.value);
      const max = Math.max(min, Math.round(maxWeight.value));
      return min + Math.floor(Math.random() * (max - min + 1));
    },
  };
}
