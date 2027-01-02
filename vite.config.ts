import { readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { glbToJson } from './src/core/gltfjson.ts';
import { offline } from './tools/offline/list.ts';

/** 公開先が .glb を受け付けないとき用（--mode artifact）。組み立てたあとで、モデルを JSON の glTF に置き換える */
const modelsAsJson = (): Plugin => {
  let dir = '';
  return {
    name: 'models-as-json',
    apply: 'build',
    configResolved(c) {
      dir = resolve(c.root, c.build.outDir, 'assets/models');
    },
    closeBundle() {
      for (const f of readdirSync(dir).filter((x) => x.endsWith('.glb'))) {
        writeFileSync(resolve(dir, f.replace(/\.glb$/, '.gltf.json')), JSON.stringify(glbToJson(new Uint8Array(readFileSync(resolve(dir, f))))));
        unlinkSync(resolve(dir, f));
      }
    },
  };
};

/** ほかのページの枠の中で開く公開先では、ホーム画面に置くための物は使われない。タグごと外す */
const noHomeScreen = (): Plugin => {
  let out = '';
  return {
    name: 'no-home-screen',
    apply: 'build',
    configResolved(c) {
      out = resolve(c.root, c.build.outDir);
    },
    transformIndexHtml: (html) => html.replace(/\s*<link rel="(manifest|icon|apple-touch-icon)"[^>]*>/g, ''),
    closeBundle() {
      for (const f of ['manifest.webmanifest', 'icons']) rmSync(resolve(out, f), { recursive: true, force: true });
    },
  };
};

/** 「100回の速さテスト」だけのページ（VITE_START=speed）の、題名と説明 */
const speedPage = (): Plugin => ({
  name: 'speed-page',
  transformIndexHtml: (html) =>
    html
      .replace(/<title>[^<]*<\/title>/, '<title>100回の速さテスト</title>')
      .replace(/(name="claude:search"\s+content=")[^"]*/, '$1コーギーのフランクと、ボールをリフティングで打ち合う、反射神経のテストです。つづくまで・40球・もっと速い40球の3つから選び、画面をタップして返します。終わると、押す時刻のずれと、100回つづく見こみが出ます。'),
});

/** 「大会の見本」のページ（VITE_START=cup）の、題名と説明 */
const cupPage = (): Plugin => ({
  name: 'cup-page',
  transformIndexHtml: (html) =>
    html
      .replace(/<title>[^<]*<\/title>/, '<title>大会の見本</title>')
      .replace(/(name="claude:search"\s+content=")[^"]*/, '$1コーギーのフランクが、友だちの犬とボールをリフティングで打ち合う、勝ち抜きの大会の見本です。画面をタップして返し、4試合勝つと優勝。「場面をえらぶ」から、とちゅうのラリーや決勝も、すぐに始められます。'),
});

/** 「場面チェック」のページ（VITE_START=check）の、題名と説明 */
const checkPage = (): Plugin => ({
  name: 'check-page',
  transformIndexHtml: (html) =>
    html
      .replace(/<title>[^<]*<\/title>/, '<title>フランクチェス 場面チェック</title>')
      .replace(/(name="claude:search"\s+content=")[^"]*/, '$1「フランクチェス」の確認用のページです。中身は遊ぶためのページと同じで、「場面をえらぶ」から、街・対局・リフティング・エンディングなど、どの場面へもすぐに飛べます。画面のいちばん上に、速さと場所が出ます。遊ぶためのページの記録には、さわりません。'),
});

// base を相対にして、どの階層に置いても（静的ホスティングでもローカルでも）動くようにする
export default defineConfig(({ mode }) => ({
  base: './',
  worker: { format: 'es' },
  plugins: [...(mode === 'artifact' ? [modelsAsJson(), noHomeScreen()] : [offline()]), ...(process.env.VITE_START === 'speed' ? [speedPage()] : []), ...(process.env.VITE_START === 'cup' ? [cupPage()] : []), ...(process.env.VITE_START === 'check' ? [checkPage()] : [])],
  build: {
    // iOS 15 と、2021年ごろの Android の Chrome でも、書き方の古さで止まらないようにする
    target: ['es2021', 'safari15', 'chrome94', 'firefox98'],
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
  },
}));
