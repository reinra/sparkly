<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { DeviceInfo } from '@sparkly/common';
  import { backendClient } from '../FrontendApiClient';
  import { deviceStore } from '../stores/DeviceStore.svelte';
  import { handleApiUpdate } from '../utils/ApiHelper';

  interface Props {
    device: DeviceInfo;
    updating: boolean;
    effectPicker?: Snippet;
  }

  let { device, updating = $bindable(), effectPicker }: Props = $props();
  let error = $state('');
  const statusLabels = {
    idle: 'Idle',
    streaming: 'Streaming here',
    paused: 'Paused here',
    movie: 'Playing movie',
  };

  async function setPlayback(enabled: boolean) {
    if (updating) return;
    const deviceId = device.id;
    updating = true;
    error = '';
    const success = await handleApiUpdate(() => backendClient.setPlayback({ body: { device_id: deviceId, enabled } }));
    if (success) await deviceStore.fetchDevice(deviceId);
    else error = 'Could not change Sparkly playback.';
    updating = false;
  }
</script>

<div class="playback-row" role="group" aria-label="Sparkly playback">
  <strong>Sparkly playback</strong>
  {#if effectPicker}
    {@render effectPicker()}
  {/if}
  <span role="status">{statusLabels[device.playback]}</span>
  {#if device.playback === 'paused'}
    <button
      type="button"
      class="primary"
      title="Resume output from this Sparkly instance"
      onclick={() => setPlayback(true)}
      disabled={updating || !deviceStore.isOnline(device)}>Resume</button
    >
  {:else}
    {#if device.playback === 'idle' && device.effect && deviceStore.isOnline(device)}
      <button
        type="button"
        class="primary"
        title="Stream the selected effect"
        onclick={() => setPlayback(true)}
        disabled={updating}
      >
        Play
      </button>
    {/if}
    <button
      type="button"
      title="Pause live output from this Sparkly instance"
      onclick={() => setPlayback(false)}
      disabled={updating}
    >
      Pause
    </button>
  {/if}
</div>
{#if error}
  <p role="alert">{error}</p>
{/if}

<style>
  .playback-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  button {
    border: 1px solid var(--color-accent);
    border-radius: 6px;
    background: var(--color-accent-bg);
    color: var(--color-text-primary);
    padding: 0.35rem 0.75rem;
    font: inherit;
    font-weight: 500;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: var(--color-accent-bg-hover);
    border-color: var(--color-accent-hover);
  }

  .primary {
    background: var(--color-accent);
    color: #1a0c08;
  }

  .primary:hover:not(:disabled) {
    background: var(--color-accent-hover);
  }

  button:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
