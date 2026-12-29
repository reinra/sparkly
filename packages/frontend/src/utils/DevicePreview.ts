export type PreviewDisplayMode = 'sequence' | '2d-mapping';
export type LedSequenceOrder = 'rows' | 'columns';
export type LineView = 'wiring' | 'graph' | 'falling-graph' | 'hidden';

export function getLedMarkerSizes(
  points: readonly { x: number; y: number }[],
  availableSpan: number,
  captured: boolean,
  spiral: boolean
) {
  const squaredDistances = points.map(() => availableSpan ** 2);
  for (const [index, point] of points.entries()) {
    for (let otherIndex = index + 1; otherIndex < points.length; otherIndex++) {
      const other = points[otherIndex];
      const squared = (point.x - other.x) ** 2 + (point.y - other.y) ** 2;
      squaredDistances[index] = Math.min(squaredDistances[index], squared);
      squaredDistances[otherIndex] = Math.min(squaredDistances[otherIndex], squared);
    }
  }

  if (!captured) {
    const spacing = Math.sqrt(Math.min(availableSpan ** 2, ...squaredDistances));
    const radius = spacing * (spiral ? 0.48 : 0.37);
    return { spacing, radius, radii: points.map(() => radius) };
  }

  // Use the lower quartile of positive nearest-neighbor distances so a few crowded spots do not shrink the entire layout.
  const ordered = squaredDistances.filter((distance) => distance > 0).sort((a, b) => a - b);
  const spacing = Math.sqrt(ordered[Math.floor(ordered.length / 4)] ?? availableSpan ** 2);
  const radius = Math.min(spacing * 0.32, availableSpan * 0.12);
  const radii = squaredDistances.map((distance) => Math.min(radius, Math.max(1, Math.sqrt(distance) * 0.4)));
  return { spacing, radius, radii };
}

export function readPreviewDisplayMode(deviceId: string, fallback: PreviewDisplayMode): PreviewDisplayMode {
  try {
    const saved = localStorage.getItem(`sparkly.device-preview.display-mode:${deviceId}`);
    if (saved === 'sequence' || saved === '2d-mapping') return saved;
  } catch {
    // The preview remains usable when storage is unavailable.
  }
  return fallback;
}

export function savePreviewDisplayMode(deviceId: string, mode: PreviewDisplayMode): void {
  try {
    localStorage.setItem(`sparkly.device-preview.display-mode:${deviceId}`, mode);
  } catch {
    // The selected mode still applies to the current view.
  }
}

export function readLedSequenceOrder(deviceId: string): LedSequenceOrder {
  try {
    if (localStorage.getItem(`sparkly.device-preview.sequence-order:${deviceId}`) === 'columns') return 'columns';
  } catch {
    // The preview remains usable when storage is unavailable.
  }
  return 'rows';
}

export function saveLedSequenceOrder(deviceId: string, order: LedSequenceOrder): void {
  try {
    localStorage.setItem(`sparkly.device-preview.sequence-order:${deviceId}`, order);
  } catch {
    // The selected order still applies to the current view.
  }
}

export function getLedSequenceGrid(availableWidth: number, ledCount: number, availableHeight?: number) {
  if (availableWidth <= 0 || !ledCount || availableHeight === 0) return;

  let box = 24;
  const gap = 4;
  const padding = 8;
  const widthWithGap = availableWidth - padding * 2 + gap;
  let columns = Math.max(1, Math.floor(widthWithGap / (box + gap)));
  if (availableHeight !== undefined) {
    const heightWithGap = availableHeight - padding * 2 + gap;
    let bestSize = 0;
    for (let candidate = 1; candidate <= ledCount; candidate++) {
      const rows = Math.ceil(ledCount / candidate);
      const size = Math.min(widthWithGap / candidate, heightWithGap / rows) - gap;
      if (size > bestSize) {
        columns = candidate;
        bestSize = size;
      }
    }
    box = Math.max(1, Math.floor(bestSize));
  }

  const step = box + gap;
  const rows = Math.ceil(ledCount / columns);
  const width = padding * 2 + columns * step - gap;
  const height = padding * 2 + rows * step - gap;
  return { columns, rows, box, padding, step, width, height };
}

export function drawLedSequence(
  canvas: HTMLCanvasElement,
  grid: ReturnType<typeof getLedSequenceGrid>,
  ledCount: number,
  order: LedSequenceOrder,
  colorAt: (index: number) => string
): void {
  if (!grid) return;

  const { columns, rows, box, padding, step, width, height } = grid;
  const ratio = window.devicePixelRatio || 1;

  const pixelWidth = Math.round(width * ratio);
  const pixelHeight = Math.round(height * ratio);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  if (canvas.style.width !== `${width}px`) canvas.style.width = `${width}px`;
  if (canvas.style.height !== `${height}px`) canvas.style.height = `${height}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.1)';
  ctx.lineWidth = 1;

  for (let index = 0; index < ledCount; index++) {
    const column = order === 'rows' ? index % columns : Math.floor(index / rows);
    const row = order === 'rows' ? Math.floor(index / columns) : index % rows;
    const x = padding + column * step;
    const y = padding + row * step;
    ctx.fillStyle = colorAt(index);
    ctx.beginPath();
    ctx.roundRect(x, y, box, box, Math.min(3, box / 2));
    ctx.fill();
    ctx.stroke();
  }
}
