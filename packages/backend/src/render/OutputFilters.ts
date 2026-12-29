/** Applies the device's brightness and saturation percentages to a display copy of an RGB frame. */
export function applyOutputFilters(bytes: Buffer, brightness: number, saturation: number): void {
  if (brightness === 100 && saturation === 100) return;

  const brightnessScale = Math.min(100, Math.max(0, brightness)) / 100;
  const saturationScale = Math.min(100, Math.max(0, saturation)) / 100;
  for (let i = 0; i < bytes.length; i += 3) {
    // Rec. 709 luma weights for red, green, and blue, respectively.
    const gray = 0.2126 * bytes[i] + 0.7152 * bytes[i + 1] + 0.0722 * bytes[i + 2];
    for (let channel = i; channel < i + 3; channel++) {
      bytes[channel] = Math.round(brightnessScale * (gray + saturationScale * (bytes[channel] - gray)));
    }
  }
}
