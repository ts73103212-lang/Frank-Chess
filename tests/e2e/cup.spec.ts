import type { Page } from '@playwright/test';
import { expect, seed, test } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

const DOGS = ['daniele', 'luca', 'fabio', 'ale', 'marco', 'rino', 'gianluigi', 'andrea'];
const won = Object.fromEntries(DOGS.map((id) => [id, { win: 2, loss: 1, rally: 52, perfect: 9, ex: { win: 1, loss: 1 } }]));
const END = { started: true, exp: 'rules', step: 'done', flags: { summer: 1, lifted: 1, met: 1, ...Object.fromEntries(DOGS.map((id) => [id, 1])) } };
const openLift = async (p: Page): Promise<void> => {
  await p.waitForTimeout(350);
  await p.locator('.tile', { hasText: 'リフティング' }).tap();
  await p.waitForTimeout(400);
};
const cup = (p: Page) => p.evaluate(() => fc.save.data.cup);
/** 組み合わせ表から、つぎの試合へ。幕が上がるまで */
async function kickOff(p: Page): Promise<void> {
  await p.locator('#cup-go').waitFor();
  await p.waitForTimeout(350);
  await p.locator('#cup-go').tap();
  // 勝った相手がいれば、技をえらぶ札が出る。さいごの札（はじめに勝った相手）を借りる
  const first = (await cup(p)).scores.length === 0;
  if (!first) {
    await p.locator('#cup-pick').waitFor();
    await p.waitForTimeout(350);
    await p.locator('.cu-trick').last().tap();
  }
  await p.waitForFunction(() => fc.mode?.name === 'lift' && !fc.mode.behind && !fc.mode.ended && !document.querySelector('.veil.on, .cu'), null, { timeout: 40_000 });
}
const end = (p: Page, me: number, foe: number): Promise<void> => p.evaluate(([a, b]) => { Object.assign(fc.mode.match.score, { player: a, rival: b }); fc.mode.finish(a > b, 9); }, [me, foe]);

test('招待状から、4戦勝って世界一まで。金のボールと、歴代に残る', async ({ game: p }) => {
  test.setTimeout(170_000);
  await seed(p, { ...END, lift: won });
  await openLift(p);
  await p.locator('#cup-letter').tap();
  await p.waitForTimeout(400);
  await p.locator('#cup-yes').tap();
  const foes: string[] = [], grounds: string[] = [];
  for (let i = 0; i < 4; i++) {
    await kickOff(p);
    const s = await p.evaluate(() => ({ foe: fc.mode.rival, city: fc.stage.world.city, target: fc.mode.match.target, pals: fc.stage.actors.length }));
    foes.push(s.foe);
    grounds.push(s.city);
    // はじめに勝った子が、技を貸して、応援団長になる
    expect(await p.evaluate(() => [fc.save.data.cup.trick ?? null, fc.mode.o.lent ?? null, fc.mode.o.gallery.captain ?? null])).toEqual(i ? [foes[0], foes[0], foes[0]] : [null, null, null]);
    expect(s.target).toBe(i === 3 ? 5 : 3);
    // 前の相手は、帰っている
    expect(s.pals).toBeLessThanOrEqual(3);
    await end(p, s.target, 1);
    if (i === 3) break;
    await p.locator('#result-next').waitFor({ timeout: 15_000 });
    expect((await cup(p)).scores).toHaveLength(i + 1);
    await p.waitForTimeout(350);
    await p.locator('#result-next').tap();
    await expect(p.locator('#cup-talk')).toContainText(i ? '技を貸して' : '応援団長');
  }
  expect(new Set(foes).size).toBe(4);
  expect(new Set(grounds).size).toBe(4);
  await expect(p.locator('#crown')).toContainText('小さな世界一', { timeout: 15_000 });
  await expect(p.locator('#cup-gift')).toBeVisible();
  await expect(p.locator('#crown')).toContainText('コッペッタ');
  const d = await p.evaluate(() => fc.save.data);
  expect([d.cup, d.cups.n, d.cups.won, d.cosmetics.ball, d.lift.luca.win]).toEqual([null, 1, 1, 'gold', 2]);
  await p.waitForTimeout(350);
  await p.locator('#crown-done').tap();
  await p.waitForFunction(() => fc.mode?.name === 'title' && !document.querySelector('.veil.on, .cu'), null, { timeout: 40_000 });
  await p.waitForTimeout(350);
  await p.locator('.tile', { hasText: '手帳' }).tap();
  await p.waitForTimeout(350);
  await p.locator('[data-t=score]').tap();
  await expect(p.locator('.cu-hall li.me')).toHaveCount(1);
});

test('とちゅうで閉じても、同じ組み合わせの同じ試合から。「もう一本」は1度だけで、負けても世界一が決まる', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, { ...END, lift: won, flags: { ...END.flags, cup: 1 } });
  await openLift(p);
  await p.locator('#cup-door').tap();
  await kickOff(p);
  await end(p, 3, 2);
  await p.locator('#result-next').waitFor({ timeout: 15_000 });
  const before = await cup(p);
  await seed(p, {});
  await openLift(p);
  await expect(p.locator('#cup-door')).toContainText('二回戦から');
  await p.locator('#cup-door').tap();
  await p.locator('#cup').waitFor();
  expect(await cup(p)).toEqual(before);
  await kickOff(p);
  const { trick } = await cup(p);
  await end(p, 1, 3);
  await p.locator('#cup-retry').waitFor({ timeout: 15_000 });
  await p.waitForTimeout(350);
  await p.locator('#cup-retry').tap();
  await p.waitForFunction(() => fc.mode?.name === 'lift' && !fc.mode.behind && !fc.mode.ended, null, { timeout: 30_000 });
  expect(await p.evaluate(() => [fc.mode.match.score, fc.mode.o.lent])).toEqual([{ player: 0, rival: 0 }, trick]);
  await end(p, 1, 3);
  await p.locator('#result-next').waitFor({ timeout: 15_000 });
  await expect(p.locator('#cup-retry')).toHaveCount(0);
  await p.waitForTimeout(350);
  await p.locator('#result-next').tap();
  await expect(p.locator('#crown')).toContainText('世界一は');
  const d = await p.evaluate(() => fc.save.data);
  expect([d.cup, d.cups.n, d.cups.won, d.cups.hall[0].who === 'frank', d.cosmetics.ball]).toEqual([null, 1, 0, false, 'classic']);
});

test('7匹までの人には、大会のことを何も出さない', async ({ game: p }) => {
  await seed(p, { ...END, lift: { ...won, rino: { win: 2, loss: 1, rally: 30, perfect: 2, ex: { win: 0, loss: 4 } } } });
  await openLift(p);
  await expect(p.locator('.sheet')).toContainText('リフティング対決');
  await expect(p.locator('#cup-door, .cu')).toHaveCount(0);
  await expect(p.locator('body')).not.toContainText('モンディアリーノ');
});
