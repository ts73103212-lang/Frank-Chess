import type { Page } from '@playwright/test';
import { expect, mode, seed, test } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

async function start(p: Page, level: string): Promise<void> {
  await p.waitForTimeout(350);
  await p.locator('.tile', { hasText: 'リフティング' }).tap();
  await p.waitForTimeout(350);
  await p.locator('.seg button', { hasText: level }).tap();
  await p.locator('.sheet .btn.orange').tap();
  await p.waitForFunction(() => fc.mode?.name === 'lift', null, { timeout: 15_000 });
}
const score = (p: Page): Promise<number[]> => p.evaluate(() => [fc.mode.match.score.player, fc.mode.match.score.rival]);

test('5点で終わる: 蹴り出すだけで返さなければ 0-5。6点目は入らず、「もう一回」で 0-0 から始まる', async ({ game: p }) => {
  await start(p, 'ふつう');
  await p.evaluate(() => {
    const w = window as unknown as { seen: string[] };
    w.seen = [];
    const on = fc.mode.on.bind(fc.mode);
    fc.mode.on = (e: { type: string; player?: number; rival?: number }) => {
      if (e.type === 'point' || e.type === 'over') w.seen.push(e.type === 'point' ? `${e.player}-${e.rival}` : 'over');
      on(e);
    };
  });
  // 自分の蹴り出しだけ押し、返ってきた球には触らない
  for (let i = 0; i < 300 && !(await p.evaluate(() => fc.mode.ended)); i++) {
    if (await p.evaluate(() => fc.mode.match.state === 'serve' && fc.mode.match.server === 'player')) await p.touchscreen.tap(200, 500);
    await p.waitForTimeout(200);
  }
  await p.locator('#result-next').waitFor({ timeout: 15_000 });
  expect(await p.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual(['0-1', '0-2', '0-3', '0-4', '0-5', 'over']);
  await expect(p.locator('.result .card')).toContainText('0 - 5');
  expect(await p.evaluate(() => fc.save.data.lift.daniele)).toMatchObject({ win: 0, loss: 1 });
  await p.waitForTimeout(350);
  await p.locator('.result .btn', { hasText: 'もう一回' }).tap();
  await p.waitForFunction(() => fc.mode?.name === 'lift' && !fc.mode.ended);
  expect(await score(p)).toEqual([0, 0]);
});

test('勝っても5点ちょうどで終わる。押した時刻どおりに判定される', async ({ game: p }) => {
  await start(p, 'やさしい');
  // 届く時刻を狙って画面の中から指の合図を送り、「実際に押した時刻」と判定の記録(delta)を比べる。
  // こまの切り替わりを待って判定していれば、ここに数十ミリ秒の差が出る
  const r = await p.evaluate(async () => {
    const m = fc.mode, want: number[] = [], got: number[] = [], pts: string[] = [];
    const on = m.on.bind(m);
    m.on = (e: { type: string; side?: string; delta?: number; player?: number; rival?: number }) => {
      if (e.type === 'kick' && e.side === 'player') got.push(e.delta!);
      if (e.type === 'point') pts.push(`${e.player}-${e.rival}`);
      on(e);
    };
    const press = () => fc.gfx.canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true }));
    const wait = (ms: number) => new Promise((f) => setTimeout(f, ms));
    let last = -1, n = 0;
    const t0 = performance.now();
    while (!m.ended && performance.now() - t0 < 80_000) {
      if (m.match.state === 'serve' && m.match.server === 'player') {
        press();
        await wait(250);
      } else if (m.match.state === 'rally' && m.match.flight?.to === 'player' && m.match.arrival !== last) {
        // 画面の遅れ(LAG 30ms)のぶん、目で見て押すと到着の30ms後になる
        const clock = () => m.clock + (performance.now() - m.anchor) / 1000 - 0.03;
        const left = m.match.arrival - clock() + [0, 0.02, -0.02][n % 3];
        if (left > 0) await wait(left * 1000);
        last = m.match.arrival;
        if (m.match.state !== 'rally') continue;
        n++;
        want.push(clock() - m.match.arrival);
        press();
        if (got.length < want.length) want.length = got.length;
      }
      await wait(4);
    }
    return { pts, err: got.map((g, i) => Math.abs(g - want[i])), sec: (performance.now() - t0) / 1000, score: m.match.score };
  });
  const err = r.err.sort((a, b) => a - b);
  console.log(`  ${r.pts.join(' ')} / ${r.sec.toFixed(0)}秒、判定のずれ 中央値 ${(err[err.length >> 1] * 1000).toFixed(1)}ms・最大 ${(err.at(-1)! * 1000).toFixed(1)}ms (${err.length}回)`);
  expect(Math.max(r.score.player, r.score.rival)).toBe(5);
  expect(r.pts.at(-1)).toMatch(/^5-|-5$/);
  expect(err.at(-1)!).toBeLessThan(0.004);
  await p.locator('#result-next').waitFor({ timeout: 15_000 });
});

test('途中でやめられる。一時停止の間は時計が進まない', async ({ game: p }) => {
  await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1 }, place: { x: 0, z: 2.5, yaw: 0 } });
  await start(p, 'つよい');
  await p.waitForTimeout(1500);
  await p.locator('#lift-menu').tap();
  await p.waitForTimeout(350);
  const a = await p.evaluate(() => fc.mode.clock);
  await p.waitForTimeout(900);
  expect(await p.evaluate(() => fc.mode.clock)).toBe(a);
  await p.locator('.sheet .btn', { hasText: 'やめる' }).tap();
  await p.waitForTimeout(400);
  await p.locator('.dialog .btn', { hasText: 'やめる' }).tap();
  await p.waitForFunction(() => fc.mode?.name !== 'lift', null, { timeout: 15_000 });
  expect(['title', 'walk']).toContain(await mode(p));
  expect(await p.evaluate(() => fc.save.data.lift.daniele ?? null)).toBeNull();
});

test('ボタンを押した指では蹴らない', async ({ game: p }) => {
  await start(p, 'ふつう');
  await p.waitForFunction(() => fc.mode.clock > 1.2);
  await p.locator('#lift-menu').tap();
  await p.waitForTimeout(400);
  await p.locator('.sheet .btn', { hasText: 'つづける' }).tap();
  await p.waitForTimeout(400);
  expect(await p.evaluate(() => fc.mode.match.state)).toBe('serve');
});
