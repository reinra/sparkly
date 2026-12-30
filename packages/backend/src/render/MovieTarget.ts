import type { MovieInstallRequest, RecordedMovie } from './FrameOutputStream';

export type MovieRecorder = (
  writeFrame: (frame: Buffer) => Promise<void>,
  /** Validates the known minimum number of frames before they are written. */
  checkFrameCount?: (frameCount: number, cutOff?: boolean) => void
) => Promise<Omit<RecordedMovie, 'data'>>;

export interface MovieTarget {
  /** Prepares the target and optionally returns the playback delay in milliseconds. */
  prepare?(signal: AbortSignal, frameDelayMs: number): Promise<number | void>;
  /** Records and installs the movie, then returns its frame count. */
  recordAndInstall(record: MovieRecorder, initialFrameDelayMs: number, signal: AbortSignal): Promise<number>;
}

export function createBufferedMovieTarget(
  install: (request: MovieInstallRequest, signal: AbortSignal) => Promise<void>
): MovieTarget {
  return {
    async recordAndInstall(record, initialFrameDelayMs, signal) {
      const frames: Buffer[] = [];
      const metadata = await record(async (frame) => {
        frames.push(frame);
      });
      signal.throwIfAborted();
      await install({ movie: { ...metadata, data: Buffer.concat(frames) }, initialFrameDelayMs }, signal);
      return metadata.frameCount;
    },
  };
}
