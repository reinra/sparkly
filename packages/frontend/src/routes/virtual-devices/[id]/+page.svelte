<script lang="ts">
  import { page } from '$app/state';
  import { backendClient } from '../../../FrontendApiClient';

  const FRAME_INTERVAL = 1000 / 30;
  const RETRY_INTERVAL = 1000;
  const MODE_LABELS: Record<string, string> = { off: 'Off', rt: 'Real-time', movie: 'Movie' };

  let canvas = $state<HTMLCanvasElement>();
  let frame = $state('');
  let mode = $state('');
  let nextMode = $state('');
  let error = $state('');
  let modeError = $state('');
  let updating = $state(false);
  let width = $state(0);
  let height = $state(0);
  let modeChange = 0;
  let modeLabel = $derived(MODE_LABELS[mode] ?? 'Connecting…');
  let modeAction = $derived(nextMode === 'off' ? 'Switch off' : `Switch to ${MODE_LABELS[nextMode] ?? 'next mode'}`);

  $effect(() => {
    const deviceId = page.params.id!;
    const request = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    mode = '';
    nextMode = '';
    frame = '';
    error = '';
    modeError = '';

    async function poll() {
      const start = performance.now();
      const previousModeChange = modeChange;
      try {
        const result = await backendClient.getVirtualOutput({
          query: { device_id: deviceId },
          fetchOptions: { signal: request.signal },
        });
        if (request.signal.aborted || previousModeChange !== modeChange || updating) return;
        if (result.status === 200) {
          mode = result.body.mode;
          nextMode = result.body.next_mode;
          frame = atob(result.body.base64_encoded);
          error = '';
        } else {
          error = result.status === 404 ? 'Virtual device unavailable.' : 'Waiting for virtual device…';
        }
      } catch {
        if (!request.signal.aborted) error = 'Waiting for virtual device…';
      } finally {
        if (!request.signal.aborted) {
          const delay = error ? RETRY_INTERVAL : Math.max(0, FRAME_INTERVAL - (performance.now() - start));
          timer = setTimeout(poll, delay);
        }
      }
    }

    void poll();
    return () => {
      request.abort();
      clearTimeout(timer);
    };
  });

  async function cycleMode() {
    if (!nextMode || updating) return;
    const deviceId = page.params.id!;
    const target = nextMode;
    updating = true;
    modeError = '';
    modeChange++;
    try {
      const result = await backendClient.setMode({ body: { device_id: deviceId, mode: target } });
      if (page.params.id !== deviceId) return;
      if (result.status !== 200) throw new Error('Mode change failed');
      mode = target;
      if (target === 'off') frame = '\0'.repeat(frame.length);
      nextMode = '';
    } catch {
      if (page.params.id === deviceId) modeError = 'Could not change mode.';
    } finally {
      modeChange++;
      updating = false;
    }
  }

  function drawStrip(canvas: HTMLCanvasElement, width: number, height: number, frame: string) {
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    const ctx = canvas.getContext('2d');
    const count = Math.floor(frame.length / 3);
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!count) return;

    let columns = 1;
    let spacing = 0;
    for (let candidate = 1; candidate <= count; candidate++) {
      const rows = Math.ceil(count / candidate);
      const candidateSpacing = Math.min(width / candidate, height / rows);
      if (candidateSpacing > spacing) {
        columns = candidate;
        spacing = candidateSpacing;
      }
    }

    const cellWidth = width / columns;
    const cellHeight = height / Math.ceil(count / columns);
    const radius = spacing * 0.39;
    for (let index = 0; index < count; index++) {
      const row = Math.floor(index / columns);
      const position = index % columns;
      const column = row % 2 === 0 ? position : columns - 1 - position;
      const red = frame.charCodeAt(index * 3);
      const green = frame.charCodeAt(index * 3 + 1);
      const blue = frame.charCodeAt(index * 3 + 2);

      ctx.beginPath();
      ctx.arc((column + 0.5) * cellWidth, (row + 0.5) * cellHeight, radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgb(${red}, ${green}, ${blue})`;
      ctx.fill();
      if (!(red || green || blue)) {
        ctx.strokeStyle = '#303847';
        ctx.stroke();
      }
    }
  }

  $effect(() => {
    if (canvas) drawStrip(canvas, width, height, frame);
  });
</script>

<svelte:head>
  <title>Virtual Device · Sparkly</title>
</svelte:head>

<main>
  <header>
    {#if error || modeError}
      <span role="status">{error || modeError}</span>
    {/if}
    <button
      type="button"
      title={modeAction}
      aria-label={`Mode: ${modeLabel}. ${modeAction}`}
      disabled={!nextMode || updating || Boolean(error)}
      onclick={cycleMode}
    >
      {modeLabel}
    </button>
  </header>
  <div class="strip" bind:clientWidth={width} bind:clientHeight={height} role="img" aria-label="Virtual LED strip">
    <canvas bind:this={canvas} aria-hidden="true"></canvas>
  </div>
</main>

<style>
  main {
    box-sizing: border-box;
    block-size: 100dvh;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    gap: 0.25rem;
    padding: 0.5rem;
    background: #101318;
    color: #e8edf5;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.75rem;
  }

  button {
    min-width: 7rem;
    min-height: 2.75rem;
    border: 1px solid #536176;
    border-radius: 0.45rem;
    background: #232c38;
    color: #fff;
    font: inherit;
  }

  button:hover:not(:disabled) {
    background: #303e50;
  }

  button:focus-visible {
    outline: 2px solid #a3d8ff;
    outline-offset: 2px;
  }

  .strip {
    position: relative;
    min-width: 0;
  }

  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
</style>
