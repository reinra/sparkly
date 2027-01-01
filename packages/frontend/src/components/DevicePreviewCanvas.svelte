<script lang="ts">
  import type { DevicePreviewLayout, FallingLedGraph, LedGraph } from '@sparkly/common';
  import { getVirtualStringLayoutPreset } from '@sparkly/common/virtual-device';
  import {
    drawLedSequence,
    getLedMarkerSizes,
    getLedSequenceGrid,
    type LedSequenceOrder,
    type LineView,
    type PreviewDisplayMode,
  } from '../utils/DevicePreview';

  interface Props {
    frame: string;
    displayMode: PreviewDisplayMode;
    sequenceOrder?: LedSequenceOrder;
    layout?: DevicePreviewLayout;
    lineView?: LineView;
    fitViewport?: boolean;
    fillLayout?: boolean;
    wiringOnly?: boolean;
    label: string;
  }

  let {
    frame,
    displayMode,
    sequenceOrder = 'rows',
    layout,
    lineView = 'hidden',
    fitViewport = false,
    fillLayout = false,
    wiringOnly = false,
    label,
  }: Props = $props();
  let canvas = $state<HTMLCanvasElement>();
  let width = $state(0);
  let height = $state(0);
  const ledCount = $derived(frame.length / 3);
  const sequenceGrid = $derived(
    displayMode === 'sequence' ? getLedSequenceGrid(width, ledCount, fitViewport ? height : undefined) : undefined
  );
  const geometry = $derived(
    displayMode === '2d-mapping' && layout && width > 0 && height > 0
      ? fitLayout(layout, width, height, fillLayout)
      : undefined
  );
  const selectedGraph = $derived(
    lineView === 'falling-graph' ? layout?.fallingGraph : lineView === 'graph' ? layout?.graph : undefined
  );
  const graphGeometry = $derived(selectedGraph && geometry ? fitGraph(selectedGraph, geometry.points) : undefined);

  function routeLineByLineWiring(points: readonly { x: number; y: number }[], vertical: boolean, clearance: number) {
    const along = vertical ? 'y' : 'x';
    const across = vertical ? 'x' : 'y';
    const position = (u: number, v: number) => (vertical ? { x: v, y: u } : { x: u, y: v });

    return points.flatMap((point, index) => {
      const previous = points[index - 1];
      if (!previous || previous[across] === point[across]) return [point];

      // Take the return past both ends of the rows, across the gap between them.
      const direction = Math.sign(previous[along] - point[along]);
      const rowEnd = previous[along] + direction * clearance;
      const rowStart = point[along] - direction * clearance;
      const gap = (previous[across] + point[across]) / 2;
      return [
        position(rowEnd, previous[across]),
        position(rowEnd, gap),
        position(rowStart, gap),
        position(rowStart, point[across]),
        point,
      ];
    });
  }

  function routeCurtainWiring(points: readonly { x: number; y: number }[], clearance: number) {
    if (!points.length) return [];

    const bottomByColumn = new Map<number, number>();
    let top = points[0].y;
    for (const { x, y } of points) {
      top = Math.min(top, y);
      bottomByColumn.set(x, Math.max(bottomByColumn.get(x) ?? y, y));
    }

    const cableY = top - clearance;
    const drops = Array.from(bottomByColumn, ([x, bottom]) => [
      { x, y: cableY },
      { x, y: bottom },
    ]);
    return [[drops[0][0], drops[drops.length - 1][0]], ...drops];
  }

  function routeMeasuredCurtainWiring(points: readonly ScreenPoint[], dropLength: number, clearance: number) {
    const cableY = Math.min(...points.map(({ y }) => y)) - clearance;
    const drops = Array.from({ length: points.length / dropLength }, (_, index) => {
      const start = index * dropLength;
      return [{ x: points[start].x, y: cableY }, ...points.slice(start, start + dropLength)];
    });
    const topXs = drops.map(([start]) => start.x);
    return [
      [
        { x: Math.min(...topXs), y: cableY },
        { x: Math.max(...topXs), y: cableY },
      ],
      ...drops,
    ];
  }

  function fitLayout(layout: DevicePreviewLayout, width: number, height: number, fill: boolean) {
    const fitWidth = fill ? width : Math.min(width, height * layout.aspect_ratio);
    const fitHeight = fill ? height : fitWidth / layout.aspect_ratio;
    const settings = 'settings' in layout ? layout.settings : undefined;
    const measuredDropLength = 'stringLengths' in layout ? layout.curtainDropLength : undefined;
    const curtain = settings === null || Boolean(measuredDropLength);
    const mode = settings?.mode;
    const fixedLayout = 'stringLengths' in layout || Boolean(getVirtualStringLayoutPreset(mode));
    const closed = mode === 'loop' || mode === 'rectangle';
    const rightAngleSpiral = mode === 'right-angle-spiral';
    const spiral = mode === 'curved-spiral' || rightAngleSpiral;
    const lineByLine = mode === 'line-by-line';
    // Leave room for perimeter markers and for wiring around the ends of rows.
    const scale = rightAngleSpiral ? 0.88 : spiral ? 0.92 : closed ? 0.94 : lineByLine || curtain ? 0.97 : 1;
    const centerX = width / 2;
    const centerY = height / 2;
    const points = layout.coordinates.map(({ id, x, y }) => ({
      id,
      x: centerX + (x - 0.5) * fitWidth * scale,
      y: centerY + (0.5 - y) * fitHeight * scale,
    }));

    let extentX = 0;
    let extentY = 0;
    for (const point of points) {
      extentX = Math.max(extentX, Math.abs(point.x - centerX));
      extentY = Math.max(extentY, Math.abs(point.y - centerY));
    }
    const { spacing, radius, radii } = getLedMarkerSizes(points, Math.min(fitWidth, fitHeight), fixedLayout, spiral);
    const wireStroke = Math.min(1.5, radius * 0.35);
    const markerStroke = Math.min(wireStroke, (spacing - 2 * radius) * 0.8);
    // Reserve room for markers and for wiring above or around the LEDs.
    const wireClearance = curtain ? radius * 1.75 : radius * 1.25;
    const margin = curtain || lineByLine ? wireClearance + wireStroke / 2 : radius + markerStroke / 2;
    const fitX = Math.min(1, centerX / (extentX + margin));
    const fitY = Math.min(1, centerY / (extentY + margin));
    const fit = Math.min(fitX, fitY);
    const scaleX = fill ? fitX : fit;
    const scaleY = fill ? fitY : fit;
    const fittedPoints =
      fit === 1
        ? points
        : points.map(({ id, x, y }) => ({
            id,
            x: centerX + (x - centerX) * scaleX,
            y: centerY + (y - centerY) * scaleY,
          }));
    const rotation = settings?.rotation;
    const vertical = rotation === 90 || rotation === 270;
    let wiring: ScreenPoint[][];
    const wiringStarts = new Set([0]);
    if (measuredDropLength) {
      wiring = routeMeasuredCurtainWiring(fittedPoints, measuredDropLength, wireClearance * fit);
    } else if ('stringLengths' in layout) {
      let start = 0;
      wiring = layout.stringLengths.map((length) => {
        wiringStarts.add(fittedPoints[start].id);
        const path = fittedPoints.slice(start, start + length);
        start += length;
        return path;
      });
    } else if (curtain) {
      wiring = routeCurtainWiring(fittedPoints, wireClearance * fit);
    } else {
      wiring = [lineByLine ? routeLineByLineWiring(fittedPoints, vertical, wireClearance * fit) : fittedPoints];
    }
    return {
      points: fittedPoints,
      wiring,
      wiringStarts,
      radii: radii.map((radius) => radius * fit),
      wireStroke: wireStroke * fit,
      markerStroke: markerStroke * fit,
      closed,
    };
  }

  type ScreenPoint = { x: number; y: number };
  type ScreenEdge = [ScreenPoint, ScreenPoint];

  function fitGraph(graph: LedGraph | FallingLedGraph, points: ReturnType<typeof fitLayout>['points']) {
    const paths = graph.edges.map(({ from, to }): ScreenEdge => [points[from], points[to]]);
    if ('startIndices' in graph) {
      return {
        paths,
        bridges: [],
        startIndices: new Set(graph.startIndices),
        outgoingIndices: new Set(graph.edges.map(({ from }) => from)),
        directed: true,
      };
    }
    const bridges = graph.bridgeEdges.map(([from, to]): ScreenEdge => [points[from], points[to]]);
    return { paths, bridges, startIndices: new Set([graph.startIndex]), directed: false };
  }

  function strokePaths(
    ctx: CanvasRenderingContext2D,
    paths: readonly (readonly { x: number; y: number }[])[],
    color: string,
    closed = false
  ) {
    ctx.beginPath();
    for (const path of paths) {
      ctx.moveTo(path[0].x, path[0].y);
      for (let index = 1; index < path.length; index++) ctx.lineTo(path[index].x, path[index].y);
      if (closed) ctx.closePath();
    }
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  function strokeArrowheads(ctx: CanvasRenderingContext2D, edges: ScreenEdge[]) {
    ctx.beginPath();
    for (const [from, to] of edges) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const distance = Math.hypot(dx, dy);
      if (distance === 0) continue;
      const size = Math.min(7, distance * 0.22);
      const x = from.x + dx * 0.6;
      const y = from.y + dy * 0.6;
      const backX = (dx / distance) * size;
      const backY = (dy / distance) * size;
      ctx.moveTo(x - backX - backY * 0.6, y - backY + backX * 0.6);
      ctx.lineTo(x, y);
      ctx.lineTo(x - backX + backY * 0.6, y - backY - backX * 0.6);
    }
    ctx.strokeStyle = '#d5e7fb';
    ctx.stroke();
  }

  function drawStrip(
    canvas: HTMLCanvasElement,
    width: number,
    height: number,
    frame: string,
    geometry: ReturnType<typeof fitLayout> | undefined,
    graph: ReturnType<typeof fitGraph> | undefined,
    lineView: LineView,
    wiringOnly: boolean
  ) {
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!geometry?.points.length) return;

    const { points, wiring, wiringStarts, radii, wireStroke, markerStroke, closed } = geometry;
    ctx.lineWidth = wireStroke;
    ctx.lineJoin = 'round';
    if (graph) {
      strokePaths(ctx, graph.paths, '#839dbd');
      if (graph.directed) strokeArrowheads(ctx, graph.paths);
      else strokePaths(ctx, graph.bridges, '#f5b45a');
    } else if (lineView === 'wiring') {
      strokePaths(ctx, wiring, wiringOnly ? '#737d8c' : '#536176', closed);
    }

    ctx.lineWidth = markerStroke;
    const startColor = wiringOnly ? '#737d8c' : graph ? '#84f3a3' : '#d5e7fb';
    for (const [index, { id, x, y }] of points.entries()) {
      const radius = radii[index];
      const red = frame.charCodeAt(id * 3) || 0;
      const green = frame.charCodeAt(id * 3 + 1) || 0;
      const blue = frame.charCodeAt(id * 3 + 2) || 0;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      const isStart = graph ? graph.startIndices.has(id) : lineView === 'wiring' && wiringStarts.has(id);
      ctx.fillStyle = wiringOnly ? '#8b94a2' : `rgb(${red}, ${green}, ${blue})`;
      if (!wiringOnly || !isStart) ctx.fill();
      if (isStart || (!wiringOnly && !(red || green || blue))) {
        ctx.strokeStyle = isStart ? startColor : '#303847';
        ctx.stroke();
      }
      if (graph?.outgoingIndices && !graph.outgoingIndices.has(id)) {
        ctx.beginPath();
        ctx.arc(x, y, radius * 0.6, 0, Math.PI * 2);
        ctx.fillStyle = '#f5b45a';
        ctx.fill();
      }
    }
  }

  $effect(() => {
    if (!canvas) return;
    if (displayMode === 'sequence') {
      drawLedSequence(canvas, sequenceGrid, ledCount, sequenceOrder, (id) => {
        const offset = id * 3;
        return `rgb(${frame.charCodeAt(offset)}, ${frame.charCodeAt(offset + 1)}, ${frame.charCodeAt(offset + 2)})`;
      });
    } else {
      drawStrip(canvas, width, height, frame, geometry, graphGeometry, lineView, wiringOnly);
    }
  });
</script>

<div
  class="preview"
  class:viewport={fitViewport}
  class:sequence={displayMode === 'sequence'}
  bind:clientWidth={width}
  bind:clientHeight={height}
  role="img"
  aria-label={label}
>
  {#key displayMode}
    {#if displayMode === '2d-mapping' || ledCount}
      <canvas class:layout-canvas={displayMode === '2d-mapping'} bind:this={canvas} aria-hidden="true"></canvas>
    {/if}
  {/key}
</div>

<style>
  .preview {
    position: relative;
    min-width: 0;
    min-height: 0;
  }
  .viewport {
    height: 100%;
  }
  .sequence {
    display: flex;
    justify-content: center;
    align-items: center;
    overflow: auto;
  }
  .layout-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
</style>
