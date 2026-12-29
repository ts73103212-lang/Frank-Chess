import { beforeAll, describe, expect, it } from 'vitest';
import { loadLine, toUci } from '../../../src/chess/engine/board';
import { BOOK_FULL, BOOK_SIMPLE, bookMoves, prepareBook } from '../../../src/chess/engine/book';
import { Game, START_FEN } from '../../../src/chess/rules';

const sans = (line: string): string[] => line.trim().split(/\s+/);

beforeAll(() => {
  prepareBook('simple');
  prepareBook('full');
});

describe('定跡', () => {
  it.each([['simple', BOOK_SIMPLE], ['full', BOOK_FULL]] as const)('%s のすべての手順が、正式なルールで指せて表記も正しい', (_, book) => {
    for (const line of book) {
      const game = new Game();
      for (const san of sans(line)) {
        const move = game.legalMoves().find((m) => m.san === san);
        expect(move, `${line} の ${san}`).toBeDefined();
        game.move(move!);
      }
    }
  });

  it('同じ手順の重複がない', () => {
    expect(new Set(BOOK_FULL).size).toBe(BOOK_FULL.length);
  });

  it('full は simple より広く、主な序盤をそろえている', () => {
    expect(BOOK_FULL.length).toBeGreaterThanOrEqual(60);
    expect(BOOK_FULL.length).toBeGreaterThan(BOOK_SIMPLE.length);
    loadLine(START_FEN, []);
    const first = (kind: 'simple' | 'full'): string[] => bookMoves(kind).map((b) => toUci(b.move)).sort();
    expect(first('simple')).toEqual(expect.arrayContaining(['e2e4', 'd2d4']));
    expect(first('full')).toEqual(expect.arrayContaining(['e2e4', 'd2d4', 'c2c4', 'g1f3']));
    loadLine(START_FEN, ['e2e4']);
    expect(first('full')).toEqual(expect.arrayContaining(['e7e5', 'c7c5', 'e7e6', 'c7c6']));
  });

  it('手順が違っても同じ局面なら続きが出る', () => {
    loadLine(START_FEN, ['g1f3', 'd7d5', 'd2d4', 'g8f6', 'c2c4']);
    expect(bookMoves('full').length).toBeGreaterThan(0);
  });

  it('定跡にない局面では何も返さない', () => {
    loadLine(START_FEN, ['a2a4', 'h7h5']);
    expect(bookMoves('full')).toEqual([]);
  });
});
