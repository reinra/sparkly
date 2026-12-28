import { EffectContinuity } from '@sparkly/common';
import { EffectParameterStorage } from '../../../EffectParameters';
import { ParameterType } from '../../../ParameterTypes';
import { AnimationMode, GraphVariant, type EffectSequence, type PixelPointGraph } from '../../Effect';
import { GraphSnowLogic } from './GraphSnowLogic';
import { registerSnowParameters } from './SnowParameters';

enum MovementStyle {
  /** Show the whole flake at its current LED until it reaches the next one. */
  Stepped = 'stepped',
  /** Fade the flake between the LEDs at either end of its current edge. */
  Smooth = 'smooth',
}

export class GraphSnowEffect implements EffectSequence<PixelPointGraph> {
  readonly isWhiteOnly = true;
  readonly usesRandomness = true;
  readonly animationMode = AnimationMode.Sequence;
  readonly effectClassId = 'graph_snow';
  readonly effectId = this.effectClassId;
  readonly effectNameKey = 'effects.graphSnow.name';
  readonly pointType = 'graph';
  readonly graphVariant = GraphVariant.Falling;
  readonly isStateful = true;
  readonly hasCycleReset = true;
  readonly parameters = new EffectParameterStorage();
  readonly snow = registerSnowParameters(this.parameters);
  private readonly movement = this.parameters.register({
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
  readonly parameterLayout = [...this.snow.layout, { parameter: this.movement.id }];

  get smooth(): boolean {
    return this.movement.value === MovementStyle.Smooth;
  }

  get spatialContinuity(): EffectContinuity {
    return this.smooth ? EffectContinuity.Mixed : EffectContinuity.Discrete;
  }

  createLogic() {
    return new GraphSnowLogic(this);
  }
}
