<script lang="ts">
  import { onMount } from 'svelte';
  import { useI18n } from '$lib/i18n/i18n.svelte';

  import { backendClient } from '../../../FrontendApiClient';
  import { handleApiUpdate } from '../../../utils/ApiHelper';
  import DeviceBufferViewer from '../../../components/DeviceBufferViewer.svelte';
  import DevicePlaybackControl from '../../../components/DevicePlaybackControl.svelte';
  import EffectParameters from '../../../components/EffectParameters.svelte';
  import SendMovieDialog from '../../../components/SendMovieDialog.svelte';
  import SavedEffectsLink from '../../../components/SavedEffectsLink.svelte';
  import OpenDevicePreviewLink from '../../../components/OpenDevicePreviewLink.svelte';
  import DeleteEffectDialog from '../../../components/DeleteEffectDialog.svelte';
  import RemoveDeviceDialog from '../../../components/RemoveDeviceDialog.svelte';
  import { deviceStore } from '../../../stores/DeviceStore.svelte';
  import EffectFilterPanel from '../../../components/EffectFilterPanel.svelte';
  import EffectTraits from '../../../components/EffectTraits.svelte';
  import {
    getEffectRequirement,
    isEffectAvailable,
    matchesEffectSelections,
    sortEffectsForDisplay,
    toggleEffectSelection,
    type EffectFilterKey,
    type EffectSelections,
  } from '../../../utils/EffectFilters';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { ParameterGroup } from '@sparkly/common';

  const i18n = useI18n();
  const { t } = i18n;
  const effectDetailsPreferenceKey = 'sparkly:effect-details-expanded';

  let deviceId = $derived(page.params.id);
  let device = $derived(deviceStore.getDevice(deviceId));
  let sortedCatalog = $derived(sortEffectsForDisplay(deviceStore.effects));
  let effects = $derived(sortedCatalog.filter((effect) => isEffectAvailable(effect, device?.capabilities)));
  let deviceModes = $derived(deviceStore.deviceModes.filter((mode) => device?.capabilities.modes.includes(mode.key)));
  let updating = $state(false);
  let reconnecting = $state(false);
  let selectedEffectIndex = $state(0);
  let effectElements: HTMLButtonElement[] = [];
  let effectSearchQuery = $state('');
  let normalizedEffectSearch = $derived(effectSearchQuery.trim().toLocaleLowerCase(i18n.locale));
  let effectSelections = $state<EffectSelections>({});
  let minSeconds = $state<number | undefined>(undefined);
  let maxSeconds = $state<number | undefined>(undefined);
  let showIncompatible = $state(false);
  let showMovieDialog = $state(false);
  let movieEffect = $state<{ id: string; name: string } | null>(null);
  let movieBusy = $state(false);
  let showRemoveDialog = $state(false);
  let showDeleteEffectDialog = $state(false);
  let effectDetailsExpanded = $state(false);
  let editingEffectName = $state(false);
  let editEffectNameValue = $state('');
  let effectNameEdited = $state(false);
  let renameTextarea: HTMLTextAreaElement | undefined = $state();
  let isOnline = $derived(deviceStore.isOnline(device));
  let isOffline = $derived(deviceStore.isOffline(device));
  let isConnecting = $derived(deviceStore.isConnecting(device));

  let deviceParams = $derived((device?.parameters || []).filter((p) => p.group === ParameterGroup.DEVICE));
  let effectParams = $derived((device?.parameters || []).filter((p) => p.group === ParameterGroup.EFFECT));

  let activeCatalogEffect = $derived(deviceStore.effects.find((effect) => effect.id === device?.effect?.id));
  let availableIndices = $derived(new Map(effects.map((effect, index) => [effect.id, index])));
  let catalogEntries = $derived(sortedCatalog.map((effect) => ({ effect, index: availableIndices.get(effect.id) })));
  let hasDurationFilter = $derived(minSeconds != null || maxSeconds != null);
  let filteredEntries = $derived(
    catalogEntries.filter(({ effect, index }) => {
      if (index == null && !showIncompatible) return false;
      if (!matchesEffectSelections(effect.classification, effectSelections)) return false;
      if (!effect.name.toLocaleLowerCase(i18n.locale).includes(normalizedEffectSearch)) return false;
      if (!hasDurationFilter) return true;
      const seconds = device?.effectCycleSeconds[effect.id];
      return seconds != null && seconds >= (minSeconds ?? 0) && seconds <= (maxSeconds ?? Infinity);
    })
  );
  let filteredEffects = $derived(filteredEntries.filter((entry) => entry.index != null));
  let focusableEffectIndex = $derived(
    filteredEffects.some(({ index }) => index === selectedEffectIndex) ? selectedEffectIndex : filteredEffects[0]?.index
  );
  let resultScopeCount = $derived(showIncompatible ? catalogEntries.length : effects.length);

  onMount(() => {
    try {
      effectDetailsExpanded = localStorage.getItem(effectDetailsPreferenceKey) === 'true';
    } catch {
      // Storage can be unavailable in the browser.
    }
  });

  function handleEffectDetailsToggle(event: Event & { currentTarget: HTMLDetailsElement }) {
    const expanded = event.currentTarget.open;
    if (expanded === effectDetailsExpanded) return;

    effectDetailsExpanded = expanded;
    try {
      localStorage.setItem(effectDetailsPreferenceKey, String(expanded));
    } catch {
      // The details remain usable when storage is unavailable.
    }
  }

  // Check for active movie task on mount / device change
  $effect(() => {
    if (device?.capabilities.movie) {
      checkActiveMovieTask(deviceId);
    }
  });

  async function checkActiveMovieTask(devId: string) {
    try {
      const result = await backendClient.getMovieStatus({
        query: { device_id: devId },
      });
      if (result.status === 200 && result.body.active && devId === deviceId && !showMovieDialog) {
        movieEffect = null;
        showMovieDialog = true;
      }
    } catch {
      // Ignore — device may not exist yet
    }
  }

  // Fetch devices on mount or when device ID changes
  let lastFetchedDeviceId: string | null = null;
  $effect(() => {
    if (!deviceStore.initialLoadDone && !deviceStore.loading) {
      deviceStore.fetchAllDevices();
    } else if (deviceId !== lastFetchedDeviceId) {
      // Only fetch when deviceId actually changes, not on every poll update
      lastFetchedDeviceId = deviceId;
      deviceStore.fetchDevice(deviceId);
    }
  });

  $effect(() => {
    // Scroll selected effect into view
    if (effectElements[selectedEffectIndex]) {
      effectElements[selectedEffectIndex].scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }
  });

  $effect(() => {
    // Set selected effect index based on current effect
    if (device && device.effect && effects.length > 0) {
      const idx = effects.findIndex((e) => e.id === device.effect!.id);
      if (idx >= 0) selectedEffectIndex = idx;
    }
  });

  async function updateMode(event: Event & { currentTarget: HTMLSelectElement }) {
    if (!device || updating) return;
    const value = event.currentTarget.value;
    if (value === device.mode) return;

    updating = true;
    await handleApiUpdate(
      () =>
        backendClient.setMode({
          body: {
            device_id: deviceId,
            mode: value as any,
          },
        }),
      async () => {
        await deviceStore.fetchDevice(deviceId);
      },
      () => {}
    );
    updating = false;
  }

  async function selectEffect(index: number) {
    if (!device || index < 0 || index >= effects.length) return;
    const effect = effects[index];

    // Reset delete dialog when switching effects

    // Update visual selection immediately
    selectedEffectIndex = index;

    // Only call backend if effect actually changed
    if (device.effect?.id === effect.id) return;

    updating = true;
    await handleApiUpdate(
      () =>
        backendClient.chooseEffect({
          body: {
            device_id: deviceId,
            effect_id: effect.id,
          },
        }),
      async () => {
        await deviceStore.fetchDevice(deviceId);
      },
      () => {}
    );
    updating = false;
  }

  function sendMovie() {
    if (!device || updating || !device.effect) return;
    movieEffect = { id: device.effect.id, name: device.effect.name };
    showMovieDialog = true;
  }

  function closeMovieDialog() {
    showMovieDialog = false;
    movieEffect = null;
    movieBusy = false;
    // Refresh device state after movie task finishes
    deviceStore.fetchDevice(deviceId);
  }

  async function handleRemoveDialogClose(removed: boolean) {
    showRemoveDialog = false;
    if (removed) {
      await deviceStore.fetchAllDevices();
      goto('/devices');
    }
  }

  async function cloneEffect() {
    if (!device || updating || selectedEffectIndex < 0 || selectedEffectIndex >= effects.length) return;
    const sourceEffect = effects[selectedEffectIndex];

    updating = true;
    try {
      const response = await backendClient.cloneEffect({
        body: { effect_id: sourceEffect.id, locale: i18n.locale },
      });
      if (response.status === 200) {
        const newEffectId = response.body.id;
        // Refresh device and effects list
        await deviceStore.fetchDevice(deviceId);
        // Select and activate the cloned effect
        const newIndex = effects.findIndex((e) => e.id === newEffectId);
        if (newIndex >= 0) {
          await selectEffect(newIndex);
          // Start editing the name of the cloned effect
          editEffectNameValue = response.body.name;
          effectNameEdited = false;
          editingEffectName = true;
        }
      }
    } catch (e) {
      console.error('Failed to clone effect:', e);
    }
    updating = false;
  }

  function deleteSelectedEffect() {
    if (!device || updating || selectedEffectIndex < 0 || selectedEffectIndex >= effects.length) return;
    const targetEffect = effects[selectedEffectIndex];
    if (!targetEffect.canDelete) return;
    showDeleteEffectDialog = true;
  }

  async function handleDeleteEffectDialogClose(deleted: boolean) {
    showDeleteEffectDialog = false;
    if (!deleted) return;
    if (!device || selectedEffectIndex < 0 || selectedEffectIndex >= effects.length) return;
    const targetEffect = effects[selectedEffectIndex];

    updating = true;
    try {
      const response = await backendClient.deleteEffect({
        body: { effect_id: targetEffect.id },
      });
      if (response.status === 200) {
        // Determine next effect index after deletion
        const nextIndex = Math.min(selectedEffectIndex, effects.length - 2);
        await deviceStore.fetchAllDevices();
        if (effects.length > 0 && nextIndex >= 0) {
          await selectEffect(nextIndex);
        }
      }
    } catch (e) {
      console.error('Failed to delete effect:', e);
    }
    updating = false;
  }

  async function resetSelectedEffect() {
    if (!device || updating || selectedEffectIndex < 0 || selectedEffectIndex >= effects.length) return;
    const targetEffect = effects[selectedEffectIndex];

    updating = true;
    try {
      const response = await backendClient.resetEffect({
        body: { effect_id: targetEffect.id },
      });
      if (response.status === 200) {
        await deviceStore.fetchDevice(deviceId);
      }
    } catch (e) {
      console.error('Failed to reset effect:', e);
    }
    updating = false;
  }

  let selectedEffectCanDelete = $derived(
    selectedEffectIndex >= 0 && selectedEffectIndex < effects.length && effects[selectedEffectIndex]?.canDelete
  );

  function handleKeyDown(event: KeyboardEvent) {
    if (!filteredEffects.length) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();

      const currentFilteredIndex = filteredEffects.findIndex((f) => f.index === selectedEffectIndex);
      let newFilteredIndex: number;

      if (currentFilteredIndex < 0) {
        // Selected effect not in filtered list — start from beginning or end
        newFilteredIndex = event.key === 'ArrowDown' ? 0 : filteredEffects.length - 1;
      } else {
        newFilteredIndex =
          event.key === 'ArrowDown'
            ? Math.min(currentFilteredIndex + 1, filteredEffects.length - 1)
            : Math.max(currentFilteredIndex - 1, 0);
      }

      const newOriginalIndex = filteredEffects[newFilteredIndex].index;
      if (newOriginalIndex == null) return;
      selectEffect(newOriginalIndex);
      // Keep focus on the newly selected effect button
      setTimeout(() => effectElements[newOriginalIndex]?.focus(), 0);
    }
  }

  function toggleFilter(key: EffectFilterKey, value: string) {
    effectSelections = toggleEffectSelection(effectSelections, key, value);
  }

  function resetFilters() {
    effectSelections = {};
    minSeconds = undefined;
    maxSeconds = undefined;
    showIncompatible = false;
  }

  function handleSearchKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      effectSearchQuery = '';
      resetFilters();
      (event.target as HTMLInputElement).blur();
    } else if (event.key === 'ArrowDown' && filteredEffects.length > 0) {
      event.preventDefault();
      // Jump focus into the effects list
      const firstOriginalIndex = filteredEffects[0].index;
      if (firstOriginalIndex != null) effectElements[firstOriginalIndex]?.focus();
    }
  }

  function startEditEffectName() {
    if (!device?.effect || updating) return;
    editEffectNameValue = device.effect.name;
    effectNameEdited = false;
    editingEffectName = true;
  }

  $effect(() => {
    if (editingEffectName && renameTextarea) {
      renameTextarea.focus();
      renameTextarea.select();
    }
  });

  async function saveEffectName() {
    if (!editingEffectName || !device?.effect || updating) return;
    const trimmed = editEffectNameValue.trim();
    if (!trimmed || !effectNameEdited) {
      editingEffectName = false;
      return;
    }
    updating = true;
    try {
      const result = await deviceStore.renameEffect(device.effect.id, trimmed);
      if (result) {
        await deviceStore.fetchDevice(deviceId);
      }
    } catch (e) {
      console.error('Failed to rename effect:', e);
    }
    editingEffectName = false;
    updating = false;
  }

  function cancelEditEffectName() {
    editingEffectName = false;
  }

  function handleRenameKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      saveEffectName();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelEditEffectName();
    }
  }

  async function reconnect() {
    if (reconnecting) return;
    reconnecting = true;
    await deviceStore.reconnectDevice(deviceId);
    reconnecting = false;
  }
</script>

<div class="device-detail">
  {#if deviceStore.loading}
    <p class="loading">{t('devices.id.loadingDevice')}</p>
  {:else if deviceStore.error}
    <p class="error">{t('devices.loadFailed')}</p>
  {:else if device}
    {#if !isOnline}
      <div class="offline-detail-banner">
        <span class="status-dot offline"></span>
        <span
          >{isConnecting
            ? t('devices.id.connectingTo', { ip: device.ip ?? '—' })
            : t('devices.id.unreachable', { ip: device.ip ?? '—' })}</span
        >
        {#if !isConnecting}
          <button class="reconnect-button" onclick={reconnect} disabled={reconnecting}>
            {reconnecting ? t('deviceStatus.reconnecting') : t('devices.id.reconnect')}
          </button>
        {/if}
      </div>
      <DevicePlaybackControl {device} bind:updating />
    {/if}
    <div class="device-content" class:content-offline={!isOnline}>
      <div class="device-info-section">
        <div class="section-header">
          <h3>{t('devices.id.deviceInformation')}</h3>
          <button class="remove-device-button" onclick={() => (showRemoveDialog = true)} disabled={updating}>
            {t('devices.id.removeDevice')}
          </button>
        </div>
        <div class="info-list">
          <div class="info-item">
            <strong>{t('devices.id.status')}</strong>
            <span
              class="status-badge"
              class:online={isOnline}
              class:offline={isOffline}
              class:connecting={isConnecting}
            >
              {isOnline
                ? t('deviceStatus.online')
                : isOffline
                  ? t('deviceStatus.offline')
                  : t('deviceStatus.connecting')}
            </span>
          </div>
          {#if device.name}
            <div class="info-item">
              <strong>{t('devices.id.name')}</strong>
              <span>{device.name}</span>
            </div>
          {/if}
          {#if device.ip}
            <div class="info-item">
              <strong>IP:</strong>
              <span>{device.ip}</span>
            </div>
          {/if}
          {#if device.led_count}
            <div class="info-item">
              <strong>{t('devices.id.ledCount')}</strong>
              <span>{device.led_count}</span>
            </div>
          {/if}
          {#if device.mode && !device.capabilities.virtualOutput}
            <div class="info-item">
              <strong>{t('devices.id.deviceMode')}</strong>
              <select
                aria-label={t('devices.id.deviceMode2')}
                title={t('devices.id.changesThePhysicalDeviceMode')}
                value={device.mode}
                onchange={updateMode}
                disabled={updating || !isOnline}
              >
                {#each deviceModes as dm}
                  <option value={dm.key}>{dm.title}</option>
                {/each}
              </select>
            </div>
          {/if}
          {#if isOnline}
            <DevicePlaybackControl {device} bind:updating />
          {/if}
        </div>

        <OpenDevicePreviewLink deviceId={device.id} />
        {#if isOnline && device.capabilities.savedEffects}
          <SavedEffectsLink deviceId={device.id} />
        {/if}

        {#if deviceParams.length}
          <EffectParameters
            deviceId={device.id}
            panel={ParameterGroup.DEVICE}
            layout={device.parameterLayouts?.[ParameterGroup.DEVICE]}
            parameters={deviceParams}
            bind:updating
          />
        {/if}

        {#if device.capabilities.movie}
          <button
            onclick={sendMovie}
            disabled={updating ||
              !device.effect ||
              !isOnline ||
              (device.playback === 'paused' && !device.capabilities.virtualOutput)}
          >
            {t('deviceActions.saveEffectToDevice')}
          </button>
        {/if}
      </div>

      <div class="effect-info-section">
        <h3>{t('devices.id.effectInfo')}</h3>
        <div class="effect-actions">
          <button class="clone-button" onclick={cloneEffect} disabled={updating || effects.length === 0}>
            {t('devices.id.clone')}
          </button>
          <button class="reset-button" onclick={resetSelectedEffect} disabled={updating || effects.length === 0}>
            {t('devices.id.reset')}
          </button>
          <button class="delete-button" onclick={deleteSelectedEffect} disabled={updating || !selectedEffectCanDelete}>
            {t('devices.id.delete')}
          </button>
        </div>
        <div class="info-item info-item-name">
          <strong>{t('devices.id.name')}</strong>
          {#if editingEffectName}
            <textarea
              class="rename-input"
              bind:this={renameTextarea}
              bind:value={editEffectNameValue}
              oninput={() => (effectNameEdited = true)}
              onkeydown={handleRenameKeyDown}
              onblur={saveEffectName}
              maxlength="64"
              rows="2"
            ></textarea>
          {:else}
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <span
              class="effect-name-editable"
              ondblclick={startEditEffectName}
              title={t('devices.id.doubleClickToRename')}>{device.effect?.name ?? '—'}</span
            >
            {#if device.effect}
              <button
                class="rename-button"
                onclick={startEditEffectName}
                disabled={updating}
                title={t('devices.id.renameEffect')}>✏️</button
              >
            {/if}
          {/if}
        </div>

        <details class="effect-details" open={effectDetailsExpanded} ontoggle={handleEffectDetailsToggle}>
          <summary>{t('devices.id.effectDetails')}</summary>
          <EffectTraits
            effect={device.effect}
            classification={activeCatalogEffect?.classification}
            cycleSeconds={activeCatalogEffect && device.effectCycleSeconds[activeCatalogEffect.id]}
            detailed
          />
        </details>

        {#if effectParams.length}
          <EffectParameters
            deviceId={device.id}
            panel={ParameterGroup.EFFECT}
            effectType={device.effect?.type}
            layout={device.parameterLayouts?.[ParameterGroup.EFFECT]}
            parameters={effectParams}
            bind:updating
          />
        {/if}
      </div>

      <div class="effects-section">
        <h3>{t('devices.id.effects')}</h3>
        <div class="effects-search">
          <input
            type="text"
            class="effects-search-input"
            aria-label={t('devices.id.searchEffects')}
            placeholder={t('devices.id.searchEffects2')}
            bind:value={effectSearchQuery}
            onkeydown={handleSearchKeyDown}
          />
          {#if effectSearchQuery.trim()}
            <button
              class="search-clear-button"
              onclick={() => (effectSearchQuery = '')}
              title={t('devices.id.clearFilter')}>✕</button
            >
          {/if}
          <span class="effects-count">{filteredEntries.length} / {resultScopeCount}</span>
        </div>
        <EffectFilterPanel
          selections={effectSelections}
          toggle={toggleFilter}
          reset={resetFilters}
          bind:minSeconds
          bind:maxSeconds
          bind:showIncompatible
        />
        <p class="hint">{t('devices.id.navigateEffectsAdjustParams')}</p>
        <div class="effects-list">
          {#each filteredEntries as { effect, index } (effect.id)}
            {@const active = device.effect?.id === effect.id}
            {#snippet row()}
              <span class="effect-summary">
                <span class="effect-title">
                  <span class="effect-name">{effect.name}</span>
                  {#if active}<span class="active-badge">{t('devices.id.active')}</span>{/if}
                </span>
                <EffectTraits classification={effect.classification} />
              </span>
            {/snippet}
            {#if index != null}
              <button
                bind:this={effectElements[index]}
                class="effect-item"
                class:selected={index === selectedEffectIndex}
                class:active
                onclick={() => selectEffect(index)}
                onkeydown={handleKeyDown}
                tabindex={index === focusableEffectIndex ? 0 : -1}
              >
                {@render row()}
              </button>
            {:else}
              <div class="effect-item unavailable">
                {@render row()}
                <span class="effect-requirement">{t(getEffectRequirement(effect))}</span>
              </div>
            {/if}
          {:else}
            <p class="no-results">{t('devices.id.noEffectsMatchTheseFilters')}</p>
          {/each}
        </div>
      </div>

      <div class="buffer-section">
        {#key device.id}
          <DeviceBufferViewer
            deviceId={device.id}
            disableLive={movieBusy}
            supportsMapping={device.capabilities.mapping}
            startLive={device.capabilities.previewByDefault}
          />
        {/key}
      </div>
    </div>

    {#if showMovieDialog}
      <SendMovieDialog
        {deviceId}
        effectId={movieEffect?.id}
        effectName={movieEffect?.name}
        onactive={(active) => (movieBusy = active)}
        onclose={closeMovieDialog}
      />
    {/if}

    {#if showRemoveDialog}
      <RemoveDeviceDialog
        {deviceId}
        deviceAlias={device.alias}
        deviceIp={device.ip}
        onclose={handleRemoveDialogClose}
      />
    {/if}

    {#if showDeleteEffectDialog && selectedEffectIndex >= 0 && selectedEffectIndex < effects.length}
      <DeleteEffectDialog effectName={effects[selectedEffectIndex].name} onclose={handleDeleteEffectDialogClose} />
    {/if}
  {:else}
    <p class="error">{t('devices.id.deviceNotFound')}</p>
    <a href="/devices" class="back-button">{t('devices.id.backToDevices')}</a>
  {/if}
</div>

<style>
  .device-detail {
    padding: 1rem 2rem;
  }

  .back-button {
    display: inline-block;
    color: var(--color-accent);
    text-decoration: none;
    margin-bottom: 1rem;
    font-weight: 500;
    transition: color 0.2s;
  }

  .back-button:hover {
    color: var(--color-accent-hover);
  }

  h3 {
    color: var(--color-accent);
    font-size: 1.4rem;
    margin: 0 0 1rem 0;
  }

  .device-content {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(360px, 1fr));
    gap: 1.5rem;
    margin-bottom: 2rem;
  }

  .device-info-section,
  .effect-info-section,
  .effects-section,
  .buffer-section {
    background: var(--color-bg-card);
    border-radius: 8px;
    padding: 1.5rem;
    box-shadow: var(--shadow-card);
    min-width: 0;
  }

  .info-list {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin-bottom: 1.5rem;
  }

  .effect-details {
    margin-block: 0.75rem;
    border: 1px solid var(--color-border);
    border-radius: 0.375rem;
    background: var(--color-bg-subtle);
    padding-inline: 0.5rem;
  }

  .effect-details summary {
    padding-block: 0.35rem;
    font-weight: 600;
    cursor: pointer;
  }

  .info-item {
    display: flex;
    align-items: center;
    gap: 1rem;
  }

  .info-item strong {
    color: var(--color-text-secondary);
    font-size: 0.95rem;
    min-width: 120px;
    flex-shrink: 0;
  }

  .info-item span {
    color: var(--color-text-primary);
    font-size: 1rem;
  }

  .info-item select {
    flex: 1;
  }

  select {
    width: 100%;
    padding: 0.6rem;
    border: 1px solid var(--color-border);
    border-radius: 4px;
    background: var(--color-bg-input);
    color: var(--color-text-primary);
    font-size: 1rem;
    cursor: pointer;
  }

  select:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .hint {
    color: var(--color-text-dim);
    font-size: 0.9rem;
    font-style: italic;
    margin: -0.5rem 0 1rem 0;
    min-width: 0;
  }

  .effect-actions {
    display: flex;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }

  .clone-button,
  .reset-button,
  .delete-button {
    flex: 1;
  }

  .delete-button {
    background: var(--color-danger);
  }

  .delete-button:hover:not(:disabled) {
    background: var(--color-danger-dark);
    transform: translateY(-1px);
    box-shadow: 0 2px 8px rgba(211, 47, 47, 0.3);
  }

  .section-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 1rem;
  }

  .section-header h3 {
    margin: 0;
  }

  .remove-device-button {
    background: var(--color-danger);
    width: auto;
    font-size: 0.8rem;
    padding: 0.3rem 0.75rem;
    margin: 0;
  }

  .remove-device-button:hover:not(:disabled) {
    background: var(--color-danger-dark);
    transform: translateY(-1px);
    box-shadow: 0 2px 8px rgba(211, 47, 47, 0.3);
  }

  .effects-search {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
    position: relative;
  }

  .effects-search-input {
    flex: 1;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    font-size: 0.95rem;
    color: var(--color-text-primary);
    background: var(--color-bg-subtle);
    outline: none;
    transition: border-color 0.2s;
  }

  .effects-search-input:focus {
    border-color: var(--color-accent);
    background: var(--color-bg-card);
  }

  .effects-search-input::placeholder {
    color: var(--color-text-faint);
  }

  .search-clear-button {
    background: transparent;
    border: none;
    color: var(--color-text-dim);
    font-size: 1rem;
    cursor: pointer;
    padding: 0.25rem 0.5rem;
    width: auto;
    line-height: 1;
    box-shadow: none;
  }

  .search-clear-button:hover:not(:disabled) {
    color: var(--color-accent);
    background: transparent;
    transform: none;
    box-shadow: none;
  }

  .effects-count {
    color: var(--color-text-dim);
    font-size: 0.85rem;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .no-results {
    color: var(--color-text-dim);
    font-style: italic;
    text-align: center;
    padding: 1rem;
  }

  .effects-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    max-height: 800px;
    overflow-y: auto;
  }

  .effect-item {
    display: grid;
    gap: 0.3rem;
    padding: 0.6rem 0.85rem;
    background: var(--color-bg-subtle);
    border: 2px solid transparent;
    border-radius: 6px;
    cursor: pointer;
    transition: all 0.2s;
    text-align: left;
    font-size: 1rem;
    color: var(--color-text-primary);
  }

  .effect-summary {
    display: grid;
    min-width: 0;
    gap: 0.3rem;
  }

  .effect-title {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0.2rem 0.5rem;
  }

  .effect-item.unavailable {
    cursor: default;
  }

  .effect-requirement {
    color: var(--color-text-muted);
    font-size: 0.8rem;
  }
  button.effect-item:hover:not(:disabled) {
    background: var(--color-bg-muted);
    border-color: var(--color-accent);
  }

  .effect-item.selected {
    border-color: var(--color-accent);
    background: var(--color-accent-bg);
  }

  .effect-item.active {
    background: var(--color-accent-bg);
    border-color: var(--color-accent);
  }

  .effect-item.active:hover:not(:disabled) {
    background: var(--color-accent-bg-hover);
  }

  .effect-item:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .effect-name {
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .info-item-name {
    align-items: flex-start;
    gap: 0.5rem;
  }

  .info-item-name strong {
    min-width: 0;
  }

  .effect-name-editable {
    cursor: default;
  }

  .rename-input {
    flex: 1;
    padding: 0.3rem 0.5rem;
    border: 1px solid var(--color-accent);
    border-radius: 4px;
    font-size: 1rem;
    font-family: inherit;
    color: var(--color-text-primary);
    background: var(--color-bg-input);
    outline: none;
    resize: vertical;
  }

  .rename-button {
    background: transparent;
    border: none;
    padding: 0.2rem 0.4rem;
    font-size: 0.9rem;
    cursor: pointer;
    width: auto;
    color: var(--color-text-secondary);
    box-shadow: none;
  }

  .rename-button:hover:not(:disabled) {
    background: transparent;
    transform: none;
    box-shadow: none;
    color: var(--color-accent);
  }

  .rename-button:disabled {
    background: transparent;
    opacity: 0.3;
  }

  .active-badge {
    background: light-dark(#ffe0d2, #5b2b1c);
    color: light-dark(#842e12, #ffd1bf);
    padding: 0.125rem 0.375rem;
    border-radius: 0.25rem;
    font-size: 0.75rem;
    font-weight: 600;
  }

  button {
    background: var(--color-accent);
    color: white;
    border: none;
    border-radius: 6px;
    padding: 0.75rem 1.5rem;
    font-size: 1rem;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.2s;
    width: 100%;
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

  .loading,
  .error {
    padding: 2rem;
    text-align: center;
    background: var(--color-bg-card);
    border-radius: 8px;
    box-shadow: var(--shadow-card);
  }

  .loading {
    color: var(--color-text-secondary);
    font-style: italic;
  }

  .error {
    color: var(--color-danger);
    background: var(--color-danger-bg);
  }

  @media (max-width: 700px) {
    .device-detail {
      padding: 0;
    }

    .device-content {
      grid-template-columns: minmax(0, 1fr);
      gap: 1rem;
    }

    .device-info-section,
    .effect-info-section,
    .effects-section,
    .buffer-section {
      padding: 1rem;
    }

    .effect-actions {
      flex-wrap: wrap;
    }

    .effect-actions button {
      flex-basis: auto;
      width: auto;
      padding-inline: 0.625rem;
    }
  }

  .offline-detail-banner {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 1.25rem;
    border-radius: 8px;
    margin-bottom: 1.5rem;
    font-size: 0.95rem;
    background: var(--color-danger-bg);
    color: var(--color-danger-text);
    border: 1px solid var(--color-danger-border);
  }

  .status-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--color-danger);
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

  .reconnect-button {
    margin-left: auto;
    background: var(--color-info);
    color: white;
    border: none;
    border-radius: 6px;
    padding: 0.5rem 1.2rem;
    font-size: 0.9rem;
    cursor: pointer;
    transition: background 0.2s;
    width: auto;
    flex-shrink: 0;
  }

  .reconnect-button:hover:not(:disabled) {
    background: var(--color-info-hover);
    transform: none;
    box-shadow: none;
  }

  .reconnect-button:disabled {
    background: var(--color-info-disabled);
    cursor: not-allowed;
  }

  .status-badge {
    font-size: 0.95rem;
    font-weight: 600;
  }

  .status-badge.online {
    color: var(--color-success-dark);
  }

  .status-badge.offline,
  .status-badge.connecting {
    color: var(--color-danger);
  }

  .content-offline {
    opacity: 0.5;
    pointer-events: none;
  }
</style>
