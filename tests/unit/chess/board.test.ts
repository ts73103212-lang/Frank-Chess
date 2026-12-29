import { beforeAll, describe, expect, it } from 'vitest';
import * as B from '../../../src/chess/engine/board';
import { evaluate } from '../../../src/chess/engine/eval';
import { kpkWins } from '../../../src/chess/engine/kpk';
import { Game, START_FEN } from '../../../src/chess/rules';
import { mulberry32 } from './helpers';

const KIWIPETE = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
const STARTS = [
  START_FEN,
  KIWIPETE,
  '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
  'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
  'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
  '4k3/1p1p1p1p/8/P1P1P1P1/p1p1p1p1/8/1P1P1P1P/4K3 w - - 0 1',
  'n1n5/PPPk4/8/8/8/8/4Kppp/5N1N b - - 0 1',
];

/** でたらめな対局の局面を、手順つきで集める */
function randomGames(count: number, plies: number, seed: number): { start: string; moves: string[]; fen: string }[] {
  const random = mulberry32(seed);
  const out: { start: string; moves: string[]; fen: string }[] = [];
  for (let g = 0; g < count; g++) {
    const start = STARTS[g % STARTS.length];
    const game = new Game(start);
    for (let i = 0; i < plies && !game.status().over; i++) {
      out.push({ start, moves: game.uciMoves(), fen: game.fen() });
      const moves = game.legalMoves();
      game.move(moves[Math.floor(random() * moves.length)]);
    }
  }
  return out;
}

const internals = (): unknown => ({
  board: Array.from(B.board),
  st: Array.from(B.st),
  count: Array.from(B.count),
  // リストは有効な範囲だけを比べる
  list: Array.from(B.count, (n, code) => Array.from(B.list.subarray(code << 4, (code << 4) + n))),
});

describe('高速盤の perft', () => {
  it.each([
    ['初期配置', START_FEN, 5, 4865609],
    ['Kiwipete', KIWIPETE, 4, 4085603],
    ['局面3', STARTS[2], 5, 674624],
    ['局面4', STARTS[3], 4, 422333],
    ['局面4(反転)', 'r2q1rk1/pP1p2pp/Q4n2/bbp1p3/Np6/1B3NBn/pPPP1PPP/R3K2R b KQ - 0 1', 4, 422333],
    ['局面5', STARTS[4], 4, 2103487],
    ['局面6', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', 4, 3894594],
    ['昇格だらけ', STARTS[6], 4, 182838],
  ])('%s', (_name, fen, depth, nodes) => {
    B.setFen(fen);
    expect(B.perftFast(depth)).toBe(nodes);
  });
});

describe('ルール実装との突き合わせ', () => {
  let samples: ReturnType<typeof randomGames>;
  beforeAll(() => {
    samples = randomGames(42, 120, 1);
  });

  it('同じ局面で同じ合法手を出す', () => {
    expect(samples.length).toBeGreaterThan(2000);
    for (const { start, moves, fen } of samples) {
      B.loadLine(start, moves);
      const fast = B.legalMoves().map(B.toUci).sort();
      const slow = new Game(fen).legalMoves().map((m) => m.uci).sort();
      // 駒不足などで終わった局面は、ルール側だけが空になる
      if (slow.length) expect(fast).toEqual(slow);
    }
  });

  it('王手の判定が一致し、指して戻すと完全に元どおり', () => {
    for (const { start, moves } of samples.filter((_, i) => i % 5 === 0)) {
      B.loadLine(start, moves);
      const before = internals();
      const game = Game.fromMoves(start, moves);
      for (const m of B.legalMoves()) {
        const expected = game.legalMoves().find((l) => l.uci === B.toUci(m));
        if (expected) expect(B.givesCheck(m)).toBe(expected.check);
        B.makeMove(m);
        expect(B.checkers() !== 0).toBe(B.inCheckNow());
        B.unmakeMove();
        expect(internals()).toEqual(before);
      }
    }
  });

  it('差分で更新したハッシュと位置点が、FENから作り直したものと同じ', () => {
    for (const { start, moves, fen } of samples) {
      B.loadLine(start, moves);
      const st = Array.from(B.st);
      const score = evaluate();
      B.setFen(fen);
      for (const field of [B.S_SIDE, B.S_CASTLE, B.S_EP, B.S_HALF, B.S_LO, B.S_HI, B.S_PLO, B.S_PHI, B.S_PSQ, B.S_PHASE]) {
        expect(B.st[field]).toBe(st[field]);
      }
      expect(evaluate()).toBe(score);
    }
  });

  it('別の局面の手を持ち込んでも、疑似合法の判定が正しい', () => {
    const random = mulberry32(5);
    const pool: number[] = [];
    for (const { fen } of samples.filter((_, i) => i % 9 === 0)) {
      B.setFen(fen);
      pool.push(...B.legalMoves());
    }
    for (const { fen } of samples.filter((_, i) => i % 7 === 0)) {
      B.setFen(fen);
      const own = new Set(B.legalMoves());
      const ck = B.checkers();
      for (let i = 0; i < 60; i++) {
        const m = pool[Math.floor(random() * pool.length)];
        expect(B.isPseudoLegal(m) && B.isLegal(m, ck)).toBe(own.has(m));
      }
    }
  });

  it('千日手の数え方が一致する', () => {
    const line = 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8'.split(' ');
    for (let n = 0; n <= line.length; n++) {
      B.loadLine(START_FEN, line.slice(0, n));
      expect(B.repetitions()).toBe(Game.fromMoves(undefined, line.slice(0, n)).repetitionCount());
    }
  });

  it('不正な手順は例外にする', () => {
    expect(() => B.loadLine(START_FEN, ['e2e4', 'e2e4'])).toThrow(/1手目/);
  });
});

describe('取り合いの損得', () => {
  /**
   * 1手ずつ実際に指して作り直す、遅いが単純なSEE。いつも一番安い駒で取り返す。
   * 同じ値段の駒が2つあるときはどちらで取るかで答えが変わりうるので、[最小, 最大] で返す。
   */
  function reference(target: number, onSquare: number): [number, number] {
    const side = B.st[B.S_SIDE];
    const end = B.genCaptures(0);
    let captures = Array.from(B.mv.subarray(0, end)).filter((m) => B.toOf(m) === target && B.promoOf(m) === 0 && B.flagOf(m) !== B.F_EP);
    const cheapest = Math.min(...captures.map(B.typeOf));
    captures = captures.filter((m) => B.typeOf(m) === cheapest);
    let lo = Infinity;
    let hi = -Infinity;
    for (const m of captures) {
      B.makeMove(m);
      if (cheapest !== B.KING || !B.isAttacked(target, side ^ 1)) {
        const [a, b] = reference(target, cheapest);
        lo = Math.min(lo, Math.max(0, B.SEE_VALUE[onSquare] - b));
        hi = Math.max(hi, Math.max(0, B.SEE_VALUE[onSquare] - a));
      }
      B.unmakeMove();
    }
    return lo === Infinity ? [0, 0] : [lo, hi];
  }

  it('1手ずつ指して確かめた答えと一致する', () => {
    let compared = 0;
    for (const { fen } of randomGames(28, 90, 11).filter((_, i) => i % 3 === 0)) {
      B.setFen(fen);
      for (const m of B.legalMoves()) {
        const to = B.toOf(m);
        // 昇格が絡む取り合いは、SEEでは駒の値段の変化まで追わない
        if (B.promoOf(m) !== 0 || B.flagOf(m) === B.F_EP || B.flagOf(m) === B.F_CASTLE || to >> 4 === 2 || to >> 4 === 9) continue;
        const won = B.capOf(m) ? B.SEE_VALUE[B.capOf(m)] : 0;
        B.makeMove(m);
        const [a, b] = reference(to, B.typeOf(m));
        B.unmakeMove();
        const value = B.see(m);
        const label = { fen, move: B.toUci(m), range: [won - b, won - a] };
        expect({ ...label, value, ok: value >= won - b && value <= won - a }).toEqual({ ...label, value, ok: true });
        for (const t of [-300, -100, 0, 1, 100, 250]) expect(B.seeAtLeast(m, t)).toBe(value >= t);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(5000);
  });

  it.each([
    ['ただの駒を取る', '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'd1d5', 325],
    ['守られた駒とルークの交換は損', '4k3/8/4p3/3n4/8/8/8/3RK3 w - - 0 1', 'd1d5', 325 - 500],
    ['後ろのルークも加勢する', '3rk3/8/8/3n4/8/8/3R4/3RK3 w - - 0 1', 'd2d5', 325],
    ['守られたマスへクイーンを置く', '4k3/8/4p3/8/8/8/8/3QK3 w - - 0 1', 'd1d5', -975],
    ['キングは守られた駒を取り返せない', '8/8/3k4/3r4/8/8/3R4/3RK3 w - - 0 1', 'd2d5', 500],
  ])('%s', (_name, fen, move, value) => {
    B.setFen(fen);
    expect(B.see(B.fromUci(move))).toBe(value);
  });
});

describe('評価', () => {
  const flip = (fen: string): string => {
    const [rows, turn, castling, , half, full] = fen.split(' ');
    const swap = (t: string): string => t.replace(/[a-z]/gi, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
    const rights = castling === '-' ? '-' : swap(castling).split('').sort().join('');
    return `${swap(rows.split('/').reverse().join('/'))} ${turn === 'w' ? 'b' : 'w'} ${rights} - ${half} ${full}`;
  };

  it('白黒を入れ替えても同じ点（手番側から見て）', () => {
    for (const { fen } of randomGames(35, 140, 3)) {
      B.setFen(fen);
      const a = evaluate();
      B.setFen(flip(fen));
      expect({ fen, v: evaluate() }).toEqual({ fen, v: a });
    }
  });

  it('決着のつかない駒割りはほぼ0、勝てる駒割りは大きい', () => {
    const value = (fen: string): number => {
      B.setFen(fen);
      return evaluate();
    };
    expect(Math.abs(value('4k3/8/8/8/8/8/8/2B1K3 w - - 0 1'))).toBeLessThan(120);
    expect(Math.abs(value('4k3/8/8/8/8/8/8/1NN1K3 w - - 0 1'))).toBeLessThan(120);
    expect(value('4k3/8/8/8/8/8/8/R3K3 w - - 0 1')).toBeGreaterThan(900);
    expect(value('4k3/8/8/8/8/8/8/2BBK3 w - - 0 1')).toBeGreaterThan(900);
    expect(value('4k3/8/8/8/8/8/8/1NB1K3 w - - 0 1')).toBeGreaterThan(900);
    // 端のポーン+逆色ビショップ: 隅のキングを追い出せない
    expect(Math.abs(value('k7/8/8/P7/8/8/3B4/4K3 w - - 0 1'))).toBeLessThan(120);
  });

  it('キング+ポーン対キングの表が、知られた総数と一致する', () => {
    let wins = 0;
    for (let k = 0; k < 64; k++) {
      for (let w = 0; w < 64; w++) {
        for (let rank = 1; rank < 7; rank++) {
          for (let file = 0; file < 4; file++) {
            if (kpkWins(k, rank * 8 + file, w, true)) wins++;
            if (kpkWins(k, rank * 8 + file, w, false)) wins++;
          }
        }
      }
    }
    expect(wins).toBe(111282);
  });
});
