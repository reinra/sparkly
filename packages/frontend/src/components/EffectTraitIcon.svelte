<script lang="ts">
  import { EffectIcon } from '../utils/EffectFilters';

  let { icon }: { icon: EffectIcon } = $props();

  const outlines: Record<Exclude<EffectIcon, EffectIcon.Uniform>, string> = {
    [EffectIcon.String]: 'M3 12h18M6 10v4m6-4v4m6-4v4',
    [EffectIcon.Area]: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
    [EffectIcon.XY]: 'M4 17h.1m3-9h.1m4 5h.1m5-7h.1m3 12h.1',
    [EffectIcon.Curtain]: 'M3 4h18M6 4v13m6-13v16m6-16v11M5 9h2m-2 7h2m4-6h2m-2 9h2m4-11h2m-2 6h2',
    [EffectIcon.Graph]:
      'm6 12 6-6 6 3M6 12l6 6 6-9M4.5 12a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0Zm6-6a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0Zm6 3a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0Zm-6 9a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0Z',
    [EffectIcon.Static]: 'M8 4h8m-6 0v5l-3 3v2h10v-2l-3-3V4m-2 10v6',
    [EffectIcon.Cyclic]: 'M19 11a7 7 0 1 0-2 6m2-10v4h-4',
    [EffectIcon.Restarting]: 'M4 5v14m4-5h7a4 4 0 0 0 0-8h-3m0 4-4 4 4 4',
    [EffectIcon.Ongoing]: 'M3 16h4l4-7 4 4 5-7m-5 0h5v5',
    [EffectIcon.Continuous]: 'M3 16c4 0 5-8 9-8s5 8 9 8',
    [EffectIcon.Discrete]: 'M5 15h.1m6-6h.1m7 4h.1',
    [EffectIcon.Alternating]: 'M4 5v14m4-10v6m4-10v14m4-10v6m4-10v14',
    [EffectIcon.Mixed]: 'M3 15c4 0 5-7 9-7s5 7 9 7M7 6h.1m5 13h.1m6-12h.1',
    [EffectIcon.Deterministic]: 'M5 9h14M5 15h14',
    [EffectIcon.Random]: 'M3 6h4l10 12h4m-3-3 3 3-3 3M3 18h4l2.5-3m5-6L17 6h4m-3-3 3 3-3 3',
    [EffectIcon.Decorative]: 'm12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z',
    [EffectIcon.Test]: 'M12 3v4m0 10v4M3 12h4m10 0h4m-9-6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z',
    [EffectIcon.CycleSignal]: 'M5 21V4m0 1h14l-3 4 3 4H5',
    [EffectIcon.NoCycleSignal]: 'M5 21V4m0 1h14l-3 4 3 4H5M3 3l18 18',
    [EffectIcon.Stateful]: 'M8 3h8v4H8zM3 17h8v4H3zm10 0h8v4h-8zM7 17v-5h10v5m-5-5V7',
    [EffectIcon.Stateless]: 'M8 3h8v4H8zM3 17h8v4H3zm10 0h8v4h-8z',
    [EffectIcon.Grouping]: 'M3 7h18v10H3zM12 7v10M7.5 12h.1m9 0h.1',
    [EffectIcon.NoGrouping]: 'M3 9h6v6H3zm12 0h6v6h-6z',
    [EffectIcon.AutoRotate]: 'M20 8A8 8 0 0 0 6 5L3 8m0-4v4h4m-3 8a8 8 0 0 0 14 3l3-3m0 4v-4h-4',
    [EffectIcon.NoAutoRotate]: 'M20 8a8 8 0 0 0-8-4m-8 12a8 8 0 0 0 8 4m7-16 1 4-4 1M5 20l-1-4 4-1M3 3l18 18',
    [EffectIcon.Duration]: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 4v4l3 2',
  };
</script>

<svg
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.6"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if icon === EffectIcon.Uniform}
    <circle cx="12" cy="12" r="6" fill="currentColor" stroke="none" />
  {:else}
    <path d={outlines[icon]} />
  {/if}
</svg>

<style>
  svg {
    display: block;
    width: 1.1em;
    height: 1.1em;
    flex-shrink: 0;
  }
</style>
