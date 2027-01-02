// node tools/trailer/reel.mjs <出す所> <始> <終>   1こまずつ、仕上げの絵を書く。STILL=30,400 なら、その こま だけ
// SHOTS=撮った絵の置き場  PHONE=スマホの絵の置き場  FONT=書体の置き場
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import http from 'node:http';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const [out, from = '0', to] = process.argv.slice(2), { STILL, SHOTS, PHONE, FONT } = process.env;
const here = path.dirname(new URL(import.meta.url).pathname), root = path.resolve(here, '../..');
// 絵と書体を、ページへ渡すだけの小さな窓口
const roots = { shots: SHOTS, phone: PHONE, font: FONT };
const srv = http.createServer(async (q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]).slice(1), [top, ...rest] = p.split('/');
  try {
    let body, type = 'application/octet-stream';
    if (p === 'reel.html') (body = (await readFile(path.join(here, p), 'utf8')).replaceAll('__FONT__', '/font')), (type = 'text/html; charset=utf-8');
    else if (p === 'reel.js') (body = await readFile(path.join(here, p))), (type = 'text/javascript');
    else if (p === 'city.js') (body = stripTypeScriptTypes(await readFile(path.join(root, 'src/data/cities.ts'), 'utf8'))), (type = 'text/javascript');
    else if (roots[top] && !rest.includes('..')) (body = await readFile(path.join(roots[top], ...rest))), (type = top === 'font' ? 'font/ttf' : p.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
    else throw 0;
    r.writeHead(200, { 'content-type': type }).end(body);
  } catch { r.writeHead(404).end(); }
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
p.on('pageerror', (e) => console.error('画面の失敗:', e.message));
await p.goto(`http://127.0.0.1:${srv.address().port}/reel.html`);
await p.waitForFunction(() => window.frameAt);
await p.evaluate(() => Promise.all(['700 40px Z', '900 40px Z'].map((f) => document.fonts.load(f, 'あ'))));
await mkdir(out, { recursive: true });
const end = to ? +to : await p.evaluate(() => TOTAL), list = STILL ? STILL.split(',').map(Number) : Array.from({ length: end - +from }, (_, i) => +from + i);
const missing = new Set();
for (const n of list) {
  for (const m of await p.evaluate(([n, o]) => frameAt(n, o), [n, { dir: '/shots', phone: '/phone', loose: !!STILL }])) missing.add(m.split('/')[2]);
  await writeFile(`${out}/${String(n).padStart(5, '0')}.jpg`, await p.screenshot({ type: 'jpeg', quality: 96 }));
}
if (missing.size) console.log('まだ無いカット:', [...missing].join(' '));
await b.close();
srv.close();
