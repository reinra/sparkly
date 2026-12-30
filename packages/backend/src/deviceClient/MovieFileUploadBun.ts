import type { MovieFileUploader } from './MovieFileUploader';

declare const Bun: { file(path: string): Blob };

export const uploadMovieFileWithBun: MovieFileUploader = async ({
  url,
  headers,
  filePath,
  byteLength,
  signal,
  onProgress,
}) => {
  // The file body supplies a known length. Bun's native fetch timeout tracks socket inactivity.
  const response = await fetch(url, { method: 'POST', headers, body: Bun.file(filePath), signal });
  if (response.status !== 200) {
    await response.body?.cancel();
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }
  const result = await response.json();
  onProgress(byteLength, byteLength);
  return result;
};
