import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VirtualDeviceLayoutSettingsSchema } from '@sparkly/common';
import { DeviceHelper } from '../src/DeviceHelper';
import { EffectWrapper } from '../src/EffectWrapper';
import { LedType } from '../src/color/Color8bit';
import { DeviceRenderContext } from '../src/deviceClient/DeviceRenderContext';
import { VirtualDeviceDriver } from '../src/deviceClient/VirtualDeviceDriver';
import { DEFAULT_VIRTUAL_DEVICE_LAYOUT } from '../src/deviceClient/VirtualDeviceLayout';
import { effects } from '../src/effects/EffectLibrary';
import { GraphDegreeEffect } from '../src/effects/library/GraphDegreeEffect';
import { GraphSnowEffect } from '../src/effects/library/snow/GraphSnowEffect';
import { GraphWormEffect } from '../src/effects/library/GraphWormEffect';
import { launchEffectAsMovie, launchLiveEffect } from '../src/render/EffectLauncher';
import { getFallingLayoutGraph } from '../src/render/FallingLedGraph';
import type { FrameBuffer, RecordedMovie } from '../src/render/FrameOutputStream';
import { getLayoutGraph } from '../src/render/LedGraph';

test('Falling graph uses downhill connections within 45 degrees and three nearest-neighbor distances', () => {
  const graph = getFallingLayoutGraph({
    coordinates: [
      { x: 0, y: 0 },
      { x: 0, y: -2 },
      { x: 1, y: -1 },
      { x: 0, y: -1 },
      { x: -1, y: -1 },
      { x: 0, y: -3 },
      { x: 1, y: -0.1 },
      { x: 0.1, y: 0 },
    ],
  });

  const outgoing = graph.edges.filter(({ from }) => from === 0);
  assert.deepEqual(
    outgoing.map(({ to }) => to),
    [3, 2, 4]
  );
  assert.deepEqual(
    outgoing.map(({ distance }) => distance),
    [1, Math.SQRT2, Math.SQRT2]
  );

  const atDistanceLimit = getFallingLayoutGraph({
    coordinates: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: -3 },
      { x: 1, y: -3 },
    ],
  });
  assert.deepEqual(atDistanceLimit.edges, []);
});

test('Falling graph removes a shortcut through a nearby LED only when both steps are valid', () => {
  const cases = [
    { middle: { x: 0.18, y: -1 }, expected: ['0-1', '1-2'] },
    { middle: { x: 0.2, y: -1 }, expected: ['0-1', '1-2'] },
    { middle: { x: 0.22, y: -1 }, expected: ['0-2', '0-1', '1-2'] },
    { middle: { x: 0.15, y: -0.05 }, expected: ['0-2', '1-2'] },
    { middle: { x: 0.15, y: -1.95 }, expected: ['0-2', '0-1'] },
  ];

  for (const { middle, expected } of cases) {
    const graph = getFallingLayoutGraph({ coordinates: [{ x: 0, y: 0 }, middle, { x: 0, y: -2 }] });
    assert.deepEqual(
      graph.edges.map(({ from, to }) => `${from}-${to}`),
      expected
    );
  }
});

test('Falling graph starts at every LED with outgoing edges and no incoming edges', () => {
  const graph = getFallingLayoutGraph({
    coordinates: [
      { x: 0, y: 3 },
      { x: 3, y: 1 },
      { x: 0, y: 2 },
      { x: 3, y: 0 },
      { x: 0, y: 1 },
      { x: 5, y: 1 },
      { x: 0, y: 3 },
    ],
  });

  assert.deepEqual(graph.startIndices, [0, 1, 6]);
  assert(!graph.edges.some(({ distance }) => distance === 0));
});

test('Falling graph follows a rotated virtual layout and preserves its measured edge lengths', () => {
  const driver = new VirtualDeviceDriver(150, { ...DEFAULT_VIRTUAL_DEVICE_LAYOUT, mode: 'christmas-tree-example' });
  const initial = driver.getVirtualLayout();
  const initialGraph = getFallingLayoutGraph(initial.device);
  const rotated = driver.setVirtualLayout(
    { settings: { ...DEFAULT_VIRTUAL_DEVICE_LAYOUT, mode: 'christmas-tree-example', rotation: 90 } },
    () => {}
  );
  const rotatedGraph = getFallingLayoutGraph(rotated.device);

  assert.strictEqual(getFallingLayoutGraph(initial.device), initialGraph);
  assert.notDeepEqual(rotatedGraph.startIndices, initialGraph.startIndices);
  assert(rotatedGraph.edges.length > 0);
  for (const { from, to, distance } of rotatedGraph.edges) {
    const a = rotated.device.coordinates[from];
    const b = rotated.device.coordinates[to];
    assert(a.y > b.y);
    assert(Math.abs(a.x - b.x) <= (a.y - b.y) * (1 + 16 * Number.EPSILON));
    assert.equal(distance, Math.hypot(a.x - b.x, a.y - b.y));
    const originalA = initial.device.coordinates[from];
    const originalB = initial.device.coordinates[to];
    const originalDistance = Math.hypot(originalA.x - originalB.x, originalA.y - originalB.y);
    assert(Math.abs(distance - originalDistance) < 1e-12);
  }
});

test('Portrait ratios keep the right-angle spiral inside its frame before and after rotation', () => {
  const driver = new VirtualDeviceDriver(150);
  const cases = [
    { aspectRatio: '9:16', width: 9, height: 16 },
    { aspectRatio: '3:4', width: 3, height: 4 },
    { aspectRatio: '1:2', width: 1, height: 2 },
  ];
  for (const { aspectRatio, width, height } of cases) {
    for (const rotation of [0, 90] as const) {
      const settings = VirtualDeviceLayoutSettingsSchema.parse({
        ...DEFAULT_VIRTUAL_DEVICE_LAYOUT,
        aspect_ratio: aspectRatio,
        mode: 'right-angle-spiral',
        rotation,
      });
      const { preview } = driver.setVirtualLayout({ settings }, () => {});
      assert.equal(preview.aspect_ratio, rotation === 0 ? width / height : height / width);
      assert.equal(preview.coordinates.length, 150);
      assert(preview.coordinates.every(({ x, y }) => x >= 0 && x <= 1 && y >= 0 && y <= 1));
      assert.deepEqual(preview.coordinates[149], { id: 149, x: 0.5, y: 0.5 });
    }
  }
});

test('Graph Snow takes the first free edge, uses its distance, and fades once the starts are full', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const graph = getFallingLayoutGraph({
    coordinates: [
      { x: 0, y: 0 },
      { x: 0, y: -1 },
      { x: 1.2, y: -1.6 },
      { x: 6, y: -2 },
    ],
  });
  const effect = new GraphSnowEffect();
  effect.parameters.setValue('spawn_chance', 100);
  effect.parameters.setValue('max_weight', 100);
  effect.parameters.setValue('min_weight', 100);
  const logic = effect.createLogic();
  let previousTime = 0;
  function sample(time: number): number[] {
    const frame = logic.renderGlobal(
      {
        pixelCount: graph.points.length,
        led_type: LedType.RGB,
        graphStartIndices: graph.startIndices,
        graphMedianEdgeDistance: graph.medianEdgeDistance,
        total_time_ms: null,
        time_ms: time,
        delta_time_ms: time - previousTime,
      },
      graph.points
    );
    previousTime = time;
    return frame.map(({ red }) => red);
  }

  assert.deepEqual(sample(100), [1, 0, 0, 0]);
  assert.deepEqual(sample(150), [0.5, 0.5, 0, 0]);
  effect.parameters.setValue('movement', 'stepped');
  assert.deepEqual(sample(150), [1, 0, 0, 0]);
  assert.deepEqual(sample(200), [1, 1, 0, 0]);
  effect.parameters.setValue('movement', 'smooth');
  assert.deepEqual(sample(250), [0.75, 1, 0.25, 0]);
  assert.deepEqual(sample(400), [1, 1, 1, 0]);
  assert.deepEqual(sample(1400), [0.5, 0.5, 0.5, 0]);
  assert.equal(logic.cycleJustCompleted, false);
  assert.deepEqual(sample(2400), [0, 0, 0, 0]);
  assert.equal(logic.cycleJustCompleted, true);
  effect.parameters.setValue('min_weight', 25);
  assert.deepEqual(sample(2500), [0.7, 0, 0, 0]);
  assert.equal(logic.cycleJustCompleted, false);
  assert.deepEqual(sample(2550), [0.35, 0.35, 0, 0]);
  effect.parameters.setValue('spawn_chance', 0);
  assert.deepEqual(sample(2600), [0, 0.25, 0, 0]);
});

test('Graph Snow renders a complete movie cycle using the virtual tree falling graph', async (t) => {
  t.mock.method(Math, 'random', () => 0);
  const driver = new VirtualDeviceDriver(150, { ...DEFAULT_VIRTUAL_DEVICE_LAYOUT, mode: 'christmas-tree-example' });
  const device = new DeviceHelper('virtual-strip', driver, 'Christmas tree');
  const wrapper = effects.graph_snow;
  const context = new DeviceRenderContext(device, wrapper, { frameDelayMs: 50, speedMultiplier: 1 });
  await device.requireEffectSupport(wrapper.effect);
  const graph = getFallingLayoutGraph(driver.getVirtualLayout().device);
  const geometry = await context.getGeometry(context.getPixelLayout(150));
  assert.strictEqual(geometry.points, graph.points);
  assert.deepEqual(geometry.graphStartIndices, graph.startIndices);
  assert.deepEqual(geometry.graphEdges, graph.edges);

  let movie: RecordedMovie | undefined;
  await launchEffectAsMovie(
    context,
    {
      async install(request) {
        movie = request.movie;
      },
    },
    new AbortController().signal,
    1000
  );
  assert(movie);
  assert(movie.frameCount > 40 && movie.frameCount < 6000);
  assert(movie.data.some((value) => value > 0));
  assert(movie.data.subarray(-150 * 3).every((value) => value === 0));
});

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
