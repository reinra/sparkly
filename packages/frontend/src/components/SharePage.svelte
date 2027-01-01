<script lang="ts">
  import { base } from '$app/paths';
  import { useI18n } from '$lib/i18n/i18n.svelte';
  import { isLoopbackHostname, SHARE_ADDRESS_PATH, ShareServerMode, type ShareAddresses } from '@sparkly/common';
  import qrcode from 'qrcode-generator';

  const { t } = useI18n();
  const titleId = $props.id();
  let dialog: HTMLDialogElement;
  let request: AbortController | undefined;
  let originalUrl = $state<URL>();
  let server = $state<ShareAddresses>();
  let failed = $state(false);
  let selectedAddress = $state('');
  let needsAddress = $derived(originalUrl !== undefined && isLoopbackHostname(originalUrl.hostname));
  let shareUrl = $derived.by(() => {
    if (!originalUrl || !server || server.loopbackOnly) return '';
    if (!needsAddress) return originalUrl.href;
    if (!selectedAddress) return '';
    const url = new URL(originalUrl);
    url.hostname = selectedAddress;
    return url.href;
  });
  let qrImage = $derived.by(() => {
    if (!shareUrl) return '';
    try {
      const code = qrcode(0, 'M');
      code.addData(shareUrl);
      code.make();
      const svg = code.createSvgTag({ scalable: true });
      return `data:image/svg+xml,${encodeURIComponent(svg)}`;
    } catch {
      return '';
    }
  });

  async function openDialog() {
    request?.abort();
    request = new AbortController();
    const { signal } = request;
    originalUrl = new URL(window.location.href);
    server = undefined;
    failed = false;
    selectedAddress = '';
    dialog.showModal();

    try {
      const response = await fetch(base + SHARE_ADDRESS_PATH, { signal });
      if (!response.ok) throw new Error('Share addresses could not be loaded');
      const result: ShareAddresses = await response.json();
      if (signal.aborted) return;
      selectedAddress = result.addresses[0] ?? '';
      server = result;
    } catch {
      if (!signal.aborted) failed = true;
    }
  }
</script>

<button
  type="button"
  class="share-button"
  title={t('sharePage.title')}
  aria-label={t('sharePage.title')}
  aria-haspopup="dialog"
  onclick={openDialog}
>
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
    <path d="M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h3v3h4v4h-7v-4 M21 14v1" />
    <path d="M6 6h1 M17 6h1 M6 17h1" />
  </svg>
</button>

<dialog bind:this={dialog} aria-labelledby={titleId}>
  <h2 id={titleId}>{t('sharePage.title')}</h2>
  <div class="content" aria-live="polite">
    {#if failed}
      <p>{t('sharePage.loadFailed')}</p>
    {:else if !server}
      <p>{t('sharePage.loading')}</p>
    {:else if server.loopbackOnly}
      <p>{t('sharePage.loopbackOnly')}</p>
      {#if server.mode === ShareServerMode.Production}
        <p>{t('sharePage.productionBind')}</p>
        <code>SPARKLY_HOST=0.0.0.0</code>
      {:else if server.mode === ShareServerMode.Development}
        <p>{t('sharePage.developmentBind')}</p>
        <code>startDevLan.cmd</code>
      {:else}
        <p>{t('sharePage.viteBackend')}</p>
        <code>npm run dev:backend</code>
        <p>{t('sharePage.viteBind')}</p>
        <code>npm run preview --workspace=@sparkly/frontend -- --host 0.0.0.0</code>
      {/if}
    {:else if needsAddress && server.addresses.length === 0}
      <p>{t('sharePage.noAddress')}</p>
    {:else}
      {#if needsAddress && server.addresses.length > 1}
        <div class="address-picker">
          <label for={`${titleId}-address`}>{t('sharePage.address')}</label>
          <select
            id={`${titleId}-address`}
            value={selectedAddress}
            onchange={(event) => (selectedAddress = event.currentTarget.value)}
          >
            {#each server.addresses as address (address)}
              <option value={address}>{address}</option>
            {/each}
          </select>
        </div>
      {/if}
      {#if qrImage}
        <img src={qrImage} alt={t('sharePage.qrAlt')} width="256" height="256" />
      {:else}
        <p>{t('sharePage.qrFailed')}</p>
      {/if}
      <a href={shareUrl}>{shareUrl}</a>
    {/if}
  </div>
  <form method="dialog">
    <button class="close-button">{t('sharePage.close')}</button>
  </form>
</dialog>

<style>
  .share-button {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.4rem;
    border: 1px solid rgba(255, 255, 255, 0.3);
    border-radius: 6px;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }

  .share-button:hover {
    background: rgba(255, 255, 255, 0.15);
  }

  dialog {
    box-sizing: border-box;
    width: min(420px, calc(100% - 2rem));
    padding: 1.5rem;
    border: 0;
    border-radius: 12px;
    background: var(--color-bg-card);
    color: var(--color-text-primary);
    box-shadow: var(--shadow-dialog);
  }

  dialog::backdrop {
    background: var(--color-overlay);
  }

  h2 {
    margin: 0 0 1rem;
    font-size: 1.25rem;
  }

  .content {
    display: grid;
    gap: 0.75rem;
    overflow-wrap: anywhere;
  }

  p {
    margin: 0;
  }

  .address-picker {
    display: grid;
    gap: 0.35rem;
  }

  select {
    padding: 0.4rem;
    background: var(--color-bg-card);
    color: inherit;
  }

  img {
    display: block;
    width: min(100%, 256px);
    height: auto;
    justify-self: center;
  }

  form {
    margin-top: 1rem;
    display: flex;
    justify-content: flex-end;
  }

  .close-button {
    padding: 0.5rem 1rem;
    border: 0;
    border-radius: 6px;
    background: var(--color-btn-neutral);
    color: var(--color-btn-neutral-text);
    cursor: pointer;
  }

  .close-button:hover {
    background: var(--color-btn-neutral-hover);
  }
</style>
