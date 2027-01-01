import {
  CURTAIN_210,
  getVirtualStringLayoutPreset,
  type VIRTUAL_STRING_LAYOUT_PRESETS,
  type VirtualCurtainLayoutSettings,
  type VirtualDeviceLayout,
  type VirtualDeviceLayoutSettings,
} from '@sparkly/common/virtual-device';
import { CHRISTMAS_TREE_ASPECT_RATIO, CHRISTMAS_TREE_COORDINATES } from './ChristmasTreeExample';
import type { DeviceLayout } from './DeviceDriver';

export const DEFAULT_VIRTUAL_CURTAIN_LAYOUT: Readonly<VirtualCurtainLayoutSettings> = { mode: 'ideal', flip: false };

const NATURAL_DROP_LENGTHS = [1.06, 0.87, 1.16, 0.95, 0.8, 1.1, 0.91, 1.2, 0.84, 1.01];

export function createVirtualCurtainLayout(settings: VirtualCurtainLayoutSettings): VirtualDeviceLayout {
  const { columns, rows, ledCount } = CURTAIN_210;
  const natural = settings.mode === 'natural';
  const heightScale = natural ? Math.max(...NATURAL_DROP_LENGTHS) : 1;
  return {
    settings: null,
    curtain_settings: { ...settings },
    aspect_ratio: CURTAIN_210.aspectRatio / heightScale,
    coordinates: Array.from({ length: ledCount }, (_, id) => {
      const column = Math.floor(id / rows);
      const length = natural ? NATURAL_DROP_LENGTHS[column] : 1;
      const x = (column + 0.5) / columns;
      return { id, x: settings.flip ? 1 - x : x, y: 1 - (0.5 + (id % rows) * length) / (rows * heightScale) };
    }),
  };
}

export const DEFAULT_VIRTUAL_DEVICE_LAYOUT: Readonly<VirtualDeviceLayoutSettings> = {
  aspect_ratio: '9:16',
  mode: 'zig-zag',
  rotation: 0,
  flip: false,
};

const ASPECT_RATIOS: Record<VirtualDeviceLayoutSettings['aspect_ratio'], number> = {
  '16:9': 16 / 9,
  '1:1': 1,
  '4:3': 4 / 3,
  '2:1': 2,
  '9:16': 9 / 16,
  '3:4': 3 / 4,
  '1:2': 1 / 2,
};

const PRESET_GEOMETRY: {
  [Preset in (typeof VIRTUAL_STRING_LAYOUT_PRESETS)[number] as Preset['mode']]: {
    previewAspectRatio: number;
    sourceAspectRatio: number;
    coordinates: readonly (readonly [number, number])[] & { length: Preset['ledCount'] };
  };
} = {
  'christmas-tree-example': {
    previewAspectRatio: 1,
    sourceAspectRatio: CHRISTMAS_TREE_ASPECT_RATIO,
    coordinates: CHRISTMAS_TREE_COORDINATES,
  },
};

export function virtualLayoutSnapshot(preview: VirtualDeviceLayout) {
  const { coordinates, settings, aspect_ratio } = preview;
  const preset = getVirtualStringLayoutPreset(settings?.mode);
  const quarterTurn = settings?.rotation === 90 || settings?.rotation === 270;
  const sourceRatio = preset ? PRESET_GEOMETRY[preset.mode].sourceAspectRatio : aspect_ratio;
  const [scaleX, scaleY] = preset && quarterTurn ? [1, sourceRatio] : [sourceRatio, 1];
  const device: DeviceLayout = {
    coordinates:
      scaleX === 1 && scaleY === 1 ? coordinates : coordinates.map(({ x, y }) => ({ x: x * scaleX, y: y * scaleY })),
  };
  return { preview, device };
}

const SPIRAL_TURNS = 3.5;
const CURVE_SAMPLES_PER_TURN = 360;
type Point = { x: number; y: number };

function gridColumns(count: number, ratio: number): number {
  let columns = 1;
  let spacing = 0;
  for (let candidate = 1; candidate <= count; candidate++) {
    const candidateSpacing = Math.min(ratio / candidate, 1 / Math.ceil(count / candidate));
    if (candidateSpacing > spacing) {
      columns = candidate;
      spacing = candidateSpacing;
    }
  }
  return columns;
}

function pathDistances(points: readonly Point[], ratio: number): number[] {
  const distances = [0];
  for (let index = 1; index < points.length; index++) {
    const previous = points[index - 1];
    const point = points[index];
    distances.push(distances[index - 1] + Math.hypot((point.x - previous.x) * ratio, point.y - previous.y));
  }
  return distances;
}

function interpolatePoint(start: Point, end: Point, fraction: number): Point {
  return {
    x: start.x + (end.x - start.x) * fraction,
    y: start.y + (end.y - start.y) * fraction,
  };
}

function sampleCornerPath(corners: readonly Point[], count: number, ratio: number, closed: boolean): Point[] {
  const distances = pathDistances(corners, ratio);
  const length = distances[distances.length - 1];
  const intervals = closed ? count : count - 1;
  const minimumSteps = intervals >= corners.length - 1 ? 1 : 0;
  let first = 0;
  const points = corners.slice(1).flatMap((end, index) => {
    const start = corners[index];
    const remaining = corners.length - index - 2;
    const target = Math.round((distances[index + 1] / length) * intervals);
    // Reserve room for every corner, even where an inner edge is short.
    const next = Math.min(intervals - remaining * minimumSteps, Math.max(first + minimumSteps, target));
    const steps = next - first;
    first = next;
    return Array.from({ length: steps }, (_, step) => interpolatePoint(start, end, step / steps));
  });

  if (!closed && count > 0) points.push(corners[corners.length - 1]);
  return points;
}

function curvedSpiralPoints(count: number, ratio: number): Point[] {
  const samples = SPIRAL_TURNS * CURVE_SAMPLES_PER_TURN;
  const curve = Array.from({ length: samples + 1 }, (_, index) => {
    const fraction = index / samples;
    const angle = fraction * SPIRAL_TURNS * 2 * Math.PI - Math.PI / 2;
    const radius = (1 - fraction) / 2;
    return { x: 0.5 + Math.cos(angle) * radius, y: 0.5 + Math.sin(angle) * radius };
  });
  const distances = pathDistances(curve, ratio);
  let segment = 1;
  return Array.from({ length: count }, (_, index) => {
    const target = distances[samples] * (index / Math.max(1, count - 1));
    while (distances[segment] < target) segment++;
    const start = distances[segment - 1];
    return interpolatePoint(curve[segment - 1], curve[segment], (target - start) / (distances[segment] - start));
  });
}

function rightAngleSpiralPoints(count: number, ratio: number): Point[] {
  const turns = Math.ceil(SPIRAL_TURNS);
  // Use the shorter side to keep the turns equally spaced without crossing in portrait layouts.
  const yPitch = (0.5 * Math.min(1, ratio)) / turns;
  const xPitch = yPitch / ratio;
  const corners = [{ x: 0, y: 0 }];
  for (let turn = 0; turn < turns; turn++) {
    const left = turn * xPitch;
    const top = turn * yPitch;
    const right = 1 - left;
    const bottom = 1 - top;
    corners.push(
      { x: right, y: top },
      { x: right, y: bottom },
      { x: left, y: bottom },
      { x: left, y: (turn + 1) * yPitch }
    );
  }
  // Finish the center run at the opposite side of the remaining interior.
  corners.push({ x: 1 - turns * xPitch, y: 0.5 });
  return sampleCornerPath(corners, count, ratio, false);
}

function createPath(mode: VirtualDeviceLayoutSettings['mode'], count: number, ratio: number): Point[] | undefined {
  switch (mode) {
    case 'rectangle':
      return sampleCornerPath(
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
          { x: 0, y: 0 },
        ],
        count,
        ratio,
        true
      );
    case 'curved-spiral':
      return curvedSpiralPoints(count, ratio);
    case 'right-angle-spiral':
      return rightAngleSpiralPoints(count, ratio);
  }
}

export function createVirtualDeviceLayout(count: number, settings: VirtualDeviceLayoutSettings): VirtualDeviceLayout {
  const { mode, rotation, flip } = settings;
  const preset = getVirtualStringLayoutPreset(mode);
  const quarterTurn = rotation === 90 || rotation === 270;
  if (preset) {
    if (count !== preset.ledCount) {
      throw new Error(`${preset.name} requires ${preset.ledCount} LEDs`);
    }
    const { previewAspectRatio, coordinates } = PRESET_GEOMETRY[preset.mode];
    return {
      settings: { ...settings },
      aspect_ratio: quarterTurn ? 1 / previewAspectRatio : previewAspectRatio,
      coordinates: coordinates.map(([x, y], id) => orientLed(id, x, y, rotation, flip)),
    };
  }
  const ratio = ASPECT_RATIOS[settings.aspect_ratio];
  const columns = gridColumns(count, ratio);
  const rows = Math.ceil(count / columns);
  const path = createPath(mode, count, ratio);
  const coordinates = Array.from({ length: count }, (_, id) => {
    let x: number;
    let y: number;
    if (path) {
      ({ x, y } = path[id]);
    } else if (mode === 'loop') {
      const angle = (id * 2 * Math.PI) / count - Math.PI / 2;
      x = 0.5 + Math.cos(angle) * 0.5;
      y = 0.5 + Math.sin(angle) * 0.5;
    } else {
      const row = Math.floor(id / columns);
      const position = id % columns;
      const column = mode === 'zig-zag' && row % 2 === 1 ? columns - 1 - position : position;
      x = (column + 0.5) / columns;
      y = (row + 0.5) / rows;
    }

    return orientLed(id, x, 1 - y, rotation, flip);
  });

  return {
    settings: { ...settings },
    aspect_ratio: quarterTurn ? 1 / ratio : ratio,
    coordinates,
  };
}

function orientLed(id: number, x: number, y: number, rotation: VirtualDeviceLayoutSettings['rotation'], flip: boolean) {
  // Coordinates use Sparkly's upward Y axis.
  switch (rotation) {
    case 90:
      [x, y] = [y, 1 - x];
      break;
    case 180:
      [x, y] = [1 - x, 1 - y];
      break;
    case 270:
      [x, y] = [1 - y, x];
      break;
  }
  return { id, x: flip ? 1 - x : x, y };
}
