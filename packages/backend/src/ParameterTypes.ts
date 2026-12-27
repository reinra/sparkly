import type { BooleanIcon, OptionIcon, ParameterGroup, RangePresentation } from '@sparkly/common';
import type { TranslationKey, TranslationParams, UnitKey } from './i18n/Metadata';

export enum ParameterType {
  RANGE = 'range',
  BOOLEAN = 'boolean',
  HSL = 'hsl',
  OPTION = 'option',
  MULTI_HSL = 'multi_hsl',
  RGB = 'rgb',
  COLOR = 'color',
  MULTI_COLOR = 'multi_color',
}

export enum ColorMode {
  HSL = 'hsl',
  RGB = 'rgb',
}

export type ColorValueHsl = { mode: ColorMode.HSL; hsl: Hsl };
export type ColorValueRgb = { mode: ColorMode.RGB; rgb: RgbFloat };
export type ColorValue = ColorValueHsl | ColorValueRgb;

/** Convenience wrapper: wrap a plain Hsl value into a ColorValue */
export function hslColorValue(hsl: Hsl): ColorValueHsl {
  return { mode: ColorMode.HSL, hsl };
}

export interface BaseEffectParameter {
  id: string;
  // Backend translation key for the parameter label.
  nameKey: TranslationKey;
  nameParams?: TranslationParams;
  // Backend translation key for the parameter tooltip.
  descriptionKey: TranslationKey;
  type: ParameterType;
  group?: ParameterGroup; // Overrides the UI group inferred from the storage prefix
  hidden?: boolean; // If true, this parameter should not be exposed in the UI
  transient?: boolean; // If true, this parameter is excluded from state persistence
}

export interface RangeEffectParameter extends BaseEffectParameter {
  type: ParameterType.RANGE;
  value: number;
  min: number;
  max: number;
  // Backend translation key for the display unit.
  unitKey?: UnitKey;
  step?: number;
  presentation?: Omit<RangePresentation, 'referenceDescription'> & { referenceDescriptionKey?: TranslationKey };
}

export interface BooleanEffectParameter extends BaseEffectParameter {
  type: ParameterType.BOOLEAN;
  value: boolean;
  // Key for the frontend glyph describing what the checkbox controls.
  icon?: BooleanIcon;
}

export interface Hsl {
  hue: number; // Hue: 0-1
  saturation: number; // Saturation: 0-1
  lightness: number; // Lightness: 0-1
}
export interface HslEffectParameter extends BaseEffectParameter {
  type: ParameterType.HSL;
  value: Hsl;
  /** Backend-only: the current value as a Color object, kept in sync with `value` */
  color: Color;
}

export interface Option {
  // Stable value stored and accepted by the parameter update API.
  value: string;
  // Backend translation key for the option label.
  labelKey: TranslationKey;
  // Backend translation key for the option tooltip.
  descriptionKey?: TranslationKey;
  icon?: OptionIcon;
}
export interface OptionEffectParameter extends BaseEffectParameter {
  type: ParameterType.OPTION;
  value: string;
  options: Option[];
}

export interface MultiHslEffectParameter extends BaseEffectParameter {
  type: ParameterType.MULTI_HSL;
  value: Hsl[];
  /** Backend-only: the current values as Color objects, kept in sync with `value` */
  colors: Color[];
}

import type { RgbFloat } from './color/ColorFloat';
import type { Color } from './color/Color';

export interface RgbEffectParameter extends BaseEffectParameter {
  type: ParameterType.RGB;
  value: RgbFloat;
  /** Backend-only: the current value as a Color object, kept in sync with `value` */
  color: Color;
}

export interface ColorEffectParameter extends BaseEffectParameter {
  type: ParameterType.COLOR;
  value: ColorValue;
  /** Backend-only: the current value as a Color object, kept in sync with `value` */
  color: Color;
}

export interface MultiColorEffectParameter extends BaseEffectParameter {
  type: ParameterType.MULTI_COLOR;
  value: ColorValue[];
  /** Backend-only: the current values as Color objects, kept in sync with `value` */
  colors: Color[];
}

export type EffectParameter =
  | RangeEffectParameter
  | BooleanEffectParameter
  | HslEffectParameter
  | OptionEffectParameter
  | MultiHslEffectParameter
  | RgbEffectParameter
  | ColorEffectParameter
  | MultiColorEffectParameter;
