import { defineConfig } from 'vite';

// base を相対にして、どの階層に置いても（静的ホスティングでもローカルでも）動くようにする
export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: {
    // iOS 15 と、2021年ごろの Android の Chrome でも、書き方の古さで止まらないようにする
    target: ['es2021', 'safari15', 'chrome94', 'firefox98'],
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
  },
});
