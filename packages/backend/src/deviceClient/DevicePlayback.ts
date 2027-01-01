import { randomUUID } from 'node:crypto';
import type { DeviceHelper } from '../DeviceHelper';
import { LedType } from '../color/Color8bit';
import { logger } from '../logger';
import type { LiveEffectTarget } from '../render/EffectLauncher';
import type { MovieInstallRequest } from '../render/FrameOutputStream';
import { withTemporaryMovieFile, type MovieFile } from '../render/MovieFile';
import { createBufferedMovieTarget, type MovieTarget } from '../render/MovieTarget';
import { MovieEntryRejectedError } from './ApiClient';
import type { DeviceDriver } from './DeviceDriver';

const KEEP_ALIVE_INTERVAL_MS = 5 * 60 * 1000;
const pendingLibraryChanges = new Map<string, Promise<void>>();

/** Runs changes to one controller's stored movies one at a time. */
export async function withMovieLibraryLock<T>(deviceId: string, change: () => Promise<T>): Promise<T> {
  const current = (pendingLibraryChanges.get(deviceId) ?? Promise.resolve()).then(change);
  const settled = current.then(
    () => {},
    () => {}
  );
  pendingLibraryChanges.set(deviceId, settled);
  try {
    return await current;
  } finally {
    if (pendingLibraryChanges.get(deviceId) === settled) pendingLibraryChanges.delete(deviceId);
  }
}

export function createLiveEffectTarget(device: DeviceHelper, switchToRealtime: boolean): LiveEffectTarget | undefined {
  const sendLedValues = device.driver.sendLedValues?.bind(device.driver);
  if (!sendLedValues) return;
  return {
    writeValues(values) {
      logger.withMetadata({ device: device.driver.getIp() }).trace('Sending LED values');
      return sendLedValues(values);
    },
    async open(signal) {
      if (device.driver.appManagesPlayback) {
        if (switchToRealtime && device.getMode() !== 'rt') await device.setMode('rt', signal);
        return;
      }
      return openHardwarePlayback(device, signal);
    },
  };
}

async function openHardwarePlayback(device: DeviceHelper, signal: AbortSignal) {
  await device.setMode('rt', signal);
  if (signal.aborted) return;
  const keepAlive = setInterval(() => {
    device.setMode('rt', signal).catch((err) => {
      if (!signal.aborted) logger.error('Keep-alive call failed:', err);
    });
  }, KEEP_ALIVE_INTERVAL_MS);
  const stopKeepAlive = () => clearInterval(keepAlive);
  signal.addEventListener('abort', stopKeepAlive, { once: true });
  return () => {
    stopKeepAlive();
    signal.removeEventListener('abort', stopKeepAlive);
  };
}

export interface MovieUploadProgress {
  onUploadStart(frameCount: number, uploadBytesTotal: number, effectDurationMs: number): void;
  onUploadProgress(bytesSent: number, bytesTotal: number): void;
  onConfiguring(): void;
}

interface DeviceMovieTarget extends MovieTarget {
  /** Cancels an installation while the device is still rendering the recording. */
  readonly cancellationSignal?: AbortSignal;
  dispose?(): void;
}

export class MovieLibraryUploadError extends Error {
  constructor(
    message: string,
    readonly entryExists: boolean,
    readonly cause: unknown
  ) {
    super(message);
  }
}

export class MovieSlotsFullError extends Error {
  constructor(
    readonly limit: number,
    readonly cause?: unknown
  ) {
    super(`All ${limit} movie slots are occupied`);
  }
}

export class MovieCapacityError extends Error {
  constructor(
    readonly requiredFrames: number,
    readonly availableFrames: number,
    /** Rendering stopped here, so the full length of the movie is unknown. */
    readonly cutOff = false
  ) {
    super(`The movie needs at least ${requiredFrames} frames, but the controller has ${availableFrames} free`);
  }
}

export function createMovieTarget(
  device: DeviceHelper,
  name: string,
  progress: MovieUploadProgress,
  localInstall: { beforeLoad(): void; afterLoad(): void }
): DeviceMovieTarget {
  const loadMovie = device.driver.loadMovie?.bind(device.driver);
  if (loadMovie) {
    const modeChanges = device.getModeChangeSignal();
    const recording = new AbortController();
    const cancelRecording = () => recording.abort();
    modeChanges.addEventListener('abort', cancelRecording, { once: true });
    if (modeChanges.aborted) cancelRecording();
    const dispose = () => modeChanges.removeEventListener('abort', cancelRecording);
    return {
      cancellationSignal: recording.signal,
      dispose,
      ...createBufferedMovieTarget(async (request, signal) => {
        localInstall.beforeLoad();
        loadMovie(request);
        dispose();
        localInstall.afterLoad();
        await device.setMode('movie', signal);
      }),
    };
  }

  let library: { fps: number; availableFrames: number } | undefined;
  return {
    async prepare(signal, frameDelayMs) {
      const capacity = await getMovieLibraryCapacity(device, signal);
      if (!capacity) {
        await device.setMode('rt', signal);
        return;
      }
      ensureMovieSlotAvailable(capacity.movieSlots);
      const fps = Math.max(1, Math.floor(1000 / frameDelayMs + 1e-9));
      library = { fps, availableFrames: capacity.availableFrames };
      return 1000 / fps;
    },
    recordAndInstall(record, initialFrameDelayMs, signal) {
      const uploadLibrary = library;
      return withTemporaryMovieFile(async (writeFrame, finish) => {
        const checkFrameCount = uploadLibrary
          ? (frameCount: number, cutOff?: boolean) =>
              ensureMovieCapacity(frameCount, uploadLibrary.availableFrames, cutOff)
          : undefined;
        const metadata = await record(writeFrame, checkFrameCount);
        const request = { movie: { ...metadata, data: await finish() }, initialFrameDelayMs };
        await withMovieLibraryLock(device.id, async () => {
          signal.throwIfAborted();
          if (uploadLibrary) {
            await uploadLibraryMovie(device.driver, name, request, uploadLibrary.fps, signal, progress);
          } else {
            await uploadLegacyMovie(device.driver, request, signal, progress);
          }
          signal.throwIfAborted();
          await device.setMode('movie', signal);
        });
        return metadata.frameCount;
      });
    },
  };
}

export async function getMovieLibraryCapacity(device: DeviceHelper, signal?: AbortSignal) {
  const { driver } = device;
  if (driver.loadMovie) return;
  if (!driver.getFirmwareVersion) throw new Error('Cannot read the controller firmware version');
  const { version } = await driver.getFirmwareVersion();
  const parts = /^(\d+)\.(\d+)\.(\d+)(?:[-+][\w.+-]+)?$/.exec(version);
  if (!parts) throw new Error(`Unrecognized controller firmware version: ${version}`);
  const major = Number(parts[1]);
  const minor = Number(parts[2]);
  const patch = Number(parts[3]);
  const versionSupportsLibrary = major > 2 || (major === 2 && (minor > 5 || (minor === 5 && patch >= 6)));
  signal?.throwIfAborted();
  if (!versionSupportsLibrary || (await device.getGestalt()).fw_family === 'D') return;
  if (!driver.listMovies || !driver.createMovieEntry || !driver.postLibraryMovieFull || !driver.setCurrentMovie) {
    throw new Error('This driver does not support movie library uploads');
  }
  const library = await driver.listMovies();
  signal?.throwIfAborted();
  if (!library) throw new Error(`Firmware ${version} did not expose a movie library`);
  return {
    availableFrames: library.available_frames,
    maxFrames: library.max_capacity,
    movieSlots: getMovieSlots(library),
  };
}

export function getMovieSlots({ max, movies }: { max?: number; movies: readonly unknown[] }) {
  if (max === undefined || !Number.isSafeInteger(max) || max <= 0) return;
  return { used: movies.length, limit: max };
}

function ensureMovieSlotAvailable(slots: ReturnType<typeof getMovieSlots>, cause?: unknown): void {
  if (slots && slots.used >= slots.limit) throw new MovieSlotsFullError(slots.limit, cause);
}

function ensureMovieCapacity(frameCount: number, availableFrames: number, cutOff?: boolean): void {
  if (frameCount > availableFrames) throw new MovieCapacityError(frameCount, availableFrames, cutOff);
}

async function uploadLegacyMovie(
  driver: DeviceDriver,
  { movie, initialFrameDelayMs }: MovieInstallRequest<MovieFile>,
  signal: AbortSignal,
  progress: MovieUploadProgress
): Promise<void> {
  if (!driver.postMovieFull || !driver.setLedMovieConfig) {
    throw new Error('This device does not support movie uploads');
  }
  const { data, format, frameCount } = movie;
  progress.onUploadStart(frameCount, data.byteLength, Math.round(frameCount * initialFrameDelayMs));
  const result = await driver.postMovieFull(data, signal, (bytesSent, totalBytes) =>
    progress.onUploadProgress(bytesSent, totalBytes)
  );
  signal.throwIfAborted();
  if (result.frames_number !== undefined && result.frames_number !== frameCount) {
    throw new Error(`Controller received ${result.frames_number} of ${frameCount} movie frames`);
  }

  progress.onConfiguring();
  await driver.setLedMovieConfig({
    frame_delay: initialFrameDelayMs,
    leds_number: format.led_count,
    frames_number: frameCount,
  });
}

async function uploadLibraryMovie(
  driver: DeviceDriver,
  name: string,
  { movie, initialFrameDelayMs }: MovieInstallRequest<MovieFile>,
  fps: number,
  signal: AbortSignal,
  progress: MovieUploadProgress
): Promise<void> {
  if (!driver.listMovies || !driver.createMovieEntry || !driver.postLibraryMovieFull || !driver.setCurrentMovie) {
    throw new Error('This driver does not support movie library uploads');
  }
  const { data, format, frameCount } = movie;
  const library = await driver.listMovies();
  signal.throwIfAborted();
  if (!library) throw new Error('The controller movie library is unavailable');
  ensureMovieSlotAvailable(getMovieSlots(library));
  ensureMovieCapacity(frameCount, library.available_frames);

  const uuid = randomUUID();
  let movieName = '';
  // Some controllers accept names of at most 15 UTF-8 bytes.
  for (const character of name) {
    if (Buffer.byteLength(movieName + character) > 15) break;
    movieName += character;
  }
  try {
    await driver.createMovieEntry({
      name: movieName || 'Sparkly',
      unique_id: uuid,
      descriptor_type: format.led_type === LedType.RGB ? 'rgb_raw' : 'rgbw_raw',
      leds_per_frame: format.led_count,
      frames_number: frameCount,
      fps,
    });
    signal.throwIfAborted();
    progress.onUploadStart(frameCount, data.byteLength, Math.round(frameCount * initialFrameDelayMs));
    await driver.postLibraryMovieFull(data, signal, (bytesSent, totalBytes) =>
      progress.onUploadProgress(bytesSent, totalBytes)
    );
    signal.throwIfAborted();
    progress.onConfiguring();
    const saved = (await driver.listMovies())?.movies.find((entry) => entry.unique_id.toLowerCase() === uuid);
    signal.throwIfAborted();
    if (!saved || saved.frames_number !== frameCount) {
      throw new Error('The controller did not report the uploaded movie with the expected frame count');
    }
    await driver.setCurrentMovie(saved.id);
  } catch (error) {
    let latest: typeof library | null = null;
    try {
      latest = await driver.listMovies();
    } catch (readError) {
      logger.withMetadata({ uuid, readError }).debug('Could not refresh the movie library after upload');
    }
    const entryExists = latest?.movies.some((entry) => entry.unique_id.toLowerCase() === uuid) ?? false;
    if (!signal.aborted && error instanceof MovieEntryRejectedError && latest && !entryExists) {
      ensureMovieSlotAvailable(getMovieSlots(latest), error);
    }
    let detail = 'The movie library could not be checked';
    if (latest) {
      detail = entryExists
        ? 'The controller lists the new movie entry'
        : 'The controller does not list the new movie entry';
    }
    const message = signal.aborted
      ? 'Movie task was cancelled'
      : error instanceof Error
        ? error.message
        : String(error);
    throw new MovieLibraryUploadError(`${message}. ${detail}.`, entryExists, error);
  }
}
