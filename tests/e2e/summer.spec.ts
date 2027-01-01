import type { Page } from '@playwright/test';
import { choices, expect, lose, myTurn, pick, play, savedGame, seed, talkOut, test, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** 旅を終えて、バーリへ会いに来たところ。ルカは、夕方の港にいる */
const BARI = ['ball', 'swap', 'pasta', 'chiesa', 'cat', 'barca', 'duel'];
const BY_LUCA = { x: 60.9, z: -0.6, yaw: 1.6 };
const begin = (o: Record<string, unknown> = {}, flags: Record<string, number> = {}, trip: Record<string, unknown> = {}) => ({
  started: true, exp: 'new', step: 'done', city: 'bari', visited: ['roma', 'bari'], flags: { ticket: 1, marks: 31, lifted: 1, home: 1, sworn: 1, gate: 1, top: 1, met: 1, summer: 1, luca: 1, tito: 1, ...flags },
  trips: { bari: { done: Object.fromEntries(BARI.map((k) => [k, 1])), flags: { met: 1, ticket: 1 }, place: BY_LUCA, outcome: null, ...trip } }, ...o,
});
const goal = (p: Page): Promise<string> => p.evaluate(() => (document.querySelector('.goal')?.textContent ?? '').replace(/[\u200b\u2060]/g, ''));
const plain = async (p: Page, sel: string): Promise<string> => (await p.locator(sel).innerText()).replace(/[\u200b\u2060\n]/g, '');
const level = (p: Page, t: string) => p.getByRole('radiogroup', { name: '強さ' }).locator('button', { hasText: t });
async function talk(p: Page): Promise<void> {
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 20_000 });
}
/** 題名画面から「対局」をひらく */
async function board(p: Page): Promise<void> {
  await p.waitForTimeout(350);
  await p.getByRole('button', { name: '対局', exact: true }).tap();
  await p.waitForTimeout(350);
}

test('駅の地図からルカに会いに行くと、本気の一局ができる。だれも助けない。すむと「対局」でも本気が選べる', async ({ game: p }) => {
  test.setTimeout(200_000);
  await seed(p, begin({ city: 'roma', place: { x: 30.5, z: 1.5, yaw: 1.5 } }));
  await p.locator('#continue').tap();
  await walking(p);
  expect(await goal(p)).toContain('友だちに会いに');
  await p.locator('#action', { hasText: '駅へ' }).tap({ timeout: 20_000 });
  await p.waitForTimeout(350);
  await p.getByRole('button', { name: 'バーリへ行く' }).tap();
  await p.waitForFunction(() => fc.stage.world.city === 'bari', null, { timeout: 40_000 });
  await walking(p);
  expect(await goal(p)).toBe('ルカに話しかけよう');
  await talk(p);
  await choices(p);
  // ボタンの名前に、ほかの部品の飾りが付いていない（リフティングの色の帯と、同じ名前を使ってしまったことがある）
  await expect(p.locator('.choice b', { hasText: 'リフティング' })).toHaveCSS('position', 'static');
  await pick(p, '本気の一局');
  await pick(p, '本気で勝負');
  await myTurn(p);
  const g = await p.evaluate(() => fc.save.data.game);
  expect(g).toMatchObject({ opponent: 'luca', mode: 'story', options: { level: 'ex', side: 'w', handicap: 'none', teacher: false, hints: false, undo: false } });
  expect(await p.locator('.mt-tools .tool').allInnerTexts()).toEqual(['真上から', '投了']);
  await p.locator('#resign').tap();
  await p.getByRole('button', { name: '投了する' }).tap();
  await p.locator('#result-next').waitFor({ timeout: 30_000 });
  expect(await plain(p, '.result .opened')).toContain('ルカの「本気」が選べるようになりました');
  await p.waitForTimeout(350);
  await p.locator('#result-next').tap();
  await p.waitForFunction(() => fc.talk.open, null, { timeout: 30_000 });
  await talkOut(p);
  const d = await p.evaluate(() => fc.save.data);
  expect([d.trips.bari.outcome, d.tally.luca, d.trips.bari.done.duel]).toEqual([null, { win: 0, loss: 1, draw: 0, ex: { win: 0, loss: 1, draw: 0 } }, 1]);
  expect(await goal(p)).toContain('駅から');

  // 題名の「対局」。いま挑んだルカと、城の上で指した兄は「本気」を選べる。ねこには、「本気」が無い。ふだんの強さは2つ（物語・歯ごたえ）
  await seed(p, {});
  await board(p);
  for (const [who, n] of [['luca', 3], ['daniele', 3], ['tito', 2]] as const) {
    await p.locator(`.cast [data-id="${who}"]`).tap();
    await expect(p.getByRole('radiogroup', { name: '強さ' }).locator('button')).toHaveCount(n);
    await expect(level(p, '本気')).toHaveCount(n - 2);
    if (n === 3) await expect(level(p, '本気')).not.toHaveAttribute('aria-disabled', 'true');
  }
  await p.locator('.cast [data-id="luca"]').tap();
  await level(p, '本気').tap();
  await p.locator('.sheet .btn.orange').tap();
  await myTurn(p);
  expect(await p.evaluate(() => fc.save.data.free)).toMatchObject({ opponent: 'luca', mode: 'free', options: { level: 'ex' } });
});

test('本気の一局に勝つと、強くなったルカのことば。つづけて話すと、また挑める', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin({ game: savedGame('e2e4 e7e5 d1h5 b8c6 f1c4 g8f6', { level: 'ex', hints: false, undo: false }, { opponent: 'luca', venue: 'molo' }) }, { sum_luca: 1, ex_luca: 1 }));
  expect(await plain(p, '#continue')).toContain('もうひとつの夏・バーリ');
  await p.locator('#continue').tap();
  await myTurn(p);
  await play(p, 'h5', 'f7');
  await p.locator('#result-next').waitFor({ timeout: 30_000 });
  await expect(p.locator('.result .opened')).toBeVisible();
  await p.waitForTimeout(350);
  await p.locator('#result-next').tap();
  await p.waitForFunction(() => fc.talk.open, null, { timeout: 30_000 });
  await p.touchscreen.tap(195, 700); // 文字を、終わりまで出す
  await expect(p.locator('.talk')).toContainText('まけちゃった');
  await talkOut(p);
  expect(await p.evaluate(() => [fc.save.data.tally.luca.ex, fc.save.data.flags.ex_luca, fc.save.data.trips.bari.outcome])).toEqual([{ win: 1, loss: 0, draw: 0 }, 2, null]);
  await talk(p);
  await pick(p, '本気の一局');
  await expect(p.locator('.choice')).toHaveCount(3);
});

test('本気のリフティングも、話しかけてすぐに挑める。すむと、いつでも選べる', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin({}, { sum_luca: 1 }));
  await p.locator('#continue').tap();
  await walking(p);
  await talk(p);
  await p.locator('.choice', { hasText: 'リフティング' }).waitFor({ timeout: 20_000 });
  await expect(p.locator('.choice')).toHaveCount(4);
  await pick(p, 'リフティング');
  await pick(p, '本気で勝負');
  await p.waitForFunction(() => fc.mode?.name === 'lift' && !fc.mode.behind, null, { timeout: 40_000 });
  expect(await p.evaluate(() => [fc.mode.match.level, fc.mode.rival])).toEqual(['ex', 'luca']);
  await lose(p);
  await expect(p.locator('.result .card')).toContainText('本気・0 - 3');
  expect(await plain(p, '.result .opened')).toContain('ルカの「本気」が選べるようになりました');
  await expect(p.locator('#result-next')).toContainText('街にもどる');
  await p.locator('#result-next').tap();
  await walking(p);
  expect(await p.evaluate(() => fc.save.data.lift.luca)).toMatchObject({ win: 0, loss: 1, ex: { win: 0, loss: 1 } });
  // 「いつもの強さで」を選ぶと、いつもの画面。本気の鍵は、もう無い
  await talk(p);
  await pick(p, 'リフティング');
  await pick(p, 'いつもの強さで');
  await expect(level(p, '本気')).not.toHaveAttribute('aria-disabled', 'true');
});

test('ミラノでは、まず大聖堂の扉へ案内する。中で話したあとは、出口へ', async ({ game: p }) => {
  test.setTimeout(150_000);
  const all = ['ball', 'luca', 'fabio', 'ale', 'cat', 'marco', 'rino', 'gigi', 'tetto', 'cena', 'duel'];
  const lead = (): Promise<unknown> => p.evaluate(() => (({ area, x, z }) => [area, Math.round(x), Math.round(z)])(fc.mode.o.lead));
  const go = async (x: number, z: number): Promise<void> => {
    await expect.poll(() => p.evaluate(([a, b]) => fc.mode.walker.goTo(a, b), [x, z]), { timeout: 40_000 }).toBe(true);
    await p.waitForFunction(() => !fc.mode.walker.walking, null, { timeout: 60_000 });
  };
  await seed(p, begin({ city: 'milano', visited: ['roma', 'milano'], trips: { milano: { done: Object.fromEntries(all.map((k) => [k, 1])), flags: { met: 1, ticket: 1 }, place: { x: 82, z: -12.6, yaw: 3.1 }, outcome: null } } }));
  await p.locator('#continue').tap();
  await walking(p);
  expect([await goal(p), await lead()]).toEqual(['アンドレアに話しかけよう', ['duomo', 82, -17]]);
  await go(82, -15.2);
  await p.locator('#action', { hasText: '入る' }).tap({ timeout: 20_000 });
  await p.waitForFunction(() => fc.stage.world.area === 'navata', null, { timeout: 40_000 });
  await walking(p);
  expect(await lead()).toEqual(['navata', 120, -127]);
  await go(119, -126.2);
  await talk(p);
  await pick(p, 'またあとで');
  await walking(p);
  expect([await goal(p), await lead()]).toEqual(['駅から、つぎの街へ', ['navata', 118, -113]]);
});

test('旅のとちゅうの「対局」に、「本気」は出ない。旅のあとも、まだ挑んでいない友だちには鍵。押しても、開け方は言わない', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, begin({ step: 'after', prefs: { match: { level: 'ex', side: 'w', handicap: 'none', teacher: false, hints: true, undo: true, base: 0, inc: 0 }, lift: 'normal' } }, { summer: 0 }));
  await board(p);
  await p.locator('.cast [data-id="luca"]').tap();
  await expect(p.getByRole('radiogroup', { name: '強さ' }).locator('button')).toHaveCount(2);
  await expect(level(p, 'チェスも楽しむ')).toHaveAttribute('aria-checked', 'true');
  await expect(p.locator('.sheet')).not.toContainText('本気');

  await seed(p, begin());
  await board(p);
  await p.locator('.cast [data-id="luca"]').tap();
  await expect(level(p, '本気')).toHaveAttribute('aria-disabled', 'true');
  await level(p, '本気').tap({ force: true });
  await expect(level(p, '本気')).toHaveAttribute('aria-checked', 'false');
  await expect(p.locator('#match-how')).toContainText('まだ');
  await expect(p.locator('.sheet')).not.toContainText(/二周目|もうひとつの夏|駅|開きます/);
});

test('城の上の本気の一局は、はじめて指す人でも、題名から始めても、だれも助けない', async ({ game: p }) => {
  test.setTimeout(200_000);
  // 「先生モード」のまま始まっていた記録でも。クイーンをただで取られる手にも、声はかからない
  await seed(p, begin({ city: 'roma', place: { x: -1.6, z: -203.4, yaw: 3.1 }, game: savedGame('e2e4 e7e5 d1h5 b8c6', { teacher: true }, { opponent: 'daniele', venue: 'terrace' }) }));
  await p.locator('#continue').tap();
  await myTurn(p);
  expect(await p.evaluate(() => fc.mode.s.saved.options)).toMatchObject({ teacher: false, hints: false, undo: false });
  await play(p, 'h5', 'h7');
  await p.waitForFunction(() => fc.mode.s.game.ply >= 6, null, { timeout: 30_000 });
  await expect(p.locator('.coach')).toHaveCount(0);

  await seed(p, { game: null });
  await board(p);
  await p.locator('.cast [data-id="daniele"]').tap();
  const help = p.getByRole('switch', { name: 'ヒント' });
  await expect(help).toBeVisible();
  await level(p, '本気').tap();
  await expect(help).toBeHidden();
  await p.locator('.sheet .btn.orange').tap();
  await myTurn(p);
  expect(await p.evaluate(() => [fc.save.data.free.venue, fc.save.data.free.options.level, fc.stage.world.area, fc.stage.lens.on])).toEqual(['terrace', 'ex', 'terrace', true]);
  expect(await p.locator('.mt-tools .tool').allInnerTexts()).toEqual(['真上から', '投了']);
  // 自分が指す前に、兄の考える係も、重なる3つの曲も、用意できている。弱い電波でも、兄が固まらない
  expect(await p.evaluate(() => [!!fc.engine.worker, fc.audio.tracks.map((t: { name: string }) => t.name).sort()])).toEqual([true, ['finale_low', 'finale_mid', 'finale_theme']]);
  // 背の低い画面でも、兄の顔（モノクル）が見えていて、盤は横幅いっぱいに近い
  await p.setViewportSize({ width: 375, height: 593 });
  const look = () => p.evaluate(() => {
    const { daniele, rig } = fc.stage, b = daniele.bone('head'), v = b.getWorldPosition(b.position.clone()).project(rig.cam), t = fc.mode.table, x = (s: number): number => t.v.screen(s).x, box = (q: string) => document.querySelector(q)!.getBoundingClientRect();
    return { face: ((1 - v.y) / 2) * innerHeight, squares: (x(7) - x(0)) / 7, under: box('.mt-bottom').top - t.v.screen(0).y, out: [...document.querySelectorAll('.mt-bottom button, .mt-me .plate, .mt-state')].filter((e) => e.getBoundingClientRect().right > innerWidth || e.getBoundingClientRect().left < 0).length };
  });
  await expect.poll(async () => (await look()).face, { timeout: 10_000 }).toBeGreaterThan(56);
  const seen = await look();
  expect(seen.face).toBeLessThan(200);
  expect(seen.squares).toBeGreaterThan(38);
  expect(seen.under).toBeGreaterThan(10);
  expect(seen.out).toBe(0);
  // はじめの一手を長く考えていても、時計だけのままにはならない
  await p.waitForFunction(() => fc.audio.depth_ === 1 && fc.mode.s.game.ply === 0, null, { timeout: 40_000 });
});

test('城へ歩き始めたら、さいごの一局の曲と、兄の考える係を、先に取り寄せる', async ({ game: p }) => {
  await seed(p, begin({ city: 'roma', step: 'final', place: { x: -1.6, z: -60, yaw: 3.1 } }, { top: 0, met: 0, summer: 0 }));
  await p.locator('#continue').tap();
  await walking(p);
  await expect.poll(() => p.evaluate(() => [!!fc.engine.worker, [...fc.audio.raw.keys()].filter((k: string) => k.includes('finale_')).length])).toEqual([true, 3]);
});
