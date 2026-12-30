import { setTimeout as sleepUntilFrame } from 'node:timers/promises';
import { getMovieFrameCount } from '@sparkly/common';
import type { FrameOutputStream } from './FrameOutputStream';
import {
  AnimationMode,
  type EffectContextStatic,
  type EffectContextLoop,
  type EffectContextSequence,
  type EffectLoop,
  type EffectSequence,
} from '../effects/Effect';
import type { RenderContext } from './RenderContext';

const YIELD_FRAME_COUNT = 50;

/** Fallback max duration for cycle-reset effects (5 minutes). */
const MAX_CYCLE_RESET_DURATION_MS = 5 * 60 * 1000;

export interface LiveRotationTiming {
  staticHoldMs: number;
  sequenceDurationMs: number;
}

function getLoopDurationMs(renderCtx: RenderContext, pixelCount: number): number {
  const durationMs = (renderCtx.effect as EffectLoop<any>).getLoopDurationSeconds(pixelCount) * 1000;
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new Error(`Loop effect ${renderCtx.effectName} has invalid loop duration`);
  }
  return durationMs;
}

export function getFiniteEffectTiming(
  renderCtx: RenderContext,
  ledCount: number,
  sequenceDurationMs: number,
  staticHoldMs?: number,
  frameDelayMs = renderCtx.getMinFrameTimeMs()
) {
  const effect = renderCtx.effect;
  const frameTimeMs = frameDelayMs * renderCtx.getCurrentSpeedMultiplier();
  const layout = renderCtx.getPixelLayout(ledCount);
  const loopDurationMs =
    effect.animationMode === AnimationMode.Loop ? getLoopDurationMs(renderCtx, layout.pixelCount) : 0;

  const stopOnCycleEnd =
    effect.animationMode === AnimationMode.Sequence && (effect as EffectSequence<any>).hasCycleReset === true;
  let animationDurationMs = sequenceDurationMs;
  if (effect.animationMode === AnimationMode.Loop) animationDurationMs = loopDurationMs * renderCtx.getLoopCycles();
  if (stopOnCycleEnd) animationDurationMs = MAX_CYCLE_RESET_DURATION_MS;

  // Static movies and paused animations each need one frame.
  let frameCount = 1;
  if (effect.animationMode === AnimationMode.Static && staticHoldMs !== undefined) {
    frameCount = Math.ceil(staticHoldMs / frameDelayMs);
  } else if (effect.animationMode !== AnimationMode.Static && frameTimeMs > 0) {
    frameCount = getMovieFrameCount(animationDurationMs / 1000, 1000 / frameTimeMs);
  }

  return { layout, frameDelayMs, frameTimeMs, loopDurationMs, stopOnCycleEnd, animationDurationMs, frameCount };
}

export class EffectRenderer {
  async renderLive(renderCtx: RenderContext, output: FrameOutputStream, signal: AbortSignal): Promise<void> {
    const effect = renderCtx.effect;
    const numberOfLeds = await renderCtx.getNumberOfLeds();
    const ledProfile = await renderCtx.getLedProfile();
    const logic = effect.createLogic();

    // Reset phase for non-loop effects
    output.setPhase?.(null);

    switch (effect.animationMode) {
      case AnimationMode.Static: {
        // Static effects have no phase/time — re-render each frame so parameter changes take effect
        while (true) {
          signal.throwIfAborted();
          const layout = renderCtx.getPixelLayout(numberOfLeds);
          const { points, ...graph } = await renderCtx.getGeometry(layout);
          const ctx: EffectContextStatic = { pixelCount: layout.pixelCount, led_type: ledProfile, ...graph };
          const ledValues = logic.renderGlobal(ctx as any, points);
          await output.writeFrame(renderCtx.floatTo8bitColor(layout.expand(ledValues), ledProfile));
          await sleep(renderCtx.getMinFrameTimeMs());
        }
        break;
      }

      case AnimationMode.Loop: {
        const firstStartTime = performance.now();
        while (true) {
          signal.throwIfAborted();
          const frameStartTime = performance.now();
          const speed = renderCtx.getCurrentSpeedMultiplier();
          const elapsedTime = (frameStartTime - firstStartTime) * speed;
          const layout = renderCtx.getPixelLayout(numberOfLeds);
          const loopDurationMs = getLoopDurationMs(renderCtx, layout.pixelCount);
          const phase = (elapsedTime % loopDurationMs) / loopDurationMs;
          const { points, ...graph } = await renderCtx.getGeometry(layout);
          const ctx: EffectContextLoop = {
            pixelCount: layout.pixelCount,
            led_type: ledProfile,
            ...graph,
            phase,
          };
          const ledValues = logic.renderGlobal(ctx as any, points);
          output.setPhase?.(phase);
          await output.writeFrame(renderCtx.floatTo8bitColor(layout.expand(ledValues), ledProfile));
          const processingTime = performance.now() - frameStartTime;
          const timeToWait = renderCtx.getMinFrameTimeMs() - processingTime;
          if (timeToWait > 0) {
            await sleep(timeToWait);
          } else {
            await yieldNow();
          }
        }
        break;
      }

      case AnimationMode.Sequence: {
        const firstStartTime = performance.now();
        let lastTime = firstStartTime;
        while (true) {
          signal.throwIfAborted();
          const frameStartTime = performance.now();
          const speed = renderCtx.getCurrentSpeedMultiplier();
          const deltaTimeMs = (frameStartTime - lastTime) * speed;
          const elapsedTime = (frameStartTime - firstStartTime) * speed;
          const layout = renderCtx.getPixelLayout(numberOfLeds);
          const { points, ...graph } = await renderCtx.getGeometry(layout);
          const ctx: EffectContextSequence = {
            pixelCount: layout.pixelCount,
            led_type: ledProfile,
            ...graph,
            total_time_ms: null, // Live rendering runs indefinitely
            time_ms: elapsedTime,
            delta_time_ms: deltaTimeMs,
          };
          const ledValues = logic.renderGlobal(ctx as any, points);
          await output.writeFrame(renderCtx.floatTo8bitColor(layout.expand(ledValues), ledProfile));
          const processingTime = performance.now() - frameStartTime;
          const timeToWait = renderCtx.getMinFrameTimeMs() - processingTime;
          if (timeToWait > 0) {
            await sleep(timeToWait);
          } else {
            await yieldNow();
          }
          lastTime = frameStartTime;
        }
        break;
      }
    }
  }

  async renderFinite(
    renderCtx: RenderContext,
    output: FrameOutputStream,
    signal: AbortSignal,
    timing: ReturnType<typeof getFiniteEffectTiming>,
    paced: boolean,
    beforeFrame?: (frameNumber: number) => void
  ): Promise<void> {
    const effect = renderCtx.effect;
    const ledProfile = await renderCtx.getLedProfile();
    const movieGeometry = paced ? undefined : await renderCtx.getGeometry(timing.layout);
    const logic = effect.createLogic();
    const { frameDelayMs, frameTimeMs, loopDurationMs, stopOnCycleEnd, animationDurationMs, frameCount } = timing;
    const movieLoopDurationMs = !paced && !stopOnCycleEnd && frameTimeMs > 0 ? frameCount * frameTimeMs : undefined;
    output.setPhase?.(null);
    let playbackStartMs = 0;

    for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
      signal.throwIfAborted();
      beforeFrame?.(frameIndex + 1);
      const timeMs = frameIndex * frameTimeMs;
      const layout = paced ? renderCtx.getPixelLayout(timing.layout.ledCount) : timing.layout;
      const { points, ...graph } = movieGeometry ?? (await renderCtx.getGeometry(layout));
      const base = { pixelCount: layout.pixelCount, led_type: ledProfile, ...graph };
      let ctx: EffectContextStatic | EffectContextLoop | EffectContextSequence = base;
      if (effect.animationMode === AnimationMode.Loop) {
        const phase = (timeMs % loopDurationMs) / loopDurationMs;
        ctx = { ...base, phase };
        output.setPhase?.(phase);
      } else if (effect.animationMode === AnimationMode.Sequence) {
        ctx = {
          ...base,
          total_time_ms: stopOnCycleEnd ? null : animationDurationMs,
          movie_loop_duration_ms: movieLoopDurationMs,
          time_ms: timeMs,
          delta_time_ms: frameTimeMs,
        };
      }

      signal.throwIfAborted();
      const ledValues = logic.renderGlobal(ctx as any, points);
      await output.writeFrame(renderCtx.floatTo8bitColor(layout.expand(ledValues), ledProfile));
      const cycleFinished = stopOnCycleEnd && logic.cycleJustCompleted;
      if (paced) {
        if (frameIndex === 0) playbackStartMs = performance.now();
        const waitMs = playbackStartMs + (frameIndex + 1) * frameDelayMs - performance.now();
        if (waitMs > 0) await sleepUntilFrame(Math.ceil(waitMs), undefined, { signal });
        else await yieldNow();
      } else if (!cycleFinished && frameIndex % YIELD_FRAME_COUNT === 0) {
        await yieldNow();
      }
      if (cycleFinished) break;
    }
  }
}

async function sleep(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
async function yieldNow() {
  await new Promise((resolve) => setImmediate(resolve));
}
