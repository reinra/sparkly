<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';

  import '../styles/effect-value-colors.css';
  import { EffectPurpose, type EffectClassification, type EffectInfo } from '@sparkly/common';
  import EffectTraitIcon from './EffectTraitIcon.svelte';
  import {
    advancedEffectFilterFields,
    cycleDurationDescription,
    EffectIcon,
    effectFilterFields,
    getEffectOption,
  } from '../utils/EffectFilters';

  const { t } = useI18n();

  const iconOnlyFields = new Set(
    effectFilterFields.filter(({ options }) => Object.values(options).every(({ icon }) => icon)).map(({ key }) => key)
  );

  let {
    classification,
    detailed = false,
    cycleSeconds,
    effect,
  }: {
    classification?: EffectClassification;
    detailed?: boolean;
    cycleSeconds?: number;
    effect?: Pick<EffectInfo, 'id' | 'type'> | null;
  } = $props();

  let visibleFields = $derived(
    detailed
      ? [...effectFilterFields, ...advancedEffectFilterFields]
      : effectFilterFields.filter(({ key }) =>
          key === 'space'
            ? !classification?.areaLayout
            : key !== 'purpose' || classification?.purpose === EffectPurpose.Test
        )
  );
</script>

{#if detailed}
  <dl class="details">
    {#if effect !== undefined}
      <div>
        <dt>ID</dt>
        <dd>{effect?.id ?? t('devices.id.none')}</dd>
      </div>
      <div>
        <dt>{t('devices.id.type')}</dt>
        <dd>{effect?.type ?? '—'}</dd>
      </div>
    {/if}
    {#each visibleFields as field (field.key)}
      {@const option = classification && getEffectOption(field, classification)}
      {#if option}
        <div>
          <dt title={t(field.description)}>{t(field.label)}</dt>
          <dd>
            <span class="value" data-effect-value={option.icon} title={t(option.description)}>
              {#if option.icon}<EffectTraitIcon icon={option.icon} />{/if}
              {t(option.label)}
            </span>
          </dd>
        </div>
      {/if}
    {/each}
    {#if cycleSeconds != null}
      <div>
        <dt title={t(cycleDurationDescription)}>{t('effectTraits.cycleDuration')}</dt>
        <dd>
          <span class="value" data-effect-value={EffectIcon.Duration} title={t(cycleDurationDescription)}>
            <EffectTraitIcon icon={EffectIcon.Duration} />
            {cycleSeconds.toFixed(2)} s
          </span>
        </dd>
      </div>
    {/if}
  </dl>
{:else if classification}
  <span class="values">
    {#each visibleFields as field (field.key)}
      {@const option = getEffectOption(field, classification)}
      {#if option}
        {@const name = t(option.standalone ?? option.label)}
        {@const tooltip = `${name}\n${t(option.description)}`}
        {#if option.icon && iconOnlyFields.has(field.key)}
          <span class="value icon-only" data-effect-value={option.icon} role="img" aria-label={name} title={tooltip}>
            <EffectTraitIcon icon={option.icon} />
          </span>
        {:else}
          <span class="value" data-effect-value={option.icon} title={tooltip}>
            {t(option.label)}
          </span>
        {/if}
      {/if}
    {/each}
  </span>
{/if}

<style>
  .values {
    display: flex;
    flex-wrap: wrap;
    gap: 0.2rem;
    font-size: 0.75rem;
  }
  .value {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    min-height: 1.25rem;
    padding: 0.1rem 0.35rem;
    color: var(--effect-value-foreground, var(--color-text-primary));
    background: var(--effect-value-background, var(--color-bg-tag));
    border-radius: 0.25rem;
    line-height: 1.25;
    white-space: nowrap;
  }
  .value.icon-only {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
    padding: 0;
    justify-content: center;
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
    margin: 0.15rem 0 0;
    overflow-wrap: anywhere;
  }
  .details .value {
    white-space: normal;
  }
</style>
