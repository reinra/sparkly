<script lang="ts">
  import { page } from '$app/state';
  import { useI18n } from '$lib/i18n/i18n.svelte';
  import type { SavedEffectsResponse } from '@sparkly/common';
  import { backendClient } from '../../../../FrontendApiClient';
  import DeleteSavedEffectsDialog from '../../../../components/DeleteSavedEffectsDialog.svelte';
  import { deviceStore } from '../../../../stores/DeviceStore.svelte';
  import type { TranslationKey } from '$lib/i18n/translations.generated';
  import { formatBytes } from '../../../../utils/FormatBytes';
  import { formatMovieDuration } from '../../../../utils/MovieDuration';

  const { t } = useI18n();

  let deviceId = $derived(page.params.id ?? '');
  let device = $derived(deviceStore.getDevice(deviceId));
  let library = $state<SavedEffectsResponse | null>(null);
  let loading = $state(true);
  let deleting = $state(false);
  let starting = $state(false);
  let message = $state<TranslationKey | null>(null);
  /** The deletion waiting for confirmation. */
  let pending = $state<'newest' | 'all' | null>(null);

  let effects = $derived(library?.effects ?? []);
  let busy = $derived(loading || deleting || starting);
  let pendingNames = $derived(
    pending === null ? [] : effects.slice(pending === 'all' ? 0 : -1).map((effect) => effect.name)
  );

  async function load(id: string) {
    loading = true;
    try {
      const response = await backendClient.getSavedEffects({ query: { device_id: id } });
      if (id !== deviceId) return;
      if (response.status !== 200) throw response.body;
      library = response.body;
    } catch (error) {
      console.error(error);
      if (id !== deviceId) return;
      library = null;
      message = 'savedEffects.loadFailed';
    }
    loading = false;
  }

  async function deleteEffects() {
    if (pending === null || deleting) return;
    const id = deviceId;
    const target = pending;
    pending = null;
    deleting = true;
    message = null;
    try {
      const response = await backendClient.deleteSavedEffects({
        body: { device_id: id, unique_ids: effects.map((effect) => effect.unique_id), target },
      });
      if (response.status !== 200) throw response.body;
      if (response.body.result === 'changed') message = 'savedEffects.changed';
      if (response.body.result === 'busy') message = 'savedEffects.busy';
    } catch (error) {
      console.error(error);
      message = 'savedEffects.deleteFailed';
    }
    // The list and the device mode may have changed, also when deleting failed.
    await Promise.all([load(id), deviceStore.fetchAllDevices()]);
    deleting = false;
  }

  async function play(uniqueId: string) {
    if (busy) return;
    const id = deviceId;
    starting = true;
    message = null;
    try {
      const response = await backendClient.playSavedEffect({ body: { device_id: id, unique_id: uniqueId } });
      if (response.status !== 200) throw response.body;
      if (response.body.result === 'changed') message = 'savedEffects.changed';
      if (response.body.result === 'busy') message = 'savedEffects.busy';
    } catch (error) {
      console.error(error);
      message = 'savedEffects.playFailed';
    }
    await Promise.all([load(id), deviceStore.fetchAllDevices()]);
    starting = false;
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key !== 'Delete' || !event.shiftKey || event.repeat) return;
    if (busy || pending !== null || !effects.length) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    event.preventDefault();
    pending = 'all';
  }

  function refresh() {
    message = null;
    void load(deviceId);
  }

  // The page may be opened directly, before any other page has loaded the devices.
  $effect(() => {
    if (!deviceStore.initialLoadDone && !deviceStore.loading) void deviceStore.fetchAllDevices();
  });

  $effect(() => {
    library = null;
    message = null;
    pending = null;
    void load(deviceId);
  });
</script>

<svelte:window onkeydown={handleKeydown} />

<div class="saved-effects">
  <a class="back-link" href="/devices/{encodeURIComponent(deviceId)}">{t('savedEffects.back')}</a>
  <h2>{t('savedEffects.title')}{device ? `: ${device.alias}` : ''}</h2>

  {#if message}
    <p class="message" role="alert">{t(message)}</p>
  {/if}

  {#if deleting}
    <p class="status">{t('savedEffects.deleting')}</p>
  {:else if loading && !starting}
    <p class="status">{t('savedEffects.loading')}</p>
  {/if}

  {#if library && !library.supported}
    <p class="status">{t('savedEffects.unsupported')}</p>
  {:else if library}
    <p class="status">
      {library.movieSlots
        ? t('savedEffects.movieSlots', library.movieSlots)
        : t('savedEffects.count', { count: effects.length })}
      <br />
      {t('savedEffects.memory', {
        total: formatBytes(library.maxFrames * library.bytesPerFrame),
        used: formatBytes((library.maxFrames - library.availableFrames) * library.bytesPerFrame),
        free: formatBytes(library.availableFrames * library.bytesPerFrame),
      })}
      <br />
      {t('savedEffects.capacity', {
        available: library.availableFrames,
        total: library.maxFrames,
        percent: library.maxFrames ? Math.round((library.availableFrames / library.maxFrames) * 100) : 0,
      })}
    </p>
    <div class="toolbar">
      <button onclick={refresh} disabled={busy}>{t('savedEffects.refresh')}</button>
      <button
        class="danger"
        onclick={() => (pending = 'all')}
        disabled={busy || !effects.length}
        aria-keyshortcuts="Shift+Delete"
      >
        {t('savedEffects.deleteAll')} <kbd>Shift+Delete</kbd>
      </button>
    </div>

    {#if effects.length}
      <p class="hint">{t('savedEffects.orderHint')}</p>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col" aria-label={t('savedEffects.play')}></th>
              <th scope="col">{t('savedEffects.name')}</th>
              <th scope="col" class="numeric">{t('savedEffects.duration')}</th>
              <th scope="col" class="numeric">{t('savedEffects.frames')}</th>
              <th scope="col" class="numeric">FPS</th>
              <th scope="col" class="numeric">{t('savedEffects.size')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {#each effects as effect, index (effect.unique_id)}
              <tr>
                <td>{index + 1}</td>
                <td class="play-cell">
                  <button
                    class="play"
                    onclick={() => play(effect.unique_id)}
                    disabled={busy || effect.playing}
                    title={t('savedEffects.play')}
                    aria-label={`${t('savedEffects.play')}: ${effect.name}`}
                  >
                    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                      <path d="M7 4v16l13-8z" fill="currentColor" />
                    </svg>
                  </button>
                </td>
                <td>
                  {effect.name}
                  {#if effect.playing}<span class="badge">{t('savedEffects.playing')}</span>{/if}
                  {#if effect.inPlaylist}<span class="badge">{t('savedEffects.inPlaylist')}</span>{/if}
                </td>
                <td class="numeric">
                  {effect.fps > 0 ? formatMovieDuration(effect.frames_number, effect.fps) : '—'}
                </td>
                <td class="numeric">{effect.frames_number}</td>
                <td class="numeric">{effect.fps}</td>
                <td class="numeric">{formatBytes(effect.bytes)}</td>
                <td class="numeric">
                  {#if index === effects.length - 1}
                    <button class="danger" onclick={() => (pending = 'newest')} disabled={busy}>
                      {t('savedEffects.delete')}
                    </button>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else}
      <p class="status">{t('savedEffects.empty')}</p>
    {/if}
  {/if}
</div>

{#if pending !== null}
  <DeleteSavedEffectsDialog
    names={pendingNames}
    all={pending === 'all'}
    onconfirm={deleteEffects}
    oncancel={() => (pending = null)}
  />
{/if}

<style>
  .saved-effects {
    max-width: 900px;
    padding: 1rem 2rem;
    color: var(--color-text-primary);
  }

  h2 {
    color: var(--color-text-heading);
  }

  .back-link {
    color: var(--color-accent);
    text-decoration: none;
    font-weight: 500;
  }

  .status,
  .hint {
    color: var(--color-text-secondary);
  }

  .message {
    padding: 0.75rem 1rem;
    border-radius: 6px;
    background: var(--color-danger-bg);
    color: var(--color-danger-text);
    border: 1px solid var(--color-danger-border);
  }

  .toolbar {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
  }

  button {
    background: var(--color-btn-neutral);
    color: var(--color-btn-neutral-text);
    border: none;
    border-radius: 6px;
    padding: 0.4rem 0.9rem;
    font-weight: 600;
    cursor: pointer;
  }

  button.play {
    vertical-align: middle;
    line-height: 0;
    padding: 0.45rem 0.7rem;
  }

  button.danger {
    background: var(--color-danger);
    color: white;
  }

  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  kbd {
    margin-left: 0.4rem;
    font-size: 0.8rem;
    opacity: 0.85;
  }

  .table-scroll {
    overflow-x: auto;
  }

  table {
    width: 100%;
    border-collapse: collapse;
  }

  th,
  td {
    border-bottom: 1px solid var(--color-border-subtle);
    padding: 0.5rem;
    text-align: left;
  }

  .play-cell {
    width: 1%;
  }

  .numeric {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .badge {
    margin-left: 0.4rem;
    padding: 0.1rem 0.45rem;
    border: 1px solid var(--color-accent);
    border-radius: 999px;
    color: var(--color-accent);
    font-size: 0.75rem;
  }
</style>
