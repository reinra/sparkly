import type { VirtualDeviceLayout, VirtualDeviceLayoutSettings } from '@sparkly/common';

export const DEFAULT_VIRTUAL_DEVICE_LAYOUT: Readonly<VirtualDeviceLayoutSettings> = {
  aspect_ratio: '16:9',
  mode: 'zig-zag',
  rotation: 0,
  flip: false,
};

const ASPECT_RATIOS: Record<VirtualDeviceLayoutSettings['aspect_ratio'], number> = {
  '16:9': 16 / 9,
  '1:1': 1,
  '4:3': 4 / 3,
  '2:1': 2,
};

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

export function createVirtualDeviceLayout(count: number, settings: VirtualDeviceLayoutSettings): VirtualDeviceLayout {
  const { mode, rotation, flip } = settings;
  const ratio = ASPECT_RATIOS[settings.aspect_ratio];
  const columns = gridColumns(count, ratio);
  const rows = Math.ceil(count / columns);
  const coordinates = Array.from({ length: count }, (_, id) => {
    let x: number;
    let y: number;
    if (mode === 'loop') {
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

    // Apply orientation in screen coordinates, then convert to Sparkly's upward Y axis.
    switch (rotation) {
      case 90:
        [x, y] = [1 - y, x];
        break;
      case 180:
        [x, y] = [1 - x, 1 - y];
        break;
      case 270:
        [x, y] = [y, 1 - x];
        break;
    }
    return { id, x: flip ? 1 - x : x, y: 1 - y };
  });

  return {
    settings: { ...settings },
    aspect_ratio: rotation === 90 || rotation === 270 ? 1 / ratio : ratio,
    coordinates,
  };
}
