export enum Locale {
  English = 'en',
  Estonian = 'et',
}

export const DEFAULT_LOCALE = Locale.English;
export const LOCALE_COOKIE = 'sparkly_locale';

export function resolveLocale(value: unknown): Locale {
  return value === Locale.Estonian ? Locale.Estonian : DEFAULT_LOCALE;
}
