import { logger } from './logger';
import { resolveEffectName, type EffectName } from './effects/EffectName';
import type { TranslationKey, TranslationParams } from './i18n/Metadata';

// ── Types ─────────────────────────────────────────────────────────────

export type MovieTaskStatus = 'rendering' | 'uploading' | 'configuring' | 'completed' | 'error';

export interface MovieTaskProgress {
  status: MovieTaskStatus;
  /** Rendering progress 0–1. For Loop effects this equals the animation phase. */
  progress: number;
  /** Number of frames rendered so far. */
  framesRendered: number;
  /** Estimated total frames (known for Loop/Sequence, 1 for Static, null if unknown). */
  totalFrames: number | null;
  /** Final frame count once rendering is complete. */
  frameCount: number | null;
  /** Total bytes to upload (set when upload starts). */
  uploadBytesTotal: number | null;
  /** Bytes uploaded so far. */
  uploadBytesSent: number;
  /** Error message if status is 'error'. */
  error: string | { key: TranslationKey; params: TranslationParams } | null;
  /** Effect's own duration in milliseconds (null for static effects). */
  effectDurationMs: number | null;
  /** Name source captured when the movie task starts. */
  effectName: EffectName;
  /** Device ID this task belongs to. */
  deviceId: string;
}

// ── In-memory store (one task per device) ─────────────────────────────

const movieTasks = new Map<string, MovieTaskProgress>();

export function startMovieTask(deviceId: string, effectName: EffectName): MovieTaskProgress {
  const task: MovieTaskProgress = {
    status: 'rendering',
    progress: 0,
    framesRendered: 0,
    totalFrames: null,
    frameCount: null,
    uploadBytesTotal: null,
    uploadBytesSent: 0,
    error: null,
    effectDurationMs: null,
    effectName,
    deviceId,
  };
  movieTasks.set(deviceId, task);
  logger.withMetadata({ deviceId, effectName: resolveEffectName(effectName) }).info('Movie task started');
  return task;
}

export function getMovieTaskProgress(deviceId: string): MovieTaskProgress | null {
  return movieTasks.get(deviceId) ?? null;
}

export function clearMovieTask(deviceId: string): void {
  movieTasks.delete(deviceId);
}

export function updateMovieTask(task: MovieTaskProgress, update: Partial<MovieTaskProgress>): boolean {
  if (movieTasks.get(task.deviceId) !== task || !isMovieTaskActive(task.deviceId)) return false;
  Object.assign(task, update);
  return true;
}

export function completeMovieTask(task: MovieTaskProgress, frameCount: number, effectDurationMs: number): void {
  const updated = updateMovieTask(task, {
    status: 'completed',
    progress: 1,
    frameCount,
    framesRendered: frameCount,
    effectDurationMs,
  });
  if (updated)
    logger.withMetadata({ deviceId: task.deviceId, frameCount, effectDurationMs }).info('Movie task completed');
}

export function failMovieTask(task: MovieTaskProgress, error: NonNullable<MovieTaskProgress['error']>): void {
  const updated = updateMovieTask(task, {
    status: 'error',
    error,
  });
  if (updated) logger.withMetadata({ deviceId: task.deviceId, error }).error('Movie task failed');
}

/** Returns true if the given device has an in-progress movie task. */
export function isMovieTaskActive(deviceId: string): boolean {
  const task = movieTasks.get(deviceId);
  if (!task) return false;
  return task.status === 'rendering' || task.status === 'uploading' || task.status === 'configuring';
}
