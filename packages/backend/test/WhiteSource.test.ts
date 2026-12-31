import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ParameterGroup } from '@sparkly/common';
import { DeviceHelper } from '../src/DeviceHelper';
import { EffectWrapper, WhiteSource } from '../src/EffectWrapper';
import { hslColorValue } from '../src/ParameterTypes';
import { LedType } from '../src/color/Color8bit';
import { BLACK, RED, WHITE } from '../src/color/ColorFloat';
import { BLACK_HSL_COLOR, RED_HSL_COLOR, WHITE_HSL_COLOR } from '../src/color/Hsl';
import { DeviceRenderContext } from '../src/deviceClient/DeviceRenderContext';
import { VirtualDeviceDriver } from '../src/deviceClient/VirtualDeviceDriver';
import { effects } from '../src/effects/EffectLibrary';
import { StaticAlternatingColorEffect } from '../src/effects/library/Effects1D';
import { PaletteType } from '../src/effects/util/Palette';
import { launchEffectAsMovie, launchLiveEffect } from '../src/render/EffectLauncher';
import type { FrameBuffer, RecordedMovie } from '../src/render/FrameOutputStream';
import { createBufferedMovieTarget } from '../src/render/MovieTarget';

test('White source is available for neutral effects on RGBW devices, regardless of layout', async (t) => {
  const driver = new VirtualDeviceDriver(2);
  const profile = await driver.gestalt();
  t.mock.method(driver, 'gestalt', async () => ({ ...profile, led_profile: LedType.RGBW }));
  const device = new DeviceHelper('rgbw-string', driver, 'RGBW string');
  const effect = new StaticAlternatingColorEffect();
  const wrapper = new EffectWrapper('alternating', effect, { custom: 'Alternating' });
  device.setCurrentEffect(wrapper);
  const parameters = await device.getParameters();
  const whiteSourceId = 'effect.' + wrapper.getWhiteSourceParameterId();
  const whiteSourceValue = () => parameters.list().find(({ id }) => id === whiteSourceId)?.value;
  const whiteSourceInLayout = () =>
    device
      .getParameterLayouts()
      [ParameterGroup.EFFECT]?.some((entry) => 'parameter' in entry && entry.parameter === whiteSourceId);
  assert.equal(device.supportsParameter(whiteSourceId), false);
  assert.equal(whiteSourceInLayout(), false);

  const neutralColors = [hslColorValue(BLACK_HSL_COLOR), hslColorValue({ ...WHITE_HSL_COLOR, lightness: 0.5 })];
  parameters.setValue('effect.custom.colors', neutralColors);
  assert.equal(device.supportsParameter(whiteSourceId), true);
  assert.equal(whiteSourceInLayout(), true);
  assert.equal(whiteSourceValue(), WhiteSource.Rgb);
  parameters.setValue('device.gamma', 2);

  const context = new DeviceRenderContext(device, wrapper, { frameDelayMs: 1, speedMultiplier: 1 });
  const signal = new AbortController().signal;
  const preview: FrameBuffer = { base64_encoded: null, phase: null };
  const frames: number[][] = [];
  async function renderLiveFrame() {
    await launchLiveEffect(
      context,
      preview,
      signal,
      {
        async writeValues(values) {
          frames.push(values);
        },
      },
      { staticHoldMs: 1, sequenceDurationMs: 1 }
    );
    return frames.pop();
  }

  assert.deepEqual(await renderLiveFrame(), [0, 0, 0, 0, 0, 64, 64, 64]);
  parameters.setValue(whiteSourceId, WhiteSource.WhiteLed);
  parameters.setValue('device.temperature', 1);
  const whiteFrame = [0, 0, 0, 0, 64, 0, 0, 0];
  assert.deepEqual(await renderLiveFrame(), whiteFrame);
  assert.deepEqual(Buffer.from(preview.base64_encoded!, 'base64'), Buffer.from([0, 0, 0, 64, 64, 64]));

  let movie: RecordedMovie | undefined;
  await launchEffectAsMovie(
    context,
    createBufferedMovieTarget(async (request) => {
      movie = request.movie;
    }),
    signal,
    1
  );
  assert.deepEqual(movie?.data, Buffer.from(whiteFrame));

  parameters.setValue('effect.custom.colors', [hslColorValue(RED_HSL_COLOR), hslColorValue(WHITE_HSL_COLOR)]);
  assert.equal(device.supportsParameter(whiteSourceId), false);
  const colorFrame = await renderLiveFrame();
  assert.equal(colorFrame?.[0], 0);
  assert.equal(colorFrame?.[1], 255);
  assert.equal(colorFrame?.[4], 0);
  parameters.setValue('effect.custom.colors', neutralColors);
  assert.equal(whiteSourceValue(), WhiteSource.WhiteLed);

  const rgbDevice = new DeviceHelper('rgb-string', new VirtualDeviceDriver(2), 'RGB string');
  rgbDevice.setCurrentEffect(wrapper);
  await rgbDevice.getParameters();
  assert.equal(rgbDevice.supportsParameter(whiteSourceId), false);
  assert.deepEqual(context.floatTo8bitColor([WHITE], LedType.RGB), [{ red8: 255, green8: 230, blue8: 128 }]);
  assert.equal(
    context.floatTo8bitColor([BLACK, WHITE, RED], LedType.RGBW).some((color) => 'white8' in color),
    false
  );
});

test('Effects classify fixed white output and the active palette independently of rendered frames', () => {
  assert.equal(effects.rainbow.supportsWhiteSource(LedType.RGBW), false);
  const flicker = effects.twinkle.clone('white-twinkle', 'White twinkle');
  flicker.getEffectParameters().setValue('custom.twinkle_probability', 0);
  assert.equal(flicker.supportsWhiteSource(LedType.RGBW), true);

  const effect = effects.fade_rainbow.clone('neutral-fade', 'Neutral fade');
  const parameters = effect.getEffectParameters();
  parameters.setValue('custom.palette.colors', [hslColorValue(WHITE_HSL_COLOR), hslColorValue(BLACK_HSL_COLOR)]);
  assert.equal(effect.supportsWhiteSource(LedType.RGBW), false);
  parameters.setValue('custom.palette.type', PaletteType.Multiple);
  assert.equal(effect.supportsWhiteSource(LedType.RGBW), true);
});

test('Both snow effects expose the RGBW white source only for neutral snow colors', () => {
  for (const effect of [effects.grid_snow, effects.graph_snow]) {
    const snow = effect.clone(effect.id, 'Snow');
    const parameters = snow.getEffectParameters();
    assert.equal(snow.supportsWhiteSource(LedType.RGBW), true);
    parameters.setValue('custom.color', hslColorValue(RED_HSL_COLOR));
    assert.equal(snow.supportsWhiteSource(LedType.RGBW), false);
    parameters.setValue('custom.color', hslColorValue({ ...WHITE_HSL_COLOR, lightness: 0.5 }));
    assert.equal(snow.supportsWhiteSource(LedType.RGBW), true);
  }
});
