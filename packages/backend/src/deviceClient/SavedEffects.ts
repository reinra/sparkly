import type { SavedEffectsResponse } from '@sparkly/common';
import { LedType } from '../color/Color8bit';
import type { DeviceHelper } from '../DeviceHelper';
import { getMovieLibraryCapacity, getMovieSlots, withMovieLibraryLock } from './DevicePlayback';
import type { DeviceDriver } from './DeviceDriver';
import type { DeviceModeType } from './ApiClient';

/** Resolves the name of the recording selected on the controller. */
export async function readSelectedMovieName(driver: DeviceDriver): Promise<string | undefined> {
  const current = await driver.getCurrentMovie?.();
  if (!current) return;
  const library = await driver.listMovies?.();
  const uuid = current.unique_id.toLowerCase();
  const match = library?.movies.find((movie) =>
    uuid ? movie.unique_id.toLowerCase() === uuid : movie.id === current.id
  );
  return match?.name.trim() || undefined;
}

/** The effects stored on a controller, as its movie library reports them. */
export async function getSavedEffects(device: DeviceHelper): Promise<SavedEffectsResponse> {
  if (!(await getMovieLibraryCapacity(device))) {
    return { supported: false, effects: [], availableFrames: 0, maxFrames: 0, bytesPerFrame: 0 };
  }
  const library = await readLibrary(device.driver);
  const current = await device.driver.getCurrentMovie?.();
  const playing = (await readMode(device.driver)) === 'movie' ? current?.id : undefined;
  const playlist = await readPlaylist(device.driver);
  const { number_of_led, led_profile } = await device.getGestalt();
  return {
    supported: true,
    effects: library.movies.map(({ id, unique_id, name, frames_number, fps, leds_per_frame, descriptor_type }) => ({
      unique_id,
      name,
      frames_number,
      fps,
      bytes: frames_number * leds_per_frame * (descriptor_type.startsWith('rgbw') ? 4 : 3),
      playing: id === playing,
      inPlaylist: playlist.has(unique_id.toLowerCase()),
    })),
    movieSlots: getMovieSlots(library),
    availableFrames: library.available_frames,
    maxFrames: library.max_capacity,
    bytesPerFrame: number_of_led * (led_profile === LedType.RGB ? 3 : 4),
  };
}

/** Switches the device to one of its stored effects. */
export function playSavedEffect(
  device: DeviceHelper,
  uniqueId: string,
  stopLiveOutput: () => void
): Promise<'playing' | 'changed'> {
  return withMovieLibraryLock(device.id, async () => {
    const { driver } = device;
    if (!driver.setCurrentMovie || !(await getMovieLibraryCapacity(device))) {
      throw new Error('This device does not support saved effects');
    }
    const movie = (await readLibrary(driver)).movies.find((entry) => entry.unique_id === uniqueId);
    if (!movie) return 'changed';

    stopLiveOutput();
    await driver.setCurrentMovie(movie.id);
    await device.setMode('movie');
    return 'playing';
  });
}

/**
 * Deletes the newest stored effect or all of them. The controller cannot delete any other one on its own.
 * It also refuses to delete the effect it is playing, so output is switched off for that and then restored.
 */
export function deleteSavedEffects(
  device: DeviceHelper,
  expectedUniqueIds: readonly string[],
  target: 'newest' | 'all'
): Promise<'deleted' | 'changed'> {
  return withMovieLibraryLock(device.id, async () => {
    const { driver } = device;
    const { deleteMovie, deleteAllMovies } = driver;
    if (!deleteMovie || !deleteAllMovies || !(await getMovieLibraryCapacity(device))) {
      throw new Error('This device does not support saved effects');
    }

    const { movies } = await readLibrary(driver);
    const unchanged =
      movies.length === expectedUniqueIds.length &&
      movies.every((movie, index) => movie.unique_id === expectedUniqueIds[index]);
    if (!unchanged) return 'changed';
    const newest = movies.at(-1);
    if (!newest) return 'deleted';

    const mode = await readMode(driver);
    const current = await driver.getCurrentMovie?.();
    const deletesAll = target === 'all';
    const mustStop = deletesAll
      ? mode === 'movie' || mode === 'playlist'
      : mode === 'playlist' || (mode === 'movie' && current?.id === newest.id);

    if (mustStop) await device.setOutputMode('off');
    try {
      if (deletesAll) {
        await deleteAllMovies.call(driver);
      } else {
        await deleteMovie.call(driver, newest.id);
      }
    } finally {
      // Also after a partial failure, so that the lights do not stay off.
      if (mustStop) await resumePlayback(device, mode, current?.unique_id);
    }
    return 'deleted';
  });
}

/** Restores movie or playlist playback if anything is left to play. */
async function resumePlayback(device: DeviceHelper, mode: DeviceModeType, selected?: string): Promise<void> {
  const { driver } = device;
  const { movies } = await readLibrary(driver);
  if (!movies.length) return;
  if (mode === 'playlist') {
    if ((await readPlaylist(driver)).size) await device.setOutputMode('playlist');
    return;
  }
  // Keep the selection if it survived. Otherwise continue with the newest effect that is left.
  // The controller's own selection cannot be used: after deleting the selected effect it picks the oldest.
  if (!movies.some((movie) => movie.unique_id === selected)) {
    await driver.setCurrentMovie?.(movies[movies.length - 1].id);
  }
  await device.setOutputMode('movie');
}

async function readLibrary(driver: DeviceDriver) {
  const library = await driver.listMovies?.();
  if (!library) throw new Error('The controller movie library is unavailable');
  return { ...library, movies: [...library.movies].sort((a, b) => a.id - b.id) };
}

async function readMode(driver: DeviceDriver): Promise<DeviceModeType> {
  return (await driver.getSummary()).led_mode.mode;
}

/** Lower-cased UUIDs of the movies in the playlist. */
async function readPlaylist(driver: DeviceDriver): Promise<Set<string>> {
  const playlist = await driver.getPlaylist?.();
  return new Set(playlist?.entries.map((entry) => entry.unique_id.toLowerCase()));
}
