import type { Page } from '@playwright/test';
import { booted, BY_TITO, catGame, expect, mode, myTurn, play, seed, tapUntil, test, URL } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

const ready = (p: Page): Promise<unknown> => p.waitForFunction(() => fc.mode?.table?.enabled && !fc.stage.rig.moving, null, { timeout: 60_000 });
const coach = (p: Page, text: string) => p.locator('.coach .btn', { hasText: text });

test('負けた後: 分かれ道が2つ見つかり、指し直しと答えを試して、物語へ戻る', async ({ game: p }) => {
  test.setTimeout(150_000);
  // 白が、クイーン(5手目)とナイト(9手目)をただで渡した一局
  await seed(p, { started: true, exp: 'rules', step: 'town', flags: { marks: 3, tito: 1 }, place: BY_TITO, game: catGame('e2e4 e7e5 d1h5 b8c6 h5f7 e8f7 g1f3 g8f6 f3e5 c6e5 d2d4 e5c6') });
  await p.locator('#continue').tap();
  await myTurn(p);
  await p.locator('#match-menu').tap();
  await p.waitForTimeout(350);
  await p.locator('.btn', { hasText: '投了する' }).tap();
  await p.waitForTimeout(350);
  await p.locator('.dialog .btn.red').tap();
  await p.locator('#result-next').waitFor({ timeout: 20_000 });
  await p.waitForTimeout(350);
  await p.locator('.btn', { hasText: '分かれ道' }).tap();
  await p.waitForFunction(() => fc.mode?.points?.length > 0, null, { timeout: 60_000 });
  await ready(p);

  const points: { ply: number; played: string; best: string; fen: string }[] = await p.evaluate(() => fc.mode.points);
  expect(points).toHaveLength(2);
  expect(points.map((x) => x.played).sort()).toEqual(['f3e5', 'h5f7']);
  for (const x of points) expect(x.fen).toContain(' w ');

  // 1つ目: 同じまちがいには「もう一度」、いい手には次へ進む道が出る
  await play(p, points[0].played.slice(0, 2), points[0].played.slice(2, 4));
  await coach(p, 'もう一度').waitFor({ timeout: 20_000 });
  await expect(p.locator('.coach')).toContainText('もう一回、見てごらん');
  await expect(coach(p, 'つぎの分かれ道')).toHaveCount(0);
  await p.waitForTimeout(350);
  await coach(p, 'もう一度').tap();
  await ready(p);
  expect(await p.evaluate(() => fc.mode.game.fen())).toBe(points[0].fen);
  await play(p, points[0].best.slice(0, 2), points[0].best.slice(2, 4));
  await coach(p, 'つぎの分かれ道').waitFor({ timeout: 20_000 });
  await p.waitForTimeout(350);
  await coach(p, 'つぎの分かれ道').tap();

  // 2つ目: 答えを見て、おわる
  await p.waitForFunction((f) => fc.mode.game.fen() === f, points[1].fen);
  await p.waitForTimeout(350);
  await coach(p, '答えを見る').tap();
  await coach(p, 'おわる').waitFor({ timeout: 20_000 });
  await expect(p.locator('.coach')).toContainText('こういう道も');
  await p.waitForTimeout(350);
  await coach(p, 'おわる').tap();
  await p.waitForFunction(() => fc.mode?.name !== 'match', null, { timeout: 15_000 });
  await tapUntil(p, 'walk');
  // ふり返りは、戦績にも手順にも残らない
  expect(await p.evaluate(() => [fc.save.data.tally.tito, fc.save.data.game])).toEqual([expect.objectContaining({ win: 0, loss: 1, draw: 0 }), null]);
});

test('引き継ぎ: 書き出したコードを別のブラウザーで読み込むと、対局の途中まで同じになる', async ({ game: p, browser }) => {
  await seed(p, { started: true, exp: 'rules', step: 'town', flags: { marks: 3, tito: 1 }, place: BY_TITO, game: catGame('e2e4 e7e5 g1f3 b8c6', { side: 'w', base: 600, inc: 5 }, { clock: { w: 512_000, b: 498_000 } }), tally: { daniele: { win: 2, loss: 1, draw: 0 } } });
  await p.waitForTimeout(350);
  await p.locator('.tile', { hasText: '設定' }).tap();
  await p.waitForTimeout(350);
  await p.locator('.sheet .btn', { hasText: '引き継ぎコード' }).tap();
  await p.waitForTimeout(350);
  await p.locator('.btn', { hasText: '書き出す' }).tap();
  const code = await p.locator('textarea').inputValue();
  expect(code).toMatch(/^FC1\./);
  await p.close(); // 裏で描き続けると、読み込む側が遅くなる

  const other = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const q = await other.newPage();
  await q.goto(URL);
  await booted(q);
  // 読み込む側は、別の記録で庭を歩いている途中
  await seed(q, { started: true, exp: 'new', step: 'after', flags: { ticket: 1 }, place: { x: 0, z: 0, yaw: 0 }, game: null });
  await q.locator('#continue').tap();
  await q.waitForFunction(() => fc.mode?.name === 'walk', null, { timeout: 20_000 });
  await q.waitForTimeout(700);
  await q.locator('button[aria-label="メニュー"]').tap();
  await q.waitForTimeout(350);
  await q.locator('.sheet .btn', { hasText: '設定' }).tap();
  await q.waitForTimeout(350);
  await q.locator('.sheet .btn', { hasText: '引き継ぎコード' }).tap();
  await q.waitForTimeout(350);
  // 途中で切れたコードは、いまの記録を壊さずに断る
  await q.locator('textarea').fill(code.slice(0, -40));
  await q.locator('.btn', { hasText: '読み込む' }).tap();
  await q.waitForTimeout(350);
  await q.locator('.dialog .btn', { hasText: '置きかえる' }).tap();
  await expect(q.locator('.sheet').last()).toContainText('読み取れませんでした');
  expect(await q.evaluate(() => [fc.mode.name, fc.save.data.tally.daniele])).toEqual(['walk', undefined]);

  await q.locator('textarea').fill(code);
  await q.locator('.btn', { hasText: '読み込む' }).tap();
  await q.waitForTimeout(350);
  await Promise.all([q.waitForEvent('load'), q.locator('.dialog .btn', { hasText: '置きかえる' }).tap()]);
  await booted(q);
  expect(await q.evaluate(() => [fc.save.data.tally.daniele.win, fc.save.data.game.moves.join(' '), fc.save.data.game.clock.w])).toEqual([2, 'e2e4 e7e5 g1f3 b8c6', 512_000]);
  // いた場所も、読み込む前の庭の位置で上書きされない
  expect(await q.evaluate(() => fc.save.data.place)).toEqual(BY_TITO);
  await q.locator('#continue').tap();
  await myTurn(q);
  expect(await q.evaluate(() => [fc.mode.s.me, fc.mode.s.game.ply])).toEqual(['w', 4]);
  await other.close();
});

/** はじめの問いに答えると、強さをあとから変えられることを、ひとこと知らせる。押して先へ */
const pastLevelNote = (p: Page): Promise<void> =>
  expect.poll(async () => {
    if (await p.locator('.nar').count()) return true;
    await p.touchscreen.tap(195, 700);
    return false;
  }, { timeout: 20_000, intervals: [400] }).toBe(true);

test('はじまりの語りの途中で閉じても、つづきから同じ場面へ戻れる', async ({ game: p }) => {
  await p.waitForTimeout(350);
  await p.locator('#new-game').tap();
  await p.locator('.choice').nth(1).waitFor();
  await p.waitForTimeout(350);
  await p.locator('.choice').nth(1).tap();
  await pastLevelNote(p);
  await p.locator('.nar').first().waitFor();
  await p.waitForTimeout(600);
  await p.reload();
  await booted(p);
  await p.locator('#continue').tap();
  await p.locator('.nar, .talk-text').first().waitFor({ timeout: 20_000 });
  if (await p.locator('.nar-skip').count()) await p.locator('.nar-skip').tap();
  await tapUntil(p, 'walk');
  expect(await p.evaluate(() => [fc.save.data.exp, fc.save.data.step])).toEqual(['rules', 'meet']);
});

test('2つの画面で開いたとき: 古いほうへもどると、新しいほうの続きへ案内し、記録は巻きもどらない', async ({ game: p, context }) => {
  await seed(p, { started: true, exp: 'rules', step: 'town', place: { x: 1, z: 5, yaw: 0 }, goals: 1 });
  // あとから開いたほうで、旅が進む。iPhone のブラウザーのタブとして開いている
  const q = await context.newPage();
  await q.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => false }));
  await q.goto(URL);
  await booted(q);
  await q.evaluate(() => { fc.save.data.goals = 7; fc.save.save(); });
  await q.waitForTimeout(500);
  await q.locator('.tile', { hasText: '設定' }).tap();
  await expect(q.locator('.sheet')).toContainText('自動で保存しています');
  await expect(q.locator('.sheet')).toContainText('ホーム画面に追加');
  await q.close();
  // 前から開いていたほうへもどる
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(p.locator('.dialog')).toContainText('ほかの画面で、旅が進んでいます');
  await p.evaluate(() => { fc.save.data.goals = 2; fc.persist(); });
  await p.waitForTimeout(350);
  await p.locator('.dialog .btn', { hasText: '開き直す' }).tap();
  await p.waitForFunction(() => document.getElementById('boot'));
  await booted(p);
  expect(await p.evaluate(() => [fc.save.data.goals, fc.save.late])).toEqual([7, false]);
  await p.waitForTimeout(500);
  await p.locator('.tile', { hasText: '設定' }).tap();
  await expect(p.locator('.sheet')).toContainText('自動で保存しています');
  await expect(p.locator('.sheet')).not.toContainText('ホーム画面に追加');
});

test('保存が使えないブラウザーでも、断りを出して遊べる', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await c.addInitScript(() => Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('denied', 'SecurityError'); } }));
  const p = await c.newPage(), bad: string[] = [];
  p.on('pageerror', (e) => bad.push(e.message));
  await p.goto(URL);
  await booted(p);
  expect(await p.evaluate(() => fc.save.status)).toBe('unavailable');
  await p.waitForTimeout(500);
  await expect(p.locator('.title-foot.warn')).toContainText('記録を残せません');
  await p.locator('#new-game').tap();
  await p.locator('.choice').nth(1).waitFor();
  await p.waitForTimeout(350);
  await p.locator('.choice').nth(1).tap();
  await pastLevelNote(p);
  await p.locator('.nar-skip').tap();
  await p.locator('.talk-text').waitFor({ timeout: 20_000 });
  await tapUntil(p, 'walk');
  expect(await mode(p)).toBe('walk');
  await p.waitForTimeout(700);
  await p.locator('button[aria-label="メニュー"]').tap();
  await expect(p.locator('.sheet').last()).toContainText('記録を残せません');
  await p.waitForTimeout(350);

  // 控えたコードを読み込めば、そこから続く。ページは読み直さない（読み直すと消えてしまう）
  const code = await p.evaluate(() => {
    const now = fc.save.data;
    fc.save.data = { ...now, step: 'after', flags: { ticket: 1 }, place: { x: 4, z: 6, yaw: 0 }, tally: { daniele: { win: 3, loss: 0, draw: 0 } } };
    const out = fc.save.export();
    fc.save.data = now;
    return out;
  });
  await p.locator('.sheet .btn', { hasText: '設定' }).tap();
  await p.waitForTimeout(350);
  await p.locator('.sheet .btn', { hasText: '引き継ぎコード' }).tap();
  await p.waitForTimeout(350);
  await p.locator('textarea').fill(code);
  // 庭の自動保存は4秒おき。毎こま来るようにして、入れ替えた直後に重なっても、前の居場所で上書きしないことを見る
  await p.evaluate(() => Object.defineProperty(fc.mode, 'saveT', { get: () => 99, set: () => undefined }));
  await p.locator('.btn', { hasText: '読み込む' }).tap();
  await p.waitForTimeout(350);
  await p.locator('.dialog .btn', { hasText: '置きかえる' }).tap();
  await p.locator('#continue').waitFor({ timeout: 15_000 });
  await expect(p.locator('.sheet')).toHaveCount(0);
  expect(await p.evaluate(() => [fc.save.data.tally.daniele.win, fc.save.data.place, fc.save.data.step])).toEqual([3, { x: 4, z: 6, yaw: 0 }, 'after']);
  expect(bad).toEqual([]);
  await c.close();
});

test('毛の細かさは、スマホでは「軽い」から。細かくすると、カクつくことを知らせる', async ({ game: p }) => {
  await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1, lifted: 1 }, place: { x: 0, z: 0, yaw: 0 }, game: null });
  const fur = (): Promise<number> => p.evaluate(() => fc.stage.frank.fur.layers);
  expect(await p.evaluate(() => [fc.save.data.settings.fur, fc.stage.fur])).toEqual([null, 'low']);
  await expect.poll(fur).toBe(0);
  await p.getByRole('button', { name: '設定' }).tap();
  const row = p.getByRole('radiogroup', { name: '毛の細かさ' }), warn = p.locator('.sheet .warn');
  await expect(row.getByRole('radio', { name: '軽い' })).toHaveAttribute('aria-checked', 'true');
  await expect(warn).toBeHidden();
  await row.getByRole('radio', { name: 'きれい' }).tap();
  await expect(warn).toContainText('カクつく');
  await expect.poll(fur).toBeGreaterThan(0);
  await p.evaluate(() => fc.save.save());
  await p.reload();
  await booted(p);
  expect(await p.evaluate(() => [fc.save.data.settings.fur, fc.stage.fur])).toEqual(['high', 'high']);
  await p.getByRole('button', { name: '設定' }).tap();
  await expect(warn).toBeVisible();
  await row.getByRole('radio', { name: '軽い' }).tap();
  await expect(warn).toBeHidden();
  await expect.poll(fur).toBe(0);
});

test('画質「軽い」: 小さい絵と少ない画素で描き、遊べる', async ({ game: p }) => {
  await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1, lifted: 1 }, place: { x: 0, z: 0, yaw: 0 }, game: null });
  await p.evaluate(() => { fc.save.data.settings.quality = 'low'; fc.save.save(); });
  await p.reload();
  await booted(p);
  await p.locator('#continue').tap();
  await p.waitForFunction(() => fc.mode?.name === 'walk', null, { timeout: 20_000 });
  const low = await p.evaluate(() => [fc.gfx.renderer.getPixelRatio(), fc.gfx.renderer.info.memory.textures]);
  expect(low[0]).toBeLessThanOrEqual(1);
});
