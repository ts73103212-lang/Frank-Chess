import type { Page } from '@playwright/test';
import { expect, pick, seed, talkOut, test, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

const ALL = ['voce', 'voltone', 'ball', 'salumi', 'cat', 'torre', 'duel'];
const begin = (done: string[], trip: Record<string, unknown> = {}) => ({
  started: true, exp: 'new', step: 'after', city: 'bologna', visited: ['roma', 'bologna'], flags: { ticket: 1, marks: 31, lifted: 1 },
  trips: { bologna: { done: Object.fromEntries(done.map((k) => [k, 1])), flags: { met: done.length ? 1 : 0 }, place: null, outcome: null, ...trip } },
});
const goal = (p: Page): Promise<string> => p.evaluate(() => (document.querySelector('.goal')?.textContent ?? '').replace(/[\u200b\u2060]/g, ''));
const trip = (p: Page): Promise<any> => p.evaluate(() => fc.save.data.trips.bologna); // eslint-disable-line @typescript-eslint/no-explicit-any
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

/** 会話を送りながら、用事がすむまで */
const done = (p: Page, id: string): Promise<void> => expect.poll(async () => { if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700); return !!(await trip(p)).done[id]; }, { timeout: 40_000 }).toBe(true);
/** いま立っている所の、街での高さ */
const height = (p: Page): Promise<number> => p.evaluate(() => { const s = fc.stage, q = s.frank.root.position; return s.world.ground(q.x, q.z); });

test('着いたときは声だけ。石段を登って耳をすますと、ことばを3つ聞きとれて、つぎは盤', async ({ game: p }) => {
  test.setTimeout(180_000);
  await seed(p, begin([]));
  await expect(p.locator('#continue')).toContainText('ボローニャ');
  await p.locator('#continue').tap();
  await p.locator('.talk-text').waitFor({ timeout: 40_000 });
  await talkOut(p);
  await expect.poll(() => goal(p)).toContain('声のするほうへ');
  expect(await p.evaluate(() => fc.stage.actor('marco').root.position.z)).toBeLessThan(-25); // 歩いて行けず、見えない所
  expect(await height(p)).toBe(0);
  await go(p, -4.2, -16.4, '耳をすます');
  await until(p, '.bologna-pillar');
  expect(await height(p)).toBeGreaterThan(2);
  await p.waitForTimeout(350);
  const b = (await p.locator('.bologna-pillar').boundingBox())!, x = b.x + b.width / 2;
  await p.mouse.move(x, b.y + b.height * 0.9);
  await p.mouse.down();
  for (const [i, at] of [0.3, 0.74, 0.46].entries()) {
    await p.mouse.move(x, b.y + b.height * at, { steps: 5 });
    await expect(p.locator('.bologna-dots .on')).toHaveCount(i + 1, { timeout: 15_000 });
    await p.waitForTimeout(1100);
  }
  await p.mouse.up();
  await done(p, 'voce');
  await talkOut(p);
  await expect.poll(() => goal(p)).toContain('丸天井の盤');
});

test('丸天井の盤がすむと、マルコが姿を見せる。蹴り合いをとばしても、つぎへ進む', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin(['voce', 'voltone'], { place: { x: -10.6, z: -0.3, yaw: 3.6 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await expect.poll(() => p.evaluate(() => fc.stage.actor('marco').shown)).toBe(true);
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 20_000 });
  await pick(p, 'とばして先へ');
  await done(p, 'ball');
  await talkOut(p);
  await expect.poll(() => goal(p)).toContain('市場');
  await expect.poll(() => p.evaluate(() => fc.stage.actor('marco').root.position.x)).toBeCloseTo(56.9, 1);
});

test('橋の小窓をあけると、手帳に書かれる', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, begin(['voce', 'voltone', 'ball'], { place: { x: 8.5, z: 1, yaw: 3.1 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await go(p, 8.5, -2.6, 'あける');
  await expect.poll(async () => { if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700); return p.evaluate(() => !!fc.save.data.found.bologna_finestrella); }, { timeout: 40_000 }).toBe(true);
  await walking(p);
});

test('窓の下のラジオ。声のあとに、フランクが同じ名前に気づく。手帳のラジオの頁は、開き直しても残る', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin(['voce'], { place: { x: -13.4, z: -1.2, yaw: 3.1 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await go(p, -14.9, -2.6, '聞く');
  const said: string[] = [];
  await expect.poll(async () => {
    const t = await p.evaluate(() => (fc.talk.open ? `${document.querySelector<HTMLElement>('.talk')!.dataset.who} ${document.querySelector('.talk-text')!.textContent!.replace(/[\u200b\u2060]/g, '')}` : ''));
    if (t && said.at(-1) !== t) said.push(t);
    if (t) await p.touchscreen.tap(195, 700);
    return (await trip(p)).flags.radio ?? 0;
  }, { timeout: 40_000 }).toBe(1);
  // 声が先。フランクのひとことは、いちばんあとに1つだけ
  expect(said.map((t) => t.split(' ')[0])).toEqual(['radio', 'radio', 'frank']);
  expect(said[2]).toContain('ぼくと同じ名前の選手だ');
  const page = async (): Promise<string> => {
    await p.locator('.tabs button', { hasText: 'ラジオ' }).tap();
    return p.evaluate(() => document.querySelector('[data-radio="bologna"]')!.textContent!.replace(/[\u200b\u2060]/g, ''));
  };
  await walking(p);
  await p.locator('[aria-label="旅の手帳"]').tap();
  expect(await page()).toContain('ぼくと同じ名前の選手だ');
  await p.reload();
  await p.waitForFunction(() => !document.getElementById('boot') && typeof fc !== 'undefined', null, { timeout: 45_000 });
  await p.locator('.tile', { hasText: '手帳' }).tap();
  expect(await page()).toContain('ぼくと同じ名前の選手だ');
  // 行ったことのない街は、名前も声もふせてある
  await expect(p.locator('[data-radio="torino"]')).toContainText('？？？');
});

test('塔のとびらは、盤がすむまで開かない。すむと、てっぺんへ登って、また下りられる', async ({ game: p }) => {
  test.setTimeout(180_000);
  const at = { place: { x: 51.9, z: -5, yaw: 3.1 } };
  await seed(p, begin(['voce', 'voltone', 'ball'], at));
  await p.locator('#continue').tap();
  await walking(p);
  await go(p, 51.9, -6.2, 'のぼる');
  await talkOut(p);
  expect(await p.evaluate(() => fc.stage.world.area)).toBe('torri');
  await seed(p, begin(['voce', 'voltone', 'ball', 'torre'], at));
  await p.locator('#continue').tap();
  await walking(p);
  // 上の用意に時間がかかり、その間に自動の記録が何度割りこんでも、着くのは塔の上
  await p.evaluate(() => {
    const { stage } = fc, go = stage.go.bind(stage);
    stage.go = async (...a: unknown[]) => (await new Promise((r) => setTimeout(r, 900)), go(...a));
    setInterval(() => fc.persist(), 60);
    // 階だんの絵の上に、幕のひとことが重なって出ないか
    new MutationObserver(() => document.querySelector('#stairs ~ .nar.slow') && document.body.classList.add('twice')).observe(document.body, { childList: true, subtree: true });
  });
  await go(p, 51.9, -6.2, 'のぼる');
  await expect(p.locator('#stairs')).toBeVisible(); // 待つ間は、階だんの絵
  await expect.poll(async () => { if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700); return p.evaluate(() => fc.stage.world.area); }, { timeout: 40_000 }).toBe('cima');
  await p.waitForFunction(() => fc.talk.open, null, { timeout: 20_000 }); // 幕が上がってから話しだす
  await talkOut(p);
  await walking(p);
  await expect(p.locator('#stairs')).toHaveCount(0);
  expect(await p.evaluate(() => [fc.stage.frank.root.position.z < -100, document.body.classList.contains('twice')])).toEqual([true, false]);
  await go(p, 45.4, -118.4, 'おりる');
  await expect.poll(() => p.evaluate(() => fc.stage.world.area), { timeout: 40_000 }).toBe('torri');
  await walking(p);
});

test('全部すむと、食卓のそばでマルコから赤いビショップと切符。駅へ行ける', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin(ALL, { place: { x: 56, z: 0.6, yaw: 2.6 } }));
  await p.locator('#continue').tap();
  await walking(p);
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 20_000 });
  await until(p, '.endcard .btn');
  await expect(p.locator('.endcard')).toContainText('ビショップ');
  await expect(p.locator('.endcard')).toContainText('ヴェネツィア行き');
  await p.waitForTimeout(350);
  await p.locator('.endcard .btn').tap();
  await talkOut(p);
  expect((await trip(p)).flags.ticket).toBe(1);
  expect(await p.evaluate(() => fc.save.data.flags.piece_marco)).toBe(1);
  await expect.poll(() => goal(p)).toContain('駅へ行こう');
});

test('通りの口は、南のはしも、まっすぐ歩いて通れる', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, begin(['voce', 'voltone', 'ball'], { place: { x: 24, z: 1.5, yaw: 1.6 } }));
  await p.locator('#continue').tap();
  await walking(p);
  for (const [a, b] of [[2, 16], [31, 46]]) for (const z of [2.8, 0, -1.6]) await expect.poll(() => p.evaluate(([a, b, z]) => fc.stage.nav.clear({ x: a, z }, { x: b, z }), [a, b, z]), { message: `x ${a}→${b}, z ${z}`, timeout: 40_000 }).toBe(true);
  await p.evaluate(() => fc.mode.walker.goTo(47, 2.4));
  await expect.poll(() => p.evaluate(() => [fc.stage.world.area, Math.round(fc.stage.frank.root.position.x)]), { timeout: 60_000 }).toEqual(['torri', 47]);
});
