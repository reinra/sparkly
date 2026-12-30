import type { DeviceHelper } from '../DeviceHelper';
import { EffectWrapper } from '../EffectWrapper';
import type { RgbFloat } from '../color/ColorFloat';
import type { LedType, LedValue } from '../color/Color8bit';
import type { AnyEffect, PixelPoint2D } from '../effects/Effect';
import type { LedMapper, LedMappingOutput } from '../render/LedMapper';
import type { PixelLayout } from '../render/PixelLayout';
import type { EffectGeometry, RenderContext } from '../render/RenderContext';

export class DeviceRenderContext implements RenderContext {
  constructor(
    private readonly deviceHelper: DeviceHelper,
    private readonly effectWrapper: EffectWrapper,
    private readonly recordingTiming?: { frameDelayMs: number; speedMultiplier: number; loopCycles?: number }
  ) {}

  get effect(): AnyEffect {
    return this.effectWrapper.effect;
  }

  get effectName(): string {
    return this.effectWrapper.getName();
  }

  async getNumberOfLeds(): Promise<number> {
    return (await this.deviceHelper.getGestalt()).number_of_led;
  }

  async getLedProfile(): Promise<LedType> {
    return (await this.deviceHelper.getGestalt()).led_profile;
  }

  getPixelLayout(ledCount: number): PixelLayout {
    return this.effectWrapper.getPixelLayout(ledCount);
  }

  async getGeometry(layout: PixelLayout): Promise<EffectGeometry> {
    const geometry = await this.deviceHelper.getGeometry(this.effectWrapper, layout);
    if (this.effectWrapper.effect.pointType === '2D') {
      return {
        points: EffectWrapper.rotatePoints2D(geometry.points as PixelPoint2D[], this.effectWrapper.getRotation()),
      };
    }
    return geometry;
  }

  floatTo8bitColor(colors: RgbFloat[], ledProfile: LedType): LedValue[] {
    return this.deviceHelper.floatTo8bitColor(
      colors,
      this.effectWrapper.getGamma(),
      this.effectWrapper.getInvertColors(),
      this.effectWrapper.usesWhiteLed(ledProfile)
    );
  }

  getMinFrameTimeMs(): number {
    return this.recordingTiming?.frameDelayMs ?? this.deviceHelper.getMinFrameTimeMs();
  }

  getCurrentSpeedMultiplier(): number {
    return this.recordingTiming?.speedMultiplier ?? this.effectWrapper.getCurrentSpeedMultiplier();
  }

  getLoopCycles(): number {
    return this.recordingTiming?.loopCycles ?? this.effectWrapper.getLoopCycles();
  }

  async getLedMapper(output: LedMappingOutput): Promise<LedMapper> {
    return this.deviceHelper.getLedMapper(output, this.effectWrapper);
  }
}
