import { describe, expect, it } from 'vitest';
import { mating, stubborn } from '../../../src/chess/mate';
import { Game } from '../../../src/chess/rules';
import { CITIES } from '../../../src/data/cities';
import { LESSONS } from '../../../src/data/lessons';
import { PUZZLES, PUZZLE_TOWNS, puzzleLesson, puzzlesOf } from '../../../src/data/puzzles';

/** 確かめのための、いちばん素朴な数え方。src/chess/mate.ts とは別に書いてある */
const forced = (g: Game, n: number): string[] => g.legalMoves().filter((m) => {
  if (m.mate) return true;
  if (n === 1) return false;
  g.move(m);
  const ok = !g.status().over && g.legalMoves().every((r) => {
    g.move(r);
    const yes = !g.status().over && forced(g, n - 1).length > 0;
    g.undo();
    return yes;
  });
  g.undo();
  return ok;
}).map((m) => m.uci);

describe('詰めチェス', () => {
  it.each(PUZZLES)('$id は白の番で、答えがちょうど1つ', (p) => {
    const g = new Game(p.fen);
    expect(g.turn).toBe('w');
    expect(g.status().over).toBe(false);
    if (p.in > 1) expect(forced(g, p.in - 1)).toEqual([]); // もっと短く終わってしまわない
    expect(forced(g, p.in)).toEqual([p.hint]);
    expect(mating(g, p.in)).toEqual([p.hint]);
    expect(g.fen()).toBe(p.fen);
  });

  it.each(PUZZLES.filter((p) => p.in > 1))('$id は、どう返されても、決めた手数で解ける', (p) => {
    const g = new Game(p.fen);
    g.move(p.hint);
    for (const r of stubborn(g, p.in - 1)) {
      g.move(r);
      expect(mating(g, p.in - 1).length, r).toBeGreaterThan(0);
      g.undo();
    }
  });

  it.each(PUZZLES)('$id の言葉は、指せる手についていて、答えの手にはついていない', (p) => {
    const uci = new Game(p.fen).legalMoves().map((m) => m.uci);
    for (const k of Object.keys(p.wrong)) if (k !== '*') expect(uci).toContain(k);
    expect(p.wrong[p.hint]).toBeUndefined();
    expect(p.wrong['*']).toBeTruthy();
    expect(p.mid ?? []).toHaveLength(p.in - 1);
    for (const t of [p.text, p.done, ...(p.mid ?? []), ...Object.values(p.wrong)]) {
      expect(t.split('\n').length).toBeLessThanOrEqual(2);
      for (const line of t.split('\n')) expect(line.length).toBeLessThanOrEqual(26);
    }
  });

  it('街ごとに3問、ミラノだけは友だち6匹からの6問。1手から3手へ、だんだん進む', () => {
    expect(PUZZLE_TOWNS.map((t) => t.id)).toEqual(CITIES.map((c) => c.id));
    expect(PUZZLES.map((p) => p.town)).toEqual(PUZZLE_TOWNS.flatMap((t) => Array(t.id === 'milano' ? 6 : 3).fill(t.id)));
    for (const t of PUZZLE_TOWNS) {
      const n = puzzlesOf(t.id).map((p) => p.in);
      expect(n).toEqual([...n].sort());
    }
    // 第5章までは1〜2手、第6・7章は2〜3手
    expect(PUZZLES.slice(0, 9).filter((p) => p.in === 2)).toHaveLength(2);
    expect(PUZZLES.slice(9, 18).filter((p) => p.in === 2)).toHaveLength(7);
    expect(PUZZLES.slice(0, 18).every((p) => p.in < 3)).toBe(true);
    expect(PUZZLES.slice(18).map((p) => p.in)).toEqual([2, 2, 3, 2, 2, 2, 3, 3, 3]);
  });

  it('入門とあわせて、記録の名前が重ならない', () => {
    const ids = [...LESSONS, ...PUZZLES.map(puzzleLesson)].map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
