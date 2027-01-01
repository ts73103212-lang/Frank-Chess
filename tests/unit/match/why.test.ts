import { describe, expect, it } from 'vitest';
import { Game, parseSquare as sq, squareName as name } from '../../../src/chess/rules';
import { barredMoves, whyNot } from '../../../src/match/why';

const no = (fen: string, from: string) => barredMoves(new Game(fen), sq(from));
const list = (fen: string, from: string) => no(fen, from).map((b) => `${name(b.to)}<${b.by.map(name).join('+')}`).sort();
const text = (fen: string, from: string, to: string) => {
  const g = new Game(fen), b = barredMoves(g, sq(from)).find((x) => x.to === sq(to));
  return b ? whyNot(g, sq(from), b) : null;
};

const BISHOP = '4k3/8/8/2b5/8/8/8/4K2R w - - 0 1', PIN = '4r1k1/8/8/8/8/8/4R3/4K3 w - - 0 1', GUARD = '6k1/8/8/8/7b/8/4Kr2/8 w - - 0 1';

describe('動けるはずなのに、行けないマス', () => {
  it('キングのまわりで、相手がねらっているマスと、ねらっている駒が分かる', () => {
    expect(list(BISHOP, 'e1')).toEqual(['f2<c5']);
    expect(whyNot(new Game(BISHOP), sq('e1'), no(BISHOP, 'e1')[0])).toEqual({
      text: '相手のビショップが、ねらっている。\nキングが取られるから、行けないよ', arrow: { from: sq('c5'), to: sq('f2'), tone: 'warn' },
    });
  });
  it('動くとキングが取られる駒は、行ける所（たて）と、行けない所（よこ）に分かれる', () => {
    expect(list(PIN, 'e2')).toEqual(['a2<e8', 'b2<e8', 'c2<e8', 'd2<e8', 'f2<e8', 'g2<e8', 'h2<e8']);
    expect(new Game(PIN).legalMoves(sq('e2')).map((m) => name(m.to)).sort()).toEqual(['e3', 'e4', 'e5', 'e6', 'e7', 'e8']);
    expect(text(PIN, 'e2', 'a2')).toEqual({ text: 'この駒がどくと、\nキングがルークに取られてしまうよ', arrow: { from: sq('e8'), to: sq('e1'), tone: 'warn' } });
  });
  it('守られている駒は、キングでは取れない。守っている駒を教える', () => {
    expect(text(GUARD, 'e2', 'f2')).toEqual({ text: 'そのルークは、ビショップが守っている。\nキングでは、取れないよ', arrow: { from: sq('h4'), to: sq('f2'), tone: 'warn' } });
  });
  it('チェックされている間、キングのほかの駒には印を出さない。押したら、先に助けることを伝える', () => {
    const fen = '4r1k1/8/8/8/8/8/3Q4/4K3 w - - 0 1', b = no(fen, 'd2');
    expect(b.length).toBeGreaterThan(10);
    expect(b.some((x) => x.mark)).toBe(false);
    expect(no(fen, 'e1').map((x) => [name(x.to), x.mark])).toEqual([['e2', true]]);
    expect(text(fen, 'd2', 'a2')).toEqual({ text: 'いまは、チェックされている。\n先に、キングを助けよう', arrow: { from: sq('e8'), to: sq('e1'), tone: 'warn' } });
  });
  it('行けるマスとは重ならない。味方のいるマスと、終わった対局には、何も出ない', () => {
    for (const fen of [BISHOP, PIN, GUARD, undefined]) {
      const g = new Game(fen);
      for (let s = 0; s < 64; s++) {
        const ok = new Set(g.legalMoves(s).map((m) => m.to));
        for (const b of barredMoves(g, s)) {
          expect(ok.has(b.to)).toBe(false);
          expect(g.pieceAt(b.to)?.color).not.toBe(g.turn);
          expect(b.by.length).toBeGreaterThan(0);
        }
      }
    }
    expect(no('7k/5KQ1/8/8/8/8/8/8 b - - 0 1', 'h8')).toEqual([]);
  });
  it('昇格のマスも、1つだけ数える', () => {
    expect(list('k3r3/4P3/8/8/8/8/8/4K3 w - - 0 1', 'e7')).toEqual([]);
    expect(list('3r2k1/K3P2r/8/8/8/8/8/8 w - - 0 1', 'e7')).toEqual(['d8<h7', 'e8<h7']);
  });
});
