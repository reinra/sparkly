import { mkdtemp, open, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface MovieFile {
  /** Absolute path to a file containing contiguous device-native LED frames. */
  path: string;
  byteLength: number;
}

export async function withTemporaryMovieFile<T>(
  useFile: (writeFrame: (frame: Buffer) => Promise<void>, finish: () => Promise<MovieFile>) => Promise<T>
): Promise<T> {
  const directory = await mkdtemp(join(tmpdir(), 'sparkly-movie-'));
  const path = join(directory, 'frames.bin');
  try {
    const file = await open(path, 'wx');
    let byteLength = 0;
    try {
      return await useFile(
        async (frame) => {
          let offset = 0;
          while (offset < frame.byteLength) {
            const { bytesWritten } = await file.write(frame, offset, frame.byteLength - offset);
            if (bytesWritten === 0) throw new Error('Could not write a movie frame');
            offset += bytesWritten;
          }
          byteLength += offset;
        },
        async () => {
          await file.close();
          return { path, byteLength };
        }
      );
    } finally {
      await file.close();
    }
  } finally {
    await rm(path, { force: true });
    await rmdir(directory);
  }
}
