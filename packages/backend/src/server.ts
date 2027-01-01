import express from 'express';
import cors from 'cors';
import { logger, logError } from './logger';
import { backendApiContract, DEV_BACKEND_PORT } from '@sparkly/common';
import { registerRoutes } from './TypedHandler';
import { tryToConnectAll } from './DeviceList';
import { apiRoutes } from './ApiRoutes';
import { initializeState, resumeDevelopmentPlayback } from './StateManager';
import { ensurePortAvailable, listenWithPortCheck } from './utils/ServerUtils';

// Bail out early if another instance is already running
await ensurePortAvailable(DEV_BACKEND_PORT);

const app = express();

// Enable CORS for frontend
app.use(cors());
app.use(express.json());

// Register all API routes (shared with production server)
registerRoutes(app, backendApiContract, apiRoutes);

listenWithPortCheck(app, DEV_BACKEND_PORT, () => {
  initializeState({ development: true });
  logger.info(`Backend server running on http://localhost:${DEV_BACKEND_PORT}`);

  tryToConnectAll(resumeDevelopmentPlayback).catch((error: unknown) => {
    logError(error).error('Failed to refresh device aliases on startup');
  });
});
