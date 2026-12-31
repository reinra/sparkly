<script lang="ts">
  import type { OptionEffectParameter } from '@sparkly/common';

  interface Props {
    param: OptionEffectParameter;
    value: string;
    onchange: (value: string) => void;
    onregister?: (element: HTMLElement | null) => void;
  }

  let { param, value, onchange, onregister }: Props = $props();

  function curvePoints(samples: number[]): string {
    return samples.map((sample, index) => `${2 + (20 * index) / (samples.length - 1)},${14 - 12 * sample}`).join(' ');
  }

  let containerEl: HTMLElement | null = null;

  function setupContainer(node: HTMLElement) {
    containerEl = node;
    onregister?.(node);
    return {
      destroy() {
        containerEl = null;
        onregister?.(null);
      },
    };
  }

  function handleContainerFocus(event: FocusEvent) {
    if (event.target !== containerEl) return;
    const active = containerEl?.querySelector('[aria-checked="true"]') as HTMLElement | null;
    const fallback = containerEl?.querySelector('.option-tag') as HTMLElement | null;
    (active ?? fallback)?.focus();
  }

  function handleOptionKeyDown(event: KeyboardEvent) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const buttons = Array.from(containerEl?.querySelectorAll('.option-tag') ?? []) as HTMLElement[];
    const currentIdx = buttons.findIndex((btn) => btn === document.activeElement);
    if (currentIdx === -1) return;
    event.preventDefault();
    const nextIdx =
      event.key === 'ArrowRight' ? Math.min(currentIdx + 1, buttons.length - 1) : Math.max(currentIdx - 1, 0);
    buttons[nextIdx]?.focus();
  }
</script>

<div
  use:setupContainer
  class="control-group option-group"
  tabindex="-1"
  title={param.description}
  onfocus={handleContainerFocus}
>
  <strong>{param.name}:</strong>
  <div class="option-tags" role="radiogroup" tabindex="-1" aria-label={param.name} onkeydown={handleOptionKeyDown}>
    {#each param.options as option}
      <button
        class="option-tag"
        class:active={value === option.value}
        role="radio"
        aria-checked={value === option.value}
        tabindex={value === option.value ? 0 : -1}
        title={option.description ?? ''}
        onclick={() => onchange(option.value)}
      >
        {#if option.icon?.type === 'curve'}
          <svg class="option-icon" viewBox="0 0 24 16" aria-hidden="true">
            <path d="M2 2V14H22" fill="none" stroke="currentColor" stroke-opacity="0.35" />
            <polyline
              points={curvePoints(option.icon.samples)}
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        {:else if option.icon?.type === 'palette'}
          <span class="option-icon palette-icon {option.icon.design}" aria-hidden="true"></span>
        {:else if option.icon?.type === 'gradient'}
          <span class="option-icon gradient-icon" class:via-black={option.icon.viaBlack} aria-hidden="true"></span>
        {:else if option.icon?.type === 'timing'}
          <svg
            class="option-icon geometry-icon"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.25"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            {#if option.icon.design === 'clock'}
              <circle cx="8" cy="8" r="6" />
              <path d="M8 4.5V8l2.5 1.5" />
            {:else}
              <rect x="1.5" y="3" width="13" height="10" rx="1" />
              <path d="M5 3v10m6-10v10M2 7h3m6 0h3m-12 3h3m6 0h3" />
            {/if}
          </svg>
        {:else if option.icon?.type === 'motion'}
          <svg
            class="option-icon geometry-icon"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.25"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            {#if option.icon.design === 'stepped'}
              <path d="M3 8h.1M8 8h.1m4.9 0h.1" stroke-width="2.6" />
            {:else if option.icon.design === 'smooth'}
              <path d="M3 8h10" opacity=".4" />
              <circle cx="3" cy="8" r="1.6" fill="currentColor" stroke="none" opacity=".55" />
              <circle cx="13" cy="8" r="1.6" fill="currentColor" stroke="none" />
            {:else if option.icon.design === 'pass-through'}
              <path d="m2.5 12.5 10.5-9m-4 0h4v4M2.5 3.5 13 12.5m0-4v4H9" />
            {:else}
              <path d="M2 5h2.5a3 3 0 0 1 0 6H2m2-2-2 2 2 2m10-8h-2.5a3 3 0 0 0 0 6H14m-2-2 2 2-2 2" />
            {/if}
          </svg>
        {:else if option.icon?.type === 'snowfall'}
          <svg
            class="option-icon geometry-icon"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.25"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M4 3h.1M9 2h.1M12 5h.1M7 6h.1" stroke-width="2" />
            {#if option.icon.design === 'pile'}
              <path d="M2 14c2-1 3-4 5-4s3 3 7 4Z" fill="currentColor" fill-opacity=".25" />
            {:else}
              <path d="M4 8v5m-2-2 2 2 2-2m6-4v7m-2-2 2 2 2-2" />
            {/if}
          </svg>
        {:else if option.icon?.type === 'rotation'}
          <svg class="option-icon geometry-icon" viewBox="0 0 16 16" aria-hidden="true">
            <rect x="1" y="1" width="14" height="14" rx="2" fill="none" stroke="currentColor" stroke-opacity="0.5" />
            <path d="M8 3.5 12 11 8 9.5 4 11Z" fill="currentColor" transform={`rotate(${option.icon.degrees} 8 8)`} />
          </svg>
        {:else if option.icon?.type === 'mapping'}
          <svg class="option-icon geometry-icon" viewBox="0 0 16 16" aria-hidden="true">
            <rect x="1" y="1" width="14" height="14" rx="2" fill="none" stroke="currentColor" stroke-opacity="0.5" />
            {#if option.icon.mode === 'sequence'}
              <path d="M4 4h8v4H4v4h8" fill="none" stroke="currentColor" stroke-opacity="0.6" />
              <path
                d="M4 4h.01M8 4h.01M12 4h.01M4 8h.01M8 8h.01M12 8h.01M4 12h.01M8 12h.01M12 12h.01"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              />
            {:else}
              <g transform={option.icon.mode === 'y' ? 'rotate(-90 8 8)' : undefined}>
                <path d="M3 3h2v10H3z" fill="currentColor" opacity="0.25" />
                <path d="M7 3h2v10H7z" fill="currentColor" opacity="0.6" />
                <path d="M11 3h2v10h-2z" fill="currentColor" />
              </g>
            {/if}
          </svg>
        {/if}
        {option.label}
      </button>
    {/each}
  </div>
</div>

<style>
  .control-group {
    margin-bottom: 1rem;
  }

  .option-group {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    outline: none;
  }

  .option-group strong {
    color: var(--color-text-secondary);
    white-space: nowrap;
  }

  .option-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .option-tag {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.25rem 0.6rem;
    border: 1px solid var(--color-border);
    border-radius: 999px;
    background: var(--color-bg-tag);
    color: var(--color-text-label);
    font-size: 0.8rem;
    cursor: pointer;
    transition: all 0.15s ease;
    user-select: none;
  }

  .option-icon {
    width: 1.5rem;
    height: 1rem;
    flex-shrink: 0;
  }

  .geometry-icon {
    width: 1rem;
  }

  .palette-icon,
  .gradient-icon {
    border-radius: 0.2rem;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 35%, transparent);
  }

  .gradient-icon {
    --gradient-start: #368bdf;
    --gradient-end: #f5ac51;
    background: linear-gradient(90deg, var(--gradient-start), var(--gradient-end));
  }

  .gradient-icon.via-black {
    background: linear-gradient(90deg, var(--gradient-start), #000, var(--gradient-end));
  }

  .palette-icon.solid {
    background: #368bdf;
  }

  .palette-icon.multiple {
    background: linear-gradient(90deg, #368bdf 33%, #f5ac51 33% 67%, #c25894 67%);
  }

  .palette-icon.rainbow {
    background: linear-gradient(90deg, #ef4656, #ffae36, #f8e448, #4ccb66, #3884fc, #b45cf0);
  }

  .palette-icon.spectrum {
    background:
      linear-gradient(180deg, #fff, transparent 53%, #171521),
      linear-gradient(90deg, #f14053, #f4d848, #43c676, #4489ed, #a24ee5);
  }

  .palette-icon.rotate {
    width: 1rem;
    margin-inline: 0.25rem;
    border-radius: 50%;
    background: conic-gradient(#ef4656, #ffae36, #f8e448, #4ccb66, #3884fc, #b45cf0, #ef4656);
  }

  .palette-icon.random {
    box-shadow: none;
    background:
      radial-gradient(circle at 16% 34%, #ef4656 2px, transparent 2.5px),
      radial-gradient(circle at 42% 76%, #3884fc 2px, transparent 2.5px),
      radial-gradient(circle at 65% 24%, #f5ac51 2px, transparent 2.5px),
      radial-gradient(circle at 90% 64%, #4ccb66 2px, transparent 2.5px);
  }

  .palette-icon.round-robin {
    background: linear-gradient(90deg, #368bdf 25%, #f5ac51 25% 50%, #c25894 50% 75%, #368bdf 75%);
  }

  .option-tag:hover {
    border-color: var(--color-accent);
    color: var(--color-accent);
    background: var(--color-accent-bg-light);
  }

  .option-tag:focus-visible {
    outline: 2px solid var(--color-accent-focus);
    outline-offset: 2px;
  }

  .option-tag.active {
    background: var(--color-accent);
    border-color: var(--color-accent);
    color: var(--color-bg-card);
  }

  .option-tag.active:hover {
    background: var(--color-accent-hover);
    border-color: var(--color-accent-hover);
    color: var(--color-bg-card);
  }
</style>
