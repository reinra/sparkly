import { EffectContinuity, RangeTrack } from '@sparkly/common';
import { isNeutralColor } from '../../color/Color';
import { EffectParameterStorage } from '../../EffectParameters';
import { ParameterType, hslColorValue, type OptionEffectParameter } from '../../ParameterTypes';
import { GREEN_HSL_COLOR, WHITE_HSL_COLOR } from '../../color/Hsl';
import { AnimationMode, type EffectSequence, type PixelPointGraph } from '../Effect';
import { createPaletteSection } from '../util/Palette';
import { GraphWormLogic } from './GraphWormLogic';

const DEFAULT_COLORS = [
  WHITE_HSL_COLOR,
  { hue: 0.53, saturation: 1, lightness: 0.5 },
  { hue: 0.08, saturation: 1, lightness: 0.5 },
  { hue: 0.8, saturation: 1, lightness: 0.5 },
  GREEN_HSL_COLOR,
];

const CollisionMode = { PassThrough: 'pass-through', Bounce: 'bounce' } as const;
enum MovementStyle {
  Stepped = 'stepped',
  Smooth = 'smooth',
}

export class GraphWormEffect implements EffectSequence<PixelPointGraph> {
  get isWhiteOnly(): boolean {
    return this.colors.slice(0, this.count).every(({ color }) => isNeutralColor(color));
  }

  get spatialContinuity(): EffectContinuity {
    return this.smooth ? EffectContinuity.Mixed : EffectContinuity.Discrete;
  }
  readonly usesRandomness = true;
  readonly animationMode = AnimationMode.Sequence;
  readonly effectClassId = 'graph_worm';
  readonly effectId = this.effectClassId;
  readonly effectNameKey = 'effects.graphWorm.name';
  readonly pointType = 'graph';
  readonly isStateful = true;
  readonly parameters = new EffectParameterStorage();
  readonly colors = DEFAULT_COLORS.map((color, index) =>
    this.parameters.register({
      id: index === 0 ? 'color' : `color_${index + 1}`,
      nameKey: 'effectParameters.graphWorm.wormColor.label',
      nameParams: { number: index + 1 },
      descriptionKey: 'effectParameters.graphWorm.wormColor.description',
      type: ParameterType.COLOR,
      value: hslColorValue(color),
      hidden: index > 0,
    })
  );
  private readonly wormCount = this.parameters.register(
    {
      id: 'worm_count',
      nameKey: 'effectParameters.graphWorm.wormCount.label',
      descriptionKey: 'effectParameters.graphWorm.wormCount.description',
      type: ParameterType.RANGE,
      value: 1,
      min: 1,
      max: DEFAULT_COLORS.length,
      step: 1,
      presentation: {
        track: RangeTrack.DISCRETE,
        endpointIcons: 'worm-count',
        stepColorParameterIds: this.colors.map(({ id }) => id),
      },
    },
    (_parameter, _oldValue, count) => {
      const wormCount = Math.round(count);
      this.collision.hidden = wormCount < 2;
      this.colors.forEach((color, index) => (color.hidden = index >= wormCount));
    }
  );
  private readonly movement: OptionEffectParameter = this.parameters.register({
    id: 'movement',
    nameKey: 'effectParameters.graphWorm.movement.label',
    descriptionKey: 'effectParameters.graphWorm.movement.description',
    type: ParameterType.OPTION,
    value: MovementStyle.Stepped,
    options: [
      {
        value: MovementStyle.Stepped,
        labelKey: 'effectParameters.graphWorm.movement.options.stepped.label',
        descriptionKey: 'effectParameters.graphWorm.movement.options.stepped.description',
        icon: { type: 'motion', design: 'stepped' },
      },
      {
        value: MovementStyle.Smooth,
        labelKey: 'effectParameters.graphWorm.movement.options.smooth.label',
        descriptionKey: 'effectParameters.graphWorm.movement.options.smooth.description',
        icon: { type: 'motion', design: 'smooth' },
      },
    ],
  });
  private readonly collision: OptionEffectParameter = this.parameters.register({
    id: 'collision',
    nameKey: 'effectParameters.graphWorm.collision.label',
    descriptionKey: 'effectParameters.graphWorm.collision.description',
    type: ParameterType.OPTION,
    value: CollisionMode.PassThrough,
    hidden: true,
    options: [
      {
        value: CollisionMode.PassThrough,
        labelKey: 'effectParameters.graphWorm.collision.options.passThrough.label',
        icon: { type: 'motion', design: 'pass-through' },
      },
      {
        value: CollisionMode.Bounce,
        labelKey: 'effectParameters.graphWorm.collision.options.bounce.label',
        icon: { type: 'motion', design: 'bounce' },
      },
    ],
  });
  readonly trailLength = this.parameters.register({
    id: 'trail_length',
    nameKey: 'effectParameters.graphWorm.trailLength.label',
    descriptionKey: 'effectParameters.graphWorm.trailLength.description',
    type: ParameterType.RANGE,
    value: 7,
    min: 1,
    max: 30,
    step: 1,
    unitKey: 'units.steps',
    presentation: { track: RangeTrack.TRAIL, endpointIcons: 'trail-length' },
  });
  readonly parameterLayout = [
    { parameter: this.wormCount.id },
    { parameter: this.movement.id },
    { parameter: this.collision.id },
    { parameter: this.trailLength.id },
    createPaletteSection(...this.colors.map((color) => color.id)),
  ];

  get count() {
    return Math.round(this.wormCount.value);
  }

  get bounces() {
    return this.collision.value === CollisionMode.Bounce;
  }

  get smooth() {
    return this.movement.value === MovementStyle.Smooth;
  }

  createLogic() {
    return new GraphWormLogic(this);
  }
}
