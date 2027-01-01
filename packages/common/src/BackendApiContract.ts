import { initContract } from '@ts-rest/core';
import { z } from 'zod';
import {
  EffectAreaLayout,
  EffectContinuity,
  EffectPurpose,
  EffectRandomness,
  EffectSpace,
  EffectTime,
} from './EffectClassification.js';
import {
  CURTAIN_LAYOUT_MODES,
  VIRTUAL_DEVICE_LED_COUNT,
  VIRTUAL_LAYOUT_ASPECT_RATIOS,
  VIRTUAL_LAYOUT_MODES,
} from './VirtualDeviceModel.js';

// Parameter type values — the single source of truth for the backend-frontend contract
export const ParameterType = {
  RANGE: 'range',
  BOOLEAN: 'boolean',
  HSL: 'hsl',
  OPTION: 'option',
  MULTI_HSL: 'multi_hsl',
  RGB: 'rgb',
  COLOR: 'color',
  MULTI_COLOR: 'multi_color',
} as const;

export const ParameterGroup = {
  DEVICE: 'device',
  EFFECT: 'effect',
  SEQUENCE_PREVIEW: 'sequence-preview',
} as const;
export type ParameterGroup = (typeof ParameterGroup)[keyof typeof ParameterGroup];

const ParameterSectionIconSchema = z.enum(['palette', 'sliders', 'repeat', 'clock', 'film', 'curve']);
export type ParameterSectionIcon = z.infer<typeof ParameterSectionIconSchema>;

const ParameterSectionSchema = z.object({
  // Stable section key within a panel, used for browser preferences.
  id: z.string().min(1),
  label: z.string().min(1),
  // Key for the frontend section glyph.
  icon: ParameterSectionIconSchema.optional(),
  defaultExpanded: z.boolean(),
  // Ordered parameter IDs, qualified in the same namespace as the parameter values.
  parameters: z.array(z.string().min(1)),
});

// One position in a panel's display order holds either a standalone parameter or a labeled section with ordered members.
const ParameterLayoutEntrySchema = z.union([
  // A standalone parameter ID in the same namespace as the parameter values.
  z.object({ parameter: z.string().min(1) }),
  ParameterSectionSchema,
]);

export type ParameterSection = z.infer<typeof ParameterSectionSchema>;
export type ParameterLayoutEntry = z.infer<typeof ParameterLayoutEntrySchema>;
export type ParameterLayouts = Partial<Record<ParameterGroup, ParameterLayoutEntry[]>>;

export const RangeTrack = {
  BRIGHTNESS: 'brightness',
  SATURATION: 'saturation',
  TEMPERATURE: 'temperature',
  GAIN_RED: 'gain-red',
  GAIN_GREEN: 'gain-green',
  GAIN_BLUE: 'gain-blue',
  SPEED: 'speed',
  HUE: 'hue',
  DARK_AREAS: 'dark-areas',
  DENSITY: 'density',
  DISCRETE: 'discrete',
  DURATION: 'duration',
  TRAIL: 'trail',
} as const;

// Request/Response schemas for backend API
// Common base schema for requests that require device_id
const DeviceRequestBaseSchema = z.object({
  device_id: z.string(),
});

const DevicePreviewRequestSchema = DeviceRequestBaseSchema.extend({
  /** Preview presentation mode. Sequence may apply the device's reverse sequence setting. */
  view: z.enum(['sequence', '2d-mapping']).optional(),
});

const HelloResponseSchema = z.object({
  message: z.string(),
});

const HslValueSchema = z.object({
  hue: z.number().min(0).max(1),
  saturation: z.number().min(0).max(1),
  lightness: z.number().min(0).max(1),
});

const RgbFloatValueSchema = z.object({
  red: z.number().min(0).max(1),
  green: z.number().min(0).max(1),
  blue: z.number().min(0).max(1),
});

const EffectParameterBaseSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  type: z.enum([
    ParameterType.RANGE,
    ParameterType.BOOLEAN,
    ParameterType.HSL,
    ParameterType.OPTION,
    ParameterType.MULTI_HSL,
    ParameterType.RGB,
    ParameterType.COLOR,
    ParameterType.MULTI_COLOR,
  ]),
  group: z.nativeEnum(ParameterGroup),
});

const RangeEndpointIconsSchema = z.enum([
  'leds-per-pixel',
  'movie-loops',
  'frame-rate',
  'switch-interval',
  'static-hold',
  'sequence-length',
  'block-length',
  'star-duration',
  'twinkle-chance',
  'raindrop-chance',
  'dark-areas',
  'hue-step',
  'gamma-curve',
  'worm-count',
  'trail-length',
  'snow-trail-length',
]);

export type RangeEndpointIcons = z.infer<typeof RangeEndpointIconsSchema>;

// Optional UI hints for a range parameter. These fields do not change accepted or saved values.
const RangePresentationSchema = z.object({
  // Wire value from RangeTrack, such as 'density'. Omit it for the standard filled track.
  // 'hue' displays a 0–1 turn as 0–360 degrees. 'discrete' draws a tick at each step of a small range.
  // 'duration' uses a timeline pattern over the filled track.
  track: z.nativeEnum(RangeTrack).optional(),
  // Local color parameter IDs for the ticks of a discrete range, in ascending step order.
  stepColorParameterIds: z.array(z.string().min(1)).optional(),
  // Local color parameter ID that supplies the track and thumb color.
  trackColorParameterId: z.string().min(1).optional(),
  // Wire key for the matched glyphs at the minimum and maximum ends, such as 'block-length'.
  endpointIcons: RangeEndpointIconsSchema.optional(),
  // Fixed tick position in the same scale as min, max and value, before any display conversion.
  // The client shows the tick only when the reference falls within the range.
  referenceValue: z.number().optional(),
  // Tooltip for the reference tick, such as 'Normal speed'. Providing it also shows the formatted tick value.
  referenceDescription: z.string().optional(),
  // Short caption at the minimum end of the slider, such as 'Sparse'.
  minLabel: z.string().optional(),
  // Short caption at the maximum end of the slider, such as 'Dense'.
  maxLabel: z.string().optional(),
  // Local ID of the paired minimum, such as 'min_duration', without the shared parameter path prefix.
  // Set this on the maximum to show a warning when the minimum exceeds it.
  minimumParameterId: z.string().optional(),
});

export type RangePresentation = z.infer<typeof RangePresentationSchema>;

const RangeEffectParameterSchema = EffectParameterBaseSchema.extend({
  type: z.literal(ParameterType.RANGE),
  value: z.number(),
  min: z.number(),
  max: z.number(),
  unit: z.string().optional(),
  step: z.number().optional(),
  presentation: RangePresentationSchema.optional(),
});

const BooleanIconSchema = z.enum([
  'reverse-led-order',
  'reverse-sequence-preview',
  'reverse-first-led-string',
  'cycle-effects',
  'invert-colors',
]);

export type BooleanIcon = z.infer<typeof BooleanIconSchema>;

const BooleanEffectParameterSchema = EffectParameterBaseSchema.extend({
  type: z.literal(ParameterType.BOOLEAN),
  value: z.boolean(),
  // Key for the frontend glyph describing what the checkbox controls.
  icon: BooleanIconSchema.optional(),
});

const HslEffectParameterSchema = EffectParameterBaseSchema.extend({
  type: z.literal(ParameterType.HSL),
  value: HslValueSchema,
});

const SnowfallOptionIconSchema = z.object({
  type: z.literal('snowfall'),
  // Glyph keys for snow piling up and snow falling continuously.
  design: z.enum(['pile', 'falling']),
});

export type SnowfallOptionIcon = z.infer<typeof SnowfallOptionIconSchema>;

const OptionIconSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('curve'),
    // Normalized output samples at evenly spaced input positions from 0 to 1, inclusive.
    samples: z.array(z.number().min(0).max(1)).min(2),
  }),
  z.object({
    type: z.literal('palette'),
    // Key for a representative color illustration of the palette behavior.
    design: z.enum(['solid', 'multiple', 'rainbow', 'spectrum', 'rotate', 'random', 'round-robin']),
  }),
  z.object({
    type: z.literal('gradient'),
    // Whether the sample colors transition through black at the midpoint.
    viaBlack: z.boolean(),
  }),
  z.object({
    type: z.literal('rotation'),
    // Clockwise rotation of the displayed effect in degrees.
    degrees: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  }),
  z.object({
    type: z.literal('mapping'),
    // Whether the effect position follows LED order or a coordinate axis.
    mode: z.enum(['sequence', 'x', 'y']),
  }),
  z.object({
    type: z.literal('timing'),
    // Clock and film glyph keys for timing options.
    design: z.enum(['clock', 'film']),
  }),
  z.object({
    type: z.literal('motion'),
    design: z.enum(['stepped', 'smooth', 'pass-through', 'bounce']),
  }),
  SnowfallOptionIconSchema,
]);

export type OptionIcon = z.infer<typeof OptionIconSchema>;

const OptionSchema = z.object({
  value: z.string(),
  label: z.string(),
  description: z.string().optional(),
  icon: OptionIconSchema.optional(),
});

const OptionEffectParameterSchema = EffectParameterBaseSchema.extend({
  type: z.literal(ParameterType.OPTION),
  value: z.string(),
  options: z.array(OptionSchema),
});

const MultiHslEffectParameterSchema = EffectParameterBaseSchema.extend({
  type: z.literal(ParameterType.MULTI_HSL),
  value: z.array(HslValueSchema).min(1),
});

const RgbEffectParameterSchema = EffectParameterBaseSchema.extend({
  type: z.literal(ParameterType.RGB),
  value: RgbFloatValueSchema,
});

export const ColorMode = {
  HSL: 'hsl',
  RGB: 'rgb',
} as const;

const ColorValueHslSchema = z.object({
  mode: z.literal(ColorMode.HSL),
  hsl: HslValueSchema,
});

const ColorValueRgbSchema = z.object({
  mode: z.literal(ColorMode.RGB),
  rgb: RgbFloatValueSchema,
});

const ColorValueSchema = z.discriminatedUnion('mode', [ColorValueHslSchema, ColorValueRgbSchema]);

const ColorEffectParameterSchema = EffectParameterBaseSchema.extend({
  type: z.literal(ParameterType.COLOR),
  value: ColorValueSchema,
});

const MultiColorEffectParameterSchema = EffectParameterBaseSchema.extend({
  type: z.literal(ParameterType.MULTI_COLOR),
  value: z.array(ColorValueSchema).min(1),
});

const EffectParameterSchema = z.discriminatedUnion('type', [
  RangeEffectParameterSchema,
  BooleanEffectParameterSchema,
  HslEffectParameterSchema,
  OptionEffectParameterSchema,
  MultiHslEffectParameterSchema,
  RgbEffectParameterSchema,
  ColorEffectParameterSchema,
  MultiColorEffectParameterSchema,
]);

const PixelPointTypeSchema = z.enum(['1D', '2D', '2D-grid', 'graph']);

const EffectClassificationSchema = z.object({
  time: z.nativeEnum(EffectTime),
  space: z.nativeEnum(EffectSpace),
  areaLayout: z.nativeEnum(EffectAreaLayout).nullable(),
  continuity: z.nativeEnum(EffectContinuity).nullable(),
  randomness: z.nativeEnum(EffectRandomness),
  purpose: z.nativeEnum(EffectPurpose),
  stateful: z.boolean(),
  cycleReset: z.boolean(),
  pixelGrouping: z.boolean(),
  autoRotate: z.boolean(),
});

const EffectInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  pointType: PixelPointTypeSchema,
  animationMode: z.string(),
  loop_duration_seconds: z.number().optional(),
});

const DeviceConnectionStatusSchema = z.enum(['online', 'offline', 'connecting']);

/** Connection status values for the API contract. */
export const ConnectionStatus = {
  ONLINE: DeviceConnectionStatusSchema.Values.online,
  OFFLINE: DeviceConnectionStatusSchema.Values.offline,
  CONNECTING: DeviceConnectionStatusSchema.Values.connecting,
} as const;

const DeviceIconSchema = z.enum(['string', 'curtain', 'festoon', 'generic']);
export type DeviceIcon = z.infer<typeof DeviceIconSchema>;

const DeviceInfoResponseSchema = z.object({
  id: z.string(),
  alias: z.string(),
  /** Icon key for the device's physical form. */
  deviceIcon: DeviceIconSchema,
  ip: z.string().ip().optional(),
  capabilities: z.object({
    modes: z.array(z.string()),
    mapping: z.boolean(),
    gridMapping: z.boolean(),
    movie: z.boolean(),
    /** The device may keep a library of saved effects. Depends on its firmware. */
    savedEffects: z.boolean(),
    previewByDefault: z.boolean(),
    virtualOutput: z.boolean(),
  }),
  connectionStatus: DeviceConnectionStatusSchema,
  name: z.string().optional(),
  led_count: z.number().optional(),
  brightness: z.number().min(0).max(100).optional(),
  mode: z.string().optional(),
  /** Local output state for this Sparkly instance. */
  playback: z.enum(['idle', 'streaming', 'paused', 'movie']),
  controlReleased: z.boolean(),
  /** Device mode that quick power-on would select, such as 'rt' or 'movie'. */
  powerOnMode: z.string().optional(),
  selectedMovieName: z.string().optional(),
  effect: EffectInfoSchema.nullable(),
  effectCycleSeconds: z.record(z.number()),
  parameters: z.array(EffectParameterSchema),
  parameterLayouts: z.record(z.nativeEnum(ParameterGroup), z.array(ParameterLayoutEntrySchema)).optional(),
});

const GetInfoResponseSchema = z.object({
  devices: z.array(DeviceInfoResponseSchema),
  effects: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      canDelete: z.boolean(),
      pointType: PixelPointTypeSchema,
      classification: EffectClassificationSchema,
    })
  ),
});

/** Occupied slots and maximum slot count, when reported by the controller. */
const MovieSlotsSchema = z.object({ used: z.number().int().nonnegative(), limit: z.number().int().positive() });

const SavedEffectsResponseSchema = z.object({
  /** False when the firmware has no movie library. */
  supported: z.boolean(),
  /** In storage order, oldest first. */
  effects: z.array(
    z.object({
      unique_id: z.string(),
      name: z.string(),
      frames_number: z.number(),
      fps: z.number(),
      /** Size of the frame data. The controller may reserve somewhat more. */
      bytes: z.number(),
      playing: z.boolean(),
      inPlaylist: z.boolean(),
    })
  ),
  movieSlots: MovieSlotsSchema.optional(),
  availableFrames: z.number(),
  maxFrames: z.number(),
  /** Size of one frame on this device, for showing the capacity in bytes. */
  bytesPerFrame: z.number(),
});

const DeleteSavedEffectsRequestSchema = DeviceRequestBaseSchema.extend({
  /** The list the user saw. Nothing is deleted if the device no longer matches it. */
  unique_ids: z.array(z.string()),
  /** `newest` deletes the last effect of the list, the only one the controller can delete on its own. */
  target: z.enum(['newest', 'all']),
});

const PlaySavedEffectRequestSchema = DeviceRequestBaseSchema.extend({ unique_id: z.string() });

const PlaySavedEffectResponseSchema = z.object({
  /** `changed`: the effect is no longer stored. `busy`: an effect is being sent. */
  result: z.enum(['playing', 'changed', 'busy']),
});

const DeleteSavedEffectsResponseSchema = z.object({
  /** `changed`: the stored effects differ from the request. `busy`: an effect is being sent. */
  result: z.enum(['deleted', 'changed', 'busy']),
});

const DebugMovieListSchema = z.object({
  available_frames: z.number(),
  max_capacity: z.number(),
  max: z.number().optional(),
  movies: z.array(
    z.object({
      id: z.number(),
      name: z.string(),
      /** UUID reported by the controller. */
      unique_id: z.string(),
      /** Controller format key, such as rgb_raw or rgbw_raw. */
      descriptor_type: z.string(),
      leds_per_frame: z.number(),
      frames_number: z.number(),
      fps: z.number(),
    })
  ),
});

const DebugPlaylistSchema = z.object({
  entries: z.array(
    z.object({
      /** UUID of the movie referenced by this playlist entry. */
      unique_id: z.string(),
      /** Playback duration in seconds. */
      duration: z.number(),
      name: z.string().optional(),
    })
  ),
});

const DeviceDebugResponseSchema = z.object({
  sections: z.array(
    z.object({
      title: z.string(),
      /** Formatted JSON or diagnostic text for general sections, structured data for movie and playlist tables. */
      content: z.union([z.string(), DebugMovieListSchema, DebugPlaylistSchema]),
    })
  ),
});

const DebugEffectEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  pointType: PixelPointTypeSchema,
  animationMode: z.string(),
  isStateful: z.boolean(),
  canDelete: z.boolean(),
  hasCycleReset: z.boolean(),
  duration: z.number().nullable(),
  parametersCount: z.number(),
});

const DebugEffectsResponseSchema = z.object({
  effects: z.array(DebugEffectEntrySchema),
});

const SetModeRequestSchema = DeviceRequestBaseSchema.extend({
  mode: z.string(),
});

const SetModeResponseSchema = z.object({
  success: z.boolean(),
  mode: z.string(),
});

const SetBrightnessRequestSchema = DeviceRequestBaseSchema.extend({
  brightness: z.number().min(0).max(100),
});

const ChooseEffectRequestSchema = DeviceRequestBaseSchema.extend({
  effect_id: z.string().nullable(),
});

const CloneEffectRequestSchema = z.object({
  effect_id: z.string(),
  // Locale code for the generated clone name, such as en or et.
  locale: z.string().optional(),
});

const CloneEffectResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
});

const DeleteEffectRequestSchema = z.object({
  effect_id: z.string(),
});

const RenameEffectRequestSchema = z.object({
  effect_id: z.string(),
  name: z.string().min(1).max(64),
});

const RenameEffectResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
});

const ResetEffectRequestSchema = z.object({
  effect_id: z.string(),
});

const SendMovieRequestSchema = DeviceRequestBaseSchema.extend({
  /** Sparkly effect identifier. */
  effect_id: z.string(),
  fps: z.number().int().positive().optional(),
  duration_seconds: z.number().int().positive().optional(),
  loop_cycles: z.number().int().positive().optional(),
  /** A finished recording to send instead of rendering the effect again. */
  recording_id: z.string().optional(),
});

const MovieRecordingIdSchema = DeviceRequestBaseSchema.extend({ recording_id: z.string() });
const MovieRecordingStatusResponseSchema = z.object({
  status: z.enum(['rendering', 'ready', 'error']),
  framesRendered: z.number(),
  error: z.string().nullable(),
});

const MovieOptionRangeSchema = z.object({ min: z.number(), max: z.number(), value: z.number() });
const MovieOptionsResponseSchema = z.object({
  fps: MovieOptionRangeSchema,
  length: z.union([
    z.literal('singleFrame'),
    z.literal('untilCycleEnds'),
    z.object({ seconds: MovieOptionRangeSchema }),
    z.object({ cycles: MovieOptionRangeSchema, secondsPerCycle: z.number().positive() }),
  ]),
  availableFrames: z.number().nullable(),
  movieSlots: MovieSlotsSchema.optional(),
  bytesPerFrame: z.number().positive(),
});

const MovieTaskStatusSchema = z.enum(['rendering', 'uploading', 'configuring', 'completed', 'error']);

const MovieTaskProgressSchema = z.object({
  status: MovieTaskStatusSchema,
  /** Rendering progress 0–1 */
  progress: z.number().min(0).max(1),
  /** Frames rendered so far */
  framesRendered: z.number(),
  /** Estimated total frames (null if unknown) */
  totalFrames: z.number().nullable(),
  /** Final frame count on completion */
  frameCount: z.number().nullable(),
  /** Total bytes to upload (set when upload starts) */
  uploadBytesTotal: z.number().nullable(),
  /** Bytes uploaded so far */
  uploadBytesSent: z.number(),
  /** Error message if status is 'error' */
  error: z.string().nullable(),
  /** Effect's own duration in milliseconds (null for static effects) */
  effectDurationMs: z.number().nullable(),
  /** Name of the effect being sent */
  effectName: z.string(),
  /** Device ID */
  deviceId: z.string(),
});

const GetMovieStatusResponseSchema = z.object({
  /** Whether a movie task exists for this device */
  active: z.boolean(),
  /** Task progress, null if no task */
  task: MovieTaskProgressSchema.nullable(),
});

const ParameterValueSchema = z.union([
  z.number(),
  z.boolean(),
  z.string(),
  HslValueSchema,
  z.array(HslValueSchema),
  RgbFloatValueSchema,
  ColorValueSchema,
  z.array(ColorValueSchema),
]);

const SetParametersRequestSchema = DeviceRequestBaseSchema.extend({
  parameters: z.array(
    z.object({
      id: z.string(),
      value: ParameterValueSchema,
    })
  ),
});

const GetBufferResponseSchema = z.object({
  base64_encoded: z
    .string()
    .regex(/^[A-Za-z0-9+/]*={0,2}$/, 'Must be valid base64')
    .nullable(),
  phase: z.number().min(0).max(1).nullable().optional(),
});

const GetLedMappingResponseSchema = z.object({
  coordinates: z.array(
    z.object({
      id: z.number(),
      x: z.number().min(0).max(1),
      y: z.number().min(0).max(1),
    })
  ),
});

export const VirtualDeviceLedCountSchema = z
  .number()
  .int()
  .min(VIRTUAL_DEVICE_LED_COUNT.min)
  .max(VIRTUAL_DEVICE_LED_COUNT.max);

export const VirtualDeviceLayoutSettingsSchema = z
  .object({
    /** Width-to-height ratio before rotation. */
    aspect_ratio: z.enum(VIRTUAL_LAYOUT_ASPECT_RATIOS),
    /** Wiring path key. */
    mode: z.enum(VIRTUAL_LAYOUT_MODES),
    /** Clockwise quarter turns in degrees, applied before flipping. */
    rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
    /** Mirror horizontally in the rotated layout. */
    flip: z.boolean(),
  })
  .strict();

export const VirtualCurtainLayoutSettingsSchema = z
  .object({
    mode: z.enum(CURTAIN_LAYOUT_MODES),
    flip: z.boolean(),
  })
  .strict();

const LedIndexSchema = z.number().int().nonnegative();
const LedDistanceSchema = z.number().finite().nonnegative();
const LedGraphPointSchema = z.object({
  index: LedIndexSchema,
  neighbors: z.array(z.object({ index: LedIndexSchema, distance: LedDistanceSchema })),
});
const LedGraphEdgeSchema = z.object({ from: LedIndexSchema, to: LedIndexSchema, distance: LedDistanceSchema });
const LedGraphSchema = z.object({
  startIndex: LedIndexSchema,
  points: z.array(LedGraphPointSchema),
  edges: z.array(LedGraphEdgeSchema),
  medianEdgeDistance: LedDistanceSchema,
  bridgeEdges: z.array(z.tuple([LedIndexSchema, LedIndexSchema])),
});

export type LedGraph = z.infer<typeof LedGraphSchema>;

const FallingLedGraphSchema = z.object({
  /** Directed edges ordered by source, then by angle from straight down. */
  edges: z.array(LedGraphEdgeSchema),
  /** LED indices with outgoing edges and no incoming edges, ordered by LED index. */
  startIndices: z.array(LedIndexSchema),
});

export type FallingLedGraph = z.infer<typeof FallingLedGraphSchema>;

const PreviewLayoutGeometrySchema = z.object({
  /** Width-to-height ratio after rotation. */
  aspect_ratio: z.number().positive(),
  /** Width-to-height ratio of the original layout before any preview stretching. */
  originalAspectRatio: z.number().finite().positive().optional(),
  /** LED coordinates in a unit rectangle, in RGB frame order, with Y increasing upward. */
  coordinates: GetLedMappingResponseSchema.shape.coordinates,
  graph: LedGraphSchema,
  fallingGraph: FallingLedGraphSchema,
});

const VirtualDeviceLayoutSchema = z.union([
  PreviewLayoutGeometrySchema.extend({ settings: VirtualDeviceLayoutSettingsSchema }),
  PreviewLayoutGeometrySchema.extend({ settings: z.null(), curtain_settings: VirtualCurtainLayoutSettingsSchema }),
]);

export type VirtualDeviceLayoutResponse = z.infer<typeof VirtualDeviceLayoutSchema>;
const PhysicalPreviewLayoutSchema = PreviewLayoutGeometrySchema.extend({
  /** Number of consecutive LED indices in each physical string, in device order. */
  stringLengths: z.array(z.number().int().positive()),
  /** Number of consecutive LED indices in a Curtain drop, when recognized from the mapping. */
  curtainDropLength: z.number().int().positive().optional(),
});
const DevicePreviewLayoutSchema = z.union([VirtualDeviceLayoutSchema, PhysicalPreviewLayoutSchema]);
export type DevicePreviewLayout = z.infer<typeof DevicePreviewLayoutSchema>;

const DevicePreviewFrameSchema = GetBufferResponseSchema.extend({
  device_name: z.string(),
  virtual_output: z.boolean(),
  layout_refresh_available: z.boolean(),
  online: z.boolean(),
  sequence_reversed: z.boolean(),
  wiring_order_available: z.boolean(),
  /** Current playback mode key, or null until the device is online. */
  mode: z.string().nullable(),
  /** Next mode key for virtual-device playback, or null for physical devices. */
  next_mode: z.string().nullable(),
});
const GenericSuccessResponseSchema = z.object({
  success: z.boolean(),
});

export enum DeviceErrorCode {
  InvalidAddress = 'invalid_address',
  AlreadyConfigured = 'already_configured',
  ConnectionTimedOut = 'connection_timed_out',
  ConnectionFailed = 'connection_failed',
  NotFound = 'device_not_found',
  VirtualDeviceExists = 'virtual_device_exists',
}

const DeviceFailureSchema = z.object({
  success: z.literal(false),
  error: z.string(),
  code: z.nativeEnum(DeviceErrorCode).optional(),
});

const ErrorResponseSchema = z.object({
  error: z.string(),
});

const AddDeviceRequestSchema = z.object({
  ip: z.string(),
});

const AddDeviceResponseSchema = z.discriminatedUnion('success', [
  z.object({
    success: z.literal(true),
    deviceId: z.string(),
    deviceName: z.string(),
  }),
  DeviceFailureSchema,
]);

// Export types
export type AddDeviceRequest = z.infer<typeof AddDeviceRequestSchema>;
export type AddDeviceResponse = z.infer<typeof AddDeviceResponseSchema>;

const RemoveDeviceResponseSchema = z.discriminatedUnion('success', [
  z.object({ success: z.literal(true) }),
  DeviceFailureSchema,
]);

export type RemoveDeviceResponse = z.infer<typeof RemoveDeviceResponseSchema>;

const ReconnectDeviceResponseSchema = z.discriminatedUnion('success', [
  z.object({ success: z.literal(true) }),
  z.object({ success: z.literal(false), error: z.string() }),
]);

export type ReconnectDeviceResponse = z.infer<typeof ReconnectDeviceResponseSchema>;

const DiscoveredDeviceSchema = z.object({
  ip: z.string(),
  deviceId: z.string(),
  deviceName: z.string(),
  ledCount: z.number().optional(),
  alreadyAdded: z.boolean(),
});

const DiscoverDevicesResponseSchema = z.object({
  devices: z.array(DiscoveredDeviceSchema),
});

export type DiscoveredDevice = z.infer<typeof DiscoveredDeviceSchema>;
export type DiscoverDevicesResponse = z.infer<typeof DiscoverDevicesResponseSchema>;

export type HelloResponse = z.infer<typeof HelloResponseSchema>;
export type GetInfoResponse = z.infer<typeof GetInfoResponseSchema>;
export type DeviceInfo = z.infer<typeof DeviceInfoResponseSchema>;
export type DeviceConnectionStatus = z.infer<typeof DeviceConnectionStatusSchema>;
export type SavedEffectsResponse = z.infer<typeof SavedEffectsResponseSchema>;
export type DeleteSavedEffectsResponse = z.infer<typeof DeleteSavedEffectsResponseSchema>;
export type DeviceDebugResponse = z.infer<typeof DeviceDebugResponseSchema>;
export type SetModeRequest = z.infer<typeof SetModeRequestSchema>;
export type SetModeResponse = z.infer<typeof SetModeResponseSchema>;
export type SetParametersRequest = z.infer<typeof SetParametersRequestSchema>;
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
export type EffectInfo = z.infer<typeof EffectInfoSchema>;
export type MovieTaskProgressResponse = z.infer<typeof MovieTaskProgressSchema>;
export type MovieOptionsResponse = z.infer<typeof MovieOptionsResponseSchema>;
export type MovieRecordingStatusResponse = z.infer<typeof MovieRecordingStatusResponseSchema>;
export type GetMovieStatusResponse = z.infer<typeof GetMovieStatusResponseSchema>;
export type DebugEffectEntry = z.infer<typeof DebugEffectEntrySchema>;
export type DebugEffectsResponse = z.infer<typeof DebugEffectsResponseSchema>;

// Export parameter-related types inferred from Zod schemas
export type Hsl = z.infer<typeof HslValueSchema>;
export type RgbFloat = z.infer<typeof RgbFloatValueSchema>;
export type EffectParameter = z.infer<typeof EffectParameterSchema>;
export type RangeEffectParameter = z.infer<typeof RangeEffectParameterSchema>;
export type BooleanEffectParameter = z.infer<typeof BooleanEffectParameterSchema>;
export type HslEffectParameter = z.infer<typeof HslEffectParameterSchema>;
export type OptionEffectParameter = z.infer<typeof OptionEffectParameterSchema>;
export type MultiHslEffectParameter = z.infer<typeof MultiHslEffectParameterSchema>;
export type RgbEffectParameter = z.infer<typeof RgbEffectParameterSchema>;
export type ColorValue = z.infer<typeof ColorValueSchema>;
export type ColorEffectParameter = z.infer<typeof ColorEffectParameterSchema>;
export type MultiColorEffectParameter = z.infer<typeof MultiColorEffectParameterSchema>;

// Backend API contract
const DeviceModeSchema = z.object({
  key: z.string(),
  title: z.string(),
  description: z.string(),
});

export type DeviceMode = z.infer<typeof DeviceModeSchema>;

const SystemInfoResponseSchema = z.object({
  buildDate: z.string().optional(),
  version: z.string().optional(),
  deviceModes: z.array(DeviceModeSchema),
  changelog: z.string().optional(),
});

export type SystemInfoResponse = z.infer<typeof SystemInfoResponseSchema>;

const c = initContract();

export const backendApiContract = c.router({
  hello: {
    method: 'GET',
    path: '/api/hello',
    responses: {
      200: HelloResponseSchema,
    },
  },
  /**
   * Get info about connected devices and available effects
   * Client fetches it again for single device after modifying any settings.
   */
  getInfo: {
    method: 'GET',
    path: '/api/info',
    query: z.object({
      device_id: z.string().optional(),
      // Preferred display language, as a short locale code such as en or et.
      locale: z.string().optional(),
    }),
    responses: {
      200: GetInfoResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  debugDevice: {
    method: 'GET',
    path: '/api/debug/device',
    query: DeviceRequestBaseSchema.extend({
      // Preferred display language, as a short locale code such as en or et.
      locale: z.string().optional(),
    }),
    responses: {
      200: DeviceDebugResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  debugEffects: {
    method: 'GET',
    path: '/api/debug/effects',
    query: z.object({
      // Preferred display language, as a short locale code such as en or et.
      locale: z.string().optional(),
    }),
    responses: {
      200: DebugEffectsResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  setMode: {
    method: 'POST',
    path: '/api/mode',
    body: SetModeRequestSchema,
    responses: {
      200: SetModeResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  setBrightness: {
    method: 'POST',
    path: '/api/brightness',
    body: SetBrightnessRequestSchema,
    responses: {
      200: GenericSuccessResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  setPlayback: {
    method: 'POST',
    path: '/api/playback',
    body: DeviceRequestBaseSchema.extend({ enabled: z.boolean() }),
    responses: {
      200: GenericSuccessResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  setPower: {
    method: 'POST',
    path: '/api/device/power',
    body: DeviceRequestBaseSchema.extend({ enabled: z.boolean() }),
    responses: { 200: GenericSuccessResponseSchema, 500: ErrorResponseSchema },
  },
  setDeviceControl: {
    method: 'POST',
    path: '/api/device/control',
    body: DeviceRequestBaseSchema.extend({ enabled: z.boolean() }),
    responses: { 200: GenericSuccessResponseSchema, 500: ErrorResponseSchema },
  },
  chooseEffect: {
    method: 'POST',
    path: '/api/effect',
    body: ChooseEffectRequestSchema,
    responses: {
      200: GenericSuccessResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  cloneEffect: {
    method: 'POST',
    path: '/api/effect/clone',
    body: CloneEffectRequestSchema,
    responses: {
      200: CloneEffectResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  deleteEffect: {
    method: 'POST',
    path: '/api/effect/delete',
    body: DeleteEffectRequestSchema,
    responses: {
      200: GenericSuccessResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  renameEffect: {
    method: 'POST',
    path: '/api/effect/rename',
    body: RenameEffectRequestSchema,
    responses: {
      200: RenameEffectResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  resetEffect: {
    method: 'POST',
    path: '/api/effect/reset',
    body: ResetEffectRequestSchema,
    responses: {
      200: GenericSuccessResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  getBuffer: {
    method: 'GET',
    path: '/api/buffer',
    query: DevicePreviewRequestSchema,
    responses: {
      200: GetBufferResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  getDevicePreview: {
    method: 'GET',
    path: '/api/devicePreview',
    query: DevicePreviewRequestSchema.extend({
      /** LED index order for the preview frame. The default is logical order. */
      led_order: z.enum(['logical', 'wiring']).optional(),
    }),
    responses: { 200: DevicePreviewFrameSchema, 500: ErrorResponseSchema },
  },
  getDevicePreviewDevices: {
    method: 'GET',
    path: '/api/devicePreview/devices',
    responses: {
      200: z.object({
        devices: z.array(DeviceInfoResponseSchema.pick({ id: true, alias: true })),
      }),
      500: ErrorResponseSchema,
    },
  },
  getDevicePreviewLayout: {
    method: 'GET',
    path: '/api/devicePreview/layout',
    query: DeviceRequestBaseSchema,
    responses: { 200: z.object({ layout: DevicePreviewLayoutSchema.nullable() }), 500: ErrorResponseSchema },
  },
  refreshDevicePreviewLayout: {
    method: 'POST',
    path: '/api/devicePreview/layout/refresh',
    body: DeviceRequestBaseSchema,
    responses: {
      200: z.object({ layout: PhysicalPreviewLayoutSchema }),
      400: ErrorResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  getVirtualOutput: {
    method: 'GET',
    path: '/api/virtualOutput',
    query: DevicePreviewRequestSchema,
    responses: {
      200: z.object({
        device_name: z.string(),
        /** Whether the LED sequence preview is displayed from last LED to first. */
        sequence_reversed: z.boolean(),
        /** Current phase of a real-time loop effect, or null when no phase is available. */
        phase: z.number().min(0).max(1).nullable(),
        /** Current virtual device mode key (`off`, `rt`, or `movie`). */
        mode: z.string(),
        /** Mode key the virtual device button selects next. */
        next_mode: z.string(),
        /** Current output for display as Base64-encoded RGB. Decodes to exactly 3 bytes per LED (R, G, B), with no separate white channel. */
        base64_encoded: z.string(),
      }),
      500: ErrorResponseSchema,
    },
  },
  getVirtualLayout: {
    method: 'GET',
    path: '/api/virtualLayout',
    query: DeviceRequestBaseSchema,
    responses: {
      200: VirtualDeviceLayoutSchema,
      500: ErrorResponseSchema,
    },
  },
  setVirtualLayout: {
    method: 'PUT',
    path: '/api/virtualLayout',
    body: z.union([
      DeviceRequestBaseSchema.extend({ settings: VirtualDeviceLayoutSettingsSchema }).strict(),
      DeviceRequestBaseSchema.extend({ curtain_settings: VirtualCurtainLayoutSettingsSchema }).strict(),
    ]),
    responses: {
      200: VirtualDeviceLayoutSchema,
      500: ErrorResponseSchema,
    },
  },
  getLedMapping: {
    method: 'GET',
    path: '/api/ledMapping',
    query: DeviceRequestBaseSchema,
    responses: {
      200: GetLedMappingResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  getSavedEffects: {
    method: 'GET',
    path: '/api/savedEffects',
    query: DeviceRequestBaseSchema,
    responses: { 200: SavedEffectsResponseSchema, 500: ErrorResponseSchema },
  },
  playSavedEffect: {
    method: 'POST',
    path: '/api/savedEffects/play',
    body: PlaySavedEffectRequestSchema,
    responses: { 200: PlaySavedEffectResponseSchema, 500: ErrorResponseSchema },
  },
  deleteSavedEffects: {
    method: 'POST',
    path: '/api/savedEffects/delete',
    body: DeleteSavedEffectsRequestSchema,
    responses: { 200: DeleteSavedEffectsResponseSchema, 500: ErrorResponseSchema },
  },
  getMovieOptions: {
    method: 'GET',
    path: '/api/sendMovie/options',
    query: SendMovieRequestSchema.pick({ device_id: true, effect_id: true }),
    responses: { 200: MovieOptionsResponseSchema, 500: ErrorResponseSchema, 503: ErrorResponseSchema },
  },
  sendMovie: {
    method: 'POST',
    path: '/api/sendMovie',
    body: SendMovieRequestSchema,
    responses: {
      200: GenericSuccessResponseSchema,
      500: ErrorResponseSchema,
      503: ErrorResponseSchema,
    },
  },
  /** Starts rendering an effect whose length is only known after its cycle ends. */
  startMovieRecording: {
    method: 'POST',
    path: '/api/sendMovie/recording',
    body: SendMovieRequestSchema.pick({ device_id: true, effect_id: true, fps: true }),
    responses: { 200: z.object({ recording_id: z.string() }), 500: ErrorResponseSchema },
  },
  getMovieRecording: {
    method: 'GET',
    path: '/api/sendMovie/recording',
    query: MovieRecordingIdSchema,
    responses: { 200: MovieRecordingStatusResponseSchema, 500: ErrorResponseSchema },
  },
  discardMovieRecording: {
    method: 'POST',
    path: '/api/sendMovie/recording/discard',
    body: MovieRecordingIdSchema,
    responses: { 200: GenericSuccessResponseSchema, 500: ErrorResponseSchema },
  },
  /** Poll for movie-send progress on a device. */
  getMovieStatus: {
    method: 'GET',
    path: '/api/sendMovie/status',
    query: DeviceRequestBaseSchema.extend({
      // Preferred display language, as a short locale code such as en or et.
      locale: z.string().optional(),
    }),
    responses: {
      200: GetMovieStatusResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  setParameters: {
    method: 'POST',
    path: '/api/parameters',
    body: SetParametersRequestSchema,
    responses: {
      200: GenericSuccessResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  getSystemInfo: {
    method: 'GET',
    path: '/api/system-info',
    query: z.object({
      // Preferred display language, as a short locale code such as en or et.
      locale: z.string().optional(),
    }),
    responses: {
      200: SystemInfoResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  discoverDevices: {
    method: 'GET',
    path: '/api/device/discover',
    responses: {
      200: DiscoverDevicesResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  addDevice: {
    method: 'POST',
    path: '/api/device/add',
    body: AddDeviceRequestSchema,
    responses: {
      200: AddDeviceResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  removeDevice: {
    method: 'POST',
    path: '/api/device/remove',
    body: DeviceRequestBaseSchema,
    responses: {
      200: RemoveDeviceResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  tryVirtualDevice: {
    method: 'POST',
    path: '/api/device/virtual',
    body: z.union([
      z.object({ kind: z.literal('string').optional(), led_count: VirtualDeviceLedCountSchema.optional() }).strict(),
      z.object({ kind: z.literal('curtain') }).strict(),
    ]),
    responses: {
      200: AddDeviceResponseSchema,
      500: ErrorResponseSchema,
    },
  },
  reconnectDevice: {
    method: 'POST',
    path: '/api/device/reconnect',
    body: DeviceRequestBaseSchema,
    responses: {
      200: ReconnectDeviceResponseSchema,
      500: ErrorResponseSchema,
    },
  },
});
