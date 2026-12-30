import { expect, test, type Page } from '@playwright/test';
import { LOOKS } from '../../src/characters/looks';
import { SAMPLES } from '../../viewer/dogs';

declare const viewer: any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** どの犬のページを調べるか。DOG=<犬> npm run e2e -- viewer（ページの組み立ても、同じ DOG を見る） */
const id = (process.env.DOG || 'frank') as keyof typeof SAMPLES, me = SAMPLES[id];

/** 見本ページ（viewer/）。ゲームとは別の小さなページなので、開く所から自前で行う */
async function open(p: Page): Promise<string[]> {
  const bad: string[] = [];
  p.on('pageerror', (e) => bad.push(`例外: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && bad.push(`記録: ${m.text()}`));
  p.on('requestfailed', (r) => bad.push(`読めない: ${r.url()}`));
  await p.goto('http://localhost:4173/viewer/index.html?debug');
  await p.waitForFunction(() => !document.getElementById('boot') && typeof viewer !== 'undefined', null, { timeout: 45_000 });
  return bad;
}
/** 横はみ出しと、小さすぎる・画面の外にあるボタン */
const layout = (p: Page) =>
  p.evaluate(() => ({
    wide: document.documentElement.scrollWidth - innerWidth,
    small: [...document.querySelectorAll('button')].map((b) => ({ t: b.textContent, r: b.getBoundingClientRect() })).filter(({ r }) => r.width < 44 || r.height < 44 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight).map(({ t }) => t),
  }));

test('見本: 横向きの電話でも、犬が操作の板に隠れず、ボタンが切れない', async ({ page: p }) => {
  const bad = await open(p);
  for (const [width, height] of [[667, 375], [844, 340], [568, 320]]) {
    await p.setViewportSize({ width, height });
    // 頭のてっぺん・足もとが、板とボタンの列をよけた所に収まるまで待つ
    const where = () =>
      p.evaluate(() => {
        const px = (v: any) => [((v.project(viewer.cam).x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; // eslint-disable-line @typescript-eslint/no-explicit-any
        const f = viewer.dog, foot = px(f.root.position.clone()), head = px(f.root.position.clone().setY(f.height)), k = document.querySelector('.v-panel')!.getBoundingClientRect();
        const looks = document.querySelector('.v-look')!.getBoundingClientRect(), half = (foot[1] - head[1]) * 0.4;
        return { 板まで: k.left - head[0] > half, 左端から: head[0] > half, 上: head[1] > looks.bottom - 2, 足もと: foot[1] < innerHeight, 大きさ: foot[1] - head[1] > innerHeight * 0.45, 板: k.top >= 0 && k.bottom <= innerHeight && k.right <= innerWidth };
      });
    await expect.poll(where, { message: `${width}x${height}`, timeout: 20_000 }).toEqual({ 板まで: true, 左端から: true, 上: true, 足もと: true, 大きさ: true, 板: true });
    expect(await layout(p), `${width}x${height}`).toEqual({ wide: 0, small: [] });
  }
  expect(bad, '画面のエラーや、読めなかった資源').toEqual([]);
});

test('見本: 細かさ・毛の長さ・動き・拡大が効き、速さをはかれる', async ({ page: p }) => {
  // GPU のない試験機では、近づいて24枚を重ねる1こまに、秒の単位でかかる
  test.setTimeout(180_000);
  const bad = await open(p);
  expect(await layout(p)).toEqual({ wide: 0, small: [] });

  // 細かさは毛の層の上限を決める。犬が小さく映る間は、見た目が変わらない範囲で、それより少なく描く
  const limit = () => p.evaluate(() => viewer.dog.limit), drawn = () => p.evaluate(() => viewer.dog.fur.layers);
  // はじめは、ゲームの標準と同じ「きれい」
  await expect(p.getByRole('radio', { name: 'きれい' })).toBeChecked();
  await expect.poll(limit).toBe(24);
  // 毛の短いマルコは、層のあいだが細かいので、少ない枚数で同じに見える（looks.ts の furDeep）
  await expect.poll(drawn, { message: '全身が映る大きさでの枚数' }).toBe(id === 'marco' ? 12 : 16);
  const pick = (name: string) => p.getByRole('radiogroup', { name: '細かさ' }).getByText(name, { exact: true }).tap();
  for (const [name, layers] of [['ふつう', 12], ['軽い', 0]] as const) {
    await pick(name);
    await expect.poll(limit, { message: name }).toBe(layers);
    await expect.poll(drawn, { message: name }).toBe(layers);
  }
  await p.getByRole('radiogroup', { name: '毛の長さ' }).getByText('ふわふわ').tap();

  // 動くと4本足、止まると立つ
  const fours = () => p.evaluate(() => viewer.dog.fours);
  if (LOOKS[id].upright) for (const name of ['歩く', '走る']) await expect(p.getByRole('button', { name })).toHaveCount(0);
  else {
    await p.getByRole('button', { name: '歩く' }).tap();
    await expect.poll(fours, { timeout: 20_000 }).toBe(1);
  }
  await p.getByRole('button', { name: '立つ' }).tap();
  await expect.poll(fours, { timeout: 20_000 }).toBe(0);

  // 1本指で回り、2本指で近づく。ページそのものは拡大されない
  const goal = () => p.evaluate(() => ({ yaw: viewer.goal.yaw, zoom: viewer.goal.zoom }));
  const cdp = await p.context().newCDPSession(p), a = await goal();
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at: [number, number][]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', [[200, 300]]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [[200 + i * 12, 300]]);
  await touch('touchEnd', []);
  const b = await goal();
  expect(Math.abs(b.yaw - a.yaw)).toBeGreaterThan(0.3);
  await touch('touchStart', [[170, 300], [230, 300]]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [[170 - i * 6, 300], [230 + i * 6, 300]]);
  await touch('touchEnd', []);
  const c = await goal();
  expect(c.zoom / b.zoom).toBeGreaterThan(1.5);
  expect(await p.evaluate(() => visualViewport!.scale)).toBe(1);
  // 3本目の指が触れて2本に戻っても、大きさが飛ばない
  await touch('touchStart', [[140, 300], [260, 300]]);
  await touch('touchStart', [[140, 300], [260, 300], [140, 480]]);
  // touchEnd には、離す指だけを渡す
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: 260, y: 300, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 140, y: 300, id: 0 }, { x: 140, y: 482, id: 2 }] });
  await touch('touchEnd', []);
  expect((await goal()).zoom / c.zoom).toBeCloseTo(1, 1);
  // ブラウザーの拡大のキーは奪わない
  const eaten = (init: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }) => p.evaluate((o) => !document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...o })), init);
  expect([await eaten({ key: '-', ctrlKey: true }), await eaten({ key: ';', metaKey: true }), await eaten({ key: 'ArrowLeft', altKey: true }), await eaten({ key: '-' })]).toEqual([false, false, false, true]);

  // 近づいているときの「きれい」は、24枚すべてを描く
  await pick('きれい');
  await expect.poll(drawn, { timeout: 20_000 }).toBe(id === 'marco' ? 16 : 24);

  // 歩き回ったあとでも、原画とならべるときは、はじめの見通しのよい場所に戻る（植木の葉が手前に来ない）
  const away = () => p.evaluate(() => Math.hypot(viewer.dog.root.position.x - viewer.home.x, viewer.dog.root.position.z - viewer.home.z));
  if (!LOOKS[id].upright) {
    await p.getByRole('button', { name: '走る' }).tap();
    await expect.poll(away, { message: '走って離れた距離(m)', timeout: 20_000 }).toBeGreaterThan(0.6);
  }
  if (me.art) {
    await p.getByRole('button', { name: '原画とならべる' }).tap();
    await expect(p.getByAltText(me.art.alt)).toBeVisible();
  } else await expect(p.getByRole('button', { name: '原画とならべる' })).toHaveCount(0);
  expect(await away(), '原画とならべたときの場所').toBeLessThan(0.05);
  await p.getByRole('button', { name: '速さをはかる' }).tap();
  // はかっている間は切り替えられない。終わったら、選んでいた細かさに戻る
  await expect(p.getByRole('status')).toHaveText('はかっています…');
  expect(await p.evaluate(() => document.querySelector<HTMLElement>('.v-keys')!.inert)).toBe(true);
  await expect(p.getByRole('status')).toHaveText(/軽い [\d.]+.*ふつう [\d.]+.*きれい [\d.]+/, { timeout: 40_000 });
  expect(await p.evaluate(() => document.querySelector<HTMLElement>('.v-keys')!.inert)).toBe(false);
  await expect.poll(limit).toBe(24);
  expect(bad, '画面のエラーや、読めなかった資源').toEqual([]);
});
