// 組み立て済みのゲームを開く共通の部品。使い方: import { open } from './srv.mjs'
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
const require = createRequire('/home/user/Frank-Chess/');
const { chromium } = require('playwright');
const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg' };
// 組み立てたゲームの置き場所。先に build.sh を動かしておく
const HERE = new URL('../../../.cache/www', import.meta.url).pathname;
export async function serve(root = process.env.WWW ?? HERE) {
  const srv = createServer(async (q, r) => { try { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname); const b = await readFile(join(root, p)); r.writeHead(200, { 'content-type': type[extname(p)] ?? 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
  await new Promise((f) => srv.listen(0, f));
  return { url: `http://localhost:${srv.address().port}`, close: () => srv.close() };
}
export const launch = () => chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
export async function open(b, url, size, dpr = 1) {
  const [w, h] = size.split('x').map(Number);
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: true, isMobile: Math.min(w, h) < 700, locale: 'ja-JP' });
  const p = await c.newPage();
  p.on('pageerror', (e) => console.log('例外', e.message));
  p.on('response', (r) => r.status() === 404 && console.log('無い', r.url()));
  p.on('console', (m) => m.type() === 'error' && console.log('記録', m.text()));
  await p.goto(`${url}/game/index.html?debug${process.env.CITY?.startsWith('_') ? '&sample' : ''}`);
  await booted(p);
  return p;
}
export const booted = (p) => p.waitForFunction(() => !document.getElementById('boot') && typeof fc !== 'undefined', null, { timeout: 90000 });
/** CITY=<街> を付けると、その街に着いてあいさつがすんだ記録から始める */
export const start = (place, step = 'done') => {
  const c = process.env.CITY, base = { started: true, exp: 'rules', step, flags: { ticket: 1, lifted: 1 }, place };
  if (!c) return base;
  const done = Object.fromEntries((process.env.DONE ?? '').split(',').filter(Boolean).map((k) => [k, 1]));
  return { ...base, step: 'after', place: null, city: c, visited: ['roma', c], trips: { [c]: { done, flags: { met: 1 }, place, outcome: null } } };
};
export async function seed(p, patch) {
  await p.evaluate((x) => { Object.assign(fc.save.data, x); fc.save.save(); fc.persist = () => undefined; fc.mode = null; }, patch);
  await p.reload();
  await booted(p);
}
