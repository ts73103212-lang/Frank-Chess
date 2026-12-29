import { beforeAll, describe, expect, it } from 'vitest';
import { type Engine, createEngine } from '../../../src/chess/engine/engine';
import { loadLine, toUci } from '../../../src/chess/engine/board';
import { mateDistance, resetTable, searchPosition } from '../../../src/chess/engine/search';
import { PROFILES, profileFor } from '../../../src/chess/profiles';
import { Game } from '../../../src/chess/rules';
import type { AiProfile } from '../../../src/chess/types';
import { mulberry32 } from './helpers';

let engine: Engine;
beforeAll(() => {
  engine = createEngine();
});

const search = (fen: string, nodes: number) => {
  resetTable(8);
  loadLine(fen, []);
  const outcome = searchPosition({ depth: 40, nodes, timeMs: 20000 });
  const best = outcome.lines[0];
  return { san: new Game(fen).move(toUci(best.move))!.san, score: best.score, mate: mateDistance(best.score) };
};

/** 強さだけの設定。棋風も揺らぎもなし */
const plain = (nodes: number, extra: Partial<AiProfile['strength']> = {}): AiProfile => ({
  id: 'plain',
  style: {},
  strength: { maxDepth: 40, nodes, timeMs: 5000, marginCp: 0, noiseCp: 0, oversight: 0, book: 'none', ...extra },
});

// どの問題も自前の自己対局で現れた局面か基本形で、正解が1つだけであることを外部エンジンで確かめてある
describe('詰みを見つける', () => {
  it.each([
    ['6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', 'Ra8#', 1],
    ['r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 'Qxf7#', 1],
    ['rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', 'Qh4#', 1],
    ['8/8/p2B4/P7/6k1/5q2/8/6K1 b - - 3 81', 'Kh3', 2],
    ['2b1kb1r/3r1ppp/2N2n2/p1pN4/4PP2/8/PP4PP/3RKB1R w Kk - 3 16', 'Nc7+', 2],
    ['7R/3kp3/7p/1P6/5p2/5b1K/2r5/1N6 b - - 19 46', 'Rc1', 3],
    ['8/8/p2B4/P7/6k1/8/5K2/3q4 b - - 5 82', 'Qd2+', 4],
  ])('%s → %s (%i手詰め)', (fen, san, mate) => {
    expect(search(fen, 100000)).toMatchObject({ san, mate });
  });

  it('詰まされる側にも、残り手数を負の数で伝える', () => {
    // すぐ隅へ逃げると1手で詰むので、1手でも長く粘る
    expect(search('6k1/8/6K1/8/8/8/8/R7 b - - 0 1', 20000)).toMatchObject({ san: 'Kf8', mate: -2 });
  });
});

describe('得をする手を見つける', () => {
  it.each([
    ['8/R7/4k3/4p3/2n1P3/1N3K2/3r4/8 b - - 0 51', 'Rd3+'],
    ['r1b1kbnr/pppp1ppp/2n5/4P3/7q/NP4P1/P1PPPK1P/R1BQ1BNR b kq - 0 6', 'Qd4+'],
    ['1r3r2/p1p1qP2/Bk2p2p/1p1p4/1b1N4/2N5/P1P2PQP/1K5R w - - 2 22', 'Re1'],
    ['5k2/8/4P2N/2pB2p1/p5bP/2P1P1P1/3K2P1/r7 b - - 0 37', 'Rd1+'],
    ['8/8/5N1P/8/3k1K2/8/8/1b6 w - - 3 57', 'Nd7'],
    ['8/8/2k1n3/P7/P6p/7P/6K1/8 b - - 2 54', 'Ng5'],
    ['1k3r1r/pPp4p/3N1n1R/4n3/4P3/2N2B2/1P2K3/3R4 w - - 1 27', 'Nf5'],
    ['8/2p5/R2bPk2/3B4/2K5/1P6/P6r/8 w - - 9 44', 'Kb5'],
    ['8/3b2k1/pr2pprb/q3n3/2pBP2P/2P4R/PN2Q1B1/5RK1 w - - 15 33', 'h5'],
    ['8/1p4pk/p7/8/6bB/1P3N2/P7/3K4 w - - 1 37', 'Ke2'],
    ['5r2/1b5k/7q/2pP1p2/p1P4b/Pp1P1R1Q/1P2R2P/7K w - - 3 41', 'Re6'],
    ['r2q1rk1/1pp4p/p1npnpp1/6P1/P3PP2/2N5/1PP4P/R2QKB1R w KQ - 0 15', 'Bc4'],
    ['r1b1k1nr/5pb1/n2p2pp/q2Pp3/8/P1N1BQ2/B3NPPP/1R2K2R w Kkq - 0 20', 'Bb6'],
    ['8/4k3/5p2/4p1p1/4P2p/pK3P1P/R5P1/r7 b - - 3 62', 'Rxa2'],
  ])('%s → %s', (fen, san) => {
    expect(search(fen, 120000).san).toBe(san);
  });
});

/** 駒をでたらめに置いた、勝てるはずの終盤 */
function endings(pieces: string, amount: number, seed: number): string[] {
  const random = mulberry32(seed);
  const out: string[] = [];
  while (out.length < amount) {
    const cells = new Array<string>(64).fill('');
    const at = ['K', 'k', ...pieces].map((c) => {
      let s: number;
      do s = Math.floor(random() * 64);
      while (cells[s] !== '');
      cells[s] = c;
      return s;
    });
    const color = (s: number): number => (s + (s >> 3)) & 1;
    if (pieces === 'BB' && color(at[2]) === color(at[3])) continue;
    const rows: string[] = [];
    for (let r = 7; r >= 0; r--) {
      rows.push(cells.slice(r * 8, r * 8 + 8).map((c) => c || '1').join('').replace(/1+/g, (m) => String(m.length)));
    }
    const fen = `${rows.join('/')} w - - 0 1`;
    try {
      const game = new Game(fen);
      // 黒がすぐ駒を取れる配置は除く
      if (game.status().over || at.slice(2).some((s) => game.attackersOf(s, 'b').length > 0)) continue;
    } catch {
      continue;
    }
    out.push(fen);
  }
  return out;
}

describe('勝てる終盤を勝ちきる', () => {
  const convert = (fen: string, strong: AiProfile): number => {
    const wall = plain(6000);
    const game = new Game(fen);
    while (!game.status().over && game.ply < 100) {
      const profile = game.turn === 'w' ? strong : wall;
      game.move(engine.think({ startFen: fen, moves: game.uciMoves(), profile, seed: game.ply }).uci);
    }
    return game.status().reason === 'checkmate' && game.status().winner === 'w' ? game.ply : Infinity;
  };

  it.each([['Q', 6], ['R', 6], ['BB', 5]] as const)('K%s対K を、最善の逃げ方に対して50手以内に詰ます', (pieces, amount) => {
    for (const fen of endings(pieces, amount, 7)) expect(convert(fen, plain(20000)), fen).toBeLessThanOrEqual(100);
  });

  it('一番弱い相手でも、クイーンやルークで詰ませられる', () => {
    for (const fen of [...endings('Q', 3, 21), ...endings('R', 3, 22)]) {
      expect(convert(fen, profileFor('luca', 'easy')), fen).toBeLessThanOrEqual(100);
    }
  });

  it('ポーン1つの勝ちを、昇格から詰みまで運ぶ', () => {
    for (const fen of ['4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', '8/8/4k3/8/4K3/4P3/8/8 b - - 0 1', '8/8/1k6/8/7P/8/8/K7 w - - 0 1']) {
      expect(convert(fen, plain(20000)), fen).toBeLessThanOrEqual(100);
    }
  });

  it('同じ形でも引き分けになる局面では、勝ちだと思い込まない', () => {
    const drawn = [
      '8/8/4k3/8/4K3/4P3/8/8 w - - 0 1', // 上の勝ち局面と同じ形。手番が違うだけで見合いを取られている
      'k7/8/8/P7/8/2B5/8/4K3 w - - 0 1', // 端のポーンと色違いのビショップ
      '8/8/4k3/8/8/3NN3/3K4/8 w - - 0 1',
    ];
    for (const fen of drawn) expect(Math.abs(search(fen, 60000).score), fen).toBeLessThan(80);
  });
});

describe('反則をしない・時間を守る・必ず答える', () => {
  it('全員が、でたらめに荒れた局面からでも合法手だけを指す', () => {
    const random = mulberry32(99);
    const ids = Object.keys(PROFILES);
    for (let i = 0; i < ids.length; i++) {
      const white = structuredClone(PROFILES[ids[i]]);
      const black = structuredClone(PROFILES[ids[(i * 5 + 3) % ids.length]]);
      // 速さのため、読む量だけを絞る
      for (const p of [white, black]) p.strength.nodes = Math.min(p.strength.nodes ?? 500, 500);
      const game = new Game();
      for (let k = 0; k < 10; k++) {
        const legal = game.legalMoves();
        if (legal.length > 0) game.move(legal[Math.floor(random() * legal.length)]);
      }
      while (!game.status().over && game.ply < 60) {
        const r = engine.think({ moves: game.uciMoves(), profile: game.turn === 'w' ? white : black, seed: i });
        expect(game.move(r.uci), `${game.fen()} ${r.uci}`).not.toBeNull();
        expect(r.candidates.some((c) => c.uci === r.uci)).toBe(true);
      }
    }
  }, 30000);

  it.each([1, 30, 150, 400])('%iミリ秒の持ち時間を、大きく超えずに指す', (timeMs) => {
    const fens = [
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
      'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10',
      '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
    ];
    for (const startFen of fens) {
      for (const marginCp of [0, 60]) {
        const profile = plain(0, { nodes: undefined, timeMs, marginCp, noiseCp: marginCp / 4 });
        // ほかの処理に割り込まれた分はエンジンのせいではないので、3回のうち一番良い記録で確かめる
        let fastest = Infinity;
        for (let i = 0; i < 3 && fastest > timeMs + 40; i++) {
          const t = performance.now();
          const r = engine.think({ startFen, moves: [], profile, seed: 1 });
          fastest = Math.min(fastest, performance.now() - t);
          expect(new Game(startFen).move(r.uci)).not.toBeNull();
        }
        expect(fastest).toBeLessThanOrEqual(timeMs + 40);
      }
    }
  });

  it('指せる手が1つなら、考え込まずに指す', () => {
    const startFen = '7k/8/8/8/8/8/5q2/7K w - - 0 1';
    const only = new Game('k7/8/8/8/8/8/6q1/7K w - - 0 1').legalMoves();
    expect(only).toHaveLength(1);
    const t = performance.now();
    engine.think({ startFen: 'k7/8/8/8/8/8/6q1/7K w - - 0 1', moves: [], profile: profileFor('daniele-ex'), seed: 1 });
    expect(performance.now() - t).toBeLessThan(300);
    expect(() => engine.think({ startFen, moves: [], profile: plain(100), seed: 1 })).toThrow(); // ステイルメイト
  });

  it('不正な局面や手順は、はっきりエラーにする', () => {
    const profile = plain(100);
    expect(() => engine.think({ moves: ['e2e5'], profile, seed: 1 })).toThrow();
    expect(() => engine.think({ startFen: 'へん', moves: [], profile, seed: 1 })).toThrow();
    expect(() => engine.think({ moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'], profile, seed: 1 })).toThrow();
  });

  it('千日手を理解し、負けているときは引き分けに逃げ、勝っているときは避ける', () => {
    // 白はルーク2つ分の駒損だが、永久王手で引き分けにできる
    expect(search('5rk1/5p1p/5Q2/8/8/7P/q4PPK/r7 w - - 0 1', 60000)).toMatchObject({ san: 'Qg5+', score: 0 });
    // 勝っている側は、同じ局面が3回目になる手を選ばない
    const startFen = '7k/8/8/8/8/8/R7/K7 w - - 0 1';
    const moves = ['a2b2', 'h8g8', 'b2a2', 'g8h8', 'a2b2', 'h8g8', 'b2a2', 'g8h8'];
    const game = Game.fromMoves(startFen, moves.slice(0, 6));
    game.move(engine.think({ startFen, moves: moves.slice(0, 6), profile: plain(8000), seed: 1 }).uci);
    expect(game.repetitionCount()).toBeLessThan(3);
  });
});

describe('決定性', () => {
  it('局面数で強さを決める設定では、同じ局面・同じ種から同じ答えが返る', () => {
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6', 'd2d3'];
    for (const id of ['luca-normal', 'marco-hard', 'daniele-first', 'andrea-ex']) {
      const req = { moves, profile: PROFILES[id], seed: 42 };
      const first = engine.think(req);
      engine.think({ moves: moves.slice(0, 5), profile: PROFILES['rino-normal'], seed: 9 }); // 間に別の読みを挟む
      const second = engine.think(req);
      expect({ ...second, timeMs: 0 }, id).toEqual({ ...first, timeMs: 0 });
      expect({ ...createEngine().think(req), timeMs: 0 }, id).toEqual({ ...first, timeMs: 0 });
    }
  });

  it('種を変えると、弱い相手は違う手も指す', () => {
    const moves = ['e2e4', 'e7e5', 'g1f3', 'd7d6', 'b1c3'];
    const seen = new Set<string>();
    for (let seed = 0; seed < 12; seed++) seen.add(engine.think({ moves, profile: profileFor('luca'), seed }).uci);
    expect(seen.size).toBeGreaterThan(2);
  });
});
