/** Rounds up to a whole frame without adding a frame due to floating-point rounding at integer boundaries. */
export function getMovieFrameCount(durationSeconds: number, fps: number): number {
  const frames = durationSeconds * fps;
  return Math.max(1, Math.ceil(frames - Math.abs(frames) * Number.EPSILON * 4));
}

/** Returns the greatest whole number of seconds or cycles that fits. Zero means no selectable length fits. */
export function getMaxFittingMovieLength(availableFrames: number, fps: number, secondsPerUnit: number, max: number) {
  let low = 0;
  let high = Math.floor(max);
  while (low < high) {
    const length = low + Math.ceil((high - low) / 2);
    if (getMovieFrameCount(length * secondsPerUnit, fps) <= availableFrames) low = length;
    else high = length - 1;
  }
  return low;
}
