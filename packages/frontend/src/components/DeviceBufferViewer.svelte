<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';

  import { ParameterGroup, type DevicePreviewLayout } from '@sparkly/common';
  import { onMount, tick } from 'svelte';
  import { backendClient } from '../FrontendApiClient';
  import { deviceStore } from '../stores/DeviceStore.svelte';
  import {
    readLedSequenceOrder,
    readPreviewDisplayMode,
    saveLedSequenceOrder,
    savePreviewDisplayMode,
    type LedSequenceOrder,
    type PreviewDisplayMode,
  } from '../utils/DevicePreview';
  import DevicePreviewCanvas from './DevicePreviewCanvas.svelte';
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
  let layout = $state<DevicePreviewLayout>();
  let layoutFailed = $state(false);
  let fetchingLayout = $state(false);
  const layoutUnavailable = $derived(!supportsMapping || layoutFailed);
  const sequencePreviewLayout = $derived(
    deviceStore.getDevice(deviceId)?.parameterLayouts?.[ParameterGroup.SEQUENCE_PREVIEW]
  );
  let sequencePreviewParameters = $derived(
    deviceStore.getDevice(deviceId)?.parameters.filter((param) => param.group === ParameterGroup.SEQUENCE_PREVIEW) ?? []
  );
  let bufferView = $state<{ deviceId: string; mode: PreviewDisplayMode } | null>(null);
  const bufferMatchesView = $derived(bufferView?.deviceId === deviceId && bufferView.mode === displayMode);
  let bufferRequest: Promise<void> | null = null;
  let phase = $state<number | null>(null);
  let frame = $state('');
  const colorCount = $derived(frame.length / 3);
  let isLiveEnabled = $state(false);
  let liveIntervalId: number | null = null;
  let liveFps = $state<number | null>(null);
  const FPS_WINDOW_MS = 5000;
  let frameTimestamps: number[] = [];

  function onSequencePreviewParametersSaved(savedDeviceId: string) {
    if (savedDeviceId === deviceId && displayMode === 'sequence') void refreshBuffer();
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
        if (!bufferMatchesView) bufferView = requestedView;
        frame = result.body.base64_encoded ? atob(result.body.base64_encoded) : '';
        // Draw before measuring, so that a slow browser also lowers the polling rate.
        await tick();
      } else {
        console.error('Failed to fetch buffer:', result);
        bufferView = null;
        phase = null;
        frame = '';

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
        frame = '';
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

  async function fetchLayout() {
    if (fetchingLayout || layout) return;
    fetchingLayout = true;
    try {
      const result = await backendClient.getDevicePreviewLayout({ query: { device_id: deviceId } });
      if (result.status === 200 && result.body.layout) layout = result.body.layout;
      else layoutFailed = true;
    } catch (error) {
      console.error('Error fetching LED layout:', error);
      layoutFailed = true;
    } finally {
      fetchingLayout = false;
      if (layoutFailed && displayMode === '2d-mapping') {
        displayMode = 'sequence';
        void refreshBuffer();
      }
    }
  }

  async function switchDisplayMode(mode: PreviewDisplayMode) {
    if (mode === displayMode) return;
    displayMode = mode;
    savePreviewDisplayMode(deviceId, mode);
    await Promise.all([mode === '2d-mapping' ? fetchLayout() : undefined, refreshBuffer()]);
  }

  onMount(() => {
    displayMode = supportsMapping ? readPreviewDisplayMode(deviceId, '2d-mapping') : 'sequence';
    sequenceOrder = readLedSequenceOrder(deviceId);
    if (displayMode === '2d-mapping') void fetchLayout();
    if (startLive && !disableLive) toggleLiveMode();
    return () => {
      isLiveEnabled = false;
      if (liveIntervalId !== null) clearTimeout(liveIntervalId);
    };
  });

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
      disabled={layoutUnavailable || fetchingLayout}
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
  {#if layoutUnavailable}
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
  {:else if fetchingLayout}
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
        <div class="canvas-container">
          <DevicePreviewCanvas {frame} {displayMode} {sequenceOrder} label={t('devicePreview.sequence')} />
        </div>
      {:else if layout}
        <div class="canvas-container">
          <div class="mapping-preview">
            <DevicePreviewCanvas {frame} {displayMode} {layout} fitViewport label={t('devicePreview.actualLayout')} />
          </div>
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

  .sequence-order {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }

  .mode-toggle {
    display: flex;
    flex-wrap: wrap;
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

  .mapping-preview {
    max-width: 600px;
    aspect-ratio: 1;
    margin: 0 auto;
    background-color: #000;
  }

  .canvas-container {
    margin-top: 0.5rem;
    padding: 0.5rem;
    background-color: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: 3px;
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
