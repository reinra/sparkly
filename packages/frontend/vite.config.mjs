import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { backendApiContract, DEV_BACKEND_PORT } from '../common/src/index.ts';

const backendUrl = `http://127.0.0.1:${DEV_BACKEND_PORT}`;
const commonAliases = [
  { find: /^@sparkly\/common$/, replacement: fileURLToPath(new URL('../common/src/index.ts', import.meta.url)) },
  {
    find: /^@sparkly\/common\/virtual-device$/,
    replacement: fileURLToPath(new URL('../common/src/VirtualDeviceModel.ts', import.meta.url)),
  },
];

/** @returns {import('vite').Plugin} */
function waitForBackend() {
  return {
    name: 'sparkly-dev-backend-readiness',
    async configureServer(server) {
      const { path, responses } = backendApiContract.hello;
      const deadline = Date.now() + 30_000;
      server.config.logger.info(`Waiting for the Sparkly backend at ${backendUrl}...`);
      while (Date.now() < deadline) {
        try {
          const response = await fetch(backendUrl + path, { signal: AbortSignal.timeout(1000) });
          if (response.ok && responses[200].safeParse(await response.json()).success) return;
        } catch {
          // The backend watcher may still be starting or restarting.
        }
        await delay(250);
      }
      throw new Error(
        `The Sparkly backend did not become ready at ${backendUrl}. Check npm run dev:backend for errors.`
      );
    },
  };
}

export default defineConfig(({ command, isPreview }) => {
  const isDev = command === 'serve' && !isPreview;
  return {
    plugins: isDev ? [waitForBackend(), sveltekit()] : [sveltekit()],
    ...(isDev && {
      resolve: { alias: commonAliases },
      optimizeDeps: { exclude: ['@sparkly/common', '@sparkly/common/virtual-device'] },
    }),
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': {
          target: backendUrl,
          configure(proxy) {
            proxy.on('error', (error, _request, response) => {
              if (!('writeHead' in response) || response.headersSent || response.writableEnded) return;
              if (error.code !== 'ECONNREFUSED' && error.code !== 'ECONNRESET') return;
              response
                .writeHead(503, { 'Content-Type': 'application/json', 'Retry-After': '1' })
                .end(JSON.stringify({ error: 'The Sparkly dev backend is unavailable. Check npm run dev:backend.' }));
            });
          },
        },
      },
      open: process.platform === 'win32' ? 'http://localhost:5173' : true,
    },
    preview: { proxy: { '/api': backendUrl } },
  };
});
