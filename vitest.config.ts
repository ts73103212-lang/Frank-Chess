import { defineConfig } from 'vitest/config';

// tests/e2e は Playwright が動かす（npm run e2e）。ここでは画面を使わない試験だけを回す
export default defineConfig({
  test: { include: ['tests/unit/**/*.test.ts'] },
});
