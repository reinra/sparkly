<script lang="ts">
  import type { RangeEndpointIcons } from '@sparkly/common';

  import { useI18n } from '$lib/i18n/i18n.svelte';
  import type { TranslationKey } from '$lib/i18n/translations.generated';

  const { t } = useI18n();

  interface Glyph {
    label: TranslationKey;
    outline: string;
  }

  const glyphs: Record<RangeEndpointIcons, { min: Glyph; max: Glyph }> = {
    'leds-per-pixel': {
      min: { label: 'rangeEndpoint.oneLedPerPixel', outline: 'M8 7H6v10h2m8-10h2v10h-2M12 12h.1' },
      max: { label: 'rangeEndpoint.moreLedsPerPixel', outline: 'M5 7H3v10h2m14-10h2v10h-2M7 12h.1m4.9 0h.1m4.9 0h.1' },
    },
    'movie-loops': {
      min: {
        label: 'rangeEndpoint.oneMovieLoop',
        outline: 'M3 5h18v14H3zM6 5v14M18 5v14M3 10h3m12 0h3m-18 4h3m12 0h3M10 14a3 3 0 1 1 4-4l1 1m0-3v3h-3',
      },
      max: {
        label: 'rangeEndpoint.moreMovieLoops',
        outline:
          'M3 5h18v14H3zM6 5v14M18 5v14M3 10h3m12 0h3m-18 4h3m12 0h3M8 11a4.5 4.5 0 0 1 7-2l1 1m0-2v2h-2m2 3a4.5 4.5 0 0 1-7 2l-1-1m0 2v-2h2',
      },
    },
    'frame-rate': {
      min: { label: 'rangeEndpoint.fewerFramesPerSecond', outline: 'M2 8h6v8H2zM16 8h6v8h-6z' },
      max: { label: 'rangeEndpoint.moreFramesPerSecond', outline: 'M2 8h20v8H2zM7 8v8m5-8v8m5-8v8' },
    },
    'switch-interval': {
      min: { label: 'rangeEndpoint.lessTimeBetweenSwitches', outline: 'M3 12h18M9 8v8m6-8v8' },
      max: { label: 'rangeEndpoint.moreTimeBetweenSwitches', outline: 'M3 12h18M5 8v8m14-8v8' },
    },
    'static-hold': {
      min: { label: 'rangeEndpoint.shorterStaticHold', outline: 'M8 8v8m8-8v8M8 12h8' },
      max: { label: 'rangeEndpoint.longerStaticHold', outline: 'M3 8v8m18-8v8M3 12h18' },
    },
    'sequence-length': {
      min: { label: 'rangeEndpoint.shorterSequence', outline: 'M7 8h10v8H7zM12 8v8' },
      max: { label: 'rangeEndpoint.longerSequence', outline: 'M2 8h20v8H2zM7 8v8m5-8v8m5-8v8' },
    },
    'block-length': {
      min: { label: 'rangeEndpoint.shorterBlocks', outline: 'M7 9h10v6H7zM12 9v6' },
      max: { label: 'rangeEndpoint.longerBlocks', outline: 'M2 9h20v6H2zM7 9v6m5-6v6m5-6v6' },
    },
    'star-duration': {
      min: {
        label: 'rangeEndpoint.shorterStarDuration',
        outline: 'M9 3h6m-3 0v3M20 14a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM12 10a4 4 0 0 1 2.8 1.2',
      },
      max: {
        label: 'rangeEndpoint.longerStarDuration',
        outline: 'M9 3h6m-3 0v3M20 14a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM12 10a4 4 0 1 1-4 4',
      },
    },
    'twinkle-chance': {
      min: { label: 'rangeEndpoint.noTwinkling', outline: 'M12 5l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM4 20 20 4' },
      max: {
        label: 'rangeEndpoint.moreFrequentTwinkling',
        outline: 'M9 7l1.8 4.2L15 13l-4.2 1.8L9 19l-1.8-4.2L3 13l4.2-1.8zM18 3v6m-3-3h6m-2 8v4m-2-2h4',
      },
    },
    'raindrop-chance': {
      min: {
        label: 'rangeEndpoint.noNewRaindrops',
        outline: 'M12 4c-2 4-5 6-5 10a5 5 0 0 0 10 0c0-4-3-6-5-10ZM4 20 20 4',
      },
      max: {
        label: 'rangeEndpoint.moreFrequentRaindrops',
        outline:
          'M5 4C4 6 2 7.5 2 10a3 3 0 0 0 6 0C8 7.5 6 6 5 4Zm14 0c-1 2-3 3.5-3 6a3 3 0 0 0 6 0c0-2.5-2-4-3-6Zm-7 8c-1 2-3 3.5-3 6a3 3 0 0 0 6 0c0-2.5-2-4-3-6Z',
      },
    },
    'dark-areas': {
      min: {
        label: 'rangeEndpoint.noDarkAreas',
        outline:
          'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4',
      },
      max: {
        label: 'rangeEndpoint.allLedsOff',
        outline:
          'M9.2 9.2a4 4 0 0 0 5.6 5.6M11 8.1a4 4 0 0 1 4.9 4.9M12 3v2m0 14v2M3 12h2m14 0h2M5.6 18.4 7 17M17 7l1.4-1.4M4 4l16 16',
      },
    },
    'hue-step': {
      min: { label: 'rangeEndpoint.smallHueChangePerStep', outline: 'M9 10a4 4 0 0 1 5-1.5m-2.5 1.2L14 8.5l-1-2' },
      max: { label: 'rangeEndpoint.largeHueChangePerStep', outline: 'M12 8a4 4 0 0 1 0 8m2-2-2 2 2 2' },
    },
    'gamma-curve': {
      min: { label: 'rangeEndpoint.lighterMidtones', outline: 'M4 20C6 10 11 6 20 4' },
      max: { label: 'rangeEndpoint.darkerMidtones', outline: 'M4 20C13 18 18 14 20 4' },
    },
    'worm-count': {
      min: { label: 'rangeEndpoint.oneWorm', outline: 'M12 12h.1' },
      max: { label: 'rangeEndpoint.fiveWorms', outline: 'M4 12h.1M8 12h.1M12 12h.1M16 12h.1M20 12h.1' },
    },
    'trail-length': {
      min: { label: 'rangeEndpoint.shortTrail', outline: 'M15 12h4' },
      max: { label: 'rangeEndpoint.longTrail', outline: 'M6 12h.1M9 12h.1M12 12h1m2 0h4' },
    },
    'snow-trail-length': {
      min: { label: 'rangeEndpoint.noTrail', outline: '' },
      max: { label: 'rangeEndpoint.longTrail', outline: '' },
    },
  };

  let { design, end }: { design: RangeEndpointIcons; end: 'min' | 'max' } = $props();
  const glyph = $derived(glyphs[design][end]);
</script>

<span class="range-endpoint-icon" title={t(glyph.label)} aria-hidden="true">
  <svg viewBox="0 0 24 24" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
    {#if design === 'hue-step'}
      <path d="M12 2.5a9.5 9.5 0 0 1 8.23 14.25" stroke="#d76b40" />
      <path d="M20.23 16.75a9.5 9.5 0 0 1-16.46 0" stroke="#379c67" />
      <path d="M3.77 16.75A9.5 9.5 0 0 1 12 2.5" stroke="#8175e5" />
    {/if}
    {#if design === 'gamma-curve'}
      <path d="M4 4v16h16" opacity=".55" stroke="currentColor" />
    {/if}
    {#if design === 'snow-trail-length'}
      <g fill="var(--track-color, currentColor)" stroke="currentColor" stroke-width=".75">
        {#if end === 'max'}
          <circle cx="4" cy="12" r="1" opacity=".3" />
          <circle cx="8" cy="12" r="1.25" opacity=".5" />
          <circle cx="12" cy="12" r="1.5" opacity=".7" />
        {/if}
        <circle cx={end === 'min' ? 12 : 18} cy="12" r="2.75" />
      </g>
    {:else}
      <path d={glyph.outline} stroke="currentColor" />
    {/if}
  </svg>
</span>

<style>
  .range-endpoint-icon {
    display: grid;
    flex-shrink: 0;
    height: 28px;
    place-items: center;
    color: var(--color-text-secondary);
  }

  svg {
    width: 20px;
    height: 20px;
  }
</style>
