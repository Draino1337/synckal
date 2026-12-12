import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:39561', reducedMotion: 'reduce' },
  webServer: { command: 'node e2e/serve.mjs', url: 'http://127.0.0.1:39561/api/rooms' },
});
