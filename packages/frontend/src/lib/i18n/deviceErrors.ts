import { DeviceErrorCode, Locale } from '@sparkly/common';
import type { TranslationKey } from './translations.generated';
import type { Translate } from './i18n.svelte';

const deviceErrorKeys: Record<DeviceErrorCode, TranslationKey> = {
  [DeviceErrorCode.InvalidAddress]: 'deviceError.invalidAddress',
  [DeviceErrorCode.AlreadyConfigured]: 'deviceError.alreadyConfigured',
  [DeviceErrorCode.ConnectionTimedOut]: 'deviceError.connectionTimedOut',
  [DeviceErrorCode.ConnectionFailed]: 'deviceError.connectionFailed',
  [DeviceErrorCode.NotFound]: 'deviceError.notFound',
  [DeviceErrorCode.VirtualDeviceExists]: 'deviceError.virtualDeviceExists',
};

export function deviceErrorMessage(
  { locale, t }: { locale: Locale; t: Translate },
  error: { code?: DeviceErrorCode; error: string },
  fallback: TranslationKey
): string {
  if (locale === Locale.English && error.code && error.error) return error.error;
  if (error.error) console.error(error.error);
  return t(error.code ? (deviceErrorKeys[error.code] ?? fallback) : fallback);
}
