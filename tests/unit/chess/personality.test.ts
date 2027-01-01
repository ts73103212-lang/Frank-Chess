import { beforeAll, describe, expect, it } from 'vitest';
import { capOf, checkers, fromUci, legalMoves, loadLine, makeMove, see, unmakeMove } from '../../../src/chess/engine/board';
import { type Engine, createEngine } from '../../../src/chess/engine/engine';
import { inspectMove } from '../../../src/chess/engine/style';
import { PROFILES, profileFor } from '../../../src/chess/profiles';
import { Game, START_FEN } from '../../../src/chess/rules';
import type { AiProfile, StrengthConfig, StyleWeights } from '../../../src/chess/types';
import { mulberry32 } from './helpers';

let engine: Engine;
beforeAll(() => {
  engine = createEngine();
});

const strength = (extra: Partial<StrengthConfig> = {}): StrengthConfig => ({
  maxDepth: 4, nodes: 2500, timeMs: 2000, marginCp: 60, noiseCp: 0, oversight: 0, book: 'none', ...extra,
});
const player = (style: StyleWeights, extra: Partial<StrengthConfig> = {}): AiProfile => ({ id: 'test', style, strength: strength(extra) });
const styleOf = (id: string): StyleWeights => PROFILES[id].style;

/** 同じ相手・同じ序盤で、指定した棋風の側が指した手を集める */
function playedBy(style: StyleWeights, games: number, plies: number, visit: (moves: string[], uci: string) => void): void {
  const hero = player(style);
  const rival = player({});
  const random = mulberry32(3);
  for (let g = 0; g < games; g++) {
    const game = new Game();
    for (let k = 0; k < 2; k++) {
      // 奇抜すぎない初手をいくつか用意して、毎回違う対局にする
      const first = ['e2e4 e7e5', 'd2d4 d7d5', 'e2e4 c7c5', 'd2d4 g8f6', 'c2c4 e7e5', 'g1f3 d7d5', 'e2e4 e7e6', 'e2e4 c7c6'][g % 8].split(' ')[k];
      game.move(first);
    }
    const color = g % 16 < 8 ? 'w' : 'b';
    while (!game.status().over && game.ply < plies) {
      const mine = game.turn === color;
      const moves = game.uciMoves();
      const r = engine.think({ moves, profile: mine ? hero : rival, seed: Math.floor(random() * 1e9) });
      if (mine) visit(moves, r.uci);
      game.move(r.uci);
    }
  }
}

describe('棋風の見分け方', () => {
  const look = (fen: string, uci: string) => {
    loadLine(fen, []);
    return inspectMove(fromUci(uci));
  };

  it.each([
    ['クイーンの早出し', START_FEN.replace('PPPP1PPP', 'x'), 'e2e4 e7e5', 'd1h5', 'queenEarly', 1],
    ['小駒の展開', START_FEN, 'e2e4 e7e5', 'g1f3', 'development', 1],
    ['キャスリング', START_FEN, 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5', 'e1g1', 'kingSafety', 1],
  ] as const)('%s', (_, __, line, uci, trait, value) => {
    loadLine(START_FEN, line.split(' '));
    expect(inspectMove(fromUci(uci))[trait]).toBeCloseTo(value);
  });

  it('クイーンでただの駒を取るのは「早出し」に数えない', () => {
    loadLine(START_FEN, 'e2e4 b8c6 d2d4 c6b4 a2a3 b4c2'.split(' '));
    expect(inspectMove(fromUci('d1c2')).queenEarly).toBe(0);
  });

  it('ナイトの両取り・ピン・交換・犠牲・王手・昇格', () => {
    expect(look('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7').knights).toBeGreaterThan(0.8);
    expect(look('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'f1b5').pins).toBeGreaterThan(0.8);
    expect(look('3qk3/8/8/8/8/8/8/3QK3 w - - 0 1', 'd1d8').trades).toBe(1);
    // h7 への有名な捨て駒の形
    expect(look('rnbq1rk1/ppp2ppp/4p3/3pP3/3P4/3B1N2/PPP2PPP/R2QK2R w KQ - 0 1', 'd3h7').sacrifice).toBeGreaterThan(0.6);
    expect(look('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8').checks).toBe(1);
    expect(look('8/P5k1/8/8/8/8/8/6K1 w - - 0 1', 'a7a8q').pawnPush).toBe(1);
  });

  it('次の1手詰めを狙う手は「狙い」、守りのない駒が減る手は「堅実」', () => {
    expect(look('6k1/5ppp/8/8/8/8/8/K6R w - - 0 1', 'h1d1').threats).toBeGreaterThan(0.4);
    const quiet = look('4k3/8/8/8/8/4N3/8/R3K3 w - - 0 1', 'e1f2');
    expect(quiet.solidity).toBeGreaterThan(0);
  });

  it('相手の動きを減らす手と、中央を押さえる手', () => {
    loadLine(START_FEN, ['g1f3', 'g8f6']);
    const push = inspectMove(fromUci('d2d4'));
    const rim = inspectMove(fromUci('a2a3'));
    expect(push.center).toBeGreaterThan(rim.center + 0.3);
    // ナイトの行き先を奪うポーン
    expect(look('4k3/pppppppp/2n5/8/8/8/PPPPPPPP/4K3 w - - 0 1', 'd2d4').restriction).toBeGreaterThan(0);
  });
});

describe('キャラクターらしさ（同じ実力どうしで比べる）', () => {
  it('ルカはジャンルイジよりずっと早くクイーンを出す。強化版のルカは温存する', () => {
    const firstQueen = (style: StyleWeights): number => {
      let sum = 0;
      let games = 0;
      let seen = false;
      playedBy(style, 16, 20, (moves, uci) => {
        if (moves.length <= 3) {
          if (games > 0 && !seen) sum += 20;
          games++;
          seen = false;
        }
        if (seen) return;
        const type = Game.fromMoves(undefined, moves).pieceAt(fromUciSquare(uci))!.type;
        if (type === 'q') {
          sum += moves.length;
          seen = true;
        }
      });
      if (!seen) sum += 20;
      return sum / games;
    };
    const luca = firstQueen(styleOf('luca-normal'));
    const gianluigi = firstQueen(styleOf('gianluigi-normal'));
    const grown = firstQueen(styleOf('luca-ex'));
    expect(luca).toBeLessThan(gianluigi - 3);
    expect(luca).toBeLessThan(grown - 3);
  });

  it('マルコはジャンルイジより多く駒を差し出す', () => {
    const offers = (style: StyleWeights): number => {
      let n = 0;
      playedBy(style, 12, 40, (moves, uci) => {
        loadLine(START_FEN, moves);
        const m = fromUci(uci);
        const won = capOf(m) === 0 ? 0 : Math.max(0, see(m));
        makeMove(m);
        // 相手がすぐ取って、ポーン1つ半より多く得をする手があるか
        if (checkers() === 0 && legalMoves().some((r) => capOf(r) !== 0 && see(r) - won >= 150)) n++;
        unmakeMove();
      });
      return n;
    };
    expect(offers(styleOf('marco-normal'))).toBeGreaterThan(offers(styleOf('gianluigi-normal')) * 1.5);
  });

  it('アーレはナイトを、ファビオはキャスリングを好む', () => {
    const count = (style: StyleWeights) => {
      let knights = 0;
      let castles = 0;
      playedBy(style, 16, 26, (moves, uci) => {
        const move = Game.fromMoves(undefined, moves).move(uci)!;
        if (move.piece === 'n') knights++;
        if (move.castle) castles++;
      });
      return { knights, castles };
    };
    const ale = count(styleOf('ale-normal'));
    const fabio = count(styleOf('fabio-normal'));
    const luca = count(styleOf('luca-normal'));
    expect(ale.knights).toBeGreaterThan(fabio.knights);
    expect(ale.knights).toBeGreaterThan(luca.knights);
    expect(fabio.castles).toBeGreaterThan(luca.castles);
  });
});

describe('棋風は実力の範囲を超えない', () => {
  it('どんなに好きな手でも、最善との差が幅を超えるものは選ばない', () => {
    const wild: StyleWeights = { sacrifice: 1, queenEarly: 1, aggression: 1, checks: 1, solidity: -1, kingSafety: -1, trades: -1 };
    const random = mulberry32(12);
    for (let i = 0; i < 40; i++) {
      const game = new Game();
      for (let k = 0; k < 6 + (i % 12); k++) {
        const legal = game.legalMoves();
        if (legal.length > 0) game.move(legal[Math.floor(random() * legal.length)]);
      }
      if (game.status().over) continue;
      for (const marginCp of [0, 25, 80]) {
        const r = engine.think({ moves: game.uciMoves(), profile: player(wild, { marginCp }), seed: i });
        const best = Math.max(...r.candidates.map((c) => c.scoreCp));
        for (const c of r.candidates) expect(c.scoreCp).toBeGreaterThanOrEqual(best - marginCp);
        expect(r.candidates[0].uci).toBe(r.uci);
        // 棋風がなければ選ぶ手の点と比べても、幅の中に収まる
        const plain = engine.think({ moves: game.uciMoves(), profile: player({}, { marginCp }), seed: i });
        expect(r.scoreCp).toBeGreaterThanOrEqual(plain.candidates.reduce((a, c) => Math.max(a, c.scoreCp), -Infinity) - marginCp);
      }
    }
  });
});

describe('人間らしい弱さ', () => {
  // 「やさしい」は物語と同じで、大差がつくと、わざと詰ませずに待つ。手加減のない相手の中では、ルカの「ふつう」がいちばん弱い
  it('弱い相手も、1手詰めはほとんど見逃さない', () => {
    const puzzles = [
      '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1',
      'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
      '7k/6pp/8/8/8/8/2q5/3R3K w - - 0 1',
    ];
    let found = 0;
    for (const startFen of puzzles) {
      for (let seed = 0; seed < 20; seed++) {
        const r = engine.think({ startFen, moves: [], profile: profileFor('luca', 'normal'), seed });
        if (Game.fromMoves(startFen, [r.uci]).status().reason === 'checkmate') found++;
      }
    }
    expect(found / 60).toBeGreaterThan(0.75);
    expect(found / 60).toBeLessThanOrEqual(1);
  });

  it('見落としがあると、時々だけ駒を取られる手を指す。いつもではない', () => {
    // 白のナイトが d5 を狙っている。黒がポーンを見落とすと損をする
    const moves = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 b1c3 f8c5 d2d3 d7d6'.split(' ');
    let blunders = 0;
    for (let seed = 0; seed < 40; seed++) {
      const r = engine.think({ moves, profile: player({}, { oversight: 1, noiseCp: 10, maxDepth: 2, nodes: 1500 }), seed });
      const loss = engine.judge({ moves: [...moves, r.uci], nodes: 20_000 }).lossCp;
      if (loss > 150) blunders++;
    }
    expect(blunders).toBeLessThan(30);
  });
});

function fromUciSquare(uci: string): number {
  return uci.charCodeAt(0) - 97 + (Number(uci[1]) - 1) * 8;
}
