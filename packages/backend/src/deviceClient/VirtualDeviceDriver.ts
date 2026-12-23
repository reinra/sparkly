import { LedType } from '../color/Color8bit';
import type { FrameBuffer } from '../render/FrameOutputStream';
import type { DeviceModeType } from './ApiClient';
import type { DeviceDriver } from './DeviceDriver';

export const VIRTUAL_DEVICE_NAME = 'Virtual RGB Strip';

const PROFILE = {
  device_name: VIRTUAL_DEVICE_NAME,
  number_of_led: 150,
  frame_rate: 30,
  led_profile: LedType.RGB,
};

const DARK_FRAME = Buffer.alloc(PROFILE.number_of_led * 3).toString('base64');

export class VirtualDeviceDriver implements DeviceDriver {
  readonly supportedModes: readonly DeviceModeType[] = ['off', 'rt'];
  readonly appManagesPlayback = true;
  readonly defaultFrameRate = PROFILE.frame_rate;
  private mode: DeviceModeType = 'off';
  private brightness = 100;
  private saturation = 100;

  getIp(): undefined {
    return undefined;
  }

  async gestalt() {
    return PROFILE;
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
    return { strings: [{ length: PROFILE.number_of_led }] };
  }

  async setMode(mode: DeviceModeType): Promise<void> {
    this.mode = mode;
  }

  async setBrightnessAbsolute(value: number): Promise<void> {
    this.brightness = value;
  }

  async setSaturationAbsolute(value: number): Promise<void> {
    this.saturation = value;
  }

  getPreviewBuffer(buffer: FrameBuffer): FrameBuffer {
    if (this.mode === 'off' || !buffer.base64_encoded) {
      return { base64_encoded: DARK_FRAME, phase: null };
    }
    if (this.brightness === 100 && this.saturation === 100) return buffer;

    const bytes = Buffer.from(buffer.base64_encoded, 'base64');
    const brightness = this.brightness / 100;
    const saturation = this.saturation / 100;
    for (let i = 0; i < bytes.length; i += 3) {
      const gray = 0.2126 * bytes[i] + 0.7152 * bytes[i + 1] + 0.0722 * bytes[i + 2];
      for (let channel = i; channel < i + 3; channel++) {
        bytes[channel] = Math.round(brightness * (gray + saturation * (bytes[channel] - gray)));
      }
    }
    return { ...buffer, base64_encoded: bytes.toString('base64') };
  }
}
