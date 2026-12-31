import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CURTAIN_210 } from '@sparkly/common/virtual-device';
import { getCurtainGridPoints } from '../src/deviceClient/CurtainGrid';

test('the 210-LED Curtain keeps its wiring grid when a scan contains a false drop boundary', () => {
  const { columns, rows, ledCount } = CURTAIN_210;
  const points = Array.from({ length: ledCount }, (_, index) => ({ y: 1 - (index % rows) / rows }));
  points[2 * rows - 2].y = 0.04;
  points[2 * rows - 1].y = 0.415;
  points[2 * rows].y = 0.79;

  const grid = getCurtainGridPoints(points, ledCount);
  const flippedGrid = getCurtainGridPoints(points, ledCount, true);
  for (const [index, point] of grid.entries()) {
    const column = Math.floor(index / rows);
    const row = index % rows;
    assert.deepEqual(point, { index, column, row });
    assert.deepEqual(flippedGrid[index], { index, column: columns - 1 - column, row });
  }
  assert.equal(grid.length, ledCount);
});
