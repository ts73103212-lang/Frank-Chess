import type { Page } from '@playwright/test';
import { booted, BY_TITO, expect, myTurn, pick, play, savedGame, seed, talkOut, tapUntil, test, URL, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** 白がつぎの一手 h5f7 で詰む局面まで進んだ、物語の一局 */
const nearMate = (opponent: string, venue: string) => savedGame('e2e4 e7e5 d1h5 b8c6 f1c4 g8f6', { teacher: true }, { opponent, venue });
const data = (p: Page): Promise<any> => p.evaluate(() => fc.save.data); // eslint-disable-line @typescript-eslint/no-explicit-any
/** 言葉の切れ目の見えない印をのぞいた、めあての文 */
const goal = (p: Page): Promise<string> => p.evaluate(() => (document.querySelector('.goal')?.textContent ?? '').replace(/[\u200b\u2060]/g, ''));
const resume = async (p: Page): Promise<void> => {
  await p.locator('#continue').tap();
};
/** 会話を送りながら、その物が画面に出るまで進む（場面が「歩く」にならない所で使う） */
async function through(p: Page, sel: string, sec = 60): Promise<void> {
  const end = Date.now() + sec * 1000;
  while (!(await p.locator(sel).first().isVisible())) {
    if (Date.now() > end) throw new Error(`${sel} が出ない`);
    await p.evaluate(() => fc.talk.open && !document.querySelector('.choice') && fc.talk.advance());
    await p.waitForTimeout(150);
  }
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
      const ok = fc.stage.world.zones.some((q: any) => (q.rect ? x >= q.rect[0] - 1e-3 && x <= q.rect[1] + 1e-3 && z >= q.rect[2] - 1e-3 && z <= q.rect[3] + 1e-3 : Math.hypot(x - q.disc[0], z - q.disc[1]) <= q.disc[2] + 1e-3)); // eslint-disable-line @typescript-eslint/no-explicit-any
      if (!ok) out.push([x, z]);
      requestAnimationFrame(look);
    };
    look();
  });
  await p.waitForFunction(() => !fc.mode.walker.walking, null, { timeout: 90_000 });
  const at = await p.evaluate(() => fc.stage.frank.root.position.toArray());
  expect(Math.hypot(at[0] - 19.6, at[2] + 20.6)).toBeLessThan(0.6);
  expect(await p.evaluate(() => (window as any).__out)).toEqual([]); // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(await p.evaluate(() => fc.stage.world.area)).toBe('arena');
  // 歩いて行ける所は、街を出るまで手放さない。歩いては行けない城の上は、読まない
  expect(await p.evaluate(() => ['garden', 'alley', 'arena', 'river', 'castle', 'terrace'].filter((n) => fc.stage.world.isOpen(n)))).toEqual(['garden', 'alley', 'arena', 'river', 'castle']);
  await expect(p.locator('#action')).toBeVisible();
});

test('はじめてのねこ: 盤を選んで一局がはじまる。駒の少ない盤には、相手のクイーンもルークもいない', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, { started: true, exp: 'new', step: 'town', flags: { marks: 3 }, place: BY_TITO });
  await resume(p);
  await walking(p);
  expect(await goal(p)).toContain('ねこ');
  await expect(p.locator('#action')).toContainText('話す');
  await p.locator('#action').tap();
  await pick(p, '駒の少ない盤');
  await tapUntil(p, 'match');
  await myTurn(p);
  // 白は、ルークがふたつとナイトがふたつ。クイーンはどちらにもいない
  expect(await p.evaluate(() => { const c = fc.mode.s.game.material(); return [c.w.r, c.w.n, c.w.q, c.b.r, c.b.n, c.b.q]; })).toEqual([2, 2, 0, 0, 2, 0]);
  await play(p, 'a1', 'a4');
  await p.waitForFunction(() => fc.mode.s.game.ply === 2 && fc.mode.s.phase === 'mine', null, { timeout: 30_000 });
  const d = await data(p);
  expect([d.game.opponent, d.game.mode, d.game.moves.length, d.flags.tito]).toEqual(['tito', 'story', 2, 1]);
});

test('クイーン落ちでも、ねこに挑める。もう一局も、同じ盤で', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, { started: true, exp: 'new', step: 'town', flags: { marks: 3, tito: 1 }, place: BY_TITO });
  await resume(p);
  await walking(p);
  await p.locator('#action').tap();
  await pick(p, '一局やろう');
  await pick(p, 'クイーン落ち');
  await tapUntil(p, 'match');
  await myTurn(p);
  const men = () => p.evaluate(() => { const c = fc.mode.s.game.material(); return [c.w.q, c.w.r, c.b.q, c.b.r, fc.mode.s.game.ply]; });
  expect(await men()).toEqual([1, 2, 0, 2, 0]);
  await p.locator('#resign').tap();
  await p.waitForTimeout(400);
  await p.locator('.dialog .btn.red').tap();
  await p.locator('#result-next').waitFor({ timeout: 25_000 });
  await p.waitForTimeout(350);
  await p.locator('.result .btn', { hasText: 'もう一局' }).tap();
  await p.waitForFunction(() => fc.mode?.name === 'match' && fc.mode.s.phase === 'mine', null, { timeout: 30_000 });
  expect(await men()).toEqual([1, 2, 0, 2, 0]);
});

test('ねことの一局: 勝った画面で閉じても、続きから。足あとは1度だけもらえる', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, { started: true, exp: 'rules', step: 'town', flags: { marks: 3, tito: 1 }, place: BY_TITO, game: nearMate('tito', 'tito') });
  await resume(p);
  await win(p);
  await expect(p.locator('.result .card')).toContainText('フランクの勝ち');
  // 勝ったら、まず話の続きへ。「もう一局」は出さない
  await expect(p.locator('.result .btn', { hasText: 'もう一局' })).toHaveCount(0);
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

test('別のねことの指しかけがあれば、消してよいかを先にたずねる', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, { started: true, exp: 'rules', step: 'town', flags: { marks: 7, tito: 1, adriano: 1 }, place: BY_TITO, game: savedGame('e2e4 e7e5 g1f3 b8c6', { teacher: true }, { opponent: 'adriano', venue: 'gate' }) });
  // 「つづきから」は指しかけの盤へ入るので、いちど街へもどる
  await resume(p);
  await myTurn(p, 4);
  await p.locator('#match-menu').tap();
  await p.waitForTimeout(400);
  await p.locator('.sheet .btn', { hasText: '中断してもどる' }).tap();
  await walking(p);
  const ask = async (): Promise<void> => {
    await expect(p.locator('#action')).toContainText('話す', { timeout: 15_000 });
    await p.locator('#action').tap();
    await pick(p, '一局やろう');
    await expect(p.locator('.dialog')).toContainText('アドリアーノとの対局・3手目', { timeout: 15_000 });
    await p.waitForTimeout(350);
  };
  await ask();
  await p.locator('.dialog .btn', { hasText: 'やめておく' }).tap();
  await walking(p);
  expect((await data(p)).game.moves.join(' ')).toBe('e2e4 e7e5 g1f3 b8c6');
  await ask();
  await p.locator('.dialog .btn', { hasText: '新しく始める' }).tap();
  await pick(p, 'ルーク落ち');
  await tapUntil(p, 'match');
  await myTurn(p);
  const g = (await data(p)).game;
  expect([g.opponent, g.options.handicap]).toEqual(['tito', 'rook']);
});

test('三局がんばれば、負けても足あとがもらえる', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, { started: true, exp: 'rules', step: 'town', flags: { marks: 3, tito: 1, tries_tito: 2 }, tally: { tito: { win: 0, loss: 2, draw: 0 } }, place: BY_TITO, game: nearMate('tito', 'tito') });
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

test('門番のねこに勝つ → 足あとが五つそろう → 門は開かず、兄が切符をくれる → 庭', async ({ game: p }) => {
  test.setTimeout(240_000);
  // 足あとが足りなくても、門番に勝てば認めてもらえる
  await seed(p, { started: true, exp: 'skilled', step: 'town', flags: { marks: 3, tito: 1, adriano: 1 }, place: { x: -13.4, z: -47.6, yaw: 2.6 }, game: nearMate('adriano', 'gate') });
  await resume(p);
  await win(p);
  await p.locator('#result-next').tap();
  await p.locator('.talk-text').waitFor({ timeout: 30_000 });
  await talkOut(p);
  let d = await data(p);
  expect([d.flags.marks, d.flags.gate, d.step, d.flags.ticket]).toEqual([31, undefined, 'town', undefined]);
  expect(await goal(p)).toContain('兄に、足あと');

  // 門の前に、兄がいる。となりのねこに近い側に立っても、めあての兄と話す
  await p.evaluate(() => { const b = fc.stage.daniele.root.position; fc.stage.frank.place(b.x - 0.5, b.z + 1.5, 2.8); });
  expect(await p.evaluate(() => fc.stage.daniele.root.visible)).toBe(true);
  await expect(p.locator('#action')).toContainText('話す', { timeout: 15_000 });
  await p.locator('#action').tap();
  for (let i = 0; i < 60 && !(await p.locator('.tick.big').count()); i++) {
    if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700);
    await p.waitForTimeout(230);
  }
  await p.waitForTimeout(350);
  await p.locator('.endcard .btn').tap();
  // 切符の話のあと、2匹で庭へもどる
  await talkOut(p);
  d = await data(p);
  expect([d.flags.ticket, d.flags.gate, d.step, await p.evaluate(() => fc.stage.world.area)]).toEqual([1, undefined, 'after', 'garden']);
  expect(await goal(p)).toContain('駅');
});

test('旅の終わり: 七つの駒で門が開く → 城の上で、本気の兄との一局', async ({ game: p }) => {
  test.setTimeout(240_000);
  await seed(p, { started: true, exp: 'skilled', step: 'final', flags: { marks: 31, tito: 1, adriano: 1, ticket: 1, lifted: 1, home: 1, sworn: 1 }, place: { x: -11.4, z: -50.6, yaw: 3.1 } });
  await resume(p);
  await walking(p);
  await expect(p.locator('#action')).toContainText('駒をはめる', { timeout: 15_000 });
  await p.locator('#action').tap();
  await through(p, '#key-0');
  // 駒は、自分で1つずつ。七つでは開かず、さいごに、首の白いポーン
  for (let i = 0; i < 7; i++) {
    await p.locator(`#key-${i}`).tap({ timeout: 15_000 });
    await expect(p.locator('.cheer').last()).toBeVisible();
  }
  await through(p, '#key-7');
  expect((await data(p)).flags.gate).toBeUndefined();
  await p.locator('#key-7').tap({ timeout: 15_000 });
  await p.waitForFunction(() => fc.save.data.flags.gate === 1, null, { timeout: 30_000 });
  await talkOut(p);

  await p.evaluate(() => fc.stage.frank.place(-12, -50.6, Math.PI));
  await expect(p.locator('#action')).toContainText('のぼる', { timeout: 15_000 });
  await p.locator('#action').tap();
  await p.waitForFunction(() => fc.stage.world.area === 'terrace' && fc.save.data.flags.top === 1 && fc.talk.open, null, { timeout: 60_000 });
  await talkOut(p);
  await p.evaluate(() => { const b = fc.stage.daniele.root.position; fc.stage.frank.place(b.x + 0.5, b.z + 1.1, Math.PI); });
  await expect(p.locator('#action')).toContainText('話す', { timeout: 15_000 });
  await p.locator('#action').tap();
  await tapUntil(p, 'match');
  await myTurn(p);
  const d = await data(p);
  expect([d.game.opponent, d.game.venue, d.flags.top]).toEqual(['daniele', 'terrace', 1]);
  // 助言の道具は無く、投了だけは、いつもの所にある。兄は、銀のモノクルをかけている
  expect(await p.locator('.mt-tools .tool').allInnerTexts()).toEqual(['真上から', '投了']);
  expect(await p.evaluate(() => fc.stage.lens.on)).toBe(true);
});

const ON_TOP = { marks: 31, tito: 1, adriano: 1, ticket: 1, lifted: 1, home: 1, sworn: 1, gate: 1, top: 1, met: 1 };

test('旅を終えた朝: 兄がモノクルをかけて、一局を申し込む', async ({ game: p }) => {
  test.setTimeout(180_000);
  await seed(p, { started: true, exp: 'rules', step: 'final', flags: { marks: 31, ticket: 1, lifted: 1 }, tally: { luca: { win: 1, loss: 0, draw: 0, best: 23 } } });
  await resume(p);
  await p.waitForFunction(() => fc.talk.open, null, { timeout: 60_000 });
  await through(p, '.choice');
  await expect(p.locator('.choice')).toHaveCount(3);
  expect(await p.evaluate(() => fc.stage.lens.on)).toBe(true);
  expect((await data(p)).flags.home).toBe(1);
  await p.locator('.choice', { hasText: 'やる' }).tap();
  await through(p, '#keys-go');
  await p.locator('#keys-go').tap();
  await walking(p);
  expect((await data(p)).flags.sworn).toBe(1);
  await expect(p.locator('.goal')).toContainText('門');
});

test('城の上の一局に勝つと、札は出ずに話へ。銀の盤をもらって、つぎの朝の庭へ', async ({ game: p }) => {
  test.setTimeout(180_000);
  await seed(p, { started: true, exp: 'rules', step: 'final', flags: ON_TOP, place: { x: -1.6, z: -203.4, yaw: 3.1 }, game: nearMate('daniele', 'terrace') });
  await resume(p);
  await myTurn(p);
  await play(p, 'h5', 'f7');
  await p.waitForFunction(() => fc.talk.open, null, { timeout: 60_000 });
  expect(await p.locator('#result-next').count()).toBe(0);
  expect(await p.evaluate(() => fc.stage.world.area)).toBe('terrace');
  await through(p, 'button:has-text("うれしい")');
  await p.locator('button', { hasText: 'うれしい' }).tap();
  await talkOut(p);
  const d = await data(p);
  expect([d.step, d.flags.outcome, d.flags.summer, d.cosmetics.board, d.tally.daniele.win, await p.evaluate(() => fc.stage.world.area)]).toEqual(['done', undefined, 1, 'silver', 1, 'garden']);
});

test('城の上の一局に負けても、話のあとは、つぎの朝の庭へ', async ({ game: p }) => {
  test.setTimeout(180_000);
  await seed(p, { started: true, exp: 'rules', step: 'final', flags: ON_TOP, place: { x: -1.6, z: -203.4, yaw: 3.1 }, game: nearMate('daniele', 'terrace') });
  await resume(p);
  await myTurn(p);
  await p.locator('#resign').tap();
  await p.getByRole('button', { name: '投了する' }).tap();
  await p.locator('#result-next').tap({ timeout: 30_000 });
  await p.waitForFunction(() => fc.talk.open, null, { timeout: 30_000 });
  await talkOut(p);
  const d = await data(p);
  expect([d.step, d.flags.outcome, d.flags.summer, d.cosmetics.board, d.tally.daniele.loss, await p.evaluate(() => fc.stage.world.area)]).toEqual(['done', undefined, 1, 'walnut', 1, 'garden']);
});

test('つぎの場所を読みこめなくても、いまいる所で遊びつづけられる', async ({ browser }) => {
  test.setTimeout(120_000);
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await c.newPage(), thrown: string[] = [];
  p.on('pageerror', (e) => thrown.push(e.message));
  await p.goto(URL);
  await booted(p);
  await seed(p, { started: true, exp: 'rules', step: 'final', flags: { marks: 31, tito: 1, adriano: 1, ticket: 1, home: 1, sworn: 1, gate: 1, top: 1 }, place: { x: -12, z: -50.6, yaw: 3.14 } });
  await resume(p);
  await walking(p);
  await p.route('**/rome_terrace*', (r) => r.abort());
  await expect(p.locator('#action')).toContainText('のぼる', { timeout: 15_000 });
  await p.locator('#action').tap();
  await expect(p.locator('.toast')).toContainText('読みこめませんでした', { timeout: 40_000 });
  await walking(p);
  expect(await p.evaluate(() => fc.stage.world.area)).toBe('castle');
  // 電波が戻れば、そのまま上がれる
  await p.unroute('**/rome_terrace*');
  await p.locator('#action').tap();
  await p.waitForFunction(() => fc.stage.world.area === 'terrace' && fc.mode?.name === 'walk', null, { timeout: 60_000 });
  expect(thrown).toEqual([]);
  await c.close();
});
