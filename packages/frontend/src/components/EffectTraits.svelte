<script lang="ts">
  import { EffectPurpose, type EffectClassification } from '@sparkly/common';
  import EffectTraitIcon from './EffectTraitIcon.svelte';
  import {
    advancedEffectFilterFields,
    cycleDurationDescription,
    effectFilterFields,
    getEffectOption,
  } from '../utils/EffectFilters';

  let {
    classification,
    detailed = false,
    cycleSeconds,
  }: {
    classification: EffectClassification;
    detailed?: boolean;
    cycleSeconds?: number;
  } = $props();

  let visibleFields = $derived(
    detailed
      ? [...effectFilterFields, ...advancedEffectFilterFields]
      : effectFilterFields.filter(({ key }) =>
          key === 'space'
            ? !classification.areaLayout
            : key !== 'purpose' || classification.purpose === EffectPurpose.Test
        )
  );
</script>

{#if detailed}
  <dl class="details">
    {#each visibleFields as field (field.key)}
      {@const option = getEffectOption(field, classification)}
      {#if option}
        <div>
          <dt title={field.description}>{field.label}</dt>
          <dd title={option.description}>{option.label}</dd>
        </div>
      {/if}
    {/each}
    {#if cycleSeconds != null}
      <div>
        <dt title={cycleDurationDescription}>Cycle duration</dt>
        <dd title={cycleDurationDescription}>{cycleSeconds.toFixed(2)} s</dd>
      </div>
    {/if}
  </dl>
{:else}
  <span class="values">
    {#each visibleFields as field (field.key)}
      {@const option = getEffectOption(field, classification)}
      {#if option}
        <span class="value" data-field={field.key} title={option.description}>
          {#if option.icon && (field.key === 'space' || field.key === 'areaLayout')}
            <EffectTraitIcon icon={option.icon} />
          {/if}
          {option.listLabel ?? option.label}
        </span>
      {/if}
    {/each}
  </span>
{/if}

<style>
  .values {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    font-size: 0.75rem;
  }
  .value {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    padding: 0.125rem 0.4rem;
    color: var(--trait-ink, var(--color-text-primary));
    background: var(--trait-fill, var(--color-bg-tag));
    border-radius: 0.25rem;
    line-height: 1.25;
    white-space: nowrap;
  }
  .value[data-field='time'] {
    --trait-ink: light-dark(#214986, #bfd5ff);
    --trait-fill: light-dark(#dce9ff, #243552);
  }
  .value[data-field='space'],
  .value[data-field='areaLayout'] {
    --trait-ink: light-dark(#145a50, #a2e3d3);
    --trait-fill: light-dark(#d8f0e9, #183e37);
  }
  .value[data-field='continuity'] {
    --trait-ink: light-dark(#553b79, #dcc4fb);
    --trait-fill: light-dark(#ede3fa, #382a4c);
  }
  .value[data-field='randomness'] {
    --trait-ink: light-dark(#65450f, #f6d79a);
    --trait-fill: light-dark(#f8ebd1, #49361d);
  }
  .value[data-field='purpose'] {
    --trait-ink: light-dark(#801f35, #ffbbc8);
    --trait-fill: light-dark(#f9e1e6, #502736);
  }
  .details {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
    gap: 0.55rem 0.9rem;
    margin: 0.65rem 0 1rem;
    font-size: 0.85rem;
  }
  dt {
    color: var(--color-text-secondary);
    font-weight: 600;
  }
  dd {
    margin: 0;
  }
</style>
