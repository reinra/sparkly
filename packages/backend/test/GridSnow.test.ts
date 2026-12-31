import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EffectContinuity, EffectTime } from '@sparkly/common';
import { DeviceHelper } from '../src/DeviceHelper';
import { EffectWrapper } from '../src/EffectWrapper';
import { hslColorValue } from '../src/ParameterTypes';
import { LedType } from '../src/color/Color8bit';
import { BLACK, RED } from '../src/color/ColorFloat';
import { BLUE_HSL_COLOR, GREEN_HSL_COLOR, RED_HSL_COLOR, WHITE_HSL_COLOR } from '../src/color/Hsl';
import { DeviceRenderContext } from '../src/deviceClient/DeviceRenderContext';
import { getMovieRenderOptions } from '../src/deviceClient/MovieRenderSettings';
import { VirtualDeviceDriver } from '../src/deviceClient/VirtualDeviceDriver';
import { DEFAULT_VIRTUAL_DEVICE_LAYOUT } from '../src/deviceClient/VirtualDeviceLayout';
import { classifyEffect } from '../src/effects/EffectClassifier';
import { effects, resetEffect } from '../src/effects/EffectLibrary';
import { GraphSnowEffect } from '../src/effects/library/snow/GraphSnowEffect';
import { GridSnowEffect } from '../src/effects/library/snow/GridSnowEffect';
import { getFiniteEffectTiming } from '../src/render/Renderer';

function createSnowColumn(rows: number) {
  const effect = new GridSnowEffect();
  const logic = effect.createLogic();
  const points = Array.from({ length: rows }, (_, row) => ({ index: row, column: 0, row }));
  effect.parameters.setValue('spawn_chance', 100);
  effect.parameters.setValue('min_weight', 100);
  effect.parameters.setValue('max_weight', 100);
  let timeMs = 0;
  function render(deltaMs: number) {
    timeMs += deltaMs;
    return logic.renderGlobal(
      {
        pixelCount: points.length,
        led_type: LedType.RGB,
        total_time_ms: null,
        time_ms: timeMs,
        delta_time_ms: deltaMs,
      },
      points
    );
  }
  return { effect, render, sample: (deltaMs: number) => render(deltaMs).map(({ red }) => red) };
}

test('Grid Snow switches between fading and stepping without restarting a falling flake', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const { effect, sample } = createSnowColumn(3);

  assert.equal(effect.spatialContinuity, EffectContinuity.Mixed);
  assert.deepEqual(sample(100), [1, 0, 0]);
  effect.parameters.setValue('spawn_chance', 0);
  assert.deepEqual(sample(125), [0.5, 0.5, 0]);

  effect.parameters.setValue('movement', 'stepped');
  assert.equal(effect.spatialContinuity, EffectContinuity.Discrete);
  assert.deepEqual(sample(0), [1, 0, 0]);
  assert.deepEqual(sample(125), [0, 1, 0]);

  effect.parameters.setValue('movement', 'smooth');
  assert.deepEqual(sample(125), [0, 0.5, 0.5]);
});

for (const movement of ['smooth', 'stepped']) {
  test(`Grid Snow lights every row in ${movement} mode even when frames are late`, (t) => {
    t.mock.method(Math, 'random', () => 0.999);
    const rows = 6;
    const { effect, sample } = createSnowColumn(rows);
    effect.parameters.setValue('movement', movement);

    assert.deepEqual(sample(100), [1, 0, 0, 0, 0, 0]);
    effect.parameters.setValue('spawn_chance', 0);
    const visibleRows = new Set([0]);
    for (let frame = 0; frame < 8; frame++) {
      sample(400).forEach((brightness, row) => {
        if (brightness >= 0.5) visibleRows.add(row);
      });
    }

    assert.deepEqual([...visibleRows], [0, 1, 2, 3, 4, 5]);
  });
}

test('Endless Grid Snow passes through the bottom LED and leaves no settled snow', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const { effect, sample } = createSnowColumn(3);
  effect.parameters.setValue('snowfall_mode', 'endless');

  assert.deepEqual(sample(100), [1, 0, 0]);
  effect.parameters.setValue('spawn_chance', 0);
  assert.deepEqual(sample(125), [0.5, 0.5, 0]);
  assert.deepEqual(sample(125), [0, 1, 0]);
  assert.deepEqual(sample(125), [0, 0.5, 0.5]);
  assert.deepEqual(sample(125), [0, 0, 1]);
  assert.deepEqual(sample(125), [0, 0, 0.5]);
  assert.deepEqual(sample(125), [0, 0, 0]);
  effect.parameters.setValue('spawn_chance', 100);
  assert(sample(100)[0] > 0);
});

test('Grid Snow paints a dimming trail behind a flake and lets it follow the flake off the curtain', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const { effect, sample } = createSnowColumn(4);
  effect.parameters.setValue('snowfall_mode', 'endless');
  effect.parameters.setValue('movement', 'stepped');
  effect.parameters.setValue('trail_length', 2);

  assert.deepEqual(sample(100), [1, 0, 0, 0]);
  effect.parameters.setValue('spawn_chance', 0);
  sample(125);
  assert.deepEqual(sample(125), [0.6, 1, 0, 0]);
  sample(125);
  assert.deepEqual(sample(125), [0.3, 0.6, 1, 0]);
  sample(125);
  assert.deepEqual(sample(125), [0, 0.3, 0.6, 1]);
  sample(125);
  assert.deepEqual(sample(125), [0, 0, 0.3, 0.6]);
  sample(125);
  assert.deepEqual(sample(125), [0, 0, 0, 0.3]);
  sample(125);
  assert.deepEqual(sample(125), [0, 0, 0, 0]);
});

test('Grid Snow uses the selected color for falling flakes and for the pile as it fades', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const { effect, render } = createSnowColumn(2);
  effect.parameters.setValue('color', hslColorValue(RED_HSL_COLOR));
  assert.deepEqual(render(100), [RED, BLACK]);
  effect.parameters.setValue('spawn_chance', 0);
  assert.deepEqual(render(125), [
    { ...RED, red: 0.5 },
    { ...RED, red: 0.5 },
  ]);
  assert.deepEqual(render(125), [BLACK, RED]);
  effect.parameters.setValue('spawn_chance', 100);
  render(50);
  assert.deepEqual(render(100), [RED, RED]);
  assert.deepEqual(render(1000), [
    { ...RED, red: 0.5 },
    { ...RED, red: 0.5 },
  ]);
});

for (const effect of [new GridSnowEffect(), new GraphSnowEffect()]) {
  test(`${effect.effectId} uses the snowfall mode to set the movie length`, async () => {
    const curtain = effect.pointType === '2D-grid';
    const driver = new VirtualDeviceDriver(
      150,
      { ...DEFAULT_VIRTUAL_DEVICE_LAYOUT, mode: 'christmas-tree-example' },
      curtain ? 'curtain' : 'string'
    );
    const device = new DeviceHelper('virtual', driver, 'Virtual device');
    const wrapper = new EffectWrapper(effect.effectId, effect, { custom: 'Snow' });
    await device.requireEffectSupport(effect);

    assert.equal(classifyEffect(wrapper).time, EffectTime.Restarting);
    assert.equal((await getMovieRenderOptions(device, wrapper)).length, 'untilCycleEnds');
    wrapper.getEffectParameters().setValue('custom.snowfall_mode', 'endless');
    const renderEffect = wrapper.clone(wrapper.id, 'Snow');
    wrapper.getEffectParameters().setValue('custom.snowfall_mode', 'accumulate');

    assert.equal(classifyEffect(renderEffect).time, EffectTime.Ongoing);
    assert.deepEqual((await getMovieRenderOptions(device, renderEffect)).length, {
      seconds: { min: 1, max: 600, value: 30 },
    });
    const renderContext = new DeviceRenderContext(device, renderEffect, { frameDelayMs: 100, speedMultiplier: 1 });
    const timing = getFiniteEffectTiming(renderContext, await device.getLedCount(), 2000);
    assert.equal(timing.stopOnCycleEnd, false);
    assert.equal(timing.frameCount, 20);
  });
}

test('Both snowfall layouts list endless snow, piling snow, rain and Matrix with their own defaults', () => {
  for (const prefix of ['grid_snow', 'graph_snow']) {
    for (const [suffix, mode, color, trailLength] of [
      ['', 'endless', WHITE_HSL_COLOR, 0],
      ['_pile', 'accumulate', WHITE_HSL_COLOR, 0],
      ['_rain', 'endless', BLUE_HSL_COLOR, 0],
      ['_matrix', 'endless', GREEN_HSL_COLOR, 5],
    ] as const) {
      const id = prefix + suffix;
      const effect = effects[id];
      assert.equal(effect.effect.effectClassId, prefix);
      assert.equal(effect.canDelete, false);
      assert.equal(effect.getCurrentSpeedMultiplier(), 0.5);
      effect.getEffectParameters().setValue('custom.trail_length', 10);
      effect.getEffectParameters().setValue('wrapper.speed', 2);
      const reset = resetEffect(id);
      const parameters = reset.getEffectParameters().list();
      const snowMode = parameters.find(({ id }) => id === 'custom.snowfall_mode');
      const snowColor = parameters.find(({ id }) => id === 'custom.color');
      const trail = parameters.find(({ id }) => id === 'custom.trail_length');
      assert.equal(snowMode?.value, mode);
      assert.deepEqual(snowColor?.value, hslColorValue(color));
      assert.equal(trail?.value, trailLength);
      assert(trail?.isDefault());
      assert.equal(reset.getCurrentSpeedMultiplier(), 0.5);
      assert.equal(classifyEffect(reset).time, mode === 'endless' ? EffectTime.Ongoing : EffectTime.Restarting);
    }
  }
});
