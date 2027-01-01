<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';

  import { backendClient, type GetInfoResponse } from '../FrontendApiClient';
  import { handleApiUpdate } from '../utils/ApiHelper';
  import DevicePlaybackControl from './DevicePlaybackControl.svelte';
  import DeviceTypeIcon from './DeviceTypeIcon.svelte';
  import OpenDevicePreviewLink from './OpenDevicePreviewLink.svelte';
  import SavedEffectsLink from './SavedEffectsLink.svelte';
  import SendMovieDialog from './SendMovieDialog.svelte';
  import RemoveDeviceDialog from './RemoveDeviceDialog.svelte';
  import { deviceStore } from '../stores/DeviceStore.svelte';
  import { isEffectAvailable, sortEffectsForDisplay } from '../utils/EffectFilters';

  const { t } = useI18n();

  interface Props {
    device: GetInfoResponse['devices'][0];
    effects: GetInfoResponse['effects'];
  }

  let { device, effects }: Props = $props();
  let brightness = $derived(device.brightness);
  let mode = $derived(device.mode);
  let effect = $derived(device.effect);
  let deviceModes = $derived(deviceStore.deviceModes.filter((mode) => device.capabilities.modes.includes(mode.key)));
  let availableEffects = $derived(
    sortEffectsForDisplay(effects.filter((effect) => isEffectAvailable(effect, device.capabilities)))
  );
  let isOnline = $derived(deviceStore.isOnline(device));
  let isOffline = $derived(deviceStore.isOffline(device));
  let isConnecting = $derived(deviceStore.isConnecting(device));
  let updating = $state(false);
  let reconnecting = $state(false);
  let movieEffect = $state<{ id: string; name: string } | null>(null);
  let showRemoveDialog = $state(false);

  async function updateBrightness(event: Event & { currentTarget: HTMLInputElement }) {
    const value = Number(event.currentTarget.value);
    if (updating || value === device.brightness) return;

    updating = true;
    const success = await handleApiUpdate(
      () =>
        backendClient.setBrightness({
          body: {
            device_id: device.id,
            brightness: value,
          },
        }),
      async () => {
        await deviceStore.fetchDevice(device.id);
      },
      () => {
        brightness = device.brightness;
      }
    );
    updating = false;
  }

  async function updateMode(event: Event & { currentTarget: HTMLSelectElement }) {
    const value = event.currentTarget.value;
    if (updating || value === device.mode) return;

    updating = true;
    const success = await handleApiUpdate(
      () =>
        backendClient.setMode({
          body: {
            device_id: device.id,
            mode: value as any,
          },
        }),
      async () => {
        await deviceStore.fetchDevice(device.id);
      },
      () => {
        mode = device.mode;
      }
    );
    updating = false;
  }

  async function updateEffect(event: Event & { currentTarget: HTMLSelectElement }) {
    const value = event.currentTarget.value || null;
    if (updating || value === device.effect?.id) return;

    updating = true;
    const success = await handleApiUpdate(
      () =>
        backendClient.chooseEffect({
          body: {
            device_id: device.id,
            effect_id: value,
          },
        }),
      async () => {
        await deviceStore.fetchDevice(device.id);
      },
      () => {
        effect = device.effect;
      }
    );
    updating = false;
  }

  function sendMovie() {
    if (updating || !effect) return;
    movieEffect = { id: effect.id, name: effect.name };
  }

  function closeMovieDialog() {
    movieEffect = null;
    deviceStore.fetchDevice(device.id);
  }

  function handleRemoveDialogClose(removed: boolean) {
    showRemoveDialog = false;
    if (removed) {
      deviceStore.fetchAllDevices();
    }
  }

  async function reconnect() {
    if (reconnecting) return;
    reconnecting = true;
    await deviceStore.reconnectDevice(device.id);
    reconnecting = false;
  }
</script>

<div class="device-card" class:device-offline={isOffline} class:device-connecting={isConnecting}>
  <div class="device-header">
    <div class="device-header-top">
      <DeviceTypeIcon icon={device.deviceIcon} />
      <div class="device-heading">
        <h3 class="device-title"><a href="/devices/{device.id}">{device.alias}</a></h3>
        {#if device.capabilities.virtualOutput}
          <span class="virtual-label">{t('deviceCard.virtual')}</span>
        {/if}
      </div>
      <button class="remove-icon-button" onclick={() => (showRemoveDialog = true)} title={t('deviceCard.removeDevice')}>
        &#10005;
      </button>
    </div>
    <div class="device-header-status">
      <span
        class="status-indicator"
        class:online={isOnline}
        class:offline={isOffline}
        class:connecting={isConnecting}
        title={isOnline
          ? t('deviceStatus.online')
          : isOffline
            ? t('deviceStatus.offline')
            : t('deviceStatus.connecting')}
      ></span>
      <span class="status-label" class:online={isOnline} class:offline={isOffline} class:connecting={isConnecting}>
        {isOnline ? t('deviceStatus.online') : isOffline ? t('deviceStatus.offline') : t('deviceStatus.connecting')}
      </span>
      <a href="/devices/{device.id}" class="details-button">{t('deviceCard.details')}</a>
      <OpenDevicePreviewLink deviceId={device.id} />
    </div>
  </div>
  {#if !isOnline}
    <div class="offline-banner">
      {#if device.led_count}
        <p><strong>{t('deviceCard.ledCount')}</strong> {device.led_count}</p>
      {/if}
      <p>{isConnecting ? `Connecting to ${device.ip}...` : `Device unreachable at ${device.ip}`}</p>
      {#if !isConnecting}
        <button class="reconnect-button" onclick={reconnect} disabled={reconnecting}>
          {reconnecting ? t('deviceStatus.reconnecting') : t('deviceCard.reconnect')}
        </button>
      {/if}
    </div>
    <DevicePlaybackControl {device} bind:updating />
  {:else}
    <div class="device-info">
      {#if device.ip}
        <p><strong>IP:</strong> {device.ip}</p>
      {/if}
      {#if device.led_count}
        <p><strong>{t('deviceCard.ledCount')}</strong> {device.led_count}</p>
      {/if}
      <p><strong>{t('deviceCard.brightness')}</strong> {brightness}%</p>
      <input type="range" min="0" max="100" value={brightness} onchange={updateBrightness} disabled={updating} />
      {#if device.mode && !device.capabilities.virtualOutput}
        <p>
          <strong>{t('deviceCard.deviceMode')}</strong>
          <select
            aria-label={t('deviceCard.deviceMode2')}
            title={t('deviceCard.changesThePhysicalDeviceMode')}
            value={mode}
            onchange={updateMode}
            disabled={updating}
          >
            {#each deviceModes as dm}
              <option value={dm.key}>{dm.title}</option>
            {/each}
          </select>
        </p>
      {/if}
      <DevicePlaybackControl {device} bind:updating>
        {#snippet effectPicker()}
          <select
            aria-label={t('deviceCard.sparklyEffect')}
            value={effect?.id ?? ''}
            onchange={updateEffect}
            disabled={updating}
          >
            <option value="">{t('deviceCard.none')}</option>
            {#each availableEffects as eff (eff.id)}
              <option value={eff.id}>{eff.name}</option>
            {/each}
          </select>
        {/snippet}
      </DevicePlaybackControl>
      {#if effect}
        <div class="effect-info">
          <h4>{t('deviceCard.effectInfo')}</h4>
          <p><strong>ID:</strong> {effect.id}</p>
          <p><strong>{t('deviceCard.type')}</strong> {effect.type}</p>
          <p><strong>{t('deviceCard.pointType')}</strong> {effect.pointType}</p>
          {#if effect.loop_duration_seconds != null}
            <p><strong>{t('deviceCard.loopDuration')}</strong> {effect.loop_duration_seconds.toFixed(2)}s</p>
          {/if}
        </div>
      {/if}
      {#if device.capabilities.movie}
        <button
          onclick={sendMovie}
          disabled={updating || !effect || (device.playback === 'paused' && !device.capabilities.virtualOutput)}
        >
          {t('deviceActions.saveEffectToDevice')}
        </button>
      {/if}
      {#if device.capabilities.savedEffects}
        <SavedEffectsLink deviceId={device.id} />
      {/if}
    </div>
  {/if}
</div>

{#if movieEffect}
  <SendMovieDialog
    deviceId={device.id}
    effectId={movieEffect.id}
    effectName={movieEffect.name}
    onclose={closeMovieDialog}
  />
{/if}

{#if showRemoveDialog}
  <RemoveDeviceDialog
    deviceId={device.id}
    deviceAlias={device.alias}
    deviceIp={device.ip}
    onclose={handleRemoveDialogClose}
  />
{/if}

<style>
  .device-card {
    background: var(--color-bg-card);
    border-radius: 8px;
    padding: 1.5rem;
    box-shadow: var(--shadow-card);
    transition:
      transform 0.2s,
      box-shadow 0.2s;
  }

  .device-card:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-card-hover);
  }

  .device-card.device-offline {
    border-left: 4px solid var(--color-danger);
    opacity: 0.85;
  }

  .device-card.device-connecting {
    border-left: 4px solid var(--color-danger);
    opacity: 0.85;
  }

  .status-indicator {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .status-indicator.online {
    background: var(--color-success);
    box-shadow: 0 0 4px rgba(76, 175, 80, 0.5);
  }

  .status-indicator.offline {
    background: var(--color-danger);
    box-shadow: 0 0 4px rgba(211, 47, 47, 0.5);
  }

  .status-indicator.connecting {
    background: var(--color-warning);
    box-shadow: 0 0 4px rgba(249, 168, 37, 0.5);
    animation: pulse 1.5s ease-in-out infinite;
  }

  .status-label {
    font-size: 0.8rem;
    font-weight: 600;
    padding: 0.15rem 0.5rem;
    border-radius: 12px;
  }

  .status-label.offline,
  .status-label.connecting {
    background: var(--color-danger);
    color: white;
  }

  .status-label.online {
    background: var(--color-success-bg);
    color: var(--color-success-dark);
  }

  @keyframes pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.4;
    }
  }

  .offline-banner {
    text-align: center;
    padding: 1rem;
    color: var(--color-text-secondary);
  }

  .offline-banner p {
    margin: 0 0 0.75rem 0;
    color: var(--color-text-secondary);
    font-size: 0.9rem;
  }

  .offline-banner p:last-of-type {
    color: var(--color-danger);
  }

  .reconnect-button {
    background: var(--color-info);
    color: white;
    border: none;
    border-radius: 6px;
    padding: 0.5rem 1.2rem;
    font-size: 0.9rem;
    cursor: pointer;
    transition: background 0.2s;
  }

  .reconnect-button:hover:not(:disabled) {
    background: var(--color-info-hover);
  }

  .reconnect-button:disabled {
    background: var(--color-info-disabled);
    cursor: not-allowed;
  }

  .device-header {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }

  .device-header-top {
    display: flex;
    align-items: flex-start;
    gap: 0.625rem;
  }

  .device-heading {
    flex: 1;
    align-self: center;
    min-width: 0;
  }

  .virtual-label {
    color: var(--color-text-secondary);
    font-size: 0.8rem;
  }

  .device-header-status {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .device-card h3 {
    color: var(--color-accent);
    margin: 0;
    font-size: 1.3rem;
    transition: color 0.2s;
  }

  .device-title {
    font-weight: 600;
    word-break: break-word;
  }

  .device-title a {
    color: inherit;
    text-decoration: none;
  }

  .details-button {
    text-decoration: none;
    color: white;
    background: var(--color-secondary);
    padding: 0.35rem 0.9rem;
    border-radius: 999px;
    font-size: 0.85rem;
    font-weight: 600;
    transition: background 0.2s;
  }

  .details-button:hover {
    background: var(--color-secondary-hover);
  }

  .remove-icon-button {
    background: none;
    border: none;
    color: var(--color-text-dim);
    font-size: 1.1rem;
    cursor: pointer;
    padding: 0.25rem 0.5rem;
    border-radius: 4px;
    transition: all 0.2s;
    margin: 0;
    margin-left: 0.5rem;
    line-height: 1;
    font-weight: normal;
  }

  .remove-icon-button:hover {
    color: var(--color-danger);
    background: var(--color-danger-bg);
    transform: none;
    box-shadow: none;
  }

  .device-title:hover {
    color: var(--color-accent-hover);
  }

  .device-info p {
    margin: 0.5rem 0;
    color: var(--color-text-secondary);
  }

  button {
    background: var(--color-accent);
    color: white;
    border: none;
    border-radius: 6px;
    padding: 0.6rem 1.2rem;
    font-size: 0.95rem;
    font-weight: 500;
    cursor: pointer;
    margin-top: 1rem;
    transition: all 0.2s;
  }

  button:hover:not(:disabled) {
    background: var(--color-accent-hover);
    transform: translateY(-1px);
    box-shadow: 0 2px 8px var(--color-accent-focus);
  }

  button:active:not(:disabled) {
    transform: translateY(0);
  }

  button:disabled {
    background: var(--color-btn-disabled);
    cursor: not-allowed;
    opacity: 0.6;
  }

  .effect-info {
    background: var(--color-bg-subtle);
    border-radius: 6px;
    padding: 0.75rem 1rem;
    margin-top: 0.5rem;
  }

  .effect-info h4 {
    margin: 0 0 0.5rem 0;
    color: var(--color-accent);
    font-size: 1rem;
  }

  .effect-info p {
    margin: 0.25rem 0;
    font-size: 0.9rem;
  }
</style>
