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
import { EffectRenderer, getFiniteEffectTiming, type LiveRotationTiming } from './Renderer';
import { logger } from '../logger';
import type { RenderContext } from './RenderContext';

const renderer = new EffectRenderer();

export interface LiveEffectTarget {
  /** Receives one frame packed in the render context's LED profile. */
  writeValues(values: number[]): Promise<unknown>;
  /** Starts output if setup is required and returns its cleanup. */
  open?(signal: AbortSignal): Promise<(() => void) | undefined>;
}

export interface MovieTarget {
  /** Prepares the target if recording requires a mode change. */
  prepare?(signal: AbortSignal): Promise<void>;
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
  target?: LiveEffectTarget,
  rotationTiming?: LiveRotationTiming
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
    if (signal.aborted) return;
    if (rotationTiming) {
      const ledCount = await renderCtx.getNumberOfLeds();
      const { sequenceDurationMs, staticHoldMs } = rotationTiming;
      const timing = getFiniteEffectTiming(renderCtx, ledCount, sequenceDurationMs, staticHoldMs);
      await renderer.renderFinite(renderCtx, output, signal, timing, true);
    } else {
      await renderer.renderLive(renderCtx, output, signal);
    }
  } finally {
    close?.();
  }
}

export async function launchEffectAsMovie(
  renderCtx: RenderContext,
  target: MovieTarget,
  signal: AbortSignal,
  sequenceDurationMs: number,
  progress?: MovieRenderProgress
) {
  signal.throwIfAborted();
  await target.prepare?.(signal);
  signal.throwIfAborted();
  const initialFrameDelayMs = renderCtx.getMinFrameTimeMs();
  const movie = await renderEffectMovie(renderCtx, sequenceDurationMs, signal, progress);
  signal.throwIfAborted();
  await target.install({ movie, initialFrameDelayMs }, signal);
  return {
    frameCount: movie.frameCount,
    effectDurationMs: Math.round(movie.frameCount * initialFrameDelayMs),
  };
}

async function renderEffectMovie(
  renderCtx: RenderContext,
  sequenceDurationMs: number,
  signal: AbortSignal,
  progressCb?: MovieRenderProgress
): Promise<RecordedMovie> {
  const ledMapper = await renderCtx.getLedMapper('movie');
  const frameFormat = await buildFrameFormat(renderCtx);
  const movieBuffer = new MovieBufferOutputStream(frameFormat);

  const timing = getFiniteEffectTiming(renderCtx, frameFormat.led_count, sequenceDurationMs);
  const totalFrames = timing.stopOnCycleEnd && timing.frameCount > 1 ? null : timing.frameCount;
  const estimatedDurationMs = totalFrames === null ? null : Math.round(totalFrames * timing.frameDelayMs);
  progressCb?.onRenderStart(totalFrames, estimatedDurationMs);

  // Wrap output to track frame-by-frame progress
  const progressOutput = new ProgressTrackingFrameOutputStream(movieBuffer, (frameIndex) => {
    progressCb?.onFrameRendered(frameIndex, totalFrames);
  });
  const output = new MappedFrameOutputStream(progressOutput, ledMapper);

  const renderStart = Date.now();
  await renderer.renderFinite(renderCtx, output, signal, timing, false);
  signal.throwIfAborted();
  const frameCount = movieBuffer.getFrameCount();
  const renderDuration = Date.now() - renderStart;
  logger.debug(`Movie rendering completed in ${renderDuration}ms with ${frameCount} frames`);
  if (!frameCount) throw new Error('Movie has no frames');

  return { data: movieBuffer.getMovieBuffer(), format: frameFormat, frameCount };
}
