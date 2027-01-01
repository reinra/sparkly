import { ParameterGroup, RangeTrack } from '@sparkly/common';
import { CURTAIN_210 } from '@sparkly/common/virtual-device';
import type { TranslationKey } from './i18n/Metadata';
import {
  BooleanEffectParameter,
  EffectParameter,
  OptionEffectParameter,
  ParameterType,
  RangeEffectParameter,
} from './ParameterTypes';
import type { DeviceModeType } from './deviceClient/ApiClient';
import type { DeviceDriver, DeviceLayout } from './deviceClient/DeviceDriver';
import {
  DynamicParameterStorageView,
  EffectParameterStorage,
  EffectParameterView,
  emptyParameterStorageView,
  MultiParameterStorageView,
  prefixParameterLayout,
  type EffectParameterLayouts,
} from './EffectParameters';
import {
  adjustColorTemperatureNormalized,
  applyChannelGain,
  floatTo8bit,
  gammaCorrect,
  isNeutralRgb,
  RgbFloat,
} from './color/ColorFloat';
import type { LedValue } from './color/Color8bit';
import {
  GraphVariant,
  type AnyEffect,
  type PixelPoint1D,
  type PixelPoint2D,
  type PixelPoint2DGrid,
} from './effects/Effect';
import { getCurtainGridPoints } from './deviceClient/CurtainGrid';
import { TwinklyLedType } from './deviceClient/TwinklyLedType';
import {
  IdentityLedMapper,
  LedMapper,
  type LedMappingOutput,
  ReverseLedMapper,
  SegmentedLedMapper,
} from './render/LedMapper';
import { DeviceModeSchema, EnabledDisabledSchema } from './deviceClient/ApiContract';
import { EffectWrapper } from './EffectWrapper';
import type { FrameBuffer } from './render/FrameOutputStream';
import type { PixelLayout } from './render/PixelLayout';
import type { EffectGeometry } from './render/RenderContext';
import { getFallingLayoutGraph } from './render/FallingLedGraph';
import { getLayoutGraph } from './render/LedGraph';
import { logError } from './logger';

export interface LedMapping {
  coordinates: LedCoordinates[];
}
export interface LedCoordinates {
  id: number; // LED index
  x: number; // 0...1
  y: number; // 0...1
}

const DEVICE_PREFIX = 'device.';
const EFFECT_PREFIX = 'effect.';

export function getEffectGroup(parameter: EffectParameter): ParameterGroup {
  if (parameter.group) return parameter.group;
  if (parameter.id.startsWith(DEVICE_PREFIX)) {
    return ParameterGroup.DEVICE;
  }
  if (parameter.id.startsWith(EFFECT_PREFIX)) {
    return ParameterGroup.EFFECT;
  }
  throw new Error(`Unknown parameter group for parameter ID: ${parameter.id}`);
}

export enum ConnectionStatus {
  ONLINE = 'online',
  OFFLINE = 'offline',
  CONNECTING = 'connecting',
}

export class DeviceHelper {
  public readonly buffer: FrameBuffer = { base64_encoded: null, phase: null };

  private layoutCache?: { revision: number | undefined; layout: Promise<DeviceLayout> };
  private layoutRefresh?: Promise<DeviceLayout>;
  private points2DCache?: { source: DeviceLayout; points: PixelPoint2D[] };
  private gridCache?: { source: PixelPoint2D[]; points: PixelPoint2DGrid[] };
  private gestaltCache: Awaited<ReturnType<DeviceDriver['gestalt']>> | null = null;
  private summaryCache: Awaited<ReturnType<DeviceDriver['getSummary']>> | null = null;
  private deviceParams = new EffectParameterStorage();
  private deviceConnected = false;
  private currentEffect: EffectWrapper | null = null;
  private rememberedName?: string;
  public playbackPaused = false;
  public controlReleased = false;
  public powerRestoreMode: DeviceModeType | undefined;
  private points1DCache: { revision: number | undefined; layout: PixelLayout; points: Promise<PixelPoint1D[]> } | null =
    null;
  private firstStringMapper?: LedMapper | null;
  private stringLengths: number[] = [];
  private currentMode: DeviceModeType = DeviceModeSchema.Values.off;
  private modeLifetime = new AbortController();
  private modeCommand = Promise.resolve();
  private lastDeviceRefreshTime = 0;
  private static readonly DEVICE_REFRESH_INTERVAL_MS = 60_000; // 1 minute
  public connectionStatus = ConnectionStatus.CONNECTING;

  private allParams = new MultiParameterStorageView(
    new Map<string, EffectParameterView>([
      [DEVICE_PREFIX, this.deviceParams],
      [
        EFFECT_PREFIX,
        new DynamicParameterStorageView(() => this.currentEffect?.getEffectParameters() ?? emptyParameterStorageView),
      ],
    ])
  );

  private static readonly DEFAULT_MAX_FPS = 60;
  private static readonly DEFAULT_GAMMA = 2.2;

  private readonly brightness: RangeEffectParameter = this.deviceParams.register(
    {
      id: 'brightness',
      nameKey: 'deviceParameters.brightness.label',
      descriptionKey: 'deviceParameters.brightness.description',
      type: ParameterType.RANGE,
      value: 100,
      min: 0,
      max: 100,
      unitKey: 'units.percent',
      step: 1,
      presentation: { track: RangeTrack.BRIGHTNESS },
      transient: true,
    },
    async (_parameter, _oldValue, newValue) => {
      if (this.controlReleased) return;
      await this.setBrightness(newValue);
    }
  );
  private readonly saturation: RangeEffectParameter = this.deviceParams.register(
    {
      id: 'saturation',
      nameKey: 'deviceParameters.saturation.label',
      descriptionKey: 'deviceParameters.saturation.description',
      type: ParameterType.RANGE,
      value: 100,
      min: 0,
      max: 100,
      unitKey: 'units.percent',
      step: 1,
      presentation: { track: RangeTrack.SATURATION },
      transient: true,
    },
    async (_parameter, _oldValue, newValue) => {
      if (this.controlReleased) return;
      await this.driver.setSaturationAbsolute(newValue);
    }
  );
  private readonly maxFps: RangeEffectParameter = this.deviceParams.register({
    id: 'fps',
    nameKey: 'deviceParameters.fps.label',
    descriptionKey: 'deviceParameters.fps.description',
    type: ParameterType.RANGE,
    value: DeviceHelper.DEFAULT_MAX_FPS,
    min: 1,
    max: 60,
    unitKey: 'units.framesPerSecond',
    presentation: { endpointIcons: 'frame-rate' },
  });
  private readonly gamma: RangeEffectParameter = this.deviceParams.register({
    id: 'gamma',
    nameKey: 'deviceParameters.gamma.label',
    descriptionKey: 'deviceParameters.gamma.description',
    type: ParameterType.RANGE,
    value: DeviceHelper.DEFAULT_GAMMA,
    min: 0.1,
    max: 4.0,
    step: 0.1,
    presentation: { referenceValue: DeviceHelper.DEFAULT_GAMMA, endpointIcons: 'gamma-curve' },
  });
  private readonly temperature: RangeEffectParameter = this.deviceParams.register({
    id: 'temperature',
    nameKey: 'deviceParameters.temperature.label',
    descriptionKey: 'deviceParameters.temperature.description',
    type: ParameterType.RANGE,
    value: 0, // No adjustment by default
    min: -1,
    max: 1,
    step: 0.1,
    presentation: { track: RangeTrack.TEMPERATURE, referenceValue: 0 },
  });
  private readonly mirror: BooleanEffectParameter = this.deviceParams.register({
    id: 'mirror',
    nameKey: 'deviceParameters.mirror.label',
    descriptionKey: 'deviceParameters.mirror.description',
    type: ParameterType.BOOLEAN,
    value: false,
    icon: 'reverse-led-order',
  });
  private readonly reverseSequencePreview: BooleanEffectParameter = this.deviceParams.register({
    id: 'reverseSequencePreview',
    nameKey: 'deviceParameters.reverseSequencePreview.label',
    descriptionKey: 'deviceParameters.reverseSequencePreview.description',
    type: ParameterType.BOOLEAN,
    group: ParameterGroup.SEQUENCE_PREVIEW,
    value: false,
    icon: 'reverse-sequence-preview',
  });
  private readonly reverseFirstLedString: BooleanEffectParameter = this.deviceParams.register({
    id: 'reverseFirstLedString',
    nameKey: 'deviceParameters.reverseFirstLedString.label',
    descriptionKey: 'deviceParameters.reverseFirstLedString.description',
    type: ParameterType.BOOLEAN,
    value: false,
    hidden: true,
    icon: 'reverse-first-led-string',
  });
  private readonly gainRed: RangeEffectParameter = this.deviceParams.register({
    id: 'gainRed',
    nameKey: 'deviceParameters.gainRed.label',
    descriptionKey: 'deviceParameters.gainRed.description',
    type: ParameterType.RANGE,
    value: 0,
    min: -100,
    max: 100,
    unitKey: 'units.percent',
    step: 1,
    presentation: { track: RangeTrack.GAIN_RED, referenceValue: 0 },
  });
  private readonly gainGreen: RangeEffectParameter = this.deviceParams.register({
    id: 'gainGreen',
    nameKey: 'deviceParameters.gainGreen.label',
    descriptionKey: 'deviceParameters.gainGreen.description',
    type: ParameterType.RANGE,
    value: 0,
    min: -100,
    max: 100,
    unitKey: 'units.percent',
    step: 1,
    presentation: { track: RangeTrack.GAIN_GREEN, referenceValue: 0 },
  });
  private readonly gainBlue: RangeEffectParameter = this.deviceParams.register({
    id: 'gainBlue',
    nameKey: 'deviceParameters.gainBlue.label',
    descriptionKey: 'deviceParameters.gainBlue.description',
    type: ParameterType.RANGE,
    value: 0,
    min: -100,
    max: 100,
    unitKey: 'units.percent',
    step: 1,
    presentation: { track: RangeTrack.GAIN_BLUE, referenceValue: 0 },
  });
  private readonly autoRotate: BooleanEffectParameter = this.deviceParams.register(
    {
      id: 'autoRotate',
      nameKey: 'deviceParameters.autoRotate.label',
      descriptionKey: 'deviceParameters.autoRotate.description',
      type: ParameterType.BOOLEAN,
      value: false,
      icon: 'cycle-effects',
    },
    () => {
      this.updateAutoRotatePresentation();
      this.onAutoRotateChanged?.(this.autoRotateMode.value === 'movie-length');
    }
  );
  private readonly autoRotateMode: OptionEffectParameter = this.deviceParams.register(
    {
      id: 'autoRotateMode',
      nameKey: 'deviceParameters.autoRotateMode.label',
      descriptionKey: 'deviceParameters.autoRotateMode.description',
      type: ParameterType.OPTION,
      value: 'fixed-interval',
      options: [
        {
          value: 'fixed-interval',
          labelKey: 'deviceParameters.autoRotateMode.options.fixedInterval.label',
          icon: { type: 'timing', design: 'clock' },
        },
        {
          value: 'movie-length',
          labelKey: 'deviceParameters.autoRotateMode.options.movieLength.label',
          descriptionKey: 'deviceParameters.autoRotateMode.options.movieLength.description',
          icon: { type: 'timing', design: 'film' },
        },
      ],
    },
    () => {
      this.updateAutoRotatePresentation();
      this.onAutoRotateChanged?.(this.autoRotate.value);
    }
  );
  private readonly autoRotateInterval: RangeEffectParameter = this.deviceParams.register(
    {
      id: 'autoRotateInterval',
      nameKey: 'deviceParameters.autoRotateInterval.label',
      descriptionKey: 'deviceParameters.autoRotateInterval.description',
      type: ParameterType.RANGE,
      value: 30,
      min: 5,
      max: 600,
      step: 5,
      unitKey: 'units.seconds',
      presentation: { track: RangeTrack.DURATION, endpointIcons: 'switch-interval' },
    },
    () => {
      if (this.autoRotate.value && this.autoRotateMode.value === 'fixed-interval') {
        this.onAutoRotateChanged?.(false);
      }
    }
  );
  private readonly autoRotateStaticHold: RangeEffectParameter = this.deviceParams.register({
    id: 'autoRotateStaticHold',
    nameKey: 'deviceParameters.autoRotateStaticHold.label',
    descriptionKey: 'deviceParameters.autoRotateStaticHold.description',
    type: ParameterType.RANGE,
    value: 5,
    min: 1,
    max: 600,
    step: 1,
    unitKey: 'units.seconds',
    presentation: { track: RangeTrack.DURATION, endpointIcons: 'static-hold' },
  });
  private readonly autoRotateSequenceLength: RangeEffectParameter = this.deviceParams.register({
    id: 'sequenceLength',
    nameKey: 'deviceParameters.sequenceLength.label',
    descriptionKey: 'deviceParameters.sequenceLength.description',
    type: ParameterType.RANGE,
    value: 30,
    min: 1,
    max: 600,
    step: 1,
    unitKey: 'units.seconds',
    presentation: { track: RangeTrack.DURATION, endpointIcons: 'sequence-length' },
  });

  private onAutoRotateChanged?: (restartLive: boolean) => void;

  public constructor(
    public readonly id: string,
    public readonly driver: DeviceDriver,
    private readonly fallbackName: string
  ) {
    this.updateAutoRotatePresentation();
    this.maxFps.value = driver.defaultFrameRate ?? DeviceHelper.DEFAULT_MAX_FPS;
    if (driver.defaultFrameRate !== undefined) this.deviceParams.snapshotDefaults();
    if (driver.getOutputBuffer) {
      this.brightness.transient = false;
      this.saturation.transient = false;
    }
  }

  get alias(): string {
    return this.rememberedName ?? this.fallbackName;
  }

  get lastKnownName(): string | undefined {
    return this.rememberedName;
  }

  rememberName(name: string | undefined): boolean {
    const trimmed = name?.trim();
    if (!trimmed || trimmed === this.rememberedName) return false;
    this.rememberedName = trimmed;
    return true;
  }

  get persistenceKey(): string {
    return this.driver.getIp() ?? this.id;
  }

  get ledType(): number | undefined {
    return this.driver.ledType ?? this.gestaltCache?.led_type;
  }

  get capabilities() {
    const mapping = Boolean(this.driver.getLayout);
    return {
      modes: [...this.driver.supportedModes],
      mapping,
      gridMapping: mapping && this.ledType === TwinklyLedType.Curtain,
      movie: Boolean(this.driver.loadMovie || (this.driver.postMovieFull && this.driver.setLedMovieConfig)),
      savedEffects: Boolean(this.driver.listMovies && this.driver.deleteMovie && this.driver.deleteAllMovies),
      previewByDefault: Boolean(this.driver.getOutputBuffer),
      virtualOutput: Boolean(this.driver.getOutputBuffer),
    };
  }

  supportsEffect(effect: AnyEffect, allowUnidentifiedGrid = false): boolean {
    if (effect.pointType === '2D-grid') {
      return (
        this.capabilities.gridMapping ||
        (allowUnidentifiedGrid && this.ledType === undefined && Boolean(this.driver.getLayout))
      );
    }
    return effect.pointType === '1D' || this.capabilities.mapping;
  }

  async requireEffectSupport(effect: AnyEffect): Promise<void> {
    if (effect.pointType === '2D-grid') {
      await this.getGridPoints();
    } else if (effect.pointType === 'graph') {
      await this.getGraphLayout(await this.getLedCount());
    } else if (!this.supportsEffect(effect)) {
      throw new Error('This effect requires a device with 2D mapping');
    }
  }

  supportsParameter(id: string): boolean {
    if (this.currentEffect && id === EFFECT_PREFIX + this.currentEffect.getWhiteSourceParameterId()) {
      return this.currentEffect.supportsWhiteSource(this.gestaltCache?.led_profile);
    }
    if (
      this.currentEffect?.effect.pointType === 'graph' &&
      (id === DEVICE_PREFIX + this.mirror.id || id === DEVICE_PREFIX + this.reverseFirstLedString.id)
    ) {
      return false;
    }
    if (id === 'effect.wrapper.mode') return this.capabilities.mapping;
    if (id === 'effect.wrapper.loopCycles') return Boolean(this.getMovieLengthRotation());
    return true;
  }

  private updateAutoRotatePresentation(): void {
    const enabled = this.autoRotate.value;
    const movieRotation = this.isMovieLengthRotationEnabled();
    this.autoRotateMode.hidden = !enabled;
    this.autoRotateInterval.hidden = !enabled || movieRotation;
    this.autoRotateStaticHold.hidden = !movieRotation;
    this.autoRotateSequenceLength.hidden = !movieRotation;
  }

  public isOnline(): boolean {
    return this.connectionStatus === ConnectionStatus.ONLINE;
  }

  public setAutoRotateCallback(callback: (restartLive: boolean) => void): void {
    this.onAutoRotateChanged = callback;
  }

  public isAutoRotateEnabled(): boolean {
    return this.autoRotate.value;
  }

  public getAutoRotateIntervalSeconds(): number {
    return this.autoRotateInterval.value;
  }

  private isMovieLengthRotationEnabled(): boolean {
    return this.autoRotate.value && this.autoRotateMode.value === 'movie-length';
  }

  public getMovieLengthRotation() {
    if (!this.isMovieLengthRotationEnabled()) return undefined;
    return {
      staticHoldMs: this.autoRotateStaticHold.value * 1000,
      sequenceDurationMs: this.getSequenceDurationMs(),
    };
  }

  public getSequenceDurationMs(): number {
    return this.autoRotateSequenceLength.value * 1000;
  }

  /** Expose device parameters as an EffectParameterView for callers to read/filter. */
  public getDeviceParams(): EffectParameterView {
    return this.deviceParams;
  }

  public isSequencePreviewReversed(): boolean {
    return this.reverseSequencePreview.value;
  }

  public async refreshFromDevice(force = false): Promise<void> {
    await this.ensureConnected();
    await this.loadStateFromDevice(force);
  }

  /**
   * Get a cached summary, fetching fresh data only if the cache is stale.
   * This avoids redundant HTTP requests when multiple callers need the summary in quick succession.
   */
  private async getCachedSummary(forceRefresh = false): Promise<NonNullable<typeof this.summaryCache>> {
    if (
      !forceRefresh &&
      this.summaryCache &&
      Date.now() - this.lastDeviceRefreshTime < DeviceHelper.DEVICE_REFRESH_INTERVAL_MS
    ) {
      return this.summaryCache;
    }
    this.summaryCache = await this.driver.getSummary();
    this.lastDeviceRefreshTime = Date.now();
    return this.summaryCache;
  }

  /** Load latest state from device and update local state. */
  private async loadStateFromDevice(force = false): Promise<void> {
    const lastRefresh = this.lastDeviceRefreshTime;
    const summary = await this.getCachedSummary(force);
    this.currentMode = summary.led_mode.mode;
    this.brightness.value = this.getFilterFromSummary(summary, 'brightness') ?? this.brightness.value;
    this.saturation.value = this.getFilterFromSummary(summary, 'saturation') ?? this.saturation.value;
    if (this.firstStringMapper === undefined && this.lastDeviceRefreshTime !== lastRefresh) {
      await this.detectFirstStringMapper();
    }
  }

  private async detectFirstStringMapper(): Promise<void> {
    try {
      const { strings } = await this.driver.getLedConfig();
      this.stringLengths = strings.map(({ length }) => length);
      if (strings.length === 2) {
        const firstStringLength = strings[0].length;
        this.firstStringMapper = new SegmentedLedMapper([
          { startIndex: 0, mapper: new ReverseLedMapper(firstStringLength) },
          { startIndex: firstStringLength, mapper: new IdentityLedMapper() },
        ]);
        this.reverseFirstLedString.hidden = false;
      } else {
        this.firstStringMapper = null;
      }
    } catch (error) {
      logError(error).warn(`Could not read the LED string configuration for device ${this.id}`);
    }
  }

  /**
   * Refresh state from device if enough time has passed since last refresh.
   * Returns true if a refresh was performed.
   */
  public async refreshStateFromDeviceIfStale(): Promise<boolean> {
    await this.ensureConnected();
    const lastRefresh = this.lastDeviceRefreshTime;
    if (Date.now() - lastRefresh < DeviceHelper.DEVICE_REFRESH_INTERVAL_MS) return false;
    await this.loadStateFromDevice();
    return this.lastDeviceRefreshTime !== lastRefresh;
  }

  private getFilterFromSummary(summary: NonNullable<typeof this.summaryCache>, name: string): number | undefined {
    return summary.filters?.find((f) => f.filter === name && f.config.mode === EnabledDisabledSchema.Values.enabled)
      ?.config?.value;
  }

  public getMode(): DeviceModeType {
    return this.currentMode;
  }

  /** Aborts when the device receives its next mode command or is disposed. */
  public getModeChangeSignal(): AbortSignal {
    return this.modeLifetime.signal;
  }

  public setMode(mode: DeviceModeType, signal?: AbortSignal): Promise<void> {
    const previousModeLifetime = this.modeLifetime;
    this.modeLifetime = new AbortController();
    previousModeLifetime.abort();
    return this.setOutputMode(mode, signal);
  }

  /** Changes the device output without interrupting Sparkly tasks. */
  public setOutputMode(mode: DeviceModeType, signal?: AbortSignal): Promise<void> {
    const command = this.modeCommand.then(async () => {
      signal?.throwIfAborted();
      if (this.controlReleased) throw new Error('Take over control in the devices overview first');
      await this.driver.setMode(mode);
      this.currentMode = mode;
      if (this.summaryCache) this.summaryCache.led_mode.mode = mode;
    });
    this.modeCommand = command.catch(() => {});
    return command;
  }

  public dispose(): void {
    this.modeLifetime.abort();
    this.setCurrentEffect(null);
  }

  public getBrightness(): number {
    return this.brightness.value;
  }

  public async setBrightness(value: number): Promise<void> {
    if (this.controlReleased) throw new Error('Take over control in the devices overview first');
    await this.driver.setBrightnessAbsolute(value);
    this.brightness.value = value;
    const filter = this.summaryCache?.filters?.find(({ filter }) => filter === 'brightness');
    if (filter?.config) filter.config.value = value;
  }

  public getSaturation(): number {
    return this.saturation.value;
  }

  private connectPromise: Promise<void> | null = null;

  private async ensureConnected(): Promise<void> {
    if (this.deviceConnected) {
      return;
    }
    if (!this.connectPromise) {
      this.connectPromise = this.connectToDevice();
    }
    await this.connectPromise;
  }

  private async connectToDevice(): Promise<void> {
    await this.loadStateFromDevice();

    // Only use device frame rate as initial default; keep persisted value if restored
    if (this.driver.defaultFrameRate === undefined && this.maxFps.value === DeviceHelper.DEFAULT_MAX_FPS) {
      this.maxFps.value = (await this.getGestalt()).frame_rate;
    }

    this.deviceConnected = true;
  }

  public async getParameters(): Promise<EffectParameterView> {
    await this.ensureConnected();
    if (this.currentEffect?.effect.isWhiteOnly !== undefined) await this.getGestalt();
    return this.allParams;
  }

  public getParameterLayouts(): EffectParameterLayouts {
    const movieRotation = this.isMovieLengthRotationEnabled();
    const sequenceLength = this.autoRotateSequenceLength.id;
    return {
      [ParameterGroup.DEVICE]: prefixParameterLayout(DEVICE_PREFIX, [
        { parameter: this.brightness.id },
        { parameter: this.saturation.id },
        { parameter: this.maxFps.id },
        {
          id: 'color-calibration',
          labelKey: 'deviceParameters.sections.colorCalibration',
          icon: 'sliders',
          defaultExpanded: false,
          parameters: [this.gamma.id, this.temperature.id, this.gainRed.id, this.gainGreen.id, this.gainBlue.id],
        },
        { parameter: this.mirror.id },
        { parameter: this.reverseFirstLedString.id },
        {
          id: 'auto-rotate',
          labelKey: 'deviceParameters.autoRotate.label',
          icon: 'repeat',
          defaultExpanded: true,
          parameters: [
            this.autoRotate.id,
            this.autoRotateMode.id,
            this.autoRotateInterval.id,
            this.autoRotateStaticHold.id,
            ...(movieRotation ? [sequenceLength] : []),
          ],
        },
      ]),
      [ParameterGroup.SEQUENCE_PREVIEW]: prefixParameterLayout(DEVICE_PREFIX, [
        { parameter: this.reverseSequencePreview.id },
      ]),
      [ParameterGroup.EFFECT]: prefixParameterLayout(
        EFFECT_PREFIX,
        this.currentEffect?.getParameterLayout(
          this.currentEffect.supportsWhiteSource(this.gestaltCache?.led_profile)
        ) ?? []
      ),
    };
  }

  public async getFilterValue(name: string): Promise<number | undefined> {
    return this.getFilterFromSummary(await this.getCachedSummary(), name);
  }

  public getMaxFps(): number {
    return this.maxFps.value;
  }
  public getMinFrameTimeMs(): number {
    return 1000 / this.getMaxFps();
  }

  public async getGestalt(): ReturnType<DeviceDriver['gestalt']> {
    if (this.gestaltCache) {
      return this.gestaltCache;
    }
    this.gestaltCache = await this.driver.gestalt();
    return this.gestaltCache;
  }

  public async getLedCount(): Promise<number> {
    return (await this.getGestalt()).number_of_led;
  }

  public async getDeviceName(): Promise<string> {
    const gestalt = await this.getGestalt();
    return gestalt.device_name || 'Unknown Device';
  }

  public async getGeometry(wrapper: EffectWrapper, layout: PixelLayout): Promise<EffectGeometry> {
    switch (wrapper.effect.pointType) {
      case '1D':
        return { points: await this.getPoints1D(layout, wrapper) };
      case '2D':
        return { points: await this.getPoints2D() };
      case '2D-grid':
        return { points: await this.getGridPoints() };
      case 'graph': {
        const graphLayout = await this.getGraphLayout(layout.ledCount);
        if (wrapper.effect.graphVariant === GraphVariant.Falling) {
          const { points, startIndices, edges, medianEdgeDistance } = getFallingLayoutGraph(graphLayout);
          return {
            points,
            graphStartIndices: startIndices,
            graphEdges: edges,
            graphMedianEdgeDistance: medianEdgeDistance,
          };
        }
        const { points, startIndex, edges, medianEdgeDistance } = getLayoutGraph(graphLayout);
        return { points, graphStartIndex: startIndex, graphEdges: edges, graphMedianEdgeDistance: medianEdgeDistance };
      }
    }
  }

  private async getPoints1D(layout: PixelLayout, wrapper: EffectWrapper): Promise<PixelPoint1D[]> {
    const isCurrentEffect = wrapper === this.currentEffect;
    const revision = this.driver.layoutRevision;
    const cached = this.points1DCache;
    if (
      isCurrentEffect &&
      cached &&
      cached.revision === revision &&
      cached.layout.ledCount === layout.ledCount &&
      cached.layout.ledsPerPixel === layout.ledsPerPixel
    ) {
      return cached.points;
    }
    const points = wrapper.computePoints1D(layout, this.driver.getLayout ? () => this.getPoints2D() : undefined);
    if (!isCurrentEffect) return points;

    const cache = { revision, layout, points };
    this.points1DCache = cache;
    try {
      return await points;
    } catch (error) {
      if (this.points1DCache === cache) this.invalidatePoints1DCache();
      throw error;
    }
  }

  private invalidatePoints1DCache() {
    this.points1DCache = null;
  }

  public async getLedMapping(): Promise<LedMapping> {
    const points = await this.getPoints2D();
    return { coordinates: points.map(({ index, x, y }) => ({ id: index, x, y })) };
  }

  public async getPhysicalPreviewGeometry(refresh = false) {
    const ledCount = await this.getLedCount();
    const layout = refresh ? await this.refreshPhysicalLayout(ledCount) : await this.getGraphLayout(ledCount);
    const bounds = this.getLayoutBounds(layout);
    const points = this.getNormalizedPoints(layout, bounds);
    const curtainDropLength = this.capabilities.gridMapping ? this.getPreviewCurtainDropLength(points) : undefined;
    const aspectRatio = bounds.rangeX / bounds.rangeY;
    const firstDepth = layout.coordinates[0]?.z;
    // Measured layouts with depth use independently normalized axes. Keep the existing projection for those scans.
    const isFlat = firstDepth !== undefined && layout.coordinates.every(({ z }) => z === firstDepth);
    const stringLengths = curtainDropLength ? [] : this.stringLengths;
    const validWiring =
      stringLengths.every((length) => Number.isSafeInteger(length) && length > 0) &&
      stringLengths.reduce((total, length) => total + length, 0) === ledCount;
    return {
      layout,
      // The physical preview displays the normalized mapping in a square. Effects use the raw device coordinates.
      aspect_ratio: 1,
      originalAspectRatio:
        curtainDropLength && ledCount === CURTAIN_210.ledCount
          ? CURTAIN_210.aspectRatio
          : isFlat && Number.isFinite(aspectRatio) && aspectRatio > 0
            ? aspectRatio
            : undefined,
      coordinates: points.map(({ index, x, y }) => ({
        id: index,
        x: bounds.rangeX > 0 ? x : 0.5,
        y: bounds.rangeY > 0 ? y : 0.5,
      })),
      stringLengths: validWiring ? stringLengths : [],
      curtainDropLength,
    };
  }

  private getPreviewCurtainDropLength(source: PixelPoint2D[]): number | undefined {
    try {
      const points = this.getCachedCurtainGrid(source, source.length);
      return points.find(({ index, row }) => index > 0 && row === 0)?.index;
    } catch (error) {
      logError(error).debug(`Could not resolve Curtain drop wiring for ${this.id}`);
      return undefined;
    }
  }

  private async getGridPoints(): Promise<PixelPoint2DGrid[]> {
    const gestalt = await this.getGestalt();
    if (!this.capabilities.gridMapping) {
      throw new Error('This effect requires a Curtain with a 2D mapping');
    }
    return this.getCachedCurtainGrid(await this.getPoints2D(), gestalt.number_of_led);
  }

  private getCachedCurtainGrid(source: PixelPoint2D[], ledCount: number): PixelPoint2DGrid[] {
    if (this.gridCache?.source === source) return this.gridCache.points;
    const points = getCurtainGridPoints(source, ledCount, this.driver.gridFlipX);
    this.gridCache = { source, points };
    return points;
  }

  private async getGraphLayout(ledCount: number): Promise<DeviceLayout> {
    const layout = await this.getLayout();
    if (layout.coordinates.length !== ledCount) throw new Error('A graph effect requires a position for every LED');
    return layout;
  }

  private getLayout(): Promise<DeviceLayout> {
    const revision = this.driver.layoutRevision;
    if (this.layoutCache && this.layoutCache.revision === revision) return this.layoutCache.layout;
    if (this.layoutRefresh) return this.layoutRefresh;
    if (!this.driver.getLayout) throw new Error('This device does not support 2D mapping');
    const layout = this.driver.getLayout().catch((error) => {
      if (this.layoutCache?.layout === layout) this.layoutCache = undefined;
      throw error;
    });
    this.layoutCache = { revision, layout };
    return layout;
  }

  private refreshPhysicalLayout(ledCount: number): Promise<DeviceLayout> {
    if (this.layoutRefresh) return this.layoutRefresh;
    if (!this.driver.getLayout) throw new Error('This device does not support 2D mapping');
    const revision = this.driver.layoutRevision;
    this.layoutRefresh = this.driver
      .getLayout()
      .then((layout) => {
        if (
          !ledCount ||
          layout.coordinates.length !== ledCount ||
          layout.coordinates.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y))
        ) {
          throw new Error('The device did not return a valid position for every LED');
        }
        if (this.driver.layoutRevision !== revision) throw new Error('The device layout changed during refresh');
        this.layoutCache = { revision, layout: Promise.resolve(layout) };
        this.invalidatePoints1DCache();
        return layout;
      })
      .finally(() => {
        this.layoutRefresh = undefined;
      });
    return this.layoutRefresh;
  }

  private async getPoints2D(): Promise<PixelPoint2D[]> {
    return this.getNormalizedPoints(await this.getLayout());
  }

  private getNormalizedPoints(
    layout: DeviceLayout,
    bounds?: ReturnType<DeviceHelper['getLayoutBounds']>
  ): PixelPoint2D[] {
    if (this.points2DCache?.source === layout) return this.points2DCache.points;
    const { minX, minY, rangeX, rangeY } = bounds ?? this.getLayoutBounds(layout);
    const points = layout.coordinates.map((led, index) => {
      const normalizedX = rangeX > 0 ? (led.x - minX) / rangeX : 0;
      const normalizedY = rangeY > 0 ? (led.y - minY) / rangeY : 0;
      return { index, x: normalizedX, y: normalizedY };
    });
    this.points2DCache = { source: layout, points };
    return points;
  }

  private getLayoutBounds(layout: DeviceLayout) {
    let minX = Infinity,
      maxX = -Infinity;
    let minY = Infinity,
      maxY = -Infinity;

    for (const led of layout.coordinates) {
      minX = Math.min(minX, led.x);
      maxX = Math.max(maxX, led.x);
      minY = Math.min(minY, led.y);
      maxY = Math.max(maxY, led.y);
    }

    return { minX, minY, rangeX: maxX - minX, rangeY: maxY - minY };
  }

  public floatTo8bitColor(
    colors: RgbFloat[],
    effectGamma: number,
    invertColors: boolean,
    useWhiteLed: boolean
  ): LedValue[] {
    const gamma = this.gamma.value * effectGamma;
    // A stateful effect can still be fading out earlier colors after its palette changes.
    if (useWhiteLed && colors.every(isNeutralRgb)) {
      return colors.map(({ red }) => {
        const level = Math.max(0, Math.min(1, invertColors ? 1 - red : red));
        return { red8: 0, green8: 0, blue8: 0, white8: Math.round(Math.pow(level, gamma) * 255) };
      });
    }
    const temperature = this.temperature.value;
    const redGain = this.gainRed.value;
    const greenGain = this.gainGreen.value;
    const blueGain = this.gainBlue.value;
    const result: LedValue[] = new Array(colors.length);
    for (let i = 0; i < colors.length; i++) {
      let color = colors[i];
      if (invertColors) {
        color = { red: 1 - color.red, green: 1 - color.green, blue: 1 - color.blue };
      }
      color = applyChannelGain(color, redGain, greenGain, blueGain);
      result[i] = floatTo8bit(adjustColorTemperatureNormalized(gammaCorrect(color, gamma), temperature));
    }
    return result;
  }

  public async getLedMapper(output: LedMappingOutput, wrapper: EffectWrapper): Promise<LedMapper> {
    // Graph points already address the LEDs at their mapped positions.
    if (wrapper.effect.pointType === 'graph') return new IdentityLedMapper();
    const reverseMapper = new ReverseLedMapper(await this.getLedCount());
    const movieStringMapper = output === 'movie' ? this.getStringWiringMapper() : undefined;

    return {
      mapLedIndex: (index: number) => {
        const shouldMirror = this.mirror.value !== wrapper.getMirror();
        const mirroredIndex = shouldMirror ? reverseMapper.mapLedIndex(index) : index;
        const stringMapper = output === 'live' ? this.getStringWiringMapper() : movieStringMapper;
        return stringMapper?.mapLedIndex(mirroredIndex) ?? mirroredIndex;
      },
    };
  }

  public getPreviewWiringMapper(): LedMapper | undefined {
    if (!this.currentEffect || this.currentEffect.effect.pointType === 'graph') return;
    return this.getStringWiringMapper();
  }

  private getStringWiringMapper(): LedMapper | undefined {
    return this.reverseFirstLedString.value ? (this.firstStringMapper ?? undefined) : undefined;
  }

  private readonly onMappingModeChange = () => this.invalidatePoints1DCache();

  getCurrentEffect(): EffectWrapper | null {
    return this.currentEffect;
  }

  setCurrentEffect(effect: EffectWrapper | null) {
    this.currentEffect?.removeMappingModeChangeListener(this.onMappingModeChange);
    this.currentEffect = effect;
    this.invalidatePoints1DCache();
    effect?.addMappingModeChangeListener(this.onMappingModeChange);
  }

  public async getDebugInfo(): Promise<{ titleKey: TranslationKey; content: unknown }[]> {
    const sections: { titleKey: TranslationKey; content: unknown }[] = [
      {
        titleKey: 'deviceDebug.local.label',
        content: {
          connectionStatus: this.connectionStatus,
          currentMode: this.currentMode,
          currentEffect: this.currentEffect?.id ?? null,
        },
      },
    ];
    const reads: [TranslationKey, (() => Promise<unknown>) | undefined][] = [
      ['deviceDebug.deviceDetails.label', this.driver.gestalt],
      ['deviceDebug.firmwareVersion.label', this.driver.getFirmwareVersion],
      ['deviceDebug.summary.label', this.driver.getSummary],
      ['deviceDebug.ledConfiguration.label', this.driver.getLedConfig],
      ['deviceDebug.movieConfiguration.label', this.driver.getLedMovieConfig],
      ['deviceDebug.effects.label', this.driver.getLedEffects],
    ];
    for (const [titleKey, read] of reads) {
      if (!read) continue;
      try {
        sections.push({ titleKey, content: await read.call(this.driver) });
      } catch (error) {
        sections.push({ titleKey, content: { error: error instanceof Error ? error.message : String(error) } });
      }
    }
    return sections;
  }
}
