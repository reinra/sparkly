import { effects, cloneEffect, deleteEffect, resetEffect, selectNextAutoRotateEffect } from './effects/EffectLibrary';
import { classifyEffect, getEffectCycleSeconds } from './effects/EffectClassifier';
import { markDirty } from './StateManager';
import { TaskExecutor } from './TaskExecutor';
import {
  devices,
  probeAndAddDevice,
  AddDeviceError,
  removeDevice,
  RemoveDeviceError,
  discoverDevices,
  reconnectDevice,
  addVirtualDevice,
  getVirtualDevice,
} from './DeviceList';
import type { EffectWrapper } from './EffectWrapper';
import {
  DEFAULT_LOCALE,
  DeviceErrorCode,
  type AddDeviceResponse,
  type DeviceDebugResponse,
  type DeviceIcon,
  type DeviceInfo,
  type DevicePreviewLayout,
  type DiscoveredDevice,
  type EffectClassification,
  type Locale,
  type MovieTaskProgressResponse,
  type MovieOptionsResponse,
  type RemoveDeviceResponse,
  type SystemInfoResponse,
} from '@sparkly/common';
import { resolveEffectName } from './effects/EffectName';
import { createMetadataTranslator, localizeLayouts, localizeParameter } from './i18n/Metadata';
import { CURTAIN_210, type VirtualDeviceKind, type VirtualLayoutUpdate } from '@sparkly/common/virtual-device';
import {
  launchEffectAsMovie,
  launchRecordedMovie,
  launchLiveEffect,
  type MovieRenderProgress,
} from './render/EffectLauncher';
import { logger, logError } from './logger';
import { DeviceUnreachableError } from './deviceClient/ApiClient';
import { DeviceModeSchema } from './deviceClient/ApiContract';
import { DEVICE_MODES } from './deviceClient/DeviceModes';
import { TwinklyLedType } from './deviceClient/TwinklyLedType';
import {
  createLiveEffectTarget,
  createMovieTarget,
  getMovieLibraryCapacity,
  MovieCapacityError,
  MovieLibraryUploadError,
  MovieSlotsFullError,
  type MovieUploadProgress,
} from './deviceClient/DevicePlayback';
import { DeviceRenderContext } from './deviceClient/DeviceRenderContext';
import {
  DEFAULT_MOVIE_LENGTH_LIMITS,
  getMovieRenderOptions,
  resolveMovieOption,
} from './deviceClient/MovieRenderSettings';
import { MovieRecordings } from './MovieRecordings';
import {
  deleteSavedEffects,
  getSavedEffects,
  playSavedEffect,
  readSelectedMovieName,
} from './deviceClient/SavedEffects';
import type { DeviceLayout } from './deviceClient/DeviceDriver';
import { VirtualDeviceDriver } from './deviceClient/VirtualDeviceDriver';
import { saveVirtualDeviceLayout } from './config';
import { getFallingLayoutGraph } from './render/FallingLedGraph';
import { getLayoutGraph } from './render/LedGraph';
import { getEffectGroup, type DeviceHelper, type LedMapping } from './DeviceHelper';
import {
  AnimationMode,
  type EffectLoop,
  type EffectSequence,
  type PixelPoint,
  type PixelPointType,
} from './effects/Effect';
import type { FrameBuffer } from './render/FrameOutputStream';
import type { LedMapper } from './render/LedMapper';
import { applyOutputFilters } from './render/OutputFilters';
import type { ParameterValue } from './EffectParameters';
import {
  startMovieTask,
  getMovieTaskProgress,
  type MovieTaskProgress,
  updateMovieTask,
  completeMovieTask,
  failMovieTask,
  isMovieTaskActive,
  clearMovieTask,
} from './MovieTaskTracker';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { setTimeout as wait } from 'node:timers/promises';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MOVIE_CANCELLED = { key: 'movieUpload.cancelled', params: {} } as const;

function getMovieTaskError(error: unknown, aborted: boolean): NonNullable<MovieTaskProgress['error']> {
  if (error instanceof MovieLibraryUploadError && error.entryExists) {
    return { key: 'movieUpload.incompleteEntry', params: {} };
  }
  if (aborted) return MOVIE_CANCELLED;
  if (error instanceof MovieSlotsFullError) {
    return { key: 'movieUpload.slotsFull', params: { limit: error.limit } };
  }
  if (error instanceof MovieCapacityError) {
    if (error.availableFrames === 0) return { key: 'movieUpload.memoryFull', params: {} };
    if (error.cutOff) return { key: 'movieUpload.cycleTooLong', params: { available: error.availableFrames } };
    return {
      key: 'movieUpload.capacity',
      params: { required: error.requiredFrames, available: error.availableFrames },
    };
  }
  if (
    error instanceof DeviceUnreachableError ||
    (error instanceof MovieLibraryUploadError && error.cause instanceof DeviceUnreachableError)
  ) {
    return { key: 'movieUpload.deviceUnreachable', params: {} };
  }
  return { key: 'movieUpload.failed', params: {} };
}

function mapRgbFrame(bytes: Buffer, mapLedIndex: (index: number) => number): Buffer {
  const mapped = Buffer.alloc(bytes.length);
  for (let offset = 0; offset < bytes.length; offset += 3) {
    bytes.copy(mapped, mapLedIndex(offset / 3) * 3, offset, offset + 3);
  }
  return mapped;
}

function reverseRgbFrame(bytes: Buffer): Buffer {
  return mapRgbFrame(bytes, (index) => bytes.length / 3 - index - 1);
}

// ── Changelog ─────────────────────────────────────────────────────────

const isDev = process.env.NODE_ENV !== 'production';
let changelogCache: string | undefined;

function loadChangelog(): string | undefined {
  if (!isDev && changelogCache !== undefined) return changelogCache;
  // Try several locations: project root (dev), same dir as executable (dist)
  const candidates = [
    path.resolve(process.cwd(), 'CHANGELOG.md'),
    path.resolve(__dirname, '..', '..', '..', 'CHANGELOG.md'),
    path.resolve(process.execPath, '..', 'CHANGELOG.md'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        changelogCache = fs.readFileSync(filePath, 'utf-8');
        return changelogCache;
      }
    } catch {
      // ignore and try next
    }
  }
  changelogCache = '';
  return undefined;
}

// ── Result types ──────────────────────────────────────────────────────

export interface EffectSummary {
  id: string;
  name: string;
  canDelete: boolean;
  pointType: PixelPointType;
  classification: EffectClassification;
}

const deviceIcons: Partial<Record<number, DeviceIcon>> = {
  [TwinklyLedType.String]: 'string',
  [TwinklyLedType.Curtain]: 'curtain',
  [TwinklyLedType.Festoon]: 'festoon',
};

function getDeviceIcon(ledType: number | undefined): DeviceIcon {
  return ledType === undefined ? 'generic' : (deviceIcons[ledType] ?? 'generic');
}

export interface InfoResult {
  devices: DeviceInfo[];
  effects: EffectSummary[];
}

export interface DebugEffectEntry {
  id: string;
  name: string;
  pointType: PixelPointType;
  animationMode: string;
  isStateful: boolean;
  canDelete: boolean;
  hasCycleReset: boolean;
  duration: number | null;
  parametersCount: number;
}

// ── Errors ────────────────────────────────────────────────────────────

export class DeviceNotFoundError extends Error {
  constructor(deviceId: string) {
    super(`Device with ID ${deviceId} not found`);
    this.name = 'DeviceNotFoundError';
  }
}

export class DeviceOfflineError extends Error {
  constructor(deviceId: string) {
    super(`Device ${deviceId} is currently offline`);
    this.name = 'DeviceOfflineError';
  }
}

export class EffectNotFoundError extends Error {
  constructor(effectId: string) {
    super(`Effect with ID ${effectId} not found`);
    this.name = 'EffectNotFoundError';
  }
}

// ── Service ───────────────────────────────────────────────────────────

/** Business-logic layer. Agnostic of HTTP / TS-Rest. Trusts input types. */
export class DeviceService {
  private taskExecutor = new TaskExecutor();
  private localMovieExecutor = new TaskExecutor();
  private liveTasks = new Map<DeviceHelper, AbortSignal>();
  private autoRotateTimers = new Map<string, ReturnType<typeof setInterval>>();
  private quickUpdates = new WeakSet<DeviceHelper>();
  private selectedMovieNames = new WeakMap<DeviceHelper, { until: number; name: Promise<string | undefined> }>();

  /**
   * Initialize auto-rotate callbacks for all devices.
   * Should be called once at startup after devices are loaded.
   */
  initAutoRotateCallbacks(): void {
    for (const device of Object.values(devices)) {
      this.initAutoRotateForDevice(device);
    }
  }

  private initAutoRotateForDevice(device: DeviceHelper): void {
    device.setAutoRotateCallback((restartLive) => this.updateAutoRotate(device, restartLive));
    this.updateAutoRotate(device, Boolean(device.getMovieLengthRotation()));
  }

  private updateAutoRotate(device: DeviceHelper, restartLive: boolean): void {
    this.stopAutoRotate(device.id);
    if (device.controlReleased) return;
    if (device.isAutoRotateEnabled() && !device.getMovieLengthRotation()) {
      this.startAutoRotate(device, device.getAutoRotateIntervalSeconds());
    }
    if (!restartLive || !this.liveTasks.has(device) || isMovieTaskActive(device.id)) return;
    const effect = device.getCurrentEffect();
    if (effect) this.startLiveEffect(device, effect);
  }

  private startAutoRotate(device: DeviceHelper, intervalSeconds: number): void {
    const deviceId = device.id;
    logger.withMetadata({ deviceId, intervalSeconds }).info('Auto-rotate started');

    const timer = setInterval(() => this.requestAutoRotateAdvance(device), intervalSeconds * 1000);

    this.autoRotateTimers.set(deviceId, timer);
  }

  private stopAutoRotate(deviceId: string): void {
    const timer = this.autoRotateTimers.get(deviceId);
    if (timer) {
      clearInterval(timer);
      this.autoRotateTimers.delete(deviceId);
      logger.withMetadata({ deviceId }).info('Auto-rotate stopped');
    }
  }

  private requestAutoRotateAdvance(device: DeviceHelper): void {
    const deviceId = device.id;
    if (!device.isAutoRotateEnabled() || !this.liveTasks.has(device) || isMovieTaskActive(deviceId)) return;
    try {
      const effect = selectNextAutoRotateEffect(device.getCurrentEffect(), (candidate) =>
        device.supportsEffect(candidate)
      );
      if (!effect) return;
      device.setCurrentEffect(effect);
      this.startLiveEffect(device, effect);
      markDirty();
      logger.withMetadata({ deviceId, effectId: effect.id }).info('Auto-rotate switched effect');
    } catch (error) {
      logError(error).error(`Auto-rotate failed for device ${deviceId}`);
    }
  }

  getDevice(deviceId: string): DeviceHelper {
    const device = devices[deviceId];
    if (!device) {
      throw new DeviceNotFoundError(deviceId);
    }
    return device;
  }

  /** Get device and verify it's online. Throws DeviceOfflineError if not. */
  getOnlineDevice(deviceId: string): DeviceHelper {
    const device = this.getDevice(deviceId);
    if (!device.isOnline()) {
      throw new DeviceOfflineError(deviceId);
    }
    return device;
  }

  getPlayback(device: DeviceHelper): DeviceInfo['playback'] {
    if (device.playbackPaused || device.controlReleased) return 'paused';
    if (!device.isOnline()) return 'idle';
    if (this.liveTasks.has(device)) return 'streaming';
    if (device.driver.appManagesPlayback && device.getMode() === 'movie') return 'movie';
    return 'idle';
  }

  getSystemInfo(locale: Locale = DEFAULT_LOCALE): SystemInfoResponse {
    const translate = createMetadataTranslator(locale);
    return {
      // @ts-ignore – Injected by Bun at build time
      buildDate: typeof BUILD_DATE !== 'undefined' ? BUILD_DATE : process.env.BUILD_DATE || new Date().toISOString(),
      version: process.env.npm_package_version || '1.0.0',
      deviceModes: DEVICE_MODES.map(({ key, titleKey, descriptionKey }) => ({
        key,
        title: translate(titleKey),
        description: translate(descriptionKey),
      })),
      changelog: loadChangelog(),
    };
  }

  async getInfo(deviceId?: string, locale: Locale = DEFAULT_LOCALE): Promise<InfoResult> {
    const translate = createMetadataTranslator(locale);
    const devicesToQuery = deviceId ? (devices[deviceId] ? [devices[deviceId]] : []) : Object.values(devices);

    const deviceList: DeviceInfo[] = [];

    for (const device of devicesToQuery) {
      // For offline devices, return minimal info
      if (!device.isOnline()) {
        deviceList.push({
          id: device.id,
          alias: device.alias,
          deviceIcon: getDeviceIcon(device.ledType),
          ip: device.driver.getIp(),
          capabilities: device.capabilities,
          connectionStatus: device.connectionStatus,
          playback: this.getPlayback(device),
          controlReleased: device.controlReleased,
          effect: null,
          effectCycleSeconds: {},
          parameters: [],
        });
        continue;
      }

      // Periodically refresh state from device to stay in sync with external changes
      try {
        await device.refreshStateFromDeviceIfStale();
      } catch (error) {
        logError(error).error(`Error refreshing state for device ${device.id}`);
      }

      const currentEffect = device.getCurrentEffect();
      const ledCount = await device.getLedCount();
      const selectedMovieName = await this.getSelectedMovieName(device);
      const powerOnMode = device.getMode() === DeviceModeSchema.Values.off ? this.getPowerOnMode(device) : undefined;

      // Compute loop duration for loop effects when LED count is known
      let loopDurationSeconds: number | undefined;
      if (currentEffect && ledCount && currentEffect.effect.animationMode === AnimationMode.Loop) {
        const { pixelCount } = currentEffect.getPixelLayout(ledCount);
        loopDurationSeconds = (currentEffect.effect as EffectLoop<PixelPoint>).getLoopDurationSeconds(pixelCount);
      }

      const effectCycleSeconds: Record<string, number> = Object.create(null);
      if (ledCount) {
        for (const [id, wrapper] of Object.entries(effects)) {
          if (!device.supportsEffect(wrapper.effect)) continue;
          const seconds = getEffectCycleSeconds(wrapper, ledCount);
          if (seconds !== undefined) effectCycleSeconds[id] = seconds;
        }
      }

      deviceList.push({
        id: device.id,
        alias: device.alias,
        deviceIcon: getDeviceIcon(device.ledType),
        ip: device.driver.getIp(),
        capabilities: device.capabilities,
        connectionStatus: device.connectionStatus,
        name: await device.getDeviceName(),
        led_count: ledCount,
        brightness: device.getBrightness(),
        mode: device.getMode(),
        playback: this.getPlayback(device),
        controlReleased: device.controlReleased,
        powerOnMode,
        selectedMovieName,
        effect: currentEffect
          ? {
              id: currentEffect.id,
              name: currentEffect.getName(locale),
              type: currentEffect.effect.effectClassId,
              pointType: currentEffect.effect.pointType,
              animationMode: currentEffect.effect.animationMode as string,
              ...(loopDurationSeconds !== undefined && { loop_duration_seconds: loopDurationSeconds }),
            }
          : null,
        effectCycleSeconds,
        parameters: (await device.getParameters())
          .list()
          .filter((p) => !p.hidden && device.supportsParameter(p.id))
          .map((p) => localizeParameter(p, getEffectGroup(p), translate)),
        parameterLayouts: localizeLayouts(device.getParameterLayouts(), translate),
      });
    }

    logger
      .withMetadata({ devices: deviceList })
      .trace(`getInfo called, returning info for ${deviceList.length} device(s)`);

    return {
      devices: deviceList,
      effects: Object.entries(effects).map(([id, effect]) => ({
        id,
        name: effect.getName(locale),
        canDelete: effect.canDelete,
        pointType: effect.effect.pointType,
        classification: classifyEffect(effect),
      })),
    };
  }

  getDebugEffects(locale: Locale = DEFAULT_LOCALE): { effects: DebugEffectEntry[] } {
    return {
      effects: Object.entries(effects).map(([id, wrapper]) => {
        const effect = wrapper.effect;
        let duration: number | null = null;
        if (effect.animationMode === AnimationMode.Loop) {
          duration = (effect as EffectLoop<PixelPoint>).getLoopDurationSeconds(100);
        }
        const hasCycleReset =
          effect.animationMode === AnimationMode.Sequence && (effect as EffectSequence<any>).hasCycleReset === true;
        const whiteSourceId = wrapper.getWhiteSourceParameterId();
        const parametersCount = wrapper
          .getEffectParameters()
          .list()
          .filter((p) => !p.hidden && (p.id !== whiteSourceId || effect.isWhiteOnly)).length;
        return {
          id,
          name: wrapper.getName(locale),
          pointType: effect.pointType,
          animationMode: effect.animationMode as string,
          isStateful: effect.isStateful,
          canDelete: wrapper.canDelete,
          hasCycleReset,
          duration,
          parametersCount,
        };
      }),
    };
  }

  async debugDevice(deviceId: string, locale: Locale = DEFAULT_LOCALE): Promise<DeviceDebugResponse['sections']> {
    const translate = createMetadataTranslator(locale);
    const device = this.getOnlineDevice(deviceId);
    const debugInfo = await device.getDebugInfo();
    const sections: DeviceDebugResponse['sections'] = debugInfo.map((section) => ({
      title: translate(section.titleKey),
      content: JSON.stringify(section.content, null, 2),
    }));
    const movieNames = new Map<string, string>();
    if (device.driver.listMovies) {
      const title = translate('deviceDebug.storedMovies.label');
      try {
        const result = await device.driver.listMovies();
        if (result === null) {
          sections.push({ title, content: translate('deviceDebug.storedMovies.unsupported') });
        } else {
          const { movies, available_frames, max_capacity, max } = result;
          for (const movie of movies) movieNames.set(movie.unique_id.toLowerCase(), movie.name);
          sections.push({ title, content: { movies, available_frames, max_capacity, max } });
        }
      } catch (error) {
        sections.push({
          title,
          content: error instanceof Error ? error.message : String(error),
        });
      }
    }
    if (device.driver.getPlaylist) {
      const title = translate('deviceDebug.playlist.label');
      try {
        const result = await device.driver.getPlaylist();
        if (result === null) {
          sections.push({ title, content: translate('deviceDebug.playlist.unsupported') });
        } else {
          const entries = result.entries.map((entry) => ({
            ...entry,
            name: movieNames.get(entry.unique_id.toLowerCase()),
          }));
          sections.push({ title, content: { entries } });
        }
      } catch (error) {
        sections.push({ title, content: error instanceof Error ? error.message : String(error) });
      }
    }
    return sections;
  }

  private async getSelectedMovieName(device: DeviceHelper): Promise<string | undefined> {
    const mode = device.getMode();
    if (mode !== DeviceModeSchema.Values.movie && mode !== DeviceModeSchema.Values.off) {
      this.selectedMovieNames.delete(device);
      return;
    }
    if (device.driver instanceof VirtualDeviceDriver) return device.driver.getSelectedMovieName();
    if (!device.capabilities.savedEffects) return;

    const now = Date.now();
    const cached = this.selectedMovieNames.get(device);
    if (cached && cached.until > now) return cached.name;
    const name = readSelectedMovieName(device.driver).catch((error: unknown) => {
      logError(error).debug(`Could not read the selected recording for ${device.id}`);
      return undefined;
    });
    this.selectedMovieNames.set(device, { until: now + 5000, name });
    return name;
  }

  async setMode(deviceId: string, mode: string): Promise<void> {
    const device = this.getOnlineDevice(deviceId);
    this.requireDeviceControl(device);
    const validMode = DeviceModeSchema.parse(mode);
    if (!device.capabilities.modes.includes(validMode)) {
      throw new Error(`Mode ${validMode} is unavailable for this device`);
    }
    this.selectedMovieNames.delete(device);

    if (device.driver.appManagesPlayback) {
      await device.setOutputMode(validMode);
      markDirty();
      return;
    }

    if (validMode !== DeviceModeSchema.Values.rt) {
      this.stopLivePlayback(device);
    }

    await device.setMode(validMode);
  }

  async setPlayback(deviceId: string, enabled: boolean): Promise<void> {
    const device = enabled ? this.getOnlineDevice(deviceId) : this.getDevice(deviceId);
    this.requireDeviceControl(device);
    const paused = !enabled;
    const changed = device.playbackPaused !== paused;
    device.playbackPaused = paused;

    if (!enabled) {
      this.taskExecutor.abortTask(deviceId);
      if (changed) markDirty();
      return;
    }

    const effect = device.getCurrentEffect();
    if (effect && !this.liveTasks.has(device)) {
      await this.startLiveEffect(device, effect, { switchToRealtime: true });
      markDirty();
    } else if (changed) {
      markDirty();
    }
  }

  private requireDeviceControl(device: DeviceHelper): void {
    if (device.controlReleased) throw new Error('Take over control in the devices overview first');
  }

  private async runQuickUpdate(device: DeviceHelper, update: () => Promise<void>): Promise<void> {
    if (this.quickUpdates.has(device) || isMovieTaskActive(device.id)) {
      throw new Error('This device is busy');
    }
    this.quickUpdates.add(device);
    try {
      await update();
    } finally {
      this.quickUpdates.delete(device);
    }
  }

  async setDeviceControl(deviceId: string, enabled: boolean): Promise<void> {
    const device = enabled ? this.getOnlineDevice(deviceId) : this.getDevice(deviceId);
    await this.runQuickUpdate(device, async () => {
      if (device.controlReleased === !enabled) return;
      if (enabled) {
        await device.refreshFromDevice(true);
        device.controlReleased = false;
        this.updateAutoRotate(device, false);
      } else {
        device.controlReleased = true;
        this.stopAutoRotate(deviceId);
        this.stopLivePlayback(device);
      }
      markDirty();
    });
  }

  private getPowerOnMode(device: DeviceHelper) {
    const modes = DeviceModeSchema.Values;
    const effect = device.getCurrentEffect();
    const mode = device.powerRestoreMode ?? (effect ? modes.rt : modes.color);
    if ((mode === modes.rt && !effect) || !device.capabilities.modes.includes(mode)) return undefined;
    return mode;
  }

  async setPower(deviceId: string, enabled: boolean): Promise<void> {
    const device = this.getOnlineDevice(deviceId);
    this.requireDeviceControl(device);
    await this.runQuickUpdate(device, async () => {
      await device.refreshFromDevice(true);
      const mode = device.getMode();
      const modes = DeviceModeSchema.Values;
      if (enabled === (mode !== modes.off)) return;
      if (!enabled) {
        await this.setMode(deviceId, modes.off);
        this.stopLivePlayback(device);
        device.powerRestoreMode = mode;
      } else {
        const effect = device.getCurrentEffect();
        const restoreMode = this.getPowerOnMode(device);
        if (!restoreMode) throw new Error('No output is available to restore');
        await this.setMode(deviceId, restoreMode);
        if (restoreMode === modes.rt && effect) {
          device.playbackPaused = false;
          await this.startLiveEffect(device, effect);
        }
      }
      markDirty();
    });
  }

  restoreLivePlayback(device: DeviceHelper): void {
    const effect = device.getCurrentEffect();
    if (effect && !this.liveTasks.has(device)) this.startLiveEffect(device, effect);
  }

  private stopLivePlayback(device: DeviceHelper): void {
    const wasStreaming = this.liveTasks.has(device);
    this.taskExecutor.abortTask(device.id);
    if (wasStreaming) markDirty();
  }

  async setBrightness(deviceId: string, brightness: number): Promise<void> {
    const device = this.getOnlineDevice(deviceId);
    this.requireDeviceControl(device);
    await this.runQuickUpdate(device, () => device.setBrightness(brightness));
    if (device.driver.appManagesPlayback) markDirty();
  }

  async chooseEffect(deviceId: string, effectId: string | null): Promise<void> {
    const device = this.getOnlineDevice(deviceId);

    if (effectId) {
      const effect = effects[effectId];
      if (!effect) {
        throw new EffectNotFoundError(effectId);
      }

      await device.requireEffectSupport(effect.effect);

      device.setCurrentEffect(effect);
      if (!device.playbackPaused && !device.controlReleased) {
        if (device.driver.appManagesPlayback) this.localMovieExecutor.abortTask(deviceId);
        await this.startLiveEffect(device, effect, { switchToRealtime: true });
      }
    } else {
      device.setCurrentEffect(null);
      this.taskExecutor.abortTask(deviceId);
      if (device.driver.appManagesPlayback && !device.playbackPaused && !device.controlReleased) {
        await device.setMode('off');
      }
    }
    markDirty();
  }

  private startLiveEffect(device: DeviceHelper, effect: EffectWrapper, { switchToRealtime = false } = {}) {
    if (device.playbackPaused || device.controlReleased || !device.isOnline()) return;

    const renderCtx = new DeviceRenderContext(device, effect);
    const rotationTiming = device.getMovieLengthRotation();
    const modeReady =
      switchToRealtime && device.driver.appManagesPlayback && device.getMode() !== 'rt'
        ? device.setMode('rt')
        : undefined;
    const clearLiveTask = (signal: AbortSignal) => {
      if (this.liveTasks.get(device) === signal) this.liveTasks.delete(device);
    };
    const taskSignal = this.taskExecutor.startAndAbortPreviousTask(device.id, {
      run: async (signal) => {
        try {
          if (modeReady) await modeReady;
          await launchLiveEffect(renderCtx, device.buffer, signal, createLiveEffectTarget(device), rotationTiming);
          if (rotationTiming) await this.finishMovieLengthRun(device, effect, signal);
        } finally {
          clearLiveTask(signal);
        }
      },
    });
    this.liveTasks.set(device, taskSignal);
    taskSignal.addEventListener('abort', () => clearLiveTask(taskSignal), { once: true });
    return modeReady;
  }

  private async finishMovieLengthRun(device: DeviceHelper, effect: EffectWrapper, signal: AbortSignal): Promise<void> {
    // A local movie can render alongside live playback. Give it priority if it is ready to install.
    while (!signal.aborted && isMovieTaskActive(device.id)) {
      await wait(250, undefined, { signal });
    }
    if (signal.aborted || !device.isOnline() || device.getCurrentEffect() !== effect) return;
    if (!device.driver.appManagesPlayback && device.getMode() !== 'rt') return;
    if (device.getMovieLengthRotation()) this.requestAutoRotateAdvance(device);
    else this.startLiveEffect(device, effect);
  }

  getBuffer(deviceId: string, sequencePreview = false): FrameBuffer {
    const device = this.getOnlineDevice(deviceId);
    return this.formatPreviewBuffer(device, device.buffer, sequencePreview);
  }

  private formatPreviewBuffer(
    device: DeviceHelper,
    buffer: FrameBuffer,
    sequencePreview: boolean,
    wiringMapper?: LedMapper
  ): FrameBuffer {
    const brightness = device.getBrightness();
    const saturation = device.getSaturation();
    const reverse = sequencePreview && device.isSequencePreviewReversed();
    if (!buffer.base64_encoded || (brightness === 100 && saturation === 100 && !reverse && !wiringMapper)) {
      return buffer;
    }

    const source = Buffer.from(buffer.base64_encoded, 'base64');
    const bytes = wiringMapper ? mapRgbFrame(source, (index) => wiringMapper.mapLedIndex(index)) : source;
    applyOutputFilters(bytes, brightness, saturation);
    return { ...buffer, base64_encoded: (reverse ? reverseRgbFrame(bytes) : bytes).toString('base64') };
  }

  getDevicePreview(deviceId: string, sequencePreview: boolean, useWiringOrder = false) {
    const device = this.getDevice(deviceId);
    const online = device.isOnline();
    const virtualOutput = device.capabilities.virtualOutput;
    const mode = online ? device.getMode() : null;
    const wiringMapper = online && !virtualOutput ? device.getPreviewWiringMapper() : undefined;
    const control = {
      device_name: device.alias,
      online,
      virtual_output: virtualOutput,
      layout_refresh_available: online && !virtualOutput && device.capabilities.mapping,
      sequence_reversed: device.isSequencePreviewReversed(),
      wiring_order_available: Boolean(wiringMapper),
      mode,
      next_mode: null,
    };
    if (online && virtualOutput) return { ...control, ...this.getVirtualOutput(deviceId, sequencePreview) };

    const streaming = mode === 'rt' && !device.playbackPaused && this.liveTasks.has(device);
    return {
      ...control,
      ...(streaming
        ? this.formatPreviewBuffer(device, device.buffer, sequencePreview, useWiringOrder ? wiringMapper : undefined)
        : { base64_encoded: null, phase: null }),
    };
  }

  getDevicePreviewDevices() {
    return Object.values(devices).map(({ id, alias }) => ({ id, alias }));
  }

  getVirtualOutput(deviceId: string, sequencePreview = false) {
    const device = this.getOnlineDevice(deviceId);
    if (!device.driver.getOutputBuffer) throw new DeviceNotFoundError(deviceId);
    const mode = device.getMode();
    const modes = device.driver.supportedModes;
    const nextMode = modes[(modes.indexOf(mode) + 1) % modes.length];
    const frame = device.driver.getOutputBuffer();
    const sequenceReversed = device.isSequencePreviewReversed();
    return {
      device_name: device.alias,
      sequence_reversed: sequenceReversed,
      phase: mode === 'rt' && !device.playbackPaused ? device.buffer.phase : null,
      mode,
      next_mode: nextMode,
      base64_encoded:
        sequencePreview && sequenceReversed ? reverseRgbFrame(Buffer.from(frame, 'base64')).toString('base64') : frame,
    };
  }

  private getVirtualDriver(deviceId: string): VirtualDeviceDriver {
    const { driver } = this.getOnlineDevice(deviceId);
    if (!(driver instanceof VirtualDeviceDriver)) throw new DeviceNotFoundError(deviceId);
    return driver;
  }

  getVirtualLayout(deviceId: string) {
    return this.getVirtualLayoutResponse(this.getVirtualDriver(deviceId).getVirtualLayout());
  }

  async getDevicePreviewLayout(deviceId: string): Promise<DevicePreviewLayout | null> {
    const device = this.getOnlineDevice(deviceId);
    if (device.driver instanceof VirtualDeviceDriver) return this.getVirtualLayout(deviceId);
    if (!device.capabilities.mapping) return null;
    try {
      return await this.getPhysicalPreviewLayout(device, false);
    } catch (error) {
      logError(error).debug(`Could not load preview geometry for ${deviceId}`);
      return null;
    }
  }

  async refreshDevicePreviewLayout(deviceId: string) {
    const device = this.getOnlineDevice(deviceId);
    if (device.capabilities.virtualOutput || !device.capabilities.mapping) return null;
    return this.getPhysicalPreviewLayout(device, true);
  }

  private async getPhysicalPreviewLayout(device: DeviceHelper, refresh: boolean) {
    const { layout, ...geometry } = await device.getPhysicalPreviewGeometry(refresh);
    return { ...geometry, ...this.getPreviewGraphs(layout) };
  }

  setVirtualLayout(deviceId: string, update: VirtualLayoutUpdate) {
    return this.getVirtualLayoutResponse(
      this.getVirtualDriver(deviceId).setVirtualLayout(update, saveVirtualDeviceLayout)
    );
  }

  private getVirtualLayoutResponse({ preview, device }: ReturnType<VirtualDeviceDriver['getVirtualLayout']>) {
    return { ...preview, ...this.getPreviewGraphs(device) };
  }

  private getPreviewGraphs(layout: DeviceLayout) {
    const { edges, startIndices } = getFallingLayoutGraph(layout);
    return {
      graph: getLayoutGraph(layout),
      fallingGraph: { edges, startIndices },
    };
  }

  async getLedMapping(deviceId: string): Promise<LedMapping> {
    const device = this.getOnlineDevice(deviceId);
    return device.getLedMapping();
  }

  getSavedEffects(deviceId: string) {
    return getSavedEffects(this.getOnlineDevice(deviceId));
  }

  async playSavedEffect(deviceId: string, uniqueId: string) {
    const device = this.getOnlineDevice(deviceId);
    this.requireDeviceControl(device);
    if (isMovieTaskActive(deviceId)) return { result: 'busy' as const };
    const stopLiveOutput = () => this.stopLivePlayback(device);
    const result = await playSavedEffect(device, uniqueId, stopLiveOutput);
    this.selectedMovieNames.delete(device);
    return { result };
  }

  async deleteSavedEffects(deviceId: string, uniqueIds: string[], target: 'newest' | 'all') {
    const device = this.getOnlineDevice(deviceId);
    this.requireDeviceControl(device);
    if (isMovieTaskActive(deviceId)) return { result: 'busy' as const };
    const result = await deleteSavedEffects(device, uniqueIds, target);
    this.selectedMovieNames.delete(device);
    return { result };
  }

  private readonly movieRecordings = new MovieRecordings();

  private async getMovieSource(deviceId: string, effectId: string) {
    const device = this.getOnlineDevice(deviceId);
    if (device.playbackPaused && !device.driver.loadMovie) throw new Error('Resume Sparkly playback first');
    if (!device.capabilities.movie) throw new Error('This device does not support movies');

    const effect = effects[effectId];
    if (!effect) {
      throw new EffectNotFoundError(effectId);
    }

    await device.requireEffectSupport(effect.effect);
    return { device, effect };
  }

  async getMovieOptions(deviceId: string, effectId: string): Promise<MovieOptionsResponse> {
    const { device, effect } = await this.getMovieSource(deviceId, effectId);
    const capacity = await getMovieLibraryCapacity(device);
    const { fps, length, bytesPerFrame } = await getMovieRenderOptions(device, effect, capacity?.maxFrames);
    return {
      fps,
      length,
      bytesPerFrame,
      availableFrames: capacity?.availableFrames ?? null,
      movieSlots: capacity?.movieSlots,
    };
  }

  async startMovieRecording(deviceId: string, effectId: string, requestedFps?: number) {
    const { device, effect } = await this.getMovieSource(deviceId, effectId);
    const renderEffect = effect.clone(effect.id, effect.getName());
    const { fps, length, speedMultiplier } = await getMovieRenderOptions(device, renderEffect);
    if (length !== 'untilCycleEnds') throw new Error('The length of this movie is known before rendering');
    const frameDelayMs = 1000 / resolveMovieOption(requestedFps, fps);
    const renderCtx = new DeviceRenderContext(device, renderEffect, { frameDelayMs, speedMultiplier });
    return { recording_id: this.movieRecordings.start(deviceId, effect, renderCtx, frameDelayMs) };
  }

  getMovieRecording(deviceId: string, recordingId: string) {
    return this.movieRecordings.getStatus(deviceId, recordingId);
  }

  discardMovieRecording(deviceId: string, recordingId: string): void {
    this.movieRecordings.discard(deviceId, recordingId);
  }

  /** Starts rendering and sending the movie in the background. */
  async sendMovie(
    deviceId: string,
    effectId: string,
    settings: { fps?: number; duration_seconds?: number; loop_cycles?: number; recording_id?: string } = {}
  ): Promise<void> {
    const { device, effect } = await this.getMovieSource(deviceId, effectId);
    const renderEffect = effect.clone(effect.id, effect.getName());
    const exceedsDefaultLimits =
      (settings.duration_seconds ?? 0) > DEFAULT_MOVIE_LENGTH_LIMITS.seconds ||
      (settings.loop_cycles ?? 0) > DEFAULT_MOVIE_LENGTH_LIMITS.cycles;
    const capacity = exceedsDefaultLimits ? await getMovieLibraryCapacity(device) : undefined;
    const { fps, length, speedMultiplier } = await getMovieRenderOptions(device, renderEffect, capacity?.maxFrames);
    const secondsRange = typeof length === 'object' && 'seconds' in length ? length.seconds : undefined;
    const cyclesRange = typeof length === 'object' && 'cycles' in length ? length.cycles : undefined;
    if (settings.duration_seconds !== undefined && !secondsRange)
      throw new Error('This effect has no movie duration setting');
    if (settings.loop_cycles !== undefined && !cyclesRange) throw new Error('This effect has no movie cycle setting');
    if (settings.recording_id && length !== 'untilCycleEnds') {
      throw new Error('The rendered movie does not match the selected settings');
    }
    const sequenceDurationMs = secondsRange
      ? resolveMovieOption(settings.duration_seconds, secondsRange) * 1000 * speedMultiplier
      : 0;
    const frameDelayMs = 1000 / resolveMovieOption(settings.fps, fps);
    const recorded = settings.recording_id
      ? this.movieRecordings.getRecorder(deviceId, settings.recording_id, effect, frameDelayMs)
      : undefined;
    const renderCtx = new DeviceRenderContext(device, renderEffect, {
      frameDelayMs,
      speedMultiplier,
      loopCycles: cyclesRange ? resolveMovieOption(settings.loop_cycles, cyclesRange) : undefined,
    });
    this.requireDeviceControl(device);
    if (this.quickUpdates.has(device)) throw new Error('This device is busy');
    const task = startMovieTask(deviceId, effect.getNameSource());
    const progressCb: MovieRenderProgress & MovieUploadProgress = {
      onRenderStart(totalFrames, effectDurationMs) {
        updateMovieTask(task, { totalFrames, effectDurationMs });
      },
      onFrameRendered(frameIndex, totalFrames) {
        const progress = totalFrames ? Math.min(1, frameIndex / totalFrames) : 0;
        updateMovieTask(task, { framesRendered: frameIndex, progress });
      },
      onUploadStart(frameCount, uploadBytesTotal, effectDurationMs) {
        updateMovieTask(task, {
          status: 'uploading',
          frameCount,
          framesRendered: frameCount,
          uploadBytesTotal,
          uploadBytesSent: 0,
          effectDurationMs,
        });
      },
      onUploadProgress(bytesSent, _bytesTotal) {
        updateMovieTask(task, { uploadBytesSent: bytesSent });
      },
      onConfiguring() {
        updateMovieTask(task, { status: 'configuring' });
      },
    };

    const target = createMovieTarget(device, effect.getName(), progressCb, {
      beforeLoad() {
        if (effects[effectId] !== effect) throw new Error('The effect changed during movie rendering');
      },
      afterLoad: () => this.taskExecutor.abortTask(deviceId),
    });
    const playsLocally = Boolean(device.driver.loadMovie);
    const executor = playsLocally ? this.localMovieExecutor : this.taskExecutor;
    let taskStarted = false;
    const onCancel = () => {
      if (!taskStarted) failMovieTask(task, MOVIE_CANCELLED);
    };
    const dispose = () => {
      target.dispose?.();
      target.cancellationSignal?.removeEventListener('abort', onCancel);
    };
    const onTaskAbort = () => {
      dispose();
      onCancel();
    };
    // Live output stops as soon as the send starts, also for drivers that record the movie locally.
    this.stopLivePlayback(device);
    const taskSignal = executor.startAndAbortPreviousTask(deviceId, {
      run: async (executorSignal) => {
        taskStarted = true;
        const signal = target.cancellationSignal
          ? AbortSignal.any([executorSignal, target.cancellationSignal])
          : executorSignal;
        try {
          const { frameCount, effectDurationMs } = recorded
            ? await launchRecordedMovie(recorded, target, frameDelayMs, signal, progressCb)
            : await launchEffectAsMovie(renderCtx, target, signal, sequenceDurationMs, progressCb);
          signal.throwIfAborted();
          this.selectedMovieNames.delete(device);
          if (playsLocally) markDirty();
          completeMovieTask(task, frameCount, effectDurationMs);
        } catch (error: unknown) {
          failMovieTask(task, getMovieTaskError(error, signal.aborted));
          throw error;
        } finally {
          dispose();
          executorSignal.removeEventListener('abort', onTaskAbort);
        }
      },
    });
    taskSignal.addEventListener('abort', onTaskAbort, { once: true });
    target.cancellationSignal?.addEventListener('abort', onCancel, { once: true });
    if (target.cancellationSignal?.aborted) onCancel();
  }

  /** Get current movie-send progress for a device, or null if none. */
  getMovieStatus(deviceId: string, locale: Locale = DEFAULT_LOCALE): MovieTaskProgressResponse | null {
    if (!devices[deviceId]) return null;
    const task = getMovieTaskProgress(deviceId);
    if (!task) return null;
    const { effectName, error, ...progress } = task;
    return {
      ...progress,
      effectName: resolveEffectName(effectName, locale),
      error: typeof error === 'object' && error ? createMetadataTranslator(locale)(error.key, error.params) : error,
    };
  }

  async setParameters(deviceId: string, parameters: { id: string; value: ParameterValue }[]): Promise<void> {
    const device = this.getOnlineDevice(deviceId);
    if (parameters.some(({ id }) => id === 'device.brightness' || id === 'device.saturation')) {
      this.requireDeviceControl(device);
    }
    const params = await device.getParameters();
    if (parameters.some((param) => !device.supportsParameter(param.id))) {
      throw new Error('One or more parameters are unavailable for this device');
    }

    logger.withMetadata({ device_id: deviceId, parameters }).trace(`setParameters called`);
    for (const param of parameters) {
      params.setValue(param.id, param.value);
    }
    markDirty();
  }

  cloneEffect(effectId: string, locale: Locale = DEFAULT_LOCALE): { id: string; name: string } {
    const result = cloneEffect(effectId, locale);
    logger.withMetadata({ sourceId: effectId, newId: result.id, newName: result.name }).info('Effect cloned');
    markDirty();
    return result;
  }

  renameEffect(effectId: string, name: string): { id: string; name: string } {
    const effect = effects[effectId];
    if (!effect) {
      throw new EffectNotFoundError(effectId);
    }
    effect.setName(name);
    logger.withMetadata({ effectId, newName: effect.getName() }).info('Effect renamed');
    markDirty();
    return { id: effectId, name: effect.getName() };
  }

  deleteEffect(effectId: string): void {
    // If any device is currently running this effect, stop it
    for (const device of Object.values(devices)) {
      const currentEffect = device.getCurrentEffect();
      if (currentEffect && currentEffect.id === effectId) {
        device.setCurrentEffect(null);
        this.taskExecutor.abortTask(device.id);
        if (
          device.driver.appManagesPlayback &&
          !device.playbackPaused &&
          !device.controlReleased &&
          device.getMode() === 'rt'
        ) {
          void device.setMode('off');
        }
      }
    }
    deleteEffect(effectId);
    logger.withMetadata({ effectId }).info('Effect deleted');
    markDirty();
  }

  /**
   * Reset an effect to its code-defined defaults by replacing it with a fresh instance.
   * Any device running this effect is re-attached to the new instance and restarted.
   */
  async resetEffect(effectId: string): Promise<void> {
    const newWrapper = resetEffect(effectId);
    logger.withMetadata({ effectId }).info('Effect reset to defaults');
    markDirty();

    // Re-attach any devices that were running this effect
    for (const device of Object.values(devices)) {
      const currentEffect = device.getCurrentEffect();
      if (currentEffect && currentEffect.id === effectId) {
        device.setCurrentEffect(newWrapper);
        if (this.liveTasks.has(device)) {
          this.startLiveEffect(device, newWrapper);
        }
      }
    }
  }

  /**
   * Remove a device by ID.
   * Stops running tasks, clears state, removes from in-memory list and config.toml.
   */
  removeDevice(deviceId: string): RemoveDeviceResponse {
    try {
      removeDevice(deviceId);
      clearMovieTask(deviceId);
      this.taskExecutor.abortTask(deviceId);
      this.localMovieExecutor.abortTask(deviceId);
      this.stopAutoRotate(deviceId);

      markDirty();
      return { success: true };
    } catch (error) {
      if (error instanceof RemoveDeviceError) {
        return { success: false, error: error.message, code: DeviceErrorCode.NotFound };
      }
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
    }
  }

  /**
   * Attempt to reconnect an offline device.
   */
  async reconnectDevice(deviceId: string): Promise<{ success: true } | { success: false; error: string }> {
    const device = devices[deviceId];
    if (!device) {
      return { success: false, error: `Device with ID ${deviceId} not found.` };
    }
    if (device.isOnline()) {
      return { success: true };
    }
    const reconnected = await reconnectDevice(deviceId);
    if (reconnected) {
      this.initAutoRotateForDevice(device);
      return { success: true };
    }
    return { success: false, error: `Device ${deviceId} is still unreachable at ${device.driver.getIp()}.` };
  }

  /**
   * Discover Twinkly devices on the local network via UDP broadcast.
   * Returns enriched results with device names and already-added status.
   */
  async discoverDevices(): Promise<{ devices: DiscoveredDevice[] }> {
    const found = await discoverDevices();
    return { devices: found };
  }

  async tryVirtualDevice(kind: VirtualDeviceKind, ledCount?: number): Promise<AddDeviceResponse> {
    const existing = getVirtualDevice();
    if (existing && this.getVirtualDriver(existing.id).kind !== kind) {
      return {
        success: false,
        error: 'Remove the current virtual device before choosing a different type.',
        code: DeviceErrorCode.VirtualDeviceExists,
      };
    }
    const requestedCount = kind === 'curtain' ? CURTAIN_210.ledCount : ledCount;
    const device = addVirtualDevice(kind, requestedCount);
    if (!existing) this.initAutoRotateForDevice(device);
    if (requestedCount !== undefined && (await device.getLedCount()) !== requestedCount) {
      return {
        success: false,
        error: 'Remove the current virtual device before choosing a different LED count.',
        code: DeviceErrorCode.VirtualDeviceExists,
      };
    }
    return { success: true, deviceId: device.id, deviceName: device.alias };
  }

  /**
   * Add a new device by IP address.
   * Probes the device, adds to in-memory list, persists to config.toml.
   * Returns success result or error result with descriptive message.
   */
  async addDevice(ip: string): Promise<AddDeviceResponse> {
    try {
      const result = await probeAndAddDevice(ip);
      // Initialize auto-rotate callback for the new device
      const device = devices[result.deviceId];
      if (device) {
        this.initAutoRotateForDevice(device);
      }
      return result;
    } catch (error) {
      if (error instanceof AddDeviceError) {
        return { success: false, error: error.message, code: error.code };
      }
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
    }
  }
}

/** Global singleton instance */
export const deviceService = new DeviceService();
