import { randomUUID } from 'node:crypto';
import type { Locale } from '@sparkly/common';
import { createMetadataTranslator } from '../i18n/Metadata';
import { EffectWrapper } from '../EffectWrapper';
import { type AnyEffect } from './Effect';
import {
  MeteorEffect,
  PingPongEffect,
  RainbowGradientEffect,
  RotatingColorGradientEffect,
  StaticSingleColorEffect,
  StaticColorGradientEffect,
  TestPerLedEffect,
  TwinkleEffect,
  AlternatingColorFadingEffect,
  StaticCustomColorGradientEffect,
  TestAllLedsFlash,
  StaticAlternatingColorEffect,
  TestRgbPickerEffect,
  TestColorPickerEffect,
} from './library/Effects1D';
import { WaveEffect } from './library/WaveEffect';
import { ChangeColorEffect } from './library/ChangeColorEffect';
import { SingleColorRainEffect, MultiColorRainEffect } from './library/RainEffect';
import { BlocksEffect } from './library/BlocksEffect';
import { RandomDotsClearEffect } from './library/RandomDotsClearEffect';
import { RandomDotsLoopEffect } from './library/RandomDotsLoopEffect';
import { RandomDotsStaticEffect } from './library/RandomDotsStaticEffect';
import {
  CloudsEffect,
  ContinuousPlasmaEffect,
  ContinuousSlime,
  PlasmaEffect,
  PulseScanner,
  RainbowGradientEffect2D,
  Slime,
} from './library/Effects2D';
import { GravityFountainEffect } from './library/GravityFountainEffect';
import { GraphDegreeEffect } from './library/GraphDegreeEffect';
import { GraphWormEffect } from './library/GraphWormEffect';
import { GridAlternatingColumnsEffect } from './library/GridAlternatingColumnsEffect';
import { GridBouncingBallEffect } from './library/GridBouncingBallEffect';
import { GridColumnScanEffect, GridRowScanEffect } from './library/GridScanEffect';
import { GridFrameEffect } from './library/GridFrameEffect';
import { GraphSnowEffect } from './library/snow/GraphSnowEffect';
import { GridSnowEffect } from './library/snow/GridSnowEffect';
import { StarsEffect } from './library/StarsEffect';

const effects: Record<string, EffectWrapper> = {};

/** Maps effectClassId → constructor, used to reconstruct cloned effects from persisted state. */
const effectClassRegistry = new Map<string, new () => AnyEffect>();

function register<T extends AnyEffect>(EffectClass: new () => T): void {
  const template = new EffectClass();

  // Validate effectClassId uniqueness
  const classId = template.effectClassId;
  if (!classId) {
    throw new Error(`Effect ${EffectClass.name} must define a non-empty effectClassId`);
  }
  if (effectClassRegistry.has(classId)) {
    throw new Error(
      `Duplicate effectClassId '${classId}' in ${EffectClass.name} — effectClassId must be unique across all effect classes`
    );
  }
  effectClassRegistry.set(classId, EffectClass as new () => AnyEffect);

  const presets = template.getPresets?.();

  if (presets && presets.length > 0) {
    // Preset-based: one library entry per preset
    for (const preset of presets) {
      const effect = new EffectClass();
      const wrapper = new EffectWrapper(preset.id, effect, { key: preset.nameKey });
      const params = wrapper.getEffectParameters();
      for (const [paramId, value] of preset.config.entries()) {
        params.setValue(paramId, value);
      }
      // Re-capture defaults so preset values are treated as the baseline
      params.snapshotDefaults();
      effects[preset.id] = wrapper;
    }
  } else if (template.effectId && template.effectNameKey) {
    // Single entry: use the effect's own id + name
    effects[template.effectId] = new EffectWrapper(template.effectId, template, { key: template.effectNameKey });
  } else {
    throw new Error(`Effect ${EffectClass.name} must provide either getPresets() or effectId + effectNameKey`);
  }
}

register(BlocksEffect);
register(StarsEffect);
register(AlternatingColorFadingEffect);
register(RandomDotsClearEffect);
register(RandomDotsLoopEffect);
register(RandomDotsStaticEffect);
register(MeteorEffect);
register(SingleColorRainEffect);
register(MultiColorRainEffect);
register(TwinkleEffect);
register(WaveEffect);
register(PingPongEffect);
register(RainbowGradientEffect2D);
register(PulseScanner);
register(Slime);
register(ContinuousSlime);
register(CloudsEffect);
register(PlasmaEffect);
register(ContinuousPlasmaEffect);
register(GravityFountainEffect);
register(GridBouncingBallEffect);
register(GridSnowEffect);
register(GraphSnowEffect);
register(GraphWormEffect);

// Simple effects
register(RainbowGradientEffect);
register(RotatingColorGradientEffect);

// Simple same color effects
register(ChangeColorEffect);

// Static effects
register(StaticSingleColorEffect);
register(StaticAlternatingColorEffect);
register(StaticColorGradientEffect);
register(StaticCustomColorGradientEffect);
register(GridAlternatingColumnsEffect);
register(GraphDegreeEffect);

// Test effects
register(TestPerLedEffect);
register(GridRowScanEffect);
register(GridColumnScanEffect);
register(GridFrameEffect);
register(TestAllLedsFlash);
register(TestRgbPickerEffect);
register(TestColorPickerEffect);

/** The initial registration order of built-in effects, captured once at module load. */
const defaultEffectOrder: readonly string[] = Object.freeze(Object.keys(effects));

export function getDefaultEffectOrder(): readonly string[] {
  return defaultEffectOrder;
}

export function selectNextAutoRotateEffect(
  currentEffect: EffectWrapper | null,
  supportsEffect: (effect: AnyEffect) => boolean
): EffectWrapper | undefined {
  const eligible = Object.values(effects).filter(({ effect }) => !effect.skipInAutoRotate && supportsEffect(effect));
  if (eligible.length === 0) return undefined;
  const currentIndex = eligible.findIndex(({ id }) => id === currentEffect?.id);
  return eligible[(currentIndex + 1) % eligible.length];
}

export function deleteEffect(effectId: string): void {
  const effect = effects[effectId];
  if (!effect) {
    throw new Error(`Effect '${effectId}' not found`);
  }
  if (!effect.canDelete) {
    throw new Error(`Effect '${effectId}' cannot be deleted`);
  }
  delete effects[effectId];
}

export function cloneEffect(sourceId: string, locale: Locale): { id: string; name: string } {
  const source = effects[sourceId];
  if (!source) {
    throw new Error(`Effect '${sourceId}' not found`);
  }

  const newId = randomUUID();
  const newName = createMetadataTranslator(locale)('effects.clone', { name: source.getName(locale) });
  const cloned = source.clone(newId, newName);

  // Insert cloned effect right after the source in the ordered record
  const entries = Object.entries(effects);
  for (const key of Object.keys(effects)) {
    delete effects[key];
  }
  for (const [id, wrapper] of entries) {
    effects[id] = wrapper;
    if (id === sourceId) {
      effects[newId] = cloned;
    }
  }

  return { id: newId, name: newName };
}

/**
 * Create a fresh EffectWrapper for the given effect ID, reconstructing it from code defaults.
 * - Library effects (preset-based or single-entry): fully reconstructed from code, identical to startup.
 * - User/cloned effects (canDelete, no matching preset/effectId): wrapper params reset to defaults,
 *   but the Effect's own parameters are preserved from the previous instance since there is
 *   no code-defined default for them.
 */
function createFreshWrapper(existing: EffectWrapper): EffectWrapper {
  const EffectClass = existing.effect.constructor as new () => AnyEffect;
  const freshEffect = new EffectClass();
  const name = existing.getNameSource();
  const presets = freshEffect.getPresets?.();

  if (presets && presets.length > 0) {
    const preset = presets.find((p) => p.id === existing.id);
    if (preset) {
      // Preset-based library effect: reconstruct exactly as register() does
      const wrapper = new EffectWrapper(existing.id, freshEffect, name);
      for (const [paramId, value] of preset.config.entries()) {
        wrapper.getEffectParameters().setValue(paramId, value);
      }
      wrapper.getEffectParameters().snapshotDefaults();
      return wrapper;
    }
    // User effect (clone of a preset-based effect): fresh wrapper params,
    // but re-apply the Effect's own params from the previous instance
    const wrapper = new EffectWrapper(existing.id, freshEffect, name, existing.canDelete);
    copyEffectOwnParameters(existing, wrapper);
    return wrapper;
  }

  if (freshEffect.effectId === existing.id) {
    // Single-entry library effect: reconstruct from code
    return new EffectWrapper(existing.id, freshEffect, name);
  }

  // User effect (clone of a single-entry effect): fresh wrapper params,
  // but re-apply the Effect's own params from the previous instance
  const wrapper = new EffectWrapper(existing.id, freshEffect, name, existing.canDelete);
  copyEffectOwnParameters(existing, wrapper);
  return wrapper;
}

/**
 * Replace an effect in the effects record, preserving insertion order.
 */
function replaceEffect(effectId: string, newWrapper: EffectWrapper): void {
  const entries = Object.entries(effects);
  for (const key of Object.keys(effects)) {
    delete effects[key];
  }
  for (const [id, wrapper] of entries) {
    effects[id] = id === effectId ? newWrapper : wrapper;
  }
}

/**
 * Reset an effect to its code-defined defaults by creating a completely fresh instance
 * and replacing the old one in the effects record.
 * Returns the new EffectWrapper so callers can update device references.
 */
export function resetEffect(effectId: string): EffectWrapper {
  const existing = effects[effectId];
  if (!existing) {
    throw new Error(`Effect '${effectId}' not found`);
  }

  const newWrapper = createFreshWrapper(existing);
  replaceEffect(effectId, newWrapper);
  return newWrapper;
}

/**
 * Copy the Effect's own parameters from one wrapper's effect to another.
 * Used for user/cloned effects where there's no code-defined default to reconstruct from.
 */
function copyEffectOwnParameters(source: EffectWrapper, target: EffectWrapper): void {
  const sourceParams = source.effect.parameters;
  const targetParams = target.effect.parameters;
  if (!sourceParams || !targetParams) return;

  for (const param of sourceParams.list()) {
    targetParams.setValue(param.id, param.value);
  }
}

export { effects, effectClassRegistry };
