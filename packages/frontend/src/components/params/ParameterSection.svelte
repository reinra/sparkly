<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import type { ParameterSection, ParameterSectionIcon } from '@sparkly/common';

  interface Props {
    section: ParameterSection;
    /** localStorage key scoped to the device, panel, effect type, and section. */
    preferenceKey: string;
    children: Snippet;
  }

  let { section, preferenceKey, children }: Props = $props();
  const id = $props.id();
  let preference = $state<boolean>();
  const expanded = $derived(preference ?? section.defaultExpanded);

  const icons: Record<ParameterSectionIcon, string> = {
    palette:
      'M12 3a9 9 0 1 0 0 18h1.5a2 2 0 0 0 1.5-3.3 1.4 1.4 0 0 1 1-2.4h2a3 3 0 0 0 3-3A9 9 0 0 0 12 3Z M7 11h.01 M10 7h.01 M15 7h.01 M18 11h.01',
    sliders: 'M4 6h6m4 0h6M10 3v6M4 12h10m4 0h2m-6-3v6M4 18h2m4 0h10M6 15v6',
    repeat: 'm16 2 4 4-4 4M4 11V9a3 3 0 0 1 3-3h13M8 22l-4-4 4-4m12-1v2a3 3 0 0 1-3 3H4',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
    film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4m-4 6h4m8-6h4m-4 6h4',
    curve: 'M3 4v16h17M6 17c7 0 6-10 13-10',
  };

  onMount(() => {
    try {
      const stored = localStorage.getItem(preferenceKey);
      if (stored === 'true' || stored === 'false') preference = stored === 'true';
    } catch {
      // Storage can be unavailable in the browser.
    }
  });

  function toggle() {
    preference = !expanded;
    try {
      localStorage.setItem(preferenceKey, String(preference));
    } catch {
      // The section remains usable when storage is unavailable.
    }
  }
</script>

<div class="parameter-section" class:palette-section={section.icon === 'palette'}>
  <button type="button" id={`${id}-heading`} aria-expanded={expanded} aria-controls={`${id}-controls`} onclick={toggle}>
    {#if section.icon}
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={icons[section.icon]} />
      </svg>
    {/if}
    <span>{section.label}</span>
    <svg class="chevron" class:expanded viewBox="0 0 24 24" aria-hidden="true">
      <path d="m9 6 6 6-6 6" />
    </svg>
  </button>
  <div class="section-controls" id={`${id}-controls`} role="group" aria-labelledby={`${id}-heading`} hidden={!expanded}>
    {@render children()}
  </div>
</div>

<style>
  .parameter-section {
    margin-block: 0.4rem;
    border: 1px solid var(--color-border);
    border-radius: 0.375rem;
    background: var(--color-bg-subtle);
  }

  button {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.35rem 0.5rem;
    border: 0;
    border-radius: inherit;
    background: var(--color-bg-muted);
    color: inherit;
    font: inherit;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
  }

  button[aria-expanded='true'] {
    border-end-start-radius: 0;
    border-end-end-radius: 0;
  }

  .section-controls {
    padding: 0.25rem 0.5rem;
    border-top: 1px solid var(--color-border-subtle);
  }

  .palette-section .section-controls {
    --color-parameter-margin: 0;
    --color-parameter-padding: 0.18rem;
  }

  svg {
    flex: none;
    width: 1rem;
    height: 1rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .chevron {
    margin-inline-start: auto;
  }

  .chevron.expanded {
    transform: rotate(90deg);
  }
</style>
