<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';
  import { onMount } from 'svelte';

  import DeviceCard from '../../components/DeviceCard.svelte';
  import AddDeviceDialog from '../../components/AddDeviceDialog.svelte';
  import { deviceStore } from '../../stores/DeviceStore.svelte';

  const i18n = useI18n();
  const { t } = i18n;

  let showAddDialog = $state(false);

  onMount(deviceStore.watchOverview);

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
</script>

<div class="devices-page">
  <header>
    <h2>{t('devices.devices')}</h2>
    <div class="actions">
      <button
        type="button"
        class="refresh-button"
        aria-label={t('devices.refreshDevices')}
        title={t('devices.refreshDevices')}
        onclick={() => deviceStore.fetchAllDevices()}
        disabled={deviceStore.loading}
      >
        <svg
          width="20"
          height="20"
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
      <button class="add-button" onclick={() => (showAddDialog = true)}>{t('devices.addDevice')}</button>
    </div>
  </header>

  {#if deviceStore.loading}
    <p class="loading">{t('devices.loadingDevices')}</p>
  {:else if deviceStore.error}
    <p class="error">{t('devices.loadFailed')}</p>
  {:else if deviceStore.devices.length > 0}
    <div class="devices-grid">
      {#each deviceStore.devices as device (device.id)}
        <DeviceCard {device} />
      {/each}
    </div>
  {:else}
    <p class="no-devices">{t('devices.noDevicesConfigured')}</p>
  {/if}
</div>

{#if showAddDialog}
  <AddDeviceDialog onclose={handleAddDialogClose} />
{/if}

<style>
  .devices-page {
    max-width: 1200px;
    margin-inline: auto;
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-bottom: 1.25rem;
  }

  h2 {
    color: var(--color-text-heading);
    font-size: 2rem;
    margin: 0;
  }

  .devices-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 17.5rem), 1fr));
    gap: 1rem;
    margin-bottom: 2rem;
  }

  .actions {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  button {
    background: var(--color-bg-card);
    color: var(--color-text-primary);
    border: 1px solid var(--color-border);
    padding: 0.6rem 0.85rem;
    min-height: 2.75rem;
    border-radius: 0.5rem;
    cursor: pointer;
    font-size: 1rem;
    transition: background 0.2s;
  }

  button:hover:not(:disabled) {
    background: var(--color-bg-muted);
  }

  button:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .refresh-button {
    display: grid;
    place-items: center;
    min-width: 2.75rem;
    padding: 0;
  }

  .add-button {
    background: var(--color-accent-bg);
    border-color: var(--color-accent);
    font-weight: 600;
  }

  .add-button:hover {
    background: var(--color-accent-bg-hover);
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
