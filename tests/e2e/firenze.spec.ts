import type { Page } from '@playwright/test';
import { expect, moves, myTurn, play, seed, talkOut, tapSquare, test, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

const ALL = ['meet', 'quadro1', 'quadro2', 'quadro3', 'cat', 'duel', 'ball'];
const begin = (done: string[], trip: Record<string, unknown> = {}) => ({
  started: true, exp: 'new', step: 'after', city: 'firenze', visited: ['roma', 'bari', 'napoli', 'firenze'], flags: { ticket: 1, marks: 31, lifted: 1 },
  trips: { firenze: { done: Object.fromEntries(done.map((k) => [k, 1])), flags: { met: done.length ? 1 : 0 }, place: null, outcome: null, ...trip } },
});
const goal = (p: Page): Promise<string> => p.evaluate(() => (document.querySelector('.goal')?.textContent ?? '').replace(/[\u200b\u2060]/g, ''));
const trip = (p: Page): Promise<any> => p.evaluate(() => fc.save.data.trips.firenze); // eslint-disable-line @typescript-eslint/no-explicit-any
/** 街が見えているか、絵の中か */
const inside = (p: Page): Promise<[boolean, boolean]> => p.evaluate(() => [fc.stage.scene.getObjectByName('firenze-quadro').visible, fc.stage.world.group.visible]);
async function go(p: Page, x: number, z: number, label: string): Promise<void> {
  await p.evaluate(([x, z]) => fc.mode.walker.goTo(x, z), [x, z]);
  await p.waitForFunction(() => !fc.mode.walker.walking, null, { timeout: 60_000 });
  await p.locator('#action', { hasText: label }).tap({ timeout: 20_000 });
}
/** 会話を送りながら、それが本当になるまで */
async function talkTill(p: Page, ok: () => Promise<boolean>, timeout = 60_000): Promise<void> {
  await expect.poll(async () => {
    if (await ok()) return true;
    if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700);
    return false;
  }, { timeout }).toBe(true);
}

test('着くとアーレは画架の前。話すと、絵の用事がはじまる', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin([]));
  await expect(p.locator('#continue')).toContainText('フィレンツェ');
  await p.locator('#continue').tap();
  await p.locator('.talk-text').waitFor({ timeout: 40_000 });
  await talkOut(p);
  await expect.poll(() => goal(p)).toContain('絵を描く犬');
  // 橋を登って会いに行く。てっぺんは、岸より 1.5 m 高い
  await go(p, 5.4, -0.9, '話す');
  expect(await p.evaluate(() => fc.stage.world.ground(fc.stage.frank.root.position.x, fc.stage.frank.root.position.z))).toBeCloseTo(1.5, 1);
  await talkTill(p, async () => !!(await trip(p)).done.meet);
  await talkOut(p);
  await expect.poll(() => goal(p)).toContain('1枚目の絵');
});

test('絵の中に入って1手で詰め、出てくると街へもどる。途中でやめても、街は消えたままにならない', async ({ game: p }) => {
  test.setTimeout(200_000);
  await seed(p, begin(['meet'], { place: { x: 21.4, z: -0.8, yaw: 3.1 } }));
  await p.locator('#continue').tap();
  await walking(p);
  expect(await inside(p)).toEqual([false, true]);
  await go(p, 21.4, -1.75, '考える');
  await talkTill(p, async () => (await inside(p))[0]);
  expect(await inside(p)).toEqual([true, false]);
  const lesson = () => talkTill(p, async () => p.evaluate(() => fc.mode?.name === 'lesson' && !!fc.mode.table?.enabled && !fc.stage.rig.moving));
  await lesson();
  expect(await inside(p)).toEqual([true, false]);
  await p.getByRole('button', { name: 'あとで' }).tap();
  await walking(p);
  await expect.poll(() => inside(p)).toEqual([false, true]);
  await go(p, 21.4, -1.75, '考える');
  await lesson();
  expect(await inside(p)).toEqual([true, false]);
  await tapSquare(p, 'g5');
  await p.waitForFunction(() => fc.mode.table.sel !== null);
  await tapSquare(p, 'f7');
  await p.getByRole('button', { name: 'できた！' }).tap({ timeout: 30_000 });
  await talkTill(p, async () => !!(await trip(p)).done.quadro1);
  await talkOut(p);
  expect(await inside(p)).toEqual([false, true]);
  await expect.poll(() => goal(p)).toContain('2枚目の絵');
});

test('子ぶたの運だめし: 3回外しても、手帳に書かれる', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, begin(['meet'], { place: { x: -10.4, z: -1.5, yaw: 3.1 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await go(p, -9.9, -3.7, 'なでる');
  await talkTill(p, async () => !!(await p.locator('.firenze-porco').count()));
  await p.waitForTimeout(350);
  const b = (await p.locator('.firenze-porco').boundingBox())!, x = b.x + b.width * 0.65, y = b.y + 90;
  await p.mouse.move(x - 40, y);
  await p.mouse.down();
  for (let i = 0; i < 6; i++) await p.mouse.move(x + (i % 2 ? -50 : 50), y, { steps: 3 });
  await p.mouse.up();
  await expect(p.locator('#firenze-drop')).toContainText('コインを落とす');
  for (let i = 0; i < 3 && (await p.locator('.firenze-card:not(.leave)').count()); i++) {
    await p.waitForFunction(() => !document.querySelector('.firenze-card') || !(document.querySelector('#firenze-drop') as HTMLButtonElement).disabled, null, { timeout: 10_000 });
    if (await p.locator('.firenze-card:not(.leave)').count()) await p.locator('#firenze-drop').tap();
    await p.waitForTimeout(1900);
  }
  await talkTill(p, () => p.evaluate(() => !!fc.save.data.found.firenze_porcellino), 30_000);
  await walking(p);
});

test('橋から丘の上まで、歩いて登れる。昼から夕方へ', async ({ game: p }) => {
  test.setTimeout(200_000);
  await seed(p, begin(ALL.slice(0, 6), { place: { x: 33, z: 0.5, yaw: 1.6 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await expect.poll(() => p.evaluate(() => fc.stage.world.zones.map((q: { id: string }) => q.id)), { timeout: 40_000 }).toContain('piazzale');
  const at = () => p.evaluate(() => { const f = fc.stage.frank.root.position; return [f.x, f.y, fc.stage.world.ground(f.x, f.z), fc.stage.world.light]; });
  const climb = async (x: number, z: number) => {
    expect(await p.evaluate(([x, z]) => fc.mode.walker.goTo(x, z), [x, z])).toBe(true);
    await p.waitForFunction(() => !fc.mode.walker.walking, null, { timeout: 60_000 });
    const [px, y, h, light] = await at();
    expect(Math.abs(px - x)).toBeLessThan(0.6);
    expect(Math.abs(y)).toBeLessThan(0.2); // フランクの足もとが、いつも高さ0。街のほうが上がり下がりする
    return [h, light];
  };
  expect(await climb(36, 1.5)).toEqual([0, 'day']);
  const [mid] = await climb(58, 0);
  expect(mid).toBeCloseTo(1.4, 1);
  const [top, light] = await climb(60, -13);
  expect(top).toBeCloseTo(3, 1);
  expect(light).toBe('sunset');
});

test('全部すむと、丘の上でアーレから紫のナイトと切符。駅へ行ける', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin(ALL, { place: { x: 61.6, z: -11, yaw: 2.6 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 20_000 });
  await talkTill(p, async () => !!(await p.locator('.endcard .btn').count()));
  await expect(p.locator('.endcard')).toContainText('紫のナイト');
  await expect(p.locator('.endcard')).toContainText('ボローニャ行き');
  await p.waitForTimeout(350);
  await p.locator('.endcard .btn').tap();
  await talkOut(p);
  expect((await trip(p)).flags.ticket).toBe(1);
  expect(await p.evaluate(() => fc.save.data.flags.piece_ale)).toBe(1);
  await expect.poll(() => goal(p)).toContain('駅へ行こう');
});

test('アーレとの一局は「フィレンツェの勝負」の幕から。街だけの曲が2つ重なって鳴る', async ({ game: p }) => {
  test.setTimeout(120_000);
  const at = begin(ALL);
  await seed(p, { ...at, flags: { ...at.flags, ale: 1 } });
  await p.getByRole('button', { name: '対局', exact: true }).tap();
  await p.locator('.cast [data-id="ale"]').tap();
  await p.getByRole('button', { name: '対局をはじめる' }).tap();
  await expect(p.locator('#duel')).toContainText('フィレンツェの勝負');
  await p.locator('#duel').tap();
  await expect(p.locator('#duel')).toHaveCount(0, { timeout: 40_000 });
  await myTurn(p);
  expect(await p.evaluate(() => fc.audio.tracks.map((t: { name: string }) => t.name).sort())).toEqual(['firenze_duel', 'firenze_duel_hot']);
  await play(p, 'e2', 'e4');
  await expect.poll(() => moves(p)).toMatch(/^e2e4/);
});
