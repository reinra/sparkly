<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';

  import { backendClient } from '../../../FrontendApiClient';
  import type { DebugEffectsResponse, Locale } from '@sparkly/common';
  import { handleApiCall } from '../../../utils/ApiHelper';

  const i18n = useI18n();
  const { t } = i18n;

  type SortKey =
    | 'id'
    | 'name'
    | 'pointType'
    | 'animationMode'
    | 'isStateful'
    | 'hasCycleReset'
    | 'duration'
    | 'parametersCount';
  type SortDir = 'asc' | 'desc';

  let data = $state<DebugEffectsResponse | null>(null);
  let loading = $state(false);
  let error = $state('');
  let sortKey = $state<SortKey>('name');
  let sortDir = $state<SortDir>('asc');

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      sortDir = sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      sortKey = key;
      sortDir = 'asc';
    }
  }

  function sortIndicator(key: SortKey): string {
    if (sortKey !== key) return '';
    return sortDir === 'asc' ? ' ▲' : ' ▼';
  }

  let sortedEffects = $derived.by(() => {
    if (!data?.effects) return [];
    return [...data.effects].sort((a, b) => {
      const rawA = a[sortKey];
      const rawB = b[sortKey];
      let cmp: number;
      if (typeof rawA === 'number' || typeof rawB === 'number') {
        cmp = ((rawA as number) ?? -1) - ((rawB as number) ?? -1);
      } else {
        cmp = String(rawA).localeCompare(String(rawB), i18n.locale);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  });

  async function fetchEffects(locale: Locale) {
    loading = true;
    error = '';
    try {
      const result = await handleApiCall<DebugEffectsResponse>(
        () => backendClient.debugEffects({ query: { locale } }),
        t('debug.effects.loadFailed')
      );
      if (locale === i18n.locale) data = result;
    } catch (e) {
      console.error(e);
      if (locale === i18n.locale) error = t('debug.effects.loadFailed');
    } finally {
      if (locale === i18n.locale) loading = false;
    }
  }

  $effect(() => {
    void fetchEffects(i18n.locale);
  });
</script>

<div class="effects-page">
  <a class="back-link" href="/debug">{t('debug.effects.backToDebug')}</a>
  <h2>{t('debug.effects.effectLibrary')}</h2>

  <div class="card">
    {#if loading && !data}
      <p class="loading">{t('debug.effects.loading')}</p>
    {:else if error}
      <p class="error">{error}</p>
    {:else if data?.effects?.length}
      <table>
        <thead>
          <tr>
            <th class="sortable" onclick={() => toggleSort('id')}>{t('debug.effects.id')}{sortIndicator('id')}</th>
            <th class="sortable" onclick={() => toggleSort('name')}>{t('debug.effects.name')}{sortIndicator('name')}</th
            >
            <th class="sortable" onclick={() => toggleSort('pointType')}
              >{t('debug.effects.pointType')}{sortIndicator('pointType')}</th
            >
            <th class="sortable" onclick={() => toggleSort('animationMode')}
              >{t('debug.effects.animationMode')}{sortIndicator('animationMode')}</th
            >
            <th class="sortable" onclick={() => toggleSort('isStateful')}
              >{t('debug.effects.state')}{sortIndicator('isStateful')}</th
            >
            <th class="sortable" onclick={() => toggleSort('hasCycleReset')}
              >{t('debug.effects.cycleReset')}{sortIndicator('hasCycleReset')}</th
            >
            <th class="sortable" onclick={() => toggleSort('duration')}
              >{t('debug.effects.duration')}{sortIndicator('duration')}</th
            >
            <th class="sortable" onclick={() => toggleSort('parametersCount')}
              >{t('debug.effects.params')}{sortIndicator('parametersCount')}</th
            >
          </tr>
        </thead>
        <tbody>
          {#each sortedEffects as effect}
            <tr>
              <td>{effect.id}</td>
              <td>{effect.name}</td>
              <td>{effect.pointType}</td>
              <td>{effect.animationMode}</td>
              <td>{effect.isStateful ? t('debug.effects.stateful') : t('debug.effects.stateless')}</td>
              <td>{effect.hasCycleReset ? t('debug.effects.yes') : '—'}</td>
              <td>{effect.duration != null ? `${effect.duration}s` : '—'}</td>
              <td>{effect.parametersCount}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="success">{t('debug.effects.noEffectsFound')}</p>
    {/if}
    <button onclick={() => fetchEffects(i18n.locale)} disabled={loading}>{t('debug.effects.refresh')}</button>
  </div>
</div>

<style>
  .effects-page {
    max-width: 1100px;
  }

  .back-link {
    color: var(--color-accent);
    text-decoration: none;
    font-weight: 600;
    display: inline-block;
    margin-bottom: 1rem;
  }

  .back-link:hover {
    text-decoration: underline;
  }

  h2 {
    color: var(--color-text-heading);
    font-size: 2rem;
    margin-bottom: 2rem;
  }

  .card {
    background: var(--color-bg-card);
    border-radius: 8px;
    padding: 1.5rem;
    margin-bottom: 1.5rem;
    box-shadow: var(--shadow-card);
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

  .loading {
    color: var(--color-text-secondary);
    font-style: italic;
  }

  .error {
    color: var(--color-danger-text);
    background: var(--color-danger-bg);
    padding: 1rem;
    border-radius: 4px;
    margin: 1rem 0;
  }

  .success {
    color: var(--color-success-dark);
    background: var(--color-success-bg);
    padding: 1rem;
    border-radius: 4px;
    margin: 1rem 0;
    font-size: 1.2rem;
    font-weight: 500;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    margin: 1rem 0;
  }

  thead {
    background: var(--color-bg-inset);
  }

  th {
    text-align: left;
    padding: 0.4rem 0.75rem;
    font-weight: 600;
    color: var(--color-text-heading);
    border-bottom: 2px solid var(--color-border);
    white-space: nowrap;
  }

  th.sortable {
    cursor: pointer;
    user-select: none;
  }

  th.sortable:hover {
    background: var(--color-tab-bg-hover);
  }

  td {
    padding: 0.3rem 0.75rem;
    border-bottom: 1px solid var(--color-border-subtle);
    white-space: nowrap;
  }

  tbody tr:hover {
    background: var(--color-bg-subtle);
  }

  tbody tr:last-child td {
    border-bottom: none;
  }
</style>
