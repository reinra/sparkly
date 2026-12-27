import { getContext, setContext } from 'svelte';
import { LOCALE_COOKIE, Locale } from '@sparkly/common';
import { translations, type TranslationKey } from './translations.generated';

const contextKey = Symbol('i18n');

export function provideI18n(initialLocale: Locale) {
  let locale = $state(initialLocale);

  function t(key: TranslationKey, params: Record<string, string | number> = {}): string {
    return (translations[locale][key] ?? translations[Locale.English][key]).replace(
      /\{(\w+)\}/g,
      (placeholder, name: string) => String(params[name] ?? placeholder)
    );
  }

  const i18n = {
    get locale() {
      return locale;
    },
    setLocale(value: Locale) {
      locale = value;
      document.cookie = `${LOCALE_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax`;
      document.documentElement.lang = value;
    },
    t,
  };

  return setContext(contextKey, i18n);
}

export function useI18n() {
  return getContext<ReturnType<typeof provideI18n>>(contextKey);
}

export type Translate = ReturnType<typeof provideI18n>['t'];
