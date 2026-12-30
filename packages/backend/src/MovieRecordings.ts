import { randomUUID } from 'node:crypto';
import type { MovieRecordingStatusResponse } from '@sparkly/common';
import type { DeviceRenderContext } from './deviceClient/DeviceRenderContext';
import type { EffectWrapper } from './EffectWrapper';
import { logger } from './logger';
import { recordEffectMovie } from './render/EffectLauncher';
import type { MovieRecorder } from './render/MovieTarget';

interface MovieRecording {
  readonly id: string;
  readonly effect: EffectWrapper;
  readonly frameDelayMs: number;
  readonly frames: Buffer[];
  readonly abort: AbortController;
  /** Set once the whole cycle has been rendered. */
  metadata?: Awaited<ReturnType<MovieRecorder>>;
  error?: string;
}

/**
 * Renders effects of unknown length ahead of sending, so that their real length can be shown
 * and exactly the measured frames are sent. Keeps at most one recording in memory per device.
 */
export class MovieRecordings {
  private readonly recordings = new Map<string, MovieRecording>();

  start(deviceId: string, effect: EffectWrapper, renderCtx: DeviceRenderContext, frameDelayMs: number): string {
    this.recordings.get(deviceId)?.abort.abort();
    const recording: MovieRecording = {
      id: randomUUID(),
      effect,
      frameDelayMs,
      frames: [],
      abort: new AbortController(),
    };
    this.recordings.set(deviceId, recording);
    void this.render(recording, renderCtx);
    return recording.id;
  }

  getStatus(deviceId: string, id: string): MovieRecordingStatusResponse {
    const recording = this.find(deviceId, id);
    const status = recording.error ? 'error' : recording.metadata ? 'ready' : 'rendering';
    return { status, framesRendered: recording.frames.length, error: recording.error ?? null };
  }

  /** Returns a recorder that replays a finished recording of the same effect and frame rate. */
  getRecorder(deviceId: string, id: string, effect: EffectWrapper, frameDelayMs: number): MovieRecorder {
    const recording = this.find(deviceId, id);
    const { metadata, frames } = recording;
    if (!metadata) throw new Error('The movie is still being rendered');
    if (recording.effect !== effect || recording.frameDelayMs !== frameDelayMs) {
      throw new Error('The rendered movie does not match the selected settings');
    }
    return async (writeFrame, checkFrameCount) => {
      checkFrameCount?.(metadata.frameCount);
      for (const frame of frames) await writeFrame(frame);
      return metadata;
    };
  }

  discard(deviceId: string, id: string): void {
    const recording = this.recordings.get(deviceId);
    if (recording?.id !== id) return;
    recording.abort.abort();
    this.recordings.delete(deviceId);
  }

  private find(deviceId: string, id: string): MovieRecording {
    const recording = this.recordings.get(deviceId);
    if (recording?.id !== id) throw new Error('The rendered movie is no longer available');
    return recording;
  }

  private async render(recording: MovieRecording, renderCtx: DeviceRenderContext): Promise<void> {
    const { frames, frameDelayMs, abort } = recording;
    try {
      recording.metadata = await recordEffectMovie(
        renderCtx,
        0,
        frameDelayMs,
        async (frame) => {
          frames.push(frame);
        },
        abort.signal
      );
    } catch (error: unknown) {
      if (abort.signal.aborted) return;
      recording.error = error instanceof Error ? error.message : String(error);
      logger.withMetadata({ effect: recording.effect.getName() }).error(`Movie rendering failed: ${recording.error}`);
    }
  }
}
