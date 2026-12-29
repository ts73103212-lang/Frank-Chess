import { beforeAll, describe, expect, it } from 'vitest';
import { type Engine, createEngine } from '../../../src/chess/engine/engine';
import { PROFILES } from '../../../src/chess/profiles';
import { Game } from '../../../src/chess/rules';
import type { AiProfile, StrengthConfig, StyleWeights } from '../../../src/chess/types';
import { mulberry32 } from './helpers';

let engine: Engine;
beforeAll(() => {
  engine = createEngine();
});

const player = (style: StyleWeights, extra: Partial<StrengthConfig>): AiProfile => ({
  id: 'test', style, strength: { maxDepth: 4, nodes: 2500, timeMs: 2000, marginCp: 60, noiseCp: 0, oversight: 0, book: 'none', ...extra },
});

describe('先生モード（第0章のダニエレ）', () => {
  const first = PROFILES['daniele-first'];
  /** 1手先だけを、見落としと勘違いだらけで読む人の代わり */
  const human = (noiseCp: number, oversight: number): AiProfile =>
    player({}, { maxDepth: 1, nodes: 400, noiseCp, oversight });

  it.each([
    ['ルールを覚えて数局の人', human(130, 0.6), 0.6],
    ['今日はじめて駒に触った人', human(230, 0.8), 0.3],
  ] as const)('%sが、何度か指せば勝てる。負けるときも30手より前には終わらない', (_, beginner, share) => {
    let wins = 0;
    const games = 20;
    for (let g = 0; g < games; g++) {
      const game = new Game();
      while (!game.status().over && game.ply < 300) {
        const profile = game.turn === 'w' ? beginner : first;
        game.move(engine.think({ moves: game.uciMoves(), profile, seed: g * 1000 + game.ply }).uci);
      }
      const { winner } = game.status();
      if (winner === 'w') wins++;
      if (winner === 'b') expect(game.ply).toBeGreaterThan(60);
      expect(game.status().over).toBe(true);
    }
    expect(wins / games).toBeGreaterThanOrEqual(share);
  });

  it('王だけになったら、詰ませ方を知らない相手でも詰みまでたどり着ける', () => {
    let mates = 0;
    const startFen = '8/8/8/4k3/8/2K5/8/3Q3R w - - 0 1';
    for (let g = 0; g < 10; g++) {
      const game = new Game(startFen);
      while (!game.status().over && game.ply < 120) {
        const profile = game.turn === 'w' ? human(230, 0.8) : first;
        game.move(engine.think({ startFen, moves: game.uciMoves(), profile, seed: g * 1000 + game.ply }).uci);
      }
      if (game.status().winner === 'w') mates++;
    }
    expect(mates).toBeGreaterThanOrEqual(7);
  });

  it('相手が駒を行き来させるだけでも、対局は必ず終わる', () => {
    for (let g = 0; g < 4; g++) {
      const game = new Game();
      while (!game.status().over && game.ply < 260) {
        if (game.turn === 'b') {
          game.move(engine.think({ moves: game.uciMoves(), profile: first, seed: g * 1000 + game.ply }).uci);
          continue;
        }
        // 直前に動かした駒を元に戻すか、ナイトかルークを1歩動かす
        const legal = game.legalMoves();
        const mine = game.history().filter((m) => m.color === 'w');
        const last = mine[mine.length - 1];
        const back = last && legal.find((m) => m.from === last.to && m.to === last.from);
        game.move(back ?? legal.find((m) => m.piece === 'n' || m.piece === 'r') ?? legal[g % legal.length]);
      }
      expect(game.status().over).toBe(true);
    }
  });

  it('目先の駒を取るだけのボットも、40手までは必ず持ちこたえる', () => {
    const random = mulberry32(5);
    for (let g = 0; g < 8; g++) {
      const game = new Game();
      while (!game.status().over && game.ply < 80) {
        if (game.turn === 'b') {
          game.move(engine.think({ moves: game.uciMoves(), profile: first, seed: g * 50 + game.ply }).uci);
          continue;
        }
        const legal = game.legalMoves();
        const captures = legal.filter((m) => m.captured);
        const pool = captures.length > 0 ? captures : legal;
        game.move(pool[Math.floor(random() * pool.length)]);
      }
      expect(game.status().winner).not.toBe('b');
    }
  });

  it('ただで取れるクイーンや、すぐの詰みを、ほかに自然な手があれば見送る', () => {
    // 白がクイーンを捨ててしまった。黒は取れるが、取らない
    const queen = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8c5 d1e2 d7d6 e2e3 e8g8 a2a3 a7a6 e3h6'.split(' ');
    // 白が f3, g4 と突いて、Qh4 で詰む形
    const mate = 'f2f3 e7e5 g2g4'.split(' ');
    for (let seed = 0; seed < 10; seed++) {
      expect(engine.think({ moves: queen, profile: first, seed }).uci).not.toBe('g7h6');
      expect(engine.think({ moves: mate, profile: first, seed }).uci).not.toBe('d8h4');
    }
    // 手加減をしない設定なら、どちらも取る
    const serious = player({}, { nodes: 20000, maxDepth: 6 });
    expect(engine.think({ moves: queen, profile: serious, seed: 1 }).uci).toBe('g7h6');
    expect(engine.think({ moves: mate, profile: serious, seed: 1 }).uci).toBe('d8h4');
  });

  it('取られた駒はきちんと取り返す', () => {
    const moves = 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5c6'.split(' ');
    for (let seed = 0; seed < 10; seed++) {
      expect(['d7c6', 'b7c6']).toContain(engine.think({ moves, profile: { ...first, strength: { ...first.strength, book: 'none' } }, seed }).uci);
    }
  });
});

