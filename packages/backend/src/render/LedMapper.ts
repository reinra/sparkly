/**
 * Controls when the first-string wiring correction is applied on two-string devices.
 * Every output mirrors the full LED order when the device and effect mirror
 * settings differ, before applying any wiring correction.
 *
 * - `preview` uses logical LED order and skips the wiring correction.
 * - `live` reads the current Reverse first LED string setting while mapping each
 *   frame sent to the device.
 * - `movie` captures the correction when the mapper is created at the start of
 *   rendering and uses that selection for every frame in the movie.
 */
export type LedMappingOutput = 'preview' | 'live' | 'movie';

export interface LedMapper {
  mapLedIndex(ledIndex: number): number;
}

export class IdentityLedMapper implements LedMapper {
  mapLedIndex(ledIndex: number): number {
    return ledIndex;
  }
}

export class ReverseLedMapper implements LedMapper {
  constructor(
    private readonly totalLeds: number,
    private readonly target: LedMapper = new IdentityLedMapper()
  ) {}
  mapLedIndex(ledIndex: number): number {
    return this.target.mapLedIndex(this.totalLeds - 1 - ledIndex);
  }
}

export class SegmentedLedMapper implements LedMapper {
  constructor(private readonly childMappers: { startIndex: number; mapper: LedMapper }[]) {}
  mapLedIndex(ledIndex: number): number {
    for (let i = this.childMappers.length - 1; i >= 0; i--) {
      const { startIndex, mapper } = this.childMappers[i];
      if (ledIndex >= startIndex) {
        return mapper.mapLedIndex(ledIndex - startIndex) + startIndex;
      }
    }
    throw new Error(`LED index ${ledIndex} is out of bounds for SegmentedLedMapper`);
  }
}
