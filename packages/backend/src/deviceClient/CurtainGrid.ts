import { CURTAIN_210 } from '@sparkly/common/virtual-device';
import type { PixelPoint2DGrid } from '../effects/Effect';

// Coordinates are normalized and Y increases upward. In the verified Curtain
// scan, the smallest return to the top was 0.662 and in-column rises stayed below 0.065.
const COLUMN_RESET_THRESHOLD = 0.35;
const INVALID_MAPPING = 'The Curtain mapping must form multiple equal-length drops in wiring order';

export function getCurtainGridPoints(
  points: readonly { y: number }[],
  ledCount: number,
  flipX = false
): PixelPoint2DGrid[] {
  if (points.length !== ledCount) throw new Error(`The Curtain layout must contain ${ledCount} mapped LEDs`);
  if (points.some(({ y }) => !Number.isFinite(y))) throw new Error(INVALID_MAPPING);

  // The 210-LED Curtain has fixed drop lengths even when a scan contains false resets.
  const rows = ledCount === CURTAIN_210.ledCount ? CURTAIN_210.rows : inferDropLength(points);
  const columns = ledCount / rows;
  return points.map((_, index) => {
    const column = Math.floor(index / rows);
    return { index, column: flipX ? columns - 1 - column : column, row: index % rows };
  });
}

function inferDropLength(points: readonly { y: number }[]): number {
  let rows: number | undefined;
  let dropStart = 0;
  for (let index = 1; index < points.length; index++) {
    if (points[index].y - points[index - 1].y > COLUMN_RESET_THRESHOLD) {
      rows ??= index - dropStart;
      if (index - dropStart !== rows) throw new Error(INVALID_MAPPING);
      dropStart = index;
    }
  }
  if (rows === undefined || rows < 2 || points.length - dropStart !== rows) throw new Error(INVALID_MAPPING);
  return rows;
}
