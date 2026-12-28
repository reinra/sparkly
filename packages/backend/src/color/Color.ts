import type { Hsl } from '../ParameterTypes';
import { isNeutralRgb, type RgbFloat } from './ColorFloat';
import { hslToRgbFloat, rgbFloatToHsl } from './Hsl';

export interface Color {
  asRgb(): RgbFloat;
  asHsl(): Hsl;
}

export function isNeutralColor(color: Color): boolean {
  return isNeutralRgb(color.asRgb());
}

export class HslColor implements Color {
  constructor(private hsl: Hsl) {}

  asRgb(): RgbFloat {
    return hslToRgbFloat(this.hsl);
  }

  asHsl(): Hsl {
    return this.hsl;
  }
}

export class RgbColor implements Color {
  constructor(private rgb: RgbFloat) {}

  asRgb(): RgbFloat {
    return this.rgb;
  }

  asHsl(): Hsl {
    return rgbFloatToHsl(this.rgb);
  }
}
