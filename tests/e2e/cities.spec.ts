import type { Page } from '@playwright/test';
import { expect, myTurn, play, savedGame, seed, talkOut, tapUntil, test, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

// 見本の街（src/cities/_sample）で、どの街にも共通の進み方を試す。ローマの地図を借りているので、見た目の試験ではない
test.use({ query: '&sample' });

const S = '_sample';
const begin = (done: string[], extra: Record<string, unknown> = {}, trip: Record<string, unknown> = {}) => ({
  started: true, exp: 'new', step: 'after', city: S, visited: ['roma', S], flags: { ticket: 1, marks: 31, lifted: 1 },
  trips: { [S]: { done: Object.fromEntries(done.map((k) => [k, 1])), flags: { met: done.length ? 1 : 0 }, place: null, outcome: null, ...trip } }, ...extra,
});
const goal = (p: Page): Promise<string> => p.evaluate(() => (document.querySelector('.goal')?.textContent ?? '').replace(/[\u200b\u2060]/g, ''));
const trip = (p: Page): Promise<any> => p.evaluate((s) => fc.save.data.trips[s], S); // eslint-disable-line @typescript-eslint/no-explicit-any
const friend = (p: Page): Promise<number[]> => p.evaluate(() => fc.stage.actor('luca').root.position.toArray());

test('着くとあいさつ。盤を解くと足あとが1つ、友だちは次の所へ移る', async ({ game: p }) => {
  test.setTimeout(180_000);
  await seed(p, begin([]));
  await expect(p.locator('#continue')).toContainText('見本');
  await p.locator('#continue').tap();
  await p.locator('.talk-text').waitFor({ timeout: 40_000 });
  await talkOut(p);
  await expect.poll(() => p.evaluate(() => [fc.stage.world.city, fc.stage.daniele.shown, fc.stage.actor('luca').shown])).toEqual([S, false, true]);
  expect((await trip(p)).flags.met).toBe(1);
  await expect.poll(() => goal(p)).toContain('カフェの盤');
  expect((await friend(p))[0]).toBeCloseTo(22.4, 1);
  await p.evaluate(() => fc.mode.walker.goTo(10.1, 2.3));
  await p.waitForFunction(() => !fc.mode.walker.walking, null, { timeout: 60_000 });
  await expect(p.locator('#action')).toContainText('考える');
  await p.locator('#action').tap();
  await tapUntil(p, 'lesson');
  await p.waitForFunction(() => fc.mode.table?.enabled && !fc.stage.rig.moving, null, { timeout: 25_000 });
  await play(p, 'd3', 'h7');
  await p.locator('.coach .btn.orange').first().tap({ timeout: 20_000 });
  await talkOut(p);
  expect((await trip(p)).done.cafe).toBeGreaterThan(1);
  await expect.poll(() => goal(p)).toContain('ルカとボール');
  await expect.poll(async () => (await friend(p))[0]).toBeCloseTo(0.9, 1);
  // 解いた盤の前にすわるねこと、おしゃべり。どこから話しかけても、ねこの頭が画面に入っている
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 20_000 });
  await p.locator('.choice', { hasText: 'おしゃべり' }).waitFor({ timeout: 30_000 });
  await p.waitForFunction(() => !fc.stage.rig.moving, null, { timeout: 25_000 });
  const head = await p.evaluate(() => fc.stage.actor('_sample_old').headPosition().clone().project(fc.stage.rig.cam).toArray());
  expect(Math.abs(head[0])).toBeLessThan(0.7);
  expect(Math.abs(head[1])).toBeLessThan(0.9);
});

test('色を替えたねこに勝った画面で閉じても、続きから足あとをもらえる', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin(['cafe', 'ball'], { game: savedGame('e2e4 e7e5 d1h5 b8c6 f1c4 g8f6', {}, { opponent: '_sample_cat', venue: 'tito' }) }));
  await p.locator('#continue').tap();
  await myTurn(p);
  await play(p, 'h5', 'f7');
  await p.locator('#result-next').waitFor({ timeout: 25_000 });
  expect((await trip(p)).outcome).toEqual({ foe: '_sample_cat', result: 'win' });
  await p.reload();
  await p.waitForFunction(() => !document.getElementById('boot') && typeof fc !== 'undefined', null, { timeout: 45_000 });
  await p.locator('#continue').tap();
  await p.locator('.talk-text').waitFor({ timeout: 40_000 });
  await talkOut(p);
  const t = await trip(p);
  expect([t.outcome, t.done.cat > 1]).toEqual([null, true]);
  await expect.poll(() => goal(p)).toContain('耳をすまそう');
});

test('用事がすむと、駒と切符をもらう。手帳の地図から、ローマへ行って戻れる', async ({ game: p }) => {
  test.setTimeout(180_000);
  await seed(p, begin(['cafe', 'ball', 'cat', 'pine', 'duel'], {}, { place: { x: -0.2, z: -0.7, yaw: 1.4 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await expect.poll(() => goal(p)).toContain('ルカに話しかけよう');
  await p.locator('#action').tap();
  for (let i = 0; i < 60 && !(await p.locator('.endcard').count()); i++) {
    await p.touchscreen.tap(195, 700);
    await p.waitForTimeout(230);
  }
  await expect(p.locator('.endcard')).toContainText('赤いルーク');
  await p.locator('.endcard .btn').tap();
  await talkOut(p);
  expect(await p.evaluate(() => [fc.save.data.flags.piece_luca, fc.save.data.trips._sample.flags.ticket])).toEqual([1, 1]);
  await expect.poll(() => goal(p)).toContain('駅へ');

  const fly = async (name: string, city: string): Promise<void> => {
    await p.getByLabel('旅の手帳').tap();
    await p.locator('.fly', { hasText: '行く' }).and(p.getByLabel(`${name}へ行く`)).tap();
    await p.waitForFunction((c) => fc.stage.world.city === c && fc.save.data.city === c, city, { timeout: 40_000 });
    await walking(p);
  };
  await fly('ローマ', 'roma');
  await expect.poll(() => p.evaluate(() => [fc.stage.actor('luca'), fc.stage.daniele.shown, fc.props.has(0)])).toEqual([null, true, true]);
  await fly('見本', S);
  await expect.poll(() => p.evaluate(() => [!!fc.stage.actor('luca'), fc.stage.daniele.shown])).toEqual([true, false]);
});

test('題名画面のリフティングから、会った友だちを選べる', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, begin(['cafe'], { flags: { ticket: 1, lifted: 1, luca: 1 } }));
  await p.getByRole('button', { name: 'リフティング' }).tap();
  await p.locator('.cast [data-id="luca"]').tap();
  await p.waitForTimeout(400);
  await expect(p.locator('.cast [data-id="luca"]')).toHaveAttribute('aria-checked', 'true');
  await p.locator('.sheet footer .btn', { hasText: 'はじめる' }).tap();
  await p.waitForFunction(() => fc.mode?.name === 'lift', null, { timeout: 40_000 });
  expect(await p.evaluate(() => [fc.stage.world.city, fc.stage.actor('luca').shown, fc.stage.daniele.shown])).toEqual([S, true, false]);
});
