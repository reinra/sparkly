<script lang="ts">
  import { goto } from '$app/navigation';
  import { SvelteSet } from 'svelte/reactivity';
  import { useI18n } from '$lib/i18n/i18n.svelte';
  import { deviceErrorMessage } from '$lib/i18n/deviceErrors';
  import { backendClient } from '../FrontendApiClient';
  import { deviceStore } from '../stores/DeviceStore.svelte';
  import {
    CURTAIN_210,
    VIRTUAL_DEVICE_LED_COUNT,
    type DiscoveredDevice,
    type VirtualDeviceKind,
  } from '@sparkly/common';

  const i18n = useI18n();
  const { t } = i18n;

  interface Props {
    /** Reports whether any devices were added before closing. */
    onclose: (added: boolean) => void;
  }

  let { onclose }: Props = $props();
  const dialogId = $props.id();

  const DeviceTab = {
    Physical: 'physical',
    Virtual: 'virtual',
  } as const;
  type DeviceTab = (typeof DeviceTab)[keyof typeof DeviceTab];

  const tabs = [DeviceTab.Physical, DeviceTab.Virtual];
  let activeTab = $state<DeviceTab>(DeviceTab.Physical);

  const ledCountPresets = [60, 100, VIRTUAL_DEVICE_LED_COUNT.default, 250, 400, 500, 750];
  let virtualDeviceKind = $state<VirtualDeviceKind>('string');
  let selectedCount = $state<number | 'custom'>(VIRTUAL_DEVICE_LED_COUNT.default);
  let customCount = $state<number>();
  let creatingVirtualDevice = $state(false);
  let virtualDeviceError = $state('');
  const hasVirtualDevice = $derived(deviceStore.devices.some((device) => device.capabilities.virtualOutput));
  const canCreateVirtualDevice = $derived(deviceStore.initialLoadDone && !deviceStore.error && !hasVirtualDevice);

  // ── Discovery state ──
  let scanning = $state(true);
  let scanError = $state('');
  let discoveredDevices = $state<DiscoveredDevice[]>([]);

  // ── Add state ──
  const defaultIp = '192.168.0.';
  let ip = $state(defaultIp);
  let pendingAdd = $state<{ ip: string; manual: boolean } | null>(null);
  const addedIps = new SvelteSet<string>();
  const busy = $derived(!!pendingAdd || creatingVirtualDevice);
  const canAddManually = $derived(!busy && !!ip.trim() && ip.trim() !== defaultIp);
  let resultMessage = $state('');
  let resultSuccess = $state(false);

  // ── Start scanning on mount ──
  runDiscovery();

  async function runDiscovery() {
    scanning = true;
    scanError = '';
    discoveredDevices = [];

    try {
      const response = await backendClient.discoverDevices();
      if (response.status === 200) {
        discoveredDevices = response.body.devices;
      } else {
        scanError = t('addDeviceDialog.scanFailed');
      }
    } catch {
      scanError = t('addDeviceDialog.discoveryUnavailable');
    } finally {
      scanning = false;
    }
  }

  async function addDevice(deviceIp: string, manual: boolean) {
    if (busy) return;

    pendingAdd = { ip: deviceIp, manual };
    resultMessage = '';
    resultSuccess = false;

    try {
      const response = await backendClient.addDevice({
        body: { ip: deviceIp },
      });

      if (response.status === 200) {
        const body = response.body;
        if (body.success) {
          addedIps.add(deviceIp);
          if (manual) ip = defaultIp;
          resultSuccess = true;
          resultMessage = t('addDeviceDialog.connected', { name: body.deviceName });
        } else {
          resultMessage = deviceErrorMessage(i18n, body, 'addDeviceDialog.addFailed');
        }
      } else {
        const errorBody = response.body as { error: string };
        resultMessage = deviceErrorMessage(i18n, errorBody, 'addDeviceDialog.serverError');
      }
    } catch {
      resultMessage = manual ? t('addDeviceDialog.checkServer') : t('addDeviceDialog.connectionFailed');
    } finally {
      pendingAdd = null;
    }
  }

  function handleSubmit() {
    if (canAddManually) addDevice(ip.trim(), true);
  }

  function closeDialog() {
    if (!busy) onclose(addedIps.size > 0);
  }

  function selectTab(tab: DeviceTab) {
    if (!busy) activeTab = tab;
  }

  function handleTabKeydown(event: KeyboardEvent) {
    if (busy) return;

    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
        selectTab(activeTab === DeviceTab.Physical ? DeviceTab.Virtual : DeviceTab.Physical);
        break;
      case 'Home':
        selectTab(DeviceTab.Physical);
        break;
      case 'End':
        selectTab(DeviceTab.Virtual);
        break;
      default:
        return;
    }

    event.preventDefault();
    document.getElementById(`${dialogId}-tab-${activeTab}`)?.focus();
  }

  async function createVirtualDevice(event: SubmitEvent) {
    event.preventDefault();
    const ledCount = selectedCount === 'custom' ? customCount : selectedCount;
    if (busy || !canCreateVirtualDevice || (virtualDeviceKind === 'string' && ledCount === undefined)) return;

    creatingVirtualDevice = true;
    virtualDeviceError = '';
    try {
      const body =
        virtualDeviceKind === 'curtain'
          ? { kind: 'curtain' as const }
          : { kind: 'string' as const, led_count: ledCount };
      const result = await backendClient.tryVirtualDevice({ body });
      if (result.status === 200) {
        if (result.body.success) {
          await deviceStore.fetchDevice(result.body.deviceId);
          await goto(`/devices/${result.body.deviceId}`);
          onclose(addedIps.size > 0);
        } else {
          virtualDeviceError = deviceErrorMessage(i18n, result.body, 'devices.createFailed');
          await deviceStore.fetchAllDevices();
        }
      } else {
        virtualDeviceError = t('devices.createFailed');
      }
    } catch {
      virtualDeviceError = t('devices.createFailed');
    } finally {
      creatingVirtualDevice = false;
    }
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key === 'Escape') closeDialog();
  }}
/>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="overlay" onclick={closeDialog}>
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="dialog" onclick={(e) => e.stopPropagation()}>
    <h3 id={`${dialogId}-title`}>{t('addDeviceDialog.addDevice')}</h3>
    <button
      type="button"
      class="dialog-close"
      aria-label={t('addDeviceDialog.close')}
      title={t('addDeviceDialog.close')}
      onclick={closeDialog}
      disabled={busy}
    >
      <span aria-hidden="true">×</span>
    </button>

    <div class="tab-bar" role="tablist" aria-labelledby={`${dialogId}-title`}>
      {#each tabs as tab (tab)}
        <button
          type="button"
          role="tab"
          class="tab-button"
          id={`${dialogId}-tab-${tab}`}
          aria-controls={`${dialogId}-panel-${tab}`}
          aria-selected={activeTab === tab}
          aria-disabled={busy}
          tabindex={activeTab === tab ? 0 : -1}
          onclick={() => selectTab(tab)}
          onkeydown={handleTabKeydown}
        >
          {tab === DeviceTab.Physical ? t('addDeviceDialog.physicalDevice') : t('addDeviceDialog.virtualDevice')}
        </button>
      {/each}
    </div>

    <div
      role="tabpanel"
      id={`${dialogId}-panel-${DeviceTab.Physical}`}
      aria-labelledby={`${dialogId}-tab-${DeviceTab.Physical}`}
      hidden={activeTab !== DeviceTab.Physical}
      tabindex="0"
    >
      <!-- ── Discovery section ── -->
      <div class="section-label">{t('addDeviceDialog.devicesOnNetwork')}</div>

      {#if scanning}
        <div class="status-row">
          <span class="status-icon spinning">&#9881;</span>
          <span class="status-label">{t('addDeviceDialog.scanningNetwork')}</span>
        </div>
      {:else if scanError}
        <div class="result-message error">
          <span class="result-icon">&#10007;</span>
          {scanError}
        </div>
        <button class="rescan-button" onclick={runDiscovery} disabled={!!pendingAdd}
          >{t('addDeviceDialog.rescan')}</button
        >
      {:else if discoveredDevices.length === 0}
        <div class="empty-message">{t('addDeviceDialog.noDevicesFoundOnTheNetwork')}</div>
        <button class="rescan-button" onclick={runDiscovery} disabled={!!pendingAdd}
          >{t('addDeviceDialog.rescan')}</button
        >
      {:else}
        <div class="device-list">
          {#each discoveredDevices as device (device.ip)}
            {@const alreadyAdded = device.alreadyAdded || addedIps.has(device.ip)}
            <div class="device-row" class:already-added={alreadyAdded}>
              <div class="device-info">
                <span class="device-name">{device.deviceName}</span>
                <span class="device-details">
                  <span class="device-ip">{device.ip}</span>
                  {#if device.ledCount}
                    <span class="device-leds">{device.ledCount} {t('addDeviceDialog.leds')}</span>
                  {/if}
                </span>
              </div>
              {#if alreadyAdded}
                <span class="badge-added">{t('addDeviceDialog.added')}</span>
              {:else if pendingAdd?.ip === device.ip}
                <span class="status-icon spinning small">&#9881;</span>
              {:else}
                <button class="add-row-button" onclick={() => addDevice(device.ip, false)} disabled={!!pendingAdd}>
                  {t('addDeviceDialog.add')}
                </button>
              {/if}
            </div>
          {/each}
        </div>
        <button class="rescan-button" onclick={runDiscovery} disabled={!!pendingAdd}
          >{t('addDeviceDialog.rescan')}</button
        >
      {/if}

      <!-- ── Divider ── -->
      <div class="divider">
        <span class="divider-text">{t('addDeviceDialog.orEnterIpManually')}</span>
      </div>

      <!-- ── Manual IP input ── -->
      <!-- svelte-ignore a11y_autofocus -->
      <input
        type="text"
        class="ip-input"
        bind:value={ip}
        onkeydown={(event) => {
          if (event.key === 'Enter') handleSubmit();
        }}
        disabled={!!pendingAdd}
        placeholder="192.168.0.100"
      />

      {#if resultMessage}
        <div class="result-message" class:success={resultSuccess} class:error={!resultSuccess}>
          <span class="result-icon">
            {#if resultSuccess}&#10003;{:else}&#10007;{/if}
          </span>
          {resultMessage}
        </div>
      {/if}

      {#if pendingAdd?.manual}
        <div class="status-row">
          <span class="status-icon spinning">&#9881;</span>
          <span class="status-label">{t('addDeviceDialog.connecting')}</span>
        </div>
      {/if}
    </div>

    <div
      role="tabpanel"
      id={`${dialogId}-panel-${DeviceTab.Virtual}`}
      aria-labelledby={`${dialogId}-tab-${DeviceTab.Virtual}`}
      hidden={activeTab !== DeviceTab.Virtual}
      tabindex="0"
    >
      {#if canCreateVirtualDevice || creatingVirtualDevice}
        <form id={`${dialogId}-virtual-form`} class="virtual-device-form" onsubmit={createVirtualDevice}>
          <label>
            {t('devices.virtualDeviceType')}
            <select bind:value={virtualDeviceKind} disabled={creatingVirtualDevice}>
              <option value="string">{t('devices.string')}</option>
              <option value="curtain">{t('devices.curtain')}</option>
            </select>
          </label>
          {#if virtualDeviceKind === 'curtain'}
            <p class="curtain-dimensions">
              {t('devices.curtainDimensions', {
                columns: CURTAIN_210.columns,
                rows: CURTAIN_210.rows,
                count: CURTAIN_210.ledCount,
              })}
            </p>
          {:else}
            <label>
              {t('devices.virtualDeviceLeds')}
              <select bind:value={selectedCount} disabled={creatingVirtualDevice}>
                {#each ledCountPresets as count (count)}
                  <option value={count}>{count}</option>
                {/each}
                <option value="custom">{t('devices.custom')}</option>
              </select>
            </label>
            {#if selectedCount === 'custom'}
              <label>
                {t('devices.customLedCount')}
                <input
                  type="number"
                  min={VIRTUAL_DEVICE_LED_COUNT.min}
                  max={VIRTUAL_DEVICE_LED_COUNT.max}
                  step="1"
                  required
                  bind:value={customCount}
                  disabled={creatingVirtualDevice}
                />
              </label>
            {/if}
          {/if}
        </form>
      {:else if !virtualDeviceError}
        <p class="empty-message">
          {hasVirtualDevice
            ? t('deviceError.virtualDeviceExists')
            : deviceStore.error
              ? t('devices.loadFailed')
              : t('devices.loadingDevices')}
        </p>
      {/if}
      {#if virtualDeviceError}
        <div class="result-message error" role="alert">{virtualDeviceError}</div>
      {/if}
    </div>

    <div class="button-row">
      <button class="cancel-button" onclick={closeDialog} disabled={busy}>
        {addedIps.size ? t('addDeviceDialog.close') : t('addDeviceDialog.cancel')}
      </button>
      {#if activeTab === DeviceTab.Physical}
        <button class="action-button" onclick={handleSubmit} disabled={!canAddManually}>
          {pendingAdd?.manual ? t('addDeviceDialog.connecting') : t('addDeviceDialog.addManually')}
        </button>
      {:else if canCreateVirtualDevice || creatingVirtualDevice}
        <button class="action-button" type="submit" form={`${dialogId}-virtual-form`} disabled={busy}>
          {creatingVirtualDevice ? t('devices.creating') : t('devices.create')}
        </button>
      {/if}
    </div>
  </div>
</div>

<style>
  .overlay {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: var(--color-overlay);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
    animation: fadeIn 0.15s ease-out;
  }

  @keyframes fadeIn {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  .dialog {
    position: relative;
    background: var(--color-bg-card);
    border-radius: 12px;
    padding: 2rem;
    box-sizing: border-box;
    width: min(564px, calc(100vw - 1rem));
    max-height: 80vh;
    overflow-y: auto;
    box-shadow: var(--shadow-dialog);
    animation: slideUp 0.2s ease-out;
  }

  @keyframes slideUp {
    from {
      transform: translateY(20px);
      opacity: 0;
    }
    to {
      transform: translateY(0);
      opacity: 1;
    }
  }

  h3 {
    margin: 0 2rem 0.75rem 0;
    color: var(--color-accent);
    font-size: 1.3rem;
  }

  .dialog-close {
    position: absolute;
    top: 1rem;
    right: 1rem;
    display: grid;
    place-items: center;
    width: 2.5rem;
    height: 2.5rem;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--color-text-secondary);
    font: inherit;
    font-size: 1.65rem;
    line-height: 1;
    cursor: pointer;
  }

  .dialog-close:hover:not(:disabled) {
    background: var(--color-bg-card-hover);
    color: var(--color-text-primary);
  }

  .dialog-close:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .tab-bar {
    display: flex;
    margin-bottom: 1rem;
    border-bottom: 1px solid var(--color-border-light);
  }

  .tab-button {
    flex: 1;
    padding: 0.6rem 0.4rem;
    border: 0;
    border-bottom: 2px solid transparent;
    background: var(--color-tab-bg);
    color: var(--color-tab-text);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .tab-button:hover:not([aria-disabled='true']) {
    background: var(--color-tab-bg-hover);
  }

  .tab-button[aria-selected='true'] {
    border-bottom-color: var(--color-accent);
    color: var(--color-text-primary);
  }

  .tab-button[aria-disabled='true'] {
    cursor: default;
  }

  .virtual-device-form {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
    gap: 0.75rem;
  }

  .virtual-device-form label {
    display: grid;
    gap: 0.25rem;
  }

  .virtual-device-form input,
  .virtual-device-form select {
    box-sizing: border-box;
    width: 100%;
    min-height: 2.7rem;
    padding: 0.5rem;
    border: 1px solid var(--color-border);
    border-radius: 4px;
    background: var(--color-bg-input);
    color: var(--color-text-primary);
    font: inherit;
  }

  .curtain-dimensions {
    align-self: end;
    margin: 0 0 0.5rem;
    color: var(--color-text-secondary);
  }

  /* ── Discovery section ── */

  .section-label {
    font-size: 0.85rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-text-muted);
    margin-bottom: 0.5rem;
  }

  .device-list {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    margin-bottom: 0.5rem;
  }

  .device-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.6rem 0.75rem;
    border: 1px solid var(--color-border-lighter);
    border-radius: 8px;
    background: var(--color-bg-card-hover);
    transition: background 0.15s;
  }

  .device-row:not(.already-added):hover {
    background: var(--color-accent-bg-hover);
    border-color: var(--color-accent);
  }

  .device-row.already-added {
    opacity: 0.6;
  }

  .device-info {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }

  .device-name {
    font-weight: 600;
    font-size: 0.95rem;
    color: var(--color-text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .device-details {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }

  .device-ip {
    font-size: 0.8rem;
    color: var(--color-text-dim);
    font-family: monospace;
  }

  .device-leds {
    font-size: 0.75rem;
    color: var(--color-text-muted);
    padding: 0.1rem 0.4rem;
    background: var(--color-badge-leds-bg);
    border-radius: 4px;
  }

  .badge-added {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--color-success);
    padding: 0.2rem 0.6rem;
    border: 1px solid var(--color-success-border);
    border-radius: 12px;
    background: var(--color-success-bg);
    white-space: nowrap;
  }

  .add-row-button {
    background: var(--color-accent);
    color: white;
    border: none;
    border-radius: 6px;
    padding: 0.3rem 1rem;
    font-size: 0.85rem;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.15s;
    white-space: nowrap;
  }

  .add-row-button:hover:not(:disabled) {
    background: var(--color-accent-hover);
    transform: translateY(-1px);
    box-shadow: 0 2px 6px var(--color-accent-focus);
  }

  .add-row-button:disabled {
    background: var(--color-btn-disabled);
    cursor: not-allowed;
  }

  .rescan-button {
    background: none;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    padding: 0.35rem 1rem;
    font-size: 0.85rem;
    color: var(--color-text-secondary);
    cursor: pointer;
    transition: all 0.15s;
    margin-top: 0.25rem;
  }

  .rescan-button:hover:not(:disabled) {
    border-color: var(--color-accent);
    color: var(--color-accent);
  }

  .rescan-button:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .empty-message {
    color: var(--color-text-dim);
    font-size: 0.9rem;
    padding: 0.75rem 0;
  }

  /* ── Divider ── */

  .divider {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin: 1.25rem 0;
  }

  .divider::before,
  .divider::after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--color-border-light);
  }

  .divider-text {
    font-size: 0.8rem;
    color: var(--color-text-faint);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }

  /* ── Form elements ── */

  .ip-input {
    width: 100%;
    padding: 0.75rem 1rem;
    font-size: 1.1rem;
    border: 2px solid var(--color-border-input);
    border-radius: 8px;
    outline: none;
    transition: border-color 0.2s;
    box-sizing: border-box;
    font-family: monospace;
    background: var(--color-bg-input);
    color: var(--color-text-primary);
  }

  .ip-input:focus {
    border-color: var(--color-accent);
  }

  .ip-input:disabled {
    background: var(--color-bg-inset);
    color: var(--color-text-dim);
  }

  .result-message {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.75rem 1rem;
    border-radius: 6px;
    font-size: 0.95rem;
    margin-top: 1rem;
  }

  .result-message.success {
    background: var(--color-success-bg);
    color: var(--color-success-dark);
    border: 1px solid var(--color-success-border);
  }

  .result-message.error {
    background: var(--color-danger-bg);
    color: var(--color-danger-text);
    border: 1px solid var(--color-danger-border);
  }

  .result-icon {
    font-size: 1.2rem;
    font-weight: bold;
  }

  .status-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-top: 1rem;
    font-size: 1.05rem;
  }

  .status-icon {
    font-size: 1.4rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
  }

  .status-icon.spinning {
    animation: spin 1.5s linear infinite;
    color: var(--color-accent);
  }

  .status-icon.spinning.small {
    font-size: 1rem;
    width: 1.5rem;
    height: 1.5rem;
  }

  @keyframes spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }

  .status-label {
    color: var(--color-text-primary);
    font-weight: 500;
  }

  .button-row {
    display: flex;
    gap: 0.75rem;
    margin-top: 1.5rem;
  }

  .cancel-button {
    flex: 1;
    background: var(--color-btn-neutral);
    color: var(--color-btn-neutral-text);
    border: none;
    border-radius: 6px;
    padding: 0.6rem 1.5rem;
    font-size: 1rem;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.2s;
  }

  .cancel-button:hover:not(:disabled) {
    background: var(--color-btn-neutral-hover);
  }

  .cancel-button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .action-button {
    flex: 1;
    background: var(--color-accent);
    color: white;
    border: none;
    border-radius: 6px;
    padding: 0.6rem 1.5rem;
    font-size: 1rem;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.2s;
  }

  .action-button:hover:not(:disabled) {
    background: var(--color-accent-hover);
    transform: translateY(-1px);
    box-shadow: 0 2px 8px var(--color-accent-focus);
  }

  .action-button:active:not(:disabled) {
    transform: translateY(0);
  }

  .action-button:disabled {
    background: var(--color-btn-disabled);
    cursor: not-allowed;
    opacity: 0.6;
  }
</style>
