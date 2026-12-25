import { RgbFloat } from '../color/ColorFloat';
import { EffectParameterView } from '../EffectParameters';
import {
  AnimationMode,
  type Effect,
  type EffectCategory,
  type EffectContextGeneric,
  type EffectLogic,
  type PixelPoint,
  type PixelPoint1D,
  type PixelPointType,
} from './Effect';

export interface StatelessEffect<A extends AnimationMode, P extends PixelPoint>
  extends Effect<A, P>, EffectLogic<A, P> {
  readonly isStateful: false;
}

export abstract class PerPixelEffectLogic<A extends AnimationMode, P extends PixelPoint> implements EffectLogic<A, P> {
  renderGlobal(ctx: EffectContextGeneric<A>, points: P[]): RgbFloat[] {
    const result: RgbFloat[] = new Array(points.length);
    for (const point of points) {
      result[point.index] = this.renderPixel(ctx, point);
    }
    return result;
  }
  abstract renderPixel(ctx: EffectContextGeneric<A>, point: P): RgbFloat;
}

export abstract class BaseSameColorEffectLogic<A extends AnimationMode> implements EffectLogic<A, PixelPoint1D> {
  renderGlobal(ctx: EffectContextGeneric<A>, points: PixelPoint1D[]): RgbFloat[] {
    const color = this.renderColor(ctx);
    return new Array(points.length).fill(color);
  }
  abstract renderColor(ctx: EffectContextGeneric<A>): RgbFloat;
}

export abstract class BaseSameColorEffect<A extends AnimationMode>
  extends BaseSameColorEffectLogic<A>
  implements Effect<A, PixelPoint1D>
{
  abstract readonly animationMode: A;
  abstract readonly effectClassId: string;
  category?: EffectCategory;
  pointType: '1D' = '1D';
  readonly isSpatiallyUniform = true;
  isStateful: boolean = false;
  parameters?: EffectParameterView;
  createLogic() {
    return this;
  }
}

export abstract class PerPixelEffect<A extends AnimationMode, P extends PixelPoint>
  extends PerPixelEffectLogic<A, P>
  implements Effect<A, P>
{
  abstract readonly animationMode: A;
  abstract readonly effectClassId: string;
  category?: EffectCategory;
  abstract readonly pointType: PixelPointType;
  isStateful: boolean = false;
  parameters?: EffectParameterView;
  createLogic() {
    return this;
  }
}
