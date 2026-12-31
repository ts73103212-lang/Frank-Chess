import type { Page } from '@playwright/test';
import { expect, pick, seed, talkOut, test, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

const FOUR = ['team', 'forno', 'cortile', 'cavallo', 'cat'];
const begin = (done: string[], trip: Record<string, unknown> = {}, flags: Record<string, number> = {}) => ({
  started: true, exp: 'new', step: 'after', city: 'napoli', visited: ['roma', 'bari', 'napoli'], flags: { ticket: 1, marks: 31, lifted: 1, fabio: 1 },
  trips: { napoli: { done: Object.fromEntries(done.map((k) => [k, 1])), flags: { met: done.length ? 1 : 0, ...flags }, place: null, outcome: null, ...trip } },
});
const goal = (p: Page): Promise<string> => p.evaluate(() => (document.querySelector('.goal')?.textContent ?? '').replace(/[\u200b\u2060]/g, ''));
const trip = (p: Page): Promise<any> => p.evaluate(() => fc.save.data.trips.napoli); // eslint-disable-line @typescript-eslint/no-explicit-any
const found = (p: Page, id: string): Promise<boolean> => p.evaluate((id) => !!fc.save.data.found[id], id);
/** 会話を送りながら、その部品が出るまで */
async function until(p: Page, sel: string): Promise<void> {
  for (let i = 0; i < 90 && !(await p.locator(sel).count()); i++) {
    if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700);
    await p.waitForTimeout(230);
  }
  await p.locator(sel).first().waitFor();
}
async function enter(p: Page): Promise<void> {
  await p.locator('#continue').tap();
  await walking(p);
}

test('着くとファビオ。仲間さがしをたのまれ、ファビオは先に馬の広場へ', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin([]));
  await expect(p.locator('#continue')).toContainText('ナポリ');
  await p.locator('#continue').tap();
  await p.locator('.talk-text').waitFor({ timeout: 40_000 });
  await talkOut(p);
  await expect.poll(() => p.evaluate(() => [fc.stage.world.city, fc.stage.actor('fabio').shown])).toEqual(['napoli', true]);
  await expect.poll(() => goal(p)).toContain('ファビオの話');
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 20_000 });
  await expect.poll(async () => { if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700); return !!(await trip(p)).done.team; }, { timeout: 40_000 }).toBe(true);
  await talkOut(p);
  await expect.poll(() => goal(p)).toContain('ピザ窯の前');
  await expect.poll(() => p.evaluate(() => fc.stage.actor('fabio').root.position.z)).toBeCloseTo(-31.4, 1);
});

for (const [name, play, want] of [['鈴の鳴るほうをたたくと、通れる', true, 2], ['何もしないと、それる。何度でもやり直せる', false, 1]] as const) {
  test(`目かくし歩き: ${name}`, async ({ game: p }) => {
    test.setTimeout(150_000);
    await seed(p, begin(['team'], { place: { x: -2.6, z: -29.6, yaw: 3.1 } }));
    await enter(p);
    await p.locator('#action', { hasText: '目をつぶる' }).tap({ timeout: 40_000 });
    await until(p, '.napoli-dark');
    // 画面の外で、鈴の角度を見ながらたたく。描くのが遅い作業場でも、遅れずに押せる
    if (play) await p.evaluate(() => {
      const el = document.querySelector<HTMLElement>('.napoli-dark')!;
      let last = 0;
      const t = setInterval(() => {
        if (!el.isConnected) return clearInterval(t);
        const b = Number(el.dataset.bell ?? 0);
        if (Math.abs(b) < 0.12 || performance.now() - last < 400) return;
        last = performance.now();
        el.dispatchEvent(new PointerEvent('pointerdown', { clientX: b > 0 ? innerWidth - 20 : 20, bubbles: true }));
      }, 40);
    });
    await expect(p.locator('.napoli-dark')).toHaveCount(0, { timeout: 80_000 });
    await talkOut(p);
    expect((await trip(p)).flags.blind).toBe(want);
    await walking(p);
    // 馬の台に、はまっていない。歩いてもどれば、もう一度できる
    await p.evaluate(() => fc.mode.walker.goTo(-2.4, -29.8));
    await p.waitForFunction(() => !fc.mode.walker.walking, null, { timeout: 60_000 });
    await expect(p.locator('#action')).toContainText('目をつぶる', { timeout: 20_000 });
  });
}

test('望遠鏡: 左のはしで火山、右のはしで青の洞窟。手帳に2つ書かれる', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, begin([...FOUR, 'ball'], { place: { x: 29.6, z: -33.6, yaw: 3.1 } }));
  await enter(p);
  await p.locator('#action', { hasText: 'のぞく' }).tap({ timeout: 40_000 });
  await p.locator('.napoli-lens').waitFor();
  expect(await p.locator('.napoli-golfo').evaluate((e: HTMLImageElement) => e.decode().then(() => e.naturalWidth))).toBe(2048);
  await p.waitForTimeout(350);
  for (const [i, end] of [[0, 'left'], [1, 'right']] as const) {
    const b = (await p.locator('.napoli-turn').nth(i).boundingBox())!;
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await p.mouse.down();
    await expect(p.locator('.napoli-lens')).toHaveAttribute('data-end', end, { timeout: 30_000 });
    await p.mouse.up();
  }
  await p.locator('#napoli-end').tap();
  await talkOut(p);
  await expect.poll(async () => [await found(p, 'napoli_vesuvio'), await found(p, 'napoli_azzurra')], { timeout: 20_000 }).toEqual([true, true]);
});

test('赤い角は、3つ見つけたときに手帳へ', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, begin(['team'], { place: { x: 2.4, z: -15.1, yaw: 1.6 } }, { corno_banco: 1, corno_portone: 1 }));
  await enter(p);
  expect(await found(p, 'napoli_corno')).toBe(false);
  await p.locator('#action', { hasText: 'のぞく' }).tap({ timeout: 40_000 });
  await expect.poll(async () => { if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700); return found(p, 'napoli_corno'); }, { timeout: 40_000 }).toBe(true);
  await walking(p);
});

test('仲間がそろうと、見物のねこの輪。リフティングをとばすと、ファビオは卵城へ', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin(FOUR, { place: { x: 1.8, z: -30.4, yaw: 2.6 } }));
  await enter(p);
  await expect.poll(() => goal(p)).toContain('輪になろう');
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 40_000 });
  await pick(p, 'とばして先へ');
  await expect.poll(async () => { if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700); return !!(await trip(p)).done.ball; }, { timeout: 40_000 }).toBe(true);
  await talkOut(p);
  await expect.poll(() => goal(p)).toContain('卵城で一局');
  await expect.poll(() => p.evaluate(() => fc.stage.actor('fabio').root.position.x)).toBeCloseTo(34.7, 1);
});

test('ファビオとの一局は、仲間がそろうまで始められない', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin(['team', 'forno'], { place: { x: 1.8, z: -30.4, yaw: 2.6 } }));
  await p.getByRole('button', { name: '対局', exact: true }).tap();
  await expect(p.locator('.cast [data-id="fabio"]')).toBeDisabled();
  await p.reload();
  await p.waitForFunction(() => !document.getElementById('boot') && typeof fc !== 'undefined', null, { timeout: 45_000 });
  await enter(p);
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 40_000 });
  await pick(p, '一局やろう');
  const said: string[] = [];
  await expect.poll(async () => {
    said.push(await p.evaluate(() => (document.querySelector('.talk-text')?.textContent ?? '').replace(/[\u200b\u2060]/g, '')));
    if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700);
    return said.some((t) => t.includes('仲間をそろえるのが先'));
  }, { timeout: 40_000 }).toBe(true);
  await talkOut(p);
  await expect(p.locator('.sheet')).toHaveCount(0);
});

test('全部すむと、卵城でファビオから銀のルークと切符。駅へ行ける', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin([...FOUR, 'ball', 'duel'], { place: { x: 35.8, z: -41.3, yaw: 3.6 } }));
  await enter(p);
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 40_000 });
  await until(p, '.endcard .btn');
  await expect(p.locator('.endcard')).toContainText('フィレンツェ行き');
  await p.waitForTimeout(350);
  await p.locator('.endcard .btn').tap();
  await talkOut(p);
  expect((await trip(p)).flags.ticket).toBe(1);
  expect(await p.evaluate(() => fc.save.data.flags.piece_fabio)).toBe(1);
  await expect.poll(() => goal(p)).toContain('駅へ行こう');
});

test('駅前から卵城まで、道の手前のはしも通って歩ける', async ({ game: p }) => {
  test.setTimeout(240_000);
  await seed(p, begin([...FOUR, 'ball'], { place: { x: 0, z: 1, yaw: 3.1 } }));
  await enter(p);
  for (const [x, z, area] of [[0, -26, 'spacca'], [10, -29.4, 'plebiscito'], [26, -29.4, 'ovo'], [36, -41, 'ovo']] as const) {
    await expect.poll(() => p.evaluate(([x, z]) => { fc.mode.walker.goTo(x, z); const f = fc.stage.frank.root.position; return [fc.stage.world.area, Math.hypot(f.x - x, f.z - z) < 0.6]; }, [x, z] as const), { message: `${x},${z}`, timeout: 60_000, intervals: [700] }).toEqual([area, true]);
  }
});

test('つづきから、幕が上がりきる前に「駅へ」を押しても、列車は1本。着いてから、ファビオのあいさつ', async ({ game: p }) => {
  test.setTimeout(120_000);
  const DONE = ['ball', 'swap', 'pasta', 'chiesa', 'cat', 'barca', 'duel'];
  await seed(p, { ...begin([]), city: 'bari', visited: ['roma', 'bari'], trips: { bari: { done: Object.fromEntries(DONE.map((k) => [k, 1])), flags: { met: 1, ticket: 1 }, place: { x: -14.2, z: -2.4, yaw: 3.5 }, outcome: null } } });
  // 幕が上がり始めた、そのこまで押す
  await p.evaluate(() => {
    const look = (): unknown => {
      const b = document.getElementById('action');
      return b?.offsetParent && b.textContent!.includes('駅へ') && !document.querySelector('.veil.on') ? b.click() : requestAnimationFrame(look);
    };
    look();
  });
  await p.locator('#continue').tap();
  await p.waitForFunction(() => fc.save.data.city === 'napoli' && fc.mode?.name === 'walk' && fc.talk.open, null, { timeout: 60_000 });
  expect(await p.evaluate(() => [fc.save.data.visited, fc.save.data.trips.napoli.flags.met ?? 0])).toEqual([['roma', 'bari', 'napoli'], 0]);
});
