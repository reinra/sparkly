<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';

  import { backendClient } from '../FrontendApiClient';
  import SavedEffectsLink from './SavedEffectsLink.svelte';
  import { formatBytes } from '../utils/FormatBytes';
  import { formatMovieDuration } from '../utils/MovieDuration';
  import {
    getMaxFittingMovieLength,
    getMovieFrameCount,
    type MovieOptionsResponse,
    type MovieRecordingStatusResponse,
    type MovieTaskProgressResponse,
  } from '@sparkly/common';

  const i18n = useI18n();
  const { t } = i18n;
  const formId = $props.id();
  const DEFAULT_FPS = 30;
  const DEFAULT_DURATION_SECONDS = 60;
  const fpsPresets = [10, 15, 20, 30];
  const cyclePresets = [1, 2, 3, 5, 10];
  const durationPresets = [
    { seconds: 30, label: '30s' },
    { seconds: 60, label: '1min' },
    { seconds: 120, label: '2min' },
    { seconds: 180, label: '3min' },
    { seconds: 300, label: '5min' },
  ];

  interface Props {
    deviceId: string;
    effectId?: string;
    effectName?: string;
    onactive?: (active: boolean) => void;
    /** Called when the dialog should be closed */
    onclose: () => void;
  }

  let { deviceId, effectId, effectName, onactive, onclose }: Props = $props();

  let task = $state<MovieTaskProgressResponse | null>(null);
  let options = $state<MovieOptionsResponse | null>(null);
  let fps = $state<number | undefined>();
  let length = $state<number | undefined>();
  let starting = $state(false);
  let monitoring = $state(false);
  let statusLoaded = $state(false);
  let loadingOptions = $state(false);
  let optionsError = $state('');
  let submitError = $state('');
  let refreshOptions = $state(0);
  let recording = $state<(MovieRecordingStatusResponse & { id: string; fps: number }) | null>(null);
  let recordingError = $state('');
  let restartRecording = $state(0);

  const RECORDING_DELAY_MS = 300;

  const POLL_INTERVAL_MS = 400;

  $effect(() => {
    if (!effectId) return;
    const query = { device_id: deviceId, effect_id: effectId };
    const request = new AbortController();
    void loadOptions(query, request.signal, refreshOptions === 0);
    return () => request.abort();
  });

  async function loadOptions(query: { device_id: string; effect_id: string }, signal: AbortSignal, initial: boolean) {
    loadingOptions = true;
    optionsError = '';
    try {
      const response = await backendClient.getMovieOptions({ query, fetchOptions: { signal } });
      if (signal.aborted) return;
      if (response.status !== 200) {
        optionsError =
          response.status === 503 ? t('sendMovieDialog.deviceUnreachable') : t('sendMovieDialog.optionsFailed');
        return;
      }
      const needsDefaults = initial || options === null;
      options = response.body;
      const duration = response.body.length;
      const range = typeof duration === 'object' ? ('seconds' in duration ? duration.seconds : duration.cycles) : null;
      if (needsDefaults) {
        fps = Math.min(DEFAULT_FPS, response.body.fps.max);
        length = range?.value;
        if (typeof duration === 'object' && 'seconds' in duration) {
          // Prefer the default duration, shortened to what the device can still hold.
          const { min, max } = duration.seconds;
          const { availableFrames } = response.body;
          const fitting = availableFrames === null ? max : getMaxFittingMovieLength(availableFrames, fps, 1, max);
          length = Math.max(min, Math.min(DEFAULT_DURATION_SECONDS, fitting));
        }
      }
    } catch {
      if (!signal.aborted) optionsError = t('sendMovieDialog.optionsFailed');
    } finally {
      if (!signal.aborted) loadingOptions = false;
    }
  }

  $effect(() => {
    if (effectId && !monitoring) return;
    const query = { device_id: deviceId, locale: i18n.locale };
    const request = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function pollStatus() {
      try {
        const result = await backendClient.getMovieStatus({ query, fetchOptions: { signal: request.signal } });
        if (request.signal.aborted) return;
        if (result.status !== 200) {
          timer = setTimeout(pollStatus, POLL_INTERVAL_MS);
          return;
        }
        task = result.body.task;
        statusLoaded = true;
        if (result.body.active) {
          timer = setTimeout(pollStatus, POLL_INTERVAL_MS);
        } else {
          monitoring = false;
          if (effectId && task?.status === 'error') refreshOptions += 1;
        }
      } catch (error) {
        if (!request.signal.aborted) {
          console.error('Failed to poll movie status:', error);
          timer = setTimeout(pollStatus, POLL_INTERVAL_MS);
        }
      }
    }

    void pollStatus();
    return () => {
      request.abort();
      clearTimeout(timer);
    };
  });

  let lengthOptions = $derived(options?.length);
  let lengthRange = $derived(
    typeof lengthOptions === 'object'
      ? 'seconds' in lengthOptions
        ? lengthOptions.seconds
        : lengthOptions.cycles
      : null
  );
  let isCycleLength = $derived(typeof lengthOptions === 'object' && 'cycles' in lengthOptions);
  let secondsPerUnit = $derived(
    typeof lengthOptions === 'object' && 'cycles' in lengthOptions ? lengthOptions.secondsPerCycle : 1
  );
  let lengthPresets = $derived(
    isCycleLength
      ? cyclePresets.map((cycles) => ({ value: cycles, label: String(cycles) }))
      : durationPresets.map(({ seconds, label }) => ({ value: seconds, label }))
  );
  let validFps = $derived(
    !!options && fps !== undefined && Number.isInteger(fps) && fps >= options.fps.min && fps <= options.fps.max
  );
  let validSettings = $derived(
    validFps &&
      (!lengthRange ||
        (length !== undefined && Number.isInteger(length) && length >= lengthRange.min && length <= lengthRange.max))
  );
  let untilCycleEnds = $derived(lengthOptions === 'untilCycleEnds');
  let availableFrames = $derived(options?.availableFrames ?? null);
  let movieSlots = $derived(options?.movieSlots);
  let slotsFull = $derived(movieSlots !== undefined && movieSlots.used >= movieSlots.limit);
  let memoryFull = $derived(availableFrames === 0);
  // The recording matches the current settings only while its frame rate does.
  let currentRecording = $derived(recording?.fps === fps ? recording : null);
  let recordedFrames = $derived(currentRecording?.status === 'ready' ? currentRecording.framesRendered : null);

  // Effects of unknown length are rendered as soon as the dialog opens, to measure them.
  $effect(() => {
    void restartRecording;
    if (!effectId || !untilCycleEnds || !validFps || fps === undefined || slotsFull || memoryFull) return;
    const query = { device_id: deviceId, effect_id: effectId, fps };
    const request = new AbortController();
    let timer = setTimeout(start, RECORDING_DELAY_MS);
    let recordingId: string | undefined;

    function discard(id: string) {
      void backendClient.discardMovieRecording({ body: { device_id: query.device_id, recording_id: id } });
    }

    async function start() {
      recordingError = '';
      try {
        const response = await backendClient.startMovieRecording({ body: query });
        if (response.status !== 200) throw new Error(getResponseError(response.body, ''));
        // The settings may have changed while the request was on its way.
        if (request.signal.aborted) return discard(response.body.recording_id);
        recordingId = response.body.recording_id;
        await poll(recordingId);
      } catch (error) {
        fail(error);
      }
    }

    async function poll(id: string) {
      try {
        const response = await backendClient.getMovieRecording({
          query: { device_id: query.device_id, recording_id: id },
          fetchOptions: { signal: request.signal },
        });
        if (request.signal.aborted) return;
        if (response.status !== 200) throw new Error(getResponseError(response.body, ''));
        recording = { ...response.body, id, fps: query.fps };
        if (response.body.status === 'error') recordingError = response.body.error ?? '';
        if (response.body.status === 'rendering') timer = setTimeout(() => void poll(id), POLL_INTERVAL_MS);
      } catch (error) {
        fail(error);
      }
    }

    function fail(error: unknown) {
      if (request.signal.aborted) return;
      recording = null;
      recordingError = (error instanceof Error && error.message) || t('sendMovieDialog.renderFailed');
    }

    return () => {
      request.abort();
      clearTimeout(timer);
      recording = null;
      recordingError = '';
      if (recordingId) discard(recordingId);
    };
  });

  let predictedFrames = $derived.by(() => {
    if (!validSettings || fps === undefined) return null;
    if (lengthOptions === 'singleFrame') return 1;
    if (lengthOptions === 'untilCycleEnds') return recordedFrames;
    if (typeof lengthOptions !== 'object' || length === undefined) return null;
    return getMovieFrameCount('seconds' in lengthOptions ? length : length * lengthOptions.secondsPerCycle, fps);
  });
  let maxFittingLength = $derived.by(() => {
    if (!lengthRange || !validFps || fps === undefined || availableFrames === null) return null;
    const fitting = getMaxFittingMovieLength(availableFrames, fps, secondsPerUnit, lengthRange.max);
    return fitting >= lengthRange.min ? fitting : null;
  });
  let exceedsCapacity = $derived(
    availableFrames !== null && (availableFrames < 1 || (predictedFrames !== null && predictedFrames > availableFrames))
  );

  // Rounded up, so that a movie which does not fit never reads as 100%.
  let spacePercent = $derived.by(() => {
    const frames = predictedFrames ?? currentRecording?.framesRendered;
    if (!frames || !availableFrames) return null;
    return Math.ceil((frames * 100) / availableFrames);
  });
  let canSend = $derived(
    validSettings &&
      !loadingOptions &&
      !optionsError &&
      !slotsFull &&
      !exceedsCapacity &&
      (!untilCycleEnds || recordedFrames !== null)
  );

  function clearSendError() {
    if (task?.status === 'error') task = null;
    submitError = '';
  }

  function selectFps(value: number) {
    if (fps === value) return;
    fps = value;
    clearSendError();
  }

  function selectLength(value: number | null) {
    if (value === null || length === value) return;
    length = value;
    clearSendError();
  }

  async function sendMovie() {
    if (!effectId || starting || monitoring || !canSend) return;
    task = null;
    submitError = '';
    starting = true;
    try {
      const response = await backendClient.sendMovie({
        body: {
          device_id: deviceId,
          effect_id: effectId,
          fps,
          duration_seconds: lengthRange && !isCycleLength ? length : undefined,
          loop_cycles: isCycleLength ? length : undefined,
          recording_id: currentRecording?.id,
        },
      });
      if (response.status === 200) monitoring = true;
      else {
        submitError =
          response.status === 503 ? t('sendMovieDialog.deviceUnreachable') : t('sendMovieDialog.sendFailed');
        refreshOptions += 1;
      }
    } catch {
      submitError = t('sendMovieDialog.sendFailed');
    } finally {
      starting = false;
    }
  }

  function getResponseError(body: unknown, fallback: string): string {
    return body && typeof body === 'object' && 'error' in body && typeof body.error === 'string' && body.error
      ? body.error
      : fallback;
  }

  let statusLabel = $derived.by(() => {
    if (!task) return t('sendMovieDialog.starting');
    switch (task.status) {
      case 'rendering':
        return t('sendMovieDialog.rendering');
      case 'uploading':
        return t('sendMovieDialog.uploading');
      case 'configuring':
        return t('sendMovieDialog.configuring');
      case 'completed':
        return t('sendMovieDialog.completed');
      case 'error':
        return t('sendMovieDialog.error');
      default:
        return t('sendMovieDialog.unknown');
    }
  });

  let progressPercent = $derived.by(() => {
    if (!task) return 0;
    if (task.status === 'uploading' && task.uploadBytesTotal && task.uploadBytesTotal > 0) {
      return Math.round((task.uploadBytesSent / task.uploadBytesTotal) * 100);
    }
    return Math.round(task.progress * 100);
  });

  let showProgressBar = $derived(task?.status === 'rendering' || task?.status === 'uploading');

  let isInProgress = $derived(
    starting ||
      monitoring ||
      (!effectId && (!statusLoaded || (task !== null && task.status !== 'completed' && task.status !== 'error')))
  );
  let canConfigure = $derived(Boolean(effectId) && !isInProgress && task?.status !== 'completed');
  $effect(() => onactive?.(isInProgress));

  let isDone = $derived(task?.status === 'completed' || task?.status === 'error');

  let frameInfo = $derived.by(() => {
    if (!task) return '';
    if (task.status === 'rendering') {
      if (task.totalFrames) {
        return t('sendMovieDialog.frameProgress', { count: task.framesRendered, total: task.totalFrames });
      }
      return t('sendMovieDialog.frames', { count: task.framesRendered });
    }
    if (task.frameCount !== null) {
      return t('sendMovieDialog.frames', { count: task.frameCount });
    }
    return '';
  });

  function formatDuration(ms: number): string {
    if (ms < 1000) return `${Math.round(ms)} ms`;
    const seconds = ms / 1000;
    if (seconds < 60) return `${seconds.toFixed(1)} s`;
    const wholeSeconds = Math.round(seconds);
    return `${Math.floor(wholeSeconds / 60)}m ${wholeSeconds % 60}s`;
  }

  let durationInfo = $derived.by(() => {
    if (!task || task.effectDurationMs === null || task.effectDurationMs === undefined) return '';
    return formatDuration(task.effectDurationMs);
  });

  let uploadInfo = $derived.by(() => {
    if (!task || !task.uploadBytesTotal) return '';
    if (task.status === 'uploading') {
      return `${formatBytes(task.uploadBytesSent)} / ${formatBytes(task.uploadBytesTotal)}`;
    }
    return formatBytes(task.uploadBytesTotal);
  });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="overlay" onclick={isDone ? onclose : undefined}>
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="dialog" onclick={(e) => e.stopPropagation()}>
    <h3>{t('sendMovieDialog.sendMovie')}</h3>
    {#if canConfigure || isDone || (!effectId && statusLoaded && !task)}
      <button type="button" class="dialog-close" aria-label={t('sendMovieDialog.close')} onclick={onclose}>×</button>
    {/if}

    {#if effectName || task?.effectName}
      <div class="effect-name">{task?.effectName ?? effectName}</div>
    {/if}

    {#if canConfigure}
      {#if options}
        <form
          class="movie-settings"
          onsubmit={(event) => {
            event.preventDefault();
            void sendMovie();
          }}
        >
          <div class="movie-setting">
            <label for={`${formId}-fps`}>{t('sendMovieDialog.fps')}</label>
            <input
              id={`${formId}-fps`}
              type="number"
              min={options.fps.min}
              max={options.fps.max}
              step="1"
              bind:value={fps}
              oninput={clearSendError}
              required
            />
            <div class="quick-buttons">
              {#each fpsPresets as preset}
                <button
                  type="button"
                  class="quick-button"
                  aria-label={`${preset} FPS`}
                  aria-pressed={fps === preset}
                  disabled={preset < options.fps.min || preset > options.fps.max}
                  onclick={() => selectFps(preset)}>{preset}</button
                >
              {/each}
              <button
                type="button"
                class="quick-button"
                aria-label={t('sendMovieDialog.maxFps')}
                aria-pressed={fps === options.fps.max}
                onclick={() => selectFps(options!.fps.max)}
              >
                {t('sendMovieDialog.max')}
              </button>
            </div>
          </div>
          {#if lengthRange}
            <div class="movie-setting">
              <label for={`${formId}-length`}
                >{t(isCycleLength ? 'sendMovieDialog.loopCycles' : 'sendMovieDialog.durationSeconds')}</label
              >
              <input
                id={`${formId}-length`}
                type="number"
                min={lengthRange.min}
                max={lengthRange.max}
                step="1"
                bind:value={length}
                oninput={clearSendError}
                required
              />
              <div class="quick-buttons">
                {#each lengthPresets as { value, label }}
                  <button
                    type="button"
                    class="quick-button"
                    aria-pressed={length === value}
                    disabled={!lengthRange || value < lengthRange.min || value > lengthRange.max}
                    onclick={() => selectLength(value)}>{label}</button
                  >
                {/each}
                <button
                  type="button"
                  class="quick-button"
                  aria-label={t('sendMovieDialog.maxFittingLength')}
                  aria-pressed={maxFittingLength !== null && length === maxFittingLength}
                  disabled={maxFittingLength === null}
                  onclick={() => selectLength(maxFittingLength)}
                >
                  {t('sendMovieDialog.max')}
                </button>
              </div>
            </div>
          {/if}
          <div class="estimate" aria-live="polite">
            {#if isCycleLength && validFps && fps !== undefined}
              <div>
                {t('sendMovieDialog.cycleDuration', {
                  duration: formatMovieDuration(getMovieFrameCount(secondsPerUnit, fps), fps),
                })}
              </div>
            {/if}
            {#if predictedFrames !== null}
              <div>
                {t('sendMovieDialog.estimate', {
                  frames: predictedFrames,
                  size: formatBytes(predictedFrames * options.bytesPerFrame),
                })}
              </div>
              {#if predictedFrames > 1 && fps}
                <div>
                  {t('sendMovieDialog.playbackDuration', { duration: formatMovieDuration(predictedFrames, fps) })}
                </div>
              {/if}
            {:else if validSettings && !recordingError && !slotsFull && !memoryFull}
              <div class="rendering">
                <span class="status-icon spinning">&#9881;</span>
                {t('sendMovieDialog.renderingProgress', {
                  frames: currentRecording?.framesRendered ?? 0,
                  duration: formatMovieDuration(currentRecording?.framesRendered ?? 0, fps ?? 1),
                })}
              </div>
              {#if availableFrames}
                <div class="progress-track" title={t('sendMovieDialog.usedSpace')}>
                  <div
                    class="progress-fill"
                    style="width: {Math.min(100, ((currentRecording?.framesRendered ?? 0) / availableFrames) * 100)}%"
                  ></div>
                </div>
              {/if}
            {/if}
            {#if spacePercent !== null}
              <div class:capacity-error={exceedsCapacity}>
                {t('sendMovieDialog.spaceShare', { percent: spacePercent })}
              </div>
            {/if}
            {#if availableFrames !== null}
              <div>
                {#if validFps && fps !== undefined}
                  {t('sendMovieDialog.availableDuration', {
                    frames: availableFrames,
                    duration: formatMovieDuration(availableFrames, fps),
                  })}
                {:else}
                  {t('sendMovieDialog.availableFrames', { frames: availableFrames })}
                {/if}
              </div>
            {/if}
            {#if movieSlots}
              <div>{t('savedEffects.movieSlots', movieSlots)}</div>
            {/if}
            {#if slotsFull || memoryFull}
              {#if task?.status !== 'error'}
                <div class="capacity-error" role="alert">
                  {slotsFull && movieSlots
                    ? t('sendMovieDialog.slotsFull', { limit: movieSlots.limit })
                    : t('sendMovieDialog.memoryFull')}
                </div>
              {/if}
              <div><SavedEffectsLink {deviceId} /></div>
            {:else if exceedsCapacity}
              <div class="capacity-error">{t('sendMovieDialog.exceedsCapacity')}</div>
            {/if}
          </div>
          {#if recordingError}
            <div class="error-message" role="alert">{recordingError}</div>
            <button type="button" class="secondary-button" onclick={() => (restartRecording += 1)}>
              {t('sendMovieDialog.renderAgain')}
            </button>
          {/if}
          <button type="submit" class="send-button" disabled={!canSend}>
            {t('sendMovieDialog.createAndSend')}
          </button>
        </form>
      {:else if !optionsError}
        <div class="frame-info">{t('sendMovieDialog.loadingOptions')}</div>
      {/if}
      {#if optionsError || submitError || task?.status === 'error'}
        <div class="error-message" role="alert">
          {submitError || task?.error || optionsError || t('sendMovieDialog.sendFailed')}
        </div>
      {/if}
      {#if optionsError || slotsFull || memoryFull}
        <button
          type="button"
          class="secondary-button"
          disabled={loadingOptions}
          onclick={() => {
            clearSendError();
            refreshOptions += 1;
          }}>{t(slotsFull || memoryFull ? 'sendMovieDialog.refreshStorage' : 'sendMovieDialog.retryEstimate')}</button
        >
      {/if}
    {:else if task}
      <div class="status-row">
        <span
          class="status-icon"
          class:spinning={isInProgress}
          class:success={task.status === 'completed'}
          class:error={task.status === 'error'}
        >
          {#if task.status === 'completed'}
            &#10003;
          {:else if task.status === 'error'}
            &#10007;
          {:else}
            &#9881;
          {/if}
        </span>
        <span class="status-label">{statusLabel}</span>
      </div>

      {#if showProgressBar}
        <div class="progress-section">
          <div class="progress-track">
            <div class="progress-fill" style="width: {progressPercent}%"></div>
          </div>
          <span class="progress-label">{progressPercent}%</span>
        </div>
      {/if}

      {#if frameInfo || durationInfo}
        <div class="frame-info">
          {#if frameInfo}{frameInfo}{/if}
          {#if frameInfo && durationInfo}
            &middot;
          {/if}
          {#if durationInfo}{durationInfo}{/if}
        </div>
      {/if}

      {#if uploadInfo}
        <div class="frame-info">{uploadInfo}</div>
      {/if}

      {#if task.status === 'error'}
        <div class="error-message" role="alert">{task.error || t('sendMovieDialog.sendFailed')}</div>
      {/if}
    {:else}
      <div class="status-row">
        <span class="status-icon spinning">&#9881;</span>
        <span class="status-label">{t('sendMovieDialog.starting')}</span>
      </div>
    {/if}
  </div>
</div>

<style>
  .overlay {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: var(--color-overlay);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
    animation: fadeIn 0.15s ease-out;
  }

  @keyframes fadeIn {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  .dialog {
    position: relative;
    background: var(--color-bg-card);
    border-radius: 12px;
    padding: 2rem;
    box-sizing: border-box;
    width: calc(100% - 2rem);
    max-width: 640px;
    max-height: calc(100dvh - 2rem);
    overflow-y: auto;
    box-shadow: var(--shadow-dialog);
    animation: slideUp 0.2s ease-out;
  }

  @keyframes slideUp {
    from {
      transform: translateY(20px);
      opacity: 0;
    }
    to {
      transform: translateY(0);
      opacity: 1;
    }
  }

  h3 {
    margin: 0 0 0.75rem 0;
    padding-inline-end: 2rem;
    color: var(--color-accent);
    font-size: 1.3rem;
  }

  .effect-name {
    color: var(--color-text-secondary);
    font-size: 0.95rem;
    margin-bottom: 1.25rem;
    font-style: italic;
  }

  .status-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 1rem;
    font-size: 1.1rem;
  }

  .status-icon {
    font-size: 1.4rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
  }

  .status-icon.spinning {
    animation: spin 1.5s linear infinite;
    color: var(--color-accent);
  }

  .status-icon.success {
    color: var(--color-success);
    font-size: 1.6rem;
    font-weight: bold;
  }

  .status-icon.error {
    color: var(--color-danger);
    font-size: 1.6rem;
    font-weight: bold;
  }

  @keyframes spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }

  .status-label {
    color: var(--color-text-primary);
    font-weight: 500;
  }

  .progress-section {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 0.75rem;
  }

  .progress-track {
    flex: 1;
    height: 14px;
    background-color: var(--color-border-light);
    border-radius: 7px;
    overflow: hidden;
  }

  .progress-fill {
    height: 100%;
    background: linear-gradient(90deg, var(--color-accent), var(--color-accent-hover));
    border-radius: 7px;
    transition: width 0.3s ease-out;
  }

  .progress-label {
    min-width: 3.5rem;
    text-align: right;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    color: var(--color-accent);
  }

  .frame-info {
    color: var(--color-text-secondary);
    font-size: 0.9rem;
    margin-bottom: 0.5rem;
    font-variant-numeric: tabular-nums;
  }

  .error-message {
    background: var(--color-danger-bg);
    color: var(--color-danger-text);
    padding: 0.75rem 1rem;
    border-radius: 6px;
    font-size: 0.9rem;
    margin: 0.75rem 0;
    border: 1px solid var(--color-danger-border);
  }

  .movie-settings {
    display: grid;
    gap: 0.75rem;
  }

  .movie-setting {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 4.25rem 18.5rem;
    gap: 0.5rem;
    align-items: center;
  }

  @media (max-width: 620px) {
    .movie-setting {
      grid-template-columns: minmax(0, 1fr) 4.25rem;
    }

    .quick-buttons {
      grid-column: 1 / -1;
    }
  }

  .movie-settings input {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    padding: 0.38rem 0.5rem;
    border: 1px solid var(--color-border);
    border-radius: 4px;
    background: var(--color-bg-inset);
    color: var(--color-text-primary);
    font: inherit;
  }

  .estimate {
    color: var(--color-text-secondary);
    font-size: 0.9rem;
    font-variant-numeric: tabular-nums;
    display: grid;
    gap: 0.25rem;
  }

  .rendering {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .estimate .progress-track {
    flex: none;
    height: 8px;
  }

  .capacity-error {
    color: var(--color-danger-text);
  }

  .secondary-button {
    margin-top: 0.75rem;
    padding: 0.45rem 0.75rem;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    background: var(--color-bg-inset);
    color: var(--color-text-primary);
    cursor: pointer;
  }

  .quick-buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .quick-button {
    padding: 0.32rem 0.4rem;
    border: 1px solid var(--color-border);
    border-radius: 4px;
    background: var(--color-bg-inset);
    color: var(--color-text-primary);
    cursor: pointer;
    font: inherit;
    font-size: 0.85rem;
    white-space: nowrap;
  }

  .quick-button[aria-pressed='true'] {
    border-color: var(--color-accent);
  }

  .dialog-close {
    position: absolute;
    inset-block-start: 0.8rem;
    inset-inline-end: 0.8rem;
    display: grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--color-text-secondary);
    font: inherit;
    font-size: 1.5rem;
    line-height: 1;
    cursor: pointer;
  }

  .dialog-close:hover {
    background: var(--color-bg-inset);
    color: var(--color-text-primary);
  }

  .send-button:disabled,
  .quick-button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .send-button {
    background: var(--color-accent);
    color: white;
    border: none;
    border-radius: 6px;
    padding: 0.6rem 1.5rem;
    font-size: 1rem;
    font-weight: 500;
    cursor: pointer;
    width: 100%;
    margin-top: 1rem;
    transition: all 0.2s;
  }

  .send-button:hover:not(:disabled) {
    background: var(--color-accent-hover);
    transform: translateY(-1px);
    box-shadow: 0 2px 8px var(--color-accent-focus);
  }

  .send-button:active:not(:disabled) {
    transform: translateY(0);
  }
</style>
