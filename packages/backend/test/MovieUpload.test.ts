import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { getMaxFittingMovieLength, getMovieFrameCount, Locale, ParameterGroup } from '@sparkly/common';
import { ConnectionStatus, DeviceHelper } from '../src/DeviceHelper';
import { devices } from '../src/DeviceList';
import { deviceService } from '../src/DeviceService';
import { EffectWrapper } from '../src/EffectWrapper';
import { DeviceUnreachableError, MovieEntryRejectedError } from '../src/deviceClient/ApiClient';
import {
  createMovieTarget,
  getMovieLibraryCapacity,
  MovieLibraryUploadError,
  MovieSlotsFullError,
} from '../src/deviceClient/DevicePlayback';
import { DeviceRenderContext } from '../src/deviceClient/DeviceRenderContext';
import { getMovieRenderOptions } from '../src/deviceClient/MovieRenderSettings';
import { VirtualDeviceDriver } from '../src/deviceClient/VirtualDeviceDriver';
import { DEFAULT_VIRTUAL_DEVICE_LAYOUT } from '../src/deviceClient/VirtualDeviceLayout';
import { StaticAlternatingColorEffect } from '../src/effects/library/Effects1D';
import { GraphWormEffect } from '../src/effects/library/GraphWormEffect';
import { GraphSnowEffect } from '../src/effects/library/snow/GraphSnowEffect';
import { launchEffectAsMovie, type MovieRenderProgress } from '../src/render/EffectLauncher';
import { withTemporaryMovieFile } from '../src/render/MovieFile';
import { startMovieController } from './fixtures/MovieController';

test('Movie length settings stay separate from the auto-rotate length', async () => {
  const device = new DeviceHelper('virtual', new VirtualDeviceDriver(2), 'Virtual device');
  const wrapper = new EffectWrapper('worm', new GraphWormEffect(), { custom: 'Worm' });
  device.getDeviceParams().setValue('sequenceLength', 400);
  device.getDeviceParams().setValue('autoRotateMode', 'movie-length');
  device.getDeviceParams().setValue('autoRotate', true);

  assert.equal(device.getMovieLengthRotation()?.sequenceDurationMs, 400_000);
  const autoRotate = device
    .getParameterLayouts()
    [ParameterGroup.DEVICE]?.find((entry) => 'id' in entry && entry.id === 'device.auto-rotate');
  assert(autoRotate && 'parameters' in autoRotate);
  assert(autoRotate.parameters.includes('device.sequenceLength'));
  const options = await getMovieRenderOptions(device, wrapper, 63_424);
  assert.deepEqual(options.length, { seconds: { min: 1, max: 63_424, value: 30 } });
});

test('Movie capacity yields the longest whole seconds or cycles for the selected FPS', () => {
  assert.equal(getMovieFrameCount(400, 83), 33_200);
  assert.equal(getMovieFrameCount(400, 60), 24_000);
  assert.equal(getMaxFittingMovieLength(29_632, 83, 1, 63_424), 357);
  assert.equal(getMaxFittingMovieLength(29_632, 30, 1, 63_424), 987);
  assert.equal(getMaxFittingMovieLength(322, 20, 2.3, 100), 7);
  assert.equal(getMaxFittingMovieLength(321, 20, 2.3, 100), 6);
  assert.equal(getMaxFittingMovieLength(29, 30, 1, 600), 0);
});

function sendMovie(
  controller: Awaited<ReturnType<typeof startMovieController>>,
  name: string,
  {
    signal = new AbortController().signal,
    onUploadProgress = () => {},
    renderProgress,
    effect = new StaticAlternatingColorEffect(),
  }: {
    signal?: AbortSignal;
    onUploadProgress?: (sent: number, total: number) => void;
    renderProgress?: MovieRenderProgress;
    effect?: StaticAlternatingColorEffect | GraphSnowEffect;
  } = {}
) {
  const hardware = new DeviceHelper('hardware-test', controller.client, 'Controller');
  const virtualDriver =
    effect instanceof GraphSnowEffect
      ? new VirtualDeviceDriver(150, { ...DEFAULT_VIRTUAL_DEVICE_LAYOUT, mode: 'christmas-tree-example' })
      : new VirtualDeviceDriver(2);
  const virtual = new DeviceHelper('virtual-test', virtualDriver, 'Virtual render target');
  const wrapper = new EffectWrapper(effect.effectId, effect, { custom: name });
  const context = new DeviceRenderContext(virtual, wrapper, { frameDelayMs: 35, speedMultiplier: 1 });
  const target = createMovieTarget(
    hardware,
    name,
    { onUploadStart() {}, onUploadProgress, onConfiguring() {} },
    { beforeLoad() {}, afterLoad() {} }
  );
  return launchEffectAsMovie(context, target, signal, 1000, renderProgress);
}

test('Firmware 2.5.6 sends a movie file with a known length and selects its new library entry', async (t) => {
  const controller = await startMovieController({ version: '2.5.6', alternateSelection: true });
  t.after(() => controller.close());

  const progress: number[] = [];
  const result = await sendMovie(controller, 'Põhjamaine film', { onUploadProgress: (sent) => progress.push(sent) });
  assert.deepEqual(result, { frameCount: 1, effectDurationMs: 36 });
  assert.deepEqual(progress, [6]);
  assert.deepEqual(
    controller.writes.map(({ path }) => path),
    [
      '/xled/v1/movies/new',
      '/xled/v1/movies/full',
      '/xled/v1/led/movies/current',
      '/xled/v1/movies/current',
      '/xled/v1/led/mode',
    ]
  );
  assert.equal(controller.writes[1].contentLength, '6');
  const uploaded = controller.writes[1].body;
  assert(Buffer.isBuffer(uploaded));
  assert.equal(uploaded.byteLength, 6);
  assert.equal(controller.movies[1].name, 'Põhjamaine fil');
  assert.equal(controller.movies[1].fps, 28);
  assert.deepEqual(controller.playback(), { currentId: 1, mode: 'movie' });

  await sendMovie(controller, 'Another movie');
  assert.deepEqual(
    controller.movies.map(({ name }) => name),
    ['Existing movie', 'Põhjamaine fil', 'Another movie']
  );
  assert.deepEqual(controller.playback(), { currentId: 2, mode: 'movie' });
});

for (const options of [{ version: '2.5.5' }, { version: '2.8.9', family: 'D' }]) {
  test(`Firmware ${options.version}${options.family ? ` family ${options.family}` : ''} uses the legacy movie endpoints`, async (t) => {
    const controller = await startMovieController(options);
    t.after(() => controller.close());

    await sendMovie(controller, 'Legacy movie');
    assert.deepEqual(
      controller.writes.map(({ path }) => path),
      ['/xled/v1/led/mode', '/xled/v1/led/movie/full', '/xled/v1/led/movie/config', '/xled/v1/led/mode']
    );
    assert.equal(controller.writes[1].contentLength, '6');
    assert.deepEqual(controller.writes[2].body, { frame_delay: 35, leds_number: 2, frames_number: 1 });
    assert.equal(controller.playback().mode, 'movie');
  });
}

test('A movie of known size is rejected before rendering if it does not fit', async (t) => {
  const controller = await startMovieController({ version: '2.10.0', capacity: 1 });
  t.after(() => controller.close());

  await assert.rejects(
    () =>
      sendMovie(controller, 'No space', {
        renderProgress: {
          onRenderStart: () => assert.fail('Rendering should not start'),
          onFrameRendered: () => assert.fail('No frames should be rendered'),
        },
      }),
    { requiredFrames: 1, availableFrames: 0 }
  );
  assert.deepEqual(controller.writes, []);
});

test('A movie of unknown length stops before rendering a frame that would exceed capacity', async (t) => {
  const controller = await startMovieController({ version: '2.8.9', capacity: 3 });
  t.after(() => controller.close());

  const frames: number[] = [];
  await assert.rejects(
    () =>
      sendMovie(controller, 'Snow', {
        effect: new GraphSnowEffect(),
        renderProgress: {
          onRenderStart: (total) => assert.equal(total, null),
          onFrameRendered: (frame) => frames.push(frame),
        },
      }),
    { requiredFrames: 3, availableFrames: 2 }
  );
  assert.deepEqual(frames, [1, 2]);
  assert.deepEqual(controller.writes, []);
});

test('The library capacity is checked again after rendering and before creating an entry', async (t) => {
  const controller = await startMovieController({ version: '2.8.9', capacity: 2 });
  t.after(() => controller.close());

  await assert.rejects(
    () =>
      sendMovie(controller, 'Space taken while rendering', {
        renderProgress: {
          onRenderStart: (total) => assert.equal(total, 1),
          onFrameRendered: () => controller.reserveFrames(1),
        },
      }),
    { requiredFrames: 1, availableFrames: 0 }
  );
  assert.deepEqual(controller.writes, []);
});

test('A controller with all 55 slots occupied refuses a new effect before rendering, even with free frames', async (t) => {
  const controller = await startMovieController({ version: '2.9.1', capacity: 2000, movieLimit: 55 });
  t.after(() => controller.close());
  for (let id = 1; id < 55; id++) {
    controller.movies.push({ ...controller.movies[0], id, unique_id: crypto.randomUUID() });
  }
  const device = new DeviceHelper('movie-slots-test', controller.client, 'Controller');
  device.connectionStatus = ConnectionStatus.ONLINE;
  devices[device.id] = device;
  t.after(() => {
    delete devices[device.id];
  });

  assert.deepEqual(await getMovieLibraryCapacity(device), {
    availableFrames: 1945,
    maxFrames: 2000,
    movieSlots: { used: 55, limit: 55 },
  });
  const options = await deviceService.getMovieOptions(device.id, 'red');
  assert.deepEqual(options.movieSlots, { used: 55, limit: 55 });
  assert.equal(options.availableFrames, 1945);
  await deviceService.sendMovie(device.id, 'red');
  for (let attempt = 0; attempt < 100; attempt++) {
    if (deviceService.getMovieStatus(device.id)?.status === 'error') break;
    await delay(10);
  }
  assert.match(deviceService.getMovieStatus(device.id, Locale.English)?.error ?? '', /All 55 effect slots are full/);
  assert.match(deviceService.getMovieStatus(device.id, Locale.Estonian)?.error ?? '', /Kõik 55 efektikohta on täis/);
  assert.deepEqual(controller.writes, []);
});

test('Slot availability is checked again after rendering', async (t) => {
  const controller = await startMovieController({ version: '2.9.1', movieLimit: 2 });
  t.after(() => controller.close());

  await assert.rejects(
    () =>
      sendMovie(controller, 'Slot taken while rendering', {
        renderProgress: {
          onRenderStart() {},
          onFrameRendered: () => {
            controller.movies.push({ ...controller.movies[0], id: 1, unique_id: crypto.randomUUID() });
          },
        },
      }),
    MovieSlotsFullError
  );
  assert.deepEqual(controller.writes, []);
});

test('HTTP 406 maps to a full library only when the refreshed slot count confirms it', async (t) => {
  let fillLastSlot = false;
  const controller = await startMovieController({
    version: '2.9.1',
    movieLimit: 2,
    beforeCreate() {
      if (fillLastSlot) {
        controller.movies.push({ ...controller.movies[0], id: 1, unique_id: crypto.randomUUID() });
      }
      return 406;
    },
  });
  t.after(() => controller.close());

  await assert.rejects(
    () => sendMovie(controller, 'Refused with free slots'),
    (error) => error instanceof MovieLibraryUploadError && error.cause instanceof MovieEntryRejectedError
  );
  fillLastSlot = true;
  await assert.rejects(
    () => sendMovie(controller, 'Slot taken while creating an entry'),
    (error) =>
      error instanceof MovieSlotsFullError && error.limit === 2 && error.cause instanceof MovieEntryRejectedError
  );
  assert.deepEqual(
    controller.writes.map(({ path }) => path),
    ['/xled/v1/movies/new', '/xled/v1/movies/new']
  );
});

test('A connection failure while creating the entry preserves the cause and allows a retry', async (t) => {
  let disconnect = true;
  const controller = await startMovieController({
    version: '2.9.1',
    beforeCreate() {
      if (disconnect) throw new Error('Connection interrupted');
    },
  });
  t.after(() => controller.close());

  await assert.rejects(
    () => sendMovie(controller, 'Interrupted'),
    (error) =>
      error instanceof MovieLibraryUploadError && !error.entryExists && error.cause instanceof DeviceUnreachableError
  );
  disconnect = false;
  await sendMovie(controller, 'Retried');
  assert.equal(controller.movies.length, 2);
});

test('A slow movie entry response outlives the usual one-second device request deadline', async (t) => {
  const controller = await startMovieController({
    version: '2.8.9',
    beforeCreateResponse: () => delay(1200),
  });
  t.after(() => controller.close());

  await sendMovie(controller, 'Slow flash');
  assert.deepEqual(controller.playback(), { currentId: 1, mode: 'movie' });
});

test('A failed movie upload reports the remaining entry and leaves playback alone', async (t) => {
  const controller = await startMovieController({ version: '2.8.9', uploadCode: 1104 });
  t.after(() => controller.close());

  await assert.rejects(() => sendMovie(controller, 'Rejected'), /1104.*lists the new movie entry/);
  assert.deepEqual(
    controller.writes.map(({ path }) => path),
    ['/xled/v1/movies/new', '/xled/v1/movies/full']
  );
  assert.equal(controller.playback().mode, 'effect');
});

test('A replacement upload waits for an aborted upload and then selects its own movie', async (t) => {
  let releaseUpload!: () => void;
  let notifyUploading!: () => void;
  const uploadReceived = new Promise<void>((resolve) => {
    notifyUploading = resolve;
  });
  const uploadResponse = new Promise<void>((resolve) => {
    releaseUpload = resolve;
  });
  const controller = await startMovieController({
    version: '2.8.9',
    beforeUploadResponse() {
      notifyUploading();
      return uploadResponse;
    },
  });
  t.after(() => {
    releaseUpload();
    return controller.close();
  });

  const abort = new AbortController();
  const cancelled = assert.rejects(
    () => sendMovie(controller, 'Cancelled', { signal: abort.signal }),
    /cancelled.*new movie entry/
  );
  await uploadReceived;
  const replacement = sendMovie(controller, 'Replacement');
  abort.abort();
  releaseUpload();
  await cancelled;
  await replacement;

  assert.deepEqual(
    controller.writes.map(({ path }) => path),
    [
      '/xled/v1/movies/new',
      '/xled/v1/movies/full',
      '/xled/v1/movies/new',
      '/xled/v1/movies/full',
      '/xled/v1/led/movies/current',
      '/xled/v1/led/mode',
    ]
  );
  assert.deepEqual(controller.playback(), { currentId: 2, mode: 'movie' });
});

test('An aborted recording removes its temporary file', async () => {
  const controller = new AbortController();
  let path: string | undefined;
  await assert.rejects(
    withTemporaryMovieFile(async (writeFrame, finish) => {
      await writeFrame(Buffer.from([0, 0, 0]));
      path = (await finish()).path;
      controller.abort();
      controller.signal.throwIfAborted();
    }),
    { name: 'AbortError' }
  );
  assert(path);
  await assert.rejects(() => stat(path), { code: 'ENOENT' });
});
