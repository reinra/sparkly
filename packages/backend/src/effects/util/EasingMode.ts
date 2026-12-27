import {
  EffectParameterStorage,
  type EffectParameterLayoutEntry,
  type EffectParameterSection,
} from '../../EffectParameters';
import { type Option, OptionEffectParameter, ParameterType } from '../../ParameterTypes';
import {
  circularEasing,
  cubicEasing,
  Direction,
  EasingFunction,
  exponentialEasing,
  linearEasing,
  noopEasing,
  quadraticEasing,
  quarticEasing,
  sineEasing,
  wrapWithDirection,
} from './Easing';

export enum EasingMode {
  Noop = 'noop',
  Linear = 'linear',
  Quadratic = 'quadratic',
  Cubic = 'cubic',
  Quartic = 'quartic',
  Sine = 'sine',
  Exponential = 'exponential',
  Circular = 'circular',
}

function getBaseEasingFunction(mode: EasingMode): EasingFunction {
  switch (mode) {
    case EasingMode.Noop:
      return noopEasing;
    case EasingMode.Linear:
      return linearEasing;
    case EasingMode.Quadratic:
      return quadraticEasing;
    case EasingMode.Cubic:
      return cubicEasing;
    case EasingMode.Quartic:
      return quarticEasing;
    case EasingMode.Sine:
      return sineEasing;
    case EasingMode.Exponential:
      return exponentialEasing;
    case EasingMode.Circular:
      return circularEasing;
  }
}

function curveIcon(fn: EasingFunction): NonNullable<Option['icon']> {
  const segments = 32;
  return {
    type: 'curve',
    samples: Array.from({ length: segments + 1 }, (_, index) => Math.round(fn(index / segments) * 1000) / 1000),
  };
}

const easingChoices: (Option & { value: EasingMode })[] = [
  {
    value: EasingMode.Noop,
    labelKey: 'effectParameters.easingMode.options.noop.label',
    descriptionKey: 'effectParameters.easingMode.options.noop.description',
  },
  {
    value: EasingMode.Linear,
    labelKey: 'effectParameters.easingMode.options.linear.label',
    descriptionKey: 'effectParameters.easingMode.options.linear.description',
  },
  {
    value: EasingMode.Quadratic,
    labelKey: 'effectParameters.easingMode.options.quadratic.label',
    descriptionKey: 'effectParameters.easingMode.options.quadratic.description',
  },
  {
    value: EasingMode.Cubic,
    labelKey: 'effectParameters.easingMode.options.cubic.label',
    descriptionKey: 'effectParameters.easingMode.options.cubic.description',
  },
  {
    value: EasingMode.Quartic,
    labelKey: 'effectParameters.easingMode.options.quartic.label',
    descriptionKey: 'effectParameters.easingMode.options.quartic.description',
  },
  {
    value: EasingMode.Sine,
    labelKey: 'effectParameters.easingMode.options.sine.label',
    descriptionKey: 'effectParameters.easingMode.options.sine.description',
  },
  {
    value: EasingMode.Exponential,
    labelKey: 'effectParameters.easingMode.options.exponential.label',
    descriptionKey: 'effectParameters.easingMode.options.exponential.description',
  },
  {
    value: EasingMode.Circular,
    labelKey: 'effectParameters.easingMode.options.circular.label',
    descriptionKey: 'effectParameters.easingMode.options.circular.description',
  },
];

const easingOptions = easingChoices.map((choice) => ({
  ...choice,
  icon: curveIcon(getBaseEasingFunction(choice.value)),
}));

const directionChoices: (Option & { value: Direction })[] = [
  {
    value: Direction.In,
    labelKey: 'effectParameters.easingMode.options.in.label',
    descriptionKey: 'effectParameters.easingMode.options.in.description',
  },
  {
    value: Direction.Out,
    labelKey: 'effectParameters.easingMode.options.out.label',
    descriptionKey: 'effectParameters.easingMode.options.out.description',
  },
  {
    value: Direction.InOut,
    labelKey: 'effectParameters.easingMode.options.inOut.label',
    descriptionKey: 'effectParameters.easingMode.options.inOut.description',
  },
];

const directionOptions = directionChoices.map((choice) => ({
  ...choice,
  // Use the same linear reference for all directions to isolate the time transformation.
  icon: curveIcon(wrapWithDirection(linearEasing, choice.value)),
}));

/**
 * Easing parameter that lets the user choose an easing curve.
 * Provides convenience methods for In/Out wrapped functions.
 */
export class EasingParameters {
  public readonly parameters = new EffectParameterStorage();
  private readonly type: OptionEffectParameter = this.parameters.register({
    id: 'type',
    nameKey: 'effectParameters.common.easing.label',
    descriptionKey: 'effectParameters.easingParameters.type.description',
    type: ParameterType.OPTION,
    value: EasingMode.Linear,
    options: easingOptions,
  });

  public readonly parameterLayout: readonly EffectParameterLayoutEntry[] = [{ parameter: this.type.id }];

  public getInEasingFunction(): EasingFunction {
    return wrapWithDirection(getBaseEasingFunction(this.type.value as EasingMode), Direction.In);
  }

  public getOutEasingFunction(): EasingFunction {
    return wrapWithDirection(getBaseEasingFunction(this.type.value as EasingMode), Direction.Out);
  }
}

/**
 * Easing parameter that lets the user choose direction (In, Out, In+Out)
 * and easing function independently.
 * The direction wraps the base easing function accordingly.
 */
export class FullEasingParameters {
  public readonly parameters = new EffectParameterStorage();
  public readonly direction: OptionEffectParameter = this.parameters.register({
    id: 'direction',
    nameKey: 'effectParameters.fullEasingParameters.direction.label',
    descriptionKey: 'effectParameters.fullEasingParameters.direction.description',
    type: ParameterType.OPTION,
    value: Direction.InOut,
    options: directionOptions,
  });
  private readonly type: OptionEffectParameter = this.parameters.register({
    id: 'type',
    nameKey: 'effectParameters.common.easing.label',
    descriptionKey: 'effectParameters.fullEasingParameters.type.description',
    type: ParameterType.OPTION,
    value: EasingMode.Linear,
    options: easingOptions,
  });

  public readonly parameterSection: EffectParameterSection = {
    id: 'fade-behavior',
    labelKey: 'effectParameters.fullEasingParameters.sections.fadeBehavior',
    icon: 'curve',
    defaultExpanded: true,
    parameters: [this.direction.id, this.type.id],
  };

  public getEasingFunction(): EasingFunction {
    const baseFn = getBaseEasingFunction(this.type.value as EasingMode);
    return wrapWithDirection(baseFn, this.direction.value as Direction);
  }

  /** Returns the base easing function without direction wrapping (always 0→1). */
  public getBaseEasingFunction(): EasingFunction {
    return getBaseEasingFunction(this.type.value as EasingMode);
  }
}
