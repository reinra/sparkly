<script lang="ts">
  import { EffectIcon } from '../utils/EffectFilters';

  let { icon }: { icon: EffectIcon } = $props();

  const outlines: Record<Exclude<EffectIcon, EffectIcon.Uniform>, string> = {
    [EffectIcon.String]: 'M3 12h18M6 10v4m6-4v4m6-4v4',
    [EffectIcon.Area]: 'M4 5h16v14H4z',
    [EffectIcon.XY]: 'M4 17h.1m3-9h.1m4 5h.1m5-7h.1m3 12h.1',
    [EffectIcon.Curtain]: 'M3 4h18M6 4v13m6-13v16m6-16v11M5 9h2m-2 7h2m4-6h2m-2 9h2m4-11h2m-2 6h2',
    [EffectIcon.Graph]:
      'm6 12 6-6 6 3M6 12l6 6 6-9M4.5 12a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0Zm6-6a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0Zm6 3a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0Zm-6 9a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0Z',
    [EffectIcon.Static]: 'M5 6h14v12H5z',
    [EffectIcon.Cyclic]: 'M19 11a7 7 0 1 0-2 6m2-10v4h-4',
    [EffectIcon.Restarting]: 'M4 5v14m4-5h7a4 4 0 0 0 0-8h-3m0 4-4 4 4 4',
    [EffectIcon.Ongoing]: 'M3 16h4l4-7 4 4 5-7m-5 0h5v5',
    [EffectIcon.Continuous]: 'M3 16c4 0 5-8 9-8s5 8 9 8',
    [EffectIcon.Discrete]: 'M5 15h.1m6-6h.1m7 4h.1',
    [EffectIcon.Mixed]: 'M3 15c4 0 5-7 9-7s5 7 9 7M7 6h.1m5 13h.1m6-12h.1',
    [EffectIcon.Random]: 'M5 5h14v14H5zM8 8h.1m4 4h.1m4 4h.1',
    [EffectIcon.Test]: 'M12 3v4m0 10v4M3 12h4m10 0h4m-9-6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z',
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
    <path d="M5 5h14v14H5z" fill="currentColor" />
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
