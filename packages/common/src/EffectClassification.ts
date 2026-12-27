/**
 * Lets users choose whether the pattern holds still, cycles, restarts on an event, or keeps going.
 *
 * @remarks
 * The backend's `AnimationMode` describes which timing inputs the renderer supplies. It provides these defaults:
 *
 * - `Static` supplies no time or phase and defaults to `EffectTime.Static`.
 * - `Loop` supplies a repeating phase and defaults to `EffectTime.Cyclic`.
 * - `Sequence` supplies elapsed time and frame delta. It defaults to `EffectTime.Ongoing`, or to
 *   `EffectTime.Restarting` when the effect declares `hasCycleReset`.
 *
 * An explicit `timeBehavior` takes precedence. Give an effect this override when its visible behavior differs
 * from the default, such as a `Sequence` that computes a fixed-duration cycle from the layout.
 */
export enum EffectTime {
  /** Shows a still pattern. It can generate a different pattern the next time it is started. */
  Static = 'static',
  /** Follows a regular rhythm. Each cycle has the same duration at fixed settings, but its content can vary. */
  Cyclic = 'cyclic',
  /** Returns to its starting state when an event occurs, such as a surface filling up. Cycle duration can vary. */
  Restarting = 'restarting',
  /** Keeps changing without a built-in cycle or a return to the starting state. */
  Ongoing = 'ongoing',
}

/** Lets users choose between coloring the whole display together, following a line, and using an area. */
export enum EffectSpace {
  /** Shows one color across the whole display at a time. That color can change over time. */
  Uniform = 'uniform',
  /** Makes a pattern along one line or axis, including on an area device. Uses pixel order or a single coordinate. */
  String = 'string',
  /** Uses how LEDs are arranged across an area. Can use positions, rows and columns, or neighbor connections. */
  Area = 'area',
}

/** Lets users find area effects that work with the spatial structure they want to use. */
export enum EffectAreaLayout {
  /** Places the pattern by where LEDs sit across the area. Uses their horizontal and vertical coordinates. */
  XY = 'xy',
  /** Makes patterns across or along hanging LED strings. The same row can sit at different heights on different strings. */
  Curtain = 'curtain',
  /** Builds or moves the pattern through neighboring LEDs. Uses connections and their lengths. */
  Graph = 'graph',
}

/** Lets users distinguish a pattern spread across space from one tied to individual LED positions or groups. */
export enum EffectContinuity {
  /** Shows a pattern such as a smooth gradient. The pattern is defined even between LED positions. */
  Continuous = 'continuous',
  /** Shows individual elements, such as dots, tied to specific pixels or groups. */
  Discrete = 'discrete',
  /** Repeats a sequence of colors across pixels or groups at regular spatial intervals. */
  Alternating = 'alternating',
  /** Shows both kinds of elements, such as a smooth gradient with individual sparkles over it. */
  Mixed = 'mixed',
}

/** Lets users choose between reproducible output and variation from random choices. */
export enum EffectRandomness {
  /** Produces the same result when started again with the same settings, layout, and timing. */
  Deterministic = 'deterministic',
  /** Can produce a different result with the same settings. A random starting color alone qualifies. */
  Random = 'random',
}

/** Lets users find effects for display or for checking an installation. */
export enum EffectPurpose {
  /** Intended for display as a lighting effect. */
  Decorative = 'decorative',
  /** Intended to check LEDs, colors, wiring order, or mapping. */
  Test = 'test',
}

/**
 * Describes what users can expect from an effect with its current settings and how they can find it in the catalog.
 * Presets of the same effect can behave differently, and editing a setting can change the classification.
 *
 * The backend resolves these values for display and filtering. Device compatibility is checked separately.
 */
export interface EffectClassification {
  /** Whether the user sees a still pattern, a regular rhythm, an event-driven restart, or ongoing motion. */
  time: EffectTime;
  /** Whether the user sees one shared color, a pattern along a line, or a pattern across an area. */
  space: EffectSpace;
  /** What kind of area pattern the user can expect. Required for Area and null otherwise. */
  areaLayout: EffectAreaLayout | null;
  /** How the pattern is distributed across space. Applies to String and Area and is null for Uniform. */
  continuity: EffectContinuity | null;
  /** Whether the user can see different output under the same conditions because of a random choice. */
  randomness: EffectRandomness;
  /** Intended use. Test effects can have any time behavior, space, or randomness. */
  purpose: EffectPurpose;
  /** True when earlier frames can affect the current one. Each render run keeps its own state. */
  stateful: boolean;
  /**
   * True when export can use an effect-defined cycle boundary. A Sequence effect exposes this through
   * `hasCycleReset` and signals completion through `cycleJustCompleted`. The duration can be fixed or variable.
   */
  cycleReset: boolean;
  /** True when users can control several LEDs as one pixel through the LEDs per pixel setting. */
  pixelGrouping: boolean;
  /** True when users may see this effect during automatic rotation on a compatible device. */
  autoRotate: boolean;
}
