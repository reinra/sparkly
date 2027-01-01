import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { DeviceHelper } from '../src/DeviceHelper';
import { deleteSavedEffects, getSavedEffects, playSavedEffect } from '../src/deviceClient/SavedEffects';
import { startMovieController } from './fixtures/MovieController';

async function setup(t: TestContext, version = '2.9.1', movieLimit?: number) {
  const controller = await startMovieController({ version, movieLimit });
  t.after(() => controller.close());
  for (const [id, name] of ['Second', 'Third'].entries()) {
    controller.movies.push({ ...controller.movies[0], id: id + 1, name, unique_id: `movie-${id + 1}` });
  }
  const device = new DeviceHelper('saved-effects-test', controller.client, 'Controller');
  const ids = controller.movies.map((movie) => movie.unique_id);
  const names = () => controller.movies.map((movie) => movie.name);
  return { controller, device, ids, names };
}

test('Saved effects include slot usage and mark the playing and playlist effects', async (t) => {
  const { controller, device, ids } = await setup(t, '2.9.1', 55);
  controller.select(1, 'movie');
  controller.playlist.push({ unique_id: ids[2].toUpperCase(), duration: 10 });

  const result = await getSavedEffects(device);
  assert.equal(result.supported, true);
  assert.deepEqual(result.movieSlots, { used: 3, limit: 55 });
  assert.equal(result.bytesPerFrame, 6);
  assert.deepEqual(
    result.effects.map(({ bytes }) => bytes),
    [6, 6, 6]
  );
  assert.deepEqual(
    result.effects.map(({ name, playing, inPlaylist }) => [name, playing, inPlaylist]),
    [
      ['Existing movie', false, false],
      ['Second', true, false],
      ['Third', false, true],
    ]
  );
});

test('Firmware without a movie library has no saved effects', async (t) => {
  const { device, controller } = await setup(t, '2.5.5');
  assert.equal((await getSavedEffects(device)).supported, false);
  await assert.rejects(deleteSavedEffects(device, [], 'all'), /does not support/);
  assert.deepEqual(controller.deletes, []);
});

test('Deleting a newer effect leaves the playing effect on', async (t) => {
  const { controller, device, ids, names } = await setup(t);
  controller.select(1, 'movie');

  assert.equal(await deleteSavedEffects(device, ids, 'newest'), 'deleted');
  assert.deepEqual(names(), ['Existing movie', 'Second']);
  assert.deepEqual(controller.playback(), { currentId: 1, mode: 'movie' });
  assert.equal(controller.writes.length, 0);
});

test('Deleting the playing effect continues with the newest one left', async (t) => {
  const { controller, device, ids, names } = await setup(t);
  controller.select(2, 'movie');

  assert.equal(await deleteSavedEffects(device, ids, 'newest'), 'deleted');
  assert.deepEqual(controller.deletes, ['/xled/v1/movies/2']);
  assert.deepEqual(names(), ['Existing movie', 'Second']);
  assert.deepEqual(controller.playback(), { currentId: 1, mode: 'movie' });
});

for (const mode of ['movie', 'playlist', 'rt']) {
  test(`Delete all works in ${mode} mode`, async (t) => {
    const { controller, device, ids, names } = await setup(t);
    controller.select(2, mode);

    assert.equal(await deleteSavedEffects(device, ids, 'all'), 'deleted');
    assert.deepEqual(names(), []);
    assert.equal(controller.playback().mode, mode === 'rt' ? 'rt' : 'off');
  });
}

test('Nothing is deleted when the stored effects differ from the listed ones', async (t) => {
  const { controller, device, ids } = await setup(t);
  assert.equal(await deleteSavedEffects(device, ids.slice(0, 2), 'all'), 'changed');
  assert.equal(await deleteSavedEffects(device, [...ids].reverse(), 'newest'), 'changed');
  assert.deepEqual(controller.deletes, []);
});

test('An empty library is listed without errors', async (t) => {
  const { device, ids } = await setup(t, '2.9.1', 55);
  assert.equal(await deleteSavedEffects(device, ids, 'all'), 'deleted');
  const result = await getSavedEffects(device);
  assert.deepEqual(result.effects, []);
  assert.deepEqual(result.movieSlots, { used: 0, limit: 55 });
});

test('RGBW effects take four bytes per LED', async (t) => {
  const { controller, device } = await setup(t);
  controller.movies[0] = { ...controller.movies[0], descriptor_type: 'rgbw_raw' };

  const { effects } = await getSavedEffects(device);
  assert.deepEqual(
    effects.map(({ bytes }) => bytes),
    [8, 6, 6]
  );
});

test('Playing a stored effect stops live output and selects it', async (t) => {
  const { controller, device, ids } = await setup(t);
  controller.select(0, 'rt');
  let stopped = 0;

  assert.equal(await playSavedEffect(device, ids[1], () => stopped++), 'playing');
  assert.equal(stopped, 1);
  assert.deepEqual(controller.playback(), { currentId: 1, mode: 'movie' });

  assert.equal(await playSavedEffect(device, 'unknown', () => stopped++), 'changed');
  assert.equal(stopped, 1);
});
