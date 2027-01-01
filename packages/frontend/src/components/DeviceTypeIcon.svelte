<script lang="ts">
  import type { DeviceIcon } from '@sparkly/common';
  import { useI18n } from '$lib/i18n/i18n.svelte';

  let { icon }: { icon: DeviceIcon } = $props();
  const { t } = useI18n();

  const icons: Record<DeviceIcon, { outline: string; lights?: string }> = {
    string: {
      outline: 'M4 19c0-4 4-4 8-7s8-3 8-7',
      lights: 'M4 19h.01m3.5-3.9h.01m9-6.2h.01M20 5h.01',
    },
    curtain: {
      outline: 'M4 5h16M6 5v14m6-14v14m6-14v14',
      lights: 'M6 9h.01m0 5h.01m0 5h.01M12 9h.01m0 5h.01m0 5h.01M18 9h.01m0 5h.01m0 5h.01',
    },
    festoon: {
      outline:
        'M3 5q9 7 18 0M6 7v4m6-2.5V14m6-7v4M4 11h4v3a2 2 0 0 1-4 0zm6 3h4v3a2 2 0 0 1-4 0zm6-3h4v3a2 2 0 0 1-4 0z',
    },
    generic: {
      outline: 'M12 4v2m0 12v2M4 12h2m12 0h2',
      lights: 'M12 12h.01',
    },
  };
  const glyph = $derived(icons[icon]);
  const label = $derived(t(`deviceIcon.${icon}`));
</script>

<span class="device-icon" title={label}>
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
    role="img"
    aria-label={label}
  >
    <path d={glyph.outline} />
    {#if glyph.lights}
      <path d={glyph.lights} stroke-width="3" />
    {/if}
  </svg>
</span>

<style>
  .device-icon {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 2rem;
    height: 2rem;
    border-radius: 0.5rem;
    background: var(--color-accent-bg);
    color: var(--color-accent);
  }

  svg {
    width: 1.375rem;
    height: 1.375rem;
  }
</style>
