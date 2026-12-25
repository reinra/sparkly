import type { DeviceHelper } from '../DeviceHelper';
import { logger } from '../logger';
import type { LiveEffectTarget, MovieTarget } from '../render/EffectLauncher';
import type { MovieInstallRequest } from '../render/FrameOutputStream';
import type { DeviceDriver } from './DeviceDriver';

const KEEP_ALIVE_INTERVAL_MS = 5 * 60 * 1000;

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

export function createMovieTarget(
  device: DeviceHelper,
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
      async install(request, signal) {
        localInstall.beforeLoad();
        loadMovie(request);
        dispose();
        localInstall.afterLoad();
        await device.setMode('movie', signal);
      },
    };
  }

  return {
    prepare: (signal) => device.setMode('rt', signal),
    async install(request, signal) {
      await uploadMovie(device.driver, request, signal, progress);
      signal.throwIfAborted();
      await device.setMode('movie', signal);
    },
  };
}

async function uploadMovie(
  driver: DeviceDriver,
  { movie, initialFrameDelayMs }: MovieInstallRequest,
  signal: AbortSignal,
  progress: MovieUploadProgress
): Promise<void> {
  if (!driver.postMovieFull || !driver.setLedMovieConfig) {
    throw new Error('This device does not support movie uploads');
  }
  const { data, format, frameCount } = movie;
  progress.onUploadStart(frameCount, data.byteLength, Math.round(frameCount * initialFrameDelayMs));
  const postStart = Date.now();
  const result = await driver.postMovieFull(data, (bytesSent, totalBytes) => {
    progress.onUploadProgress(bytesSent, totalBytes);
  });
  logger.debug(`postMovieFull completed in ${Date.now() - postStart}ms with frames_number=${result.frames_number}`);
  signal.throwIfAborted();

  progress.onConfiguring();
  await driver.setLedMovieConfig({
    frame_delay: initialFrameDelayMs,
    leds_number: format.led_count,
    frames_number: frameCount,
  });
}
