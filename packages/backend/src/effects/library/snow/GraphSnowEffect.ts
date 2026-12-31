import { EffectContinuity } from '@sparkly/common';
import { EffectParameterStorage } from '../../../EffectParameters';
import { AnimationMode, GraphVariant, type EffectSequence, type PixelPointGraph } from '../../Effect';
import { GraphSnowLogic } from './GraphSnowLogic';
import { getSnowPresets, registerSnowParameters } from './SnowParameters';

export class GraphSnowEffect implements EffectSequence<PixelPointGraph> {
  readonly usesRandomness = true;
  readonly animationMode = AnimationMode.Sequence;
  readonly effectClassId = 'graph_snow';
  readonly effectId = this.effectClassId;
  readonly effectNameKey = 'effects.graphSnow.name';
  readonly pointType = 'graph';
  readonly graphVariant = GraphVariant.Falling;
  readonly isStateful = true;
  readonly parameters = new EffectParameterStorage();
  readonly snow = registerSnowParameters(this.parameters);
  readonly parameterLayout = this.snow.layout;

  get isWhiteOnly(): boolean {
    return this.snow.isWhiteOnly;
  }

  get hasCycleReset(): boolean {
    return this.snow.accumulates;
  }

  get spatialContinuity(): EffectContinuity {
    return this.snow.smooth ? EffectContinuity.Mixed : EffectContinuity.Discrete;
  }

  getPresets() {
    return getSnowPresets(this.effectId, {
      snow: this.effectNameKey,
      pile: 'effects.graphSnowPile.name',
      rain: 'effects.graphSnowRain.name',
      matrix: 'effects.graphSnowMatrix.name',
    });
  }

  createLogic() {
    return new GraphSnowLogic(this);
  }
}
