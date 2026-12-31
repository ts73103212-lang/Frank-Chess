// CITY=bari node borders.mjs   街へ入る幕の長さと、場所の境目で何を読んだかをはかる（CITY なしはローマ。先に build.sh。1街1分ほど）
// 合格: 持っている場所が全部（3/3 など）、絵の合計が 110 MB まで、歩いている間に新しく送った物が、どれも 0。
// 骨の動きや字の札のような、毎こま送る小さな物（60 KB まで）は数えない
// ここに GPU は無いので、秒とミリ秒は、直す前と後をくらべるためだけに使う
import { booted, launch, seed, serve, start } from './srv.mjs';
const city = process.env.CITY ?? 'roma', S = await serve(), b = await launch();
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'ja-JP' })).newPage();
p.on('pageerror', (e) => console.log('例外', e.message));
// 描画の口と、絵を縮める係へ送った物を、全部書きとめる
await p.addInitScript(() => {
  const sent = (window.__sent = []), note = (kind, n) => sent.push([performance.now(), kind, n]), big = (kind, n) => n > 60_000 && note(kind, n);
  const wrap = (o, f, look) => { const was = o[f]; o[f] = function (...a) { look(a); return was.apply(this, a); }; };
  const bytes = (v) => v?.byteLength ?? (v?.width ? v.width * v.height * 4 : 0), gl = WebGL2RenderingContext.prototype;
  for (const f of ['texImage2D', 'texSubImage2D', 'compressedTexImage2D', 'compressedTexSubImage2D']) wrap(gl, f, (a) => big('絵', bytes(a.findLast((x) => x && typeof x === 'object' && (x.byteLength || x.width)))));
  wrap(gl, 'bufferData', (a) => big('形', bytes(a[1])));
  wrap(gl, 'linkProgram', () => note('描き方', 1));
  wrap(Worker.prototype, 'postMessage', (a) => a[0]?.blob && note('縮め', 1));
});
await p.goto(`${S.url}/game/index.html?debug`);
await booted(p);
await p.evaluate(() => { fc.save.data.settings.fps = true; });
await seed(p, start(process.env.CITY ? null : { x: 0, z: 1, yaw: 0 }));
await p.waitForTimeout(3000);
const t0 = await p.evaluate(() => performance.now());
await p.locator('.btn', { hasText: 'つづきから' }).first().tap();
await p.waitForFunction((c) => fc.mode?.name === 'walk' && fc.stage.world.city === c && !fc.veilEl.classList.contains('on'), city, { timeout: 60000 });
const t1 = await p.evaluate(() => performance.now());
// 着いた所から、となりへ、となりへ。どの場所も、いちばん広い範囲のまん中まで歩く
const r = await p.evaluate(async () => {
  const st = fc.stage, w = st.world, t = w.town, at = st.frank.root.position, nap = (ms) => new Promise((f) => setTimeout(f, ms));
  const order = [w.area], steps = [], frames = [], t0 = performance.now();
  for (const a of order) for (const n of t.areas[a].near) if (!order.includes(n)) order.push(n);
  let on = true;
  void (async () => { for (let last = t0; on; ) { const n = await new Promise(requestAnimationFrame); frames.push(n - last); last = n; } })();
  const wide = (z) => (z.disc ? 3 * z.disc[2] ** 2 : (z.rect[1] - z.rect[0]) * (z.rect[3] - z.rect[2]));
  for (const n of order.slice(1)) {
    const z = t.zones.filter((q) => q.area === n).sort((a, b) => wide(b) - wide(a))[0], from = performance.now();
    const [x, y] = z.disc ?? [(z.rect[0] + z.rect[1]) / 2, (z.rect[2] + z.rect[3]) / 2], there = () => w.area === n && Math.hypot(at.x - x, at.z - y) < 2.5;
    while (!there() && performance.now() - from < 40000 && fc.mode?.name === 'walk') { if (w.isOpen(n) && !fc.mode.walker.walking) fc.mode.walker.goTo(x, y); await nap(200); }
    steps.push(there() ? n : `${n}（歩いては行けない。いま ${w.area}）`);
    await nap(2500);
  }
  on = false;
  const mb = [...document.querySelectorAll('*')].map((e) => (e.children.length ? null : e.textContent.match(/(\d+)MB/))).find(Boolean)?.[1];
  return { t0, t1: performance.now(), steps, frames: frames.slice(1), open: `${order.filter((n) => w.isOpen(n)).length}/${order.length}`, mb, sent: window.__sent };
});
const walk = r.sent.filter(([t]) => t >= r.t0 && t <= r.t1), sum = (k) => walk.filter((l) => l[1] === k).reduce((a, l) => a + l[2], 0);
console.log(`${city}: 幕 ${((t1 - t0) / 1000).toFixed(1)}秒 | 持っている場所 ${r.open}、絵 ${r.mb} MB | 歩いた ${r.steps.join(' → ')}`);
console.log(`  歩いている間: 絵 ${(sum('絵') / 1e6).toFixed(1)} MB、形 ${(sum('形') / 1e6).toFixed(1)} MB、縮め ${sum('縮め')} 枚、描き方 ${sum('描き方')} つ | いちばん長いこま ${r.frames.sort((a, b) => b - a).slice(0, 4).map(Math.round).join('・')} ms`);
await b.close();
S.close();
