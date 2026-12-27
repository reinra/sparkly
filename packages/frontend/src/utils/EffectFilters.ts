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
}

interface FilterOption {
  label: string;
  description: string;
  standalone?: string;
  icon?: EffectIcon;
}

interface FilterField {
  key: EffectFilterKey;
  label: string;
  description: string;
  options: Record<string, FilterOption>;
}

export const effectFilterFields: FilterField[] = [
  {
    key: 'space',
    label: 'Space',
    description: 'How the effect uses pixel positions to create the pattern.',
    options: {
      [EffectSpace.Uniform]: {
        label: 'Uniform',
        standalone: 'Uniform color',
        icon: EffectIcon.Uniform,
        description: 'All pixels show the same color at any given moment. That color can change over time.',
      },
      [EffectSpace.String]: {
        label: 'String',
        standalone: 'String pattern',
        icon: EffectIcon.String,
        description: 'The pattern follows the order of the pixels or their position along one axis.',
      },
      [EffectSpace.Area]: {
        label: 'Surface',
        icon: EffectIcon.Area,
        description:
          'The pattern uses a two-dimensional LED layout, such as a set of points, a curtain, or connected pixels.',
      },
    },
  },
  {
    key: 'areaLayout',
    label: 'Surface layout',
    description: 'How the effect uses the mapped arrangement of the LEDs.',
    options: {
      [EffectAreaLayout.XY]: {
        label: 'XY',
        standalone: 'XY layout',
        icon: EffectIcon.XY,
        description: 'The effect uses the horizontal and vertical positions of individual LEDs.',
      },
      [EffectAreaLayout.Curtain]: {
        label: 'Curtain',
        standalone: 'Curtain layout',
        icon: EffectIcon.Curtain,
        description:
          'The effect uses row and column indices for hanging LED strings. LEDs in the same row can sit at different heights.',
      },
      [EffectAreaLayout.Graph]: {
        label: 'Graph',
        standalone: 'Neighbor graph',
        icon: EffectIcon.Graph,
        description: 'The effect uses connections between neighboring pixels to build or move the pattern.',
      },
    },
  },
  {
    key: 'time',
    label: 'Time',
    description: 'How the effect changes over time while its settings stay the same.',
    options: {
      [EffectTime.Static]: {
        label: 'Static',
        icon: EffectIcon.Static,
        description: 'The pattern stays in place until its settings change.',
      },
      [EffectTime.Cyclic]: {
        label: 'Fixed cycle',
        icon: EffectIcon.Cyclic,
        description: 'Each cycle lasts the same amount of time while the settings and layout stay the same.',
      },
      [EffectTime.Restarting]: {
        label: 'Restarts on event',
        icon: EffectIcon.Restarting,
        description:
          'The pattern starts over when an event occurs, such as the display filling up. The time between restarts can vary.',
      },
      [EffectTime.Ongoing]: {
        label: 'Ongoing',
        standalone: 'Ongoing animation',
        icon: EffectIcon.Ongoing,
        description: 'The pattern keeps changing without a built-in cycle or a reset to its starting state.',
      },
    },
  },
  {
    key: 'continuity',
    label: 'Continuity',
    description:
      'Whether the pattern is continuous, uses separate positions, alternates colors at regular intervals, or mixes these approaches. Uniform effects have no spatial continuity value.',
    options: {
      [EffectContinuity.Continuous]: {
        label: 'Continuous',
        standalone: 'Continuous pattern',
        icon: EffectIcon.Continuous,
        description:
          'The effect evaluates a pattern defined across space at each pixel position, as with a smooth gradient.',
      },
      [EffectContinuity.Discrete]: {
        label: 'Discrete',
        standalone: 'Discrete pattern',
        icon: EffectIcon.Discrete,
        description: 'The pattern addresses individual pixels or groups, as with dots.',
      },
      [EffectContinuity.Alternating]: {
        label: 'Alternating',
        standalone: 'Alternating colors',
        icon: EffectIcon.Alternating,
        description:
          'A sequence of colors repeats at regular intervals, such as every few LEDs or across curtain columns. The color groups can also fade in and out.',
      },
      [EffectContinuity.Mixed]: {
        label: 'Mixed',
        standalone: 'Mixed pattern',
        icon: EffectIcon.Mixed,
        description:
          'The pattern combines continuous and discrete elements, such as a smooth gradient with single-pixel sparkles.',
      },
    },
  },
  {
    key: 'randomness',
    label: 'Randomness',
    description: 'Whether the effect makes random choices when creating or updating the pattern.',
    options: {
      [EffectRandomness.Deterministic]: {
        label: 'Deterministic',
        icon: EffectIcon.Deterministic,
        description: 'The same initial state, settings, layout, and timing produce the same result.',
      },
      [EffectRandomness.Random]: {
        label: 'Random',
        icon: EffectIcon.Random,
        description: 'The effect makes random choices when it starts, as it runs, or both.',
      },
    },
  },
  {
    key: 'purpose',
    label: 'Purpose',
    description: 'What the effect is designed to be used for.',
    options: {
      [EffectPurpose.Decorative]: {
        label: 'Decorative',
        icon: EffectIcon.Decorative,
        description: 'Designed for display as a lighting effect.',
      },
      [EffectPurpose.Test]: {
        label: 'Test',
        standalone: 'Test effect',
        icon: EffectIcon.Test,
        description: 'Designed to check LEDs, colors, wiring order, or mapping.',
      },
    },
  },
];

export const advancedEffectFilterFields: FilterField[] = [
  {
    key: 'cycleReset',
    label: 'Cycle end signal',
    description: 'Whether the effect can tell the renderer that a cycle has completed.',
    options: {
      true: { label: 'Signals cycle end', description: 'The effect reports when its own cycle completes.' },
      false: { label: 'No cycle signal', description: 'The effect does not report its own cycle completion.' },
    },
  },
  {
    key: 'stateful',
    label: 'Frame state',
    description: 'Whether the effect keeps internal data across frames.',
    options: {
      true: {
        label: 'Stateful',
        description: 'The effect keeps internal data between frames, such as particles or cached pixels.',
      },
      false: {
        label: 'Stateless',
        description: 'The effect renders from the inputs it receives for the current frame.',
      },
    },
  },
  {
    key: 'pixelGrouping',
    label: 'Pixel grouping',
    description: 'Whether multiple LEDs can be controlled as one virtual pixel.',
    options: {
      true: { label: 'Grouping supported', description: 'The LEDs per pixel setting can group LEDs for this effect.' },
      false: { label: 'No grouping', description: 'The LEDs per pixel setting does not apply to this effect.' },
    },
  },
  {
    key: 'autoRotate',
    label: 'Auto-rotate',
    description: 'Whether the effect is eligible for automatic effect rotation.',
    options: {
      true: { label: 'In auto-rotate', description: 'Auto-rotate can choose this effect on a compatible device.' },
      false: { label: 'Excluded from auto-rotate', description: 'Auto-rotate skips this effect.' },
    },
  },
];

export const allEffectFilterFields = [...effectFilterFields, ...advancedEffectFilterFields];
export const cycleDurationDescription =
  'Cycle length in seconds, using this device’s LED count and the current effect settings. Applies when Sparkly can calculate a duration.';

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

export function getEffectRequirement(effect: EffectEntry): string {
  return effect.pointType === '2D-grid' ? 'Requires a mapped Curtain' : 'Requires a device with 2D mapping';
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
