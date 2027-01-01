import { beforeAll, describe, expect, it } from 'vitest';
import { loadLine } from '../../../src/chess/engine/board';
import { type Engine, createEngine } from '../../../src/chess/engine/engine';
import { resetTable, searchPosition } from '../../../src/chess/engine/search';
import { profileFor } from '../../../src/chess/profiles';
import { Game } from '../../../src/chess/rules';
import type { AiProfile } from '../../../src/chess/types';
import { mulberry32 } from './helpers';

let engine: Engine;
beforeAll(() => {
  engine = createEngine();
});

const scoreOf = (fen: string, nodes: number): number => {
  resetTable(8);
  loadLine(fen, []);
  return searchPosition({ depth: 40, nodes, timeMs: 20000 }).lines[0].score;
};

/** 強さだけの設定。棋風も揺らぎもなし */
const plain = (nodes: number): AiProfile => ({
  id: 'plain',
  style: {},
  strength: { maxDepth: 40, nodes, timeMs: 5000, marginCp: 0, noiseCp: 0, oversight: 0, book: 'none' },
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

  it('手加減をしない中で一番弱い相手でも、クイーンやルークで詰ませられる', () => {
    for (const fen of [...endings('Q', 3, 21), ...endings('R', 3, 22)]) {
      expect(convert(fen, profileFor('luca', 'normal')), fen).toBeLessThanOrEqual(100);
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
    for (const fen of drawn) expect(Math.abs(scoreOf(fen, 60000)), fen).toBeLessThan(80);
  });
});
