import type { TranslationKey } from '$lib/i18n/translations.generated';
import type { Hsl } from '@sparkly/common';

export interface ColorPreset {
  name: TranslationKey;
  hsl: Hsl;
}

/** Common color presets for quick selection in color pickers. */
export const COLOR_PRESETS: ColorPreset[] = [
  { name: 'colorPreset.red', hsl: { hue: 0, saturation: 1, lightness: 0.5 } },
  { name: 'colorPreset.orange', hsl: { hue: 0.083, saturation: 1, lightness: 0.5 } },
  { name: 'colorPreset.yellow', hsl: { hue: 0.167, saturation: 1, lightness: 0.5 } },
  { name: 'colorPreset.lime', hsl: { hue: 0.25, saturation: 1, lightness: 0.5 } },
  { name: 'colorPreset.green', hsl: { hue: 0.333, saturation: 1, lightness: 0.5 } },
  { name: 'colorPreset.teal', hsl: { hue: 0.472, saturation: 1, lightness: 0.4 } },
  { name: 'colorPreset.cyan', hsl: { hue: 0.5, saturation: 1, lightness: 0.5 } },
  { name: 'colorPreset.blue', hsl: { hue: 0.667, saturation: 1, lightness: 0.5 } },
  { name: 'colorPreset.purple', hsl: { hue: 0.75, saturation: 1, lightness: 0.5 } },
  { name: 'colorPreset.magenta', hsl: { hue: 0.833, saturation: 1, lightness: 0.5 } },
  { name: 'colorPreset.pink', hsl: { hue: 0.917, saturation: 1, lightness: 0.7 } },
  { name: 'colorPreset.warmWhite', hsl: { hue: 0.1, saturation: 0.3, lightness: 0.9 } },
  { name: 'colorPreset.white', hsl: { hue: 0, saturation: 0, lightness: 1 } },
  { name: 'colorPreset.gray', hsl: { hue: 0, saturation: 0, lightness: 0.5 } },
  { name: 'colorPreset.black', hsl: { hue: 0, saturation: 0, lightness: 0 } },
];

/**
 * Handle keyboard navigation within the preset grid.
 * Supports arrow keys to move between swatches, Home/End for first/last.
 */
export function handlePresetGridKeydown(
  event: KeyboardEvent,
  currentIndex: number,
  totalCount: number,
  onSelect: (index: number) => void
): void {
  let nextIndex: number | null = null;

  switch (event.key) {
    case 'ArrowRight':
      nextIndex = currentIndex < totalCount - 1 ? currentIndex + 1 : 0;
      break;
    case 'ArrowLeft':
      nextIndex = currentIndex > 0 ? currentIndex - 1 : totalCount - 1;
      break;
    case 'Home':
      nextIndex = 0;
      break;
    case 'End':
      nextIndex = totalCount - 1;
      break;
    default:
      return; // Don't prevent default for unhandled keys
  }

  event.preventDefault();
  onSelect(nextIndex);
}
