import type { Page } from '@playwright/test';
import { expect, mode, moves, myTurn, play, seed, talkOut, test, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any
test.use({ query: '&check' }); // 「場面をえらぶ」を出す

const BOARDS = ['ball', 'luca', 'fabio', 'ale', 'cat', 'marco', 'rino', 'gigi'], ALL = [...BOARDS, 'tetto', 'cena', 'duel'];
const begin = (done: string[], trip: Record<string, unknown> = {}) => ({
  started: true, exp: 'new', step: 'after', city: 'milano', visited: ['roma', 'milano'], flags: { ticket: 1, marks: 31, lifted: 1 },
  trips: { milano: { done: Object.fromEntries(done.map((k) => [k, 1])), flags: { met: done.length ? 1 : 0 }, place: null, outcome: null, ...trip } },
});
const clean = (t: string | null): string => (t ?? '').replace(/[\u200b\u2060\n]/g, '');
const goal = (p: Page): Promise<string> => p.evaluate(() => (document.querySelector('.goal')?.textContent ?? '').replace(/[\u200b\u2060]/g, ''));
const area = (p: Page): Promise<string> => p.evaluate(() => fc.stage.world.area);
const done = (p: Page, id: string): Promise<boolean> => p.evaluate((k) => !!fc.save.data.trips.milano.done[k], id);
/** 会話を送りながら待つ */
const poll = (p: Page, f: () => Promise<boolean>, timeout = 60_000) =>
  expect.poll(async () => { if (await p.evaluate(() => fc.talk.open)) await p.touchscreen.tap(195, 700); return f(); }, { timeout, intervals: [230] }).toBe(true);
async function go(p: Page, x: number, z: number, label: string): Promise<void> {
  await expect.poll(() => p.evaluate(([a, b]) => fc.mode.walker.goTo(a, b), [x, z]), { timeout: 40_000 }).toBe(true);
  await p.waitForFunction(() => !fc.mode.walker.walking, null, { timeout: 60_000 });
  await p.locator('#action', { hasText: label }).tap({ timeout: 20_000 });
}
const open = async (p: Page, data: Record<string, unknown>): Promise<void> => {
  await seed(p, data);
  await p.locator('#continue').tap();
  await walking(p);
};
/** 食卓の席は、あいたまま。友だちは、姿も形のファイルも出てこない */
const soli = (p: Page): Promise<string[]> => p.evaluate(() => [
  ...['luca', 'marco', 'ale', 'fabio', 'rino', 'gianluigi'].filter((id) => fc.stage.actor(id)),
  ...performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/(luca|marco|ale|fabio|rino|gianluigi)[^/]*\.glb/.test(n)),
]);
/** いま鳴っている曲 */
const tunes = (p: Page) => p.evaluate(() => fc.audio.tracks.filter((t: { stopped: boolean }) => !t.stopped).map((t: { name: string }) => t.name).sort());
/** いま聞こえている環境音 */
const sounds = (p: Page) => p.evaluate(() => [...fc.audio.ambient].filter(([, a]) => a.want && a.track).map(([n]) => n).sort());
/** 「場面をえらぶ」から飛ぶ */
async function jump(p: Page, id: string): Promise<void> {
  await seed(p, begin(['ball']));
  await p.locator('#check').tap();
  await p.waitForTimeout(400);
  await p.locator(`.lesson[data-id="${id}"]`).tap();
}

test('屋上へは、階段の絵のあいだに着く。石段をのぼって小窓をのぞくと、つぎは大聖堂の中へ。アンドレアは、だまって待っている', async ({ game: p }) => {
  test.setTimeout(240_000);
  await open(p, begin(BOARDS, { place: { x: 93.4, z: -7.4, yaw: 0 } }));
  await expect.poll(() => goal(p)).toContain('屋上へ登ろう');
  await go(p, 94.4, -8.2, '登る');
  await poll(p, async () => (await area(p)) === 'tetto');
  await talkOut(p);
  expect(await done(p, 'tetto')).toBe(false);
  const low = await p.evaluate(() => fc.stage.world.ground(80, -114));
  await go(p, 82.2, -138.4, 'のぞく');
  expect(await p.evaluate(() => fc.stage.world.ground(80, -138))).toBeCloseTo(low + 3.4, 1);
  await poll(p, async () => (await area(p)) === 'duomo' && (await done(p, 'tetto')));
  await talkOut(p);
  await expect.poll(() => goal(p)).toContain('大聖堂へ入ろう');
  await go(p, 82, -15.2, '入る');
  await poll(p, async () => (await area(p)) === 'navata' && (await done(p, 'cena')));
  await talkOut(p);
  // 中は、曲なし。とびらのそばで、外の曲が壁ごしに聞こえる（のどかな曲が鳴っていたことがある）
  await expect.poll(() => sounds(p)).toEqual(['fire', 'milano_fuori']);
  expect(await tunes(p)).toEqual([]);
  await expect.poll(() => goal(p)).toContain('絵の前で');
  // アンドレアは、近づいても声をかけてこない。絵は、すぐ前まで行って見られる
  await p.evaluate(() => {
    const { hud } = fc, say = hud.bubble.bind(hud);
    fc.heard = [];
    hud.bubble = (t: string, ...r: unknown[]) => (fc.heard.push(t), say(t, ...r));
  });
  await go(p, 117.9, -127, '絵を見る');
  await talkOut(p);
  await walking(p);
  expect(await p.evaluate(() => fc.heard)).toEqual([]);
});

test('大聖堂は、盤とねこが全部すむまで入れない', async ({ game: p }) => {
  test.setTimeout(150_000);
  await open(p, begin(BOARDS.filter((k) => k !== 'cat'), { place: { x: 82, z: -12.2, yaw: 3.1 } }));
  expect(await p.evaluate(() => fc.mode.walker.goTo(82, -15.2))).toBe(true);
  await p.waitForFunction(() => !fc.mode.walker.walking, null, { timeout: 60_000 });
  await expect(p.locator('#action', { hasText: '入る' })).toHaveCount(0);
});

test('盤を解くと、いま指した答えが書いてある札が出る', async ({ game: p }) => {
  test.setTimeout(200_000);
  await open(p, begin(['ball'], { place: { x: -2.6, z: -1.6, yaw: 2 } }));
  await go(p, -1.2, -1.2, '考える');
  const ready = () => p.waitForFunction(() => fc.mode?.name === 'lesson' && fc.mode.table?.enabled && !fc.stage.rig.moving, null, { timeout: 40_000 });
  await poll(p, async () => (await mode(p)) === 'lesson');
  await ready();
  await play(p, 'g7', 'f6');
  await p.waitForFunction(() => !!fc.mode.state.mid, null, { timeout: 30_000 });
  await ready();
  const mate = await p.evaluate(() => fc.mode.state.game.legalMoves().find((m: { mate: boolean }) => m.mate)?.uci ?? '');
  await play(p, mate.slice(0, 2), mate.slice(2, 4));
  await p.locator('.coach .btn.orange', { hasText: 'できた' }).tap({ timeout: 30_000 });
  await poll(p, async () => (await p.locator('.milano-carta').count()) > 0);
  expect(clean(await p.locator('.milano-carta').textContent())).toContain('クイーンは、f6へ。');
  await talkOut(p);
  await expect(p.locator('.milano-carta')).toHaveCount(0);
  expect(await done(p, 'luca')).toBe(true);
});

test('絵の前: 封をした札と、止まった時間の長い話のあと、「最後の一局」の幕から指せる', async ({ game: p }) => {
  test.setTimeout(300_000);
  await jump(p, 'milano-card');
  await walking(p);
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 30_000 });
  await poll(p, async () => (await p.locator('.milano-carta.seal').count()) > 0);
  expect(await soli(p)).toEqual([]);
  // ことばが1つ出るたびに、そのことばの音が1つ鳴る（スマホで聞こえないほど低い音だったことがある）
  await p.evaluate(() => {
    const was = fc.audio.sfx, w = window as unknown as { parole: string[] };
    w.parole = [];
    fc.audio.sfx = function (this: unknown, n: string, o?: { index?: number }) { if (n === 'milano_corda') w.parole.push(`${document.querySelector('.mg-word .kan ruby')?.firstChild?.textContent ?? 'ゲーム'}${o?.index}`); return was.call(this, n, o); };
  });
  await poll(p, async () => (await p.locator('#gioco').count()) > 0);
  await expect.poll(async () => { await p.touchscreen.tap(195, 700); return clean(await p.locator('#gioco').textContent()); }, { timeout: 60_000, intervals: [400] }).toContain('完全情報');
  await expect.poll(async () => { if (await p.locator('#gioco').count()) await p.touchscreen.tap(195, 700); return p.locator('#gioco').count(); }, { timeout: 90_000, intervals: [400] }).toBe(0);
  expect(await p.evaluate(() => (window as unknown as { parole: string[] }).parole)).toEqual(['二人0', '零和1', '有限2', '確定3', '完全情報4', 'ゲーム5']);
  await poll(p, async () => (await p.locator('#duel').count()) > 0 || !!(await p.locator('.btn', { hasText: '対局をはじめる' }).count() && (await p.locator('.btn', { hasText: '対局をはじめる' }).first().tap(), false)));
  await expect(p.locator('#duel')).toContainText('最後の一局');
  await p.locator('#duel').tap();
  await expect(p.locator('#duel')).toHaveCount(0, { timeout: 40_000 });
  await myTurn(p);
  expect(await p.evaluate(() => fc.audio.tracks.map((t: { name: string }) => t.name).sort())).toEqual(['milano_duel', 'milano_duel_hot']);
  await play(p, 'e2', 'e4');
  await expect.poll(() => moves(p), { timeout: 40_000 }).toMatch(/^e2e4 \w{4}/);
  // 負けて「もう一局」でも、アンドレアは手を読んで、ひとこと言う（2局目からだまってしまったことがある）
  const reads = () => p.evaluate(() => typeof fc.mode.s?.pace);
  expect(await reads()).toBe('function');
  await p.locator('#resign').tap();
  await p.getByRole('button', { name: '投了する' }).tap();
  await p.locator('#result-next').waitFor({ timeout: 30_000 });
  await p.waitForTimeout(350);
  await p.locator('.result .btn', { hasText: 'もう一局' }).tap();
  await p.locator('#duel').tap({ timeout: 40_000 });
  await myTurn(p, 0, 60_000);
  await expect.poll(reads).toBe('function');
  // また投了して、もどる。2匹とも画面の中で話し、そのあと、音のファイルを開き直し続けない（もどった画面がカクついたことがある）
  await p.locator('#resign').tap();
  await p.getByRole('button', { name: '投了する' }).tap();
  await p.locator('#result-next').waitFor({ timeout: 30_000 });
  await p.waitForTimeout(350);
  await p.locator('#result-next').tap();
  await expect.poll(() => p.evaluate(() => fc.talk.open && !fc.stage.rig.moving), { timeout: 60_000 }).toBe(true);
  const inside = await p.evaluate(() => ['frank', 'andrea'].map((id) => fc.stage.actor(id).headPosition().project(fc.stage.rig.cam)).map((v) => Math.max(Math.abs(v.x), Math.abs(v.y))));
  for (const v of inside) expect(v).toBeLessThan(0.95);
  await talkOut(p);
  await expect.poll(() => sounds(p)).toEqual(['fire']);
  expect(await tunes(p)).toEqual([]);
  const opened = await p.evaluate(async () => {
    const P = BaseAudioContext.prototype, was = P.decodeAudioData;
    let n = 0;
    P.decodeAudioData = function (this: BaseAudioContext, ...a: Parameters<typeof was>) { return n++, was.apply(this, a); } as typeof was;
    await new Promise((r) => setTimeout(r, 2500));
    P.decodeAudioData = was;
    return n;
  });
  expect(opened).toBe(0);
});

test('勝つと、結果の札は出ずに旅のおわりへ。よろこぶのはフランクだけ。列車と名前を飛ばすと、つぎの朝の庭', async ({ game: p }) => {
  test.setTimeout(360_000);
  await jump(p, 'milano-mate');
  await myTurn(p, 6, 60_000);
  await play(p, 'h5', 'f7');
  await p.locator('#fine-skip').waitFor({ timeout: 60_000 });
  await expect(p.locator('.result')).toHaveCount(0);
  expect(await done(p, 'duel')).toBe(true);
  await poll(p, async () => (await p.locator('.milano-carta.bianca').count()) > 0, 120_000);
  expect(await soli(p)).toEqual([]);
  await p.locator('#fine-skip').tap();
  await p.locator('#titoli').waitFor({ timeout: 60_000 });
  await expect(p.locator('#titoli')).toContainText('旅をしたひと');
  await p.locator('#titoli-skip').tap({ timeout: 30_000 });
  // 朝の庭。兄の申し込みに答えるまでは、歩きはじめない
  await poll(p, async () => (await p.locator('.choice').count()) === 3, 90_000);
  expect(await area(p)).toBe('garden');
  await p.locator('.choice', { hasText: 'またあとで' }).tap();
  await poll(p, async () => (await mode(p)) === 'walk' && (await area(p)) === 'garden', 90_000);
  await talkOut(p);
  expect(await p.evaluate(() => [fc.save.data.step, fc.save.data.flags.home])).toEqual(['final', 1]);
  await expect.poll(() => p.evaluate(() => fc.save.data.city ?? 'roma')).toBe('roma');
});

test('旅のおわりのとちゅうで閉じても、つづきは絵の前から。話しかければ、また見られる', async ({ game: p }) => {
  test.setTimeout(200_000);
  await open(p, begin(ALL, { place: { x: 118.6, z: -127, yaw: 2.4 } }));
  await p.locator('#action', { hasText: '話す' }).tap({ timeout: 30_000 });
  await poll(p, async () => (await p.locator('#fine-skip').count()) > 0);
});

test('運河の夏のラジオは、盤のそばでも聞ける。聞くと手帳に書かれる', async ({ game: p }) => {
  test.setTimeout(120_000);
  await open(p, begin(['ball'], { place: { x: 47.2, z: -4.3, yaw: 3.1 } }));
  await p.locator('#action', { hasText: '聞く' }).tap({ timeout: 20_000 });
  await poll(p, () => p.evaluate(() => !!fc.save.data.trips.milano.flags.radio));
});
