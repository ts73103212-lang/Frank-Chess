import type { Page } from '@playwright/test';
import { mating } from '../../src/chess/mate';
import { Game } from '../../src/chess/rules';
import { LESSONS, shortest, type CollectStep } from '../../src/data/lessons';
import { PUZZLES, puzzleLesson } from '../../src/data/puzzles';
import { booted, BY_TITO, catGame, expect, mode, moves, myTurn, pick, play, seed, talkOut, tapUntil, test } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

const onWalk = (p: Page): Promise<unknown> => p.waitForFunction(() => fc.mode?.name === 'walk' && !document.querySelector('.veil.on'), null, { timeout: 20_000 });
const reopen = async (p: Page): Promise<void> => {
  await p.reload();
  await booted(p);
  await p.locator('#continue').tap();
};
/** 言葉の切れ目の見えない印をのぞいた、めあての文 */
const goal = (p: Page): Promise<string> => p.evaluate(() => (document.querySelector('.goal')?.textContent ?? '').replace(/[\u200b\u2060]/g, ''));
const name = (sq: number): string => 'abcdefgh'[sq & 7] + ((sq >> 3) + 1);

test('はじめから: 導入 → 庭を歩く → 兄に話す → 入門 → とばして街へ。どこで閉じても続きから', async ({ game: p }) => {
  test.setTimeout(240_000);
  await p.waitForTimeout(350);
  await p.locator('#new-game').tap();
  await p.locator('.choice', { hasText: 'はじめて' }).waitFor();
  await p.waitForTimeout(350);
  await p.locator('.choice', { hasText: 'はじめて' }).tap();
  // 強さは、あとから設定で変えられると、はじめに知らせる
  await expect.poll(() => p.evaluate(() => (document.querySelector('.talk-text')?.textContent ?? '').replace(/[\u200b\u2060]/g, ''))).toContain('「設定」で変えられます');
  for (let i = 0; i < 20 && !(await p.locator('.nar-skip').count()); i++) {
    await p.touchscreen.tap(195, 700);
    await p.waitForTimeout(300);
  }
  await p.locator('.nar-skip').tap();
  await p.locator('.talk-text').waitFor({ timeout: 20_000 });
  await tapUntil(p, 'walk');
  expect(await p.evaluate(() => [fc.save.data.exp, fc.save.data.step])).toEqual(['new', 'meet']);
  expect(await p.evaluate(() => fc.save.data.prefs.story)).toBe('easy');

  // 庭で閉じる → 庭から
  await reopen(p);
  await onWalk(p);
  await p.waitForTimeout(700);

  // 兄の姿を押して、そばまで歩く
  for (let i = 0; i < 30 && (await mode(p)) === 'walk' && !(await p.evaluate(() => fc.talk.open)); i++) {
    const at = await p.evaluate(() => {
      const f = fc.stage.frank.root.position, v = fc.stage.daniele.root.position.clone(), d = Math.hypot(v.x - f.x, v.z - f.z);
      if (d > 3.2) v.lerpVectors(f, v, 3 / d);
      v.y = d > 3.2 ? 0 : 0.5;
      v.project(fc.stage.rig.cam);
      return [((v.x + 1) / 2) * fc.gfx.width, ((1 - v.y) / 2) * fc.gfx.height];
    });
    await p.touchscreen.tap(Math.max(6, Math.min(384, at[0])), Math.max(90, Math.min(760, at[1])));
    await p.waitForTimeout(700);
    if (await p.locator('#action').count()) await p.locator('#action').tap({ timeout: 2000 }).catch(() => undefined);
  }
  await tapUntil(p, 'lesson');
  await p.waitForFunction(() => fc.mode.table?.enabled, null, { timeout: 20_000 });
  expect(await p.evaluate(() => fc.save.data.step)).toBe('lesson');

  // 入門の途中で閉じる → 入門から
  await reopen(p);
  await p.waitForFunction(() => fc.mode?.name === 'lesson' && fc.mode.table?.enabled, null, { timeout: 25_000 });
  await p.locator('#lesson-skip').tap();
  await p.waitForFunction(() => fc.mode?.name !== 'lesson', null, { timeout: 15_000 });
  // ボールの誘いで閉じても、庭で兄が待っている
  await p.waitForFunction(() => fc.save.data.step === 'ball', null, { timeout: 10_000 });
  await reopen(p);
  await onWalk(p);
  expect(await goal(p)).toContain('兄とボール');
  await p.waitForTimeout(700);
  await p.locator('#action').tap();
  await pick(p, 'はやく街へ');
  // 兄は城へ。フランクは街へ出て、金の足あとを追う
  await talkOut(p);
  expect(await p.evaluate(() => [fc.save.data.step, fc.save.data.flags.marks ?? 0])).toEqual(['town', 0]);
  await reopen(p);
  await onWalk(p);
  expect(await goal(p)).toContain('カフェ');
});

test('兄とのリフティング → 城の話 → 街へ。遊び終わると、足あと集めが始まる', async ({ game: p }) => {
  test.setTimeout(150_000);
  await seed(p, { started: true, exp: 'rules', step: 'meet', place: { x: 3.9, z: -2.2, yaw: 1.2 } });
  await p.locator('#continue').tap();
  await onWalk(p);
  await p.evaluate(() => { fc.save.data.settings.fur = 'high'; fc.applySettings(); });
  await p.waitForTimeout(700);
  // 毛を「きれい」にしても、毛の層は、歩いている間だけ描く。顔が大きく映る会話と、2匹で動きまわるリフティングでは描かない
  const fur = () => p.evaluate(() => [fc.stage.frank, fc.stage.daniele].map((d) => d.fur.layers));
  for (const n of await fur()) expect(n).toBeGreaterThan(0);
  await p.locator('#action').tap();
  await p.locator('.talk-text').waitFor({ timeout: 15_000 });
  await expect.poll(fur).toEqual([0, 0]);
  await pick(p, 'リフティング');
  await tapUntil(p, 'lift');
  await expect.poll(fur).toEqual([0, 0]);
  expect(await p.evaluate(() => [fc.save.data.step, fc.mode.match.score.player, fc.mode.match.score.rival])).toEqual(['ball', 0, 0]);
  // 試合そのものは lifting.spec.ts で確かめる。ここでは、終わったあとの続き
  await p.evaluate(() => fc.mode.o.onEnd({ win: true, me: 3, foe: 1, rally: 8, perfect: 3, specials: 0, sec: 40, offset: null }));
  await p.locator('#result-next').waitFor();
  await p.waitForTimeout(350);
  await p.locator('#result-next').tap();
  await talkOut(p);
  expect(await p.evaluate(() => [fc.save.data.step, fc.save.data.flags.lifted, fc.stage.daniele.root.visible])).toEqual(['town', 1, false]);
  await expect.poll(async () => (await fur())[0]).toBeGreaterThan(0);
  expect(await goal(p)).toContain('カフェ');
});

/** 練習を、画面のタップだけで最後まで解く */
async function solve(p: Page, want: string[]): Promise<void> {
  await p.waitForFunction(() => fc.mode?.name === 'lesson', null, { timeout: 15_000 });
  const next = p.locator('.coach .btn.orange');
  // 指せるようになるか、「つぎへ」が出るまで。混んだ機械では、駒が着くまでの時間がのびる
  const ready = (): Promise<unknown> => p.waitForFunction(() => fc.mode?.name !== 'lesson' || document.querySelector('.coach .btn.orange') || (fc.mode.table?.enabled && !fc.stage.rig.moving), null, { timeout: 25_000 });
  for (let guard = 0; guard < 70; guard++) {
    await ready();
    if ((await mode(p)) !== 'lesson') break;
    const s = await p.evaluate(() => {
      const m = fc.mode, st = m.state;
      return { id: m.o.lessons[m.at].id, step: m.step, at: st.at, cheese: st.cheese, foes: st.foes, found: [...st.found], legal: st.game?.legalMoves().map((x: { uci: string; captured?: string; piece: string }) => [x.uci, x.captured ? 'capture' : x.piece === 'k' ? 'move' : 'block']) ?? [],
        // 2手・3手の問題で、相手の返事のあとの局面
        mid: st.mid as string | null, left: st.left as number };
    });
    const step = [...LESSONS, ...PUZZLES.map(puzzleLesson)].find((l) => l.id === s.id)!.steps[s.step];
    let uci: string;
    if (step.kind === 'collect') uci = name(s.at) + name(shortest(step as CollectStep, s.at, s.cheese, s.foes)![0]);
    else if (step.goal.type === 'escape') uci = s.legal.find((x: string[]) => !s.found.includes(x[1]))![0];
    else uci = s.mid ? mating(new Game(s.mid), s.left)[0] : step.hint;
    await play(p, uci.slice(0, 2), uci.slice(2, 4));
    if (uci.length === 5) {
      await p.waitForTimeout(400);
      await p.locator('.promo button', { hasText: { q: 'クイーン', r: 'ルーク', b: 'ビショップ', n: 'ナイト' }[uci[4]] }).tap();
    }
    await p.waitForTimeout(400);
    await ready();
    if (await next.count()) {
      await p.waitForTimeout(300);
      const last = (await next.first().textContent())!.includes('できた');
      await next.first().tap();
      await p.waitForTimeout(250);
      if (last) break;
    }
  }
  await expect.poll(() => p.evaluate(() => Object.keys(fc.save.data.lessons))).toEqual(expect.arrayContaining(want));
}

test('入門8つを、画面のタップだけで最後まで解ける', async ({ game: p }) => {
  test.setTimeout(200_000);
  await seed(p, { started: true, exp: 'new', step: 'lesson' });
  await p.locator('#continue').tap();
  await solve(p, LESSONS.filter((l) => l.group === 'basic').map((l) => l.id));
  await pick(p, 'はやく街へ');
  await talkOut(p);
  expect(await p.evaluate(() => fc.save.data.step)).toBe('town');
});

for (const l of LESSONS.filter((x) => x.group === 'special'))
  test(`特別なルール「${l.name}」を、チェス教室から解ける`, async ({ game: p }) => {
    await p.waitForTimeout(350);
    await p.locator('.tile', { hasText: '教室' }).tap();
    await p.waitForTimeout(350);
    await p.locator('.sheet button', { hasText: l.name }).first().tap();
    await solve(p, [l.id]);
    await p.waitForFunction(() => fc.mode?.name === 'title', null, { timeout: 15_000 });
  });

test('詰めチェス: 街で解いた問題だけが「対局」にたまる。まちがえても、3手の問題でも、続けて解ける', async ({ game: p }) => {
  test.setTimeout(240_000);
  const shelf = async () => {
    await p.waitForTimeout(350);
    await p.locator('.tile', { hasText: '対局' }).tap();
    await p.waitForTimeout(350);
    await p.locator('.tabs button', { hasText: '詰めチェス' }).tap();
  };
  await seed(p, { started: true, exp: 'rules', step: 'town', flags: { marks: 3 }, lessons: { 'roma-1': 1 }, place: { x: 0, z: 0, yaw: 0 } });
  await shelf();
  await expect(p.locator('button.lesson')).toHaveCount(1);
  await expect(p.locator('.lesson.off')).toHaveCount(2);
  await expect(p.locator('.shelf-count')).toHaveText(`1 / ${PUZZLES.length}問`);

  // 旅の先で、もう少し解いたところ。街ごとに、解いた問題だけが押せる
  await seed(p, { started: true, exp: 'rules', step: 'done', visited: ['roma', 'bari', 'milano'], flags: { ticket: 1 }, lessons: Object.fromEntries(['roma-1', 'bari-1', 'bari-2', 'bari-3', 'milano-5', 'milano-6'].map((k) => [k, 1])) });
  await shelf();
  await expect(p.locator('button.lesson')).toHaveCount(6);
  await p.locator('.lesson', { hasText: 'とびこむクイーン' }).tap();
  // まちがえると、同じ問題にもどり、言葉が変わる
  await p.waitForFunction(() => fc.mode?.name === 'lesson' && fc.mode.table?.enabled && !fc.stage.rig.moving, null, { timeout: 25_000 });
  await play(p, 'd3', 'd8');
  await expect(p.locator('.coach')).toContainText('両方ともとどくマス');
  await solve(p, ['bari-1', 'bari-2', 'bari-3']);
  // 終わると棚へもどる
  await expect(p.locator('.lesson .mk.ok')).toHaveCount(6, { timeout: 15_000 });
  await p.locator('.lesson', { hasText: 'リーノの追いかけっこ' }).tap();
  await solve(p, ['milano-5', 'milano-6']);
  await expect(p.locator('.shelf-count')).toHaveText(`6 / ${PUZZLES.length}問`, { timeout: 15_000 });
});

test('中断: メニューから抜けても、対局は指した手まで残る', async ({ game: p }) => {
  await seed(p, { started: true, exp: 'rules', step: 'town', flags: { marks: 3, tito: 1 }, place: BY_TITO, game: catGame('e2e4 e7e5') });
  await p.locator('#continue').tap();
  await myTurn(p);
  await play(p, 'g1', 'f3');
  await myTurn(p, 4);
  const at = await moves(p);
  await p.locator('#match-menu').tap();
  await p.waitForTimeout(400);
  await p.locator('.sheet .btn', { hasText: '中断してもどる' }).tap();
  await p.waitForFunction(() => fc.mode?.name !== 'match', null, { timeout: 15_000 });
  expect(await p.evaluate(() => fc.save.data.game.moves.join(' '))).toBe(at);
});
