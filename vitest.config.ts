import { defineConfig } from 'vitest/config';

// tests/e2e は Playwright が動かす（npm run e2e）。ここでは画面を使わない試験だけを回す
export default defineConfig({
  // 制限時間は、止まってしまった試験を見つけるためだけのもの。速さは測らない（ほかの重い処理と同時でも、時間切れで落とさない）
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 300_000, hookTimeout: 300_000 },
});
