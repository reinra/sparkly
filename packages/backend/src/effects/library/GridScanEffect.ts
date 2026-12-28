import { EffectPurpose } from '@sparkly/common';
import { BLACK, WHITE, type RgbFloat } from '../../color/ColorFloat';
import {
  AnimationMode,
  type EffectContextLoop,
  type EffectLogic,
  type EffectLoop,
  type PixelPoint2DGrid,
} from '../Effect';
import type { EffectNameKey } from '../EffectName';

abstract class GridScanEffect
  implements EffectLoop<PixelPoint2DGrid>, EffectLogic<AnimationMode.Loop, PixelPoint2DGrid>
{
  readonly animationMode = AnimationMode.Loop;
  readonly isWhiteOnly = true;
  abstract readonly effectClassId: string;
  abstract readonly effectId: string;
  abstract readonly effectNameKey: EffectNameKey;
  protected abstract readonly axis: 'row' | 'column';
  readonly purpose = EffectPurpose.Test;
  readonly pointType = '2D-grid';
  readonly isStateful = false;
  readonly skipInAutoRotate = true;

  getLoopDurationSeconds(): number {
    return 3;
  }

  createLogic() {
    return this;
  }

  renderGlobal(ctx: EffectContextLoop, points: PixelPoint2DGrid[]): RgbFloat[] {
    const axis = this.axis;
    const lineCount = points.reduce((count, point) => Math.max(count, point[axis] + 1), 0);
    const activeLine = Math.floor(ctx.phase * lineCount);
    const colors = new Array<RgbFloat>(ctx.pixelCount);
    for (const point of points) colors[point.index] = point[axis] === activeLine ? WHITE : BLACK;
    return colors;
  }
}

export class GridRowScanEffect extends GridScanEffect {
  readonly effectClassId = 'grid_row_scan';
  readonly effectId = this.effectClassId;
  readonly effectNameKey = 'effects.gridRowScan.name';
  protected readonly axis = 'row';
}

export class GridColumnScanEffect extends GridScanEffect {
  readonly effectClassId = 'grid_column_scan';
  readonly effectId = this.effectClassId;
  readonly effectNameKey = 'effects.gridColumnScan.name';
  protected readonly axis = 'column';
}
