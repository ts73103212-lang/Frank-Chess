import type { Page } from '@playwright/test';
import { expect, mode, myTurn, savedGame, seed, test } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * 手ざわりの計測。ここで測るのは「計算の上での値」で、描画の速さは実機の目安にならない。
 * 数字は docs/VERIFICATION.md に書き写す。街や犬を足したら、もう一度回して比べる。
 */

test('歩行の滑り: 接地した足は、1歩のあいだ床の上でほとんど動かない', async ({ game: p }) => {
  await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1, lifted: 1 }, place: { x: -3.6, z: 2.6, yaw: 1.57 } });
  await p.locator('#continue').tap();
  await p.waitForFunction(() => fc.mode?.name === 'walk', null, { timeout: 15_000 });
  await p.waitForTimeout(900);
  // 60分の1秒の固定きざみで、描画とは切り離して進める
  const r = await p.evaluate(() => {
    fc.paused = true;
    const m = fc.mode, st = fc.stage, f = st.frank, dt = 1 / 60;
    // 後ろ足の2本と、前足（立っているときは手）の2本
    const feet = ['foot_L', 'foot_R', 'hand_L', 'hand_R'].map((n) => f.bone(n)), out: Record<string, { steps: number; median: number; p95: number; ratio: number }> = {};
    const at = (b: { matrixWorld: { elements: number[] } }) => [b.matrixWorld.elements[12], b.matrixWorld.elements[14]];
    const key = (c: string, on: boolean) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: c, bubbles: true }));
    const all = ['KeyW', 'KeyD', 'KeyS', 'KeyA'];
    const go = (name: string, sec: number, x: number, z: number, yaw: number, drive: (t: number) => void) => {
      m.walker.halt();
      f.place(x, z, yaw);
      let prev: number[][] | null = null, slide = 0, body = 0;
      const acc = [0, 0, 0, 0], on = [false, false, false, false], slides: number[] = [];
      for (let i = 0; i < sec * 60; i++) {
        drive(i * dt);
        const x0 = f.root.position.x, z0 = f.root.position.z;
        m.update(dt);
        st.update(dt);
        f.root.updateMatrixWorld(true);
        const moved = Math.hypot(f.root.position.x - x0, f.root.position.z - z0), q = feet.map(at);
        if (prev)
          for (let k = 0; k < 4; k++) {
            // 足の裏がぴたりと床についている間だけ。かかとが上がると、足首は つま先を軸に動く
            const s = f.step.feet[k], down = s.down && s.pitch === 0 && (k < 2 || f.step.low), d = Math.hypot(q[k][0] - prev[k][0], q[k][1] - prev[k][1]);
            if (down) {
              if (on[k]) {
                acc[k] += d;
                slide += d;
                body += moved;
              }
              on[k] = true;
            } else if (on[k]) {
              slides.push(acc[k] * 1000);
              acc[k] = 0;
              on[k] = false;
            }
          }
        prev = q;
      }
      all.forEach((c) => key(c, false));
      slides.sort((a, b) => a - b);
      out[name] = { steps: slides.length, median: slides[slides.length >> 1], p95: slides[Math.floor(slides.length * 0.95)], ratio: (slide / body) * 100 };
    };
    go('まっすぐ走る', 5, -3.6, 2.8, 1.57, (t) => t === 0 && m.walker.goTo(5.5, 2.8));
    go('走って止まるを繰り返す', 6, -3.6, 2.8, 1.57, (t) => key('KeyD', t % 2 < 1 && t < 5.5));
    go('走りながら円をえがく', 6, -2.5, 1.5, 0, (t) => all.forEach((c, i) => { const a = Math.floor(t / 0.4) % 4; key(c, i === a || i === (a + 1) % 4); }));
    go('壁へ歩き続ける', 4, -6, 2, -1.57, () => key('KeyA', true));
    fc.paused = false;
    return out;
  });
  for (const [k, v] of Object.entries(r)) console.log(`  ${k}: ${v.steps}歩、滑り 中央値 ${v.median.toFixed(1)}mm・95% ${v.p95.toFixed(1)}mm、体の進みの ${v.ratio.toFixed(1)}%`);
  for (const [k, v] of Object.entries(r)) {
    expect(v.steps, k).toBeGreaterThan(4);
    expect(v.median, k).toBeLessThan(1);
    expect(v.p95, k).toBeLessThan(5);
  }
});

/** 実際の画面配置の上で、指のぶれを乱数で与えて、選び間違い・指し間違いの割合を数える */
async function taps(p: Page): Promise<void> {
  await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1, lifted: 1 }, last: 'free', free: savedGame('e2e4 e7e5 g1f3 b8c6', {}, { mode: 'free' }) });
  await p.locator('#continue').tap();
  await myTurn(p);
  await p.waitForTimeout(600);
  const r = await p.evaluate(() => {
    const FEN = ['r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7', 'r2q1rk1/1pp1bppp/p1npbn2/4p3/4P3/1NN1BP2/PPPQ2PP/2KR1B1R w - - 0 11', '2r2rk1/1bqnbppp/p2ppn2/1p6/3NPP2/1BN1B3/PPPQ2PP/2KR3R w - - 0 14', '8/5pk1/4p1p1/2R4p/1r5P/5PP1/5K2/8 w - - 0 40', '3r2k1/pp3ppp/2p5/8/3Q4/2P3P1/PP3PKP/8 w - - 0 25', '8/1P3k2/8/3K4/8/6r1/8/8 w - - 0 60', 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 0 8'];
    const t = fc.mode.table, G = fc.mode.s.game.constructor, keep = t.rules, out: { view: string; sig: number; min: number; piece: number; wrong: number; unsure: number; off: number; n: number }[] = [];
    let s = 12345;
    const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, gs = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(6.283185 * rnd());
    for (const view of ['3d', '2d']) {
      t.view = view;
      const min = Math.min(...[...Array(64).keys()].map((q) => t.locate(q).size));
      for (const sig of [6, 9]) {
        const c = { pn: 0, piece: 0, n: 0, wrong: 0, unsure: 0, off: 0 };
        for (const f of FEN) {
          const g = new G(f), own = g.board().flatMap((q: { color: string } | null, i: number) => (q?.color === 'w' ? [i] : []));
          t.set(g.board());
          t.rules = { mine: () => own, targets: (a: number) => [...new Map(g.legalMoves(a).map((m: { to: number; captured?: string }) => [m.to, !!m.captured]))].map(([to, capture]: any) => ({ to, capture })), onMove() {} }; // eslint-disable-line @typescript-eslint/no-explicit-any
          for (const q of own) {
            const a = t.spot(q, true);
            for (let k = 0; k < 30; k++) {
              const u = view === '3d' ? rnd() * 0.8 : 0; // 立体の盤では、駒の足もとから頭までのどこかを狙う
              c.pn++;
              if (t.piece(a.x + (a.tx - a.x) * u + gs() * sig, a.y + (a.ty - a.y) * u + gs() * sig) !== q) c.piece++;
            }
            t.sel = q;
            for (const m of t.rules.targets(q))
              for (let k = 0; k < 12; k++) {
                const e = t.spot(m.to, m.capture), got = t.target(e.x + gs() * sig, e.y + gs() * sig);
                c.n++;
                if (got === 'unsure') c.unsure++;
                else if (got === null) c.off++;
                else if (got !== m.to) c.wrong++;
              }
            t.sel = null;
          }
        }
        out.push({ view, sig, min, piece: (c.piece / c.pn) * 100, wrong: (c.wrong / c.n) * 100, unsure: (c.unsure / c.n) * 100, off: (c.off / c.n) * 100, n: c.n });
      }
    }
    t.rules = keep;
    t.view = '3d';
    t.set(fc.mode.s.game.board());
    return out;
  });
  for (const x of r) console.log(`  ${x.view === '3d' ? '立体' : '真上'} マス${x.min.toFixed(0)}px 指のぶれ${x.sig}px: 違うマスへ指す ${x.wrong.toFixed(2)}%、聞き返す ${x.unsure.toFixed(2)}%、選択が外れる ${x.off.toFixed(2)}%、駒を選び損ねる ${x.piece.toFixed(2)}% (${x.n}回)`);
  for (const x of r) expect(x.wrong, `${x.view} ${x.sig}px`).toBeLessThan(x.sig === 6 ? 0.3 : 2);
}
for (const [w, h] of [[360, 640], [390, 844]] as const)
  test.describe(`誤タップの見積もり ${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h } });
    test('違うマスへ指してしまう割合が小さい', async ({ game: p }) => taps(p));
  });

test('設定から速さをはかると、数字と、どのきめ細かさで動いたかが出る', async ({ game: p }) => {
  test.setTimeout(240_000);
  await p.waitForTimeout(350);
  await p.locator('.tile', { hasText: '設定' }).tap();
  await p.waitForTimeout(350);
  await p.getByRole('button', { name: '計測をはじめる' }).tap();
  const card = p.locator('.endcard .card');
  await expect(card).toContainText('計測が終わりました', { timeout: 180_000 });
  // GPU のない試験機では、自動の調整が必ず働く。文字の間には、行の折り返しのための見えない区切りが入っている
  expect((await card.innerText()).replace(/\u200b/g, '')).toMatch(/重かったので、きめ細かさを自動で\d+%に下げて動きました/);
  const text = await card.locator('textarea').inputValue();
  for (const n of ['庭と路地', 'コロッセオ前', '天使の橋と城', 'リフティング', 'AI思考中']) expect(text).toMatch(new RegExp(`${n}: 平均 [\\d.]+fps.*毛\\d+枚まで`));
  await card.getByRole('button', { name: 'おわる' }).tap();
  await expect.poll(() => mode(p)).toBe('title');
});
