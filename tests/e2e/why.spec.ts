import type { Page } from '@playwright/test';
import { expect, moves, myTurn, savedGame, seed, tapSquare, test } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

// 駒の動き方では行けるのに、行くとキングが取られるので指せないマス。×の印と、そのわけ

const sq = (n: string): number => n.charCodeAt(0) - 97 + (Number(n[1]) - 1) * 8;
/** 3Dの盤に出ている印のマス。× は 128、● は 4 */
const marked = (p: Page, bit: number): Promise<string[]> => p.evaluate((b) => [...Array(64).keys()].filter((s) => fc.mode.table.b3.flags[s * 4] & b).map((s) => 'abcdefgh'[s & 7] + ((s >> 3) + 1)), bit);
const arrow = (p: Page): Promise<[number, number] | null> => p.evaluate(() => (fc.mode.table.why ? [fc.mode.table.why.from, fc.mode.table.why.to] : null));
const words = (p: Page): Promise<string> => p.locator('.toast').last().innerText().then((t) => t.replace(/[\s\u200b\u2060]/g, ''));
async function board(p: Page, startFen: string, options: Record<string, unknown> = {}, view = '3d'): Promise<void> {
  const settings = await p.evaluate(() => structuredClone(fc.save.data.settings));
  await seed(p, { started: true, exp: 'rules', step: 'town', flags: { lifted: 1 }, settings: { ...settings, view }, place: { x: 31.6, z: -25.2, yaw: 2.4 }, game: savedGame('', options, { opponent: 'tito', venue: 'tito', startFen }) });
  await p.locator('#continue').tap();
  await myTurn(p);
}

for (const view of ['3d', '2d']) {
  test(`キングが取られるマスには × が出て、押すと、ねらっている駒とわけが分かる（${view}）`, async ({ game: p }) => {
    await board(p, '4k3/8/8/2b5/8/8/4P3/4K2R w - - 0 1', {}, view);
    await tapSquare(p, 'e1');
    expect(await marked(p, 128)).toEqual(['f2']);
    expect(await marked(p, 4)).toEqual(['d1', 'f1', 'd2']);
    await expect(p.locator('.mt-state')).toHaveText('× キングが取られる');
    expect(await words(p)).toContain('×は、行くとキングが取られるマス。');
    await tapSquare(p, 'f2');
    await expect.poll(() => words(p)).toContain('相手のビショップが、ねらっている。');
    expect(await arrow(p)).toEqual([sq('c5'), sq('f2')]);
    // 手は進まず、駒は選んだまま。●のマスへは、そのまま指せる
    expect(await moves(p)).toBe('');
    expect(await p.evaluate(() => fc.mode.table.sel)).toBe(sq('e1'));
    await tapSquare(p, 'd2');
    await expect.poll(() => moves(p)).toContain('e1d2');
  });
}

test('動くとキングが取られる駒は、押しただけで、わけが分かる。指を離した先が × でも、駒はもどる', async ({ game: p }) => {
  await board(p, '4k3/8/8/8/1b6/2N5/8/4K3 w - - 0 1');
  await tapSquare(p, 'c3');
  expect(await marked(p, 4)).toEqual([]);
  expect((await marked(p, 128)).length).toBe(8);
  expect(await words(p)).toBe('この駒がどくと、キングがビショップに取られてしまうよ');
  expect(await arrow(p)).toEqual([sq('b4'), sq('e1')]);
  // 別の駒を選べば、矢印は消える
  await tapSquare(p, 'e1');
  expect(await arrow(p)).toBe(null);
  expect((await marked(p, 128)).length).toBe(0);
  const at = (n: string) => p.evaluate((s) => fc.mode.table.locate(s), sq(n));
  const a = await at('c3'), b = await at('d5');
  await p.mouse.move(a.x, a.y);
  await p.mouse.down();
  await p.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 3 });
  await p.mouse.move(b.x, b.y, { steps: 3 });
  await p.mouse.up();
  expect(await arrow(p)).toEqual([sq('b4'), sq('e1')]);
  expect(await moves(p)).toBe('');
  await expect.poll(() => p.evaluate(() => fc.mode.table.b3.men.filter((m: { type: string; sq: number }) => m.type === 'n').map((m: { sq: number }) => m.sq))).toEqual([sq('c3')]);
});

test('× のマスの手前に味方の駒がいても、× を押せば、わけが分かる。味方を押せば、選び直せる', async ({ game: p }) => {
  await board(p, '4k3/8/8/8/7q/3K4/3PP3/8 w - - 0 1');
  await tapSquare(p, 'd3');
  expect(await marked(p, 128)).toEqual(['c4', 'd4', 'e4']);
  await tapSquare(p, 'd4'); // キングの頭が重なる
  await expect.poll(() => words(p)).toContain('相手のクイーンが、ねらっている。');
  await tapSquare(p, 'e2');
  expect(await p.evaluate(() => fc.mode.table.sel)).toBe(sq('e2'));
});

test('ヒントなしの一局では、これまでどおり、× もわけも出ない', async ({ game: p }) => {
  await board(p, '4k3/8/8/2b5/8/8/4P3/4K2R w - - 0 1', { hints: false });
  await tapSquare(p, 'e1');
  expect(await marked(p, 128)).toEqual([]);
  await expect(p.locator('.mt-state')).toHaveText('フランクの番');
  await expect(p.locator('.toast')).toHaveCount(0);
  await tapSquare(p, 'f2');
  await expect.poll(() => p.evaluate(() => fc.mode.table.sel)).toBe(null);
  await expect(p.locator('.toast')).toHaveCount(0);
  expect(await moves(p)).toBe('');
});
