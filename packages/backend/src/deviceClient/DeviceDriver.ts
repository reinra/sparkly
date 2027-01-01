import type { z } from 'zod';
import type { LedType } from '../color/Color8bit';
import type { MovieInstallRequest } from '../render/FrameOutputStream';
import type { MovieFile } from '../render/MovieFile';
import type {
  FirmwareVersionResponseSchema,
  ListMoviesResponseSchema,
  PlaylistResponseSchema,
  SummaryResponseSchema,
} from './ApiContract';
import type { CreateMovieEntryRequest, DeviceModeType, SetLedMovieConfigRequestType } from './ApiClient';

export interface DeviceLayout {
  /** LED positions in frame order, using the same distance units on both axes. */
  readonly coordinates: readonly { x: number; y: number; z?: number }[];
}

export interface DeviceDriver {
  getIp(): string | undefined;
  readonly supportedModes: readonly DeviceModeType[];
  readonly appManagesPlayback?: boolean;
  readonly defaultFrameRate?: number;
  /** Product family when known before querying the device. */
  readonly ledType?: number;
  gestalt(): Promise<{
    device_name: string;
    number_of_led: number;
    frame_rate: number;
    led_profile: LedType;
    led_type?: number;
    /** Firmware family key such as D, F or G. */
    fw_family?: string;
  }>;
  getSummary(): Promise<{
    led_mode: { mode: DeviceModeType };
    filters: z.infer<typeof SummaryResponseSchema>['filters'];
  }>;
  getLedConfig(): Promise<{ strings: { length: number }[] }>;
  setMode(mode: DeviceModeType): Promise<unknown>;
  setBrightnessAbsolute(value: number): Promise<unknown>;
  setSaturationAbsolute(value: number): Promise<unknown>;
  /** Changes when a mutable device layout is replaced. */
  readonly layoutRevision?: number;
  /** Logical grid columns are reflected in the current layout. */
  readonly gridFlipX?: boolean;
  getLayout?(): Promise<DeviceLayout>;
  sendLedValues?(values: number[]): Promise<unknown>;
  postMovieFull?(
    data: MovieFile,
    signal: AbortSignal,
    onProgress: (bytesSent: number, totalBytes: number) => void
  ): Promise<{
    frames_number?: number;
  }>;
  setLedMovieConfig?(config: SetLedMovieConfigRequestType): Promise<unknown>;
  createMovieEntry?(request: CreateMovieEntryRequest): Promise<void>;
  postLibraryMovieFull?(
    data: MovieFile,
    signal: AbortSignal,
    onProgress: (bytesSent: number, totalBytes: number) => void
  ): Promise<void>;
  setCurrentMovie?(id: number): Promise<void>;
  /** Installs a complete recording and sets its initial local playback delay. */
  loadMovie?(request: MovieInstallRequest, name: string): void;
  getLedMovieConfig?(): Promise<unknown>;
  getLedEffects?(): Promise<unknown>;
  getFirmwareVersion?(): Promise<z.infer<typeof FirmwareVersionResponseSchema>>;
  listMovies?(): Promise<z.infer<typeof ListMoviesResponseSchema> | null>;
  getPlaylist?(): Promise<z.infer<typeof PlaylistResponseSchema> | null>;
  /** Deletes the newest movie in the library. */
  deleteMovie?(id: number): Promise<void>;
  deleteAllMovies?(): Promise<void>;
  getCurrentMovie?(): Promise<{ id: number; unique_id: string } | null>;
  /** Current output for display as Base64-encoded RGB. Decodes to exactly 3 bytes per LED (R, G, B), with no separate white channel. */
  getOutputBuffer?(): string;
}
