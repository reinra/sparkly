import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { TwinklyApiClient, type CreateMovieEntryRequest } from '../../src/deviceClient/ApiClient';

const existingMovie = {
  id: 0,
  name: 'Existing movie',
  unique_id: 'fc506268-6c77-455c-859e-308c1d57cf10',
  descriptor_type: 'rgb_raw',
  leds_per_frame: 2,
  frames_number: 1,
  fps: 25,
};

export async function startMovieController({
  version,
  family = 'F',
  capacity = 40,
  uploadCode = 1000,
  alternateSelection = false,
  beforeUploadResponse,
  beforeCreateResponse,
}: {
  version: string;
  family?: string;
  capacity?: number;
  uploadCode?: number;
  alternateSelection?: boolean;
  beforeUploadResponse?: () => Promise<void>;
  beforeCreateResponse?: () => Promise<void>;
}) {
  const movies = [{ ...existingMovie }];
  const writes: { path: string; body: unknown; contentLength?: string }[] = [];
  let reservedFrames = 0;
  let currentId: number | undefined;
  let mode = 'effect';
  const server = createServer(async (request, response) => {
    const path = request.url!;
    const send = (body: object, status = 200) =>
      response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    if (path === '/xled/v1/login') {
      return send({
        code: 1000,
        authentication_token: 'fixture',
        authentication_token_expires_in: 3600,
        'challenge-response': 'fixture',
      });
    }
    if (path === '/xled/v1/verify') return send({ code: 1000 });
    if (path === '/xled/v1/fw/version') return send({ code: 1000, version });
    if (path === '/xled/v1/gestalt') {
      return send({ code: 1000, number_of_led: 2, frame_rate: 28.57, led_profile: 'RGB', fw_family: family });
    }
    if (path === '/xled/v1/movies') {
      return send({
        code: 1000,
        movies,
        available_frames: capacity - reservedFrames - movies.reduce((used, movie) => used + movie.frames_number, 0),
        max_capacity: capacity,
      });
    }
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      const body =
        request.headers['content-type'] === 'application/octet-stream' ? bytes : JSON.parse(bytes.toString());
      writes.push({ path, body, contentLength: request.headers['content-length'] });
      switch (path) {
        case '/xled/v1/movies/new':
          movies.push({ ...(body as CreateMovieEntryRequest), id: movies.length });
          await beforeCreateResponse?.();
          return send({ code: 1000 });
        case '/xled/v1/movies/full':
          await beforeUploadResponse?.();
          return send({ code: uploadCode });
        case '/xled/v1/led/movie/full':
          return send({ code: uploadCode, frames_number: bytes.length / 6 });
        case '/xled/v1/led/movie/config':
          return send({ code: 1000 });
        case '/xled/v1/led/movies/current':
          if (alternateSelection) return send({ code: 1104 }, 404);
          currentId = body.id;
          return send({ code: 1000 });
        case '/xled/v1/movies/current':
          currentId = body.id;
          return send({ code: 1000 });
        case '/xled/v1/led/mode':
          mode = body.mode;
          return send({ code: 1000 });
        default:
          return send({ code: 1104 }, 404);
      }
    } catch (error) {
      if (!request.destroyed) response.destroy(error instanceof Error ? error : undefined);
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const client = new TwinklyApiClient(`127.0.0.1:${(server.address() as AddressInfo).port}`);
  return {
    client,
    writes,
    movies,
    reserveFrames(frames: number) {
      reservedFrames += frames;
    },
    playback: () => ({ currentId, mode }),
    async close() {
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}
