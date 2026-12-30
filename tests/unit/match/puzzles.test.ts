import { describe, expect, it } from 'vitest';
import { Game } from '../../../src/chess/rules';
import { CITIES } from '../../../src/data/cities';
import { LESSONS } from '../../../src/data/lessons';
import { PUZZLES, PUZZLE_TOWNS, puzzleLesson, puzzlesOf } from '../../../src/data/puzzles';

const mates = (g: Game): string[] => g.legalMoves().filter((m) => m.mate).map((m) => m.uci);
/** どう返事をされても、次の一手でメイトにできる手 */
const inTwo = (fen: string): string[] => {
  const g = new Game(fen);
  return g.legalMoves().filter((m) => {
    g.move(m);
    const ok = !g.status().over && g.legalMoves().every((r) => {
      g.move(r);
      const yes = !g.status().over && mates(g).length > 0;
      g.undo();
      return yes;
    });
    g.undo();
    return ok;
  }).map((m) => m.uci);
};

describe('詰めチェス', () => {
  it.each(PUZZLES)('$id は白の番で、答えがちょうど1つ', (p) => {
    const g = new Game(p.fen);
    expect(g.turn).toBe('w');
    expect(g.status().over).toBe(false);
    if (p.in === 1) expect(mates(g)).toEqual([p.hint]);
    else {
      expect(mates(g)).toEqual([]); // 1手で終わってしまわない
      expect(inTwo(p.fen)).toEqual([p.hint]);
    }
  });

  it.each(PUZZLES)('$id の言葉は、指せる手についていて、答えの手にはついていない', (p) => {
    const uci = new Game(p.fen).legalMoves().map((m) => m.uci);
    for (const k of Object.keys(p.wrong)) if (k !== '*') expect(uci).toContain(k);
    expect(p.wrong[p.hint]).toBeUndefined();
    expect(p.wrong['*']).toBeTruthy();
    expect(!!p.mid).toBe(p.in === 2);
    for (const t of [p.text, p.done, p.mid ?? '', ...Object.values(p.wrong)]) {
      expect(t.split('\n').length).toBeLessThanOrEqual(2);
      for (const line of t.split('\n')) expect(line.length).toBeLessThanOrEqual(26);
    }
  });

  it('第0章から第5章まで、街ごとに3問。1手から2手へ、だんだん進む', () => {
    expect(PUZZLE_TOWNS.map((t) => t.id)).toEqual(CITIES.slice(0, 6).map((c) => c.id));
    expect(PUZZLES.map((p) => p.town)).toEqual(PUZZLE_TOWNS.flatMap((t) => [t.id, t.id, t.id]));
    for (const t of PUZZLE_TOWNS) {
      const n = puzzlesOf(t.id).map((p) => p.in);
      expect(n).toEqual([...n].sort());
    }
    expect(PUZZLES.slice(0, 9).filter((p) => p.in === 2)).toHaveLength(2);
    expect(PUZZLES.slice(9).filter((p) => p.in === 2)).toHaveLength(7);
  });

  it('入門とあわせて、記録の名前が重ならない', () => {
    const ids = [...LESSONS, ...PUZZLES.map(puzzleLesson)].map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
