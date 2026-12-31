import type { Page } from '@playwright/test';
import { expect, moves, myTurn, pick, play, seed, talkOut, test, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

const ALL = ['marcia', 'guardia', 'belvedere', 'fiume', 'caffe', 'cat', 'duel', 'ball'];
const begin = (done: string[], trip: Record<string, unknown> = {}) => ({
  started: true, exp: 'new', step: 'after', city: 'torino', visited: ['roma', 'torino'], flags: { ticket: 1, marks: 31, lifted: 1 },
  trips: { torino: { done: Object.fromEntries(done.map((k) => [k, 1])), flags: { met: done.length ? 1 : 0 }, place: null, outcome: null, ...trip } },
});
const goal = (p: Page): Promise<string> => p.evaluate(() => (document.querySelector('.goal')?.textContent ?? '').replace(/[\u200b\u2060]/g, ''));
const trip = (p: Page): Promise<any> => p.evaluate(() => fc.save.data.trips.torino); // eslint-disable-line @typescript-eslint/no-explicit-any
/** 会話を送りながら、その部品が出るまで */
async function until(p: Page, sel: string): Promise<void> {
  for (let i = 0; i < 90 && !(await p.locator(sel).count()); i++) {
    if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700);
    await p.waitForTimeout(230);
  }
  await p.locator(sel).first().waitFor();
}
/** 番犬が見ている（いない）ときに、画面をたたく。押せたときだけ true */
const step = (p: Page, seen: boolean): Promise<boolean> => p.evaluate((seen) => {
  const e = document.querySelector<HTMLElement>('.torino-march');
  if (!e || !!e.dataset.seen !== seen) return false;
  e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  return true;
}, seen);
const slab = (p: Page): Promise<string | null> => p.evaluate(() => document.querySelector<HTMLElement>('.torino-march')?.dataset.n ?? null);

test('着くと、番犬と8つの敷石。見つかると1つもどり、途中で閉じたら、はじめから。渡りきると足あとが1つ', async ({ game: p }) => {
  test.setTimeout(200_000);
  await seed(p, begin([], { place: { x: 0, z: 2.9, yaw: 3.1 }, flags: { met: 1 } }));
  await expect(p.locator('#continue')).toContainText('トリノ');
  await p.locator('#continue').tap();
  await walking(p);
  await expect.poll(() => goal(p)).toContain('8つの敷石');
  await p.locator('#action', { hasText: 'ならぶ' }).tap({ timeout: 20_000 });
  await until(p, '.torino-march');
  await expect.poll(async () => { await step(p, false); return Number(await slab(p)); }, { timeout: 40_000, intervals: [150] }).toBeGreaterThanOrEqual(2);
  await p.waitForTimeout(900);
  const was = Number(await slab(p));
  await expect.poll(() => step(p, true), { timeout: 20_000, intervals: [100] }).toBe(true);
  await expect.poll(() => slab(p)).toBe(String(was - 1));
  await expect(p.locator('.torino-hint')).toContainText('もどれ');
  await p.evaluate(() => fc.save.save());
  await p.reload();
  await p.waitForFunction(() => !document.getElementById('boot') && typeof fc !== 'undefined', null, { timeout: 45_000 });
  await p.locator('#continue').tap();
  await walking(p);
  expect((await trip(p)).done.marcia).toBeUndefined();
  // 敷石の上から再開するので、列のはじめまで歩いてもどる
  await p.evaluate(() => fc.mode.walker.goTo(0, 2.9));
  await p.waitForFunction(() => !fc.mode.walker.walking, null, { timeout: 30_000 });
  await p.locator('#action', { hasText: 'ならぶ' }).tap({ timeout: 20_000 });
  await until(p, '.torino-march');
  await expect.poll(async () => { await step(p, false); return slab(p); }, { timeout: 60_000, intervals: [150] }).toMatch(/8/);
  await expect.poll(async () => { if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700); return !!(await trip(p)).done.marcia; }, { timeout: 40_000 }).toBe(true);
  await talkOut(p);
  await expect.poll(() => goal(p)).toContain('番犬に話しかけよう');
});

test('路面電車は、丘の盤のあとから。王宮前へ着き、記録の場所も、着いた所になる', async ({ game: p }) => {
  test.setTimeout(200_000);
  await seed(p, begin(['marcia', 'guardia'], { place: { x: 55.7, z: -2.3, yaw: 1.5 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await p.locator('#action', { hasText: '電車' }).tap({ timeout: 20_000 });
  await talkOut(p);
  await expect(p.locator('#tram')).toHaveCount(0);
  await seed(p, begin(['marcia', 'guardia', 'belvedere'], { place: { x: 55.7, z: -2.3, yaw: 1.5 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await p.locator('#action', { hasText: '電車' }).tap({ timeout: 20_000 });
  await pick(p, '電車に乗る');
  await expect(p.locator('#tram')).toContainText('ガタン');
  await expect(p.locator('#tram')).toHaveCount(0, { timeout: 60_000 });
  expect(await p.evaluate(() => fc.stage.world.isOpen('galleria'))).toBe(true);
  await walking(p);
  expect(await p.evaluate(() => [fc.stage.world.area, Math.round(fc.stage.frank.root.position.x)])).toEqual(['palazzo', -6]);
  await p.evaluate(() => fc.save.save());
  await expect.poll(async () => Math.round((await trip(p)).place.x)).toBe(-6);
});

test('川岸から丘のてっぺんまで、歩いて登れる。床は 4.4 m 高い', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin(['marcia', 'guardia'], { place: { x: 65, z: -0.5, yaw: 3.1 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await expect.poll(() => p.evaluate(() => fc.mode.walker.goTo(65, -24.6)), { timeout: 40_000 }).toBe(true);
  await expect.poll(() => p.evaluate(() => [Math.round(fc.stage.frank.root.position.z), +fc.stage.world.ground(65, -24.6).toFixed(1)]), { timeout: 60_000 }).toEqual([-25, 4.4]);
  await expect(p.locator('#action')).toContainText('考える');
});

test('緑の牛は、3頭めで手帳に書かれる', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, begin(['marcia', 'guardia'], { place: { x: 50.4, z: -1.9, yaw: 3.1 }, flags: { met: 1, toret1: 1, toret3: 1 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await p.locator('#action', { hasText: '水を飲む' }).tap({ timeout: 20_000 });
  await expect.poll(async () => { if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700); return p.evaluate(() => !!fc.save.data.found.torino_toret3); }, { timeout: 30_000 }).toBe(true);
});

test('全部すむと、ジャンルイジから青いキングと切符。駅へ行ける', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin(ALL, { place: { x: -8.4, z: -0.8, yaw: 3.1 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 20_000 });
  await until(p, '.endcard .btn');
  await expect(p.locator('.endcard')).toContainText('青いキング');
  await expect(p.locator('.endcard')).toContainText('ミラノ行き');
  await p.waitForTimeout(350);
  await p.locator('.endcard .btn').tap();
  await talkOut(p);
  expect((await trip(p)).flags.ticket).toBe(1);
  await expect.poll(() => goal(p)).toContain('駅へ行こう');
});

test('ジャンルイジとの一局は「トリノの勝負」の幕から。街だけの曲が2つ重なって鳴り、幕が上がると指せる', async ({ game: p }) => {
  test.setTimeout(120_000);
  const at = begin(ALL);
  await seed(p, { ...at, flags: { ...at.flags, gianluigi: 1 } });
  await p.getByRole('button', { name: '対局', exact: true }).tap();
  await p.locator('.cast [data-id="gianluigi"]').tap();
  await p.getByRole('button', { name: '対局をはじめる' }).tap();
  await expect(p.locator('#duel')).toContainText('トリノの勝負');
  await p.locator('#duel').tap();
  await expect(p.locator('#duel')).toHaveCount(0, { timeout: 40_000 });
  await myTurn(p);
  expect(await p.evaluate(() => fc.audio.tracks.map((t: { name: string }) => t.name).sort())).toEqual(['torino_duel', 'torino_duel_hot']);
  await play(p, 'e2', 'e4');
  await expect.poll(() => moves(p)).toMatch(/^e2e4/);
});
