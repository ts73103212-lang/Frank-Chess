import type { Page } from '@playwright/test';
import { expect, moves, myTurn, pick, play, seed, talkOut, test, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

const ALL = ['ball', 'swap', 'pasta', 'chiesa', 'cat', 'barca', 'duel'];
const begin = (done: string[], trip: Record<string, unknown> = {}) => ({
  started: true, exp: 'new', step: 'after', city: 'bari', visited: ['roma', 'bari'], flags: { ticket: 1, marks: 31, lifted: 1 },
  trips: { bari: { done: Object.fromEntries(done.map((k) => [k, 1])), flags: { met: done.length ? 1 : 0 }, place: null, outcome: null, ...trip } },
});
const goal = (p: Page): Promise<string> => p.evaluate(() => (document.querySelector('.goal')?.textContent ?? '').replace(/[\u200b\u2060]/g, ''));
const trip = (p: Page): Promise<any> => p.evaluate(() => fc.save.data.trips.bari); // eslint-disable-line @typescript-eslint/no-explicit-any
/** その場所へ歩いていき、近くの用事のボタンを押す */
async function go(p: Page, x: number, z: number, label: string): Promise<void> {
  await p.evaluate(([x, z]) => fc.mode.walker.goTo(x, z), [x, z]);
  await p.waitForFunction(() => !fc.mode.walker.walking, null, { timeout: 60_000 });
  await p.locator('#action', { hasText: label }).tap({ timeout: 20_000 });
}
/** 会話を送りながら、その部品が出るまで */
async function until(p: Page, sel: string): Promise<void> {
  for (let i = 0; i < 90 && !(await p.locator(sel).count()); i++) {
    if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700);
    await p.waitForTimeout(230);
  }
  await p.locator(sel).first().waitFor();
}

test('着くとボールとルカ。遊びをとばすと、つぎは市場。ルカは先に広場へ行っている', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin([]));
  await expect(p.locator('#continue')).toContainText('バーリ');
  await p.locator('#continue').tap();
  await p.locator('.talk-text').waitFor({ timeout: 40_000 });
  await talkOut(p);
  await expect.poll(() => p.evaluate(() => [fc.stage.world.city, fc.stage.actor('luca').shown])).toEqual(['bari', true]);
  await expect.poll(() => goal(p)).toContain('ルカとボール');
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 20_000 });
  await pick(p, 'とばして先へ');
  await expect.poll(async () => { if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700); return !!(await trip(p)).done.ball; }, { timeout: 40_000 }).toBe(true);
  await talkOut(p);
  await expect.poll(() => goal(p)).toContain('市場をのぞこう');
  await expect.poll(() => p.evaluate(() => fc.stage.actor('luca').root.position.x)).toBeCloseTo(34.6, 1);
});

test('とりかえっこ市場: まちがえても答え直せる。途中で閉じたら、はじめから。終えると足あとが1つ', async ({ game: p }) => {
  test.setTimeout(180_000);
  const at = begin(['ball'], { place: { x: 36.7, z: -4.6, yaw: 3.1 } });
  await seed(p, at);
  await p.locator('#continue').tap();
  await walking(p);
  await go(p, 36.7, -6.4, 'のぞく');
  await until(p, '.bari-card');
  await p.waitForTimeout(350);
  await p.locator('#bari-left').tap();
  await expect(p.locator('#bari-left')).toBeDisabled();
  await expect(p.locator('.bari-card')).toContainText('1 が 4つ');
  await p.evaluate(() => fc.save.save());
  await p.reload();
  await p.waitForFunction(() => !document.getElementById('boot') && typeof fc !== 'undefined', null, { timeout: 45_000 });
  await p.locator('#continue').tap();
  await walking(p);
  expect((await trip(p)).done.swap).toBeUndefined();
  await go(p, 36.7, -6.4, 'のぞく');
  for (const id of ['right', 'same', 'right']) {
    await until(p, `#bari-${id}`);
    await p.waitForTimeout(350);
    await p.locator(`#bari-${id}`).tap();
    await p.waitForTimeout(350);
    await p.locator('.bari-answers .btn.wide').tap();
    await expect(p.locator('.bari-answers .btn.wide')).toHaveCount(0);
  }
  await until(p, '.bari-table .btn');
  await expect(p.locator('.bari-row')).toHaveCount(4);
  await p.waitForTimeout(350);
  await p.locator('.bari-table .btn').tap();
  await expect.poll(async () => { if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700); return !!(await trip(p)).done.swap; }, { timeout: 40_000 }).toBe(true);
  await talkOut(p);
  await expect.poll(() => goal(p)).toContain('パスタの家');
});

test('パスタを3つはらうと、手帳に書かれる', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, begin(['ball', 'swap', 'pasta'], { place: { x: 21.7, z: -4.6, yaw: 3.1 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await go(p, 21.75, -6.2, 'てつだう');
  await until(p, '.bari-board');
  await p.waitForTimeout(350);
  const b = (await p.locator('.bari-board').boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
  for (let i = 0; i < 3; i++) {
    await expect.poll(() => p.evaluate(() => document.querySelectorAll('.bari-dough:not(.ear)').length)).toBe(1);
    await p.mouse.move(x - 40, y);
    await p.mouse.down();
    await p.mouse.move(x + 50, y + 10, { steps: 4 });
    await p.mouse.up();
    await expect(p.locator('.bari-plate .on')).toHaveCount(i + 1);
  }
  await expect.poll(async () => { if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700); return p.evaluate(() => !!fc.save.data.found.bari_pasta); }, { timeout: 30_000 }).toBe(true);
  await walking(p);
});

test('全部すむと、港でルカから赤いルークと切符。駅へ行ける', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin(ALL, { place: { x: 60.9, z: -0.6, yaw: 1.6 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 20_000 });
  await until(p, '.endcard .btn');
  await expect(p.locator('.endcard')).toContainText('赤いルーク');
  await expect(p.locator('.endcard')).toContainText('ナポリ行き');
  await p.waitForTimeout(350);
  await p.locator('.endcard .btn').tap();
  await talkOut(p);
  expect((await trip(p)).flags.ticket).toBe(1);
  expect(await p.evaluate(() => fc.save.data.flags.piece_luca)).toBe(1);
  await expect.poll(() => goal(p)).toContain('駅へ行こう');
});

test('ルカとの一局は、詰めチェスとねこの一局がすむまで、街でも題名画面でも始められない', async ({ game: p }) => {
  test.setTimeout(150_000);
  const at = begin(['ball', 'swap', 'pasta'], { place: { x: 34.2, z: 0.8, yaw: 2.6 } });
  await seed(p, { ...at, flags: { ...at.flags, luca: 1 } });
  await p.getByRole('button', { name: '対局', exact: true }).tap();
  await expect(p.locator('.cast [data-id="luca"]')).toBeDisabled();
  await expect(p.locator('.sheet')).toContainText('ルカとは、その街の詰めチェスとねこの一局がすむと指せます');
  await p.reload();
  await p.waitForFunction(() => !document.getElementById('boot') && typeof fc !== 'undefined', null, { timeout: 45_000 });
  await p.locator('#continue').tap();
  await walking(p);
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 20_000 });
  await pick(p, '一局やろう');
  const said: string[] = [];
  await expect.poll(async () => {
    said.push(await p.evaluate(() => (document.querySelector('.talk-text')?.textContent ?? '').replace(/[\u200b\u2060]/g, '')));
    if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700);
    return said.some((t) => t.includes('詰めチェスが2つ'));
  }, { timeout: 40_000 }).toBe(true);
  await talkOut(p);
  await expect(p.locator('.sheet')).toHaveCount(0);
  await expect.poll(() => goal(p)).toContain('教会の前');
});

test('3つの場所の入口は、広場の南のはしも、まっすぐ歩いて通れる', async ({ game: p }) => {
  test.setTimeout(150_000);
  // まん中の広場にいると、両どなりが読みこまれて、道が開く
  await seed(p, begin(['ball', 'swap', 'pasta', 'chiesa', 'cat'], { place: { x: 30, z: 1.5, yaw: 1.6 } }));
  await p.locator('#continue').tap();
  await walking(p);
  for (const [a, b] of [[8, 24], [36, 52]]) for (const z of [2.8, 0, -1.6]) await expect.poll(() => p.evaluate(([a, b, z]) => fc.stage.nav.clear({ x: a, z }, { x: b, z }), [a, b, z]), { message: `x ${a}→${b}, z ${z}`, timeout: 40_000 }).toBe(true);
  // 港まで、手前のはしを実際に歩く
  await p.evaluate(() => fc.mode.walker.goTo(52, 2.8));
  await expect.poll(() => p.evaluate(() => [fc.stage.world.area, Math.round(fc.stage.frank.root.position.x)]), { timeout: 60_000 }).toEqual(['porto', 52]);
});

test('ルカとの一局は「バーリの勝負」の幕から。街だけの曲が2つ重なって鳴り、幕が上がると指せる', async ({ game: p }) => {
  test.setTimeout(120_000);
  const at = begin(ALL);
  await seed(p, { ...at, flags: { ...at.flags, luca: 1 } });
  await p.getByRole('button', { name: '対局', exact: true }).tap();
  await p.locator('.cast [data-id="luca"]').tap();
  await p.getByRole('button', { name: '対局をはじめる' }).tap();
  await expect(p.locator('#duel')).toContainText('バーリの勝負');
  await p.locator('#duel').tap(); // 押すと、用意ができしだい次へ
  await expect(p.locator('#duel')).toHaveCount(0, { timeout: 40_000 });
  await myTurn(p);
  expect(await p.evaluate(() => fc.audio.tracks.map((t: { name: string }) => t.name).sort())).toEqual(['bari_duel', 'bari_duel_hot']);
  await play(p, 'e2', 'e4');
  await expect.poll(() => moves(p)).toMatch(/^e2e4/);
});
