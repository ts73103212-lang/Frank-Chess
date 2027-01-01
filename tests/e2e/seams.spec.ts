import type { Page } from '@playwright/test';
import { booted, expect, mode, myTurn, savedGame, seed, talkOut, test, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any
test.use({ query: '&check' }); // 「場面をえらぶ」を出す

// 場面と場面のつなぎ目。1つずつの場面は動いていても、間に別のことをはさむと、落ちたり止まったりしていた所

const trip = (done: string[] = []) => ({ done: Object.fromEntries(done.map((k) => [k, 1])), flags: { met: 1 }, place: null, outcome: null });
const data = (p: Page) => p.evaluate(() => structuredClone(fc.save.data));
/** 見えている盤と、本当の局面 */
const boards = (p: Page): Promise<[string, string]> => p.evaluate(() => {
  const { table, s } = fc.mode, seen = Array(64).fill('.') as string[], real = s.game.board().map((x: { type: string; color: string } | null) => (x ? x.color + x.type : '.'));
  for (const m of table.b3.men) if (!m.dead) seen[Math.round(3.5 - m.z) * 8 + Math.round(m.x + 3.5)] += m.color + m.type;
  return [seen.map((x) => (x === '.' ? x : x.slice(1))).join(' '), real.join(' ')];
});
const still = (p: Page) => p.waitForFunction(() => !fc.mode.table.b3.busy && !fc.mode.pendingLand, null, { timeout: 10_000 });

test('相手が手を伸ばしている間に「待った」や、すばやい取り返しをしても、見た目の盤は、本当の局面のまま', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, { started: true, exp: 'rules', step: 'town', flags: { lifted: 1 }, place: { x: 31.6, z: -25.2, yaw: 2.4 }, game: savedGame('e2e4 d7d5 b1c3 a7a6', {}, { opponent: 'tito', venue: 'tito' }) });
  await p.locator('#continue').tap();
  await myTurn(p);
  /** 自分の手のあと、相手の手を決めうちにし、手が届く前に act をする */
  const during = (mine: [string, string], foe: string, act: string): Promise<void> => p.evaluate(async ([from, to, foe, act]) => {
    const { s } = fc.mode, sq = (n: string) => n.charCodeAt(0) - 97 + (Number(n[1]) - 1) * 8;
    let n = 0;
    s.engine = { think: () => n++ ? new Promise(() => undefined) : Promise.resolve({ uci: foe, scoreCp: 0, depth: 1, nodes: 1, timeMs: 1, pv: [foe], candidates: [], fromBook: false }), cancel() {}, threats: async () => [], suggest: async () => [], evaluate: async () => ({ scoreCp: 0 }), judge: async () => ({}) };
    const was = s.on;
    await new Promise<void>((done) => {
      s.on = (e: { type: string; by?: string }) => {
        was(e);
        if (e.type === 'move' && e.by === 'foe') setTimeout(() => {
          if (act === 'undo') s.undo();
          else s.play({ from: sq(act.slice(0, 2)), to: sq(act.slice(2)) });
          done();
        }, 40);
      };
      s.play({ from: sq(from), to: sq(to) });
    });
    s.on = was;
  }, [...mine, foe, act]);

  await during(['h2', 'h3'], 'd5e4', 'undo');
  await p.waitForTimeout(900);
  await still(p);
  let [seen, real] = await boards(p);
  expect(seen, '待ったのあと').toBe(real);

  await during(['h2', 'h3'], 'd5e4', 'c3e4');
  await p.waitForTimeout(900);
  await still(p);
  [seen, real] = await boards(p);
  expect(seen, '取り返したあと').toBe(real);

  // 相手の駒がすべっている間に、自分の駒を引きずる
  await p.evaluate(() => {
    const { b3 } = fc.mode.table, from = b3.men.find((m: { color: string; sq: number; dead: boolean }) => m.color === 'b' && !m.dead && m.sq >= 48 && m.sq < 56).sq;
    b3.glide(b3.at(from), from - 16, 0.4, 0.3);
    setTimeout(() => (b3.drag(1, 200, 300), b3.drop(1)), 120);
    b3.__to = from - 16;
  });
  await p.waitForTimeout(1200);
  expect(await p.evaluate(() => { const { b3 } = fc.mode.table, m = b3.men.find((x: { sq: number; dead: boolean }) => x.sq === b3.__to && !x.dead); return m && [Math.round(m.x + 3.5) + Math.round(3.5 - m.z) * 8, Math.abs(m.y) < 0.01]; })).toEqual([await p.evaluate(() => fc.mode.table.b3.__to), true]);
});

test('遊びから街へもどる幕が上がりきる前に、つづけて押しても、済んだ用事がやり直しにならない', async ({ game: p }) => {
  test.setTimeout(120_000);
  await seed(p, { started: true, exp: 'rules', step: 'after', city: 'bari', visited: ['roma', 'bari'], flags: { ticket: 1, lifted: 1, marks: 31 }, trips: { bari: { ...trip(), flags: { met: 1, seen_ball: 1 } } } });
  await p.locator('#continue').tap();
  await walking(p);
  const s = await p.evaluate(() => { const x = fc.mode.spots.find((q: { goal?: boolean }) => q.goal); return [x.x, x.z]; });
  await p.evaluate(([x, z]) => fc.mode.walker.goTo(x, z), s);
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 30_000 });
  await p.getByRole('button', { name: 'リフティングで勝負！' }).tap({ timeout: 20_000 });
  await p.waitForFunction(() => fc.mode?.name === 'lift' && !fc.veiled, null, { timeout: 60_000 });
  // 勝ったことにして、札のボタンを押す。そのあと、ボタンが出しだい、こまごとに押しつづける
  await p.evaluate(() => void fc.mode.o.onEnd({ win: true, me: 3, foe: 0, rally: 9, perfect: 3, specials: 0, sec: 40, offset: 0 }));
  await p.locator('#result-next').waitFor({ timeout: 20_000 });
  await p.waitForTimeout(700);
  await p.evaluate(() => {
    const f = (): void => {
      if (fc.talk.open) return;
      document.querySelector<HTMLElement>('#action')?.click();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e' }));
      requestAnimationFrame(f);
    };
    document.querySelector<HTMLElement>('#result-next')!.click();
    requestAnimationFrame(f);
  });
  await p.waitForFunction(() => fc.talk.open, null, { timeout: 40_000 });
  await p.waitForTimeout(700);
  expect(await p.locator('.choice').count(), '終わったあとの会話に、はじめの選択肢が重なる').toBe(0);
  await talkOut(p);
  await walking(p);
  const d = await data(p);
  expect([!!d.trips.bari.done.ball, d.lift.luca.win]).toEqual([true, 1]);
});

test('時計は、指せるようになってから進む。メニューを開いたまま決着がついたら、メニューは閉じて結果の札だけが出る', async ({ game: p }) => {
  await seed(p, { started: true, exp: 'rules', step: 'done', flags: { ticket: 1, lifted: 1 }, free: savedGame('', { base: 300 }, { mode: 'free', clock: { w: 300_000, b: 300_000 } }), last: 'free' });
  await p.locator('#continue').tap();
  await myTurn(p);
  expect(await p.evaluate(() => fc.mode.s.clock.w)).toBeGreaterThan(299_000);
  await p.locator('#match-menu').tap();
  await p.locator('.sheet').waitFor();
  await p.evaluate(() => void fc.mode.over('loss', 'checkmate', 'b'));
  await p.locator('.result').waitFor({ timeout: 20_000 });
  await expect(p.locator('.sheet')).toHaveCount(0);
});

test('指しかけの一局を残して別の街へ行っても、「つづきから」指し終えれば、相手のいる街で話が続く', async ({ game: p }) => {
  test.setTimeout(150_000);
  const bari = savedGame('e2e4 e7e5', {}, { opponent: 'bari_nicola', venue: 'mercato' });
  await seed(p, { started: true, exp: 'rules', step: 'after', city: 'roma', visited: ['roma', 'bari'], flags: { ticket: 1, lifted: 1, marks: 31 }, trips: { bari: trip(['ball', 'swap', 'pasta', 'chiesa']) }, game: bari });
  await expect(p.locator('#continue')).toContainText('バーリ');
  await p.locator('#continue').tap();
  await myTurn(p, 2);
  await p.evaluate(() => void fc.mode.over('win', 'checkmate', 'w'));
  await p.locator('#result-next').tap({ timeout: 20_000 });
  await p.waitForFunction(() => fc.talk.open, null, { timeout: 40_000 });
  await talkOut(p);
  await walking(p);
  let d = await data(p);
  expect([d.city, !!d.trips.bari.done.cat, d.flags.outcome, await p.evaluate(() => fc.stage.world.city)]).toEqual(['bari', true, undefined, 'bari']);

  // 逆向き: ローマのねことの一局を残して、バーリへ
  await seed(p, { started: true, exp: 'rules', step: 'done', city: 'bari', visited: ['roma', 'bari'], flags: { ticket: 1, lifted: 1, marks: 31, tito: 1 }, trips: { bari: trip(['ball']) }, game: savedGame('e2e4 e7e5', {}, { opponent: 'tito', venue: 'tito' }) });
  await p.locator('#continue').tap();
  await myTurn(p, 2);
  await p.evaluate(() => void fc.mode.over('win', 'checkmate', 'w'));
  await p.locator('#result-next').tap({ timeout: 20_000 });
  await p.waitForFunction(() => fc.talk.open, null, { timeout: 40_000 });
  await talkOut(p);
  await walking(p);
  d = await data(p);
  expect([d.city, d.trips.bari.outcome, d.flags.outcome]).toEqual(['roma', null, undefined]);
});

test('別の街へ移るとちゅうで電波が切れたら、押せる札が出て、電波が戻ればそこから続けられる', async ({ browser }) => {
  test.setTimeout(150_000);
  const c = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true }), p = await c.newPage(), thrown: string[] = [];
  p.on('pageerror', (e) => thrown.push(e.message));
  await p.goto('./index.html?debug');
  await booted(p);
  await seed(p, { started: true, exp: 'rules', step: 'after', city: 'bari', visited: ['roma', 'bari'], flags: { ticket: 1, lifted: 1, marks: 31 }, trips: { bari: trip(['ball']) } });
  // 街の見取り図は届き、形だけが読めない。このとき、前の街はもう片づいている
  await p.route(/models\/bari_(?!map).*\.glb/, (r) => r.abort());
  await p.locator('#continue').tap();
  const again = p.getByRole('button', { name: 'もう一度' });
  await again.waitFor({ timeout: 60_000 });
  await p.unroute(/models\/bari_(?!map).*\.glb/);
  await p.waitForTimeout(400);
  await again.tap();
  await walking(p);
  expect([await p.evaluate(() => [fc.stage.world.city, fc.stage.world.alive]), thrown]).toEqual([['bari', true], []]);
  await c.close();
});

test('エンディングで、大聖堂のとびらが開く間に「スキップ」を押しても、絵が画面に残らず、つぎの朝を歩ける', async ({ game: p }) => {
  test.setTimeout(240_000);
  const all = ['ball', 'luca', 'fabio', 'ale', 'cat', 'marco', 'rino', 'gigi', 'tetto', 'cena', 'duel'];
  await seed(p, { started: true, exp: 'rules', step: 'after', city: 'milano', visited: ['roma', 'milano'], flags: { ticket: 1, lifted: 1, marks: 31 }, trips: { milano: trip(all) } });
  await p.locator('#check').tap();
  await p.waitForTimeout(400);
  await p.locator('.lesson[data-id="milano-won"]').tap();
  for (const t0 = Date.now(); Date.now() - t0 < 120_000 && !(await p.locator('.milano-passa.aperto').count());) {
    if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(180, 600);
    await p.waitForTimeout(120);
  }
  await p.locator('.milano-passa.aperto').waitFor();
  await p.locator('#fine-skip').tap({ timeout: 10_000 });
  await p.locator('#titoli').waitFor({ timeout: 90_000 });
  await expect(p.locator('.milano-passa')).toHaveCount(0);
});

test('描画が切れても、裏へ回している間は待ち、あきらめたあとでも、描けるようになれば遊びにもどる', async ({ game: p }) => {
  test.setTimeout(90_000);
  await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1, lifted: 1 }, place: { x: -3, z: 2.4, yaw: 1.57 } });
  await p.locator('#continue').tap();
  await walking(p);
  const hide = (on: boolean) => p.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, on);
  const given = p.getByRole('button', { name: '開き直す' });
  await hide(true);
  await p.evaluate(() => { const g = ((window as any).__gl = fc.gfx.renderer.getContext().getExtension('WEBGL_lose_context')); g.loseContext(); }); // eslint-disable-line @typescript-eslint/no-explicit-any
  await p.waitForTimeout(10_000);
  expect(await given.count(), '裏にいる間は、あきらめない').toBe(0);
  await hide(false);
  await given.waitFor({ timeout: 12_000 });
  await p.evaluate(() => (window as any).__gl.restoreContext()); // eslint-disable-line @typescript-eslint/no-explicit-any
  await p.waitForFunction(() => !fc.lost && !fc.paused, null, { timeout: 20_000 });
  await expect(given).toHaveCount(0);
  await expect.poll(() => p.evaluate(() => fc.mode.walker.goTo(0, 3))).toBe(true);
  await p.waitForFunction(() => fc.mode.walker.walking, null, { timeout: 5000 });
  expect(await mode(p)).toBe('walk');
});

test('街角の盤の駒を読みこめなくても、電波が戻れば、盤が出る', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true }), p = await c.newPage(), thrown: string[] = [];
  p.on('pageerror', (e) => thrown.push(e.message));
  await p.goto('./index.html?debug');
  await booted(p);
  await p.route('**/pieces.glb', (r) => r.abort());
  await seed(p, { started: true, exp: 'rules', step: 'town', flags: { lifted: 1 }, place: { x: 31.6, z: -25.2, yaw: 2.4 } });
  await p.locator('#continue').tap();
  await walking(p);
  const boards = () => p.evaluate(() => fc.props.sets.filter((s: { open: boolean; board: unknown }) => s.open && s.board).length);
  await p.waitForTimeout(3000);
  expect(await boards()).toBe(0);
  await p.unroute('**/pieces.glb');
  await expect.poll(boards, { timeout: 25_000 }).toBeGreaterThan(0);
  expect(thrown).toEqual([]);
  await c.close();
});
