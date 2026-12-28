import { EffectPurpose } from '@sparkly/common';
import { BLACK, WHITE, type RgbFloat } from '../../color/ColorFloat';
import { AnimationMode, type EffectContextStatic, type PixelPoint2DGrid } from '../Effect';
import type { StatelessEffect } from '../BaseEffects';

export class GridFrameEffect implements StatelessEffect<AnimationMode.Static, PixelPoint2DGrid> {
  readonly isWhiteOnly = true;
  readonly animationMode = AnimationMode.Static;
  readonly effectClassId = 'grid_frame';
  readonly effectId = 'grid_frame';
  readonly effectNameKey = 'effects.gridFrame.name';
  readonly purpose = EffectPurpose.Test;
  readonly pointType = '2D-grid';
  readonly isStateful = false;
  readonly skipInAutoRotate = true;

  createLogic() {
    return this;
  }

  renderGlobal(ctx: EffectContextStatic, points: PixelPoint2DGrid[]): RgbFloat[] {
    let lastColumn = 0;
    let lastRow = 0;
    for (const { column, row } of points) {
      lastColumn = Math.max(lastColumn, column);
      lastRow = Math.max(lastRow, row);
    }

    const colors = new Array<RgbFloat>(ctx.pixelCount).fill(BLACK);
    for (const { index, column, row } of points) {
      const onFrame = column === 0 || column === lastColumn || row === 0 || row === lastRow;
      if (onFrame || onDiagonal(column, row, lastColumn, lastRow)) colors[index] = WHITE;
    }
    return colors;
  }
}

function onDiagonal(column: number, row: number, lastColumn: number, lastRow: number): boolean {
  // Sample along the longer axis to avoid gaps on a rectangular grid.
  if (lastRow >= lastColumn) {
    const diagonalColumn = Math.round((row * lastColumn) / lastRow);
    return column === diagonalColumn || column === lastColumn - diagonalColumn;
  }
  const diagonalRow = Math.round((column * lastRow) / lastColumn);
  return row === diagonalRow || row === lastRow - diagonalRow;
}
