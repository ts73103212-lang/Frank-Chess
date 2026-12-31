import { expect, test as base, type Page } from '@playwright/test';

/** ゲームの中身への口。?debug を付けて開いたときだけ現れる */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const fc: any;

export const URL = './index.html?debug';

/** 開いて、題名画面が出るまで待つ。途中のエラーと読み込みの失敗は、すべて試験の失敗にする */
export const test = base.extend<{ game: Page; query: string }>({
  /** 開く番地の後ろに足す文字。見本の街で試すときは '&sample' */
  query: ['', { option: true }],
  game: async ({ page, query }, use) => {
    const bad: string[] = [];
    page.on('pageerror', (e) => bad.push(`例外: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && bad.push(`記録: ${m.text()}`));
    page.on('requestfailed', (r) => bad.push(`読めない: ${r.url()}`));
    await page.goto(URL + query);
    await booted(page);
    await use(page);
    expect(bad, '画面のエラーや、読めなかった資源').toEqual([]);
  },
});
export { expect };

export const booted = (p: Page): Promise<unknown> => p.waitForFunction(() => !document.getElementById('boot') && typeof fc !== 'undefined', null, { timeout: 45_000 });

/** 保存データを仕込んで、アプリを開き直す（端末を閉じて開いたのと同じ） */
export async function seed(p: Page, patch: Record<string, unknown>): Promise<void> {
  await p.evaluate((x) => {
    Object.assign(fc.save.data, x);
    fc.save.save();
    fc.persist = () => undefined; // 開き直す直前の自動保存で、仕込みを上書きさせない
    fc.mode = null;
  }, patch);
  await p.reload();
  await booted(p);
}

export const OPTIONS = { level: 'easy', side: 'w', handicap: 'none', teacher: false, hints: true, undo: true, base: 0, inc: 0 };
export const savedGame = (moves: string, options: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  opponent: 'daniele', mode: 'story', options: { ...OPTIONS, ...options }, seed: 1, moves: moves.split(' ').filter(Boolean), undos: 0, hintsUsed: 0, startedAt: 1, ...extra,
});

/** ティトとの物語の一局。盤は、駒がぜんぶそろったふつうの盤 */
export const catGame = (moves: string, options: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => savedGame(moves, options, { opponent: 'tito', venue: 'tito', ...extra });
/** 物語のとちゅうで、コロッセオの前にいる */
export const BY_TITO = { x: 31.6, z: -25.2, yaw: 2.4 };

/** 自分の番になり、カメラも止まって、指せるようになるまで */
export const myTurn = (p: Page, ply = 0, timeout = 30_000): Promise<unknown> =>
  p.waitForFunction((n) => { const m = fc.mode; return m?.table?.enabled && m.s?.phase === 'mine' && !fc.stage.rig.moving && m.s.game.ply >= n; }, ply, { timeout });

export const moves = (p: Page): Promise<string> => p.evaluate(() => fc.mode.s.game.uciMoves().join(' '));

export async function tapSquare(p: Page, name: string): Promise<void> {
  const at = await p.evaluate((n) => { const v = fc.mode.table.locate(n.charCodeAt(0) - 97 + (Number(n[1]) - 1) * 8); return [v.x, v.y] as [number, number]; }, name);
  await p.touchscreen.tap(at[0], at[1]);
}
export async function play(p: Page, from: string, to: string): Promise<void> {
  await tapSquare(p, from);
  await p.waitForFunction(() => fc.mode.table.sel !== null);
  await tapSquare(p, to);
}

export const mode = (p: Page): Promise<string> => p.evaluate(() => fc.mode?.name ?? '');
/** 会話を押して送りながら、その場面になるまで進む */
export async function tapUntil(p: Page, name: string, limit = 60): Promise<void> {
  for (let i = 0; i < limit; i++) {
    if ((await mode(p)) === name) return;
    await p.touchscreen.tap(195, 700);
    await p.waitForTimeout(230);
  }
  expect(await mode(p)).toBe(name);
}
/** 会話を送りながら、選択肢が出るまで。押すのは、選択肢より下（重いとき、出たばかりの選択肢に当たらないように） */
export async function choices(p: Page, limit = 60): Promise<void> {
  for (let i = 0; i < limit && !(await p.locator('.choice').count()); i++) {
    await p.touchscreen.tap(195, 700);
    await p.waitForTimeout(230);
  }
}
/** 会話を送りながら、その選択肢が出たら選ぶ */
export async function pick(p: Page, label: string, limit = 60): Promise<void> {
  const c = p.locator('.choice', { hasText: label });
  await choices(p, limit);
  await c.waitFor();
  await p.waitForTimeout(350);
  await c.tap();
}

/** 会話も場面の移り変わりもすんで、歩ける状態 */
export const walking = (p: Page): Promise<unknown> => p.waitForFunction(() => fc.mode?.name === 'walk' && !document.querySelector('.veil.on') && !fc.talk.open && !fc.mode.busy, null, { timeout: 40_000 });
/** 会話を送りながら、歩けるようになるまで */
export async function talkOut(p: Page): Promise<void> {
  for (let i = 0; i < 90; i++) {
    if (await p.evaluate(() => fc.mode?.name === 'walk' && !document.querySelector('.veil.on') && !fc.talk.open && !fc.mode.busy)) return;
    if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700);
    await p.waitForTimeout(230);
  }
  await walking(p);
}
/** リフティング。あと1点で負ける形から、蹴り出すだけで返さずに試合を終える */
export async function lose(p: Page): Promise<void> {
  await p.evaluate(() => (fc.mode.match.score.rival = 2));
  for (let i = 0; i < 100 && !(await p.evaluate(() => fc.mode.ended)); i++) {
    if (await p.evaluate(() => fc.mode.match.state === 'serve' && fc.mode.match.server === 'player')) await p.touchscreen.tap(200, 500);
    await p.waitForTimeout(200);
  }
  await p.locator('#result-next').waitFor({ timeout: 15_000 });
  await p.waitForTimeout(350);
}
