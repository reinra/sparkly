<script lang="ts">
  import type { BooleanEffectParameter, BooleanIcon } from '@sparkly/common';

  const icons: Record<BooleanIcon, { outline: string; fill?: string }> = {
    'reverse-led-order': {
      outline: 'M4 6h16m-3-3 3 3-3 3M20 18H4m3-3-3 3 3 3M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1',
    },
    'reverse-sequence-preview': {
      outline: 'M3 5h18v14H3zM17 10H7m2-2-2 2 2 2m-2 3h.1m3.2 0h.1m3.2 0h.1m3.2 0h.1',
    },
    'reverse-first-led-string': {
      outline: 'M19 5H5m2-2-2 2 2 2M5 11h.1m4.5 0h.1m4.5 0h.1m4.5 0h.1M5 18h.1m4.5 0h.1m4.5 0h.1m4.5 0h.1',
    },
    'cycle-effects': {
      outline: 'M4 11a8 8 0 0 1 14-4l2 2m0-5v5h-5m5 4a8 8 0 0 1-14 4l-2-2m0 5v-5h5',
    },
    'invert-colors': {
      outline: 'M10 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm12 0a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
      fill: 'M6 8a4 4 0 0 0 0 8ZM18 8a4 4 0 0 1 0 8Z',
    },
  };

  interface Props {
    param: BooleanEffectParameter;
    value: boolean;
    onchange: (value: boolean) => void;
    onregister?: (element: HTMLElement | null) => void;
  }

  let { param, value, onchange, onregister }: Props = $props();
  const icon = $derived(param.icon ? icons[param.icon] : undefined);

  function registerElement(node: HTMLElement) {
    onregister?.(node);
    return {
      destroy() {
        onregister?.(null);
      },
    };
  }

  function handleChange(event: Event & { currentTarget: HTMLInputElement }) {
    onchange(event.currentTarget.checked);
  }
</script>

<div class="control-group checkbox-group" title={param.description}>
  <label>
    <input use:registerElement type="checkbox" checked={value} onchange={handleChange} />
    {#if icon}
      <svg class="boolean-icon" viewBox="0 0 24 24" aria-hidden="true">
        {#if icon.fill}
          <path d={icon.fill} fill="currentColor" />
        {/if}
        <path
          d={icon.outline}
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    {/if}
    <strong>{param.name}</strong>
  </label>
</div>

<style>
  .control-group {
    margin-bottom: 1rem;
  }

  .checkbox-group label {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    cursor: pointer;
    transition: opacity 0.2s ease;
  }

  .boolean-icon {
    width: 1.125rem;
    height: 1.125rem;
    flex-shrink: 0;
  }

  input[type='checkbox'] {
    width: 20px;
    height: 20px;
    cursor: pointer;
    transition: outline 0.2s ease;
  }

  input[type='checkbox']:focus {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
</style>
