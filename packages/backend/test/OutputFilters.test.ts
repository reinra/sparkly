import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConnectionStatus, DeviceHelper } from '../src/DeviceHelper';
import { devices } from '../src/DeviceList';
import { DeviceService } from '../src/DeviceService';
import { VirtualDeviceDriver } from '../src/deviceClient/VirtualDeviceDriver';

test('Preview filters preserve the source frame, phase, and sequence order', async (t) => {
  const driver = new VirtualDeviceDriver(2);
  const id = 'output-filters-test';
  const device = new DeviceHelper(id, driver, 'Output filters test');
  device.connectionStatus = ConnectionStatus.ONLINE;
  devices[id] = device;
  t.after(() => {
    delete devices[id];
  });

  const service = new DeviceService();
  assert.deepEqual(service.getBuffer(id), { base64_encoded: null, phase: null });

  const source = [255, 0, 0, 0, 255, 0];
  const encoded = (values: number[]) => Buffer.from(values).toString('base64');
  device.buffer.base64_encoded = encoded(source);
  device.buffer.phase = 0.25;
  const parameters = await device.getParameters();
  await device.setMode('rt');
  await driver.sendLedValues(source);

  parameters.setValue('device.brightness', 50);
  assert.equal(service.getBuffer(id).base64_encoded, encoded([128, 0, 0, 0, 128, 0]));

  parameters.setValue('device.saturation', 0);
  parameters.setValue('device.reverseSequencePreview', true);
  const filtered = encoded([27, 27, 27, 91, 91, 91]);
  const reversed = encoded([91, 91, 91, 27, 27, 27]);
  assert.deepEqual(service.getBuffer(id), { base64_encoded: filtered, phase: 0.25 });
  assert.equal(service.getVirtualOutput(id).base64_encoded, filtered);
  assert.equal(service.getVirtualOutput(id).sequence_reversed, true);
  assert.equal(service.getVirtualOutput(id).phase, 0.25);
  assert.equal(service.getVirtualOutput(id, true).base64_encoded, reversed);
  assert.deepEqual(service.getBuffer(id, true), {
    base64_encoded: reversed,
    phase: 0.25,
  });
  assert.equal(device.buffer.base64_encoded, encoded(source));

  parameters.setValue('device.brightness', 100);
  parameters.setValue('device.saturation', 100);
  assert.equal(service.getBuffer(id).base64_encoded, encoded(source));
  assert.equal(service.getVirtualOutput(id).base64_encoded, encoded(source));

  await device.setMode('off');
  assert.equal(service.getVirtualOutput(id).phase, null);
});
