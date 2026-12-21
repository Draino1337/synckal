import { defineConfig } from '@playwright/test';
// свой порт — чтобы несколько частей набора шли одновременно: E2E_PORT=39562 npx playwright test --shard=1/4
const base = 'http://127.0.0.1:' + (process.env.E2E_PORT || 39561);
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: { baseURL: base, reducedMotion: 'reduce' },
  webServer: { command: 'node e2e/serve.mjs', url: base + '/api/rooms' },
});
