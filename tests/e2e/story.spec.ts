import type { Page } from '@playwright/test';
import { LESSONS, shortest, type CollectStep } from '../../src/data/lessons';
import { PUZZLES, puzzleLesson } from '../../src/data/puzzles';
import { booted, expect, mode, moves, myTurn, play, savedGame, seed, tapUntil, test } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

const NEAR_BROTHER = { x: 3, z: -2.6, yaw: 1.2 };
const onWalk = (p: Page): Promise<unknown> => p.waitForFunction(() => fc.mode?.name === 'walk' && !fc.turning, null, { timeout: 20_000 });
const reopen = async (p: Page): Promise<void> => {
  await p.reload();
  await booted(p);
  await p.locator('#continue').tap();
};
const name = (sq: number): string => 'abcdefgh'[sq & 7] + ((sq >> 3) + 1);

test('はじめから: 導入 → 庭を歩く → 兄に話す → 入門 → とばして街へ。どこで閉じても続きから', async ({ game: p }) => {
  test.setTimeout(240_000);
  await p.waitForTimeout(350);
  await p.locator('#new-game').tap();
  await p.locator('.choice', { hasText: 'はじめて' }).waitFor();
  await p.waitForTimeout(350);
  await p.locator('.choice', { hasText: 'はじめて' }).tap();
  await p.locator('.nar-skip').tap();
  await p.locator('.talk-text').waitFor({ timeout: 20_000 });
  await tapUntil(p, 'walk');
  expect(await p.evaluate(() => [fc.save.data.exp, fc.save.data.step])).toEqual(['new', 'meet']);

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
  // 兄は城へ。フランクは街へ出て、金の足あとを追う
  await tapUntil(p, 'walk');
  expect(await p.evaluate(() => [fc.save.data.step, fc.save.data.flags.marks ?? 0])).toEqual(['town', 0]);
  await reopen(p);
  await onWalk(p);
  expect(await p.evaluate(() => (document.querySelector('.goal')?.textContent ?? '').replace(/[\u200b\u2060]/g, ''))).toContain('カフェ');
});

test('一局の終わり → 切符 → 庭 → 兄とリフティング。結果の画面で閉じても、切符の場面から続く', async ({ game: p }) => {
  test.setTimeout(240_000);
  await seed(p, { started: true, exp: 'new', step: 'match', place: NEAR_BROTHER, game: savedGame('e2e4 e7e5 d1h5 b8c6 f1c4 g8f6', { teacher: true }) });
  await p.locator('#continue').tap();
  await myTurn(p);
  await play(p, 'h5', 'f7');
  await p.locator('#result-next').waitFor({ timeout: 20_000 });
  await expect(p.locator('.result .card')).toContainText('フランクの勝ち');
  expect(await p.evaluate(() => [fc.save.data.tally.daniele.win, fc.save.data.game])).toEqual([1, null]);

  await reopen(p);
  await p.locator('.talk-text').waitFor({ timeout: 20_000 });
  for (let i = 0; i < 40 && !(await p.locator('.tick.big').count()); i++) {
    await p.touchscreen.tap(195, 700);
    await p.waitForTimeout(230);
  }
  await expect(p.locator('.tick.big')).toBeVisible();
  await p.waitForTimeout(350);
  await p.locator('.endcard .btn').tap();
  await p.waitForTimeout(500);
  await tapUntil(p, 'walk');
  // 二重に数えない
  expect(await p.evaluate(() => [fc.save.data.tally.daniele.win, fc.save.data.flags.ticket, fc.save.data.step])).toEqual([1, 1, 'after']);

  await p.waitForTimeout(900);
  await p.locator('#action').tap();
  await tapUntil(p, 'lift');
  expect(await p.evaluate(() => [fc.mode.match.score.player, fc.mode.match.score.rival])).toEqual([0, 0]);
});

/** 練習を、画面のタップだけで最後まで解く */
async function solve(p: Page, want: string[]): Promise<void> {
  await p.waitForFunction(() => fc.mode?.name === 'lesson', null, { timeout: 15_000 });
  for (let guard = 0; guard < 70; guard++) {
    await p.waitForFunction(() => fc.mode?.name !== 'lesson' || (fc.mode.table?.enabled && !fc.stage.rig.moving), null, { timeout: 25_000 });
    if ((await mode(p)) !== 'lesson') break;
    const s = await p.evaluate(() => {
      const m = fc.mode, st = m.state;
      return { id: m.o.lessons[m.at].id, step: m.step, at: st.at, cheese: st.cheese, foes: st.foes, found: [...st.found], legal: st.game?.legalMoves().map((x: { uci: string; captured?: string; piece: string }) => [x.uci, x.captured ? 'capture' : x.piece === 'k' ? 'move' : 'block']) ?? [],
        // 2手の問題で、相手の返事のあとにさがす手
        last: st.mid ? st.game.legalMoves().find((x: { mate: boolean }) => x.mate).uci : null };
    });
    const step = [...LESSONS, ...PUZZLES.map(puzzleLesson)].find((l) => l.id === s.id)!.steps[s.step];
    let uci: string;
    if (step.kind === 'collect') uci = name(s.at) + name(shortest(step as CollectStep, s.at, s.cheese, s.foes)![0]);
    else if (step.goal.type === 'escape') uci = s.legal.find((x: string[]) => !s.found.includes(x[1]))![0];
    else uci = s.last ?? step.hint;
    await play(p, uci.slice(0, 2), uci.slice(2, 4));
    if (uci.length === 5) {
      await p.waitForTimeout(400);
      await p.locator('.promo button', { hasText: { q: 'クイーン', r: 'ルーク', b: 'ビショップ', n: 'ナイト' }[uci[4]] }).tap();
    }
    await p.waitForTimeout(650);
    const next = p.locator('.coach .btn.orange');
    if (await next.count()) {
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
  await tapUntil(p, 'walk');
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

test('詰めチェス: 街の3問を続けて解け、2手の問題は相手の返事のあとに続く', async ({ game: p }) => {
  await p.waitForTimeout(350);
  await p.locator('.tile', { hasText: '教室' }).tap();
  await p.waitForTimeout(350);
  await p.locator('.tabs button', { hasText: '詰めチェス' }).tap();
  await expect(p.locator('.lesson')).toHaveCount(PUZZLES.length);
  await p.locator('.lesson', { hasText: 'とびこむクイーン' }).tap();
  // まちがえると、同じ問題にもどり、言葉が変わる
  await p.waitForFunction(() => fc.mode?.name === 'lesson' && fc.mode.table?.enabled && !fc.stage.rig.moving, null, { timeout: 25_000 });
  await play(p, 'd3', 'd8');
  await expect(p.locator('.coach')).toContainText('両方ともとどくマス');
  await solve(p, ['bari-1', 'bari-2', 'bari-3']);
  // 教室へもどると、詰めチェスの一覧が開き、解いた印がつく
  await expect(p.locator('.lesson .mk.ok')).toHaveCount(3, { timeout: 15_000 });
});

test('中断: メニューから抜けても、対局は指した手まで残る', async ({ game: p }) => {
  await seed(p, { started: true, exp: 'rules', step: 'match', game: savedGame('e2e4 e7e5') });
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
