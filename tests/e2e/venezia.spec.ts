import type { Page } from '@playwright/test';
import { expect, moves, myTurn, pick, play, seed, talkOut, test, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

const ALL = ['ladro', 'ponte1', 'ponte2', 'scala', 'cat', 'duel', 'ball'];
const begin = (done: string[], trip: Record<string, unknown> = {}) => ({
  started: true, exp: 'new', step: 'after', city: 'venezia', visited: ['roma', 'venezia'], flags: { ticket: 1, marks: 31, lifted: 1 },
  trips: { venezia: { done: Object.fromEntries(done.map((k) => [k, 1])), flags: { met: done.length ? 1 : 0 }, place: null, outcome: null, ...trip } },
});
const goal = (p: Page): Promise<string> => p.evaluate(() => (document.querySelector('.goal')?.textContent ?? '').replace(/[\u200b\u2060]/g, ''));
const trip = (p: Page): Promise<any> => p.evaluate(() => fc.save.data.trips.venezia); // eslint-disable-line @typescript-eslint/no-explicit-any
/** 会話を送りながら、その用事がすむまで */
const finished = (p: Page, id: string): Promise<void> =>
  expect.poll(async () => { if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700); return !!(await trip(p)).done[id]; }, { timeout: 40_000 }).toBe(true);
/** 会話を送りながら、詰めチェスが始まるまで */
async function lesson(p: Page): Promise<void> {
  await expect.poll(async () => { if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700); return p.evaluate(() => fc.mode?.name); }, { timeout: 40_000 }).toBe('lesson');
  await p.waitForFunction(() => fc.mode.table?.enabled && !fc.stage.rig.moving, null, { timeout: 40_000 });
}

test('着くと手帳を取られる。話すと追いかけっこが始まり、リーノは1つ目の橋の先へ', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin([]));
  await expect(p.locator('#continue')).toContainText('ヴェネツィア');
  await p.locator('#continue').tap();
  await p.locator('.talk-text').waitFor({ timeout: 40_000 });
  await talkOut(p);
  await expect.poll(() => p.evaluate(() => [fc.stage.world.city, fc.stage.actor('rino').shown])).toEqual(['venezia', true]);
  await expect.poll(() => goal(p)).toContain('リーノに話しかけよう');
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 20_000 });
  await finished(p, 'ladro');
  await talkOut(p);
  await expect.poll(() => goal(p)).toContain('1つ目の橋の先');
  await expect.poll(() => p.evaluate(() => fc.stage.actor('rino').root.position.x)).toBeCloseTo(1.7, 1);
});

test('太鼓橋を歩いて登り、下りる。そのまま1つ目の盤を解くと、つぎは2つ目の橋', async ({ game: p }) => {
  test.setTimeout(180_000);
  await seed(p, begin(['ladro'], { place: { x: -6, z: 0, yaw: 1.6 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await p.evaluate(() => fc.mode.walker.goTo(0.5, 0));
  await p.waitForFunction(() => !fc.mode.walker.walking, null, { timeout: 60_000 });
  expect(await p.evaluate(() => fc.stage.level + fc.stage.frank.ground)).toBeCloseTo(1.3, 1);
  await p.evaluate(() => fc.mode.walker.goTo(9, -0.7));
  await p.waitForFunction(() => !fc.mode.walker.walking, null, { timeout: 60_000 });
  expect(await p.evaluate(() => fc.stage.level + fc.stage.frank.ground)).toBeCloseTo(0, 1);
  await p.locator('#action', { hasText: '考える' }).tap({ timeout: 20_000 });
  await lesson(p);
  await play(p, 'b6', 'e6');
  await p.waitForFunction(() => fc.mode.table?.enabled, null, { timeout: 30_000 });
  await play(p, 'c5', 'b6');
  await p.getByRole('button', { name: 'できた' }).tap({ timeout: 30_000 });
  await finished(p, 'ponte1');
  await talkOut(p);
  await expect.poll(() => goal(p)).toContain('2つ目の橋の先');
});

test('レモの舟で、駅前から大運河まで一気に移れる。待つ間は、ゴンドラの絵', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin(['ladro', 'ponte1', 'ponte2'], { place: { x: -9.6, z: -3.5, yaw: 3.1 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await p.locator('#action', { hasText: '舟に乗る' }).tap({ timeout: 20_000 });
  await pick(p, '乗る');
  await expect(p.locator('.venezia-ride')).toContainText('たたくと', { timeout: 20_000 });
  await p.evaluate(() => fc.persist(true)); // 読みこむ間の自動保存が、行き先を消さない
  await expect(p.locator('.venezia-ride')).toHaveCount(0, { timeout: 60_000 });
  await walking(p);
  expect(await p.evaluate(() => [fc.stage.world.area, fc.stage.frank.root.position.x > 74])).toEqual(['canale', true]);
});

test('本屋のねこに、いまの気分を言うと、本を1冊選んで、手帳に書かれる', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, begin(['ladro'], { place: { x: 36.9, z: -1, yaw: 3.1 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await p.evaluate(() => fc.mode.walker.goTo(36.9, -3));
  await p.locator('#action', { hasText: '本を選ぶ' }).tap({ timeout: 30_000 });
  await pick(p, '勇気がほしい');
  await expect.poll(async () => { if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700); return p.evaluate(() => !!fc.save.data.found.venezia_libro); }, { timeout: 40_000 }).toBe(true);
  await talkOut(p);
});

test('盤とねこの一局がすむと、一局とリフティングのどちらを先にするか選べる', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin(['ladro', 'ponte1', 'ponte2', 'scala', 'cat'], { place: { x: 74.8, z: -0.4, yaw: 3.1 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 20_000 });
  await pick(p, 'まず、リフティング');
  // 前の選択肢が消えてから、会話を送って、つぎの選択肢まで
  await expect.poll(async () => { if (!(await p.locator('.choice').count())) await p.touchscreen.tap(195, 700); return p.locator('.choice', { hasText: 'とばして先へ' }).count(); }, { timeout: 40_000 }).toBe(1);
  await pick(p, 'とばして先へ');
  await finished(p, 'ball');
  await talkOut(p);
  await expect.poll(() => goal(p)).toContain('リーノと一局');
});

test('全部すむと、リーノから緑のポーンと切符。駅へ行ける', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin(ALL, { place: { x: 74.8, z: -0.4, yaw: 3.1 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 20_000 });
  for (let i = 0; i < 90 && !(await p.locator('.endcard .btn').count()); i++) {
    if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700);
    await p.waitForTimeout(230);
  }
  await expect(p.locator('.endcard')).toContainText('緑のポーン');
  await expect(p.locator('.endcard')).toContainText('トリノ行き');
  await p.waitForTimeout(350);
  await p.locator('.endcard .btn').tap();
  await talkOut(p);
  expect((await trip(p)).flags.ticket).toBe(1);
  expect(await p.evaluate(() => fc.save.data.flags.piece_rino)).toBe(1);
  await expect.poll(() => goal(p)).toContain('駅へ行こう');
});

test('橋と通りは、南のはしも、まっすぐ歩いて通れる', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin(['ladro', 'ponte1', 'ponte2'], { place: { x: 40, z: 1.5, yaw: 1.6 } }));
  await p.locator('#continue').tap();
  await walking(p);
  for (const [a, b] of [[-6, 7], [14.5, 27.5], [30, 50], [52, 70]]) for (const z of [2.8, 0]) await expect.poll(() => p.evaluate(([a, b, z]) => fc.stage.nav.clear({ x: a, z }, { x: b, z }), [a, b, z]), { message: `x ${a}→${b}, z ${z}`, timeout: 40_000 }).toBe(true);
});

test('リーノとの一局は「ヴェネツィアの勝負」の幕から。街だけの曲が2つ重なって鳴る', async ({ game: p }) => {
  test.setTimeout(120_000);
  const at = begin(ALL);
  await seed(p, { ...at, flags: { ...at.flags, rino: 1 } });
  await p.getByRole('button', { name: '対局', exact: true }).tap();
  await p.locator('.cast [data-id="rino"]').tap();
  await p.getByRole('button', { name: '対局をはじめる' }).tap();
  await expect(p.locator('#duel')).toContainText('ヴェネツィアの勝負');
  await p.locator('#duel').tap();
  await expect(p.locator('#duel')).toHaveCount(0, { timeout: 40_000 });
  await myTurn(p);
  expect(await p.evaluate(() => fc.audio.tracks.map((t: { name: string }) => t.name).sort())).toEqual(['venezia_duel', 'venezia_duel_hot']);
  await play(p, 'e2', 'e4');
  await expect.poll(() => moves(p)).toMatch(/^e2e4/);
});
