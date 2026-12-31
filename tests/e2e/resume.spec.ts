import type { Page } from '@playwright/test';
import { booted, BY_TITO, catGame, expect, moves, myTurn, play, seed, test, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** 物語の一局とフリーバトルは、別々に指しかけのまま残る。どちらかを始めても、もう片方は消えない */

const at = (p: Page, name: string): Promise<unknown> => p.waitForFunction((n) => fc.mode?.name === n && !fc.stage.rig.moving, name, { timeout: 20_000 });
const calm = (p: Page): Promise<void> => p.waitForTimeout(400); // 現れたばかりの窓は、誤タップよけで押せない
async function startFree(p: Page): Promise<void> {
  await p.locator('.sheet .btn', { hasText: '対局をはじめる' }).waitFor();
  await calm(p);
  await p.locator('.sheet .btn', { hasText: '対局をはじめる' }).tap();
  await myTurn(p);
}
async function menu(p: Page, item: string): Promise<void> {
  await p.locator('#match-menu').tap();
  await calm(p);
  await p.locator('.sheet .btn', { hasText: item }).tap();
}

test('物語の前に遊んだフリーバトルも「つづきから」で同じ手番へ戻る。「はじめから」を押しても、記録は消えない', async ({ game: p }) => {
  await seed(p, { tally: { daniele: { win: 1, loss: 0, draw: 0 } } });
  await expect(p.locator('#continue')).toHaveCount(0);
  await calm(p);
  await p.locator('.tile', { hasText: '対局' }).tap();
  await startFree(p);
  await play(p, 'e2', 'e4');
  await myTurn(p, 2);
  const line = await moves(p);
  await p.reload();
  await booted(p);
  await expect(p.locator('#continue')).toContainText('フリーバトル');
  await expect(p.locator('#continue')).toContainText('2手目');
  await calm(p);
  await p.locator('#continue').tap();
  await myTurn(p);
  expect(await moves(p)).toBe(line);

  await menu(p, '中断してもどる');
  await at(p, 'title');
  await calm(p);
  await p.locator('#new-game').tap();
  await p.locator('.choice').first().waitFor({ timeout: 20_000 }); // 消すかどうかは尋ねられず、物語が始まる
  expect(await p.evaluate(() => [fc.save.data.started, fc.save.data.tally.daniele.win, fc.save.data.free.moves.join(' ')])).toEqual([true, 1, line]);
});

test('フリーバトルを中断すれば、「つづきから」は物語へ戻る。指しかけの一局は2つとも残る', async ({ game: p }) => {
  await seed(p, { started: true, exp: 'rules', step: 'town', flags: { marks: 3, tito: 1 }, place: BY_TITO, game: catGame('e2e4 e7e5') });
  await calm(p);
  await p.locator('.tile', { hasText: '対局' }).tap();
  await startFree(p); // 物語の一局があっても、フリーバトルはそのまま始められる
  await play(p, 'd2', 'd4');
  await myTurn(p, 2);
  const line = await moves(p);
  await menu(p, '中断してもどる');
  await at(p, 'title');
  await expect(p.locator('#continue')).toContainText('ローマ');
  await calm(p);
  await p.locator('#continue').tap();
  await myTurn(p);
  expect(await moves(p)).toBe('e2e4 e7e5');

  await p.evaluate(() => fc.toTitle());
  await at(p, 'title');
  await calm(p);
  await p.locator('.tile', { hasText: '対局' }).tap();
  await expect(p.locator('.dialog')).toContainText('指しかけの対局があります');
  await calm(p);
  await p.locator('.dialog .btn', { hasText: '続きをする' }).tap();
  await myTurn(p);
  expect(await moves(p)).toBe(line);
  expect(await p.evaluate(() => fc.save.data.game.moves.join(' '))).toBe('e2e4 e7e5');
});

test('庭で兄に頼んだ「一局」は、終わると庭へ戻る', async ({ game: p }) => {
  await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1, lifted: 1 }, place: { x: 2.6, z: 1.1, yaw: 1.2 } });
  await p.locator('#continue').tap();
  await at(p, 'walk');
  await p.waitForTimeout(900);
  await p.evaluate(() => { const d = fc.stage.daniele.root.position; fc.stage.frank.place(d.x - 1.0, d.z + 0.2, 1.4); });
  await expect(p.locator('#action')).toContainText('話す');
  await p.locator('#action').tap();
  await p.locator('.choice', { hasText: '一局やろう' }).waitFor();
  await calm(p);
  await p.locator('.choice', { hasText: '一局やろう' }).tap();
  await startFree(p);
  await play(p, 'e2', 'e4');
  await myTurn(p, 2);
  await menu(p, '投了する');
  await calm(p);
  await p.locator('.dialog .btn.red').tap();
  await expect(p.locator('#result-next')).toContainText('街にもどる', { timeout: 20_000 });
  await calm(p);
  await p.locator('#result-next').tap();
  await at(p, 'walk');
  expect(await p.evaluate(() => [fc.save.data.free, fc.save.data.tally.daniele.loss])).toEqual([null, 1]);
});

test('指しかけの一局から始めても、対局の間は街のつづきを読まず、歩き出すときには、みんなそろっている', async ({ game: p }) => {
  const town = ['garden', 'alley', 'arena', 'river', 'castle'], open = (): Promise<string[]> => p.evaluate((l) => l.filter((n) => fc.stage.world.isOpen(n)), town);
  await seed(p, { started: true, exp: 'rules', step: 'town', flags: { marks: 3, tito: 1 }, place: BY_TITO, game: catGame('e2e4 e7e5') });
  await p.locator('#continue').tap();
  await myTurn(p);
  const now = await open();
  expect(now).not.toContain('castle');
  await p.waitForTimeout(3000);
  expect(await open()).toEqual(now);
  await menu(p, '中断してもどる');
  await walking(p);
  expect(await open()).toEqual(town);
});
