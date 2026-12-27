import type { TranslationKey } from '../i18n/Metadata';

export interface DeviceMode {
  key: string; // internal key used for API calls
  titleKey: TranslationKey;
  descriptionKey: TranslationKey;
}

export const DEVICE_MODES: DeviceMode[] = [
  {
    key: 'off',
    titleKey: 'deviceModes.off.label',
    descriptionKey: 'deviceModes.off.description',
  },
  {
    key: 'color',
    titleKey: 'deviceModes.color.label',
    descriptionKey: 'deviceModes.color.description',
  },
  {
    key: 'demo',
    titleKey: 'deviceModes.demo.label',
    descriptionKey: 'deviceModes.demo.description',
  },
  {
    key: 'effect',
    titleKey: 'deviceModes.effect.label',
    descriptionKey: 'deviceModes.effect.description',
  },
  {
    key: 'movie',
    titleKey: 'deviceModes.movie.label',
    descriptionKey: 'deviceModes.movie.description',
  },
  {
    key: 'playlist',
    titleKey: 'deviceModes.playlist.label',
    descriptionKey: 'deviceModes.playlist.description',
  },
  {
    key: 'rt',
    titleKey: 'deviceModes.rt.label',
    descriptionKey: 'deviceModes.rt.description',
  },
];

export const DEVICE_MODE_KEYS: readonly string[] = DEVICE_MODES.map((mode) => mode.key);
