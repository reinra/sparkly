export function formatMovieDuration(frameCount: number, fps: number): string {
  const totalSeconds = Math.floor(frameCount / fps);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const frames = Math.max(0, Math.floor(frameCount - totalSeconds * fps));
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')},${String(frames).padStart(2, '0')}`;
}
