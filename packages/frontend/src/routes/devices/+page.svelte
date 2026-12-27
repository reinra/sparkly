<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';
  import { deviceErrorMessage } from '$lib/i18n/deviceErrors';

  import DeviceCard from '../../components/DeviceCard.svelte';
  import AddDeviceDialog from '../../components/AddDeviceDialog.svelte';
  import RemoveDeviceDialog from '../../components/RemoveDeviceDialog.svelte';
  import { CURTAIN_210, VIRTUAL_DEVICE_LED_COUNT, type VirtualDeviceKind } from '@sparkly/common';
  import { deviceStore } from '../../stores/DeviceStore.svelte';
  import { backendClient } from '../../FrontendApiClient';
  import { goto } from '$app/navigation';

  const i18n = useI18n();
  const { t } = i18n;

  let showAddDialog = $state(false);
  const LED_COUNT_PRESETS = [60, 100, VIRTUAL_DEVICE_LED_COUNT.default, 250, 400, 500, 600, 750];
  let showRemoveVirtualDialog = $state(false);
  let creatingVirtualDevice = $state(false);
  let virtualDeviceError = $state('');
  let virtualDeviceKind = $state<VirtualDeviceKind>('string');
  let selectedCount = $state<number | 'custom'>(VIRTUAL_DEVICE_LED_COUNT.default);
  let customCount = $state<number>();
  let virtualDevice = $derived(deviceStore.devices.find((device) => device.capabilities.virtualOutput));

  async function createVirtualDevice(event: SubmitEvent) {
    event.preventDefault();
    const ledCount = selectedCount === 'custom' ? customCount : selectedCount;
    if (creatingVirtualDevice || (virtualDeviceKind === 'string' && ledCount === undefined)) return;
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

  $effect(() => {
    // Fetch devices on mount if not already loaded
    if (!deviceStore.initialLoadDone && !deviceStore.loading) {
      deviceStore.fetchAllDevices();
    }
  });

  function handleAddDialogClose(added: boolean) {
    showAddDialog = false;
    if (added) {
      deviceStore.fetchAllDevices();
    }
  }

  async function handleRemoveVirtualDialogClose(removed: boolean) {
    showRemoveVirtualDialog = false;
    if (!removed) return;
    virtualDeviceError = '';
    virtualDeviceKind = 'string';
    selectedCount = VIRTUAL_DEVICE_LED_COUNT.default;
    customCount = undefined;
    await deviceStore.fetchAllDevices();
  }
</script>

<div class="devices-page">
  <h2>{t('devices.devices')}</h2>

  {#if deviceStore.loading}
    <p class="loading">{t('devices.loadingDevices')}</p>
  {:else if deviceStore.error}
    <p class="error">{t('devices.loadFailed')}</p>
  {:else if deviceStore.devices.length > 0}
    <div class="devices-grid">
      {#each deviceStore.devices as device (device.id)}
        <DeviceCard {device} effects={deviceStore.effects} />
      {/each}
    </div>
  {:else}
    <p class="no-devices">{t('devices.noDevicesConfigured')}</p>
  {/if}

  {#if virtualDevice}
    <button class="remove-virtual-button" onclick={() => (showRemoveVirtualDialog = true)}
      >{t('devices.removeVirtualDevice')}</button
    >
  {:else if deviceStore.initialLoadDone && !deviceStore.error}
    <form class="virtual-device-form" onsubmit={createVirtualDevice}>
      <label>
        {t('devices.virtualDeviceType')}
        <select bind:value={virtualDeviceKind} disabled={creatingVirtualDevice}>
          <option value="string">{t('devices.string')}</option>
          <option value="curtain">{t('devices.curtain')}</option>
        </select>
      </label>
      {#if virtualDeviceKind === 'curtain'}
        <span
          >{t('devices.curtainDimensions', {
            columns: CURTAIN_210.columns,
            rows: CURTAIN_210.rows,
            count: CURTAIN_210.ledCount,
          })}</span
        >
      {:else}
        <label>
          {t('devices.virtualDeviceLeds')}
          <select bind:value={selectedCount} disabled={creatingVirtualDevice}>
            {#each LED_COUNT_PRESETS as count (count)}
              <option value={count}>{count}</option>
            {/each}
            <option value="custom">{t('devices.custom')}</option>
          </select>
        </label>
      {/if}
      {#if virtualDeviceKind === 'string' && selectedCount === 'custom'}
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
      <button type="submit" disabled={creatingVirtualDevice}>
        {creatingVirtualDevice ? t('devices.creating') : t('devices.create')}
      </button>
    </form>
  {/if}
  <div class="actions">
    <button onclick={() => deviceStore.fetchAllDevices()} disabled={deviceStore.loading}>
      {t('devices.refreshDevices')}
    </button>
    <button class="add-button" onclick={() => (showAddDialog = true)}> {t('devices.addDevice')} </button>
  </div>
  {#if virtualDeviceError}
    <p class="error" role="alert">{virtualDeviceError}</p>
  {/if}
</div>

{#if showAddDialog}
  <AddDeviceDialog onclose={handleAddDialogClose} />
{/if}

{#if showRemoveVirtualDialog && virtualDevice}
  <RemoveDeviceDialog
    deviceId={virtualDevice.id}
    deviceAlias={virtualDevice.alias}
    onclose={handleRemoveVirtualDialogClose}
  />
{/if}

<style>
  .devices-page {
    max-width: 1200px;
  }

  h2 {
    color: var(--color-text-heading);
    font-size: 2rem;
    margin-bottom: 2rem;
  }

  .devices-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    gap: 1.5rem;
    margin-bottom: 2rem;
  }

  .actions {
    display: flex;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .virtual-device-form {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 0.75rem;
    margin-bottom: 1rem;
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
    font: inherit;
  }

  button {
    background: var(--color-accent);
    color: white;
    border: none;
    padding: 0.75rem 1.5rem;
    border-radius: 4px;
    cursor: pointer;
    font-size: 1rem;
    transition: background 0.2s;
  }

  button:hover:not(:disabled) {
    background: var(--color-accent-hover);
  }

  button:disabled {
    background: var(--color-btn-disabled);
    cursor: not-allowed;
  }

  .add-button {
    background: var(--color-secondary);
  }

  .add-button:hover {
    background: var(--color-secondary-hover);
  }

  .remove-virtual-button {
    margin-bottom: 1rem;
    background: var(--color-danger);
  }

  .remove-virtual-button:hover:not(:disabled) {
    background: var(--color-danger-dark);
  }

  .loading {
    color: var(--color-text-secondary);
    font-style: italic;
    padding: 2rem;
    text-align: center;
  }

  .error {
    color: var(--color-danger-text);
    background: var(--color-danger-bg);
    padding: 1rem;
    border-radius: 4px;
    margin: 1rem 0;
  }

  .no-devices {
    color: var(--color-text-secondary);
    padding: 2rem;
    text-align: center;
    background: var(--color-bg-card);
    border-radius: 8px;
    box-shadow: var(--shadow-card);
  }
</style>
