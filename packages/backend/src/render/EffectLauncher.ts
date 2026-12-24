import {
  BufferReplacingFrameOutputStream,
  MappedFrameOutputStream,
  MovieBufferOutputStream,
  MultipleFrameOutputStream,
  PackedFrameOutputStream,
  ProgressTrackingFrameOutputStream,
  type FrameBuffer,
  type FrameFormat,
  type FrameOutputStream,
  type MovieInstallRequest,
  type RecordedMovie,
} from './FrameOutputStream';
import { EffectRenderer } from './Renderer';
import { logger } from '../logger';
import { AnimationMode, type EffectLoop, type EffectSequence } from '../effects/Effect';
import type { RenderContext } from './RenderContext';

const renderer = new EffectRenderer();

/** Default recording duration for Sequence effects — must match Renderer constant. */
const DEFAULT_SEQUENCE_DURATION_MS = 30_000;

export interface LiveEffectTarget {
  /** Receives one frame packed in the render context's LED profile. */
  writeValues(values: number[]): Promise<unknown>;
  /** Starts output if setup is required and returns its cleanup. */
  open?(signal: AbortSignal): Promise<(() => void) | undefined>;
}

export interface MovieTarget {
  /** Prepares the target if recording requires a mode change. */
  prepare?(): Promise<void>;
  /** Delivers the recording and selects Movie mode with the initial playback delay. */
  install(request: MovieInstallRequest, signal: AbortSignal): Promise<void>;
}

/** Progress reported while rendering an effect into recorded frames. */
export interface MovieRenderProgress {
  /** Called once, before rendering starts. totalFrames and effectDurationMs may be null if unknown (estimates). */
  onRenderStart(totalFrames: number | null, effectDurationMs: number | null): void;
  /** Called after each frame is rendered. */
  onFrameRendered(frameIndex: number, totalFrames: number | null): void;
}

async function buildFrameFormat(renderCtx: RenderContext): Promise<FrameFormat> {
  return {
    led_type: await renderCtx.getLedProfile(),
    led_count: await renderCtx.getNumberOfLeds(),
  };
}

export async function launchLiveEffect(
  renderCtx: RenderContext,
  previewBuffer: FrameBuffer,
  signal: AbortSignal,
  target?: LiveEffectTarget
) {
  const previewMapper = await renderCtx.getLedMapper('preview');
  const preview = new MappedFrameOutputStream(new BufferReplacingFrameOutputStream(previewBuffer), previewMapper);
  let output: FrameOutputStream = preview;

  if (target) {
    const liveMapper = await renderCtx.getLedMapper('live');
    const frameFormat = await buildFrameFormat(renderCtx);
    const live = new PackedFrameOutputStream(frameFormat, (values) => {
      signal.throwIfAborted();
      return target.writeValues(values);
    });
    output = new MultipleFrameOutputStream([preview, new MappedFrameOutputStream(live, liveMapper)]);
  }

  if (signal.aborted) return;
  const close = await target?.open?.(signal);
  try {
    if (!signal.aborted) await renderer.renderLive(renderCtx, output, signal);
  } finally {
    close?.();
  }
}

export async function launchEffectAsMovie(
  renderCtx: RenderContext,
  target: MovieTarget,
  signal: AbortSignal,
  progress?: MovieRenderProgress
) {
  signal.throwIfAborted();
  await target.prepare?.();
  signal.throwIfAborted();
  const initialFrameDelayMs = renderCtx.getMinFrameTimeMs();
  const frameTimeMs = initialFrameDelayMs * renderCtx.getCurrentSpeedMultiplier();
  const movie = await renderEffectMovie(renderCtx, frameTimeMs, signal, progress);
  signal.throwIfAborted();
  await target.install({ movie, initialFrameDelayMs }, signal);
  return {
    frameCount: movie.frameCount,
    effectDurationMs: Math.round(movie.frameCount * initialFrameDelayMs),
  };
}

async function renderEffectMovie(
  renderCtx: RenderContext,
  frameTimeMs: number,
  signal: AbortSignal,
  progressCb?: MovieRenderProgress
): Promise<RecordedMovie> {
  const ledMapper = await renderCtx.getLedMapper('movie');
  const frameFormat = await buildFrameFormat(renderCtx);
  const movieBuffer = new MovieBufferOutputStream(frameFormat);

  // Estimate total frame count and duration before rendering
  const loopCycles = renderCtx.getLoopCycles();
  const totalFrames = estimateTotalFrames(renderCtx, frameFormat.led_count, loopCycles, frameTimeMs);
  const estimatedDurationMs = estimateEffectDurationMs(renderCtx, frameFormat.led_count, frameTimeMs);
  progressCb?.onRenderStart(totalFrames, estimatedDurationMs);

  // Wrap output to track frame-by-frame progress
  const progressOutput = new ProgressTrackingFrameOutputStream(movieBuffer, (frameIndex) => {
    progressCb?.onFrameRendered(frameIndex, totalFrames);
  });
  const output = new MappedFrameOutputStream(progressOutput, ledMapper);

  const renderStart = Date.now();
  await renderer.renderAsap(renderCtx, output, signal);
  signal.throwIfAborted();
  const frameCount = movieBuffer.getFrameCount();
  const renderDuration = Date.now() - renderStart;
  logger.debug(`renderAsap completed in ${renderDuration}ms with ${frameCount} frames`);
  if (!frameCount) throw new Error('Movie has no frames');

  return { data: movieBuffer.getMovieBuffer(), format: frameFormat, frameCount };
}

/**
 * Estimate the effect's own duration in milliseconds before rendering,
 * based on the effect's animation mode. Returns null if unknown.
 */
function estimateEffectDurationMs(renderCtx: RenderContext, ledCount: number, frameTimeMs: number): number | null {
  const effect = renderCtx.effect;

  switch (effect.animationMode) {
    case AnimationMode.Static:
      return Math.round(frameTimeMs);
    case AnimationMode.Loop: {
      const loopEffect = effect as EffectLoop<any>;
      const loopDurationMs = loopEffect.getLoopDurationSeconds(ledCount) * 1000;
      const loopCycles = renderCtx.getLoopCycles();
      return loopDurationMs > 0 ? Math.round(loopDurationMs * loopCycles) : null;
    }
    case AnimationMode.Sequence: {
      const seqEffect = effect as EffectSequence<any>;
      if (seqEffect.hasCycleReset) return null; // Duration depends on randomness
      return DEFAULT_SEQUENCE_DURATION_MS;
    }
    default:
      return null;
  }
}

/**
 * Estimate the total number of frames that renderAsap will produce,
 * based on the effect's animation mode and timing parameters.
 */
function estimateTotalFrames(
  renderCtx: RenderContext,
  ledCount: number,
  loopCycles: number,
  frameTimeMs: number
): number | null {
  const effect = renderCtx.effect;

  switch (effect.animationMode) {
    case AnimationMode.Static:
      return 1;
    case AnimationMode.Loop: {
      const loopEffect = effect as EffectLoop<any>;
      const loopDurationMs = loopEffect.getLoopDurationSeconds(ledCount) * 1000;
      if (loopDurationMs <= 0) return null;
      return Math.ceil((loopDurationMs * loopCycles) / frameTimeMs);
    }
    case AnimationMode.Sequence: {
      const seqEffect = effect as EffectSequence<any>;
      if (seqEffect.hasCycleReset) return null; // Duration depends on randomness
      return Math.ceil(DEFAULT_SEQUENCE_DURATION_MS / frameTimeMs);
    }
    default:
      return null;
  }
}
