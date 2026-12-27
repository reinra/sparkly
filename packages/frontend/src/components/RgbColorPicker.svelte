<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';

  import { createEventDispatcher, onMount, onDestroy } from 'svelte';
  import type { Hsl, RgbFloat } from '@sparkly/common';
  import { hslToRgbFloat } from '../utils/ColorConvert';
  import { COLOR_PRESETS, handlePresetGridKeydown, type ColorPreset } from '../utils/ColorPresets';

  const { t } = useI18n();

  interface Props {
    value: RgbFloat;
    disabled?: boolean;
    fullWidth?: boolean;
    showValueLabel?: boolean;
    triggerId?: string;
  }

  const dispatch = createEventDispatcher<{ change: RgbFloat; ready: HTMLButtonElement | null }>();

  let { value, disabled = false, fullWidth = true, showValueLabel = true, triggerId }: Props = $props();

  const INITIAL_COLOR: RgbFloat = { red: 0, green: 0, blue: 0 };
  let internalValue: RgbFloat = $state(INITIAL_COLOR);
  let isOpen = $state(false);
  let containerElement: HTMLDivElement | null = null;
  let swatchButton: HTMLButtonElement | null = null;

  const clamp = (val: number, min = 0, max = 1) => Math.min(max, Math.max(min, val));

  function areRgbEqual(a: RgbFloat, b: RgbFloat) {
    const EPSILON = 0.0001;
    return (
      Math.abs(a.red - b.red) < EPSILON && Math.abs(a.green - b.green) < EPSILON && Math.abs(a.blue - b.blue) < EPSILON
    );
  }

  $effect(() => {
    if (!areRgbEqual(internalValue, value)) {
      internalValue = value;
    }
  });

  const toCssRgb = (color: RgbFloat) => {
    const r = Math.round(clamp(color.red) * 255);
    const g = Math.round(clamp(color.green) * 255);
    const b = Math.round(clamp(color.blue) * 255);
    return `rgb(${r}, ${g}, ${b})`;
  };

  const red8bit = $derived(Math.round(clamp(internalValue.red) * 255));
  const green8bit = $derived(Math.round(clamp(internalValue.green) * 255));
  const blue8bit = $derived(Math.round(clamp(internalValue.blue) * 255));
  const swatchColor = $derived(toCssRgb(internalValue));

  const redGradient = $derived(
    `linear-gradient(90deg, rgb(0, ${green8bit}, ${blue8bit}), rgb(255, ${green8bit}, ${blue8bit}))`
  );
  const greenGradient = $derived(
    `linear-gradient(90deg, rgb(${red8bit}, 0, ${blue8bit}), rgb(${red8bit}, 255, ${blue8bit}))`
  );
  const blueGradient = $derived(
    `linear-gradient(90deg, rgb(${red8bit}, ${green8bit}, 0), rgb(${red8bit}, ${green8bit}, 255))`
  );

  function toggleOpen() {
    if (disabled) return;
    isOpen = !isOpen;
  }

  function closePicker() {
    isOpen = false;
  }

  function handleDocumentClick(event: MouseEvent) {
    if (!isOpen) return;
    if (!containerElement) return;
    if (containerElement.contains(event.target as Node)) return;
    closePicker();
  }

  function handleKeydown(event: KeyboardEvent) {
    if (!isOpen) return;
    if (event.key === 'Escape') {
      closePicker();
    }
  }

  onMount(() => {
    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('keydown', handleKeydown);
    return () => {
      document.removeEventListener('click', handleDocumentClick);
      document.removeEventListener('keydown', handleKeydown);
    };
  });

  $effect(() => {
    dispatch('ready', swatchButton);
  });

  onDestroy(() => {
    dispatch('ready', null);
  });

  function handleSliderChange(key: keyof RgbFloat, rawValue: number) {
    const normalized = rawValue / 255;
    const nextValue: RgbFloat = {
      ...internalValue,
      [key]: clamp(normalized),
    } as RgbFloat;
    internalValue = nextValue;
    dispatch('change', nextValue);
  }

  function formatDisplay(color: RgbFloat) {
    return `${Math.round(clamp(color.red) * 255)} / ${Math.round(clamp(color.green) * 255)} / ${Math.round(clamp(color.blue) * 255)}`;
  }

  // ── Preset selection ──

  let presetButtons: HTMLButtonElement[] = $state([]);
  let focusedPresetIndex = $state(-1);

  const toCssHsl = (color: Hsl) => {
    const hue = Math.round(clamp(color.hue) * 360);
    const sat = Math.round(clamp(color.saturation) * 100);
    const lit = Math.round(clamp(color.lightness) * 100);
    return `hsl(${hue}deg ${sat}% ${lit}%)`;
  };

  function selectPreset(preset: ColorPreset) {
    const nextValue: RgbFloat = hslToRgbFloat(preset.hsl);
    internalValue = nextValue;
    dispatch('change', nextValue);
  }

  function isPresetActive(preset: ColorPreset): boolean {
    const presetRgb = hslToRgbFloat(preset.hsl);
    return areRgbEqual(internalValue, presetRgb);
  }

  function focusPreset(index: number) {
    focusedPresetIndex = index;
    presetButtons[index]?.focus();
  }

  function handlePresetKeydown(event: KeyboardEvent, index: number) {
    handlePresetGridKeydown(event, index, COLOR_PRESETS.length, focusPreset);
  }
</script>

<div class={`rgb-picker${fullWidth ? '' : ' compact'}`} bind:this={containerElement}>
  <button
    type="button"
    class={`swatch-button${fullWidth ? '' : ' compact'}`}
    id={triggerId}
    aria-haspopup="dialog"
    aria-expanded={isOpen}
    aria-label={t('rgbColorPicker.selectColor')}
    {disabled}
    onclick={toggleOpen}
    bind:this={swatchButton}
  >
    <span class="swatch" style={`background: ${swatchColor};`}></span>
    {#if showValueLabel}
      <span class="swatch-label">{formatDisplay(internalValue)}</span>
    {/if}
  </button>

  {#if isOpen}
    <div class="picker-panel" role="dialog" aria-label={t('rgbColorPicker.rgbColorPicker')}>
      <div class="preset-grid" role="toolbar" aria-label={t('rgbColorPicker.presetColors')}>
        {#each COLOR_PRESETS as preset, i}
          <button
            type="button"
            class="preset-swatch"
            class:active={isPresetActive(preset)}
            title={t(preset.name)}
            aria-label={t(preset.name)}
            tabindex={focusedPresetIndex === i || (focusedPresetIndex === -1 && i === 0) ? 0 : -1}
            style="background: {toCssHsl(preset.hsl)};{preset.hsl.lightness >= 0.95 ? ' border-color: #bbb;' : ''}"
            onclick={() => selectPreset(preset)}
            onkeydown={(e) => handlePresetKeydown(e, i)}
            bind:this={presetButtons[i]}
          ></button>
        {/each}
      </div>

      <div class="slider-group">
        <label for="red-slider">{t('rgbColorPicker.red')}</label>
        <div class="slider-row">
          <input
            id="red-slider"
            type="range"
            min="0"
            max="255"
            value={red8bit}
            style={`background: ${redGradient};`}
            oninput={(event) => handleSliderChange('red', Number(event.currentTarget.value))}
          />
          <span>{red8bit}</span>
        </div>
      </div>

      <div class="slider-group">
        <label for="green-slider">{t('rgbColorPicker.green')}</label>
        <div class="slider-row">
          <input
            id="green-slider"
            type="range"
            min="0"
            max="255"
            value={green8bit}
            style={`background: ${greenGradient};`}
            oninput={(event) => handleSliderChange('green', Number(event.currentTarget.value))}
          />
          <span>{green8bit}</span>
        </div>
      </div>

      <div class="slider-group">
        <label for="blue-slider">{t('rgbColorPicker.blue')}</label>
        <div class="slider-row">
          <input
            id="blue-slider"
            type="range"
            min="0"
            max="255"
            value={blue8bit}
            style={`background: ${blueGradient};`}
            oninput={(event) => handleSliderChange('blue', Number(event.currentTarget.value))}
          />
          <span>{blue8bit}</span>
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  .rgb-picker {
    position: relative;
    display: inline-block;
    width: 100%;
  }

  .rgb-picker.compact {
    width: auto;
  }

  .swatch-button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.35rem 0.5rem;
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    background: var(--color-bg-card);
    cursor: pointer;
    transition:
      border-color 0.2s ease,
      box-shadow 0.2s ease;
  }

  .swatch-button.compact {
    width: auto;
    min-width: 0;
    padding: 0.2rem 0.4rem;
  }

  .swatch-button:focus-visible {
    outline: 2px solid var(--color-accent-focus-strong);
    outline-offset: 3px;
  }

  .swatch-button:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  .swatch {
    width: 32px;
    height: 32px;
    border-radius: 0.45rem;
    border: 1px solid var(--color-border-swatch);
    flex-shrink: 0;
  }

  .swatch-button.compact .swatch {
    width: 28px;
    height: 28px;
  }

  .swatch-label {
    font-size: 0.9rem;
    color: var(--color-text-strong);
    font-family: 'Space Grotesk', 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
  }

  /* ── Preset grid ── */

  .preset-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 0.6rem 0.75rem;
    border-bottom: 1px solid var(--color-border-light);
  }

  .preset-swatch {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 2px solid transparent;
    padding: 0;
    cursor: pointer;
    transition:
      transform 0.1s,
      border-color 0.15s,
      box-shadow 0.15s;
    box-shadow: inset 0 0 0 1px var(--color-swatch-ring);
  }

  .preset-swatch:hover {
    transform: scale(1.18);
    border-color: var(--color-accent);
  }

  .preset-swatch.active {
    border-color: var(--color-accent);
    box-shadow:
      inset 0 0 0 1px var(--color-swatch-ring),
      0 0 0 2px var(--color-accent-focus);
  }

  .preset-swatch:focus-visible {
    outline: 2px solid var(--color-accent-focus-strong);
    outline-offset: 2px;
  }

  .picker-panel {
    position: absolute;
    z-index: 10;
    top: calc(100% + 0.35rem);
    left: 0;
    width: min(320px, 100%);
    padding: 0;
    overflow: hidden;
    border-radius: 0.75rem;
    border: 1px solid var(--color-border);
    background: var(--color-bg-card);
    box-shadow: var(--shadow-picker);
  }

  .rgb-picker.compact .picker-panel {
    width: min(320px, calc(100vw - 2rem));
  }

  .slider-group {
    padding: 0 1rem;
  }

  .slider-group:first-of-type {
    padding-top: 1rem;
  }

  .slider-group:last-of-type {
    padding-bottom: 1rem;
  }

  .slider-group + .slider-group {
    margin-top: 0.75rem;
  }

  .slider-group label {
    display: block;
    margin-bottom: 0.4rem;
    font-size: 0.85rem;
    color: var(--color-text-label);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .slider-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .slider-row input[type='range'] {
    flex: 1;
    appearance: none;
    height: 16px;
    border-radius: 999px;
    outline: none;
    background: var(--color-range-track);
    cursor: pointer;
  }

  .slider-row input[type='range']::-webkit-slider-thumb {
    appearance: none;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--color-accent);
    border: 2px solid var(--color-bg-card);
    box-shadow: 0 0 4px rgba(0, 0, 0, 0.3);
  }

  .slider-row span {
    width: 60px;
    text-align: right;
    font-size: 0.85rem;
    color: var(--color-text-strong);
  }

  @media (max-width: 480px) {
    .picker-panel {
      width: 100%;
    }
  }
</style>
