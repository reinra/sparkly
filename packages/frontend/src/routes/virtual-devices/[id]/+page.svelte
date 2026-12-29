<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';

  import { page } from '$app/state';
  import { untrack } from 'svelte';
  import type { FallingLedGraph, LedGraph, VirtualDeviceLayoutResponse } from '@sparkly/common';
  import {
    getVirtualStringLayoutPreset,
    VIRTUAL_LAYOUT_ASPECT_RATIOS,
    VIRTUAL_STRING_LAYOUT_PRESETS,
    type VirtualDeviceLayout,
    type VirtualLayoutUpdate,
  } from '@sparkly/common/virtual-device';
  import { backendClient } from '../../../FrontendApiClient';
  import {
    drawLedSequence,
    getLedSequenceGrid,
    readLedSequenceOrder,
    readPreviewDisplayMode,
    saveLedSequenceOrder,
    savePreviewDisplayMode,
    type LedSequenceOrder,
    type PreviewDisplayMode,
  } from '../../../utils/DevicePreview';

  const { t } = useI18n();

  const FRAME_INTERVAL = 1000 / 30;
  const RETRY_INTERVAL = 1000;
  let modeLabels: Record<string, string> = $derived({
    off: t('virtualDevices.id.off'),
    rt: t('virtualDevices.id.realTime'),
    movie: t('virtualDevices.id.movie'),
  });
  type LineView = 'wiring' | 'graph' | 'falling-graph' | 'hidden';

  let canvas = $state<HTMLCanvasElement>();
  let sequenceCanvas = $state<HTMLCanvasElement>();
  let displayPanel = $state<HTMLDetailsElement>();
  let layoutPanel = $state<HTMLDetailsElement>();
  let frame = $state('');
  let frameDisplayMode = $state<PreviewDisplayMode>();
  let displayMode = $state<PreviewDisplayMode>('2d-mapping');
  let sequenceOrder = $state<LedSequenceOrder>('rows');
  let sequenceReversed = $state(false);
  let savingSequenceReverse = $state(false);
  let sequenceReverseError = $state('');
  let sequenceReverseChange = 0;
  let phase = $state<number | null>(null);
  let showPhase = $state(false);
  const phaseKey = $derived(`sparkly.device-preview.show-phase:${page.params.id}`);
  let outputLedCount = $state(0);
  let deviceName = $state('');
  let mode = $state('');
  let nextMode = $state('');
  let error = $state('');
  let modeError = $state('');
  let updating = $state(false);
  let layout = $state.raw<VirtualDeviceLayoutResponse>();
  let lineView = $state<LineView>('wiring');
  const lineViewKey = $derived(`sparkly.virtual-device.line-view:${page.params.id}`);
  let draft = $state<VirtualLayoutUpdate>();
  let layoutError = $state('');
  let savingLayout = $state(false);
  const status = $derived(
    error ||
      modeError ||
      (displayMode === '2d-mapping' ? layoutError || (savingLayout ? 'Saving layout…' : '') : sequenceReverseError)
  );
  const visiblePhase = $derived(showPhase && !error ? phase : null);
  let layoutRequest: AbortController | undefined;
  let width = $state(0);
  let height = $state(0);
  const sequenceGrid = $derived(
    displayMode === 'sequence' ? getLedSequenceGrid(width, outputLedCount, height) : undefined
  );
  let modeChange = 0;
  let modeLabel = $derived(modeLabels[mode] ?? t('virtualDevices.id.connecting'));
  let modeAction = $derived(
    nextMode === 'off'
      ? t('virtualDevices.id.switchOff')
      : t('virtualDevices.id.switchMode', { mode: modeLabels[nextMode] ?? t('virtualDevices.id.nextMode') })
  );
  let geometry = $derived(layout && width > 0 && height > 0 ? fitLayout(layout, width, height) : undefined);
  let selectedGraph = $derived(
    lineView === 'falling-graph' ? layout?.fallingGraph : lineView === 'graph' ? layout?.graph : undefined
  );
  let graphGeometry = $derived(selectedGraph && geometry ? fitGraph(selectedGraph, geometry.points) : undefined);
  let previewLabel = $derived.by(() => {
    if (displayMode === 'sequence') return t('devicePreview.sequence');
    if (lineView === 'falling-graph') return t('virtualDevices.id.fallingGraphDescription');
    if (lineView === 'graph' && layout)
      return t('virtualDevices.id.graphDescription', { index: layout.graph.startIndex });
    if (lineView === 'wiring') return t('virtualDevices.id.wiringDescription');
    return t('virtualDevices.id.hiddenDescription');
  });
  let availablePresets = $derived(VIRTUAL_STRING_LAYOUT_PRESETS.filter((preset) => preset.ledCount === outputLedCount));

  $effect(() => {
    const key = lineViewKey;
    try {
      lineView = parseLineView(localStorage.getItem(key));
    } catch {
      lineView = 'wiring';
    }
  });

  $effect(() => {
    const deviceId = page.params.id!;
    displayMode = readPreviewDisplayMode(deviceId, '2d-mapping');
    sequenceOrder = readLedSequenceOrder(deviceId);
    const key = phaseKey;
    try {
      showPhase = localStorage.getItem(key) === 'true';
    } catch {
      showPhase = false;
    }
  });

  $effect(() => {
    const deviceId = page.params.id!;
    const ledCount = outputLedCount;
    layout = undefined;
    draft = undefined;
    layoutError = '';
    savingLayout = false;
    if (!ledCount) return;

    const request = new AbortController();
    layoutRequest = request;
    let timer: ReturnType<typeof setTimeout>;

    async function loadLayout() {
      try {
        const result = await backendClient.getVirtualLayout({
          query: { device_id: deviceId },
          fetchOptions: { signal: request.signal },
        });
        if (request.signal.aborted) return;
        if (result.status === 200 && result.body.coordinates.length === ledCount) {
          layout = result.body;
          draft = getLayoutUpdate(result.body);
          layoutError = '';
          return;
        }
      } catch {
        if (request.signal.aborted) return;
      }
      layoutError = t('virtualDevices.id.layoutRetry');
      timer = setTimeout(loadLayout, RETRY_INTERVAL);
    }

    void loadLayout();
    return () => {
      request.abort();
      layoutRequest = undefined;
      clearTimeout(timer);
    };
  });

  $effect(() => {
    const deviceId = page.params.id!;
    const request = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    mode = '';
    nextMode = '';
    deviceName = '';
    frame = '';
    frameDisplayMode = undefined;
    sequenceReversed = false;
    savingSequenceReverse = false;
    sequenceReverseError = '';
    sequenceReverseChange++;
    phase = null;
    outputLedCount = 0;
    error = '';
    modeError = '';

    async function poll() {
      const start = performance.now();
      const previousModeChange = modeChange;
      const previousSequenceReverseChange = sequenceReverseChange;
      const requestedDisplayMode = displayMode;
      try {
        const result = await backendClient.getVirtualOutput({
          query: { device_id: deviceId, view: requestedDisplayMode },
          fetchOptions: { signal: request.signal },
        });
        if (
          request.signal.aborted ||
          previousModeChange !== modeChange ||
          updating ||
          requestedDisplayMode !== displayMode
        )
          return;
        const sequenceChanged = savingSequenceReverse || previousSequenceReverseChange !== sequenceReverseChange;
        if (sequenceChanged && requestedDisplayMode === 'sequence') return;
        if (result.status === 200) {
          deviceName = result.body.device_name ?? '';
          mode = result.body.mode;
          nextMode = result.body.next_mode;
          frame = atob(result.body.base64_encoded);
          frameDisplayMode = requestedDisplayMode;
          phase = result.body.phase ?? null;
          if (!sequenceChanged) sequenceReversed = result.body.sequence_reversed ?? false;
          outputLedCount = frame.length / 3;
          error = '';
        } else {
          if (result.status === 404) {
            frame = '';
            outputLedCount = 0;
            deviceName = '';
            mode = '';
            nextMode = '';
            phase = null;
          }
          error = result.status === 404 ? t('virtualDevices.id.unavailable') : t('virtualDevices.id.waiting');
        }
      } catch {
        if (!request.signal.aborted) error = t('virtualDevices.id.waiting');
      } finally {
        if (!request.signal.aborted) {
          const delay = error ? RETRY_INTERVAL : Math.max(0, FRAME_INTERVAL - (performance.now() - start));
          timer = setTimeout(poll, delay);
        }
      }
    }

    void untrack(poll);
    return () => {
      request.abort();
      clearTimeout(timer);
    };
  });

  async function cycleMode() {
    if (!nextMode || updating) return;
    const deviceId = page.params.id!;
    const target = nextMode;
    updating = true;
    modeError = '';
    modeChange++;
    try {
      const result = await backendClient.setMode({ body: { device_id: deviceId, mode: target } });
      if (page.params.id !== deviceId) return;
      if (result.status !== 200) throw new Error('Mode change failed');
      mode = target;
      phase = null;
      if (target === 'off') frame = '\0'.repeat(frame.length);
      nextMode = '';
    } catch {
      if (page.params.id === deviceId) modeError = t('virtualDevices.id.modeFailed');
    } finally {
      modeChange++;
      updating = false;
    }
  }

  function closePanelsOnOutsideClick(event: MouseEvent) {
    const path = event.composedPath();
    for (const panel of [displayPanel, layoutPanel]) {
      if (panel?.open && !path.includes(panel)) panel.open = false;
    }
  }

  function changeLineView(event: Event & { currentTarget: HTMLSelectElement }) {
    lineView = parseLineView(event.currentTarget.value);
    try {
      localStorage.setItem(lineViewKey, lineView);
    } catch {
      // The preview remains usable when storage is unavailable.
    }
  }

  function changeDisplayMode(event: Event & { currentTarget: HTMLSelectElement }) {
    displayMode = event.currentTarget.value === 'sequence' ? 'sequence' : '2d-mapping';
    savePreviewDisplayMode(page.params.id!, displayMode);
  }

  function changeSequenceOrder(event: Event & { currentTarget: HTMLSelectElement }) {
    sequenceOrder = event.currentTarget.value === 'columns' ? 'columns' : 'rows';
    saveLedSequenceOrder(page.params.id!, sequenceOrder);
  }

  async function changeSequenceReverse(event: Event & { currentTarget: HTMLInputElement }) {
    const deviceId = page.params.id!;
    const previous = sequenceReversed;
    const reversed = event.currentTarget.checked;
    const change = ++sequenceReverseChange;
    sequenceReversed = reversed;
    savingSequenceReverse = true;
    sequenceReverseError = '';
    try {
      const result = await backendClient.setParameters({
        body: { device_id: deviceId, parameters: [{ id: 'device.reverseSequencePreview', value: reversed }] },
      });
      if (result.status !== 200) throw new Error('Could not save sequence direction');
    } catch {
      if (change === sequenceReverseChange) {
        sequenceReversed = previous;
        sequenceReverseError = t('devicePreview.reverseSequenceFailed');
      }
    } finally {
      if (change === sequenceReverseChange) {
        sequenceReverseChange++;
        savingSequenceReverse = false;
      }
    }
  }

  function changeShowPhase(event: Event & { currentTarget: HTMLInputElement }) {
    showPhase = event.currentTarget.checked;
    try {
      localStorage.setItem(phaseKey, String(showPhase));
    } catch {
      // The selected option still applies to the current view.
    }
  }

  function parseLineView(value: string | null): LineView {
    return value === 'graph' || value === 'falling-graph' || value === 'hidden' ? value : 'wiring';
  }

  function getLayoutUpdate(currentLayout: VirtualDeviceLayout): VirtualLayoutUpdate {
    return currentLayout.settings
      ? { settings: { ...currentLayout.settings } }
      : { curtain_settings: { ...currentLayout.curtain_settings } };
  }

  function sameLayoutSettings(first: VirtualLayoutUpdate, second: VirtualLayoutUpdate) {
    if ('curtain_settings' in first && 'curtain_settings' in second) {
      return (
        first.curtain_settings.mode === second.curtain_settings.mode &&
        first.curtain_settings.flip === second.curtain_settings.flip
      );
    }
    if ('settings' in first && 'settings' in second) {
      return (
        first.settings.aspect_ratio === second.settings.aspect_ratio &&
        first.settings.mode === second.settings.mode &&
        first.settings.rotation === second.settings.rotation &&
        first.settings.flip === second.settings.flip
      );
    }
    return false;
  }

  async function saveLayout() {
    const request = layoutRequest;
    if (!request || savingLayout) return;
    const deviceId = page.params.id!;
    savingLayout = true;
    try {
      // Serialize writes and pick up any selections made while a write was in flight.
      while (!request.signal.aborted && layout && draft && !sameLayoutSettings(getLayoutUpdate(layout), draft)) {
        const update = $state.snapshot(draft);
        layoutError = '';
        try {
          const result = await backendClient.setVirtualLayout({
            body: { device_id: deviceId, ...update },
            fetchOptions: { signal: request.signal },
          });
          if (request.signal.aborted) return;
          if (result.status !== 200) throw new Error('Layout save failed');
          layout = result.body;
        } catch {
          if (request.signal.aborted) return;
          layoutError = t('virtualDevices.id.saveFailed');
          if (draft && layout && sameLayoutSettings(draft, update)) draft = getLayoutUpdate(layout);
        }
      }
    } finally {
      if (!request.signal.aborted) savingLayout = false;
    }
  }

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

  function fitLayout(layout: VirtualDeviceLayout, width: number, height: number) {
    const fitWidth = Math.min(width, height * layout.aspect_ratio);
    const fitHeight = fitWidth / layout.aspect_ratio;
    const curtain = layout.settings === null;
    const mode = layout.settings?.mode;
    const fixedLayout = Boolean(getVirtualStringLayoutPreset(mode));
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

    let squaredSpacing = Math.min(fitWidth, fitHeight) ** 2;
    let extentX = 0;
    let extentY = 0;
    for (const [index, point] of points.entries()) {
      extentX = Math.max(extentX, Math.abs(point.x - centerX));
      extentY = Math.max(extentY, Math.abs(point.y - centerY));
      if (!fixedLayout) {
        for (let otherIndex = index + 1; otherIndex < points.length; otherIndex++) {
          const other = points[otherIndex];
          squaredSpacing = Math.min(squaredSpacing, (point.x - other.x) ** 2 + (point.y - other.y) ** 2);
        }
      }
    }
    const spacing = Math.sqrt(squaredSpacing);
    // A few very close LEDs in the captured mapping should not shrink all markers.
    const radius = fixedLayout
      ? Math.min(5, (spacing / Math.sqrt(points.length)) * 0.12)
      : spacing * (spiral ? 0.48 : 0.37);
    const wireStroke = Math.min(1.5, radius * 0.35);
    const markerStroke = Math.min(wireStroke, (spacing - 2 * radius) * 0.8);
    // Reserve room for markers and for wiring above or around the LEDs.
    const wireClearance = curtain ? radius * 1.75 : radius * 1.25;
    const margin = curtain || lineByLine ? wireClearance + wireStroke / 2 : radius + markerStroke / 2;
    const fit = Math.min(1, centerX / (extentX + margin), centerY / (extentY + margin));
    const fittedPoints =
      fit === 1
        ? points
        : points.map(({ id, x, y }) => ({ id, x: centerX + (x - centerX) * fit, y: centerY + (y - centerY) * fit }));
    const fittedRadius = radius * fit;
    const rotation = layout.settings?.rotation;
    const vertical = rotation === 90 || rotation === 270;
    const wiring = curtain
      ? routeCurtainWiring(fittedPoints, wireClearance * fit)
      : [lineByLine ? routeLineByLineWiring(fittedPoints, vertical, wireClearance * fit) : fittedPoints];
    return {
      points: fittedPoints,
      wiring,
      radius: fittedRadius,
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
    lineView: LineView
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

    const { points, wiring, radius, wireStroke, markerStroke, closed } = geometry;
    ctx.lineWidth = wireStroke;
    ctx.lineJoin = 'round';
    if (graph) {
      strokePaths(ctx, graph.paths, '#839dbd');
      if (graph.directed) strokeArrowheads(ctx, graph.paths);
      else strokePaths(ctx, graph.bridges, '#f5b45a');
    } else if (lineView === 'wiring') {
      strokePaths(ctx, wiring, '#536176', closed);
    }

    ctx.lineWidth = markerStroke;
    const startColor = graph ? '#84f3a3' : '#d5e7fb';
    for (const { id, x, y } of points) {
      const red = frame.charCodeAt(id * 3) || 0;
      const green = frame.charCodeAt(id * 3 + 1) || 0;
      const blue = frame.charCodeAt(id * 3 + 2) || 0;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgb(${red}, ${green}, ${blue})`;
      ctx.fill();
      const isStart = graph ? graph.startIndices.has(id) : lineView === 'wiring' && id === 0;
      if (isStart || !(red || green || blue)) {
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
    if (canvas)
      drawStrip(
        canvas,
        width,
        height,
        frameDisplayMode === displayMode ? frame : '',
        geometry,
        graphGeometry,
        lineView
      );
    if (sequenceCanvas && frameDisplayMode === displayMode && frame) {
      drawLedSequence(sequenceCanvas, sequenceGrid, outputLedCount, sequenceOrder, (id) => {
        const offset = id * 3;
        return `rgb(${frame.charCodeAt(offset)}, ${frame.charCodeAt(offset + 1)}, ${frame.charCodeAt(offset + 2)})`;
      });
    }
  });
</script>

<svelte:head>
  <title>{t('virtualdevices.id.virtualDeviceSparkly')}</title>
</svelte:head>

<svelte:window onclick={closePanelsOnOutsideClick} />

<main class:with-phase={visiblePhase !== null}>
  <header>
    <div class="device-title" class:unnamed={!deviceName}>
      {#if deviceName && page.params.id}
        <span class="device-name" title={deviceName}>{deviceName}</span>
        <a
          class="device-details-link"
          href="/devices/{encodeURIComponent(page.params.id)}"
          target="_blank"
          rel="noopener"
          aria-label={t('devicePreview.openDetailsInNewTab')}
          title={t('devicePreview.openDetailsInNewTab')}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M9 2h5v5M14 2 7 9M6 3H3a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-3" />
          </svg>
        </a>
      {/if}
    </div>
    {#if status}
      <span role="status">{status}</span>
    {/if}
    <details
      class="display-menu"
      class:sequence-menu={displayMode === 'sequence'}
      name="device-preview-settings"
      bind:this={displayPanel}
    >
      <summary>{t('devicePreview.display')}</summary>
      <fieldset aria-label={t('devicePreview.display')}>
        <label>
          {t('devicePreview.displayMode')}
          <select value={displayMode} onchange={changeDisplayMode}>
            <option value="2d-mapping">{t('devicePreview.actualLayout')}</option>
            <option value="sequence">{t('devicePreview.sequence')}</option>
          </select>
        </label>
        {#if displayMode === 'sequence'}
          <label>
            {t('devicePreview.sequenceOrder')}
            <select value={sequenceOrder} onchange={changeSequenceOrder}>
              <option value="rows">{t('devicePreview.byRows')}</option>
              <option value="columns">{t('devicePreview.byColumns')}</option>
            </select>
          </label>
          <label class="flip">
            <input
              type="checkbox"
              checked={sequenceReversed}
              disabled={savingSequenceReverse || !mode}
              onchange={changeSequenceReverse}
            />
            {t('devicePreview.reverseSequence')}
          </label>
        {:else}
          <label>
            {t('devicePreview.showLines')}
            <select value={lineView} onchange={changeLineView}>
              <option value="wiring">{t('devicePreview.wiring')}</option>
              <option value="graph">{t('devicePreview.graph')}</option>
              <option value="falling-graph">{t('devicePreview.fallingGraph')}</option>
              <option value="hidden">{t('devicePreview.ledsOnly')}</option>
            </select>
          </label>
        {/if}
        <label class="flip">
          <input type="checkbox" checked={showPhase} onchange={changeShowPhase} />
          {t('devicePreview.showPhase')}
        </label>
      </fieldset>
    </details>
    {#if displayMode === '2d-mapping' && draft}
      <details name="device-preview-settings" bind:this={layoutPanel}>
        <summary>{t('virtualdevices.id.layout')}</summary>
        <fieldset aria-label={t('virtualdevices.id.layoutSettings')} onchange={saveLayout}>
          {#if 'curtain_settings' in draft}
            <label>
              {t('virtualdevices.id.layoutMode')}
              <select bind:value={draft.curtain_settings.mode}>
                <option value="ideal">{t('virtualdevices.id.ideal')}</option>
                <option value="natural">{t('virtualdevices.id.natural')}</option>
              </select>
            </label>
            <label class="flip">
              <input type="checkbox" bind:checked={draft.curtain_settings.flip} />
              {t('virtualdevices.id.flipHorizontally')}
            </label>
          {:else}
            <label>
              {t('virtualdevices.id.wiring')}
              <select bind:value={draft.settings.mode}>
                <option value="zig-zag">{t('virtualdevices.id.zigZag')}</option>
                <option value="line-by-line">{t('virtualdevices.id.lineByLine')}</option>
                <option value="loop">{t('virtualdevices.id.loop')}</option>
                <option value="rectangle">{t('virtualdevices.id.rectangle')}</option>
                <option value="curved-spiral">{t('virtualdevices.id.curvedSpiral')}</option>
                <option value="right-angle-spiral">{t('virtualdevices.id.90Spiral')}</option>
                {#each availablePresets as preset (preset.mode)}
                  <option value={preset.mode}>{t(`virtualdevices.id.preset.${preset.mode}`)}</option>
                {/each}
              </select>
            </label>
            {#if !getVirtualStringLayoutPreset(draft.settings.mode)}
              <label>
                {t('virtualdevices.id.aspectRatio')}
                <select bind:value={draft.settings.aspect_ratio}>
                  {#each VIRTUAL_LAYOUT_ASPECT_RATIOS as ratio (ratio)}
                    <option value={ratio}>{ratio === '1:1' ? t('virtualdevices.id.square11') : ratio}</option>
                  {/each}
                </select>
              </label>
            {/if}
            <label>
              {t('virtualdevices.id.rotation')}
              <select bind:value={draft.settings.rotation}>
                <option value={0}>0°</option>
                <option value={90}>{t('virtualdevices.id.90Clockwise')}</option>
                <option value={180}>180°</option>
                <option value={270}>{t('virtualdevices.id.270Clockwise')}</option>
              </select>
            </label>
            <label class="flip">
              <input type="checkbox" bind:checked={draft.settings.flip} />
              {t('virtualdevices.id.flipHorizontally')}
            </label>
          {/if}
        </fieldset>
      </details>
    {/if}
    <button
      type="button"
      title={modeAction}
      aria-label={t('virtualDevices.id.modeAction', { mode: modeLabel, action: modeAction })}
      disabled={!nextMode || updating || Boolean(error)}
      onclick={cycleMode}
    >
      {modeLabel}
    </button>
  </header>
  <div
    class="strip"
    class:sequence={displayMode === 'sequence'}
    bind:clientWidth={width}
    bind:clientHeight={height}
    role="img"
    aria-label={previewLabel}
  >
    {#if displayMode === 'sequence'}
      {#if frame && frameDisplayMode === displayMode}
        <canvas bind:this={sequenceCanvas} aria-hidden="true"></canvas>
      {/if}
    {:else}
      <canvas class="layout-canvas" bind:this={canvas} aria-hidden="true"></canvas>
    {/if}
  </div>
  {#if visiblePhase !== null}
    <div class="phase-bar">
      <label for="preview-phase">{t('deviceBufferViewer.phase')}</label>
      <progress id="preview-phase" max="1" value={visiblePhase}></progress>
      <span>{(visiblePhase * 100).toFixed(1)}%</span>
    </div>
  {/if}
</main>

<style>
  main {
    position: fixed;
    inset: 0;
    box-sizing: border-box;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    gap: 0.25rem;
    padding: 0.5rem;
    background: #101318;
    color: #e8edf5;
  }

  main.with-phase {
    grid-template-rows: auto minmax(0, 1fr) auto;
  }

  .phase-bar {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-variant-numeric: tabular-nums;
  }

  .phase-bar progress {
    flex: 1;
    min-width: 0;
    height: 12px;
    appearance: none;
    overflow: hidden;
    border: 0;
    border-radius: 6px;
    background: #303e50;
  }

  .phase-bar progress::-webkit-progress-bar {
    background: #303e50;
  }

  .phase-bar progress::-webkit-progress-value {
    background: #84b5f7;
  }

  .phase-bar progress::-moz-progress-bar {
    background: #84b5f7;
  }

  .phase-bar span {
    min-width: 4.5em;
    text-align: right;
  }

  header {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.75rem;
  }

  .device-title {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 0.25rem;
    color: #a0adbf;
  }

  .device-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .device-details-link {
    display: grid;
    place-items: center;
    flex: none;
    width: 1.5rem;
    height: 1.5rem;
    border-radius: 0.25rem;
    color: inherit;
  }

  .device-details-link:hover {
    color: #e8edf5;
    background: #232c38;
  }

  @media (max-width: 36rem) {
    header {
      flex-wrap: wrap;
    }

    .device-title {
      flex-basis: 100%;
    }

    .device-title.unnamed {
      display: none;
    }
  }

  button,
  summary {
    box-sizing: border-box;
    min-width: 7rem;
    min-height: 2.75rem;
    border: 1px solid #536176;
    border-radius: 0.45rem;
    background: #232c38;
    color: #fff;
    font: inherit;
  }

  button:hover:not(:disabled),
  summary:hover {
    background: #303e50;
  }

  button:focus-visible,
  summary:focus-visible,
  .device-details-link:focus-visible,
  select:focus-visible,
  input:focus-visible {
    outline: 2px solid #a3d8ff;
    outline-offset: 2px;
  }

  summary {
    min-width: 0;
    padding: 0.6rem 0.75rem;
    cursor: pointer;
  }

  fieldset {
    position: absolute;
    top: calc(100% + 0.35rem);
    right: 0;
    min-width: 12rem;
    padding: 0.8rem;
    border: 1px solid #536176;
    border-radius: 0.45rem;
    background: #232c38;
    margin: 0;
    display: grid;
    gap: 0.7rem;
  }

  .display-menu {
    position: relative;
  }

  .display-menu fieldset {
    left: 0;
    right: auto;
  }

  .sequence-menu fieldset {
    left: auto;
    right: 0;
  }

  label {
    display: grid;
    gap: 0.3rem;
  }

  select {
    color: inherit;
    background: #101318;
    border: 1px solid #536176;
    border-radius: 0.3rem;
    padding: 0.35rem;
    font: inherit;
  }

  .flip {
    display: flex;
    align-items: center;
  }

  .strip {
    position: relative;
    min-width: 0;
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
