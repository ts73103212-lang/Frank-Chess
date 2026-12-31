import type { Page } from '@playwright/test';
import { expect, savedGame, seed, test } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** 題名画面を測る。文字とボタンの収まり、犬の足もとと耳の高さ */
const LOOK = () => {
  const box = (e: Element) => e.getBoundingClientRect();
  const inside = (a: DOMRect, x0: number, y0: number, x1: number, y1: number) => a.left >= x0 - 0.6 && a.top >= y0 - 0.6 && a.right <= x1 + 0.6 && a.bottom <= y1 + 0.6;
  const out: string[] = [];
  for (const e of document.querySelectorAll('.title-menu button, .title-foot, .logo, .logo-sub, .stelle svg')) if (!inside(box(e), 0, 0, innerWidth, innerHeight)) out.push(`画面の外: ${e.textContent}`);
  for (const e of document.querySelectorAll('.tile, #continue')) {
    // 箱ではなく、文字そのものの幅を測る
    const text = document.createRange();
    text.selectNodeContents(e.lastElementChild!); // 絵や見出しの次にある、いちばん下の文字
    const t = text.getBoundingClientRect(), b = box(e);
    if (!inside(t, b.left, b.top, b.right, b.bottom)) out.push(`文字がはみ出す: ${e.textContent}`);
    if (b.width < 36 || b.height < 44) out.push(`小さい: ${e.textContent} ${b.width.toFixed(0)}x${b.height.toFixed(0)}`);
  }
  const sub = box(document.querySelector('.logo-sub')!);
  for (const e of document.querySelectorAll('.stelle svg')) if (box(e).bottom > sub.top && box(e).right > sub.left && box(e).left < sub.right) out.push('星が副題に重なる');
  // フランクの体のいちばん左
  const { frank, rig } = fc.stage, menu = Math.max(...[...document.querySelectorAll('.title-menu button')].map((e) => box(e).right));
  const body = frank.meshes.find((m: { name: string }) => m.name === 'body');
  let left = Infinity;
  for (const n of ['arm1_R', 'arm1_L', 'hand_R', 'leg1_R', 'foot_R', 'ear2_R', 'ear2_L', 'tail1']) {
    const v = frank.bone(n)?.getWorldPosition(body.position.clone())?.project(rig.cam);
    if (v) left = Math.min(left, ((v.x + 1) / 2) * innerWidth);
  }
  // 2匹の足もとと耳の先が、画面の上から何pxにあるか
  const y = (dog: typeof frank, bone: string) => ((1 - dog.bone(bone).getWorldPosition(body.position.clone()).project(rig.cam).y) / 2) * innerHeight;
  const dogs = [frank, fc.mode.pal], feet = Math.max(...dogs.map((d) => y(d, 'foot_L'))), ears = Math.min(...dogs.map((d) => y(d, 'ear2_L')));
  return { out, menu, left, feet, ears, top: Math.min(...[...document.querySelectorAll('.title-menu button')].map((e) => box(e).top)), logo: Math.max(box(document.querySelector('.logo')!).bottom, sub.bottom) };
};

async function looksRight(p: Page): Promise<void> {
  const r = await p.evaluate(LOOK), { width, height } = p.viewportSize()!, at = `${width}x${height}`;
  expect(r.out, at).toEqual([]);
  if (width > height) return expect(r.left, `${at} フランクがメニューに隠れない`).toBeGreaterThan(r.menu);
  expect(r.feet, `${at} 足もとまで見えている`).toBeLessThan(r.top + 4);
  expect(r.ears, `${at} 題名と副題の文字に顔が重ならない`).toBeGreaterThan(r.logo - 12);
}

// 途中から始めるとき（つづきから が増えて、いちばん縦に長い）で確かめる。行き先の文字も、いちばん長いもので
const LONG = 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d3 d7d6 e1g1 e8g8 f1e1 a7a6 b1d2 c8g4 h2h3 g4h5';
for (const [w, h] of [[320, 568], [360, 600], [390, 844], [360, 780], [820, 1180], [568, 320], [640, 360], [844, 390], [932, 430], [1024, 768], [1280, 720]] as const) {
  test(`題名 ${w}x${h} › ボタンが画面に収まり、犬の顔が隠れない`, async ({ game: p }) => {
    await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1 }, place: { x: 0, z: 2.5, yaw: 0 }, last: 'free', free: savedGame(LONG, {}, { mode: 'free' }) });
    await expect(p.locator('#continue')).toContainText('フリーバトル ダニエレとの対局・10手目');
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(900);
    await expect(p.locator('.title-foot')).toContainText('試作版');
    await expect(p.locator('.stelle')).toHaveCount(0);
    for (const stars of [0, 4]) {
      if (stars) {
        // 旅のおわりまで見た人には、題名の上に四つ星がともる
        await p.evaluate(() => { fc.save.data.flags.summer = 1; fc.toTitle(); });
        await expect(p.locator('.stelle svg')).toHaveCount(4, { timeout: 15_000 });
        await expect(p.locator('.title')).toHaveCount(1);
        await p.waitForTimeout(3300);
      }
      await looksRight(p);
    }
  });
}

test('題名 › 友だちと遊んだあとは、その子の街で、フランクとその子が立つ。ほかの子は残らない', async ({ game: p }) => {
  test.setTimeout(180_000);
  const on = () => p.evaluate(() => [fc.mode.name, fc.stage.world.city, ...['daniele', 'gianluigi', 'andrea'].filter((id) => fc.stage.actor(id)?.shown)]);
  await seed(p, { started: true, exp: 'rules', step: 'done', visited: ['roma', 'torino'], flags: { ticket: 1, lifted: 1, gianluigi: 1 }, last: 'story' });
  expect(await on()).toEqual(['title', 'roma', 'daniele']);
  // ローマの庭で遊んだ友だちが、題名にもどっても残っていた
  await p.evaluate(async () => { (await fc.stage.bring('andrea')).setVisible(true); fc.mode.before = true; fc.toTitle(); });
  await p.waitForFunction(() => fc.mode.name === 'title' && !fc.mode.before, null, { timeout: 20_000 });
  expect(await on()).toEqual(['title', 'roma', 'daniele']);
  // いちばん背の高い子の街で遊んで、もどる
  await p.waitForTimeout(700);
  await p.locator('.tile', { hasText: 'リフティング' }).tap();
  await p.locator('.cast [data-id="gianluigi"]').tap();
  await p.waitForTimeout(350);
  await p.locator('.sheet footer .btn', { hasText: 'はじめる' }).tap();
  await p.waitForFunction(() => fc.mode?.name === 'lift' && document.querySelector('#lift-menu'), null, { timeout: 60_000 });
  await p.waitForTimeout(1200);
  await p.locator('#lift-menu').tap();
  await p.waitForTimeout(350);
  await p.locator('.sheet .btn', { hasText: 'やめる' }).tap();
  await p.waitForTimeout(350);
  await p.locator('.dialog .btn', { hasText: 'やめる' }).tap();
  await expect.poll(on, { timeout: 60_000 }).toEqual(['title', 'torino', 'gianluigi']);
  for (const [w, h] of [[390, 844], [375, 560], [320, 568], [844, 390]]) {
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(1200);
    await looksRight(p);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(500);
  // もう一度遊ぶときは、その子が選ばれている
  await p.locator('.tile', { hasText: 'リフティング' }).tap();
  await expect(p.locator('.cast [data-id="gianluigi"]')).toHaveAttribute('aria-checked', 'true');
  await p.locator('.sheet').getByRole('button', { name: '閉じる' }).tap();
  await p.waitForTimeout(400);
  // 物語の続きは、ローマから
  await p.locator('#continue').tap();
  await expect.poll(on, { timeout: 60_000 }).toEqual(['walk', 'roma', 'daniele']);
});
