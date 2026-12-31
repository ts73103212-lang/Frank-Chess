import type { Page } from '@playwright/test';
import { expect, seed, test, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any
declare const kit: { made: ImageBitmap[]; ext?: { loseContext(): void; restoreContext(): void } };

/** いまの画面を、24×52 に縮めた明るさの並びで読む */
async function look(p: Page): Promise<number[]> {
  const png = (await p.screenshot()).toString('base64');
  return p.evaluate(async (s) => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, im = new Image();
    im.src = `data:image/png;base64,${s}`;
    await im.decode();
    [c.width, c.height] = [24, 52];
    g.drawImage(im, 0, 0, 24, 52);
    const d = g.getImageData(0, 0, 24, 52).data;
    return Array.from({ length: 24 * 52 }, (_, i) => (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3);
  }, png);
}
const gap = (a: number[], b: number[]): number => a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / a.length;

for (const astc of [true, false])
  test(`端末が絵の記憶を捨てても、描画が戻れば、街はもとの絵に戻る（縮めた絵${astc ? 'を読める' : 'を読めない'}端末）`, async ({ game: p }) => {
    // iPhone では、描画が切れるとき、開いてあった絵（ImageBitmap）の中身も一緒に消える
    await p.addInitScript((ok) => {
      const open = window.createImageBitmap.bind(window) as (...a: unknown[]) => Promise<ImageBitmap>, k: typeof kit = { made: [] };
      Object.assign(window, { kit: k, createImageBitmap: async (...a: unknown[]) => {
        const x = await open(...a);
        k.made.push(x);
        return x;
      } });
      if (ok) return;
      const P = WebGL2RenderingContext.prototype, get = P.getExtension as (n: string) => unknown, all = P.getSupportedExtensions;
      P.getExtension = function (this: WebGL2RenderingContext, n: string) { return /astc/.test(n) ? null : get.call(this, n); } as typeof P.getExtension;
      P.getSupportedExtensions = function (this: WebGL2RenderingContext) { return (all.call(this) ?? []).filter((n) => !/astc/.test(n)); };
    }, astc);
    await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1, lifted: 1, at_arena: 1 }, place: { x: 27, z: -23, yaw: 3 } });
    await p.locator('#continue').tap();
    await walking(p);
    await p.waitForFunction(() => fc.stage.world.area === 'arena' && fc.stage.world.isOpen('river'), null, { timeout: 30_000 });
    // 立ち止まると、カメラが少し寄る。寄り終えてから見くらべる
    await p.waitForFunction(() => fc.stage.follow.near > 0.97, null, { timeout: 20_000 });
    const before = await look(p);
    await p.evaluate(() => {
      kit.ext = fc.gfx.renderer.getContext().getExtension('WEBGL_lose_context');
      kit.ext!.loseContext();
      kit.made.forEach((x) => x.close());
    });
    await p.waitForFunction(() => fc.lost);
    await p.waitForTimeout(300);
    await p.evaluate(() => kit.ext!.restoreContext());
    await p.waitForFunction(() => !fc.lost, null, { timeout: 20_000 });
    await p.locator('.toast').waitFor({ state: 'detached', timeout: 12_000 });
    const after = await look(p);
    expect(Math.max(...before) - Math.min(...before), '見くらべる元の画面に、絵が写っている').toBeGreaterThan(80);
    expect(gap(before, after), '切れる前と戻った後の、明るさの差（0〜255の平均）').toBeLessThan(8);
    expect(await p.evaluate(() => fc.gfx.renderer.getContext().getError())).toBe(0);
  });

test('幕が上がったとき、歩いて行ける所はみんなそろっている。場所の境目をまたいでも、絵も形も描き方も、新しく用意しない', async ({ game: p }) => {
  test.setTimeout(150_000);
  await p.addInitScript(() => {
    const sent: string[] = [], P = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    Object.assign(window, { sent });
    const size = (x: unknown): number => {
      const o = x as { byteLength?: number; width?: number; height?: number } | null;
      return o?.byteLength ?? (o?.width && o.height ? o.width * o.height * 4 : 0);
    };
    for (const k of ['compressedTexImage2D', 'compressedTexSubImage2D', 'texImage2D', 'texSubImage2D', 'bufferData', 'linkProgram']) {
      const o = P[k];
      P[k] = function (this: unknown, ...a: unknown[]) {
        const n = Math.max(0, ...a.map(size));
        // 毎こまの骨の動きや、影・字の札のような小さな物は数えない
        if (k === 'linkProgram' || n > 60_000) sent.push(`${k} ${Math.round(n / 1000)}KB`);
        return o.apply(this, a);
      };
    }
  });
  await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1, lifted: 1 }, place: { x: 15.9, z: -13.5, yaw: 3 } });
  await p.locator('#continue').tap();
  await walking(p);
  const town = ['garden', 'alley', 'arena', 'river', 'castle'];
  const open = (): Promise<string[]> => p.evaluate((l) => l.filter((n) => fc.stage.world.isOpen(n)), town);
  expect(await open()).toEqual(town);
  expect(await p.evaluate(() => (window as unknown as { sent: string[] }).sent.splice(0).length), '数える仕掛けが、はたらいている').toBeGreaterThan(20);
  await p.evaluate(() => fc.mode.walker.goTo(20.5, -22));
  await expect.poll(() => p.evaluate(() => [fc.stage.world.area, fc.mode.walker.walking]), { timeout: 60_000 }).toEqual(['arena', false]);
  await p.waitForTimeout(1500);
  expect(await p.evaluate(() => (window as unknown as { sent: string[] }).sent)).toEqual([]);
  expect(await open()).toEqual(town);
});

test('描画が戻ってこない端末では、開き直しをすすめ、押すと続きから遊べる', async ({ game: p }) => {
  await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1, lifted: 1 }, place: { x: -3, z: 2.4, yaw: 1.57 } });
  await p.locator('#continue').tap();
  await walking(p);
  await p.evaluate(() => fc.gfx.renderer.getContext().getExtension('WEBGL_lose_context').loseContext());
  const again = p.getByRole('button', { name: '開き直す' });
  await again.waitFor({ timeout: 15_000 });
  await Promise.all([p.waitForEvent('load'), again.tap()]);
  await p.waitForFunction(() => !document.getElementById('boot') && typeof fc !== 'undefined' && !fc.lost, null, { timeout: 45_000 });
  await expect(p.locator('#continue')).toBeVisible();
});

test('絵を縮める係が返事をしない端末でも、待ち続けずに街へ入れる', async ({ game: p }) => {
  await p.addInitScript(() => {
    const W = window.Worker;
    // 何もしない係。まちがいも知らせてこない
    window.Worker = class extends W {
      constructor(u: string | URL, o?: WorkerOptions) {
        super(String(u).includes('pictures') ? URL.createObjectURL(new Blob([''], { type: 'text/javascript' })) : u, o);
      }
    };
  });
  await seed(p, { started: true, exp: 'rules', step: 'town', flags: { lifted: 1 }, place: { x: 27, z: -23, yaw: 3 } });
  await p.locator('#continue').tap();
  await walking(p);
  await expect.poll(async () => { const l = await look(p); return Math.max(...l) - Math.min(...l); }, { message: '街の絵が写っている' }).toBeGreaterThan(80);
});
