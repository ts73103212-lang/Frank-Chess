// トレーラーの撮影台。組み立てたゲームを開き、時計を1こまずつ進めて撮る
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { launch, serve } from '../world/look/srv.mjs';

export const FPS = 30;
const here = (f) => new URL(f, import.meta.url).pathname;

/** 開いて、題名まで待つ。fur は毛の細かさ（'high' | 'mid' | 'low'） */
export async function studio({ w = 960, h = 540, dpr = 2, fur = 'high', query = 'debug&check' } = {}) {
  const S = await serve(), b = await launch();
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, locale: 'ja-JP' }), p = await c.newPage();
  p.on('pageerror', (e) => console.log('例外', e.message));
  p.on('response', (r) => r.status() === 404 && console.log('無い', r.url()));
  await p.addInitScript(await readFile(here('clock.js'), 'utf8'));
  await p.goto(`${S.url}/game/index.html?${query}`);
  await p.waitForFunction(() => !document.getElementById('boot') && typeof fc !== 'undefined', null, { timeout: 90000 });
  // 題名は、幕の裏で少し遅れて組み上がる。その前に場面を替えると、あとから上書きされる
  await p.waitForFunction(() => document.querySelector('.title') && fc.mode?.name === 'title' && !fc.veiled, null, { timeout: 90000 });
  await p.addScriptTag({ content: await readFile(here('stagehand.js'), 'utf8') });
  await p.evaluate((fur) => T.quality(fur), fur);
  return { p, close: async () => { await b.close(); S.close(); } };
}

/** sec 秒ぶんを、1こまずつ jpg で残す。out の % に番号が入る。ui: 画面の文字やボタンも写す。still: 下見に使う、こまの番号 */
export async function film(p, out, sec, { ui = false, fps = FPS, each, still } = {}) {
  await mkdir(out.replace(/\/[^/]*$/, ''), { recursive: true });
  await p.evaluate(() => __v.hold());
  const ext = (await p.evaluate(() => T.alpha)) && !ui ? 'webp' : 'jpg'; // すけた絵は webp
  for (let i = 0, n = Math.round(sec * fps); i < n; i++) {
    await each?.(i);
    let jpg;
    const shoot = !still || still.includes(i);
    if (ui) {
      await p.evaluate((d) => __v.step(d), 1 / fps);
      if (shoot) jpg = await p.screenshot({ type: 'jpeg', quality: 95 });
    } else jpg = Buffer.from(await p.evaluate(([d, s]) => T.snap(d, s), [1 / fps, shoot]), 'base64');
    if (shoot) await writeFile(out.replace('%', String(i).padStart(4, '0')).replace(/jpg$/, ext), jpg);
  }
}
