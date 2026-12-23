<script lang="ts">
  import type { RangeEffectParameter } from '@sparkly/common';

  interface Props {
    param: RangeEffectParameter;
    value: number;
    onchange: (value: number) => void;
    onregister?: (element: HTMLElement | null) => void;
  }

  let { param, value, onchange, onregister }: Props = $props();

  const percentOnTrack = (value: number, min: number, max: number) =>
    max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0;

  let step = $derived(param.step || 1);
  let fill = $derived(percentOnTrack(value, param.min, param.max));
  let referenceValue = $derived(param.presentation?.referenceValue);
  let referencePosition = $derived(
    referenceValue !== undefined && referenceValue >= param.min && referenceValue <= param.max
      ? percentOnTrack(referenceValue, param.min, param.max)
      : undefined
  );
  let signed = $derived(referenceValue === 0 && param.min < 0 && param.max > 0);

  function registerElement(node: HTMLElement) {
    onregister?.(node);
    return {
      destroy() {
        onregister?.(null);
      },
    };
  }

  function handleInput(event: Event & { currentTarget: HTMLInputElement }) {
    onchange(Number(event.currentTarget.value));
  }

  function commitValue(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget;
    if (input.validity.valid && Number.isFinite(input.valueAsNumber)) {
      onchange(input.valueAsNumber);
    } else {
      input.value = String(value);
    }
  }
</script>

<div class="control-group" title={param.description}>
  <div class="range-header">
    <label for={param.id}>{param.name}</label>
    <div class="range-value">
      <input
        type="number"
        aria-label={param.unit ? `${param.name} (${param.unit})` : param.name}
        min={param.min}
        max={param.max}
        {step}
        {value}
        onchange={commitValue}
        onkeydown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      {#if param.unit}<span aria-hidden="true">{param.unit}</span>{/if}
    </div>
  </div>
  <div class="range-control" data-track={param.presentation?.track} style:--fill={`${fill}%`}>
    {#if signed}
      <span class="range-sign" aria-hidden="true">−</span>
    {/if}
    <div class="slider">
      <div class="track" aria-hidden="true">
        {#if referencePosition !== undefined}
          <span class="reference" style:left={`${referencePosition}%`}></span>
        {/if}
      </div>
      <input
        use:registerElement
        id={param.id}
        type="range"
        min={param.min}
        max={param.max}
        {step}
        {value}
        aria-valuetext={param.unit ? `${value} ${param.unit}` : undefined}
        oninput={handleInput}
      />
    </div>
    {#if signed}
      <span class="range-sign" aria-hidden="true">+</span>
    {/if}
  </div>
</div>

<style>
  .control-group {
    margin-bottom: 1rem;
  }

  .range-header,
  .range-value,
  .range-control {
    display: flex;
    align-items: center;
  }

  .range-header {
    justify-content: space-between;
    gap: 0.5rem;
    color: var(--color-text-secondary);
  }

  label {
    font-weight: 600;
  }

  .range-value {
    gap: 0.25rem;
    flex-shrink: 0;
  }

  input[type='number'] {
    box-sizing: border-box;
    width: 7ch;
    padding: 0.15rem 0.3rem;
    border: 1px solid var(--color-border-input);
    border-radius: 4px;
    background: var(--color-bg-input);
    color: var(--color-text-primary);
    font: inherit;
    font-variant-numeric: tabular-nums;
    text-align: right;
    appearance: textfield;
  }

  input[type='number']::-webkit-inner-spin-button,
  input[type='number']::-webkit-outer-spin-button {
    appearance: none;
    margin: 0;
  }

  .range-control {
    --thumb-size: 16px;
    --track-background: linear-gradient(to right, var(--color-info) var(--fill), var(--color-range-track) var(--fill));
    gap: 0.25rem;
  }

  .range-control[data-track='brightness'] {
    --track-background: linear-gradient(to right, #161619, #fafafa);
  }

  .range-control[data-track='saturation'] {
    --track-background: linear-gradient(to right, #969696, #8b74ca, #7437e8);
  }

  .range-control[data-track='temperature'] {
    --track-background: linear-gradient(to right, #4488ef, #e1e4e9, #ef9b41);
  }

  .range-control[data-track='gain-red'] {
    --track-background: linear-gradient(to right, #ba9fa4, #cd6874, #d52543);
  }

  .range-control[data-track='gain-green'] {
    --track-background: linear-gradient(to right, #9fb6a5, #60ad73, #15843d);
  }

  .range-control[data-track='gain-blue'] {
    --track-background: linear-gradient(to right, #9faec1, #678fce, #265dd9);
  }

  .range-sign {
    width: 1ch;
    color: var(--color-text-secondary);
    text-align: center;
  }

  .slider {
    position: relative;
    flex: 1;
    min-width: 0;
  }

  .track {
    position: absolute;
    inset-inline: calc(var(--thumb-size) / 2);
    top: 50%;
    height: 6px;
    transform: translateY(-50%);
    border-radius: 3px;
    background: var(--track-background);
    box-shadow: inset 0 0 0 1px var(--color-swatch-ring);
    pointer-events: none;
  }

  .reference {
    position: absolute;
    top: calc(100% + 2px);
    width: 2px;
    height: 5px;
    transform: translateX(-50%);
    border-radius: 1px;
    background: var(--color-text-secondary);
  }

  input[type='range'] {
    position: relative;
    display: block;
    width: 100%;
    min-height: 28px;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    appearance: none;
    cursor: pointer;
  }

  input[type='range']::-webkit-slider-thumb {
    box-sizing: border-box;
    width: var(--thumb-size);
    height: var(--thumb-size);
    border: 2px solid #fff;
    border-radius: 50%;
    background: #222;
    box-shadow: 0 0 0 1px #222;
    appearance: none;
  }

  input[type='range']::-moz-range-thumb {
    box-sizing: border-box;
    width: var(--thumb-size);
    height: var(--thumb-size);
    border: 2px solid #fff;
    border-radius: 50%;
    background: #222;
    box-shadow: 0 0 0 1px #222;
  }

  input:focus-visible {
    outline: 2px solid var(--color-info);
    outline-offset: 1px;
  }

  @media (forced-colors: active) {
    .track {
      background: Canvas;
      outline: 1px solid CanvasText;
    }

    .reference {
      background: CanvasText;
      forced-color-adjust: none;
    }
  }
</style>
