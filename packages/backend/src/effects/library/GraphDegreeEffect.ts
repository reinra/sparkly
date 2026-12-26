import { BLACK, type RgbFloat } from '../../color/ColorFloat';
import { BLUE_HSL_COLOR, hslToRgbFloat } from '../../color/Hsl';
import type { StatelessEffect } from '../BaseEffects';
import { AnimationMode, type EffectContextStatic, type PixelPointGraph } from '../Effect';

export class GraphDegreeEffect implements StatelessEffect<AnimationMode.Static, PixelPointGraph> {
  readonly animationMode = AnimationMode.Static;
  readonly effectClassId = 'graph_degree';
  readonly effectId = 'graph_degree';
  readonly effectName = 'Graph Degree';
  readonly category = 'static';
  readonly pointType = 'graph';
  readonly isStateful = false;

  createLogic() {
    return this;
  }

  renderGlobal(ctx: EffectContextStatic, points: PixelPointGraph[]): RgbFloat[] {
    let minDegree = Infinity;
    let maxDegree = 0;
    for (const { neighbors } of points) {
      minDegree = Math.min(minDegree, neighbors.length);
      maxDegree = Math.max(maxDegree, neighbors.length);
    }

    const degreeRange = Math.max(1, maxDegree - minDegree);
    const colors = new Array<RgbFloat>(ctx.pixelCount).fill(BLACK);
    for (const { index, neighbors } of points) {
      const progress = (neighbors.length - minDegree) / degreeRange;
      colors[index] = hslToRgbFloat({ ...BLUE_HSL_COLOR, hue: BLUE_HSL_COLOR.hue * (1 - progress) });
    }
    return colors;
  }
}
