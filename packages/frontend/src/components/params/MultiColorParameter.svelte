<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';

  import { ColorMode, type MultiColorEffectParameter, type ColorValue } from '@sparkly/common';
  import ColorColorPicker from '../ColorColorPicker.svelte';
  import { formatHslDisplay } from '../../utils/HslUtils';
  import { formatRgbDisplay } from '../../utils/RgbUtils';

  const { t } = useI18n();

  interface Props {
    param: MultiColorEffectParameter;
    value: ColorValue[];
    onchange: (value: ColorValue[]) => void;
    onregister?: (element: HTMLElement | null) => void;
  }

  let { param, value, onchange, onregister }: Props = $props();

  let containerEl: HTMLElement | null = null;
  let listEl: HTMLDivElement;
  let drag: { pointerId: number; fromIndex: number } | null = $state(null);
  let dragOverIndex: number | null = $state(null);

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
    const firstFocusable = containerEl?.querySelector('button, [tabindex="0"]') as HTMLElement | null;
    firstFocusable?.focus();
  }

  function cloneColorValue(cv: ColorValue): ColorValue {
    if (cv.mode === ColorMode.HSL) {
      return { mode: ColorMode.HSL, hsl: { ...cv.hsl } };
    }
    return { mode: ColorMode.RGB, rgb: { ...cv.rgb } };
  }

  function cloneColors(): ColorValue[] {
    return value.map(cloneColorValue);
  }

  function updateColor(colorIndex: number, newColor: ColorValue) {
    const colors = cloneColors();
    colors[colorIndex] = cloneColorValue(newColor);
    onchange(colors);
  }

  function addColor() {
    const colors = cloneColors();
    colors.push(cloneColorValue(colors[colors.length - 1]));
    onchange(colors);
  }

  function removeColor(colorIndex: number) {
    if (value.length <= 1) return;
    const colors = cloneColors();
    colors.splice(colorIndex, 1);
    onchange(colors);
  }

  function startDrag(event: PointerEvent, colorIndex: number) {
    if (event.button !== 0 || drag || value.length < 2) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag = { pointerId: event.pointerId, fromIndex: colorIndex };
  }

  function getDropIndex(event: PointerEvent): number | null {
    const { clientX, clientY } = event;
    const { left, right, top, bottom } = listEl.getBoundingClientRect();
    if (clientX < left || clientX > right || clientY < top || clientY > bottom) return null;

    const index = Array.from(listEl.children).findIndex((row) => clientY <= row.getBoundingClientRect().bottom);
    return index === -1 ? null : index;
  }

  function updateDrag(event: PointerEvent) {
    if (drag?.pointerId !== event.pointerId) return;
    const nextIndex = getDropIndex(event);
    dragOverIndex = nextIndex === drag.fromIndex ? null : nextIndex;
  }

  function finishDrag(event: PointerEvent) {
    if (drag?.pointerId !== event.pointerId) return;
    const { fromIndex } = drag;
    const toIndex = getDropIndex(event);
    cancelDrag(event);
    if (toIndex === null || toIndex === fromIndex || fromIndex >= value.length) return;

    const colors = cloneColors();
    const [moved] = colors.splice(fromIndex, 1);
    colors.splice(toIndex, 0, moved);
    onchange(colors);
  }

  function cancelDrag(event: PointerEvent) {
    if (drag?.pointerId !== event.pointerId) return;
    drag = null;
    dragOverIndex = null;
  }

  function formatColorDisplay(cv: ColorValue): string {
    if (cv.mode === ColorMode.HSL) {
      return formatHslDisplay(cv.hsl);
    }
    return formatRgbDisplay(cv.rgb);
  }

  function handleListKeyDown(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;

    const target = event.target as HTMLElement;
    const row = target.closest('.multi-color-row') as HTMLElement | null;
    if (!row) return;

    const rows = Array.from(containerEl?.querySelectorAll('.multi-color-row') ?? []);
    const currentIndex = rows.indexOf(row);
    if (currentIndex === -1) return;

    const nextIndex = event.key === 'ArrowDown' ? currentIndex + 1 : currentIndex - 1;

    // At boundary, let the event propagate to parent for inter-parameter navigation
    if (nextIndex < 0 || nextIndex >= rows.length) return;

    event.preventDefault();
    event.stopPropagation();

    const targetRow = rows[nextIndex] as HTMLElement;
    const focusables = Array.from(targetRow.querySelectorAll('button, [tabindex="0"]')) as HTMLElement[];
    const currentFocusables = Array.from(row.querySelectorAll('button, [tabindex="0"]')) as HTMLElement[];
    const focusIndex = currentFocusables.indexOf(target);

    if (focusIndex >= 0 && focusIndex < focusables.length) {
      focusables[focusIndex]?.focus();
    } else {
      (focusables[0] ?? targetRow)?.focus();
    }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  use:setupContainer
  class="control-group multi-color-group"
  tabindex="-1"
  title={param.description}
  role="list"
  aria-label={param.name}
  onfocus={handleContainerFocus}
  onkeydown={handleListKeyDown}
>
  <div class="multi-color-label"><strong>{param.name}</strong></div>
  <div class="multi-color-list" bind:this={listEl}>
    {#each value as color, colorIndex}
      {@const colorTriggerId = `color-picker-${param.id}-${colorIndex}`}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <div
        class="multi-color-row"
        class:drag-source={drag?.fromIndex === colorIndex}
        class:drag-over={dragOverIndex === colorIndex}
        onclick={(e) => {
          const target = e.target as HTMLElement;
          if (
            target.closest('.drag-handle') ||
            target.closest('.multi-color-remove') ||
            target.closest('.color-picker-cell')
          )
            return;
          e.stopPropagation();
          document.getElementById(colorTriggerId)?.click();
        }}
        role="listitem"
      >
        <span
          class="drag-handle"
          title={t('multiColorParameter.dragToReorder')}
          aria-hidden="true"
          onpointerdown={(e) => startDrag(e, colorIndex)}
          onpointermove={updateDrag}
          onpointerup={finishDrag}
          onpointercancel={cancelDrag}
          onlostpointercapture={cancelDrag}>⠿</span
        >
        <div class="color-picker-cell">
          <ColorColorPicker
            triggerId={colorTriggerId}
            value={color}
            fullWidth={false}
            showValueLabel={false}
            on:change={(event) => updateColor(colorIndex, event.detail)}
          />
        </div>
        <span class="mode-badge">{color.mode === ColorMode.HSL ? 'HSL' : 'RGB'}</span>
        <span class="color-readout">
          {formatColorDisplay(color)}
        </span>
        {#if value.length > 1}
          <button
            class="multi-color-remove"
            title={t('multiColorParameter.removeColor')}
            aria-label={t('colorParameter.removeIndexed', { index: colorIndex + 1 })}
            onclick={() => removeColor(colorIndex)}>✕</button
          >
        {:else}
          <span class="multi-color-remove-spacer"></span>
        {/if}
      </div>
    {/each}
  </div>
  <button class="multi-color-add" onclick={addColor}>{t('multiColorParameter.addColor')}</button>
</div>

<style>
  .control-group {
    margin-bottom: 1rem;
  }

  .multi-color-group {
    display: block;
    padding: 0.35rem 0;
    outline: none;
  }

  .multi-color-label {
    color: var(--color-text-secondary);
    margin-bottom: 0.4rem;
  }

  .multi-color-list {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .multi-color-row {
    display: grid;
    grid-template-columns: auto auto auto 1fr auto;
    gap: 0.5rem;
    align-items: center;
    padding: 0.2rem 0.3rem;
    border-radius: 0.4rem;
    cursor: pointer;
    transition: background 0.15s ease;
  }

  .multi-color-row:hover {
    background: var(--color-bg-subtle);
  }

  .multi-color-row.drag-over {
    background: var(--color-accent-bg-light);
    outline: 2px dashed var(--color-accent);
    outline-offset: -2px;
  }

  .multi-color-row.drag-source {
    opacity: 0.6;
  }

  .drag-handle {
    cursor: grab;
    color: var(--color-drag-handle);
    font-size: 1.1rem;
    line-height: 1;
    user-select: none;
    touch-action: none;
    padding: 0 0.1rem;
  }

  .drag-handle:active {
    cursor: grabbing;
  }

  .drag-handle:hover {
    color: var(--color-text-muted);
  }

  .color-picker-cell {
    justify-self: start;
    width: max-content;
  }

  .color-picker-cell :global(.swatch-button) {
    width: auto;
  }

  .mode-badge {
    font-size: 0.7rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-text-muted);
    background: var(--color-mode-badge-bg);
    border-radius: 0.3rem;
    padding: 0.1rem 0.35rem;
    line-height: 1.2;
    user-select: none;
  }

  .color-readout {
    font-size: 0.85rem;
    color: var(--color-text-strong);
    font-family: 'Space Grotesk', 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
    white-space: nowrap;
    justify-self: end;
    text-align: right;
  }

  .multi-color-remove {
    background: none;
    border: 1px solid transparent;
    border-radius: 0.3rem;
    color: var(--color-drag-handle);
    cursor: pointer;
    font-size: 0.85rem;
    padding: 0.15rem 0.35rem;
    transition: all 0.15s ease;
    line-height: 1;
  }

  .multi-color-remove:hover {
    color: var(--color-accent-hover);
    border-color: var(--color-accent-hover);
    background: var(--color-accent-bg-light);
  }

  .multi-color-remove-spacer {
    width: 28px;
  }

  .multi-color-add {
    margin-top: 0.35rem;
    padding: 0.3rem 0.7rem;
    border: 1px dashed var(--color-border-swatch);
    border-radius: 999px;
    background: var(--color-bg-card-hover);
    color: var(--color-text-muted);
    font-size: 0.8rem;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .multi-color-add:hover {
    border-color: var(--color-accent);
    color: var(--color-accent);
    background: var(--color-accent-bg-light);
  }

  .multi-color-add:focus-visible {
    outline: 2px solid var(--color-accent-focus);
    outline-offset: 2px;
  }
</style>
