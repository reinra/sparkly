import type { TranslationKey } from '$lib/i18n/translations.generated';
import {
  EffectAreaLayout,
  EffectContinuity,
  EffectPurpose,
  EffectRandomness,
  EffectSpace,
  EffectTime,
  type DeviceInfo,
  type EffectClassification,
} from '@sparkly/common';
import type { GetInfoResponse } from '../FrontendApiClient';

type EffectEntry = GetInfoResponse['effects'][number];
export type EffectFilterKey = keyof EffectClassification;
export type EffectSelections = Partial<Record<EffectFilterKey, string[]>>;

export enum EffectIcon {
  Uniform = 'uniform',
  String = 'string',
  Area = 'area',
  XY = 'xy',
  Curtain = 'curtain',
  Graph = 'graph',
  Static = 'static',
  Cyclic = 'cyclic',
  Restarting = 'restarting',
  Ongoing = 'ongoing',
  Continuous = 'continuous',
  Discrete = 'discrete',
  Alternating = 'alternating',
  Mixed = 'mixed',
  Deterministic = 'deterministic',
  Random = 'random',
  Decorative = 'decorative',
  Test = 'test',
  CycleSignal = 'cycle-signal',
  NoCycleSignal = 'no-cycle-signal',
  Stateful = 'stateful',
  Stateless = 'stateless',
  Grouping = 'grouping',
  NoGrouping = 'no-grouping',
  AutoRotate = 'auto-rotate',
  NoAutoRotate = 'no-auto-rotate',
  Duration = 'duration',
}

interface FilterOption {
  label: TranslationKey;
  description: TranslationKey;
  standalone?: TranslationKey;
  icon?: EffectIcon;
}

interface FilterField {
  key: EffectFilterKey;
  label: TranslationKey;
  description: TranslationKey;
  options: Record<string, FilterOption>;
}

export const effectFilterFields: FilterField[] = [
  {
    key: 'space',
    label: 'effectClassification.space',
    description: 'effectClassification.spaceHelp',
    options: {
      [EffectSpace.Uniform]: {
        label: 'effectClassification.uniform',
        standalone: 'effectClassification.uniformStandalone',
        icon: EffectIcon.Uniform,
        description: 'effectClassification.uniformHelp',
      },
      [EffectSpace.String]: {
        label: 'effectClassification.string',
        standalone: 'effectClassification.stringStandalone',
        icon: EffectIcon.String,
        description: 'effectClassification.stringHelp',
      },
      [EffectSpace.Area]: {
        label: 'effectClassification.surface',
        icon: EffectIcon.Area,
        description: 'effectClassification.surfaceHelp',
      },
    },
  },
  {
    key: 'areaLayout',
    label: 'effectClassification.surfaceLayout',
    description: 'effectClassification.surfaceLayoutHelp',
    options: {
      [EffectAreaLayout.XY]: {
        label: 'effectClassification.xy',
        standalone: 'effectClassification.xyStandalone',
        icon: EffectIcon.XY,
        description: 'effectClassification.xyHelp',
      },
      [EffectAreaLayout.Curtain]: {
        label: 'effectClassification.curtain',
        standalone: 'effectClassification.curtainStandalone',
        icon: EffectIcon.Curtain,
        description: 'effectClassification.curtainHelp',
      },
      [EffectAreaLayout.Graph]: {
        label: 'effectClassification.graph',
        standalone: 'effectClassification.graphStandalone',
        icon: EffectIcon.Graph,
        description: 'effectClassification.graphHelp',
      },
    },
  },
  {
    key: 'time',
    label: 'effectClassification.time',
    description: 'effectClassification.timeHelp',
    options: {
      [EffectTime.Static]: {
        label: 'effectClassification.static',
        icon: EffectIcon.Static,
        description: 'effectClassification.staticHelp',
      },
      [EffectTime.Cyclic]: {
        label: 'effectClassification.fixedCycle',
        icon: EffectIcon.Cyclic,
        description: 'effectClassification.fixedCycleHelp',
      },
      [EffectTime.Restarting]: {
        label: 'effectClassification.restartsOnEvent',
        icon: EffectIcon.Restarting,
        description: 'effectClassification.restartsOnEventHelp',
      },
      [EffectTime.Ongoing]: {
        label: 'effectClassification.ongoing',
        standalone: 'effectClassification.ongoingStandalone',
        icon: EffectIcon.Ongoing,
        description: 'effectClassification.ongoingHelp',
      },
    },
  },
  {
    key: 'continuity',
    label: 'effectClassification.continuity',
    description: 'effectClassification.continuityHelp',
    options: {
      [EffectContinuity.Continuous]: {
        label: 'effectClassification.continuous',
        standalone: 'effectClassification.continuousStandalone',
        icon: EffectIcon.Continuous,
        description: 'effectClassification.continuousHelp',
      },
      [EffectContinuity.Discrete]: {
        label: 'effectClassification.discrete',
        standalone: 'effectClassification.discreteStandalone',
        icon: EffectIcon.Discrete,
        description: 'effectClassification.discreteHelp',
      },
      [EffectContinuity.Alternating]: {
        label: 'effectClassification.alternating',
        standalone: 'effectClassification.alternatingStandalone',
        icon: EffectIcon.Alternating,
        description: 'effectClassification.alternatingHelp',
      },
      [EffectContinuity.Mixed]: {
        label: 'effectClassification.mixed',
        standalone: 'effectClassification.mixedStandalone',
        icon: EffectIcon.Mixed,
        description: 'effectClassification.mixedHelp',
      },
    },
  },
  {
    key: 'randomness',
    label: 'effectClassification.randomness',
    description: 'effectClassification.randomnessHelp',
    options: {
      [EffectRandomness.Deterministic]: {
        label: 'effectClassification.deterministic',
        icon: EffectIcon.Deterministic,
        description: 'effectClassification.deterministicHelp',
      },
      [EffectRandomness.Random]: {
        label: 'effectClassification.random',
        icon: EffectIcon.Random,
        description: 'effectClassification.randomHelp',
      },
    },
  },
  {
    key: 'purpose',
    label: 'effectClassification.purpose',
    description: 'effectClassification.purposeHelp',
    options: {
      [EffectPurpose.Decorative]: {
        label: 'effectClassification.decorative',
        icon: EffectIcon.Decorative,
        description: 'effectClassification.decorativeHelp',
      },
      [EffectPurpose.Test]: {
        label: 'effectClassification.test',
        standalone: 'effectClassification.testStandalone',
        icon: EffectIcon.Test,
        description: 'effectClassification.testHelp',
      },
    },
  },
];

export const advancedEffectFilterFields: FilterField[] = [
  {
    key: 'cycleReset',
    label: 'effectClassification.cycleEndSignal',
    description: 'effectClassification.cycleEndSignalHelp',
    options: {
      true: {
        label: 'effectClassification.signalsCycleEnd',
        icon: EffectIcon.CycleSignal,
        description: 'effectClassification.signalsCycleEndHelp',
      },
      false: {
        label: 'effectClassification.noCycleSignal',
        icon: EffectIcon.NoCycleSignal,
        description: 'effectClassification.noCycleSignalHelp',
      },
    },
  },
  {
    key: 'stateful',
    label: 'effectClassification.frameState',
    description: 'effectClassification.frameStateHelp',
    options: {
      true: {
        label: 'effectClassification.stateful',
        icon: EffectIcon.Stateful,
        description: 'effectClassification.statefulHelp',
      },
      false: {
        label: 'effectClassification.stateless',
        icon: EffectIcon.Stateless,
        description: 'effectClassification.statelessHelp',
      },
    },
  },
  {
    key: 'pixelGrouping',
    label: 'effectClassification.pixelGrouping',
    description: 'effectClassification.pixelGroupingHelp',
    options: {
      true: {
        label: 'effectClassification.groupingSupported',
        icon: EffectIcon.Grouping,
        description: 'effectClassification.groupingSupportedHelp',
      },
      false: {
        label: 'effectClassification.noGrouping',
        icon: EffectIcon.NoGrouping,
        description: 'effectClassification.noGroupingHelp',
      },
    },
  },
  {
    key: 'autoRotate',
    label: 'effectClassification.autoRotate',
    description: 'effectClassification.autoRotateHelp',
    options: {
      true: {
        label: 'effectClassification.inAutoRotate',
        icon: EffectIcon.AutoRotate,
        description: 'effectClassification.inAutoRotateHelp',
      },
      false: {
        label: 'effectClassification.excludedFromAutoRotate',
        icon: EffectIcon.NoAutoRotate,
        description: 'effectClassification.excludedFromAutoRotateHelp',
      },
    },
  },
];

export const allEffectFilterFields = [...effectFilterFields, ...advancedEffectFilterFields];
export const cycleDurationDescription = 'effectClassification.cycleDurationHelp';

export function getEffectOption(field: FilterField, classification: EffectClassification) {
  return field.options[String(classification[field.key])];
}

export function isEffectAvailable(effect: EffectEntry, capabilities?: DeviceInfo['capabilities']): boolean {
  if (effect.pointType === '2D-grid') return capabilities?.gridMapping === true;
  return effect.pointType === '1D' || capabilities?.mapping === true;
}

const effectSpaceOrder: Record<EffectSpace, number> = {
  [EffectSpace.Area]: 0,
  [EffectSpace.String]: 1,
  [EffectSpace.Uniform]: 2,
};

function getEffectDisplayGroup({ purpose, time }: EffectClassification): number {
  if (purpose === EffectPurpose.Test) return 2;
  return time === EffectTime.Static ? 1 : 0;
}

/** Sort by display group, then by space, with alternating patterns last within each space. Ties keep catalog order. */
export function sortEffectsForDisplay(effects: readonly EffectEntry[]): EffectEntry[] {
  return [...effects].sort(({ classification: left }, { classification: right }) => {
    return (
      getEffectDisplayGroup(left) - getEffectDisplayGroup(right) ||
      effectSpaceOrder[left.space] - effectSpaceOrder[right.space] ||
      Number(left.continuity === EffectContinuity.Alternating) -
        Number(right.continuity === EffectContinuity.Alternating)
    );
  });
}

export function getEffectRequirement(effect: EffectEntry): TranslationKey {
  return effect.pointType === '2D-grid'
    ? 'effectClassification.requiresCurtain'
    : 'effectClassification.requiresMapping';
}

export function toggleEffectSelection(
  selections: EffectSelections,
  key: EffectFilterKey,
  value: string
): EffectSelections {
  const previous = selections[key] ?? [];
  const next = {
    ...selections,
    [key]: previous.includes(value) ? previous.filter((selected) => selected !== value) : [...previous, value],
  };
  if (key === 'areaLayout' && next.areaLayout?.length && !next.space?.includes(EffectSpace.Area)) {
    next.space = [...(next.space ?? []), EffectSpace.Area];
  }
  if (key === 'space' && value === EffectSpace.Area && !next.space?.includes(EffectSpace.Area)) delete next.areaLayout;
  return next;
}

export function matchesEffectSelections(classification: EffectClassification, selections: EffectSelections): boolean {
  return allEffectFilterFields.every(({ key }) => {
    const values = selections[key];
    if (!values?.length || (key === 'areaLayout' && classification.space !== EffectSpace.Area)) return true;
    return values.includes(String(classification[key]));
  });
}
