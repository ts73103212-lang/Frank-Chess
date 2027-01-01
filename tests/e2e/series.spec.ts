import type { Page } from '@playwright/test';
import { expect, mode, myTurn, OPTIONS, play, savedGame, seed, test } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** ローマの用事をすませたところ。ティトとは1局指した。アドリアーノとは、会っただけ */
const ROME = { started: true, exp: 'new', step: 'after', flags: { ticket: 1, marks: 31, lifted: 1, tito: 1, adriano: 1 }, tally: { tito: { win: 1, loss: 1, draw: 0 } } };
/** 旅を終えて、ルカと城の上の兄に本気で挑んだあと */
const SUMMER = {
  ...ROME, step: 'done', visited: ['roma', 'bari'], flags: { ...ROME.flags, home: 1, sworn: 1, gate: 1, top: 1, met: 1, summer: 1, luca: 1, ex_luca: 2 },
  trips: { bari: { done: Object.fromEntries(['ball', 'swap', 'pasta', 'chiesa', 'cat', 'barca', 'duel'].map((k) => [k, 1])), flags: { met: 1, ticket: 1 }, place: null, outcome: null } },
  tally: { ...ROME.tally, luca: { win: 2, loss: 1, draw: 0, ex: { win: 0, loss: 1, draw: 0 } } },
};
const plain = async (p: Page, sel: string): Promise<string> => (await p.locator(sel).innerText()).replace(/[\u200b\u2060\n]/g, '');
const lit = (p: Page): Promise<[number, string | null]> => p.evaluate(() => [document.querySelectorAll('#gauge .pips .on').length, document.querySelector('#gauge .pips')!.getAttribute('aria-label')]);
const run = (p: Page): Promise<any> => p.evaluate(() => fc.save.data.run); // eslint-disable-line @typescript-eslint/no-explicit-any

async function board(p: Page, tab?: string): Promise<void> {
  await p.waitForTimeout(350);
  await p.getByRole('button', { name: '対局', exact: true }).tap();
  await p.waitForTimeout(350);
  if (tab) await p.getByRole('radio', { name: tab }).tap();
}
async function resign(p: Page, next: string): Promise<void> {
  await myTurn(p, 0, 60_000);
  await p.locator('#resign').tap();
  await p.waitForTimeout(350);
  await p.locator('.dialog .btn.red').tap();
  await p.locator(next).waitFor({ timeout: 30_000 });
  await p.waitForTimeout(350);
}

test('相手をえらぶと、指したことのある子は、手ごたえと指し方が出る。「本気」は、別の手ごたえ', async ({ game: p }) => {
  await seed(p, SUMMER);
  await board(p);
  // 兄とは、まだ指していない
  expect(await lit(p)).toEqual([0, '手ごたえは、まだわからない']);
  expect(await plain(p, '#gauge')).toContain('一局指すと');
  await p.locator('.cast [data-id="tito"]').tap();
  expect(await lit(p)).toEqual([2, '手ごたえ 10のうち2']);
  expect(await plain(p, '#gauge')).toMatch(/1勝 1敗.*とびつきねこ/);
  await p.locator('.cast [data-id="luca"]').tap();
  expect(await plain(p, '#gauge')).toMatch(/2勝 0敗.*クイーンまっしぐら/);
  // 「物語を楽しむ」と「歯ごたえ」は分けない
  const levels = p.getByRole('radiogroup', { name: '強さ' });
  await levels.getByRole('radio', { name: 'チェスも楽しむ' }).tap();
  expect(await lit(p)).toEqual([2, '手ごたえ 10のうち2']);
  await levels.getByRole('radio', { name: '本気' }).tap();
  expect(await lit(p)).toEqual([7, '手ごたえ 10のうち7']);
  expect(await plain(p, '#gauge')).toMatch(/本気の手ごたえ0勝 1敗.*みんなで、どーん/);
});

test('ランダム連戦: くじで相手が決まり、負けても続く。とちゅうで閉じても続きから。3局で星取り表と成績', async ({ game: p }) => {
  test.setTimeout(240_000);
  await seed(p, ROME);
  await board(p, 'ランダム連戦');
  // 相手は、まだ3匹。5局は始められず、押すと、わけを言う
  await expect(p.locator('#run-few')).toBeHidden();
  await p.getByRole('radio', { name: '5局' }).tap({ force: true });
  await expect(p.locator('#run-few')).toContainText('足りません');
  await p.locator('.sheet footer .btn', { hasText: '3局の連戦をはじめる' }).tap();
  const lot = p.locator('#lot');
  await expect(lot).toContainText('第1局', { timeout: 30_000 });
  await expect(p.locator('#lot.hit')).toBeVisible({ timeout: 30_000 });
  const r = await run(p);
  expect([[...r.foes].sort(), r.marks]).toEqual([['adriano', 'daniele', 'tito'], []]);
  await lot.tap();
  await resign(p, '#run-next');
  expect((await run(p)).marks).toEqual(['loss']);
  // つぎの一局のとちゅうで閉じる。「つづきから」で、同じ盤にもどる
  await p.locator('#run-next').tap();
  await expect(lot).toContainText('第2局', { timeout: 30_000 });
  await lot.tap();
  await myTurn(p, 0, 60_000);
  await p.evaluate(() => fc.persist());
  await p.reload();
  await p.waitForFunction(() => !document.getElementById('boot') && typeof fc !== 'undefined', null, { timeout: 45_000 });
  await p.waitForTimeout(350);
  await p.locator('#continue').tap();
  await resign(p, '#run-next');
  expect(await p.evaluate(() => fc.save.data.free)).toBeNull();
  // ひと休みしても、「対局」から続けられる
  await p.locator('.result .btn', { hasText: 'ひと休み' }).tap();
  await expect.poll(() => mode(p), { timeout: 30_000 }).toBe('title');
  await board(p, 'ランダム連戦');
  await expect(p.locator('#run-going .rounds .loss')).toHaveCount(2);
  await p.locator('#run-going .btn').tap();
  await expect(lot).toContainText('さいごの一局', { timeout: 30_000 });
  await lot.tap();
  await resign(p, '#run-end');
  expect(await plain(p, '.result .card')).toMatch(/つぎは、きっと！3局で 0勝3敗/);
  await p.locator('#run-end').tap();
  await expect.poll(() => mode(p), { timeout: 30_000 }).toBe('title');
  expect(await p.evaluate(() => [fc.save.data.run, fc.save.data.runs])).toEqual([null, { 3: { played: 1, best: 0, full: 0 } }]);
});

test('ランダム連戦: さいごまで全勝でくると、「本気」の子がくじに出る。全勝すると、成績に残る', async ({ game: p }) => {
  test.setTimeout(150_000);
  const options = { ...OPTIONS, level: 'easy' };
  await seed(p, { ...SUMMER, run: { foes: ['tito', 'adriano', 'luca'], marks: ['win', 'win'], side: 'w', options } });
  await board(p, 'ランダム連戦');
  await p.locator('#run-going .btn').tap();
  await expect(p.locator('#lot.hit')).toContainText('本気', { timeout: 30_000 });
  const r = await run(p), foe = r.foes[2];
  expect(r.ex).toBe(true);
  expect(['luca', 'daniele']).toContain(foe);
  await p.locator('#lot').tap();
  await p.waitForFunction(() => fc.mode?.name === 'match' && !!fc.mode.s, null, { timeout: 60_000 });
  expect(await p.evaluate(() => [fc.save.data.free.options.level, fc.save.data.free.run])).toEqual(['ex', true]);
  // あと一手で勝つ盤から、指しついで終わらせる
  await seed(p, { ...SUMMER, last: 'free', run: { ...r, foes: ['tito', 'adriano', 'luca'] }, free: savedGame('e2e4 e7e5 d1h5 b8c6 f1c4 g8f6', { level: 'ex' }, { opponent: 'luca', mode: 'free', venue: 'molo', run: true }) });
  await p.locator('#continue').tap();
  await myTurn(p, 6, 60_000);
  await play(p, 'h5', 'f7');
  await p.locator('#run-end').waitFor({ timeout: 40_000 });
  expect(await plain(p, '.result .card')).toMatch(/全勝！3局で 3勝0敗/);
  expect(await p.evaluate(() => fc.save.data.runs)).toEqual({ 3: { played: 1, best: 3, full: 1 } });
});
