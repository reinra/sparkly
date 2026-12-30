import {
  BufferReplacingFrameOutputStream,
  MappedFrameOutputStream,
  MultipleFrameOutputStream,
  PackedFrameOutputStream,
  ProgressTrackingFrameOutputStream,
  type FrameBuffer,
  type FrameFormat,
  type FrameOutputStream,
} from './FrameOutputStream';
import { EffectRenderer, getFiniteEffectTiming, type LiveRotationTiming } from './Renderer';
import { logger } from '../logger';
import type { RenderContext } from './RenderContext';
import type { MovieRecorder, MovieTarget } from './MovieTarget';

const renderer = new EffectRenderer();

export interface LiveEffectTarget {
  /** Receives one frame packed in the render context's LED profile. */
  writeValues(values: number[]): Promise<unknown>;
  /** Starts output if setup is required and returns its cleanup. */
  open?(signal: AbortSignal): Promise<(() => void) | undefined>;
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
  const frameDelayMs = renderCtx.getMinFrameTimeMs();
  const initialFrameDelayMs = (await target.prepare?.(signal, frameDelayMs)) ?? frameDelayMs;
  signal.throwIfAborted();
  const frameCount = await target.recordAndInstall(
    (writeFrame, checkFrameCount) =>
      recordEffectMovie(
        renderCtx,
        sequenceDurationMs,
        initialFrameDelayMs,
        writeFrame,
        signal,
        progress,
        checkFrameCount
      ),
    initialFrameDelayMs,
    signal
  );
  return { frameCount, effectDurationMs: Math.round(frameCount * initialFrameDelayMs) };
}

/** Installs frames that were rendered earlier. */
export async function launchRecordedMovie(
  record: MovieRecorder,
  target: MovieTarget,
  frameDelayMs: number,
  signal: AbortSignal,
  progress?: MovieRenderProgress
) {
  signal.throwIfAborted();
  const initialFrameDelayMs = (await target.prepare?.(signal, frameDelayMs)) ?? frameDelayMs;
  signal.throwIfAborted();
  const frameCount = await target.recordAndInstall(
    async (writeFrame, checkFrameCount) => {
      const metadata = await record(writeFrame, checkFrameCount);
      progress?.onRenderStart(metadata.frameCount, Math.round(metadata.frameCount * initialFrameDelayMs));
      progress?.onFrameRendered(metadata.frameCount, metadata.frameCount);
      return metadata;
    },
    initialFrameDelayMs,
    signal
  );
  return { frameCount, effectDurationMs: Math.round(frameCount * initialFrameDelayMs) };
}

export async function recordEffectMovie(
  renderCtx: RenderContext,
  sequenceDurationMs: number,
  frameDelayMs: number,
  writeFrame: (frame: Buffer) => Promise<void>,
  signal: AbortSignal,
  progressCb?: MovieRenderProgress,
  checkFrameCount?: (frameCount: number, cutOff?: boolean) => void
) {
  const frameFormat = await buildFrameFormat(renderCtx);
  const timing = getFiniteEffectTiming(renderCtx, frameFormat.led_count, sequenceDurationMs, undefined, frameDelayMs);
  const totalFrames = timing.stopOnCycleEnd && timing.frameCount > 1 ? null : timing.frameCount;
  checkFrameCount?.(totalFrames ?? 1);

  const ledMapper = await renderCtx.getLedMapper('movie');
  const movieOutput = new PackedFrameOutputStream(frameFormat, (bytes) => writeFrame(Buffer.from(bytes)));
  const estimatedDurationMs = totalFrames === null ? null : Math.round(totalFrames * timing.frameDelayMs);
  progressCb?.onRenderStart(totalFrames, estimatedDurationMs);

  // Wrap output to track frame-by-frame progress
  const progressOutput = new ProgressTrackingFrameOutputStream(movieOutput, (frameIndex) => {
    progressCb?.onFrameRendered(frameIndex, totalFrames);
  });
  const output = new MappedFrameOutputStream(progressOutput, ledMapper);

  const renderStart = Date.now();
  await renderer.renderFinite(
    renderCtx,
    output,
    signal,
    timing,
    false,
    totalFrames === null && checkFrameCount ? (frameCount) => checkFrameCount(frameCount, true) : undefined
  );
  signal.throwIfAborted();
  const frameCount = progressOutput.getFrameCount();
  const renderDuration = Date.now() - renderStart;
  logger.debug(`Movie rendering completed in ${renderDuration}ms with ${frameCount} frames`);
  if (!frameCount) throw new Error('Movie has no frames');

  return { format: frameFormat, frameCount };
}
