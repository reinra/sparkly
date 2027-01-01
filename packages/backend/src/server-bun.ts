import express from 'express';
import cors from 'cors';
import { logger, logError } from './logger';
import { backendApiContract } from '@sparkly/common';
import { registerRoutes } from './TypedHandler';
import { tryToConnectAll } from './DeviceList';
import { apiRoutes } from './ApiRoutes';
import { openBrowser } from './utils/BrowserUtils';
import { flushPendingState, initializeState } from './StateManager';
import {
  ensurePortAvailable,
  listenWithPortCheck,
  productionBrowserUrl,
  productionHost,
  registerShareAddressRoute,
} from './utils/ServerUtils';
import { claimSingleInstanceControl } from './utils/SingleInstanceControl';

// @ts-ignore
import { handler } from '../../frontend/build/handler.js';
// @ts-ignore
import { assets } from './generated/assets';

const PORT = 3001;

let stopRunningServer: (() => void) | undefined;
try {
  await claimSingleInstanceControl(() => {
    if (stopRunningServer) stopRunningServer();
    else process.exit(0);
  });
} catch (error) {
  logError(error).error('Could not claim the Sparkly instance control port');
  process.exit(1);
}

// An older executable, a dev server, or another application may still own the HTTP port.
await ensurePortAvailable(PORT, productionHost);

const app = express();

// Enable CORS for frontend
app.use(cors());
app.use(express.json());

// Register all API routes
registerRoutes(app, backendApiContract, apiRoutes);
registerShareAddressRoute(app, () => server.address());

// Serve Static Assets from Embedded Bun Bundle
app.use(async (req, res, next) => {
  const url = req.path;
  const assetPath = assets[url];

  if (assetPath) {
    try {
      const file = Bun.file(assetPath);

      // Handle MIME Types
      if (file.type) {
        res.type(file.type);
      } else if (url.endsWith('.css')) {
        res.type('text/css');
      } else if (url.endsWith('.js')) {
        res.type('application/javascript');
      } else if (url.endsWith('.html')) {
        res.type('text/html');
      }

      const content = await file.arrayBuffer();
      res.send(Buffer.from(content));
      return;
    } catch (e) {
      logger.error(`Failed to serve asset: ${url}`, e);
      // Continue to next middleware
    }
  }
  next();
});

// Register SvelteKit Handler
// The handler will take care of SSR and other routes
app.use(handler);

const server = listenWithPortCheck(
  app,
  PORT,
  () => {
    initializeState();
    const url = productionBrowserUrl(PORT);
    logger.info(`Bundled server running on ${url}`);
    logger.info(`Embedded assets loaded: ${Object.keys(assets).length} files`);

    if (process.env.BUILD_DATE) {
      logger.info(`Build Date: ${process.env.BUILD_DATE}`);
    }

    // Open browser after a short delay
    const browserTimer = setTimeout(() => openBrowser(url), 1000);

    let stopping = false;
    stopRunningServer = () => {
      if (stopping) return;
      stopping = true;
      clearTimeout(browserTimer);
      logger.info('Closing Sparkly and saving state for the next launch');

      const finish = () => {
        clearTimeout(deadline);
        flushPendingState();
        process.exit(0);
      };
      const deadline = setTimeout(finish, 2000);
      server.close(finish);
    };

    tryToConnectAll().catch((error: unknown) => {
      logError(error).error('Failed to refresh device aliases on startup');
    });
  },
  productionHost
);
