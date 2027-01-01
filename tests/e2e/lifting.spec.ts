import type { Page } from '@playwright/test';
import { expect, lose, mode, seed, test } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

async function menu(p: Page): Promise<void> {
  await p.waitForTimeout(350);
  await p.locator('.tile', { hasText: 'リフティング' }).tap();
  await p.waitForTimeout(350);
}
async function start(p: Page, level = 'ふつう'): Promise<void> {
  await menu(p);
  await p.locator('.seg button', { hasText: level }).tap();
  await p.locator('.sheet .btn.orange').tap();
  await p.waitForFunction(() => fc.mode?.name === 'lift', null, { timeout: 15_000 });
}
const score = (p: Page): Promise<number[]> => p.evaluate(() => [fc.mode.match.score.player, fc.mode.match.score.rival]);

test('3点で終わる: 蹴り出すだけで返さなければ 0-3。4点目は入らず、「もう一回」で 0-0 から始まる', async ({ game: p }) => {
  await start(p);
  await p.evaluate(() => {
    const w = window as unknown as { seen: string[] };
    w.seen = [];
    const on = fc.mode.on.bind(fc.mode);
    fc.mode.on = (e: { type: string; player?: number; rival?: number }) => {
      if (e.type === 'point' || e.type === 'over') w.seen.push(e.type === 'point' ? `${e.player}-${e.rival}` : 'over');
      on(e);
    };
  });
  // 自分の蹴り出しだけ押し、返ってきた球には触らない
  for (let i = 0; i < 300 && !(await p.evaluate(() => fc.mode.ended)); i++) {
    if (await p.evaluate(() => fc.mode.match.state === 'serve' && fc.mode.match.server === 'player')) await p.touchscreen.tap(200, 500);
    await p.waitForTimeout(200);
  }
  await p.locator('#result-next').waitFor({ timeout: 15_000 });
  expect(await p.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual(['0-1', '0-2', '0-3', 'over']);
  await expect(p.locator('.result .card')).toContainText('0 - 3');
  expect(await p.evaluate(() => fc.save.data.lift.daniele)).toMatchObject({ win: 0, loss: 1 });
  await p.waitForTimeout(350);
  await p.locator('.result .btn', { hasText: 'もう一回' }).tap();
  await p.waitForFunction(() => fc.mode?.name === 'lift' && !fc.mode.ended);
  expect(await score(p)).toEqual([0, 0]);
});

/**
 * 届く時刻から bias 秒ずらして画面を押す人のまね。limit 回蹴るか、試合が終わるまで続ける。
 * 端末は指が触れた時刻を合図に記録し、画面の処理が混んでいれば合図は遅れて届く。ここでも同じように、
 * 触れた時刻(timeStamp)を付けた合図を、遅れて届くままに送る。
 * err は「指が触れた時刻」と判定の記録(delta)の差。届いた時刻やこまの切り替わりで判定していれば、数十ミリ秒が出る
 */
const volley = (p: Page, bias: number[], limit = 999): Promise<{ pts: string[]; got: number[]; late: number[]; err: number[]; sec: number; score: { player: number; rival: number } }> =>
  p.evaluate(async ([bias, limit]) => {
    const m = fc.mode, want: number[] = [], got: number[] = [], late: number[] = [], pts: string[] = [];
    const on = m.on.bind(m);
    m.on = (e: { type: string; side?: string; delta?: number; player?: number; rival?: number }) => {
      if (e.type === 'kick' && e.side === 'player') got.push(e.delta!);
      if (e.type === 'point') pts.push(`${e.player}-${e.rival}`);
      on(e);
    };
    const press = (at: number) => {
      const e = new PointerEvent('pointerdown', { bubbles: true, isPrimary: true });
      Object.defineProperty(e, 'timeStamp', { value: at });
      fc.gfx.canvas.dispatchEvent(e);
    };
    const wait = (ms: number) => new Promise((f) => setTimeout(f, ms));
    let last = -1, n = 0;
    const t0 = performance.now();
    while (!m.ended && got.length < limit && performance.now() - t0 < 120_000) {
      if (m.match.state === 'serve' && m.match.server === 'player') {
        press(performance.now());
        await wait(250);
      } else if (m.match.state === 'rally' && m.match.flight?.to === 'player' && m.match.arrival !== last) {
        // 画面の遅れ(LAG 30ms)のぶん、目で見て押すと到着の30ms後になる
        const b = bias[n % bias.length], at = () => m.anchor + (m.match.arrival + b + 0.03 - m.clock) * 1000;
        const left = at() - performance.now();
        if (left > 0) await wait(left);
        last = m.match.arrival;
        if (m.match.state !== 'rally') continue;
        n++;
        want.push(b);
        late.push(performance.now() - at());
        press(at());
        if (got.length < want.length) want.length = late.length = got.length;
      }
      await wait(4);
    }
    m.on = on;
    return { pts, got, late, err: got.map((g, i) => Math.abs(g - want[i])), sec: (performance.now() - t0) / 1000, score: m.match.score };
  }, [bias, limit] as const);

test('勝っても3点ちょうどで終わる。押した時刻どおりに判定される', async ({ game: p }) => {
  test.setTimeout(170_000);
  await start(p);
  const r = await volley(p, [0, 0.02, -0.02]);
  const err = r.err.sort((a, b) => a - b);
  const late = r.late.sort((a, b) => a - b);
  console.log(`  ${r.pts.join(' ')} / ${r.sec.toFixed(0)}秒、判定のずれ 中央値 ${(err[err.length >> 1] * 1000).toFixed(1)}ms・最大 ${(err.at(-1)! * 1000).toFixed(1)}ms (${err.length}回。合図の届く遅れは 中央値 ${late[late.length >> 1].toFixed(0)}ms・最大 ${late.at(-1)!.toFixed(0)}ms)`);
  expect(Math.max(r.score.player, r.score.rival)).toBe(3);
  expect(r.pts.at(-1)).toMatch(/^3-|-3$/);
  expect(err.at(-1)!).toBeLessThan(0.004);
  await p.locator('#result-next').waitFor({ timeout: 15_000 });
  // 狙いどおりに押せている人には、補正をすすめない
  await expect(p.locator('#tune')).toHaveCount(0);
});

test('いつも遅めに押す人は、試合の後のひと押しで判定が合う', async ({ game: p }) => {
  test.setTimeout(190_000);
  await start(p);
  const late = [0.045, 0.055, 0.035];
  await volley(p, late);
  await p.locator('#tune').waitFor({ timeout: 15_000 });
  await expect(p.locator('.tune')).toContainText('遅め');
  await p.waitForTimeout(350);
  await p.locator('#tune').tap();
  await expect(p.locator('.tune')).toContainText('合わせました');
  const offset = await p.evaluate(() => fc.save.data.settings.offset);
  expect(offset).toBeGreaterThanOrEqual(35);
  expect(offset).toBeLessThanOrEqual(55);
  // 同じ遅さで押しても、次の試合ではまんなかに入る
  await p.locator('.result .btn', { hasText: 'もう一回' }).tap();
  await p.waitForFunction(() => fc.mode?.name === 'lift' && !fc.mode.ended);
  const r = await volley(p, late, 5), mean = r.got.reduce((a, b) => a + b, 0) / r.got.length;
  console.log(`  補正 ${offset}ms、合わせた後の平均のずれ ${(mean * 1000).toFixed(1)}ms`);
  expect(Math.abs(mean)).toBeLessThan(0.012);
});

test('途中でやめられる。一時停止の間は時計が進まない', async ({ game: p }) => {
  await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1 }, place: { x: 0, z: 2.5, yaw: 0 } });
  await start(p);
  await p.waitForTimeout(1500);
  await p.locator('#lift-menu').tap();
  await p.waitForTimeout(350);
  const a = await p.evaluate(() => fc.mode.clock);
  await p.waitForTimeout(900);
  expect(await p.evaluate(() => fc.mode.clock)).toBe(a);
  await p.locator('.sheet .btn', { hasText: 'やめる' }).tap();
  await p.waitForTimeout(400);
  await p.locator('.dialog .btn', { hasText: 'やめる' }).tap();
  await p.waitForFunction(() => fc.mode?.name !== 'lift', null, { timeout: 15_000 });
  expect(['title', 'walk']).toContain(await mode(p));
  expect(await p.evaluate(() => fc.save.data.lift.daniele ?? null)).toBeNull();
});

test('ボタンを押した指では蹴らない', async ({ game: p }) => {
  await start(p);
  await p.waitForFunction(() => fc.mode.clock > 1.2);
  await p.locator('#lift-menu').tap();
  await p.waitForTimeout(400);
  await p.locator('.sheet .btn', { hasText: 'つづける' }).tap();
  await p.waitForTimeout(400);
  expect(await p.evaluate(() => fc.mode.match.state)).toBe('serve');
});

test('強さは「ふつう」と「本気」の2つ。本気は、二周目にリフティングをすると開き、開いたまま残る', async ({ game: p }) => {
  test.setTimeout(150_000);
  const ex = () => p.locator('.seg button', { hasText: '本気' });
  // 一周目: 鍵がかかっていて選べない。遊んでも開かない
  await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1, lifted: 1 }, place: { x: 0, z: 2.5, yaw: 0 } });
  await menu(p);
  await expect(p.locator('.seg button')).toHaveCount(2);
  await expect(ex()).toHaveAttribute('aria-disabled', 'true');
  await ex().tap({ force: true });
  await expect(ex()).toHaveAttribute('aria-checked', 'false');
  // どうすれば開くかは、画面のどこにも書かない
  await expect(p.locator('#lift-how')).toContainText('まだ');
  await expect(p.locator('.sheet')).not.toContainText(/二周目|もうひとつの夏|駅|開きます/);
  await p.locator('.sheet .btn.orange').tap();
  await p.waitForFunction(() => fc.mode?.name === 'lift', null, { timeout: 15_000 });
  await lose(p);
  await expect(p.locator('.result .opened')).toHaveCount(0);
  expect(await p.evaluate(() => fc.save.data.lift.daniele.ex ?? null)).toBeNull();

  // 二周目（旅の終わりの朝をむかえたあと）: 一度遊ぶと開き、そのまま挑める
  await seed(p, { step: 'done', flags: { ticket: 1, lifted: 1, summer: 1 } });
  await start(p);
  await lose(p);
  await expect(p.locator('.result .opened')).toContainText('本気');
  await p.locator('#lift-ex').tap();
  await p.waitForFunction(() => fc.mode?.name === 'lift' && !fc.mode.ended && fc.mode.match.level === 'ex', null, { timeout: 15_000 });
  await lose(p);
  await expect(p.locator('.result .card')).toContainText('本気・0 - 3');
  await expect(p.locator('.result .opened')).toHaveCount(0);
  expect(await p.evaluate(() => fc.save.data.lift.daniele)).toMatchObject({ loss: 3, ex: { win: 0, loss: 1 } });

  // 閉じて開き直しても、選べるまま
  await seed(p, {});
  await menu(p);
  await expect(p.locator('#lift-how')).toHaveCount(0);
  await expect(ex()).not.toHaveAttribute('aria-disabled', 'true');
  await expect(ex()).toHaveAttribute('aria-checked', 'true');
});

test('ラリーが続くと落ちる場所がゆれ、2匹とも、球が着くまでに足を運んでいる。足は床をすべらない', async ({ game: p }) => {
  test.setTimeout(150_000);
  await start(p);
  const r = await p.evaluate(async () => {
    const m = fc.mode, far: number[] = [], gap: Record<string, number[]> = { player: [], rival: [] }, slide: number[] = [], out: number[] = [];
    // ときどき、わざと乱れた球（BAD）も蹴る
    let n = 0;
    m.o.auto = () => (++n % 4 ? 0 : 0.2 * m.match.tight * (n % 8 ? 1 : -1));
    const on = m.on.bind(m);
    m.on = (e: { type: string; side: string }) => {
      // 蹴った瞬間の、立っている所と球の落ちる所との差
      if (e.type === 'kick' && m.cur && m.cur.to === e.side) gap[e.side].push(Math.hypot(m.act[e.side].x - m.cur.spot.x, m.act[e.side].z - m.cur.spot.z));
      on(e);
    };
    const was: Record<string, { x: number; z: number; y: number }> = {}, up = m.update.bind(m);
    m.update = (dt: number) => {
      up(dt);
      if (m.cur) far.push(Math.hypot(m.cur.spot.x, m.cur.spot.z));
      for (const s of ['player', 'rival']) {
        const q = m.dog(s).root.position, b = was[s];
        // 足が床にあるこまどうしで、体が横へ動いていないか
        if (b && b.y === 0 && q.y === 0) slide.push(Math.hypot(q.x - b.x, q.z - b.z));
        was[s] = { x: q.x, y: q.y, z: q.z };
        // 体の外側のはしまで、画面に入っているか
        const v = q.clone().setY(0.6);
        v.x += s === 'player' ? -0.2 : 0.2;
        out.push(Math.abs(v.project(fc.stage.rig.cam).x));
      }
    };
    const t0 = performance.now();
    while (!m.ended && gap.player.length + gap.rival.length < 60 && performance.now() - t0 < 90_000) await new Promise((f) => setTimeout(f, 50));
    const max = (a: number[]) => a.reduce((x, y) => Math.max(x, y), 0);
    return { best: m.match.stats.bestRally, far: max(far), n: [gap.player.length, gap.rival.length], gap: [max(gap.player), max(gap.rival)], slide: max(slide), out: max(out) };
  });
  console.log(`  最長ラリー${r.best}、落ちる所のずれ 最大${r.far.toFixed(2)}m、蹴った時の足の位置の差 弟${(r.gap[0] * 100).toFixed(1)}cm・兄${(r.gap[1] * 100).toFixed(1)}cm（${r.n.join('・')}回）、床にいる間の横ずれ ${(r.slide * 1000).toFixed(1)}mm、画面の端まで ${((1 - r.out) * 100).toFixed(0)}%`);
  expect(r.far).toBeGreaterThan(0.4);
  expect(Math.max(...r.gap)).toBeLessThan(0.12);
  expect(r.out).toBeLessThan(1);
});

test('試合で初めて出る物も、幕の裏で一度描いてある。幕が上がってからは、描く用意も、となりの先読みもしない', async ({ game: p }) => {
  await p.evaluate(() => {
    const w = window as unknown as { made: number; at: number | null; clock: number };
    const o = WebGL2RenderingContext.prototype.linkProgram;
    w.made = 0;
    w.at = null;
    WebGL2RenderingContext.prototype.linkProgram = function (this: WebGL2RenderingContext, g: WebGLProgram) {
      w.made++;
      return o.call(this, g);
    };
    // 幕が上がり始めたときの、試合の時計と、用意した数
    new MutationObserver(() => {
      if (w.at !== null || fc.mode?.name !== 'lift' || document.querySelector('.veil.on')) return;
      w.at = w.made;
      w.clock = fc.mode.clock;
    }).observe(document.querySelector('.veil')!, { attributes: true, attributeFilter: ['class'] });
  });
  await start(p);
  await p.waitForFunction(() => (window as unknown as { at: number | null }).at !== null);
  expect(await p.evaluate(() => (window as unknown as { clock: number }).clock)).toBeLessThan(0.1);
  expect(await p.evaluate(() => fc.stage.world.resting)).toBe(true);
  // 輪・尾・火花・あいている側の目印・得意技まで、ひととおり出す
  const r = await volley(p, [0], 8);
  expect(r.got.length).toBeGreaterThan(5);
  const [at, made] = await p.evaluate(() => [(window as unknown as { at: number }).at, (window as unknown as { made: number }).made]);
  expect(made).toBe(at);
  // やめたら、先読みを続ける
  await p.locator('#lift-menu').tap();
  await p.locator('.sheet .btn', { hasText: 'やめる' }).tap();
  await p.locator('.dialog .btn', { hasText: 'やめる' }).last().tap();
  await p.waitForFunction(() => fc.mode?.name !== 'lift');
  await expect.poll(() => p.evaluate(() => fc.stage.world.resting)).toBe(false);
  await expect.poll(() => p.evaluate(() => fc.stage.world.town.areas.garden.near.every((n: string) => fc.stage.world.isOpen(n))), { timeout: 60_000 }).toBe(true);
});

test('勝つと、顔の隅の星が灯る。本気の席は、旅のおわりを見た人だけ', async ({ game: p }) => {
  const lift = { daniele: { win: 1, loss: 0, rally: 20, perfect: 3 } };
  await seed(p, { started: true, exp: 'rules', step: 'after', lift });
  await p.waitForTimeout(350);
  await p.locator('.tile', { hasText: '手帳' }).tap();
  await p.waitForTimeout(350);
  await p.locator('[data-t=pals]').tap();
  const seats = p.locator('.pal', { hasText: 'ダニエレ' }).locator('.seat');
  await expect(seats).toHaveCount(2);
  await expect(p.locator('.sheet')).not.toContainText('本気');
  const won = { win: 2, loss: 0, rally: 20, perfect: 3, ex: { win: 0, loss: 1 } };
  await seed(p, { step: 'done', flags: { summer: 1, lifted: 1, met: 1 }, lift: { daniele: won } });
  await start(p, '本気');
  await p.waitForFunction(() => !fc.mode.behind);
  await p.evaluate(() => { fc.mode.match.score = { player: 3, rival: 1 }; fc.mode.finish(true, 5); });
  await p.locator('#result-next').waitFor({ timeout: 15_000 });
  await expect(p.locator('#gained')).toContainText('本気のリフティング');
  await expect(p.locator('#gained .seat.on')).toHaveCount(2);
  expect(await p.evaluate(() => fc.save.data.lift.daniele.ex.win)).toBe(1);
});

test('橋や坂のある街で友だちと遊んだあと、平らな街へ移っても、兄は床に立っている', async ({ game: p }) => {
  test.setTimeout(130_000);
  await seed(p, { started: true, exp: 'rules', step: 'done', flags: { summer: 1, lifted: 1, met: 1, rino: 1 } });
  /** 足の裏の高さ(m)。画面では、どの街でも床が 0 */
  const feet = () => p.evaluate(() => fc.stage.daniele.root.position.y + fc.stage.daniele.ground);
  for (const who of ['rino', 'daniele']) {
    await menu(p);
    await p.locator(`.cast button[data-id="${who}"]`).tap();
    await p.waitForTimeout(400);
    await p.locator('.sheet .btn.orange').tap();
    await p.waitForFunction(() => fc.mode?.name === 'lift' && !fc.mode.behind && !document.querySelector('.veil.on'), null, { timeout: 40_000 });
    if (who === 'daniele') break;
    // リーノの街では、見えない所にいる兄の足もとが、橋の上になる
    expect(await p.evaluate(() => [fc.stage.world.city, fc.stage.daniele.root.visible])).toEqual(['venezia', false]);
    await expect.poll(feet).toBeGreaterThan(0.5);
    await p.evaluate(() => fc.mode.o.onQuit());
    await p.waitForFunction(() => fc.mode?.name === 'title' && !document.querySelector('.veil.on'), null, { timeout: 40_000 });
  }
  expect(await p.evaluate(() => [fc.stage.world.city, fc.stage.daniele.root.visible])).toEqual(['roma', true]);
  expect(Math.abs(await feet())).toBeLessThan(0.01);
});
