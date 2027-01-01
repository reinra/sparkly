import type { TypedHandlers } from './TypedHandler';
import { backendApiContract, resolveLocale } from '@sparkly/common';
import { deviceService } from './DeviceService';
import { isMovieTaskActive } from './MovieTaskTracker';
import type { ParameterValue } from './EffectParameters';

/**
 * Controller layer. Receives HTTP requests, validates required params,
 * delegates to DeviceService, and returns TS-Rest-style responses.
 *
 * Does NOT trust input data types — validated by typed handler middleware.
 */
export const apiController: TypedHandlers<typeof backendApiContract> = {
  hello: (_req, res) => {
    res.json({ message: 'Hello from Sparkly Backend!' });
  },

  getSystemInfo: (req, res) => {
    const locale = resolveLocale(req.query.locale);
    res.set('Content-Language', locale).json(deviceService.getSystemInfo(locale));
  },

  getInfo: async (req, res) => {
    const locale = resolveLocale(req.query.locale);
    res.set('Content-Language', locale).json(await deviceService.getInfo(req.query.device_id, locale));
  },

  debugDevice: async (req, res) => {
    const locale = resolveLocale(req.query.locale);
    const sections = await deviceService.debugDevice(req.query.device_id, locale);
    res.set('Content-Language', locale).json({ sections });
  },

  debugEffects: (req, res) => {
    const locale = resolveLocale(req.query.locale);
    res.set('Content-Language', locale).json(deviceService.getDebugEffects(locale));
  },

  setMode: async (req, res) => {
    await deviceService.setMode(req.body.device_id, req.body.mode);
    res.json({ success: true, mode: req.body.mode });
  },

  setBrightness: async (req, res) => {
    await deviceService.setBrightness(req.body.device_id, req.body.brightness);
    res.json({ success: true });
  },

  setPlayback: async (req, res) => {
    await deviceService.setPlayback(req.body.device_id, req.body.enabled);
    res.json({ success: true });
  },
  setPower: async (req, res) => {
    await deviceService.setPower(req.body.device_id, req.body.enabled);
    res.json({ success: true });
  },

  setDeviceControl: async (req, res) => {
    await deviceService.setDeviceControl(req.body.device_id, req.body.enabled);
    res.json({ success: true });
  },

  chooseEffect: async (req, res) => {
    await deviceService.chooseEffect(req.body.device_id, req.body.effect_id);
    res.json({ success: true });
  },

  getBuffer: async (req, res) => {
    const buffer = deviceService.getBuffer(req.query.device_id, req.query.view === 'sequence');
    res.json(buffer);
  },

  getDevicePreview: (req, res) => {
    const output = deviceService.getDevicePreview(
      req.query.device_id,
      req.query.view === 'sequence',
      req.query.led_order === 'wiring'
    );
    res.set('Cache-Control', 'no-store').json(output);
  },

  getDevicePreviewDevices: (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ devices: deviceService.getDevicePreviewDevices() });
  },

  getDevicePreviewLayout: async (req, res) => {
    const layout = await deviceService.getDevicePreviewLayout(req.query.device_id);
    res.set('Cache-Control', 'no-store').json({ layout });
  },

  refreshDevicePreviewLayout: async (req, res) => {
    const layout = await deviceService.refreshDevicePreviewLayout(req.body.device_id);
    if (!layout) {
      res.status(400).json({ error: 'Layout refresh is available only for physical devices with 2D mapping.' });
      return;
    }
    res.set('Cache-Control', 'no-store').json({ layout });
  },

  getVirtualOutput: (req, res) => {
    const output = deviceService.getVirtualOutput(req.query.device_id, req.query.view === 'sequence');
    res.set('Cache-Control', 'no-store').json(output);
  },

  getVirtualLayout: (req, res) => {
    const layout = deviceService.getVirtualLayout(req.query.device_id);
    res.set('Cache-Control', 'no-store').json(layout);
  },

  setVirtualLayout: (req, res) => {
    const { device_id, ...update } = req.body;
    res.json(deviceService.setVirtualLayout(device_id, update));
  },

  getLedMapping: async (req, res) => {
    const ledMapping = await deviceService.getLedMapping(req.query.device_id);
    res.json(ledMapping);
  },

  getSavedEffects: async (req, res) => {
    res.json(await deviceService.getSavedEffects(req.query.device_id));
  },

  playSavedEffect: async (req, res) => {
    res.json(await deviceService.playSavedEffect(req.body.device_id, req.body.unique_id));
  },

  deleteSavedEffects: async (req, res) => {
    const { device_id, unique_ids, target } = req.body;
    res.json(await deviceService.deleteSavedEffects(device_id, unique_ids, target));
  },

  getMovieOptions: async (req, res) => {
    res.json(await deviceService.getMovieOptions(req.query.device_id, req.query.effect_id));
  },

  sendMovie: async (req, res) => {
    // Fire-and-forget: starts the task in the background and returns immediately
    const { device_id, effect_id, ...settings } = req.body;
    await deviceService.sendMovie(device_id, effect_id, settings);
    res.json({ success: true });
  },

  startMovieRecording: async (req, res) => {
    const { device_id, effect_id, fps } = req.body;
    res.json(await deviceService.startMovieRecording(device_id, effect_id, fps));
  },

  getMovieRecording: async (req, res) => {
    res.json(deviceService.getMovieRecording(req.query.device_id, req.query.recording_id));
  },

  discardMovieRecording: async (req, res) => {
    deviceService.discardMovieRecording(req.body.device_id, req.body.recording_id);
    res.json({ success: true });
  },

  getMovieStatus: async (req, res) => {
    const locale = resolveLocale(req.query.locale);
    const task = deviceService.getMovieStatus(req.query.device_id, locale);
    const active = task ? isMovieTaskActive(req.query.device_id) : false;
    res.set('Content-Language', locale).json({ active, task });
  },

  setParameters: async (req, res) => {
    await deviceService.setParameters(
      req.body.device_id,
      req.body.parameters as { id: string; value: ParameterValue }[]
    );
    res.json({ success: true });
  },

  cloneEffect: async (req, res) => {
    const result = deviceService.cloneEffect(req.body.effect_id, resolveLocale(req.body.locale));
    res.json(result);
  },

  deleteEffect: async (req, res) => {
    deviceService.deleteEffect(req.body.effect_id);
    res.json({ success: true });
  },

  renameEffect: async (req, res) => {
    const result = deviceService.renameEffect(req.body.effect_id, req.body.name);
    res.json(result);
  },

  resetEffect: async (req, res) => {
    await deviceService.resetEffect(req.body.effect_id);
    res.json({ success: true });
  },

  discoverDevices: async (_req, res) => {
    const result = await deviceService.discoverDevices();
    res.json(result);
  },

  addDevice: async (req, res) => {
    const result = await deviceService.addDevice(req.body.ip);
    res.json(result);
  },

  tryVirtualDevice: async (req, res) => {
    const kind = req.body.kind ?? 'string';
    const ledCount = 'led_count' in req.body ? req.body.led_count : undefined;
    res.json(await deviceService.tryVirtualDevice(kind, ledCount));
  },

  removeDevice: (req, res) => {
    const result = deviceService.removeDevice(req.body.device_id);
    res.json(result);
  },

  reconnectDevice: async (req, res) => {
    const result = await deviceService.reconnectDevice(req.body.device_id);
    res.json(result);
  },
};
