import { VIRTUAL_DEVICE_LED_COUNT, type VirtualDeviceLayout, type VirtualDeviceLayoutSettings } from '@sparkly/common';
import { LedType } from '../color/Color8bit';
import type { MovieInstallRequest } from '../render/FrameOutputStream';
import type { DeviceModeType } from './ApiClient';
import type { DeviceDriver } from './DeviceDriver';
import { createVirtualDeviceLayout, DEFAULT_VIRTUAL_DEVICE_LAYOUT } from './VirtualDeviceLayout';
import { validateMovieFrameDelay, VirtualMoviePlayback } from './VirtualMoviePlayback';

export const VIRTUAL_DEVICE_NAME = 'Virtual RGB Strip';

const PROFILE = {
  device_name: VIRTUAL_DEVICE_NAME,
  frame_rate: 30,
  led_profile: LedType.RGB,
};

const LIVE_MODES = ['off', 'rt'] as const;
const MOVIE_MODES = [...LIVE_MODES, 'movie'] as const;

export class VirtualDeviceDriver implements DeviceDriver {
  readonly appManagesPlayback = true;
  readonly defaultFrameRate = PROFILE.frame_rate;
  private mode: DeviceModeType = 'off';
  private brightness = 100;
  private saturation = 100;
  private rtFrame: Buffer | null = null;
  private movie: VirtualMoviePlayback | null = null;
  private layout: VirtualDeviceLayout;
  private revision = 0;
  private readonly frameBytes: number;
  private readonly darkFrame: string;

  constructor(
    private readonly ledCount: number = VIRTUAL_DEVICE_LED_COUNT.default,
    settings: VirtualDeviceLayoutSettings = DEFAULT_VIRTUAL_DEVICE_LAYOUT,
    private readonly now = () => performance.now()
  ) {
    this.frameBytes = ledCount * 3;
    this.darkFrame = Buffer.alloc(this.frameBytes).toString('base64');
    this.layout = createVirtualDeviceLayout(ledCount, settings);
  }

  get layoutRevision(): number {
    return this.revision;
  }

  async getLayout(): Promise<VirtualDeviceLayout> {
    return this.layout;
  }

  setVirtualLayout(
    settings: VirtualDeviceLayoutSettings,
    persist: (settings: VirtualDeviceLayoutSettings) => void
  ): VirtualDeviceLayout {
    const layout = createVirtualDeviceLayout(this.ledCount, settings);
    persist(layout.settings);
    this.layout = layout;
    this.revision++;
    return layout;
  }

  get supportedModes(): readonly DeviceModeType[] {
    return this.movie ? MOVIE_MODES : LIVE_MODES;
  }

  getIp(): undefined {
    return undefined;
  }

  async gestalt() {
    return { ...PROFILE, number_of_led: this.ledCount };
  }

  async getSummary(): ReturnType<DeviceDriver['getSummary']> {
    return {
      led_mode: { mode: this.mode },
      filters: [
        { filter: 'brightness', config: { value: this.brightness, mode: 'enabled' } },
        { filter: 'saturation', config: { value: this.saturation, mode: 'enabled' } },
      ],
    };
  }

  async getLedConfig() {
    return { strings: [{ length: this.ledCount }] };
  }

  async setMode(mode: DeviceModeType): Promise<void> {
    if (!this.supportedModes.includes(mode)) {
      throw new Error(`Mode ${mode} is unavailable for the virtual strip`);
    }
    if (mode !== this.mode) this.rtFrame = null;
    if (mode === 'movie') this.movie?.restart();
    this.mode = mode;
  }

  loadMovie(request: MovieInstallRequest): void {
    if (request.movie.format.led_count !== this.ledCount) {
      throw new Error('Invalid movie for the virtual RGB strip');
    }
    this.movie = new VirtualMoviePlayback(request, this.now);
  }

  setMovieFrameDelayMs(frameDelayMs: number): void {
    if (this.movie) this.movie.setFrameDelayMs(frameDelayMs);
    else validateMovieFrameDelay(frameDelayMs);
  }

  async setBrightnessAbsolute(value: number): Promise<void> {
    this.brightness = value;
  }

  async setSaturationAbsolute(value: number): Promise<void> {
    this.saturation = value;
  }

  async sendLedValues(values: number[]): Promise<void> {
    if (values.length !== this.frameBytes) {
      throw new Error(`Expected ${this.frameBytes} RGB bytes, received ${values.length}`);
    }
    if (this.mode === 'rt') this.rtFrame = Buffer.from(values);
  }

  getOutputBuffer(): string {
    const frame = this.mode === 'movie' ? this.movie?.getFrame() : this.rtFrame;
    if (!frame) return this.darkFrame;
    if (this.brightness === 100 && this.saturation === 100) return frame.toString('base64');

    const bytes = Buffer.from(frame);
    const brightness = this.brightness / 100;
    const saturation = this.saturation / 100;
    for (let i = 0; i < bytes.length; i += 3) {
      const gray = 0.2126 * bytes[i] + 0.7152 * bytes[i + 1] + 0.0722 * bytes[i + 2];
      for (let channel = i; channel < i + 3; channel++) {
        bytes[channel] = Math.round(brightness * (gray + saturation * (bytes[channel] - gray)));
      }
    }
    return bytes.toString('base64');
  }
}
