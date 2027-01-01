// 「大会の見本」で読まれるファイルを調べる。8つの会場を4つずつ、スマホとパソコンの大きさで遊ぶ（2つずつ同時に、約3分）。
//   node tools/lifting/cupcrawl.mjs [組み立てた所]   → .cache/cup-read.txt。組み立てた所に足りない物があれば、「無い」と出る
import { cpSync, rmSync, writeFileSync } from 'node:fs';
import { launch, open, serve } from '../world/look/srv.mjs';

const WWW = new URL('../../.cache/cupwww', import.meta.url).pathname, read = new Set();
rmSync(WWW, { recursive: true, force: true });
cpSync(process.argv[2] ?? new URL('../../dist-artifact', import.meta.url).pathname, `${WWW}/game`, { recursive: true });
const S = await serve(WWW), b = await launch();
async function play(size, grounds) {
  const p = await open(b, S.url, size);
  p.on('request', (r) => read.add(decodeURIComponent(new URL(r.url()).pathname).replace(/^\/game\//, '')));
  await p.reload();
  await p.waitForFunction(() => !document.getElementById('boot') && typeof fc !== 'undefined', null, { timeout: 90000 });
  await p.evaluate((g) => {
    fc.save.data.flags.cup = 1;
    fc.save.data.cup = { first: 'luca', seats: ['frank', 'fabio', 'ale', 'marco', 'rino', 'daniele', 'gianluigi', 'andrea'], grounds: g, scores: [], won: [], best: 0 };
  }, grounds);
  await p.waitForTimeout(600);
  await p.locator('.tile', { hasText: 'リフティング' }).tap().catch(() => p.locator('.tile', { hasText: 'リフティング' }).click());
  await p.waitForTimeout(600);
  await p.locator('#cup-door').click();
  for (let i = 0; i < 4; i++) {
    await p.locator('#cup-go').waitFor({ timeout: 40000 });
    await p.waitForTimeout(700);
    await p.locator('#cup-go').click();
    if (i) {
      await p.waitForTimeout(600); // 出たばかりの札は、押しても効かない（押しまちがいよけ）
      await p.locator('.cu-trick').last().click();
    }
    await p.waitForFunction(() => fc.mode?.name === 'lift' && !fc.mode.behind && !document.querySelector('.veil.on, .cu'), null, { timeout: 25000 });
    await p.evaluate(() => { fc.mode.o.auto = () => 0.004; });
    await p.waitForTimeout(3500);
    console.log(size, grounds[i], await p.evaluate(() => fc.mode.rival));
    await p.evaluate((n) => { Object.assign(fc.mode.match.score, { player: n, rival: 1 }); fc.mode.finish(true, 60); }, i === 3 ? 5 : 3);
    if (i < 3) {
      await p.locator('#result-next').waitFor({ timeout: 15000 });
      await p.waitForTimeout(500);
      await p.locator('#result-next').click();
    }
  }
  await p.locator('#crown-done').waitFor({ timeout: 20000 });
  await p.waitForTimeout(800);
  await p.locator('#crown-done').click();
  await p.waitForFunction(() => fc.mode?.name === 'title', null, { timeout: 40000 });
  await p.waitForTimeout(1500);
  await p.context().close();
}
const A = ['roma', 'bari', 'napoli', 'firenze'], B = ['bologna', 'venezia', 'torino', 'milano'], sizes = process.argv[3] ? [process.argv[3]] : ['375x667', '1280x800'];
for (const s of sizes) await Promise.all([play(s, A), play(s, B)]);
if (!process.argv[2]) writeFileSync(new URL('../../.cache/cup-read.txt', import.meta.url), [...read].sort().join('\n'));
console.log(read.size, 'ファイル');
await b.close();
S.close();
rmSync(WWW, { recursive: true, force: true });
