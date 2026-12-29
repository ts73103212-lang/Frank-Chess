import { defineConfig } from 'vite';

// base を相対にして、どの階層に置いても（静的ホスティングでもローカルでも）動くようにする
export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
  },
});
