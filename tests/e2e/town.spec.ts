import type { Page } from '@playwright/test';
import { booted, expect, myTurn, play, savedGame, seed, tapUntil, test, URL } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** 白がつぎの一手 h5f7 で詰む局面まで進んだ、物語の一局 */
const nearMate = (opponent: string, venue: string) => savedGame('e2e4 e7e5 d1h5 b8c6 f1c4 g8f6', { teacher: true }, { opponent, venue });
const data = (p: Page): Promise<any> => p.evaluate(() => fc.save.data); // eslint-disable-line @typescript-eslint/no-explicit-any
/** 言葉の切れ目の見えない印をのぞいた、めあての文 */
const goal = (p: Page): Promise<string> => p.evaluate(() => (document.querySelector('.goal')?.textContent ?? '').replace(/[\u200b\u2060]/g, ''));
const resume = async (p: Page): Promise<void> => {
  await p.locator('#continue').tap();
};
/** 会話も場面の移り変わりもすんで、歩ける状態 */
const walking = (p: Page): Promise<unknown> => p.waitForFunction(() => fc.mode?.name === 'walk' && !fc.turning && !fc.talk.open && !fc.mode.busy, null, { timeout: 40_000 });
/** 会話を送りながら、歩けるようになるまで */
async function talkOut(p: Page): Promise<void> {
  for (let i = 0; i < 90; i++) {
    if (await p.evaluate(() => fc.mode?.name === 'walk' && !fc.turning && !fc.talk.open && !fc.mode.busy)) return;
    if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700);
    await p.waitForTimeout(230);
  }
  await walking(p);
}
async function win(p: Page): Promise<void> {
  await myTurn(p);
  await play(p, 'h5', 'f7');
  await p.locator('#result-next').waitFor({ timeout: 25_000 });
  await p.waitForTimeout(350);
}

test('兄の書き置き: 解くと金の足あとが1つ。つぎの盤まで、街の外へはみ出さずに歩いて行ける', async ({ game: p }) => {
  test.setTimeout(180_000);
  await seed(p, { started: true, exp: 'new', step: 'town', place: { x: 10.1, z: 2.3, yaw: 2.6 } });
  await resume(p);
  await walking(p);
  expect(await goal(p)).toContain('カフェ');
  await p.locator('#action').tap();
  await tapUntil(p, 'lesson');
  await p.waitForFunction(() => fc.mode.table?.enabled && !fc.stage.rig.moving, null, { timeout: 25_000 });
  await play(p, 'b6', 'b8');
  await p.locator('.coach .btn.orange').first().tap({ timeout: 20_000 });
  await talkOut(p);
  expect((await data(p)).flags.marks).toBe(1);
  expect(await goal(p)).toContain('コロッセオ');

  // 凱旋門をくぐって、コロッセオ前へ。歩いている間ずっと、歩いてよい範囲の中にいる
  expect(await p.evaluate(() => fc.mode.walker.goTo(19.6, -20.6))).toBe(true);
  await p.evaluate(() => {
    const out: number[][] = ((window as any).__out = []); // eslint-disable-line @typescript-eslint/no-explicit-any
    const look = (): void => {
      const { x, z } = fc.stage.frank.root.position;
      const ok = fc.stage.rome.zones.some((q: any) => (q.rect ? x >= q.rect[0] - 1e-3 && x <= q.rect[1] + 1e-3 && z >= q.rect[2] - 1e-3 && z <= q.rect[3] + 1e-3 : Math.hypot(x - q.disc[0], z - q.disc[1]) <= q.disc[2] + 1e-3)); // eslint-disable-line @typescript-eslint/no-explicit-any
      if (!ok) out.push([x, z]);
      requestAnimationFrame(look);
    };
    look();
  });
  await p.waitForFunction(() => !fc.mode.walker.walking, null, { timeout: 90_000 });
  const at = await p.evaluate(() => fc.stage.frank.root.position.toArray());
  expect(Math.hypot(at[0] - 19.6, at[2] + 20.6)).toBeLessThan(0.6);
  expect(await p.evaluate(() => (window as any).__out)).toEqual([]); // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(await p.evaluate(() => fc.stage.rome.area)).toBe('arena');
  // 遠くなった庭は手放し、いつも3か所まで
  expect(await p.evaluate(() => ['garden', 'alley', 'arena', 'river', 'castle', 'terrace'].filter((n) => fc.stage.rome.isOpen(n)).length)).toBeLessThanOrEqual(3);
  await expect(p.locator('#action')).toBeVisible();
});

test('はじめてのねこ: 話しかけると、駒の少ない盤で一局がはじまる', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, { started: true, exp: 'new', step: 'town', flags: { marks: 3 }, place: { x: 31.6, z: -25.2, yaw: 2.4 } });
  await resume(p);
  await walking(p);
  expect(await goal(p)).toContain('ねこ');
  await expect(p.locator('#action')).toContainText('話す');
  await p.locator('#action').tap();
  await tapUntil(p, 'match');
  await myTurn(p);
  // 白は、ルークがふたつとナイトがふたつ。クイーンはどちらにもいない
  expect(await p.evaluate(() => { const c = fc.mode.s.game.material(); return [c.w.r, c.w.n, c.w.q, c.b.r, c.b.n, c.b.q]; })).toEqual([2, 2, 0, 0, 2, 0]);
  await play(p, 'a1', 'a4');
  await p.waitForFunction(() => fc.mode.s.game.ply === 2 && fc.mode.s.phase === 'mine', null, { timeout: 30_000 });
  const d = await data(p);
  expect([d.game.opponent, d.game.mode, d.game.moves.length, d.flags.tito]).toEqual(['tito', 'story', 2, 1]);
});

test('ねことの一局: 勝った画面で閉じても、続きから。足あとは1度だけもらえる', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, { started: true, exp: 'rules', step: 'town', flags: { marks: 3, tito: 1 }, place: { x: 31.6, z: -25.2, yaw: 2.4 }, game: nearMate('tito', 'tito') });
  await resume(p);
  await win(p);
  await expect(p.locator('.result .card')).toContainText('フランクの勝ち');
  expect((await data(p)).tally.tito.win).toBe(1);

  await p.reload();
  await booted(p);
  await resume(p);
  await p.locator('.talk-text').waitFor({ timeout: 30_000 });
  await talkOut(p);
  const d = await data(p);
  expect([d.flags.marks, d.flags.outcome, d.tally.tito.win, d.game, d.step]).toEqual([7, undefined, 1, null, 'town']);
  expect(await goal(p)).toContain('橋');
});

test('三局がんばれば、負けても足あとがもらえる', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, { started: true, exp: 'rules', step: 'town', flags: { marks: 3, tito: 1 }, tally: { tito: { win: 0, loss: 2, draw: 0 } }, place: { x: 31.6, z: -25.2, yaw: 2.4 }, game: nearMate('tito', 'tito') });
  await resume(p);
  await myTurn(p);
  await p.locator('#resign').tap();
  await p.waitForTimeout(350);
  await p.locator('.dialog .btn.red').tap();
  await p.locator('#result-next').waitFor({ timeout: 20_000 });
  await p.waitForTimeout(350);
  await p.locator('#result-next').tap();
  await p.locator('.talk-text').waitFor({ timeout: 30_000 });
  await talkOut(p);
  const d = await data(p);
  expect([d.flags.marks, d.tally.tito]).toEqual([7, expect.objectContaining({ win: 0, loss: 3 })]);
});

test('門番のねこに勝つ → 足あとが五つそろって門が開く → 城の上で、兄との一局', async ({ game: p }) => {
  test.setTimeout(240_000);
  // 足あとが足りなくても、門番に勝てば認めてもらえる
  await seed(p, { started: true, exp: 'skilled', step: 'town', flags: { marks: 3, tito: 1, adriano: 1 }, place: { x: -13.4, z: -47.6, yaw: 2.6 }, game: nearMate('adriano', 'gate') });
  await resume(p);
  await win(p);
  await p.locator('#result-next').tap();
  await p.locator('.talk-text').waitFor({ timeout: 30_000 });
  await talkOut(p);
  let d = await data(p);
  expect([d.flags.marks, d.flags.gate, d.step]).toEqual([31, 1, 'match']);

  // 開いた門から、上へ
  await p.evaluate(() => fc.stage.frank.place(-12, -50.6, Math.PI));
  await expect(p.locator('#action')).toContainText('のぼる', { timeout: 15_000 });
  await p.locator('#action').tap();
  await p.waitForFunction(() => fc.stage.rome.area === 'terrace' && fc.save.data.flags.top === 1 && fc.talk.open, null, { timeout: 60_000 });
  await talkOut(p);
  await p.evaluate(() => { const b = fc.stage.daniele.root.position; fc.stage.frank.place(b.x + 0.5, b.z + 1.1, Math.PI); });
  await expect(p.locator('#action')).toContainText('話す', { timeout: 15_000 });
  await p.locator('#action').tap();
  await tapUntil(p, 'match');
  await myTurn(p);
  d = await data(p);
  expect([d.game.opponent, d.game.venue, d.flags.top, d.flags.ticket]).toEqual(['daniele', 'terrace', 1, undefined]);
});

test('城の上で兄に勝つ → 切符 → つぎの朝の庭', async ({ game: p }) => {
  test.setTimeout(180_000);
  await seed(p, { started: true, exp: 'rules', step: 'match', flags: { marks: 31, tito: 1, adriano: 1, gate: 1, top: 1, met: 1 }, place: { x: -1.6, z: -203.4, yaw: 3.1 }, game: nearMate('daniele', 'terrace') });
  await resume(p);
  await win(p);
  await p.locator('#result-next').tap();
  for (let i = 0; i < 60 && !(await p.locator('.tick.big').count()); i++) {
    if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700);
    await p.waitForTimeout(230);
  }
  expect(await p.evaluate(() => fc.stage.rome.area)).toBe('terrace');
  await p.waitForTimeout(350);
  await p.locator('.endcard .btn').tap();
  await p.waitForFunction(() => fc.stage.rome.area === 'garden' || fc.talk.open, null, { timeout: 40_000 });
  await talkOut(p);
  const d = await data(p);
  expect([d.flags.ticket, d.step, d.tally.daniele.win, await p.evaluate(() => fc.stage.rome.area)]).toEqual([1, 'after', 1, 'garden']);
});

test('つぎの場所を読みこめなくても、いまいる所で遊びつづけられる', async ({ browser }) => {
  test.setTimeout(120_000);
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await c.newPage(), thrown: string[] = [];
  p.on('pageerror', (e) => thrown.push(e.message));
  await p.goto(URL);
  await booted(p);
  await seed(p, { started: true, exp: 'rules', step: 'match', flags: { marks: 31, tito: 1, adriano: 1, gate: 1, top: 1 }, place: { x: -12, z: -50.6, yaw: 3.14 } });
  await resume(p);
  await walking(p);
  await p.route('**/rome_terrace*', (r) => r.abort());
  await expect(p.locator('#action')).toContainText('のぼる', { timeout: 15_000 });
  await p.locator('#action').tap();
  await expect(p.locator('.toast')).toContainText('読みこめませんでした', { timeout: 40_000 });
  await walking(p);
  expect(await p.evaluate(() => fc.stage.rome.area)).toBe('castle');
  // 電波が戻れば、そのまま上がれる
  await p.unroute('**/rome_terrace*');
  await p.locator('#action').tap();
  await p.waitForFunction(() => fc.stage.rome.area === 'terrace' && fc.mode?.name === 'walk', null, { timeout: 60_000 });
  expect(thrown).toEqual([]);
  await c.close();
});
