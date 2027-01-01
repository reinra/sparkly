<script lang="ts">
  import type { DevicePreviewLayout } from '@sparkly/common';
  import { useI18n } from '$lib/i18n/i18n.svelte';
  import { backendClient } from '../FrontendApiClient';
  import DevicePreviewCanvas from './DevicePreviewCanvas.svelte';

  let { deviceId, available }: { deviceId: string; available: boolean } = $props();

  const { t } = useI18n();
  let target = $derived(available ? deviceId : undefined);
  let layout = $state.raw<DevicePreviewLayout>();
  let loading = $state(false);
  let hasWiring = $derived(
    layout && (!('stringLengths' in layout) || layout.stringLengths.length > 0 || Boolean(layout.curtainDropLength))
  );

  $effect(() => {
    if (!target) {
      loading = false;
      return;
    }
    const query = { device_id: target };
    const request = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    loading = true;

    async function loadLayout(canRetry: boolean) {
      try {
        const { status, body } = await backendClient.getDevicePreviewLayout({
          query,
          fetchOptions: { signal: request.signal },
        });
        if (request.signal.aborted) return;
        if (status === 200 && body.layout) {
          layout = body.layout;
          loading = false;
          return;
        }
      } catch {
        if (request.signal.aborted) return;
      }
      if (canRetry) retry = setTimeout(() => void loadLayout(false), 1000);
      else loading = false;
    }

    void loadLayout(true);
    return () => {
      request.abort();
      clearTimeout(retry);
    };
  });
</script>

<div class="layout-thumbnail" aria-busy={loading}>
  {#if layout}
    <DevicePreviewCanvas
      frame=""
      displayMode="2d-mapping"
      layout={{ ...layout, aspect_ratio: layout.originalAspectRatio ?? layout.aspect_ratio }}
      lineView={hasWiring ? 'wiring' : 'hidden'}
      wiringOnly
      fitViewport
      label={t(hasWiring ? 'devicePreview.wiringDescription' : 'devicePreview.actualLayout')}
    />
  {:else if !loading}
    <p>{t('devicePreview.layoutUnavailable')}</p>
  {/if}
</div>

<style>
  .layout-thumbnail {
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    width: 100%;
    aspect-ratio: 1;
    padding: 0.375rem;
    box-sizing: border-box;
    background: var(--color-bg-inset);
    border: 1px solid var(--color-border-subtle);
    border-radius: 0.375rem;
  }

  p {
    align-self: center;
    margin: 0;
    color: var(--color-text-secondary);
    text-align: center;
    font-size: 0.8rem;
    overflow-wrap: anywhere;
  }
</style>
