import { createReadStream } from 'node:fs';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { pipeline } from 'node:stream/promises';
import type { MovieFileUploader } from './MovieFileUploader';

const UPLOAD_IDLE_TIMEOUT_MS = 5 * 60 * 1000;

export const uploadMovieFileWithNode: MovieFileUploader = async ({
  url,
  headers,
  filePath,
  byteLength,
  signal,
  onProgress,
}) => {
  const request = httpRequest(url, {
    method: 'POST',
    headers: { ...headers, 'Content-Length': String(byteLength) },
    signal,
  });
  request.setTimeout(UPLOAD_IDLE_TIMEOUT_MS, () => {
    request.destroy(new Error('Movie upload timed out after 5 minutes without network activity'));
  });
  const source = createReadStream(filePath);
  const closed = new Promise<void>((resolve) => source.once('close', resolve));
  const reply = new Promise<IncomingMessage>((resolve, reject) => {
    request.once('response', resolve);
    request.once('error', reject);
  });
  const upload = pipeline(
    source,
    async function* (chunks: AsyncIterable<Buffer>) {
      let bytesSent = 0;
      for await (const chunk of chunks) {
        bytesSent += chunk.byteLength;
        onProgress(bytesSent, byteLength);
        yield chunk;
      }
    },
    request
  );

  try {
    const [response] = await Promise.all([reply, upload]);
    if (response.statusCode !== 200) {
      response.resume();
      throw new Error(`HTTP ${response.statusCode}: ${response.statusMessage}`);
    }
    response.setEncoding('utf8');
    let json = '';
    for await (const chunk of response) json += chunk;
    return JSON.parse(json);
  } finally {
    request.destroy();
    source.destroy();
    await closed;
  }
};
