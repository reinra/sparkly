<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';

  import { ParameterGroup } from '@sparkly/common';
  import { onMount, tick } from 'svelte';
  import { backendClient } from '../FrontendApiClient';
  import { deviceStore } from '../stores/DeviceStore.svelte';
  import {
    drawLedSequence,
    getLedSequenceGrid,
    readLedSequenceOrder,
    readPreviewDisplayMode,
    saveLedSequenceOrder,
    savePreviewDisplayMode,
    type LedSequenceOrder,
    type PreviewDisplayMode,
  } from '../utils/DevicePreview';
  import EffectParameters from './EffectParameters.svelte';

  const { t } = useI18n();

  interface Props {
    deviceId: string;
    /** When true, live mode is forcibly disabled (e.g. during movie sending). */
    disableLive?: boolean;
    supportsMapping: boolean;
    startLive: boolean;
  }

  let { deviceId, disableLive = false, supportsMapping, startLive }: Props = $props();

  let displayMode = $state<PreviewDisplayMode>('sequence');
  let sequenceOrder = $state<LedSequenceOrder>('rows');
  const sequencePreviewLayout = $derived(
    deviceStore.getDevice(deviceId)?.parameterLayouts?.[ParameterGroup.SEQUENCE_PREVIEW]
  );
  let sequencePreviewParameters = $derived(
    deviceStore.getDevice(deviceId)?.parameters.filter((param) => param.group === ParameterGroup.SEQUENCE_PREVIEW) ?? []
  );
  let bufferView = $state<{ deviceId: string; mode: PreviewDisplayMode } | null>(null);
  let bufferMatchesView = $derived(bufferView?.deviceId === deviceId && bufferView.mode === displayMode);
  let bufferRequest: Promise<void> | null = null;
  let phase = $state<number | null>(null);
  let colors: Array<{ r: number; g: number; b: number }> = [];
  let colorCount = $state(0);
  let ledMapping = $state<Array<{ id: number; x: number; y: number }> | null>(null);
  let fetchingMapping = $state(false);
  const mappingUnavailable = $derived(!supportsMapping || ledMapping?.length === 0);
  let isLiveEnabled = $state(false);
  let liveIntervalId: number | null = null;
  let canvas = $state<HTMLCanvasElement | null>(null);
  let sequenceCanvas = $state<HTMLCanvasElement | null>(null);
  let canvasContainerEl = $state<HTMLDivElement | null>(null);
  let canvasContainerWidth = $state(0);
  let liveFps = $state<number | null>(null);
  const FPS_WINDOW_MS = 5000;
  let frameTimestamps: number[] = [];

  function onSequencePreviewParametersSaved(savedDeviceId: string) {
    if (savedDeviceId === deviceId && displayMode === 'sequence') {
      void refreshBuffer();
    }
  }

  function parseBase64ToColors(base64: string): number {
    try {
      // Decode base64 to binary string
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);

      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      // Parse RGB tuples (3 bytes per color) — reuse existing array entries
      const count = Math.floor(bytes.length / 3);
      for (let i = 0; i < count; i++) {
        const bi = i * 3;
        if (i < colors.length) {
          colors[i].r = bytes[bi];
          colors[i].g = bytes[bi + 1];
          colors[i].b = bytes[bi + 2];
        } else {
          colors.push({ r: bytes[bi], g: bytes[bi + 1], b: bytes[bi + 2] });
        }
      }
      // Trim if shorter than before
      colors.length = count;

      return count;
    } catch (error) {
      console.error('Error parsing base64 to colors:', error);
      colors.length = 0;
      return 0;
    }
  }

  async function fetchLedMapping() {
    if (fetchingMapping || ledMapping?.length) return;

    fetchingMapping = true;
    try {
      const result = await backendClient.getLedMapping({
        query: {
          device_id: deviceId,
        },
      });

      if (result.status === 200 && result.body.coordinates) {
        ledMapping = result.body.coordinates;
        console.log('LED mapping loaded:', ledMapping.length, 'LEDs');
      } else {
        console.error('Failed to fetch LED mapping:', result);
        ledMapping = []; // Set to empty array to indicate fetch completed but failed
      }
    } catch (error) {
      console.error('Error fetching LED mapping:', error);
      ledMapping = []; // Set to empty array to indicate fetch completed but failed
    } finally {
      fetchingMapping = false;
      if (mappingUnavailable && displayMode === '2d-mapping') {
        displayMode = 'sequence';
        void refreshBuffer();
      }
    }
  }

  function renderSequenceCanvas() {
    if (!sequenceCanvas || !canvasContainerEl || colors.length === 0) return;

    const style = getComputedStyle(canvasContainerEl);
    const contentWidth = canvasContainerWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const grid = getLedSequenceGrid(contentWidth, colors.length);
    drawLedSequence(sequenceCanvas, grid, colors.length, sequenceOrder, (index) => {
      const { r, g, b } = colors[index];
      return `rgb(${r}, ${g}, ${b})`;
    });
  }

  function render2DCanvas() {
    if (!canvas || !ledMapping || colors.length === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw each LED as a circle at its mapped position
    const radius = 8; // Circle radius in pixels
    const padding = 20; // Padding from canvas edges
    const drawWidth = canvas.width - padding * 2;
    const drawHeight = canvas.height - padding * 2;

    for (const coord of ledMapping) {
      if (coord.id < colors.length) {
        const color = colors[coord.id];
        const x = padding + coord.x * drawWidth;
        const y = padding + (1 - coord.y) * drawHeight; // Invert Y axis

        ctx.fillStyle = `rgb(${color.r}, ${color.g}, ${color.b})`;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, 2 * Math.PI);
        ctx.fill();

        // Add a subtle border
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.2)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  function fetchBuffer(): Promise<void> {
    bufferRequest ??= loadBuffer().finally(() => {
      bufferRequest = null;
    });
    return bufferRequest;
  }

  async function refreshBuffer() {
    if (!bufferRequest && bufferView?.deviceId !== deviceId) return;
    await bufferRequest;
    await fetchBuffer();
  }

  async function loadBuffer() {
    const requestedView = { deviceId, mode: displayMode };
    const fetchStartTime = performance.now();

    try {
      const result = await backendClient.getBuffer({
        query: {
          device_id: requestedView.deviceId,
          view: requestedView.mode,
        },
      });

      if (requestedView.deviceId !== deviceId || requestedView.mode !== displayMode) return;

      if (result.status === 200) {
        // Update FPS measurement (sliding average over last 5 seconds)
        if (isLiveEnabled) {
          frameTimestamps.push(fetchStartTime);
          const cutoff = fetchStartTime - FPS_WINDOW_MS;
          frameTimestamps = frameTimestamps.filter((t) => t > cutoff);
          if (frameTimestamps.length >= 2) {
            const windowSpan = fetchStartTime - frameTimestamps[0];
            liveFps = ((frameTimestamps.length - 1) / windowSpan) * 1000;
          }
        }

        phase = result.body.phase ?? null;
        const bufferData = result.body.base64_encoded;
        if (!bufferMatchesView) bufferView = requestedView;
        if (bufferData) {
          colorCount = parseBase64ToColors(bufferData);

          // Wait for DOM to update — the canvas may have just been mounted
          // (e.g. colorCount went from 0 → N, showing the {#if} block)
          await tick();

          // Render on canvas
          renderCurrentView();
        } else {
          colors.length = 0;
          colorCount = 0;
        }
      } else {
        console.error('Failed to fetch buffer:', result);
        bufferView = null;
        phase = null;
        colors.length = 0;
        colorCount = 0;

        // Stop live polling on error (e.g. device was removed → 404)
        if (isLiveEnabled) {
          isLiveEnabled = false;
          if (liveIntervalId !== null) {
            clearTimeout(liveIntervalId);
            liveIntervalId = null;
          }
        }
      }
    } catch (error) {
      console.error('Error fetching buffer:', error);
      if (requestedView.deviceId === deviceId && requestedView.mode === displayMode) {
        bufferView = null;
        phase = null;
        colors.length = 0;
        colorCount = 0;
      }
    } finally {
      // Calculate next fetch time for live mode
      const fetchDuration = performance.now() - fetchStartTime;
      const nextInterval = Math.max(50, fetchDuration);

      if (isLiveEnabled && liveIntervalId === null) {
        liveIntervalId = window.setTimeout(() => {
          liveIntervalId = null;
          fetchBuffer();
        }, nextInterval);
      }
    }
  }

  function toggleLiveMode() {
    isLiveEnabled = !isLiveEnabled;

    if (isLiveEnabled) {
      // Start live mode
      frameTimestamps = [];
      liveFps = null;
      fetchBuffer();
    } else {
      // Stop live mode
      if (liveIntervalId !== null) {
        clearTimeout(liveIntervalId);
        liveIntervalId = null;
      }
      liveFps = null;
      frameTimestamps = [];
    }
  }

  onMount(() => {
    displayMode = supportsMapping ? readPreviewDisplayMode(deviceId, '2d-mapping') : 'sequence';
    sequenceOrder = readLedSequenceOrder(deviceId);
    if (displayMode === '2d-mapping') void fetchLedMapping();
    if (startLive && !disableLive) toggleLiveMode();
    return () => {
      isLiveEnabled = false;
      if (liveIntervalId !== null) clearTimeout(liveIntervalId);
    };
  });

  async function switchDisplayMode(mode: PreviewDisplayMode) {
    if (mode === displayMode) return;
    displayMode = mode;
    savePreviewDisplayMode(deviceId, mode);
    await Promise.all([mode === '2d-mapping' ? fetchLedMapping() : undefined, refreshBuffer()]);
  }

  function changeSequenceOrder(event: Event & { currentTarget: HTMLSelectElement }) {
    sequenceOrder = event.currentTarget.value === 'columns' ? 'columns' : 'rows';
    saveLedSequenceOrder(deviceId, sequenceOrder);
  }

  // Auto-disable live mode when disableLive becomes true, re-enable when it becomes false
  let prevDisableLive = false;
  $effect(() => {
    if (disableLive && isLiveEnabled) {
      isLiveEnabled = false;
      if (liveIntervalId !== null) {
        clearTimeout(liveIntervalId);
        liveIntervalId = null;
      }
    } else if (!disableLive && prevDisableLive) {
      // Re-enable live mode when disableLive is lifted (e.g. dialog closed)
      isLiveEnabled = true;
      fetchBuffer();
    }
    prevDisableLive = disableLive;
  });

  function renderCurrentView() {
    if (!bufferMatchesView) return;
    if (displayMode === '2d-mapping') {
      render2DCanvas();
    } else {
      renderSequenceCanvas();
    }
  }

  // Redraw when the canvas mounts or 2D coordinates become available.
  $effect(renderCurrentView);
</script>

<div class="buffer-section">
  <div class="button-group">
    <button onclick={toggleLiveMode} class="live-toggle-btn" class:active={isLiveEnabled} disabled={disableLive}>
      {isLiveEnabled ? t('deviceBufferViewer.disableLive') : t('deviceBufferViewer.enableLive')}
    </button>
    {#if isLiveEnabled && liveFps !== null}
      <span class="fps-indicator">{liveFps.toFixed(1)} FPS</span>
    {/if}
  </div>

  <div class="mode-toggle">
    <button
      onclick={() => switchDisplayMode('2d-mapping')}
      class="mode-btn"
      class:active={displayMode === '2d-mapping'}
      aria-pressed={displayMode === '2d-mapping'}
      disabled={mappingUnavailable || fetchingMapping}
    >
      {t('devicePreview.actualLayout')}
    </button>
    <button
      onclick={() => switchDisplayMode('sequence')}
      class="mode-btn"
      class:active={displayMode === 'sequence'}
      aria-pressed={displayMode === 'sequence'}
    >
      {t('devicePreview.sequence')}
    </button>
  </div>
  {#if mappingUnavailable}
    <p>{t('devicePreview.layoutUnavailable')}</p>
  {/if}
  {#if displayMode === 'sequence'}
    <label class="sequence-order">
      {t('devicePreview.sequenceOrder')}
      <select value={sequenceOrder} onchange={changeSequenceOrder}>
        <option value="rows">{t('devicePreview.byRows')}</option>
        <option value="columns">{t('devicePreview.byColumns')}</option>
      </select>
    </label>
  {:else if fetchingMapping}
    <p role="status">{t('deviceBufferViewer.loadingLedMapping')}</p>
  {/if}

  <div hidden={displayMode !== 'sequence'}>
    {#key deviceId}
      <EffectParameters
        {deviceId}
        panel={ParameterGroup.SEQUENCE_PREVIEW}
        layout={sequencePreviewLayout}
        parameters={sequencePreviewParameters}
        onsaved={onSequencePreviewParametersSaved}
      />
    {/key}
  </div>

  {#if bufferMatchesView && phase != null}
    <div class="phase-bar">
      <strong>{t('deviceBufferViewer.phase')}</strong>
      <div class="phase-track">
        <div class="phase-fill" style="width: {(phase * 100).toFixed(1)}%"></div>
      </div>
      <span class="phase-label">{(phase * 100).toFixed(1)}%</span>
    </div>
  {/if}

  {#if bufferMatchesView && colorCount > 0}
    <div class="buffer-data">
      <strong>{t('deviceBufferViewer.colorCount', { count: colorCount })}</strong>

      {#if displayMode === 'sequence'}
        <div class="canvas-container" bind:this={canvasContainerEl} bind:clientWidth={canvasContainerWidth}>
          <canvas bind:this={sequenceCanvas} class="sequence-canvas"></canvas>
        </div>
      {:else if ledMapping?.length}
        <div class="canvas-container">
          <canvas bind:this={canvas} class="mapping-canvas" width="600" height="600"></canvas>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .buffer-section {
    margin-top: 1rem;
    border-top: 1px solid var(--color-border-subtle);
  }

  .button-group {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .live-toggle-btn {
    background-color: var(--color-success);
    color: white;
    border: none;
    border-radius: 4px;
    padding: 0.5rem 1rem;
    cursor: pointer;
    font-size: 0.9rem;
    transition: background-color 0.2s;
    min-width: 120px;
  }

  .live-toggle-btn:hover {
    background-color: var(--color-success-dark);
  }

  .live-toggle-btn.active {
    background-color: var(--color-danger);
  }

  .live-toggle-btn.active:hover {
    background-color: var(--color-danger-dark);
  }

  .fps-indicator {
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
    color: var(--color-text-secondary);
    align-self: center;
    padding: 0 0.25rem;
  }

  .buffer-data {
    margin-top: 0.5rem;
    padding: 0.5rem;
    background-color: var(--color-bg-inset);
    border-radius: 4px;
    font-size: 0.85rem;
  }

  .sequence-canvas {
    background-color: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: 3px;
    /* width & height set explicitly via JS to match the canvas backing store */
  }

  .mode-toggle {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }

  .sequence-order {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }

  .mode-btn {
    background-color: var(--color-info);
    color: white;
    border: none;
    border-radius: 4px;
    padding: 0.4rem 0.8rem;
    cursor: pointer;
    font-size: 0.85rem;
    transition: background-color 0.2s;
    min-width: 100px;
  }

  .mode-btn:hover:not(:disabled) {
    background-color: var(--color-info-hover);
  }

  .mode-btn:disabled {
    background-color: var(--color-btn-disabled);
    cursor: not-allowed;
  }

  .mode-btn.active {
    background-color: var(--color-info-active);
    font-weight: bold;
  }

  .canvas-container {
    margin-top: 0.5rem;
    padding: 0.5rem;
    background-color: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: 3px;
    display: flex;
    justify-content: center;
    align-items: center;
  }

  canvas {
    border: 1px solid var(--color-border);
    background-color: #000;
  }

  .mapping-canvas {
    box-sizing: border-box;
    max-width: 100%;
    height: auto;
  }

  .phase-bar {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.5rem;
    font-size: 0.85rem;
  }

  .phase-track {
    flex: 1;
    height: 12px;
    background-color: var(--color-border-light);
    border-radius: 6px;
    overflow: hidden;
  }

  .phase-fill {
    height: 100%;
    background-color: var(--color-success);
    border-radius: 6px;
    transition: width 0.1s linear;
  }

  .phase-label {
    min-width: 4rem;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
</style>
