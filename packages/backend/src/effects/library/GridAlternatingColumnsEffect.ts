import { EffectContinuity } from '@sparkly/common';
import { isNeutralColor } from '../../color/Color';
import { EffectParameterStorage } from '../../EffectParameters';
import { createPresetFactoryForSingleParameter } from '../../EffectWrapper';
import { ParameterType, hslColorValue } from '../../ParameterTypes';
import type { RgbFloat } from '../../color/ColorFloat';
import { BLUE_HSL_COLOR, GREEN_HSL_COLOR, RED_HSL_COLOR, WHITE_HSL_COLOR, YELLOW_HSL_COLOR } from '../../color/Hsl';
import { PerPixelEffect } from '../BaseEffects';
import { AnimationMode, type EffectContextStatic, type EffectPreset, type PixelPoint2DGrid } from '../Effect';
import { createPaletteSection } from '../util/Palette';

const RED_BLUE = [hslColorValue(RED_HSL_COLOR), hslColorValue(BLUE_HSL_COLOR)];

export class GridAlternatingColumnsEffect extends PerPixelEffect<AnimationMode.Static, PixelPoint2DGrid> {
  get isWhiteOnly(): boolean {
    return this.colors.colors.every(isNeutralColor);
  }

  readonly spatialContinuity = EffectContinuity.Alternating;
  readonly animationMode = AnimationMode.Static;
  readonly effectClassId = 'grid_alternating_columns';
  readonly pointType = '2D-grid';
  readonly parameters = new EffectParameterStorage();
  private readonly colors = this.parameters.register({
    id: 'colors',
    nameKey: 'effectParameters.common.colors.label',
    descriptionKey: 'effectParameters.gridAlternatingColumns.colors.description',
    type: ParameterType.MULTI_COLOR,
    value: RED_BLUE,
  });
  readonly parameterLayout = [createPaletteSection(this.colors.id)];

  getPresets(): EffectPreset[] {
    const preset = createPresetFactoryForSingleParameter(this.colors.id);
    return [
      preset('grid_alternating_red_blue', 'effects.gridAlternatingRedBlue.name', RED_BLUE),
      preset('grid_alternating_rgb', 'effects.gridAlternatingRgb.name', [
        hslColorValue(RED_HSL_COLOR),
        hslColorValue(GREEN_HSL_COLOR),
        hslColorValue(BLUE_HSL_COLOR),
      ]),
      preset('grid_alternating_five_colors', 'effects.gridAlternatingFiveColors.name', [
        hslColorValue(RED_HSL_COLOR),
        hslColorValue(YELLOW_HSL_COLOR),
        hslColorValue(GREEN_HSL_COLOR),
        hslColorValue(BLUE_HSL_COLOR),
        hslColorValue(WHITE_HSL_COLOR),
      ]),
    ];
  }

  renderPixel(_ctx: EffectContextStatic, point: PixelPoint2DGrid): RgbFloat {
    const colors = this.colors.colors;
    return colors[point.column % colors.length].asRgb();
  }
}
