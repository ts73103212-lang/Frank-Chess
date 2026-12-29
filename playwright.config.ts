import { defineConfig } from '@playwright/test';

/**
 * 組み立て済みのものを、相対パスで動くか確かめるために /game/ の下で配って試す。
 * 描画はソフトウェア（SwiftShader）なので、ここで出る fps は実機の目安にならない。
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 100_000,
  fullyParallel: true,
  workers: 2,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173/game/',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
    locale: 'ja-JP',
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] },
  },
  webServer: {
    command: 'npx vite build --base ./ --outDir .e2e/game --emptyOutDir && npx vite build --config viewer/vite.config.ts --mode artifact --outDir ../.e2e/viewer && npx vite preview --base / --outDir .e2e --port 4173 --strictPort',
    url: 'http://localhost:4173/game/index.html',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
