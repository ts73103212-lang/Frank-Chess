import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { glbToJson } from '../src/core/gltfjson.ts';

const here = dirname(fileURLToPath(import.meta.url)), pub = resolve(here, '../public');

/** 見本ページが実際に使う資源だけを写す。3Dモデルは、公開先が受け付ける JSON の glTF にする */
const FILES = [
  'models/frank.glb', 'models/rome_garden.glb', 'models/rome.json',
  'textures/rome_garden_a.webp', 'textures/rome_garden_b.webp', 'textures/rome_garden_sun.jpg', 'textures/rome_garden_amb.jpg', 'textures/foliage.webp',
  'textures/pano_garden_far.jpg', 'textures/pano_garden_near.webp', 'textures/rome_floor.jpg', 'textures/rome_floor_gloss.jpg', 'textures/grass.jpg',
  'portraits/frank_full.webp', 'fonts/zenmaru-700.woff2', 'fonts/zenmaru-900.woff2', 'fonts/OFL.txt',
];
const copyAssets = (): Plugin => {
  let out = '';
  return {
    name: 'copy-used-assets',
    apply: 'build',
    configResolved(c) {
      out = resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      for (const f of FILES) {
        const from = resolve(pub, 'assets', f), to = resolve(out, 'assets', f);
        mkdirSync(dirname(to), { recursive: true });
        if (f.endsWith('.glb')) writeFileSync(to.replace(/\.glb$/, '.gltf.json'), JSON.stringify(glbToJson(new Uint8Array(readFileSync(from)))));
        else copyFileSync(from, to);
      }
    },
  };
};

/** キャラクターの見本ページ。npm run viewer で開き、npm run build:viewer で dist-viewer/ に組み立てる */
export default defineConfig({
  root: here,
  base: './',
  publicDir: pub,
  server: { fs: { allow: [resolve(here, '..')] } },
  plugins: [copyAssets()],
  build: {
    outDir: resolve(here, '../dist-viewer'),
    emptyOutDir: true,
    copyPublicDir: false,
    target: ['es2021', 'safari15', 'chrome94', 'firefox98'],
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
  },
});
