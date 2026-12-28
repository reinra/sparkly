import type { EffectClassification } from '@sparkly/common';
import type { LedType } from '../color/Color8bit';
import type { RgbFloat } from '../color/ColorFloat';
import type { EffectParameterLayoutEntry, EffectParameterView, ParameterValue } from '../EffectParameters';
import type { EffectNameKey } from './EffectName';

/** Selects the timing inputs the renderer supplies to an effect. */
export enum AnimationMode {
  /** Renders without time or phase. */
  Static = 'static',
  /** Receives a phase that wraps at the effect's loop duration. */
  Loop = 'loop',
  /** Receives elapsed time and the time since the previous frame. */
  Sequence = 'sequence',
}

export type EffectContextGeneric<T extends AnimationMode> = T extends AnimationMode.Static
  ? EffectContextStatic
  : T extends AnimationMode.Loop
    ? EffectContextLoop
    : T extends AnimationMode.Sequence
      ? EffectContextSequence
      : never;

export interface EffectGraphGeometry {
  /** Index of the topmost graph point, with ties resolved from left to right. */
  readonly graphStartIndex?: number;
  /** Source indices for a falling graph, with at least one outgoing edge and no incoming edges. */
  readonly graphStartIndices?: readonly number[];
  readonly graphEdges?: readonly GraphEdge[];
  /** Median positive edge length, or zero when there are no positive lengths. */
  readonly graphMedianEdgeDistance?: number;
}

export interface EffectContextBase extends EffectGraphGeometry {
  // 1. CHANGING LESS
  // Integer, total number of virtual pixels in the effect buffer
  readonly pixelCount: number;
  // LedType of the LED buffer
  readonly led_type: LedType;
}

export interface EffectContextStatic extends EffectContextBase {}

export interface EffectContextLoop extends EffectContextBase {
  // 2. CONSTANTLY CHANGING
  // Float [0.0, 1.0) representing the progress through the effect in a loop
  readonly phase: number;
}

export interface EffectContextSequence extends EffectContextBase {
  // 1. CHANGING LESS
  // Integer, total duration of the effect sequence in milliseconds, provided by the user/renderer.
  // The effect can use this information to seamlessly loop.
  // If null, the effect run indefinitely.
  readonly total_time_ms: number | null;

  /** Scaled duration of a recorded movie, including the final frame's display time. */
  readonly movie_loop_duration_ms?: number;

  // 2. CONSTANTLY CHANGING
  // Integer, scaled time since the effect started in milliseconds
  readonly time_ms: number;
  // Integer, scaled time since the last renderGlobal() call in milliseconds
  readonly delta_time_ms: number;
}

export interface PixelPoint1D {
  // Integer, index in the virtual pixel buffer
  readonly index: number;
  // Float, distance from the start of the strip normalized to [0.0, 1.0]
  readonly distance: number;
}

export interface PixelPoint2D {
  // Integer, index in the virtual pixel buffer
  readonly index: number;
  // Float, X coordinate of the LED normalized to [0.0, 1.0]
  readonly x: number;
  // Float, Y coordinate of the LED normalized to [0.0, 1.0]
  readonly y: number;
}

export interface PixelPoint2DGrid {
  readonly index: number;
  readonly column: number;
  readonly row: number;
}

export interface PixelPointGraph {
  readonly index: number;
  readonly neighbors: GraphNeighbor[];
}

export interface GraphNeighbor {
  readonly index: number;
  /** Edge length in the layout’s shared X/Y units. */
  readonly distance: number;
}

export interface GraphEdge {
  readonly from: number;
  readonly to: number;
  /** Euclidean length in the layout’s shared X/Y units. */
  readonly distance: number;
}

export type PixelPoint = PixelPoint1D | PixelPoint2D | PixelPoint2DGrid | PixelPointGraph;

export type PixelPointType = '1D' | '2D' | '2D-grid' | 'graph';

export enum GraphVariant {
  /** Directed graph with edges pointing down within the allowed cone. */
  Falling = 'falling',
}

export type EffectUnion<P extends PixelPoint> = EffectStatic<P> | EffectLoop<P> | EffectSequence<P>;

/** Any effect regardless of animation mode or point type. */
export type AnyEffect = Effect<AnimationMode, PixelPoint>;

export interface Effect<A extends AnimationMode, P extends PixelPoint> {
  readonly animationMode: A;
  // Runtime type identifier for the generic parameter
  readonly pointType: PixelPointType;
  /** Graph variant to render. Graph effects default to the undirected graph. */
  readonly graphVariant?: GraphVariant;
  // Every pixel has the same color within each frame.
  readonly isSpatiallyUniform?: boolean;
  // Set to false when the effect should render at the device's full resolution.
  readonly supportsPixelGrouping?: boolean;
  // If true, the effect maintains internal state across frames (and should also not be reused concurrently between devices)
  readonly isStateful: boolean;

  // Stable unique identifier for the effect class (used for persistence; must not change when renaming classes)
  readonly effectClassId: string;

  /** Override the visible time behavior when the defaults documented on EffectTime differ from the actual output. */
  readonly timeBehavior?: EffectClassification['time'];
  /** Set for continuous, alternating, or mixed patterns. Other nonuniform patterns default to discrete. */
  readonly spatialContinuity?: NonNullable<EffectClassification['continuity']>;
  /** True when randomness can affect output, including at initialization. Use a getter if settings control this. */
  readonly usesRandomness?: boolean;
  /** True when the current settings limit output to neutral shades, including black. Use a getter for editable colors. */
  readonly isWhiteOnly?: boolean;
  /** Set to Test for diagnostic effects. Defaults to Decorative. */
  readonly purpose?: EffectClassification['purpose'];

  // Allow to change certain parameters of the effect at runtime (e.g. colors, etc.)
  readonly parameters?: EffectParameterView;
  readonly parameterLayout?: readonly EffectParameterLayoutEntry[];

  // Self-identification: either effectId + effectNameKey or getPresets() is required at registration.
  readonly effectId?: string;
  readonly effectNameKey?: EffectNameKey;
  getPresets?(): EffectPreset[];

  // If true, this effect is excluded from auto-rotate cycling
  readonly skipInAutoRotate?: boolean;

  // Factory function to create a new instance of the effect logic, for stateless effects this can just return 'this'
  createLogic: () => EffectLogic<A, P>;
}

export interface EffectStatic<P extends PixelPoint> extends Effect<AnimationMode.Static, P> {
  readonly animationMode: AnimationMode.Static;
}

export interface EffectLoop<P extends PixelPoint> extends Effect<AnimationMode.Loop, P> {
  readonly animationMode: AnimationMode.Loop;
  getLoopDurationSeconds(pixelCount: number): number;
}

export interface EffectSequence<P extends PixelPoint> extends Effect<AnimationMode.Sequence, P> {
  readonly animationMode: AnimationMode.Sequence;
  /** True when the effect signals its own cycle boundary through cycleJustCompleted, at fixed or variable intervals. */
  readonly hasCycleReset?: boolean;
}

export interface EffectLogic<A extends AnimationMode, P extends PixelPoint> {
  // Renders the full virtual pixel buffer for the current effect state
  renderGlobal(ctx: EffectContextGeneric<A>, points: P[]): RgbFloat[];
  /** Set to true by the logic when a full cycle has just completed (e.g. flash finished, state reset). */
  cycleJustCompleted?: boolean;
}

export function is1DEffect<A extends AnimationMode>(effect: Effect<A, PixelPoint>): effect is Effect<A, PixelPoint1D> {
  return effect.pointType === '1D';
}
export function is2DEffect<A extends AnimationMode>(effect: Effect<A, PixelPoint>): effect is Effect<A, PixelPoint2D> {
  return effect.pointType === '2D';
}

export interface EffectPreset {
  readonly id: string;
  readonly nameKey: EffectNameKey;
  readonly config: Map<string, ParameterValue>;
}
