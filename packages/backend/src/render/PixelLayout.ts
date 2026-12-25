import type { RgbFloat } from '../color/ColorFloat';

/** Maps consecutive physical LEDs to one pixel in the effect's frame. */
export class PixelLayout {
  readonly pixelCount: number;

  constructor(
    readonly ledCount: number,
    readonly ledsPerPixel: number
  ) {
    this.pixelCount = Math.ceil(ledCount / ledsPerPixel);
  }

  expand(colors: RgbFloat[]): RgbFloat[] {
    if (this.ledsPerPixel === 1) return colors;
    return Array.from({ length: this.ledCount }, (_, index) => colors[Math.floor(index / this.ledsPerPixel)]);
  }
}
