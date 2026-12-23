import { initClient, tsRestFetchApi, type ApiFetcher } from '@ts-rest/core';
import { backendApiContract, DEV_BACKEND_PORT } from '@sparkly/common';

// Create a type-safe client for the backend API
const getBaseUrl = () => {
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return import.meta.env.DEV ? `http://127.0.0.1:${DEV_BACKEND_PORT}` : 'http://localhost:3001';
};

const fetchDuringDev: ApiFetcher = async (args) => {
  let response = await tsRestFetchApi(args);
  for (let attempt = 0; attempt < 5; attempt++) {
    // The Vite proxy marks disconnects during backend restarts with Retry-After.
    if (args.method !== 'GET' || response.status !== 503 || response.headers.get('Retry-After') !== '1') break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
    response = await tsRestFetchApi(args);
  }
  return response;
};

export const backendClient = initClient(backendApiContract, {
  baseUrl: getBaseUrl(),
  baseHeaders: {},
  // Enable runtime validation to catch type mismatches
  jsonQuery: true,
  ...(import.meta.env.DEV && { api: fetchDuringDev }),
});

// Export types for convenience
export type {
  HelloResponse,
  GetInfoResponse,
  DeviceDebugResponse,
  SetModeRequest,
  SetModeResponse,
  SystemInfoResponse,
  MovieTaskProgressResponse,
  GetMovieStatusResponse,
  DebugEffectsResponse,
} from '@sparkly/common';
