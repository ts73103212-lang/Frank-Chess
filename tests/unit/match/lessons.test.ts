import { describe, expect, it } from 'vitest';
import { Game } from '../../../src/chess/rules';
import type { PieceType } from '../../../src/chess/types';
import { LESSONS, reach, shortest, type CollectStep, type PositionStep } from '../../../src/data/lessons';

const steps = LESSONS.flatMap((l) => l.steps.map((s, i) => ({ id: `${l.id}#${i + 1}`, s })));
const collect = steps.filter((x): x is { id: string; s: CollectStep } => x.s.kind === 'collect');
const pos = steps.filter((x): x is { id: string; s: PositionStep } => x.s.kind === 'position');

describe('チーズ集め', () => {
  it.each(collect)('$id は、書いてある手数で集め終わる', ({ s }) => {
    expect(shortest(s)).toHaveLength(s.par);
  });

  it('駒の動きは、正式なルールと一致する', () => {
    // d4 の駒。キングは道の外(b1, h7)に置き、味方 d6 と相手 f4 をはさんで比べる
    for (const p of ['r', 'b', 'q', 'n'] as PieceType[]) {
      const g = new Game(`8/7k/3P4/8/3${p.toUpperCase()}1p2/8/8/1K6 w - - 0 1`), cell = 27;
      const key = (l: { to: number; capture: boolean }[]) => l.map((m) => `${m.to}${m.capture ? 'x' : ''}`).sort();
      expect(key(reach(p, cell, [1, 43], [29]))).toEqual(key(g.legalMoves(cell).map((m) => ({ to: m.to, capture: !!m.captured }))));
    }
    const g = new Game('4k3/8/8/2p1p3/3P4/8/4P3/4K3 w - - 0 1');
    for (const cell of [27, 12]) expect(reach('p', cell, [12, 27], [34, 36]).map((m) => m.to).sort()).toEqual(g.legalMoves(cell).map((m) => m.to).sort());
  });
});

describe('局面の問題', () => {
  it.each(pos)('$id の手本は正解になり、間違いの説明は合法手についている', ({ id, s }) => {
    const g = new Game(s.fen);
    expect(g.status().over).toBe(false);
    const uci = g.legalMoves().map((m) => m.uci);
    expect(uci).toContain(s.hint);
    for (const k of Object.keys(s.wrong ?? {})) if (k !== '*') expect(uci).toContain(k);
    if (s.goal.type === 'mate') {
      const mates = g.legalMoves().filter((m) => m.mate).map((m) => m.uci);
      expect(mates).toContain(s.hint);
      if (id.startsWith('mate')) expect(mates).toEqual([s.hint]); // 入門の答えは一つ
    }
    if (s.goal.type === 'move') {
      for (const u of s.goal.ok) expect(uci).toContain(u);
      expect(s.goal.ok).toContain(s.hint);
    }
  });

  it('チェックの問題には、3通りの助け方がすべてある', () => {
    const s = pos.find((x) => x.id === 'check#1')!.s, g = new Game(s.fen);
    expect(g.inCheck()).toBe(true);
    const l = g.legalMoves();
    expect(l.some((m) => m.piece === 'k')).toBe(true);
    expect(l.some((m) => m.captured)).toBe(true);
    expect(l.some((m) => m.piece !== 'k' && !m.captured)).toBe(true);
  });

  it('ステイルメイトの説明がついた手は、本当にステイルメイト', () => {
    for (const [id, u] of [['mate#2', 'g2g6'], ['stalemate#1', 'g5g6']] as const) {
      const g = new Game(pos.find((x) => x.id === id)!.s.fen);
      g.move(u);
      expect(g.status()).toMatchObject({ over: true, winner: null, reason: 'stalemate' });
    }
  });
});
