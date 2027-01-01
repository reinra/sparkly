<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';

  import { RangeTrack, type RangeEffectParameter } from '@sparkly/common';
  import RangeEndpointIcon from './RangeEndpointIcon.svelte';

  const { t } = useI18n();

  interface Props {
    param: RangeEffectParameter;
    value: number;
    warning?: string;
    stepColors?: (string | undefined)[];
    trackColor?: string;
    disabled?: boolean;
    onchange: (value: number) => void;
    onregister?: (element: HTMLElement | null) => void;
  }

  let { param, value, warning, stepColors, trackColor, disabled = false, onchange, onregister }: Props = $props();

  const percentOnTrack = (value: number, min: number, max: number) =>
    max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0;

  let step = $derived(param.step || 1);
  let presentation = $derived(param.presentation);
  let track = $derived(presentation?.track);
  let snowTrail = $derived(presentation?.endpointIcons === 'snow-trail-length');
  let noTrail = $derived(snowTrail && value === 0);
  let displayScale = $derived(track === RangeTrack.HUE ? 360 : 1);
  let unit = $derived(track === RangeTrack.HUE ? '°' : param.unit);
  let displayValue = $derived(scaleValue(value, displayScale));
  let fill = $derived(percentOnTrack(value, param.min, param.max));
  let referenceValue = $derived(presentation?.referenceValue);
  let referencePosition = $derived(
    referenceValue !== undefined && referenceValue >= param.min && referenceValue <= param.max
      ? percentOnTrack(referenceValue, param.min, param.max)
      : undefined
  );
  let signed = $derived(referenceValue === 0 && param.min < 0 && param.max > 0);
  let tickCount = $derived(track === RangeTrack.DISCRETE ? Math.round((param.max - param.min) / step) + 1 : 0);
  let coloredSteps = $derived(tickCount > 1 && Boolean(stepColors?.length));
  let activeStep = $derived(Math.round((value - param.min) / step));
  let referenceText = $derived(
    referenceValue === undefined ? '' : formatValue(scaleValue(referenceValue, displayScale), unit)
  );

  function scaleValue(value: number, scale: number) {
    return scale === 1 ? value : Number((value * scale).toPrecision(12));
  }

  function formatValue(value: number, unit: string | undefined) {
    if (!unit) return String(value);
    return unit === '×' || unit === '°' || unit === '%' ? `${value}${unit}` : `${value} ${unit}`;
  }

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
      onchange(scaleValue(input.valueAsNumber, 1 / displayScale));
    } else {
      input.value = String(displayValue);
    }
  }
</script>

<div class="control-group" title={param.description}>
  <span id={`${param.id}-description`} hidden>{param.description}</span>
  <div class="range-header">
    <label for={param.id}>{param.name}</label>
    <div class="range-value">
      <input
        type="number"
        aria-label={unit ? `${param.name} (${unit})` : param.name}
        aria-describedby={warning ? `${param.id}-warning` : undefined}
        min={scaleValue(param.min, displayScale)}
        max={scaleValue(param.max, displayScale)}
        step={scaleValue(step, displayScale)}
        value={displayValue}
        {disabled}
        onchange={commitValue}
        onkeydown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      {#if noTrail}
        <span>{t('rangeEndpoint.noTrail')}</span>
      {:else if unit}
        <span aria-hidden="true">{unit}</span>
      {/if}
    </div>
  </div>
  <div
    class="range-control"
    class:colored-steps={coloredSteps}
    class:snow-trail={snowTrail}
    class:no-trail={noTrail}
    data-track={track}
    style:--fill={`${fill}%`}
    style:--track-color={trackColor}
    style:--thumb-color={coloredSteps ? stepColors?.[activeStep] : undefined}
  >
    {#if presentation?.endpointIcons}
      <RangeEndpointIcon design={presentation.endpointIcons} end="min" />
    {:else if track === RangeTrack.SPEED}
      <span class="speed-icon" aria-hidden="true" title={t('rangeParameter.slower')}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M4 15a6.5 6.5 0 0 1 13 0H4Zm13 0h3a2 2 0 1 0 0-4h-3M4 15l-2-2m6 2-1 3m7-3 1 3m-7-3v-4m5 4v-4" />
          <circle cx="20" cy="12.5" r=".7" fill="currentColor" stroke="none" />
        </svg>
      </span>
    {:else if signed}
      <span class="range-sign" aria-hidden="true">−</span>
    {/if}
    <div class="slider">
      <div class="track" aria-hidden="true">
        {#if track === RangeTrack.DENSITY}
          <div class="density-dots"><span></span><span></span><span></span></div>
        {/if}
        {#if tickCount > 1}
          {#each Array(tickCount) as _, index}
            <span
              class={coloredSteps ? 'step-dot' : 'discrete-tick'}
              class:active-step={coloredSteps && index <= activeStep}
              style:left={`${(index / (tickCount - 1)) * 100}%`}
              style:--step-color={stepColors?.[index]}
            ></span>
          {/each}
        {/if}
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
        {disabled}
        aria-valuetext={noTrail ? t('rangeEndpoint.noTrail') : unit ? formatValue(displayValue, unit) : undefined}
        aria-describedby={warning ? `${param.id}-description ${param.id}-warning` : `${param.id}-description`}
        oninput={handleInput}
      />
      {#if referencePosition !== undefined && presentation?.referenceDescription}
        <div class="reference-caption">
          <span
            style:left={`${referencePosition}%`}
            style:transform={`translateX(-${referencePosition}%)`}
            title={presentation.referenceDescription}>{referenceText}</span
          >
        </div>
      {/if}
    </div>
    {#if presentation?.endpointIcons}
      <RangeEndpointIcon design={presentation.endpointIcons} end="max" />
    {:else if track === RangeTrack.SPEED}
      <span class="speed-icon" aria-hidden="true" title={t('rangeParameter.faster')}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M16 19H6a3 3 0 0 1-3-3v-1a5 5 0 0 1 8.5-3.5L14 9l-3-4a1.4 1.4 0 0 1 2.2-1.7L16 7l-.5-4a1.4 1.4 0 0 1 2.8-.3L19 8l3 2.5a2 2 0 0 1-1.3 3.5H18l-2 2.5 2 1.5m-8 1 1-2.5-2-2M3 16H2a1 1 0 0 1 0-2h1"
          />
          <circle cx="18.5" cy="10.5" r=".7" fill="currentColor" stroke="none" />
        </svg>
      </span>
    {:else if signed}
      <span class="range-sign" aria-hidden="true">+</span>
    {/if}
  </div>
  {#if presentation?.minLabel || presentation?.maxLabel}
    <div class="endpoint-labels">
      <span>{presentation.minLabel}</span>
      <span>{presentation.maxLabel}</span>
    </div>
  {/if}
  {#if presentation?.minimumParameterId}
    <div id={`${param.id}-warning`} class="range-warning" role="status">{warning ?? ''}</div>
  {/if}
</div>

<style>
  .control-group {
    margin-bottom: var(--range-parameter-margin-bottom, 1rem);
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
    align-items: flex-start;
  }

  .range-control[data-track='hue'] {
    --track-background: var(--color-hue-track);
  }

  .range-control[data-track='duration'] {
    --track-background:
      repeating-linear-gradient(
        to right,
        color-mix(in srgb, var(--color-text-primary) 30%, transparent) 0 1px,
        transparent 1px 12px
      ),
      linear-gradient(to right, var(--color-info) var(--fill), var(--color-range-track) var(--fill));
  }

  .range-control[data-track='trail'] {
    --thumb-color: var(--track-color, var(--color-info));
    --track-background: linear-gradient(
      to right,
      color-mix(in srgb, var(--thumb-color) 16%, var(--color-range-track)),
      var(--thumb-color) var(--fill),
      var(--color-range-track) var(--fill)
    );
  }

  .range-control.snow-trail.no-trail {
    --track-background: var(--color-range-track);
  }

  .range-control.colored-steps {
    --track-background: var(--color-range-track);
  }

  .range-control[data-track='brightness'] {
    --track-background: linear-gradient(to right, #161619, #fafafa);
  }

  .range-control[data-track='dark-areas'] {
    --track-background: linear-gradient(to right, #fafafa, #000);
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

  .range-sign {
    line-height: 28px;
  }

  .speed-icon {
    display: grid;
    height: 28px;
    place-items: center;
    color: var(--color-text-secondary);
  }

  .speed-icon svg {
    width: 20px;
    height: 20px;
  }

  .slider {
    position: relative;
    flex: 1;
    min-width: 0;
  }

  .track {
    position: absolute;
    inset-inline: calc(var(--thumb-size) / 2);
    top: 14px;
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

  .density-dots {
    position: absolute;
    inset: 0;
    display: flex;
    border-radius: inherit;
    overflow: hidden;
  }

  .density-dots span {
    flex: 1;
    background-image: radial-gradient(circle, var(--color-text-primary) 1px, transparent 1.5px);
    background-size: 18px 6px;
    opacity: 0.65;
  }

  .density-dots span:nth-child(2) {
    background-size: 10px 6px;
  }

  .density-dots span:nth-child(3) {
    background-size: 5px 6px;
  }

  .discrete-tick {
    position: absolute;
    inset-block: 0;
    width: 1px;
    background: var(--color-text-primary);
    opacity: 0.65;
  }

  .step-dot {
    position: absolute;
    top: 50%;
    width: 10px;
    height: 10px;
    transform: translate(-50%, -50%);
    box-sizing: border-box;
    border: 1px solid color-mix(in srgb, var(--color-text-secondary) 55%, transparent);
    border-radius: 50%;
    background: var(--color-range-track);
  }

  .step-dot.active-step {
    background: var(--step-color, var(--color-info));
  }

  .reference-caption,
  .endpoint-labels,
  .range-warning {
    color: var(--color-text-secondary);
    font-size: 0.75rem;
  }

  .reference-caption {
    position: relative;
    margin-inline: calc(var(--thumb-size) / 2);
    min-height: 1.1em;
  }

  .reference-caption span {
    position: absolute;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .endpoint-labels {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    padding-inline: 8px;
  }

  input[type='range'] {
    position: relative;
    display: block;
    width: 100%;
    height: 28px;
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
    background: var(--thumb-color, #222);
    box-shadow: 0 0 0 1px #222;
    appearance: none;
  }

  input[type='range']::-moz-range-thumb {
    box-sizing: border-box;
    width: var(--thumb-size);
    height: var(--thumb-size);
    border: 2px solid #fff;
    border-radius: 50%;
    background: var(--thumb-color, #222);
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

    .density-dots {
      display: none;
    }

    .discrete-tick {
      background: CanvasText;
      forced-color-adjust: none;
    }

    .step-dot {
      border-color: CanvasText;
      background: Canvas;
      forced-color-adjust: none;
    }

    .step-dot.active-step {
      background: Highlight;
    }
  }
</style>
