import type { Page } from '@playwright/test';
import { expect, moves, myTurn, play, savedGame, seed, tapSquare, test } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any
const playing = (g: object) => ({ started: true, exp: 'rules', step: 'after', flags: { ticket: 1, lifted: 1 }, last: 'free', free: { ...g, mode: 'free' } });

test('再開: 白番の途中から、同じ手順・同じ手番で続く', async ({ game: p }) => {
  await seed(p, playing(savedGame('e2e4 e7e5 g1f3 b8c6')));
  await expect(p.locator('#continue')).toContainText('3手目');
  await p.locator('#continue').tap();
  await myTurn(p);
  expect(await moves(p)).toBe('e2e4 e7e5 g1f3 b8c6');
  expect(await p.evaluate(() => [fc.mode.s.me, fc.mode.s.game.turn])).toEqual(['w', 'w']);
  // 1手指して閉じても、相手の手まで含めて残る
  await play(p, 'f1', 'c4');
  await myTurn(p, 6);
  const at = await moves(p);
  await p.reload();
  await p.waitForFunction(() => !document.getElementById('boot'));
  await p.locator('#continue').tap();
  await myTurn(p);
  expect(await moves(p)).toBe(at);
});

test('再開: 黒番・持ち時間つきでも、手番と残り時間が変わらない', async ({ game: p }) => {
  await seed(p, playing(savedGame('e2e4 e7e5 g1f3', { side: 'b', base: 300, inc: 3 }, { clock: { w: 281_000, b: 274_000 } })));
  await p.locator('#continue').tap();
  await myTurn(p);
  const s = await p.evaluate(() => ({ me: fc.mode.s.me, turn: fc.mode.s.game.turn, clock: fc.mode.s.clock, flip: fc.mode.table.flip }));
  expect([s.me, s.turn, s.flip]).toEqual(['b', 'b', true]);
  expect(s.clock.w).toBe(281_000);
  expect(s.clock.b).toBeGreaterThan(274_000 - 6_000);
  expect(s.clock.b).toBeLessThanOrEqual(274_000);
});

test('再開: 相手が考えている間に閉じても、開き直せば相手が指して続く', async ({ game: p }) => {
  await seed(p, playing(savedGame('e2e4 e7e5 g1f3')));
  await p.locator('#continue').tap();
  await myTurn(p, 4);
  expect((await moves(p)).startsWith('e2e4 e7e5 g1f3 ')).toBe(true);
});

test('誤タップ: 昇格の窓は、マスを押した指では選ばれない。やめれば手は進まない', async ({ game: p }) => {
  await seed(p, playing(savedGame('a2a4 h7h5 a4a5 h5h4 a5a6 h4h3 a6b7 h3g2')));
  await p.locator('#continue').tap();
  await myTurn(p);
  await play(p, 'b7', 'a8');
  await expect(p.locator('.promo')).toBeVisible();
  await p.waitForTimeout(400);
  await expect(p.locator('.promo')).toBeVisible();
  await p.locator('.dialog .btn', { hasText: 'やめる' }).tap();
  await p.waitForTimeout(300);
  expect((await moves(p)).split(' ')).toHaveLength(8);
  await play(p, 'b7', 'a8');
  await p.waitForTimeout(400);
  await p.locator('.promo button', { hasText: 'ナイト' }).tap();
  await myTurn(p, 10);
  expect(await moves(p)).toContain('b7a8n');
});

test('先生モード: 大事な駒を失う手では一度止まり、指し直せる', async ({ game: p }) => {
  await seed(p, playing(savedGame('e2e4 e7e5 d1h5 b8c6', { teacher: true })));
  await p.locator('#continue').tap();
  await myTurn(p);
  await play(p, 'h5', 'f7');
  await expect(p.locator('.coach')).toContainText('もう一回だけ', { timeout: 15_000 });
  await p.waitForTimeout(300);
  await p.locator('.coach .btn', { hasText: '考えなおす' }).tap();
  await myTurn(p);
  expect(await moves(p)).toBe('e2e4 e7e5 d1h5 b8c6');
});

test('AIが考えている間も画面は止まらず、「歯ごたえ」でも待ち時間は長すぎない', async ({ game: p }) => {
  await seed(p, playing(savedGame('e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8c5 c2c3 d7d6', { level: 'normal' })));
  await p.locator('#continue').tap();
  await myTurn(p);
  await p.evaluate(() => {
    const w = window as unknown as { long: number[] };
    w.long = [];
    new PerformanceObserver((l) => l.getEntries().forEach((e) => w.long.push(e.duration))).observe({ type: 'longtask' });
  });
  await tapSquare(p, 'e1');
  await p.waitForTimeout(200);
  await tapSquare(p, 'g1');
  await myTurn(p, 12);
  const r = await p.evaluate(() => ({ long: (window as unknown as { long: number[] }).long, think: fc.mode.thinkMs.at(-1) }));
  console.log(`  相手の応手まで ${Math.round(r.think)}ms、画面側の長い処理 ${r.long.map((x: number) => Math.round(x)).join(',') || 'なし'}`);
  expect(r.think).toBeLessThan(6000);
  expect(Math.max(0, ...r.long)).toBeLessThan(200);
  // 盤に向かっている間は、街のつづきを裏で読んで、画面を重くしない
  expect(await p.evaluate(() => ['garden', 'river', 'castle'].map((n) => fc.stage.world.isOpen(n)))).toEqual([true, false, false]);
});

test('投了: 下の道具からいつでも選べ、たしかめてから負けになる', async ({ game: p }) => {
  await seed(p, playing(savedGame('e2e4 e7e5 g1f3 b8c6', { hints: false, undo: false })));
  await p.locator('#continue').tap();
  await myTurn(p);
  const ask = async () => {
    await p.locator('#resign').tap();
    await expect(p.locator('.dialog')).toContainText('投了しますか');
    await p.waitForTimeout(400);
  };
  await expect(p.locator('#resign')).toHaveText('投了');
  // 押しまちがえても、そのまま続けられる
  await ask();
  await p.locator('.dialog .btn', { hasText: 'つづける' }).tap();
  await expect(p.locator('.dialog')).toHaveCount(0);
  await play(p, 'f1', 'c4');
  await myTurn(p, 6);
  await ask();
  await p.locator('.dialog .btn', { hasText: '投了する' }).tap();
  await expect(p.locator('.result .card')).toContainText('投了', { timeout: 15_000 });
  expect(await p.evaluate(() => [fc.mode.s.phase, fc.save.data.free])).toEqual(['over', null]);
  expect(await p.evaluate(() => fc.save.data.tally.daniele)).toMatchObject({ win: 0, loss: 1 });
});

/** 盤のどのマスも、ボタンや窓の下に隠れていないこと。道具は指で押せる大きさであること */
async function layout(p: Page): Promise<void> {
  await seed(p, playing(savedGame('e2e4 e7e5 g1f3 b8c6')));
  await p.locator('#continue').tap();
  await myTurn(p);
  await p.waitForTimeout(500);
  for (const view of ['3d', '2d']) {
    const r = await p.evaluate(() => {
      const t = fc.mode.table, hid: number[] = [];
      for (let q = 0; q < 64; q++) {
        const v = t.locate(q), e = document.elementFromPoint(v.x, v.y);
        if (!e || !(e === fc.gfx.canvas || e.closest('.b2'))) hid.push(q);
      }
      const small = [...document.querySelectorAll('.tool, .mt-top .btn')].map((b) => b.getBoundingClientRect()).filter((b) => b.width < 44 || b.height < 44).length;
      return { hid, small, min: Math.min(...[...Array(64).keys()].map((q) => t.locate(q).size)) };
    });
    expect(r.hid, `${view}: 隠れているマス`).toEqual([]);
    expect(r.small, '44pxより小さい道具').toBe(0);
    expect(r.min, `${view}: いちばん小さいマス(px)`).toBeGreaterThan(24);
    await p.locator('.tool').nth(3).click();
    await p.waitForTimeout(500);
  }
}
for (const [w, h] of [[360, 600], [360, 640], [390, 844], [844, 390], [1280, 720], [820, 1180]] as const)
  test.describe(`配置 ${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h } });
    test('盤のマスが何にも隠れない', async ({ game: p }) => layout(p));
  });

/** 会話の選択肢と助言の窓が、画面の外へはみ出したり、話し手の顔の下に隠れたりしないこと */
for (const [w, h] of [[360, 600], [390, 690], [390, 844], [844, 390], [932, 430], [1280, 720]] as const)
  test.describe(`会話 ${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h } });
    test('選択肢がすべて画面の中にあり、まんなかを押せる', async ({ game: p }) => {
      const check = async (what: string) => {
        await p.waitForTimeout(500);
        const bad = await p.evaluate(() =>
          [...document.querySelectorAll('.choice')].flatMap((b) => {
            const r = b.getBoundingClientRect(), out = r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight;
            const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            // 文字の上に、話し手の顔が重なっていないか
            const f = document.querySelector('.talk-face')?.getBoundingClientRect(), t = b.querySelector('.lb')!.getBoundingClientRect();
            const veiled = !!f && f.width > 0 && t.left < f.right - 14 && t.right > f.left + 14 && t.bottom > f.top + 16 && t.top < f.bottom - 14;
            return out || !b.contains(e) || veiled ? [`${b.textContent} ${out ? '外' : veiled ? '顔の下' : '隠れ'}`] : [];
          }),
        );
        expect(bad, what).toEqual([]);
      };
      await p.waitForTimeout(350);
      await p.locator('#new-game').click();
      await p.locator('.choice').first().waitFor();
      await check('はじめの質問');
      await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1, lifted: 1 }, place: { x: 0, z: -0.6, yaw: 1.4 }, game: null });
      await p.locator('#continue').click();
      await p.waitForFunction(() => fc.mode?.name === 'walk', null, { timeout: 15_000 });
      await p.waitForTimeout(700);
      await p.locator('#action').click();
      await p.locator('.choice').first().waitFor();
      await check('兄への用事');
    });
  });
