// 組み立て済みのゲームを開く共通の部品。使い方: import { open } from './srv.mjs'
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
const require = createRequire('/home/user/Frank-Chess/');
const { chromium } = require('playwright');
const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg' };
export async function serve(root = process.env.WWW ?? '/tmp/fc/lift/www') {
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
  p.on('console', (m) => m.type() === 'error' && console.log('記録', m.text()));
  await p.goto(`${url}/game/index.html?debug`);
  await booted(p);
  return p;
}
export const booted = (p) => p.waitForFunction(() => !document.getElementById('boot') && typeof fc !== 'undefined', null, { timeout: 90000 });
export async function seed(p, patch) {
  await p.evaluate((x) => { Object.assign(fc.save.data, x); fc.save.save(); fc.persist = () => undefined; fc.mode = null; }, patch);
  await p.reload();
  await booted(p);
}
