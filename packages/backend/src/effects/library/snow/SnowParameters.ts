import type { EffectParameterStorage } from '../../../EffectParameters';
import { ParameterType } from '../../../ParameterTypes';

export const SNOW_SPAWN_INTERVAL_MS = 100;
export const SNOW_FADE_DURATION_MS = 2000;
export const FULL_SNOW_WEIGHT = 100;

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
  const minWeight = parameters.register({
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
  const maxWeight = parameters.register({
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
  return {
    spawnChance,
    layout: [{ parameter: spawnChance.id }, { parameter: minWeight.id }, { parameter: maxWeight.id }],
    getFlakeWeight(): number {
      const min = Math.round(minWeight.value);
      const max = Math.max(min, Math.round(maxWeight.value));
      return min + Math.floor(Math.random() * (max - min + 1));
    },
  };
}
