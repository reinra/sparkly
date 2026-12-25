import type { PixelPoint2DGrid } from '../effects/Effect';

// Coordinates are normalized and Y increases upward. In the verified Curtain
// scan, the smallest return to the top was 0.662 and in-column rises stayed below 0.065.
const COLUMN_RESET_THRESHOLD = 0.35;

export function getCurtainGridPoints(
  points: readonly { y: number }[],
  ledCount: number,
  flipX = false
): PixelPoint2DGrid[] {
  if (points.length !== ledCount) throw new Error(`The Curtain layout must contain ${ledCount} mapped LEDs`);

  const invalidMapping = 'The Curtain mapping must form multiple equal-length drops in wiring order';
  let rows: number | undefined;
  let column = 0;
  let row = 0;
  const grid = points.map(({ y }, index) => {
    if (!Number.isFinite(y)) throw new Error(invalidMapping);
    if (index > 0) {
      if (y - points[index - 1].y > COLUMN_RESET_THRESHOLD) {
        rows ??= row + 1;
        if (row + 1 !== rows) throw new Error(invalidMapping);
        column++;
        row = 0;
      } else {
        row++;
      }
    }
    return { index, column, row };
  });
  if (rows === undefined || rows < 2 || row + 1 !== rows) throw new Error(invalidMapping);
  return flipX ? grid.map((point) => ({ ...point, column: column - point.column })) : grid;
}
