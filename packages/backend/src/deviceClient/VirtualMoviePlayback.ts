import { LedType } from '../color/Color8bit';
import type { MovieInstallRequest, RecordedMovie } from '../render/FrameOutputStream';

export function validateMovieFrameDelay(frameDelayMs: number): void {
  if (!Number.isFinite(frameDelayMs) || frameDelayMs <= 0) {
    throw new Error('Movie frame delay must be a positive number of milliseconds');
  }
}

export class VirtualMoviePlayback {
  private readonly movie: RecordedMovie;
  private readonly bytesPerFrame: number;
  private frameDelayMs: number;
  private position = 0;
  private positionTimeMs: number;

  constructor(
    { movie, initialFrameDelayMs }: MovieInstallRequest,
    private readonly now: () => number
  ) {
    const bytesPerFrame = movie.format.led_count * 3;
    if (
      movie.format.led_type !== LedType.RGB ||
      !Number.isSafeInteger(movie.format.led_count) ||
      movie.format.led_count <= 0 ||
      !Number.isSafeInteger(movie.frameCount) ||
      movie.frameCount <= 0 ||
      movie.data.length !== movie.frameCount * bytesPerFrame
    ) {
      throw new Error('Invalid movie for the virtual RGB strip');
    }
    validateMovieFrameDelay(initialFrameDelayMs);
    this.movie = movie;
    this.bytesPerFrame = bytesPerFrame;
    this.frameDelayMs = initialFrameDelayMs;
    this.positionTimeMs = this.now();
  }

  restart(): void {
    this.position = 0;
    this.positionTimeMs = this.now();
  }

  setFrameDelayMs(frameDelayMs: number): void {
    validateMovieFrameDelay(frameDelayMs);
    const now = this.now();
    this.position = this.positionAt(now) % this.movie.frameCount;
    this.positionTimeMs = now;
    this.frameDelayMs = frameDelayMs;
  }

  getFrame(): Buffer {
    const index = Math.floor(this.positionAt(this.now())) % this.movie.frameCount;
    const start = index * this.bytesPerFrame;
    return this.movie.data.subarray(start, start + this.bytesPerFrame);
  }

  private positionAt(now: number): number {
    return this.position + (now - this.positionTimeMs) / this.frameDelayMs;
  }
}
