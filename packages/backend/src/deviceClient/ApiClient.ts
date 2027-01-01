import { initClient, tsRestFetchApi } from '@ts-rest/core';
import type { ApiFetcher } from '@ts-rest/core';
import { z } from 'zod';
import { closeUdpSocket, sendLedValues } from './UdpSend';
import {
  apiContract,
  EnabledDisabledSchema,
  AbsoluteOrRelativeSchema,
  DeviceModeSchema,
  FirmwareVersionResponseSchema,
  ListMoviesResponseSchema,
  PlaylistResponseSchema,
} from './ApiContract';
import { logger } from '../logger';
import type { DeviceDriver } from './DeviceDriver';
import type { MovieFile } from '../render/MovieFile';
import { uploadMovieFile } from './MovieFileUpload';

type ApiNoAuthClientType = typeof dummyNoAuthClient;
type ApiClientType = typeof dummyClient;
export type GestaltResponseType = z.infer<(typeof apiContract.gestalt.responses)[200]>;
export type GetLedMovieConfigResponseType = z.infer<(typeof apiContract.getLedMovieConfig.responses)[200]>;
export type SetLedMovieConfigRequestType = z.infer<typeof apiContract.setLedMovieConfig.body>;
export type MovieFullResponseType = z.infer<(typeof apiContract.postMovieFull.responses)[200]>;
export type CreateMovieEntryRequest = z.infer<typeof apiContract.createMovieEntry.body>;
export type DeviceModeType = z.infer<typeof DeviceModeSchema>;

const challenge = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const UDP_PORT = 7777;
const REQUEST_TIMEOUT_MS = 1000; // 1 second timeout for device requests
const MOVIE_COMMAND_TIMEOUT_MS = 15_000;
const NETWORK_ERROR_KEYWORDS = [
  'fetch failed',
  'econnrefused',
  'econnreset',
  'etimedout',
  'enotfound',
  'enetunreach',
  'ehostunreach',
  'socket hang up',
];

function isNetworkError(error: unknown): error is Error {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return (
    error.name === 'TimeoutError' ||
    message.includes('aborted') ||
    message.includes('timed out') ||
    NETWORK_ERROR_KEYWORDS.some((keyword) => message.includes(keyword))
  );
}

function expect200(response: { status: number }): asserts response is { status: 200 } {
  if (response.status !== 200) {
    throw new Error('Unexpected status code: ' + response.status);
  }
}
function expect1000(responseBody: { code: number }): asserts responseBody is { code: 1000 } {
  if (responseBody.code !== 1000) {
    throw new Error('Unexpected response code: ' + responseBody.code);
  }
}

function movieCommandTimeout(): RequestInit {
  return { signal: AbortSignal.timeout(MOVIE_COMMAND_TIMEOUT_MS) };
}

/**
 * Custom error class for device connectivity issues
 */
export class DeviceUnreachableError extends Error {
  public readonly cause?: Error;

  constructor(
    public readonly deviceIp: string,
    cause?: Error
  ) {
    super(
      `Twinkly device unreachable at ${deviceIp}. Please check if the device is powered on and connected to the network.`
    );
    this.name = 'DeviceUnreachableError';
    this.cause = cause;
  }
}

export class MovieEntryRejectedError extends Error {
  constructor() {
    super('The controller refused to create a movie entry (HTTP 406)');
  }
}

const dummyNoAuthClient = initClient(apiContract, {
  baseUrl: 'http://localhost',
});
const dummyClient = initClient(apiContract, {
  baseUrl: 'http://localhost',
  baseHeaders: {
    'x-auth-token': 'dummy',
  },
});

export class TwinklyApiClient implements DeviceDriver {
  readonly supportedModes = DeviceModeSchema.options;
  private readonly baseUrl: string;
  private readonly clientNoAuth: ApiNoAuthClientType;
  private authenticationToken: string | null = null;
  private readonly client: ApiClientType;
  private lastGestaltResponse: GestaltResponseType | null = null;

  constructor(private readonly ip: string) {
    this.baseUrl = 'http://' + ip;
    this.clientNoAuth = initClient(apiContract, {
      baseUrl: this.baseUrl,
      throwOnUnknownStatus: true,
      api: this.createApiFetcherWithErrorHandling(),
    });
    // Initialize authenticated client with custom fetcher
    // Note: We don't use baseHeaders because the custom fetcher adds the token dynamically
    this.client = initClient(apiContract, {
      baseUrl: this.baseUrl,
      throwOnUnknownStatus: true,
      api: this.createApiFetcherWithRetry(),
      jsonQuery: true,
    });
  }

  /**
   * Log request with appropriate level based on body size (trace for >2k bytes, debug otherwise)
   */
  private logRequest(args: Parameters<ApiFetcher>[0]) {
    const bodySize = args.body ? JSON.stringify(args.body).length : 0;
    if (bodySize > 2000) {
      logger.debug(`Making request to ${args.method} ${args.path}`);
      logger.withMetadata({ body: args.body }).trace(`Making request to ${args.method} ${args.path}`);
    } else {
      logger.withMetadata({ body: args.body }).debug(`Making request to ${args.method} ${args.path}`);
    }
  }

  /**
   * Helper to make a request using tsRestFetchApi and wrap network errors with DeviceUnreachableError
   */
  private async fetchWithErrorHandling(
    args: Parameters<ApiFetcher>[0]
  ): Promise<{ status: number; body: any; headers: any }> {
    try {
      return await tsRestFetchApi({
        ...args,
        fetchOptions: {
          ...args.fetchOptions,
          // Only apply default timeout if no signal is already provided
          signal: args.fetchOptions?.signal || AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        },
      });
    } catch (error) {
      // Wrap network errors with DeviceUnreachableError
      if (isNetworkError(error)) throw new DeviceUnreachableError(this.ip, error);
      throw error;
    }
  }

  /**
   * Simple API fetcher that wraps network errors with DeviceUnreachableError
   */
  private createApiFetcherWithErrorHandling(): ApiFetcher {
    return async (args) => {
      this.logRequest(args);
      return await this.fetchWithErrorHandling(args);
    };
  }

  private async uploadMovieFile(
    path: string,
    movie: MovieFile,
    signal: AbortSignal,
    onProgress: (bytesSent: number, bytesTotal: number) => void
  ): Promise<unknown> {
    await this.ensureAuthenticated();
    signal.throwIfAborted();
    try {
      return await uploadMovieFile({
        url: `${this.baseUrl}${path}`,
        headers: {
          'x-auth-token': this.authenticationToken!,
          'Content-Type': 'application/octet-stream',
        },
        filePath: movie.path,
        byteLength: movie.byteLength,
        signal,
        onProgress,
      });
    } catch (error) {
      signal.throwIfAborted();
      if (isNetworkError(error)) throw new DeviceUnreachableError(this.ip, error);
      throw error;
    }
  }

  /**
   * Custom API fetcher that handles 401 responses by clearing token, re-logging in, and retrying once
   * Also wraps network errors with DeviceUnreachableError for better error handling
   */
  private createApiFetcherWithRetry(): ApiFetcher {
    return async (args) => {
      // Add auth token to headers if available
      const argsWithAuth = {
        ...args,
        headers: {
          ...args.headers,
          ...(this.authenticationToken ? { 'x-auth-token': this.authenticationToken } : {}),
        },
      };

      // Make the initial request
      this.logRequest(args);
      const response = await this.fetchWithErrorHandling(argsWithAuth);

      // If we get a 401, attempt to recover by re-authenticating and retrying once
      if (response.status === 401) {
        logger.debug('Received 401 Unauthorized. Clearing token and re-authenticating');

        // Clear the invalid token
        this.authenticationToken = null;

        // Re-authenticate
        await this.login();

        // Retry the original request with the new token
        logger.debug('Retrying request with new token');
        const retryArgs = {
          ...args,
          headers: {
            ...args.headers,
            'x-auth-token': this.authenticationToken!,
          },
        };

        return await this.fetchWithErrorHandling(retryArgs);
      }

      return response;
    };
  }

  getIp(): string {
    return this.ip;
  }

  private async ensureGestaltFetched() {
    if (!this.lastGestaltResponse) {
      await this.gestalt();
    }
  }
  private async ensureAuthenticated() {
    if (!this.authenticationToken) {
      await this.login();
    }
  }

  async gestalt() {
    logger.debug('Fetching device gestalt');
    const result = await this.clientNoAuth.gestalt();
    expect200(result);
    expect1000(result.body);
    logger.withMetadata({ response: result.body }).trace('Gestalt Response validated');
    this.lastGestaltResponse = result.body;
    return result.body;
  }

  async getSummary() {
    await this.ensureAuthenticated();
    logger.debug('Fetching device summary');
    const result = await this.client.summary();
    expect200(result);
    expect1000(result.body);
    logger.withMetadata({ response: result.body }).trace('Summary Response validated');
    return result.body;
  }

  private async login() {
    logger.debug('Sending login request with challenge');
    const loginResult = await this.clientNoAuth.login({
      body: {
        challenge: challenge,
      },
    });
    expect200(loginResult);
    expect1000(loginResult.body);
    logger.withMetadata({ response: loginResult.body }).debug('Login Response validated');
    this.authenticationToken = loginResult.body.authentication_token;

    logger.debug('Sending verify request');
    const verifyResult = await this.client.verify({
      body: {
        'challenge-response': loginResult.body['challenge-response'],
      },
    });
    expect200(verifyResult);
    expect1000(verifyResult.body);
    logger.withMetadata({ response: verifyResult.body }).debug('Verify Response validated');
  }

  async setMode(mode: DeviceModeType) {
    await this.ensureAuthenticated();

    logger.debug(`Setting device mode to "${mode}"`);
    const result = await this.client.setMode({
      body: {
        mode,
      },
      fetchOptions: mode === 'movie' ? movieCommandTimeout() : undefined,
    });
    expect200(result);
    expect1000((result as any).body);
    logger.withMetadata({ response: (result as any).body }).debug('Set Mode Response validated');
  }

  async setBrightnessAbsolute(value: number) {
    await this.ensureAuthenticated();
    logger.debug(`Setting brightness to absolute value ${value}`);
    const result = await this.client.setBrightness({
      body: {
        mode: EnabledDisabledSchema.enum.enabled,
        type: AbsoluteOrRelativeSchema.enum.A,
        value,
      },
    });
    expect200(result);
    expect1000((result as any).body);
    logger.withMetadata({ response: (result as any).body }).debug('Set Brightness Response validated');
  }

  async setSaturationAbsolute(value: number) {
    await this.ensureAuthenticated();
    logger.debug(`Setting saturation to absolute value ${value}`);
    const result = await this.client.setSaturation({
      body: {
        mode: EnabledDisabledSchema.enum.enabled,
        type: AbsoluteOrRelativeSchema.enum.A,
        value,
      },
    });
    expect200(result);
    expect1000((result as any).body);
    logger.withMetadata({ response: (result as any).body }).debug('Set Saturation Response validated');
  }

  async listMovies() {
    await this.ensureAuthenticated();
    logger.debug('Listing movies');
    const result = await this.client.listMovies({ fetchOptions: movieCommandTimeout() });
    if (result.status === 404) return null;
    expect200(result);
    expect1000(result.body);
    return ListMoviesResponseSchema.parse(result.body);
  }

  async deleteMovie(id: number): Promise<void> {
    await this.ensureAuthenticated();
    logger.debug(`Deleting movie ${id}`);
    const result = await this.client.deleteMovie({ params: { id }, fetchOptions: movieCommandTimeout() });
    expect200(result);
    expect1000(result.body);
  }

  async deleteAllMovies(): Promise<void> {
    await this.ensureAuthenticated();
    logger.debug('Deleting all movies');
    const result = await this.client.deleteAllMovies({ fetchOptions: movieCommandTimeout() });
    expect200(result);
    expect1000(result.body);
  }

  /** Returns the selected movie, or null if none is selected. */
  async getCurrentMovie() {
    await this.ensureAuthenticated();
    try {
      const result = await this.client.getCurrentMovie({ fetchOptions: movieCommandTimeout() });
      if (result.status === 204 || result.status === 404) return null;
      expect200(result);
      expect1000(result.body);
      return result.body;
    } catch (error) {
      // With nothing selected the controller answers 204 as JSON, and parsing the empty body fails.
      if (error instanceof SyntaxError) return null;
      throw error;
    }
  }

  async getPlaylist() {
    await this.ensureAuthenticated();
    const result = await this.client.getPlaylist();
    if (result.status === 404) return null;
    expect200(result);
    expect1000(result.body);
    return PlaylistResponseSchema.parse(result.body);
  }

  async getFirmwareVersion() {
    const result = await this.clientNoAuth.firmwareVersion();
    expect200(result);
    expect1000(result.body);
    return FirmwareVersionResponseSchema.parse(result.body);
  }

  async getLayout() {
    await this.ensureAuthenticated();
    logger.debug('Fetching LED layout');
    const result = await this.client.getLayout();
    expect200(result);
    expect1000(result.body);
    logger.withMetadata({ response: result.body }).debug('Get Layout Response validated');
    return result.body;
  }

  async getLedConfig() {
    await this.ensureAuthenticated();
    logger.debug('Fetching LED config');
    const result = await this.client.getLedConfig();
    expect200(result);
    expect1000(result.body);
    logger.withMetadata({ response: result.body }).debug('Get LED Config Response validated');
    return result.body;
  }

  async sendLedValues(ledValues: number[]) {
    await this.ensureGestaltFetched();
    await this.ensureAuthenticated();

    logger.withMetadata({ ledCount: ledValues.length / 3 }).trace('Sending LED values over UDP');
    await sendLedValues(
      {
        authentication_token: this.authenticationToken!,
        led_count: this.lastGestaltResponse!.number_of_led,
        led_values: ledValues,
      },
      UDP_PORT,
      this.ip
    );
  }

  async postMovieFull(
    movie: MovieFile,
    signal: AbortSignal,
    onProgress: (bytesSent: number, bytesTotal: number) => void
  ): Promise<MovieFullResponseType> {
    const result = apiContract.postMovieFull.responses[200].parse(
      await this.uploadMovieFile(apiContract.postMovieFull.path, movie, signal, onProgress)
    );
    expect1000(result);
    return result;
  }

  async createMovieEntry(body: CreateMovieEntryRequest): Promise<void> {
    await this.ensureAuthenticated();
    const response = await this.client.createMovieEntry({ body, fetchOptions: movieCommandTimeout() });
    if (response.status === 406) throw new MovieEntryRejectedError();
    expect200(response);
    expect1000(response.body);
  }

  async postLibraryMovieFull(
    movie: MovieFile,
    signal: AbortSignal,
    onProgress: (bytesSent: number, bytesTotal: number) => void
  ): Promise<void> {
    const result = apiContract.postLibraryMovieFull.responses[200].parse(
      await this.uploadMovieFile(apiContract.postLibraryMovieFull.path, movie, signal, onProgress)
    );
    expect1000(result);
  }

  async setCurrentMovie(id: number): Promise<void> {
    await this.ensureAuthenticated();
    const result = await this.client.setCurrentMovie({ body: { id }, fetchOptions: movieCommandTimeout() });
    // The XLED reference and Python client use different paths for selecting a movie.
    const response =
      result.status === 404
        ? await this.client.setCurrentMovieAlternate({ body: { id }, fetchOptions: movieCommandTimeout() })
        : result;
    expect200(response);
    expect1000(response.body);
  }

  async getLedMovieConfig() {
    await this.ensureAuthenticated();
    logger.debug('Fetching LED movie config');
    const result = await this.client.getLedMovieConfig();
    expect200(result);
    expect1000(result.body);
    logger.withMetadata({ response: result.body }).debug('Get LED Movie Config Response validated');
    return result.body;
  }

  async setLedMovieConfig(config: SetLedMovieConfigRequestType) {
    await this.ensureAuthenticated();
    logger.debug('Setting LED movie config');
    const result = await this.client.setLedMovieConfig({
      body: config,
      fetchOptions: movieCommandTimeout(),
    });
    expect200(result);
    expect1000(result.body);
    logger.withMetadata({ response: result.body }).debug('Set LED Movie Config Response validated');
  }

  async getLedEffects() {
    await this.ensureAuthenticated();
    logger.debug('Fetching LED effects');
    const result = await this.client.getLedEffects();
    expect200(result);
    expect1000(result.body);
    logger.withMetadata({ response: result.body }).debug('Get LED Effects Response validated');
    return result.body;
  }

  async close() {
    await closeUdpSocket();
  }
}
