export const VIRTUAL_DEVICE_LED_COUNT = { min: 20, max: 1000, default: 150 } as const;
export const CURTAIN_210 = { columns: 10, rows: 21, ledCount: 210, aspectRatio: 1.5 / 2.1 } as const;

export const VIRTUAL_DEVICE_KINDS = ['string', 'curtain'] as const;
export type VirtualDeviceKind = (typeof VIRTUAL_DEVICE_KINDS)[number];

export const VIRTUAL_LAYOUT_ASPECT_RATIOS = ['16:9', '1:1', '4:3', '2:1', '9:16', '3:4', '1:2'] as const;
export const VIRTUAL_STRING_LAYOUT_PRESETS = [
  { mode: 'christmas-tree-example', name: 'Christmas tree example', ledCount: 150 },
] as const;

export const VIRTUAL_LAYOUT_MODES = [
  'zig-zag',
  'line-by-line',
  'loop',
  'rectangle',
  'curved-spiral',
  'right-angle-spiral',
  ...VIRTUAL_STRING_LAYOUT_PRESETS.map((preset) => preset.mode),
] as const;

export interface VirtualDeviceLayoutSettings {
  /** Width-to-height ratio before rotation. */
  aspect_ratio: (typeof VIRTUAL_LAYOUT_ASPECT_RATIOS)[number];
  /** Wiring path key. */
  mode: (typeof VIRTUAL_LAYOUT_MODES)[number];
  /** Clockwise quarter turns in degrees, applied before flipping. */
  rotation: 0 | 90 | 180 | 270;
  flip: boolean;
}

export function getVirtualStringLayoutPreset(mode: VirtualDeviceLayoutSettings['mode'] | undefined) {
  return VIRTUAL_STRING_LAYOUT_PRESETS.find((preset) => preset.mode === mode);
}

export const CURTAIN_LAYOUT_MODES = ['ideal', 'natural'] as const;
export interface VirtualCurtainLayoutSettings {
  mode: (typeof CURTAIN_LAYOUT_MODES)[number];
  flip: boolean;
}

export type VirtualLayoutUpdate =
  | { settings: VirtualDeviceLayoutSettings }
  | { curtain_settings: VirtualCurtainLayoutSettings };

export type VirtualDeviceLayout = {
  /** Width-to-height ratio after rotation. */
  aspect_ratio: number;
  /** LED coordinates in a unit rectangle, in RGB frame order, with Y increasing upward. */
  coordinates: { id: number; x: number; y: number }[];
} & (
  | { settings: VirtualDeviceLayoutSettings; curtain_settings?: never }
  | { settings: null; curtain_settings: VirtualCurtainLayoutSettings }
);
