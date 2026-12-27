<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';

  import '../styles/effect-value-colors.css';
  import { EffectSpace } from '@sparkly/common';
  import EffectTraitIcon from './EffectTraitIcon.svelte';
  import {
    effectFilterFields,
    advancedEffectFilterFields,
    allEffectFilterFields,
    cycleDurationDescription,
    type EffectFilterKey,
    type EffectSelections,
  } from '../utils/EffectFilters';

  const { t } = useI18n();

  interface Props {
    selections: EffectSelections;
    toggle: (key: EffectFilterKey, value: string) => void;
    reset: () => void;
    minSeconds: number | undefined;
    maxSeconds: number | undefined;
    showIncompatible: boolean;
  }

  let {
    selections,
    toggle,
    reset,
    minSeconds = $bindable(),
    maxSeconds = $bindable(),
    showIncompatible = $bindable(),
  }: Props = $props();

  let expanded = $state(false);
  const instanceId = $props.id();
  let helpField = $state<EffectFilterKey | null>(null);
  let activeOptions = $derived(
    allEffectFilterFields.flatMap((field) =>
      (selections[field.key] ?? []).map((value) => ({ field, value, option: field.options[value] }))
    )
  );
  let hasDuration = $derived(minSeconds != null || maxSeconds != null);
  let activeCount = $derived(activeOptions.length + Number(hasDuration) + Number(showIncompatible));
</script>

{#snippet facet(field: (typeof allEffectFilterFields)[number])}
  <div class="facet" role="group" aria-label={t(field.label)}>
    <div class="field-name">
      <span title={t(field.description)}>{t(field.label)}</span>
      <button
        type="button"
        class="help"
        aria-label={t('effectFilterPanel.helpFor', { name: t(field.label) })}
        aria-expanded={helpField === field.key}
        title={t(field.description)}
        onclick={() => (helpField = helpField === field.key ? null : field.key)}>ⓘ</button
      >
    </div>
    <div class="options">
      {#each Object.entries(field.options) as [value, option] (value)}
        {@const selected = selections[field.key]?.includes(value) ?? false}
        {@const descriptionId = `${instanceId}-${field.key}-${value}`}
        <button
          type="button"
          class="chip"
          data-effect-value={option.icon ? value : undefined}
          aria-pressed={selected}
          aria-describedby={descriptionId}
          title={t(option.description)}
          onclick={() => toggle(field.key, value)}
        >
          {#if option.icon}<EffectTraitIcon icon={option.icon} />{/if}
          {t(option.label)}
          {#if selected}<span aria-hidden="true">✓</span>{/if}
        </button>
        <span id={descriptionId} hidden>{t(option.description)}</span>
      {/each}
    </div>
    {#if helpField === field.key}
      <div class="facet-help">
        <p>{t(field.description)}</p>
        <dl>
          {#each Object.values(field.options) as option (option.label)}
            <dt>{t(option.label)}</dt>
            <dd>{t(option.description)}</dd>
          {/each}
        </dl>
      </div>
    {/if}
  </div>
{/snippet}

<div class="filter-toolbar">
  <button type="button" class="chip filter-toggle" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
    <svg
      viewBox="0 0 24 24"
      width="17"
      height="17"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M4 7h16M7 12h10m-7 5h4" />
    </svg>
    {t('effectFilterPanel.filters')}{activeCount ? ` (${activeCount})` : ''}
  </button>
  {#if !expanded}
    {#each activeOptions as { field, value, option } (`${field.key}-${value}`)}
      <button
        type="button"
        class="chip"
        data-effect-value={option.icon ? value : undefined}
        aria-label={t('effectFilterPanel.removeFilter', { name: t(option.standalone ?? option.label) })}
        title={t(option.description)}
        onclick={() => toggle(field.key, value)}>{t(option.standalone ?? option.label)} ×</button
      >
    {/each}
    {#if hasDuration}
      <button
        type="button"
        class="chip"
        aria-label={t('effectFilterPanel.removeCycleDurationFilter')}
        title={t(cycleDurationDescription)}
        onclick={() => {
          minSeconds = undefined;
          maxSeconds = undefined;
        }}
      >
        {t('effectFilterPanel.cycleDuration')}{minSeconds != null ? ` ≥ ${minSeconds}s` : ''}{maxSeconds != null
          ? ` ≤ ${maxSeconds}s`
          : ''} ×
      </button>
    {/if}
    {#if showIncompatible}
      <button
        type="button"
        class="chip"
        aria-label={t('effectFilterPanel.hideIncompatibleEffects')}
        title={t('effectFilterPanel.includeEffectsThatRequireADifferentLayout')}
        onclick={() => (showIncompatible = false)}
      >
        {t('effectFilterPanel.includingIncompatible')}
      </button>
    {/if}
  {/if}
  {#if activeCount}
    <button class="chip clear" type="button" onclick={reset}>{t('effectFilterPanel.clearFilters')}</button>
  {/if}
</div>

{#if expanded}
  <div class="filter-panel">
    {#each effectFilterFields as field (field.key)}
      {#if field.key !== 'areaLayout' || !selections.space?.length || selections.space.includes(EffectSpace.Area)}
        {@render facet(field)}
      {/if}
    {/each}
    <label class="compatibility" title={t('effectFilterPanel.includeEffectsThatRequireADifferentLayout')}>
      <input type="checkbox" bind:checked={showIncompatible} />
      {t('effectFilterPanel.showIncompatibleEffects')}
    </label>
    <details>
      <summary>{t('effectFilterPanel.advancedFilters')}</summary>
      {#each advancedEffectFilterFields as field (field.key)}
        {@render facet(field)}
      {/each}
      <div class="facet" role="group" aria-label={t('effectFilterPanel.cycleDuration')}>
        <div class="field-name" title={t(cycleDurationDescription)}>{t('effectFilterPanel.cycleDuration')}</div>
        <div class="options">
          <label title={t('effectFilterPanel.theShortestCycleToIncludeInSeconds')}>
            {t('effectFilterPanel.minS')} <input type="number" min="0" step="any" bind:value={minSeconds} />
          </label>
          <label title={t('effectFilterPanel.theLongestCycleToIncludeInSeconds')}>
            {t('effectFilterPanel.maxS')} <input type="number" min="0" step="any" bind:value={maxSeconds} />
          </label>
        </div>
        {#if minSeconds != null && maxSeconds != null && minSeconds > maxSeconds}
          <p class="facet-help" role="status">{t('effectFilterPanel.minimumDurationMustBeLessThanOr')}</p>
        {/if}
      </div>
    </details>
  </div>
{/if}

<style>
  .filter-toolbar,
  .options {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }
  .filter-toolbar {
    margin-bottom: 0.5rem;
  }
  .filter-panel {
    display: grid;
    gap: 0.65rem;
    padding: 0.75rem;
    margin-bottom: 0.75rem;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    background: var(--color-bg-subtle);
  }
  .facet {
    display: grid;
    grid-template-columns: minmax(7.5rem, max-content) 1fr;
    gap: 0.35rem 0.75rem;
    align-items: baseline;
  }
  .facet + .facet {
    margin-top: 0.15rem;
  }
  .field-name {
    display: flex;
    align-items: center;
    gap: 0.2rem;
    color: var(--color-text-secondary);
    font-weight: 600;
    font-size: 0.85rem;
  }
  .chip,
  .help {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    width: auto;
    padding: 0.25rem 0.55rem;
    border-radius: 999px;
    border: 1px solid var(--color-border-swatch);
    background: var(--color-bg-card);
    color: var(--color-text-primary);
    font-size: 0.82rem;
    font-weight: 500;
    line-height: 1.25;
    box-shadow: none;
    transform: none;
  }
  .chip:hover,
  .help:hover {
    border-color: var(--color-accent);
    background: var(--color-accent-bg);
    color: var(--color-text-primary);
  }
  .chip[aria-pressed='true'] {
    border-color: var(--color-accent);
    background: var(--color-accent);
    color: white;
  }
  .chip[data-effect-value] {
    background: var(--effect-value-background, var(--color-bg-card));
    color: var(--effect-value-foreground, var(--color-text-primary));
  }
  .filter-toggle {
    border-radius: 6px;
    font-weight: 600;
  }
  .clear {
    border-color: transparent;
    background: transparent;
  }
  .help {
    padding: 0.1rem 0.3rem;
    background: transparent;
    border-color: transparent;
  }
  .facet-help {
    grid-column: 1 / -1;
    font-size: 0.82rem;
    margin: 0;
    padding: 0.5rem;
    border-left: 2px solid var(--color-border);
  }
  .facet-help p,
  .facet-help dl {
    margin: 0.25rem 0;
  }
  .facet-help dt {
    font-weight: 600;
  }
  .facet-help dd {
    margin: 0 0 0.25rem;
  }
  summary {
    cursor: pointer;
    margin-bottom: 0.35rem;
  }
  details > .facet {
    margin-bottom: 0.45rem;
  }
  label {
    font-size: 0.85rem;
  }
  input[type='number'] {
    width: 5rem;
  }
  @media (max-width: 650px) {
    .facet {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
