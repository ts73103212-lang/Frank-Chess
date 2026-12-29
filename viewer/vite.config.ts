import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { glbToJson } from '../src/core/gltfjson.ts';
import { SAMPLES } from './dogs.ts';

const here = dirname(fileURLToPath(import.meta.url)), pub = resolve(here, '../public');
/** どの犬のページを作るか。DOG=daniele npm run build:viewer のように選ぶ */
const dog = (process.env.DOG || 'frank') as keyof typeof SAMPLES, me = SAMPLES[dog];
if (!me) throw new Error(`DOG=${dog} は viewer/dogs.ts に無い（あるのは ${Object.keys(SAMPLES).join(', ')}）`);

/** 見本ページが実際に使う資源だけを写す。3Dモデルは、公開先が受け付ける JSON の glTF にする */
const FILES = [
  `models/${dog}.glb`, 'models/rome_garden.glb', 'models/rome.json',
  'textures/rome_garden_a.webp', 'textures/rome_garden_b.webp', 'textures/rome_garden_sun.jpg', 'textures/rome_garden_amb.jpg', 'textures/foliage.webp',
  'textures/pano_garden_far.jpg', 'textures/pano_garden_near.webp', 'textures/rome_floor.jpg', 'textures/rome_floor_gloss.jpg', 'textures/grass.jpg',
  `portraits/${dog}_full.webp`, 'fonts/zenmaru-700.woff2', 'fonts/zenmaru-900.woff2', 'fonts/OFL.txt',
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
      // 見本ページは、新しい造形（版2）の犬だけを受け付ける
      if (!readFileSync(resolve(pub, `assets/models/${dog}.glb`)).includes('"v":2')) throw new Error(`models/${dog}.glb は、まだ仮のモデル。先に tools/dogs/build.py ${dog} で作る`);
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
  define: { __DOG__: JSON.stringify(dog) },
  plugins: [copyAssets(), { name: 'dog-words', transformIndexHtml: (html) => html.replaceAll('%DOG_NAME%', me.name).replaceAll('%DOG_WHO%', me.who) }],
  build: {
    outDir: resolve(here, '../dist-viewer'),
    emptyOutDir: true,
    copyPublicDir: false,
    target: ['es2021', 'safari15', 'chrome94', 'firefox98'],
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
  },
});
