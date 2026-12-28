import { EffectContinuity } from '@sparkly/common';
import { type RgbFloat, BLACK, WHITE } from '../../color/ColorFloat';
import { AnimationMode, type EffectSequence, PixelPoint2D, EffectLogic, type EffectContextSequence } from '../Effect';
import { createBlackBuffer } from '../util/ArrayUtils';

export class GravityFountainEffect implements EffectSequence<PixelPoint2D> {
  readonly isWhiteOnly = true;
  readonly spatialContinuity = EffectContinuity.Continuous;
  readonly animationMode = AnimationMode.Sequence;
  readonly effectClassId = 'gravity_fountain';
  pointType: '2D' = '2D';
  readonly isStateful: true = true;
  readonly effectId = 'gravity_fountain';
  readonly effectNameKey = 'effects.gravityFountain.name';
  createLogic: () => EffectLogic<AnimationMode.Sequence, PixelPoint2D> = () => new GravityFountainLogic();
}
class GravityFountainLogic implements EffectLogic<AnimationMode.Sequence, PixelPoint2D> {
  private particles: { x: number; y: number; vy: number }[] = [];
  private lastTime = 0;

  renderGlobal(ctx: EffectContextSequence, points: PixelPoint2D[]): RgbFloat[] {
    // Calculate delta time
    const dt = this.lastTime === 0 ? 16 : ctx.time_ms - this.lastTime;
    this.lastTime = ctx.time_ms;
    const dtSec = dt / 1000;
    const gravity = 1.5;

    // 1. Move particles
    this.particles.forEach((p) => {
      p.vy += gravity * dtSec; // Apply gravity to velocity
      p.y += p.vy * dtSec; // Apply velocity to position
    });

    // 2. Spawn new ones at the bottom
    // Use ctx.millis for pseudo-random behavior
    const spawnChance = (Math.sin(ctx.time_ms * 0.01) + 1) * 0.5;
    if (spawnChance > 0.8) {
      const x = (Math.sin(ctx.time_ms * 0.003) + 1) * 0.5;
      this.particles.push({ x, y: 1.0, vy: -1.5 });
    }

    // 3. Cleanup
    this.particles = this.particles.filter((p) => p.y <= 1.1);

    // 4. Render
    const buffer = createBlackBuffer(points.length);
    for (const p of this.particles) {
      // Find the closest LED to the particle's X, Y
      // Use a radius-based blend for better looks
      for (const pt of points) {
        const d = Math.sqrt((pt.x - p.x) ** 2 + (pt.y - p.y) ** 2);
        if (d < 0.05) {
          const intensity = 1 - d / 0.05;
          const color = WHITE;
          // Blend with existing color
          buffer[pt.index] = {
            red: Math.min(1, buffer[pt.index].red + color.red * intensity),
            green: Math.min(1, buffer[pt.index].green + color.green * intensity),
            blue: Math.min(1, buffer[pt.index].blue + color.blue * intensity),
          };
        }
      }
    }
    return buffer;
  }
}
