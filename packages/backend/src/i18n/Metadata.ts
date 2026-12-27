import {
  Locale,
  type EffectParameter as ApiEffectParameter,
  type ParameterGroup,
  type ParameterLayouts,
  type RangeEffectParameter as ApiRangeEffectParameter,
} from '@sparkly/common';
import type { EffectParameterLayouts } from '../EffectParameters';
import type { EffectParameter } from '../ParameterTypes';
import en from './messages/en.json';
import et from './messages/et.json';

export type TranslationKey = keyof typeof en;
export type UnitKey = Extract<TranslationKey, `units.${string}`>;
export type TranslationParams = Record<string, string | number>;

const translations: Record<Exclude<Locale, Locale.English>, Record<TranslationKey, string>> = {
  [Locale.Estonian]: et,
};
type Translate = (key: TranslationKey, params?: TranslationParams) => string;

export function createMetadataTranslator(locale: Locale): Translate {
  const catalog = locale === Locale.English ? undefined : translations[locale];
  return (key, params) => {
    const text = catalog?.[key] ?? en[key].text;
    if (!params) return text;
    return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => String(params[name] ?? placeholder));
  };
}

export function localizeParameter(
  parameter: EffectParameter,
  group: ParameterGroup,
  translate: Translate
): ApiEffectParameter {
  const { nameKey, nameParams, descriptionKey, ...fields } = parameter;
  const labels = { group, name: translate(nameKey, nameParams), description: translate(descriptionKey) };

  if (fields.type === 'option') {
    const options = fields.options.map(({ labelKey, descriptionKey, ...option }) => ({
      ...option,
      label: translate(labelKey),
      ...(descriptionKey && { description: translate(descriptionKey) }),
    }));
    return { ...fields, ...labels, options };
  }

  if (fields.type === 'range') {
    const { unitKey, presentation, ...range } = fields;
    const localized: ApiRangeEffectParameter = { ...range, ...labels };
    if (unitKey) localized.unit = translate(unitKey);
    if (presentation) {
      const { referenceDescriptionKey, ...display } = presentation;
      localized.presentation = {
        ...display,
        ...(referenceDescriptionKey && { referenceDescription: translate(referenceDescriptionKey) }),
      };
    }
    return localized;
  }

  return { ...fields, ...labels };
}

export function localizeLayouts(layouts: EffectParameterLayouts, translate: Translate): ParameterLayouts {
  return Object.fromEntries(
    Object.entries(layouts).map(([group, entries]) => [
      group,
      entries.map((entry) => {
        if ('parameter' in entry) return entry;
        const { labelKey, ...section } = entry;
        return { ...section, label: translate(labelKey) };
      }),
    ])
  );
}
