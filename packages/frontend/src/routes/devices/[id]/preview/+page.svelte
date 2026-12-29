<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';

  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { tick, untrack } from 'svelte';
  import type { DeviceInfo, DevicePreviewLayout } from '@sparkly/common';
  import {
    getVirtualStringLayoutPreset,
    VIRTUAL_LAYOUT_ASPECT_RATIOS,
    VIRTUAL_STRING_LAYOUT_PRESETS,
    type VirtualDeviceLayout,
    type VirtualLayoutUpdate,
  } from '@sparkly/common/virtual-device';
  import { backendClient } from '../../../../FrontendApiClient';
  import DevicePreviewCanvas from '../../../../components/DevicePreviewCanvas.svelte';
  import {
    readLedSequenceOrder,
    readPreviewDisplayMode,
    saveLedSequenceOrder,
    savePreviewDisplayMode,
    type LedSequenceOrder,
    type LineView,
    type PreviewDisplayMode,
  } from '../../../../utils/DevicePreview';

  const { t } = useI18n();

  const FIXED_FRAME_INTERVAL = 1000 / 30;
  const MIN_ADAPTIVE_DELAY = 50;
  const RETRY_INTERVAL = 1000;
  const REFRESH_NOTICE_MS = 2500;
  const FPS_WINDOW_MS = 5000;
  let modeLabels: Record<string, string> = $derived({
    off: t('virtualDevices.id.off'),
    rt: t('virtualDevices.id.realTime'),
    movie: t('virtualDevices.id.movie'),
    color: t('devicePreview.modeColor'),
    demo: t('devicePreview.modeDemo'),
    effect: t('devicePreview.modeEffect'),
    playlist: t('devicePreview.modePlaylist'),
  });

  let displayPanel = $state<HTMLDetailsElement>();
  let layoutPanel = $state<HTMLDetailsElement>();
  let frame = $state('');
  let frameDisplayMode = $state<PreviewDisplayMode>();
  let preferredDisplayMode = $state<PreviewDisplayMode>('2d-mapping');
  let layoutUnavailable = $state(false);
  const displayMode = $derived(layoutUnavailable ? 'sequence' : preferredDisplayMode);
  let sequenceOrder = $state<LedSequenceOrder>('rows');
  let sequenceReversed = $state(false);
  let savingSequenceReverse = $state(false);
  let sequenceReverseError = $state('');
  let sequenceReverseChange = 0;
  let phase = $state<number | null>(null);
  let showPhase = $state(false);
  const phaseKey = $derived(`sparkly.device-preview.show-phase:${page.params.id}`);
  let fps = $state<number | null>(null);
  let frameTimestamps: number[] = [];
  let showFps = $state(false);
  const fpsKey = $derived(`sparkly.device-preview.show-fps:${page.params.id}`);
  let fixedRate = $state(false);
  const fixedRateKey = $derived(`sparkly.device-preview.fixed-frame-rate:${page.params.id}`);
  let fillLayout = $state(false);
  const fillLayoutKey = $derived(`sparkly.device-preview.fill-layout:${page.params.id}`);
  let useWiringOrder = $state(false);
  let wiringOrderAvailable = $state(false);
  const wiringOrderKey = $derived(`sparkly.device-preview.wiring-order:${page.params.id}`);
  let deviceName = $state('');
  let previewDevices = $state.raw<Pick<DeviceInfo, 'id' | 'alias'>[]>([]);
  const selectedDevice = $derived(previewDevices.find(({ id }) => id === page.params.id));
  const deviceDetailsHref = $derived(page.params.id ? `/devices/${encodeURIComponent(page.params.id)}` : undefined);
  let online = $state(false);
  let virtualOutput = $state(false);
  let layoutRefreshAvailable = $state(false);
  let mode = $state('');
  let nextMode = $state('');
  let error = $state('');
  let modeError = $state('');
  let updating = $state(false);
  let layout = $state.raw<DevicePreviewLayout>();
  let lineView = $state<LineView>('wiring');
  const supportsWiring = $derived(
    !layout || !('stringLengths' in layout) || layout.stringLengths.length > 0 || Boolean(layout.curtainDropLength)
  );
  const visibleLineView = $derived(lineView === 'wiring' && !supportsWiring ? 'hidden' : lineView);
  const lineViewKey = $derived(`sparkly.virtual-device.line-view:${page.params.id}`);
  let draft = $state<VirtualLayoutUpdate>();
  let layoutError = $state('');
  let savingLayout = $state(false);
  let refreshingLayout = $state(false);
  let refreshNotice = $state('');
  let refreshNoticeTimer: ReturnType<typeof setTimeout>;
  let layoutReadVersion = 0;
  const status = $derived(
    error ||
      modeError ||
      refreshNotice ||
      (displayMode === '2d-mapping' ? layoutError || (savingLayout ? 'Saving layout…' : '') : sequenceReverseError) ||
      (deviceName && !online ? t('devicePreview.disconnected') : '')
  );
  const previewNotice = $derived.by(() => {
    if (error || !online || virtualOutput || frame || mode === 'off') return '';
    if (mode === 'rt') return t('devicePreview.waitingForFrame');
    if (mode === 'movie') return t('devicePreview.deviceMovie');
    return t('devicePreview.noLiveFrame');
  });
  const visiblePhase = $derived(showPhase && !error ? phase : null);
  const visibleFps = $derived(showFps && !error ? fps : null);
  let layoutRequest: AbortController | undefined;
  let modeChange = 0;
  let modeLabel = $derived(modeLabels[mode] ?? t('virtualDevices.id.connecting'));
  let modeAction = $derived(
    nextMode === 'off'
      ? t('virtualDevices.id.switchOff')
      : t('virtualDevices.id.switchMode', { mode: modeLabels[nextMode] ?? t('virtualDevices.id.nextMode') })
  );
  let previewLabel = $derived.by(() => {
    if (displayMode === 'sequence') return t('devicePreview.sequence');
    if (visibleLineView === 'falling-graph') return t('virtualDevices.id.fallingGraphDescription');
    if (visibleLineView === 'graph' && layout)
      return t('virtualDevices.id.graphDescription', { index: layout.graph.startIndex });
    if (visibleLineView === 'wiring') return t('devicePreview.wiringDescription');
    return t('devicePreview.actualLayout');
  });
  let availablePresets = $derived(
    VIRTUAL_STRING_LAYOUT_PRESETS.filter((preset) => preset.ledCount === layout?.coordinates.length)
  );

  $effect(() => {
    const request = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function loadDevices() {
      try {
        const result = await backendClient.getDevicePreviewDevices({ fetchOptions: { signal: request.signal } });
        if (request.signal.aborted) return;
        if (result.status === 200) {
          previewDevices = result.body.devices;
          return;
        }
      } catch {
        if (request.signal.aborted) return;
      }
      timer = setTimeout(loadDevices, RETRY_INTERVAL);
    }

    void loadDevices();
    return () => {
      request.abort();
      clearTimeout(timer);
    };
  });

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
    preferredDisplayMode = readPreviewDisplayMode(deviceId, '2d-mapping');
    sequenceOrder = readLedSequenceOrder(deviceId);
    const key = phaseKey;
    const layoutKey = fillLayoutKey;
    const orderKey = wiringOrderKey;
    const frameRateKey = fpsKey;
    const pollingKey = fixedRateKey;
    try {
      showPhase = localStorage.getItem(key) === 'true';
      showFps = localStorage.getItem(frameRateKey) === 'true';
      fixedRate = localStorage.getItem(pollingKey) === 'true';
      fillLayout = localStorage.getItem(layoutKey) === 'true';
      useWiringOrder = localStorage.getItem(orderKey) === 'true';
    } catch {
      showPhase = false;
      showFps = false;
      fixedRate = false;
      fillLayout = false;
      useWiringOrder = false;
    }
  });

  $effect(() => {
    const deviceId = page.params.id!;
    const connected = online;
    const readVersion = ++layoutReadVersion;
    layout = undefined;
    layoutUnavailable = false;
    draft = undefined;
    layoutError = '';
    savingLayout = false;
    refreshingLayout = false;
    refreshNotice = '';
    if (!connected) return;

    const request = new AbortController();
    layoutRequest = request;
    let timer: ReturnType<typeof setTimeout>;

    async function loadLayout() {
      if (request.signal.aborted || readVersion !== layoutReadVersion) return;
      try {
        const result = await backendClient.getDevicePreviewLayout({
          query: { device_id: deviceId },
          fetchOptions: { signal: request.signal },
        });
        if (request.signal.aborted || readVersion !== layoutReadVersion) return;
        if (result.status === 200) {
          layout = result.body.layout ?? undefined;
          layoutUnavailable = !layout;
          draft = layout && 'settings' in layout ? getLayoutUpdate(layout) : undefined;
          layoutError = '';
          return;
        }
      } catch {
        if (request.signal.aborted || readVersion !== layoutReadVersion) return;
      }
      layoutError = t('virtualDevices.id.layoutRetry');
      timer = setTimeout(loadLayout, RETRY_INTERVAL);
    }

    void loadLayout();
    return () => {
      request.abort();
      layoutRequest = undefined;
      clearTimeout(timer);
      clearTimeout(refreshNoticeTimer);
    };
  });

  $effect(() => {
    const deviceId = page.params.id!;
    const request = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    mode = '';
    nextMode = '';
    deviceName = '';
    online = false;
    virtualOutput = false;
    layoutRefreshAvailable = false;
    wiringOrderAvailable = false;
    frame = '';
    frameDisplayMode = undefined;
    sequenceReversed = false;
    savingSequenceReverse = false;
    sequenceReverseError = '';
    sequenceReverseChange++;
    phase = null;
    fps = null;
    frameTimestamps = [];
    error = '';
    modeError = '';

    async function poll() {
      const start = performance.now();
      const previousModeChange = modeChange;
      const previousSequenceReverseChange = sequenceReverseChange;
      const requestedDisplayMode = displayMode;
      const requestedWiringOrder = useWiringOrder;
      try {
        const result = await backendClient.getDevicePreview({
          query: {
            device_id: deviceId,
            view: requestedDisplayMode,
            led_order: requestedWiringOrder ? 'wiring' : 'logical',
          },
          fetchOptions: { signal: request.signal },
        });
        if (
          request.signal.aborted ||
          previousModeChange !== modeChange ||
          updating ||
          requestedDisplayMode !== displayMode ||
          requestedWiringOrder !== useWiringOrder
        )
          return;
        const sequenceChanged = savingSequenceReverse || previousSequenceReverseChange !== sequenceReverseChange;
        if (sequenceChanged && requestedDisplayMode === 'sequence') return;
        if (result.status === 200) {
          deviceName = result.body.device_name;
          online = result.body.online;
          virtualOutput = result.body.virtual_output;
          layoutRefreshAvailable = result.body.layout_refresh_available;
          wiringOrderAvailable = result.body.wiring_order_available;
          mode = result.body.mode ?? '';
          nextMode = result.body.next_mode ?? '';
          frame = result.body.base64_encoded ? atob(result.body.base64_encoded) : '';
          frameDisplayMode = requestedDisplayMode;
          phase = result.body.phase ?? null;
          updateFps(frame ? start : null);
          // Draw before measuring, so that a slow browser also lowers the polling rate.
          await tick();
          if (!sequenceChanged) sequenceReversed = result.body.sequence_reversed ?? false;
          error = '';
        } else {
          if (result.status === 404) {
            frame = '';
            online = false;
            layoutRefreshAvailable = false;
            wiringOrderAvailable = false;
            deviceName = '';
            mode = '';
            nextMode = '';
            phase = null;
          }
          error = result.status === 404 ? t('devicePreview.unavailable') : t('devicePreview.waitingForFrame');
          updateFps(null);
        }
      } catch {
        if (!request.signal.aborted) {
          error = t('devicePreview.waitingForFrame');
          updateFps(null);
        }
      } finally {
        if (!request.signal.aborted) {
          const elapsed = performance.now() - start;
          const frameDelay = fixedRate
            ? Math.max(0, FIXED_FRAME_INTERVAL - elapsed)
            : Math.max(MIN_ADAPTIVE_DELAY, elapsed);
          const delay = error || !online || (!virtualOutput && !frame) ? RETRY_INTERVAL : frameDelay;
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

  /** Average rate of received frames over a sliding window; null restarts the measurement. */
  function updateFps(receivedAt: number | null) {
    if (receivedAt === null) {
      frameTimestamps = [];
      fps = null;
      return;
    }
    frameTimestamps = [...frameTimestamps.filter((time) => time > receivedAt - FPS_WINDOW_MS), receivedAt];
    fps =
      frameTimestamps.length >= 2 ? ((frameTimestamps.length - 1) / (receivedAt - frameTimestamps[0])) * 1000 : null;
  }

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

  async function changeDevice(event: Event & { currentTarget: HTMLSelectElement }) {
    const picker = event.currentTarget;
    const id = picker.value;
    if (!id || id === page.params.id) return;
    try {
      await goto(`/devices/${encodeURIComponent(id)}/preview`);
    } catch {
      picker.value = page.params.id ?? '';
    }
  }

  async function refreshLayout() {
    const request = layoutRequest;
    if (!request || !layoutRefreshAvailable || refreshingLayout) return;
    layoutReadVersion++;
    clearTimeout(refreshNoticeTimer);
    refreshingLayout = true;
    refreshNotice = t('devicePreview.refreshingLayout');

    try {
      const result = await backendClient.refreshDevicePreviewLayout({
        body: { device_id: page.params.id! },
        fetchOptions: { signal: request.signal },
      });
      if (request.signal.aborted) return;
      if (result.status !== 200) throw new Error('Layout refresh failed');
      layout = result.body.layout;
      layoutUnavailable = false;
      layoutError = '';
      refreshNotice = t('devicePreview.layoutRefreshed');
      refreshNoticeTimer = setTimeout(() => (refreshNotice = ''), REFRESH_NOTICE_MS);
    } catch {
      if (!request.signal.aborted) refreshNotice = t('devicePreview.refreshLayoutFailed');
    } finally {
      if (!request.signal.aborted) refreshingLayout = false;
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
    preferredDisplayMode = event.currentTarget.value === 'sequence' ? 'sequence' : '2d-mapping';
    savePreviewDisplayMode(page.params.id!, preferredDisplayMode);
  }

  function changeLayoutFit(event: Event & { currentTarget: HTMLSelectElement }) {
    fillLayout = event.currentTarget.value === 'fill';
    try {
      localStorage.setItem(fillLayoutKey, String(fillLayout));
    } catch {
      // The selected option still applies to the current view.
    }
  }

  function changeWiringOrder(event: Event & { currentTarget: HTMLSelectElement }) {
    useWiringOrder = event.currentTarget.value === 'wiring';
    try {
      localStorage.setItem(wiringOrderKey, String(useWiringOrder));
    } catch {
      // The selected option still applies to the current view.
    }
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

  function changeFrameRate(event: Event & { currentTarget: HTMLSelectElement }) {
    fixedRate = event.currentTarget.value === 'fixed';
    try {
      localStorage.setItem(fixedRateKey, String(fixedRate));
    } catch {
      // The selected option still applies to the current view.
    }
    frameTimestamps = [];
    fps = null;
  }

  function changeShowFps(event: Event & { currentTarget: HTMLInputElement }) {
    showFps = event.currentTarget.checked;
    try {
      localStorage.setItem(fpsKey, String(showFps));
    } catch {
      // The selected option still applies to the current view.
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
      while (
        !request.signal.aborted &&
        layout &&
        'settings' in layout &&
        draft &&
        !sameLayoutSettings(getLayoutUpdate(layout), draft)
      ) {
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
          if (draft && layout && 'settings' in layout && sameLayoutSettings(draft, update))
            draft = getLayoutUpdate(layout);
        }
      }
    } finally {
      if (!request.signal.aborted) savingLayout = false;
    }
  }
</script>

<svelte:head>
  <title>{t('devicePreview.title')}</title>
</svelte:head>

<svelte:window onclick={closePanelsOnOutsideClick} />

<main class:with-phase={visiblePhase !== null}>
  <header>
    <div class="device-title">
      <select
        class="device-picker"
        aria-label={t('devicePreview.selectDevice')}
        title={deviceName || selectedDevice?.alias || t('devicePreview.selectDevice')}
        value={page.params.id ?? ''}
        onchange={changeDevice}
        disabled={!previewDevices.length}
      >
        {#if !selectedDevice}
          <option value={page.params.id}>{deviceName || t('devicePreview.selectDevice')}</option>
        {/if}
        {#each previewDevices as device (device.id)}
          <option value={device.id}>{device.id === page.params.id && deviceName ? deviceName : device.alias}</option>
        {/each}
      </select>
      {#if deviceDetailsHref && (deviceName || selectedDevice)}
        {#key deviceDetailsHref}
          <a
            class="device-details-link"
            href={deviceDetailsHref}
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
        {/key}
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
            <option value="2d-mapping" disabled={layoutUnavailable}>{t('devicePreview.actualLayout')}</option>
            <option value="sequence">{t('devicePreview.sequence')}</option>
          </select>
        </label>
        {#if layoutUnavailable}
          <span>{t('devicePreview.layoutUnavailable')}</span>
        {/if}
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
            {t('devicePreview.aspectRatio')}
            <select value={fillLayout ? 'fill' : 'original'} onchange={changeLayoutFit} disabled={!layout}>
              <option value="original">{t('devicePreview.originalAspectRatio')}</option>
              <option value="fill">{t('devicePreview.fitToView')}</option>
            </select>
          </label>
          <label>
            {t('devicePreview.showLines')}
            <select value={visibleLineView} onchange={changeLineView} disabled={!layout}>
              <option value="wiring" disabled={!supportsWiring}>{t('devicePreview.wiring')}</option>
              <option value="graph">{t('devicePreview.graph')}</option>
              <option value="falling-graph">{t('devicePreview.fallingGraph')}</option>
              <option value="hidden">{t('devicePreview.ledsOnly')}</option>
            </select>
          </label>
        {/if}
        {#if wiringOrderAvailable}
          <label>
            {t('devicePreview.ledIndexOrder')}
            <select value={useWiringOrder ? 'wiring' : 'logical'} onchange={changeWiringOrder}>
              <option value="logical">{t('devicePreview.logicalOrder')}</option>
              <option value="wiring">{t('devicePreview.wiringOrder')}</option>
            </select>
          </label>
        {/if}
        <label class="flip">
          <input type="checkbox" checked={showPhase} onchange={changeShowPhase} />
          {t('devicePreview.showPhase')}
        </label>
        <label>
          {t('devicePreview.frameRate')}
          <select value={fixedRate ? 'fixed' : 'adaptive'} onchange={changeFrameRate}>
            <option value="adaptive">{t('devicePreview.frameRateAdaptive')}</option>
            <option value="fixed">{t('devicePreview.frameRateFixed')}</option>
          </select>
        </label>
        <label class="flip">
          <input type="checkbox" checked={showFps} onchange={changeShowFps} />
          {t('devicePreview.showFps')}
        </label>
      </fieldset>
    </details>
    {#if layoutRefreshAvailable}
      <button
        class="layout-refresh"
        type="button"
        title={t('devicePreview.refreshLayout')}
        aria-label={t('devicePreview.refreshLayout')}
        aria-busy={refreshingLayout}
        disabled={refreshingLayout}
        onclick={refreshLayout}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M20 5v5h-5M20 10a8 8 0 1 0-.8 7" />
        </svg>
      </button>
    {/if}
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
    {#if virtualOutput}
      <button
        type="button"
        title={modeAction}
        aria-label={t('virtualDevices.id.modeAction', { mode: modeLabel, action: modeAction })}
        disabled={!nextMode || updating || Boolean(error)}
        onclick={cycleMode}
      >
        {modeLabel}
      </button>
    {:else if mode}
      <span class="device-mode">{modeLabel}</span>
    {/if}
  </header>
  <div class="preview-content">
    <DevicePreviewCanvas
      frame={!error && frameDisplayMode === displayMode ? frame : ''}
      {displayMode}
      {sequenceOrder}
      {layout}
      lineView={visibleLineView}
      fitViewport
      {fillLayout}
      label={previewLabel}
    />
    {#if previewNotice}
      <p class="preview-notice" role="status">{previewNotice}</p>
    {/if}
    {#if visibleFps !== null && visiblePhase === null}
      <span class="fps-indicator overlay">{visibleFps.toFixed(1)} FPS</span>
    {/if}
  </div>
  {#if visiblePhase !== null}
    <div class="phase-bar">
      <label for="preview-phase">{t('deviceBufferViewer.phase')}</label>
      <progress id="preview-phase" max="1" value={visiblePhase}></progress>
      <span>{(visiblePhase * 100).toFixed(1)}%</span>
      {#if visibleFps !== null}
        <span class="fps-indicator">{visibleFps.toFixed(1)} FPS</span>
      {/if}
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

  .fps-indicator {
    color: #6b778a;
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
  }

  .fps-indicator.overlay {
    position: absolute;
    right: 0.25rem;
    bottom: 0.25rem;
    padding: 0.1rem 0.4rem;
    border-radius: 0.25rem;
    background: rgb(16 19 24 / 75%);
    pointer-events: none;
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

  .device-picker {
    min-width: 0;
    max-width: 100%;
    color: inherit;
    background: transparent;
    border-color: transparent;
    padding: 0.15rem 0.25rem;
    color-scheme: dark;
    text-overflow: ellipsis;
  }

  .device-picker:hover:not(:disabled) {
    background: #232c38;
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

  .layout-refresh {
    display: grid;
    place-items: center;
    flex: none;
    width: 2.75rem;
    min-width: 0;
    padding: 0;
  }

  .layout-refresh:disabled {
    opacity: 0.6;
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

  .device-mode {
    color: #a0adbf;
  }

  .preview-content {
    position: relative;
    min-width: 0;
    min-height: 0;
  }

  .preview-notice {
    position: absolute;
    inset: auto 0 0;
    width: fit-content;
    max-width: 100%;
    box-sizing: border-box;
    margin: 0.5rem auto;
    padding: 0.5rem 0.75rem;
    border-radius: 0.45rem;
    background: #232c38;
    text-align: center;
    pointer-events: none;
  }
</style>
