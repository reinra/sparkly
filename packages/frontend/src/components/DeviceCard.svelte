<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';
  import { ParameterType } from '@sparkly/common';

  import { backendClient, type GetInfoResponse } from '../FrontendApiClient';
  import { deviceStore } from '../stores/DeviceStore.svelte';
  import { handleApiCall } from '../utils/ApiHelper';
  import DeviceTypeIcon from './DeviceTypeIcon.svelte';
  import DeviceLayoutThumbnail from './DeviceLayoutThumbnail.svelte';
  import RemoveDeviceDialog from './RemoveDeviceDialog.svelte';
  import RangeParameter from './params/RangeParameter.svelte';

  const { t } = useI18n();
  let { device }: { device: GetInfoResponse['devices'][number] } = $props();

  let online = $derived(deviceStore.isOnline(device));
  let connecting = $derived(deviceStore.isConnecting(device));
  let powerOn = $derived(Boolean(device.mode && device.mode !== 'off'));
  let connectionLabel = $derived(
    t(online ? 'deviceStatus.online' : connecting ? 'deviceStatus.connecting' : 'deviceStatus.offline')
  );
  let modeLabel = $derived(deviceStore.deviceModes.find(({ key }) => key === device.mode)?.title);
  let ownLiveOutput = $derived(device.mode === 'rt' && device.playback === 'streaming');
  let liveSource = $derived(
    device.mode !== 'rt'
      ? undefined
      : ownLiveOutput
        ? 'Sparkly'
        : device.capabilities.virtualOutput
          ? t('devicePlaybackControl.idle')
          : t('deviceOverview.externalOutput')
  );
  let activeOutputName = $derived(
    device.mode === 'movie' ? device.selectedMovieName : ownLiveOutput ? device.effect?.name : undefined
  );
  let powerOnModeLabel = $derived(deviceStore.deviceModes.find(({ key }) => key === device.powerOnMode)?.title);
  let powerOnOutput = $derived(
    device.powerOnMode === 'rt'
      ? (device.effect?.name ?? powerOnModeLabel)
      : device.powerOnMode === 'movie'
        ? (device.selectedMovieName ?? powerOnModeLabel)
        : powerOnModeLabel
  );
  let href = $derived('/devices/' + encodeURIComponent(device.id));

  let updating = $state(false);
  let error = $state(false);
  let showRemoveDialog = $state(false);
  let actionMenu = $state<HTMLDetailsElement>();
  let actionMenuTrigger = $state<HTMLElement>();
  let brightnessDraft = $state<number>();
  let displayedBrightness = $derived(brightnessDraft ?? device.brightness);
  let brightnessParameter = $derived(device.parameters.find((parameter) => parameter.id === 'device.brightness'));
  const BRIGHTNESS_UPDATE_INTERVAL_MS = 100;
  let queuedBrightness: number | undefined;
  let brightnessWrite: Promise<void> | undefined;
  let lastBrightnessWrite = Number.NEGATIVE_INFINITY;

  async function update(request: () => Promise<{ status: number; body: unknown; headers: Headers }>) {
    if (updating) return;
    updating = true;
    error = false;
    try {
      await brightnessWrite;
      await handleApiCall(request);
    } catch {
      error = true;
    } finally {
      await deviceStore.fetchDevice(device.id);
      updating = false;
    }
  }

  function togglePower() {
    return update(() => backendClient.setPower({ body: { device_id: device.id, enabled: !powerOn } }));
  }

  function toggleControl() {
    return update(() =>
      backendClient.setDeviceControl({ body: { device_id: device.id, enabled: device.controlReleased } })
    );
  }

  function changeBrightness(value: number) {
    queuedBrightness = value;
    brightnessDraft = queuedBrightness;
    brightnessWrite ??= saveBrightness().finally(() => {
      brightnessWrite = undefined;
    });
  }

  async function saveBrightness() {
    while (queuedBrightness !== undefined) {
      const delay = BRIGHTNESS_UPDATE_INTERVAL_MS - (performance.now() - lastBrightnessWrite);
      if (delay > 0) await new Promise<void>((resolve) => setTimeout(resolve, delay));
      const brightness = queuedBrightness;
      queuedBrightness = undefined;
      lastBrightnessWrite = performance.now();
      try {
        await handleApiCall(() => backendClient.setBrightness({ body: { device_id: device.id, brightness } }));
        deviceStore.confirmBrightness(device.id, brightness);
        error = false;
      } catch {
        error = true;
      }
      if (queuedBrightness === undefined && brightnessDraft === brightness) brightnessDraft = undefined;
    }
  }

  async function reconnect() {
    if (updating) return;
    updating = true;
    error = false;
    try {
      error = !(await deviceStore.reconnectDevice(device.id));
    } finally {
      updating = false;
    }
  }

  function closeRemoveDialog(removed: boolean) {
    showRemoveDialog = false;
    if (removed) void deviceStore.fetchAllDevices();
    else actionMenuTrigger?.focus();
  }

  function closeActionMenu(returnFocus = false) {
    if (actionMenu) actionMenu.open = false;
    if (returnFocus) actionMenuTrigger?.focus();
  }

  function closeMenuOnOutsideClick(event: PointerEvent) {
    if (actionMenu?.open && event.target instanceof Node && !actionMenu.contains(event.target)) closeActionMenu();
  }

  function closeMenuOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape' && actionMenu?.open) closeActionMenu(true);
  }
</script>

<svelte:window onpointerdown={closeMenuOnOutsideClick} onkeydown={closeMenuOnEscape} />

<article class="device-card" aria-busy={updating}>
  <header>
    <div class="identity">
      <DeviceTypeIcon icon={device.deviceIcon} />
      <h3>{device.alias}</h3>
    </div>
    <div class="device-status">
      <p class="connection" class:online class:connecting>
        <span class="status-dot"></span>
        {connectionLabel}
        {#if device.capabilities.virtualOutput}
          <span class="virtual">{t('deviceCard.virtual')}</span>
        {/if}
      </p>
      {#if device.controlReleased}
        <p class="control-status">{t('deviceOverview.controlReleased')}</p>
      {/if}
    </div>
    {#if !device.controlReleased && online && device.mode}
      <button
        type="button"
        class="power"
        class:active={powerOn}
        aria-label={t('deviceOverview.powerFor', { name: device.alias })}
        aria-pressed={powerOn}
        title={t(powerOn ? 'deviceOverview.turnOff' : 'deviceOverview.turnOn')}
        disabled={updating}
        onclick={togglePower}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <path d="M12 3v9M6.35 6.35a8 8 0 1 0 11.3 0" />
        </svg>
        <span>{t(powerOn ? 'deviceOverview.powerOn' : 'deviceOverview.powerOff')}</span>
      </button>
    {/if}
  </header>

  <div class="layout-and-output">
    <DeviceLayoutThumbnail deviceId={device.id} available={online && device.capabilities.mapping} />
    {#if online && modeLabel}
      <div class="output">
        <p class="mode">
          {modeLabel}
          {#if liveSource}<span class="live-source">{liveSource}</span>{/if}
        </p>
        {#if powerOn && activeOutputName}<p class="output-name">{activeOutputName}</p>{/if}
        {#if device.mode === 'off'}
          {#if !device.controlReleased && powerOnOutput}
            <p class="power-hint">{t('deviceOverview.onPowerUp')}</p>
            <p class="output-name">{powerOnOutput}</p>
          {/if}
          {#if device.selectedMovieName && (device.controlReleased || device.powerOnMode !== 'movie')}
            <p class="power-hint">{t('deviceOverview.selectedRecording', { name: device.selectedMovieName })}</p>
          {/if}
        {/if}
      </div>
    {/if}
  </div>

  <div class="control">
    {#if online && !device.controlReleased && brightnessParameter?.type === ParameterType.RANGE && displayedBrightness !== undefined}
      <RangeParameter
        param={{ ...brightnessParameter, id: `brightness-${device.id}` }}
        value={displayedBrightness}
        onchange={changeBrightness}
        disabled={updating}
      />
    {/if}
    <div class="actions">
      {#if !online && !connecting}
        <button type="button" onclick={reconnect} disabled={updating}>{t('deviceCard.reconnect')}</button>
      {/if}
      {#if device.controlReleased}
        <button
          type="button"
          class="take-control"
          onclick={toggleControl}
          disabled={updating || !online}
          title={t('deviceOverview.takeControlHelp')}
        >
          {t('deviceOverview.takeControl')}
        </button>
      {/if}
    </div>
    {#if error}
      <p class="error" role="alert">{t('deviceOverview.changeFailed')}</p>
    {/if}
  </div>

  <footer>
    <nav aria-label={t('deviceOverview.linksFor', { name: device.alias })}>
      <a {href}>{t('deviceOverview.effects')}</a>
      {#if device.capabilities.savedEffects}
        <a href={href + '/saved'}>{t('deviceOverview.recordings')}</a>
      {/if}
      <a href={href + '/preview'} target="_blank" rel="noopener" title={t('devicePreview.openInNewTab')}>
        {t('deviceOverview.leds')} <span aria-hidden="true">↗</span>
        <span class="sr-only">({t('devicePreview.openInNewTab')})</span>
      </a>
    </nav>
    <details class="action-menu" name="device-card-actions" bind:this={actionMenu}>
      <summary
        bind:this={actionMenuTrigger}
        aria-label={t('deviceOverview.moreActions')}
        title={t('deviceOverview.moreActions')}
      >
        <span aria-hidden="true">⋯</span>
      </summary>
      <div class="menu-items">
        {#if !device.controlReleased}
          <button
            type="button"
            disabled={updating}
            title={t('deviceOverview.releaseControlHelp')}
            onclick={() => {
              closeActionMenu(true);
              void toggleControl();
            }}
          >
            {t('deviceOverview.releaseControl')}
          </button>
        {/if}
        <button
          type="button"
          class="remove-device"
          disabled={updating}
          onclick={() => {
            closeActionMenu();
            showRemoveDialog = true;
          }}
        >
          {t('deviceCard.removeDevice')}
        </button>
      </div>
    </details>
  </footer>
</article>

{#if showRemoveDialog}
  <RemoveDeviceDialog
    deviceId={device.id}
    deviceAlias={device.alias}
    deviceIp={device.ip}
    onclose={closeRemoveDialog}
  />
{/if}

<style>
  .device-card {
    display: grid;
    grid-row: span 5;
    grid-template-rows: subgrid;
    row-gap: 0.625rem;
    min-width: 0;
    padding: 1rem;
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: 0.75rem;
  }

  header {
    display: grid;
    grid-row: 1 / span 2;
    grid-template-rows: subgrid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 0.5rem;
  }

  .identity,
  .connection,
  .actions,
  nav {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .identity {
    grid-column: 1 / -1;
    align-items: flex-start;
  }

  h3 {
    margin: 0;
    font-size: 1.15rem;
    overflow-wrap: anywhere;
    padding-block: 0.25rem;
  }

  p {
    margin: 0;
  }

  .connection {
    flex-wrap: wrap;
    font-size: 0.85rem;
    color: var(--color-text-secondary);
  }

  .device-status {
    display: grid;
    gap: 0.25rem;
  }

  .virtual {
    padding-inline-start: 0.5rem;
    border-inline-start: 1px solid var(--color-border);
  }

  .status-dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: var(--color-danger);
  }

  .online .status-dot {
    background: var(--color-success);
  }
  .connecting .status-dot {
    background: var(--color-warning);
  }

  button,
  a {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.375rem;
    min-height: 2.75rem;
    box-sizing: border-box;
    font: inherit;
    font-size: 0.875rem;
  }

  button {
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    padding: 0.375rem 0.625rem;
    background: var(--color-bg-subtle);
    color: var(--color-text-primary);
    cursor: pointer;
  }

  button:disabled {
    opacity: 0.55;
    cursor: default;
  }

  button:hover:not(:disabled) {
    background: var(--color-bg-muted);
  }

  .power {
    font-weight: 600;
  }

  .power.active,
  .take-control {
    border-color: var(--color-accent);
    background: var(--color-accent-bg);
  }

  .action-menu {
    position: relative;
  }

  .action-menu summary {
    display: grid;
    place-items: center;
    width: 2.75rem;
    height: 2.75rem;
    border-radius: 0.5rem;
    color: var(--color-text-secondary);
    font-size: 1.5rem;
    cursor: pointer;
  }

  .action-menu summary::-webkit-details-marker {
    display: none;
  }

  .action-menu summary:hover,
  .action-menu[open] summary {
    background: var(--color-bg-muted);
  }

  .menu-items {
    position: absolute;
    z-index: 1;
    inset-inline-end: 0;
    bottom: 100%;
    display: grid;
    gap: 0.25rem;
    width: max-content;
    max-width: 70vw;
    padding: 0.25rem;
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    background: var(--color-bg-card);
    box-shadow: var(--shadow-card-hover);
  }

  .menu-items button {
    justify-content: flex-start;
    text-align: start;
  }

  .remove-device {
    border-color: var(--color-danger-border);
    background: transparent;
    color: var(--color-danger-text);
  }

  .remove-device:hover:not(:disabled) {
    background: var(--color-danger-bg);
  }

  .output,
  .control-status {
    color: var(--color-text-secondary);
    font-size: 0.9rem;
    overflow-wrap: anywhere;
  }

  .control-status {
    font-size: 0.85rem;
  }

  .output {
    display: grid;
    align-content: start;
    gap: 0.125rem;
  }

  .mode {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0.25rem 0.5rem;
  }

  .live-source {
    font-size: 0.8rem;
    padding-inline: 0.375rem;
    background: var(--color-bg-muted);
    border-radius: 0.25rem;
  }

  .output-name {
    color: var(--color-text-primary);
    font-weight: 500;
  }

  .power-hint {
    font-size: 0.8rem;
  }

  .layout-and-output {
    grid-row: 3;
    display: grid;
    grid-template-columns: min(46%, 9rem) minmax(0, 1fr);
    align-items: center;
    gap: 0.75rem;
  }

  .actions,
  nav {
    flex-wrap: wrap;
  }

  .control {
    grid-row: 4;
    --range-parameter-margin-bottom: 0;
  }

  footer {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: end;
    grid-row: 5;
    border-top: 1px solid var(--color-border-subtle);
  }

  nav {
    gap: 0 0.75rem;
  }

  nav a {
    color: var(--color-text-primary);
    text-underline-offset: 0.2em;
  }

  .error {
    color: var(--color-danger-text);
    font-size: 0.875rem;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
