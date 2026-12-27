import { LOCALE_COOKIE, resolveLocale } from '@sparkly/common';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ cookies }) => ({
  locale: resolveLocale(cookies.get(LOCALE_COOKIE)),
});
