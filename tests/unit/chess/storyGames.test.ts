import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { capOf, fromUci, legalMoves, loadLine, see } from '../../../src/chess/engine/board';
import { type Engine, createEngine } from '../../../src/chess/engine/engine';
import { inspectMove } from '../../../src/chess/engine/style';
import { PROFILES, profileFor } from '../../../src/chess/profiles';
import { Game, START_FEN } from '../../../src/chess/rules';
import type { AiProfile } from '../../../src/chess/types';
import { STORY_GAMES } from '../../../src/data/storyGames';
import { clock, realClock } from './helpers';

let engine: Engine;
beforeAll(() => {
  engine = createEngine();
  clock(0);
});
afterAll(realClock);

/** 第1〜5章の相手。この順に、少しずつ手ごわくなる */
const FOES = ['luca', 'fabio', 'ale', 'marco', 'rino'];
const CHAPTERS = FOES.map((who) => PROFILES[STORY_GAMES[who].profile]);
/** 今日はじめて駒に触った人の代わり */
const BEGINNER: AiProfile = {
  id: 'beginner', style: {}, strength: { maxDepth: 1, nodes: 400, timeMs: 2000, noiseCp: 230, oversight: 0.8, marginCp: 60, book: 'none' },
};
const POSITIONS = Object.entries(STORY_GAMES).flatMap(([who, g]) =>
  [['はじめ', g.startFen], ['やさしい', g.easierFen]].flatMap(([name, fen]) => (fen ? [[`${who}（${name}）`, fen]] : [])),
);
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 } as const;
/** 白が駒の点で、どれだけ先に立っているか */
const lead = (fen: string): number =>
  [...fen.split(' ')[0]].reduce((sum, c) => {
    const v = VALUE[c.toLowerCase() as keyof typeof VALUE] ?? 0;
    return sum + (c === c.toLowerCase() ? -v : v);
  }, 0);

describe('物語の対局', () => {
  it('どの相手にも、難易度では変わらない設定がある。手加減をしないのは、旅の終わりの兄だけ', () => {
    for (const [who, { profile }] of Object.entries(STORY_GAMES)) {
      for (const level of ['easy', 'normal', 'hard'] as const) expect(profileFor(profile, level).id, who).toBe(profile);
      const { mercyLeadCp, oversight, noiseCp } = PROFILES[profile].strength;
      if (who === 'daniele') expect([mercyLeadCp, oversight, noiseCp]).toEqual([undefined, 0, 0]);
      else expect(mercyLeadCp, who).toBeGreaterThan(0);
    }
  });

  it.each(POSITIONS)('%s の局面は正しく、白から始まり、すぐの詰みも、ただの駒もない', (_, fen) => {
    const game = new Game(fen);
    expect(game.fen()).toBe(fen);
    expect(game.turn).toBe('w');
    // キャスリングできると書いてあるなら、王も塔も家にいる
    const home = { K: ['e1', 'h1'], Q: ['e1', 'a1'], k: ['e8', 'h8'], q: ['e8', 'a8'] } as const;
    const at = (n: string) => game.pieceAt(n.charCodeAt(0) - 97 + (Number(n[1]) - 1) * 8);
    for (const right of fen.split(' ')[2].replace('-', '') as Iterable<keyof typeof home>) {
      const color = right === right.toUpperCase() ? 'w' : 'b';
      expect(at(home[right][0])).toMatchObject({ type: 'k', color });
      expect(at(home[right][1])).toMatchObject({ type: 'r', color });
    }
    // 黒から指したとしても、同じ
    for (const side of [fen, fen.replace(' w ', ' b ')]) {
      const legal = new Game(side).legalMoves();
      expect(legal.length).toBeGreaterThan(0);
      expect(legal.filter((m) => m.mate)).toEqual([]);
      loadLine(side, []);
      expect(legalMoves().filter((m) => capOf(m) !== 0 && see(m) > 0)).toEqual([]);
    }
  });

  it('ローマのねことの2局は、はじめから少し得をしていて、やさしい局面ではもっと得になる', () => {
    for (const { startFen, easierFen } of [STORY_GAMES.tito, STORY_GAMES.adriano]) {
      expect(lead(startFen!)).toBeGreaterThan(0);
      expect(lead(easierFen!)).toBeGreaterThan(lead(startFen!));
    }
    expect(lead(STORY_GAMES.tito.startFen!)).toBeGreaterThan(lead(STORY_GAMES.adriano.startFen!));
  });
});

describe('物語の段差', () => {
  it('章が進むほど、手加減の手数は短く、一度に取り返してくる量は増えていく', () => {
    for (let i = 1; i < CHAPTERS.length; i++) {
      const [before, after] = [CHAPTERS[i - 1], CHAPTERS[i]];
      expect(after.strength.patience, after.id).toBeLessThan(before.strength.patience!);
      expect(after.strength.snatchCp ?? 0, after.id).toBeGreaterThanOrEqual(before.strength.snatchCp ?? 0);
    }
  });

  it('負けている相手の前にナイトを置き忘れると、第2章までは見逃し、第3章からは取られる', () => {
    // 黒はナイトを1つ失っている。g5 の白いナイトは、クイーンでただ取れる
    const startFen = 'r1bqkbnr/pppp1ppp/8/4p1N1/4P3/8/PPPP1PPP/RNBQKB1R b KQkq - 0 3';
    const taken = CHAPTERS.map((profile) => {
      let n = 0;
      for (let seed = 0; seed < 12; seed++) if (engine.think({ startFen, moves: [], profile, seed }).uci === 'd8g5') n++;
      return n;
    });
    expect(taken.slice(0, 2)).toEqual([0, 0]);
    for (const n of taken.slice(2)) expect(n).toBeGreaterThanOrEqual(8);
  });

  it('手数を決めた相手は、大差がつくと粘らず、初心者でもずっと早く勝ちきれる', () => {
    const { startFen } = STORY_GAMES.adriano;
    /** 4局の、白の手数の合計。50手までに勝てなければ 50手 と数える */
    const total = (profile: AiProfile): number => {
      let sum = 0;
      for (let g = 0; g < 4; g++) {
        const game = new Game(startFen);
        while (!game.status().over && game.ply < 100) {
          const mover = game.turn === 'w' ? BEGINNER : profile;
          game.move(engine.think({ startFen, moves: game.uciMoves(), profile: mover, seed: g * 1000 + game.ply }).uci);
        }
        sum += game.status().winner === 'w' ? Math.ceil(game.ply / 2) : 50;
      }
      return sum;
    };
    const { adriano } = PROFILES;
    const endless: AiProfile = { ...adriano, strength: { ...adriano.strength, patience: undefined } };
    expect(total(adriano)).toBeLessThan(total(endless) * 0.75);
  });
});

describe('手加減の中でも見える、その犬らしさ', () => {
  /** 初心者を相手に6局、はじめの12手ずつを指させて、癖を数える */
  const watch = (profile: AiProfile) => {
    const seen = { firstQueen: 0, castles: 0, knights: 0, threats: 0 };
    for (let g = 0; g < 6; g++) {
      const game = new Game();
      let queen = 0;
      while (!game.status().over && game.ply < 24) {
        const moves = game.uciMoves();
        const mine = game.turn === 'b';
        const { uci } = engine.think({ moves, profile: mine ? profile : BEGINNER, seed: g * 1000 + game.ply });
        loadLine(START_FEN, moves);
        const threat = inspectMove(fromUci(uci)).threats > 0.2;
        const m = game.move(uci)!;
        if (!mine) continue;
        if (threat) seen.threats++;
        if (m.castle) seen.castles++;
        if (m.piece === 'n') seen.knights++;
        if (m.piece === 'q' && !queen) queen = game.ply / 2;
      }
      seen.firstQueen += (queen || 12) / 6;
    }
    return seen;
  };
  let first: ReturnType<typeof watch>;
  let by: Record<string, ReturnType<typeof watch>>;
  beforeAll(() => {
    first = watch(PROFILES['daniele-first']);
    by = Object.fromEntries(FOES.map((who, i) => [who, watch(CHAPTERS[i])]));
  });

  it('ルカは、だれよりもずっと早くクイーンを出し、めったにキャスリングしない', () => {
    expect(by.luca.firstQueen).toBeLessThan(5);
    for (const who of FOES.slice(1)) expect(by[who].firstQueen, who).toBeGreaterThan(by.luca.firstQueen + 3);
    expect(by.luca.castles).toBeLessThanOrEqual(2);
  });

  it('ファビオはほぼ必ずキャスリングし、アーレはナイトをよく動かす', () => {
    expect(by.fabio.castles).toBeGreaterThanOrEqual(5);
    expect(by.ale.knights).toBeGreaterThan(by.fabio.knights * 1.3);
  });

  it('リーノは、第0章のダニエレやファビオよりずっと多く、何かを狙う手を指す', () => {
    expect(by.rino.threats).toBeGreaterThan(Math.max(first.threats, by.fabio.threats) * 2);
    expect(by.rino.threats).toBeGreaterThanOrEqual(7); // 72手のうち1割以上
  });
});
