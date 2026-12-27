import { DEFAULT_LOCALE, type Locale } from '@sparkly/common';
import { createMetadataTranslator, type TranslationKey } from '../i18n/Metadata';

export type EffectNameKey = Extract<TranslationKey, `effects.${string}.name`>;
export type EffectName = { readonly key: EffectNameKey } | { readonly custom: string };

export function resolveEffectName(name: EffectName, locale: Locale = DEFAULT_LOCALE): string {
  return 'custom' in name ? name.custom : createMetadataTranslator(locale)(name.key);
}
