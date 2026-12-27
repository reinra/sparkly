import type { Handle } from '@sveltejs/kit';
import { LOCALE_COOKIE, resolveLocale } from '@sparkly/common';

export const handle: Handle = ({ event, resolve }) => {
  const locale = resolveLocale(event.cookies.get(LOCALE_COOKIE));
  return resolve(event, {
    transformPageChunk: ({ html }) => html.replace('%sparkly.lang%', locale),
  });
};
