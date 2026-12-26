import {
  CURTAIN_210,
  VIRTUAL_DEVICE_LED_COUNT,
  getVirtualStringLayoutPreset,
  type VirtualCurtainLayoutSettings,
  type VirtualDeviceKind,
  type VirtualDeviceLayout,
  type VirtualDeviceLayoutSettings,
  type VirtualLayoutUpdate,
} from '@sparkly/common/virtual-device';
import { LedType } from '../color/Color8bit';
import type { MovieInstallRequest } from '../render/FrameOutputStream';
import type { DeviceModeType } from './ApiClient';
import type { DeviceDriver, DeviceLayout } from './DeviceDriver';
import {
  createVirtualCurtainLayout,
  createVirtualDeviceLayout,
  DEFAULT_VIRTUAL_CURTAIN_LAYOUT,
  DEFAULT_VIRTUAL_DEVICE_LAYOUT,
  virtualLayoutSnapshot,
} from './VirtualDeviceLayout';
import { TwinklyLedType } from './TwinklyLedType';
import { validateMovieFrameDelay, VirtualMoviePlayback } from './VirtualMoviePlayback';

const PROFILE = {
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
  private layout: ReturnType<typeof virtualLayoutSnapshot>;
  private revision = 0;
  private readonly frameBytes: number;
  private readonly darkFrame: string;
  private readonly ledCount: number;

  constructor(
    ledCount: number = VIRTUAL_DEVICE_LED_COUNT.default,
    settings: VirtualDeviceLayoutSettings = DEFAULT_VIRTUAL_DEVICE_LAYOUT,
    readonly kind: VirtualDeviceKind = 'string',
    curtainSettings: VirtualCurtainLayoutSettings = DEFAULT_VIRTUAL_CURTAIN_LAYOUT,
    private readonly now = () => performance.now()
  ) {
    this.ledCount = kind === 'curtain' ? CURTAIN_210.ledCount : ledCount;
    this.frameBytes = this.ledCount * 3;
    this.darkFrame = Buffer.alloc(this.frameBytes).toString('base64');
    const preset = getVirtualStringLayoutPreset(settings.mode);
    const stringSettings = preset && ledCount !== preset.ledCount ? DEFAULT_VIRTUAL_DEVICE_LAYOUT : settings;
    this.layout = virtualLayoutSnapshot(
      kind === 'curtain'
        ? createVirtualCurtainLayout(curtainSettings)
        : createVirtualDeviceLayout(ledCount, stringSettings)
    );
  }

  get deviceName(): string {
    return this.kind === 'curtain' ? 'Virtual RGB Curtain' : 'Virtual RGB Strip';
  }

  get ledType(): number {
    return this.kind === 'curtain' ? TwinklyLedType.Curtain : TwinklyLedType.String;
  }

  get layoutRevision(): number {
    return this.revision;
  }

  get gridFlipX(): boolean {
    return this.layout.preview.curtain_settings?.flip ?? false;
  }

  async getLayout(): Promise<DeviceLayout> {
    return this.layout.device;
  }

  getVirtualLayout() {
    return this.layout;
  }

  setVirtualLayout(update: VirtualLayoutUpdate, persist: (update: VirtualLayoutUpdate) => void) {
    let layout: VirtualDeviceLayout;
    if ('curtain_settings' in update) {
      if (this.kind !== 'curtain') throw new Error('Curtain settings require a virtual Curtain');
      layout = createVirtualCurtainLayout(update.curtain_settings);
    } else {
      if (this.kind !== 'string') throw new Error('String settings require a virtual String');
      layout = createVirtualDeviceLayout(this.ledCount, update.settings);
    }
    persist(update);
    this.layout = virtualLayoutSnapshot(layout);
    this.revision++;
    return this.layout;
  }

  get supportedModes(): readonly DeviceModeType[] {
    return this.movie ? MOVIE_MODES : LIVE_MODES;
  }

  getIp(): undefined {
    return undefined;
  }

  async gestalt() {
    return { ...PROFILE, device_name: this.deviceName, number_of_led: this.ledCount, led_type: this.ledType };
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
      throw new Error(`Mode ${mode} is unavailable for the virtual device`);
    }
    if (mode !== this.mode) this.rtFrame = null;
    if (mode === 'movie') this.movie?.restart();
    this.mode = mode;
  }

  loadMovie(request: MovieInstallRequest): void {
    if (request.movie.format.led_count !== this.ledCount) {
      throw new Error('Invalid movie for the virtual device');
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
