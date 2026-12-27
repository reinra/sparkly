import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DeviceHelper } from '../src/DeviceHelper';
import { EffectWrapper } from '../src/EffectWrapper';
import { LedType } from '../src/color/Color8bit';
import { DeviceRenderContext } from '../src/deviceClient/DeviceRenderContext';
import { VirtualDeviceDriver } from '../src/deviceClient/VirtualDeviceDriver';
import { DEFAULT_VIRTUAL_DEVICE_LAYOUT } from '../src/deviceClient/VirtualDeviceLayout';
import { GraphDegreeEffect } from '../src/effects/library/GraphDegreeEffect';
import { GraphWormEffect } from '../src/effects/library/GraphWormEffect';
import { launchLiveEffect } from '../src/render/EffectLauncher';
import type { FrameBuffer } from '../src/render/FrameOutputStream';
import { getLayoutGraph } from '../src/render/LedGraph';

test('Graph Degree preserves mapped LED positions in live output and preview with device mirroring enabled', async () => {
  const driver = new VirtualDeviceDriver(150, { ...DEFAULT_VIRTUAL_DEVICE_LAYOUT, mode: 'christmas-tree-example' });
  const device = new DeviceHelper('virtual-strip', driver, 'Christmas tree');
  const effect = new GraphDegreeEffect();
  const wrapper = new EffectWrapper(effect.effectId, effect, { key: effect.effectNameKey });
  const context = new DeviceRenderContext(device, wrapper, { frameDelayMs: 1, speedMultiplier: 1 });
  const parameters = await device.getParameters();

  async function renderFrame() {
    const preview: FrameBuffer = { base64_encoded: null, phase: null };
    const frames: number[][] = [];
    await launchLiveEffect(
      context,
      preview,
      new AbortController().signal,
      {
        async writeValues(values) {
          frames.push(values);
        },
      },
      { staticHoldMs: 1, sequenceDurationMs: 1 }
    );
    assert.equal(frames.length, 1);
    assert(preview.base64_encoded);
    return { live: frames[0], preview: [...Buffer.from(preview.base64_encoded, 'base64')] };
  }

  const baseline = await renderFrame();
  const reversed = Array.from({ length: 150 }, (_, index) => baseline.live.slice(index * 3, index * 3 + 3));
  assert.notDeepEqual(baseline.live, reversed.reverse().flat(), 'The fixture must distinguish mirrored output');
  assert.deepEqual(baseline.preview, baseline.live);
  parameters.setValue('device.mirror', true);
  assert.deepEqual(await renderFrame(), baseline);
});

test('Graph Worm staggers retry times when two dead ends lead to the same junction', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const graph = getLayoutGraph({
    coordinates: [
      { x: 0, y: 1 },
      { x: -1, y: 0 },
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ],
  });
  const effect = new GraphWormEffect();
  effect.parameters.setValue('worm_count', 2);
  effect.parameters.setValue('collision', 'bounce');
  const logic = effect.createLogic();
  const colors = effect.colors.slice(0, 2).map((parameter) => parameter.color.asRgb());

  const heads = [0, 125, 250, 375, 500].map((time, index) => {
    const frame = logic.renderGlobal(
      {
        pixelCount: graph.points.length,
        led_type: LedType.RGB,
        graphStartIndex: graph.startIndex,
        graphMedianEdgeDistance: graph.medianEdgeDistance,
        total_time_ms: null,
        time_ms: time,
        delta_time_ms: index === 0 ? 0 : 125,
      },
      graph.points
    );
    return colors.map(({ red, green, blue }) =>
      frame.findIndex((pixel) => pixel.red === red && pixel.green === green && pixel.blue === blue)
    );
  });

  assert.deepEqual(heads, [
    [0, 3],
    [0, 3],
    [0, 3],
    [2, 3],
    [1, 2],
  ]);
});
