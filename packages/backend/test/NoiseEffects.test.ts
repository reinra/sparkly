import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EffectTime, Locale } from '@sparkly/common';
import { DeviceHelper } from '../src/DeviceHelper';
import type { EffectWrapper } from '../src/EffectWrapper';
import { DeviceRenderContext } from '../src/deviceClient/DeviceRenderContext';
import { VirtualDeviceDriver } from '../src/deviceClient/VirtualDeviceDriver';
import { DEFAULT_VIRTUAL_CURTAIN_LAYOUT, DEFAULT_VIRTUAL_DEVICE_LAYOUT } from '../src/deviceClient/VirtualDeviceLayout';
import type { EffectContextSequence } from '../src/effects/Effect';
import { classifyEffect, getEffectCycleSeconds } from '../src/effects/EffectClassifier';
import { effects } from '../src/effects/EffectLibrary';
import { launchEffectAsMovie } from '../src/render/EffectLauncher';
import type { RecordedMovie } from '../src/render/FrameOutputStream';
import { createBufferedMovieTarget } from '../src/render/MovieTarget';

for (const { id, continuousId, name } of [
  { id: 'slime', continuousId: 'slime_continuous', name: 'Lima (pidev)' },
  { id: 'plasma', continuousId: 'plasma_continuous', name: 'Plasma (pidev)' },
]) {
  test(`${name} has its own persistent catalog identity and time classification`, () => {
    const looping = effects[id];
    const continuous = effects[continuousId];
    assert.equal(continuous.getName(Locale.Estonian), name);
    assert.equal(classifyEffect(looping).time, EffectTime.Cyclic);
    assert.equal(classifyEffect(continuous).time, EffectTime.Ongoing);
    assert.equal(getEffectCycleSeconds(continuous, 150), undefined);

    const copy = continuous.clone('copy', 'Copy');
    copy.getEffectParameters().setValue('custom.darkAreas', 50);
    copy.getEffectParameters().setValue('custom.hueShift', 0.3);
    assert.equal(classifyEffect(copy).time, EffectTime.Ongoing);
    assert(
      continuous
        .getEffectParameters()
        .list()
        .find(({ id }) => id === 'custom.darkAreas')
        ?.isDefault()
    );
  });

  test(`${name} records a long movie loop while the original still records its fixed cycles`, async () => {
    const looping = effects[id].clone(id, id);
    const continuous = effects[continuousId].clone(continuousId, name);
    let now = 0;
    const driver = new VirtualDeviceDriver(
      150,
      { ...DEFAULT_VIRTUAL_DEVICE_LAYOUT, mode: 'christmas-tree-example' },
      'string',
      DEFAULT_VIRTUAL_CURTAIN_LAYOUT,
      () => now
    );
    const device = new DeviceHelper('virtual', driver, 'Christmas tree');
    const frameDelayMs = 100;
    const clipDurationMs = 12_450;
    const timing = { frameDelayMs, speedMultiplier: 1 };
    looping.getEffectParameters().setValue('wrapper.loopCycles', 2);
    continuous.getEffectParameters().setValue('custom.darkAreas', 50);

    async function recordMovie(wrapper: EffectWrapper) {
      let movie: RecordedMovie | undefined;
      const result = await launchEffectAsMovie(
        new DeviceRenderContext(device, wrapper, timing),
        createBufferedMovieTarget(async (request) => {
          movie = request.movie;
          driver.loadMovie(request);
          await driver.setMode('movie');
        }),
        new AbortController().signal,
        clipDurationMs
      );
      assert(movie);
      assert.equal(result.effectDurationMs, movie.frameCount * frameDelayMs);
      return movie;
    }

    const cycleSeconds = getEffectCycleSeconds(looping, 150);
    assert(cycleSeconds);
    const cycleDurationMs = cycleSeconds * 1000;
    const framesPerCycle = cycleDurationMs / frameDelayMs;
    const repeating = await recordMovie(looping);
    const bytesPerCycle = repeating.data.length / 2;
    assert.equal(repeating.frameCount, 2 * framesPerCycle);
    assert.deepEqual(repeating.data.subarray(0, bytesPerCycle), repeating.data.subarray(bytesPerCycle));

    const ongoing = await recordMovie(continuous);
    const bytesPerFrame = ongoing.data.length / ongoing.frameCount;
    const cycleOffset = framesPerCycle * bytesPerFrame;
    assert.equal(ongoing.frameCount, Math.ceil(clipDurationMs / frameDelayMs));
    assert.notDeepEqual(
      ongoing.data.subarray(0, bytesPerFrame),
      ongoing.data.subarray(cycleOffset, cycleOffset + bytesPerFrame)
    );
    assert.deepEqual(Buffer.from(driver.getOutputBuffer(), 'base64'), ongoing.data.subarray(0, bytesPerFrame));
    now += ongoing.frameCount * frameDelayMs - frameDelayMs;
    assert.deepEqual(Buffer.from(driver.getOutputBuffer(), 'base64'), ongoing.data.subarray(-bytesPerFrame));
    now += frameDelayMs;
    assert.deepEqual(Buffer.from(driver.getOutputBuffer(), 'base64'), ongoing.data.subarray(0, bytesPerFrame));

    const context = new DeviceRenderContext(device, continuous, timing);
    const { points } = await context.getGeometry(context.getPixelLayout(150));
    const sequence: EffectContextSequence = {
      pixelCount: points.length,
      led_type: ongoing.format.led_type,
      total_time_ms: null,
      time_ms: 0,
      delta_time_ms: frameDelayMs,
    };
    const logic = continuous.effect.createLogic();
    assert.notDeepEqual(
      logic.renderGlobal(sequence, points),
      logic.renderGlobal({ ...sequence, time_ms: cycleDurationMs }, points)
    );

    const movieLoopDurationMs = ongoing.frameCount * frameDelayMs;
    const movieContext = {
      ...sequence,
      total_time_ms: clipDurationMs,
      movie_loop_duration_ms: movieLoopDurationMs,
    };
    assert.deepEqual(
      logic.renderGlobal(movieContext, points),
      logic.renderGlobal({ ...movieContext, time_ms: movieLoopDurationMs }, points)
    );
  });
}
