import type { Page } from '@playwright/test';
import { BY_TITO, expect, mode, myTurn, play, seed, talkOut, test, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any
test.use({ query: '&check' }); // 「場面をえらぶ」を出す

const MINE = { started: true, exp: 'rules', step: 'town', flags: { lifted: 1, marks: 1, at_arena: 1 }, place: BY_TITO };
/** 本人の記録のうち、遊べば変わる所 */
const mine = (p: Page): Promise<unknown> => p.evaluate(() => { const { step, flags, place, tally, lift, game } = fc.save.data; return { step, flags, place, tally, lift, game }; });
async function jump(p: Page, id: string): Promise<void> {
  await p.locator('#check').tap();
  await p.waitForTimeout(400);
  await p.locator(`.lesson[data-id="${id}"]`).tap();
  await p.waitForFunction(() => fc.save.peeking && !document.querySelector('.veil.on') && fc.mode?.name !== 'title', null, { timeout: 40_000 });
}

test('場面をえらぶ: あと一手の盤へ飛んで勝っても、もどれば本人の記録のまま。途中で閉じても変わらない', async ({ game: p }) => {
  await seed(p, MINE);
  const was = await mine(p);
  await jump(p, 'mate');
  await myTurn(p, 6);
  await play(p, 'h5', 'f7');
  await p.locator('#result-next').waitFor({ timeout: 20_000 });
  await expect(p.locator('.result .card')).toContainText('フランクの勝ち');
  expect(await p.evaluate(() => fc.save.data.tally.tito.win)).toBe(1);
  await p.waitForTimeout(350);
  await p.locator('#result-next').tap();
  await p.locator('.talk-text').waitFor({ timeout: 30_000 });
  await talkOut(p);
  await walking(p);
  await p.locator('.hud-btns .btn[aria-label="メニュー"]').tap();
  await p.waitForTimeout(350);
  await p.locator('.sheet .btn', { hasText: 'タイトルへ' }).tap();
  await p.locator('#check').waitFor({ timeout: 30_000 });
  expect(await p.evaluate(() => fc.save.peeking)).toBe(false);
  expect(await mine(p)).toEqual(was);
  // 飛んだまま、端末を閉じて開く
  await p.waitForTimeout(400);
  await jump(p, 'final');
  expect(await p.evaluate(() => fc.save.data.step)).toBe('final');
  await p.reload();
  await p.locator('#continue').waitFor({ timeout: 45_000 });
  expect(await mine(p)).toEqual(was);
});

test('街の小さな地図: 歩くと印が動き、押すと大きく開く。話の間はかくれ、設定で消せる', async ({ game: p }) => {
  await seed(p, MINE);
  await p.locator('#continue').tap();
  await walking(p);
  const map = p.locator('#mini-map'), at = () => p.evaluate(() => { const e = document.querySelector<HTMLElement>('#mini-map .me')!; return [parseFloat(e.style.left), parseFloat(e.style.top)]; });
  await expect(map).toBeVisible();
  await expect(p.locator('#mini-map .to .ic')).toBeVisible();
  const from = await at();
  await p.evaluate(() => fc.mode.walker.goTo(24, -22));
  await expect.poll(async () => { const b = await at(); return Math.hypot(b[0] - from[0], b[1] - from[1]); }, { timeout: 15_000 }).toBeGreaterThan(4);
  // ボタンや行き先の文字と、重なっていない
  const over = await p.evaluate(() => { const a = document.querySelector('#mini-map')!.getBoundingClientRect(); return [...document.querySelectorAll('.hud .btn:not(#mini-map), .goal')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }).length; });
  expect(over).toBe(0);
  await map.tap();
  await expect(p.locator('.sheet .street.big')).toBeVisible();
  await expect(p.locator('.sheet .street.big')).toContainText('コロッセオ');
  const fits = await p.evaluate(() => { const b = document.querySelector('.street.big')!.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight; });
  expect(fits, '大きな地図が画面に収まる').toBe(true);
  await p.waitForTimeout(350);
  await p.locator('.sheet .btn.round').first().tap();
  await p.locator('.sheet').waitFor({ state: 'detached' });
  await p.evaluate(() => void fc.mode.speak([{ who: 'frank', text: 'ここは、どこかな。' }]));
  await expect(map).toBeHidden();
  await p.evaluate(() => fc.talk.close());
  await p.evaluate(() => { fc.save.data.settings.map = false; });
  await seed(p, {});
  await p.locator('#continue').tap();
  await walking(p);
  await expect(map).toBeHidden();
});

test('題名から、会ったことのある友だちと、リフティングで遊べる。その子の顔と得意技で勝負する', async ({ game: p }) => {
  await seed(p, { started: true, exp: 'rules', step: 'done', visited: ['roma', 'bari', 'napoli', 'firenze'], flags: { ticket: 1, ale: 1 } });
  await p.waitForTimeout(350);
  await p.locator('.tile', { hasText: 'リフティング' }).tap();
  await p.waitForTimeout(400);
  // まだ会っていない友だちは、影だけで選べない
  await expect(p.locator('.cast button')).toHaveCount(8);
  await expect(p.locator('.cast button:not([disabled])')).toHaveCount(2);
  await p.locator('.cast button[data-id="ale"]').tap();
  await p.waitForTimeout(400);
  await p.locator('.sheet .btn.orange').tap();
  await expect.poll(() => mode(p), { timeout: 30_000 }).toBe('lift');
  expect(await p.evaluate(() => [fc.mode.rival, fc.mode.match.specialOf.rival, fc.stage.actor('ale').root.visible, fc.stage.daniele.root.visible])).toEqual(['ale', 'rainbow', true, false]);
});
