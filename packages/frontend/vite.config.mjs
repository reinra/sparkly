import { sveltekit } from '@sveltejs/kit/vite';
import { DEV_BACKEND_PORT } from '@sparkly/common';

const proxy = {
  '/api': `http://localhost:${DEV_BACKEND_PORT}`,
};

/** @type {import('vite').UserConfig} */
const config = {
  plugins: [sveltekit()],
  server: {
    port: 5173,
    proxy,
    open: process.platform === 'win32' ? 'http://localhost:5173' : true,
  },
  preview: { proxy },
};

export default config;
