// node tools/trailer/film.mjs <出す所> <場面…>   STILL=0,24,47 なら、その こま だけを jpg で。FUR=low DPR=1 で下見
import { film, FPS, studio } from './rig.mjs';
import { access, readFile, writeFile } from 'node:fs/promises';

const [out, ...ids] = process.argv.slice(2), { STILL, FUR = 'high', DPR = '2' } = process.env, still = STILL?.split(',').map(Number);
const { p, close } = await studio({ dpr: +DPR, fur: FUR, w: +(process.env.W ?? 960), h: +(process.env.H ?? 540) });
for (const s of ['shots-walk.js', 'shots-play.js', 'shots-void.js', 'shots-end.js']) await p.addScriptTag({ content: await readFile(new URL(s, import.meta.url), 'utf8').catch(() => '//') });
for (const id of ids) {
  if (!still && await access(`${out}/${id}/log.json`).then(() => true, () => false)) continue; // 撮れているカットは、飛ばす
  const t = Date.now();
  await p.evaluate(() => __v.free());
  const { sec, pre = 0, ui = false } = await p.evaluate(async (id) => { const s = SHOTS[id]; await s.setup(); return { sec: s.sec, pre: s.pre, ui: s.ui }; }, id);
  await p.evaluate((pre) => { __v.hold(); T.start(pre); }, pre);
  const run = Math.round(pre * FPS);
  for (let i = 0; i < run; i++) await p.evaluate(([d, skip]) => (skip ? T.skip(d) : T.snap(d, false)), [1 / FPS, i < run - 4]);
  if (ui) await p.evaluate(() => (fc.ui.style.visibility = ''));
  await film(p, `${out}/${id}${still ? '_%.jpg' : '/%.jpg'}`, still ? (Math.max(...still) + 1) / FPS : sec, { ui, still, each: async (i) => p.evaluate(([id, i]) => SHOTS[id].each?.(i), [id, i]) });
  if (!still) await writeFile(`${out}/${id}/log.json`, JSON.stringify(await p.evaluate(() => T.log)));
  console.log(id, ((Date.now() - t) / 1000).toFixed(0) + '秒', await p.evaluate(() => `細かさ${fc.gfx.scale} 例外なし`));
}
await close();
