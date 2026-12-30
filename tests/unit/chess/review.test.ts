import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EFFORT } from '../../../src/chess/engine/analysis';
import { type Engine, createEngine } from '../../../src/chess/engine/engine';
import { profileFor } from '../../../src/chess/profiles';
import { Game, START_FEN, parseSquare } from '../../../src/chess/rules';
import { clock, realClock } from './helpers';

let engine: Engine;
beforeAll(() => {
  engine = createEngine();
});
beforeEach(() => clock(0));
afterEach(realClock);

const line = (text: string): string[] => (text ? text.split(' ') : []);
const sq = parseSquare;

describe('review: 負けた対局の分岐点', () => {
  // 自前の対局から。白が10手目に両取りを見落としてクイーンを、31手目にクイーンを交換に差し出している
  const lost = line(
    'b2b4 b8a6 b1c3 e7e6 a2a3 a6b8 e2e3 c7c5 b4b5 d7d5 d2d3 g8e7 d1f3 e7g6 c1b2 g6e5 f3g3 f8d6 h2h4 e5g6 ' +
      'g3g4 h7h5 g4e2 b8d7 a3a4 d6b8 c3a2 b8e5 a2c3 d8h4 h1h4 g6h4 e3e4 d5e4 d3d4 e5f6 a4a5 g7g6 a1d1 c5d4 ' +
      'c3e4 h4f5 b5b6 a7b6 a5b6 f6e7 d1d4 d7e5 e2b5 e5d7 d4a4 a8a4 b5a4 e8g8 g1f3 d7b6 a4a5 b6d7 e1d1 e7d8 ' +
      'a5d8 f8d8 d1d2 d7c5 e4d6 f5d6 b2e5 d6c4 d2e2 c5e4 e5c7 d8d5 c7g3 e4g3 f2g3 c8d7 c2c3 c4b6 g3g4 d7b5',
  );

  it('はっきり良い手があった場面を、離れた2か所まで返す', () => {
    const steps: number[] = [];
    let total = 0;
    const points = engine.review({ moves: lost, playerColor: 'w', nodes: 900_000 }, (done, all) => {
      steps.push(done);
      total = all;
    });
    expect(points.length).toBeGreaterThanOrEqual(1);
    expect(points.length).toBeLessThanOrEqual(2);
    if (points.length === 2) expect(points[1].ply - points[0].ply).toBeGreaterThanOrEqual(4);
    // クイーンを差し出した31手目は、必ず選ばれる
    expect(points.map((p) => p.ply)).toContain(60);
    for (const p of points) {
      expect(p.ply % 2).toBe(0);
      expect(p.played).toBe(lost[p.ply]);
      const game = Game.fromMoves(undefined, lost.slice(0, p.ply));
      expect(p.fen).toBe(game.fen());
      expect(p.best).not.toBe(p.played);
      expect(p.bestLine[0]).toBe(p.best);
      expect(p.bestCp - p.playedCp).toBeGreaterThan(100);
      expect(p.winDrop).toBeGreaterThan(0.08);
      expect(p.focus.length).toBeGreaterThan(0);
      // 読み筋は、その局面からそのまま指せる
      expect(() => Game.fromMoves(p.fen, p.bestLine)).not.toThrow();
      expect(() => Game.fromMoves(p.fen, [p.played, ...p.refutation])).not.toThrow();
    }
    expect(points.find((p) => p.ply === 60)!.theme).toBe('hung-piece');
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(steps[steps.length - 1]).toBe(total);
  });

  it('詰みを許した手は「詰み」として教える', () => {
    const moves = line('e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7');
    const points = engine.review({ moves, playerColor: 'b', nodes: 400_000 });
    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({ ply: 5, played: 'g8f6', theme: 'allowed-mate', focus: [sq('e8')] });
    expect(points[0].refutation[0]).toBe('h5f7');
  });

  it('早くに大きく崩れた一局でも、駒を失った場面を2つ目の分岐点として返す', () => {
    // 白が3手目にクイーン、5手目にナイトをただで渡す。2つ目のミスは、勝率にはほとんど響かない
    const moves = line('e2e4 e7e5 d1h5 b8c6 h5f7 e8f7 g1f3 g8f6 f3e5 c6e5 d2d4 e5c6');
    const points = engine.review({ moves, playerColor: 'w', nodes: 600_000 });
    expect(points.map((p) => [p.ply, p.played, p.theme])).toEqual([[4, 'h5f7', 'hung-piece'], [8, 'f3e5', 'hung-piece']]);
    expect(points[1].bestCp - points[1].playedCp).toBeGreaterThanOrEqual(150);
  });

  it('負けが決まった後でも、小さな損は分岐点に数えない', () => {
    // クイーンを失った後は、目立つ損のない手だけを指している
    const moves = line('e2e4 e7e5 d1h5 b8c6 h5f7 e8f7 g1f3 g8f6 b1c3 f8c5 f1c4 d7d5 c4b3 h8f8 e1g1 f7g8');
    const points = engine.review({ moves, playerColor: 'w', nodes: 600_000 });
    expect(points[0]).toMatchObject({ ply: 4, played: 'h5f7' });
    for (const p of points.slice(1)) expect(p.bestCp - p.playedCp).toBeGreaterThanOrEqual(150);
  });

  it('短い対局・見どころのない対局・途中局面からの対局でも壊れない', () => {
    expect(engine.review({ moves: [], playerColor: 'w' })).toEqual([]);
    expect(engine.review({ moves: line('e2e4 e7e5 g1f3 b8c6'), playerColor: 'w', nodes: 200_000 })).toEqual([]);
    const startFen = 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1';
    expect(() => engine.review({ startFen, moves: line('e7e5 e2e4'), playerColor: 'b', nodes: 100_000 })).not.toThrow();
  });
});

describe('tryMove: 分岐点での指し直し', () => {
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3';

  it('最善手・悪くない手・同じ失敗を見分ける', () => {
    const best = engine.judge({ startFen: fen, moves: ['h5e5'] }).bestUci;
    expect(engine.tryMove({ fen, uci: best, best, playedUci: 'h5e5' })).toMatchObject({ grade: 'best', lossCp: 0 });
    // 早いクイーンを追われて少し損をするが、前の失敗とは比べものにならない
    const calm = engine.tryMove({ fen, uci: 'g1f3', best, playedUci: 'h5e5' });
    expect(['best', 'good', 'okay']).toContain(calm.grade);
    expect(calm.lossCp).toBeLessThan(150);
    const again = engine.tryMove({ fen, uci: 'h5e5', best, playedUci: 'h5e5' });
    expect(again).toMatchObject({ grade: 'same-mistake', reply: 'c6e5' });
    expect(again.lossCp).toBeGreaterThan(500);
    expect(['same-mistake', 'worse']).toContain(engine.tryMove({ fen, uci: 'h5h7', best, playedUci: 'h5e5' }).grade);
  });

  it('最善と互角の別の手は good 以上', () => {
    expect(['best', 'good']).toContain(engine.tryMove({ fen: START_FEN, uci: 'd2d4', best: 'e2e4', playedUci: 'g2g4' }).grade);
  });

  it('前の失敗よりずっとひどい手は worse', () => {
    // 前はポーンを失っただけ。今度はクイーンを捨てる
    const start = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    expect(engine.tryMove({ fen: start, uci: 'd1g4', best: 'e4d5', playedUci: 'a2a3' }).grade).toBe('worse');
  });

  it('負けに近い局面では勝率でなく駒の損で測る。また駒を捨てる手を「いい手」とは言わない', () => {
    // 白はクイーンを失った後。d4 へ跳ぶと、今度はナイトを取られる
    const lost = 'r1bq1b1r/pppp1kpp/2n2n2/4p3/4P3/5N2/PPPP1PPP/RNB1KB1R w KQ - 2 5';
    const best = engine.judge({ startFen: lost, moves: ['f3e5'] }).bestUci;
    expect(engine.tryMove({ fen: lost, uci: best, best, playedUci: 'f3e5' }).grade).toBe('best');
    expect(engine.tryMove({ fen: lost, uci: 'f3e5', best, playedUci: 'f3e5' }).grade).toBe('same-mistake');
    expect(['same-mistake', 'worse']).toContain(engine.tryMove({ fen: lost, uci: 'f3d4', best, playedUci: 'f3e5' }).grade);
    expect(['best', 'good', 'okay']).toContain(engine.tryMove({ fen: lost, uci: 'd2d3', best, playedUci: 'f3e5' }).grade);
  });

  it('指せない手は例外にする', () => {
    expect(() => engine.tryMove({ fen, uci: 'h5h8' })).toThrow();
  });
});

describe('答えの安定: 同じ局面には、いつも同じことを教える', () => {
  /** 序盤・駒がぶつかる中盤・王手・詰みの近く・終盤 */
  const PLACES = [
    'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6',
    'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7 e2e3 e8g8 g1f3 h7h6 g5h4 b7b6 c4d5 f6d5',
    'e2e4 e7e5 f1c4 f8c5 d1h5 g7g6 h5e5',
    'e2e4 e7e5 f1c4 b8c6 d1h5',
    'e2e4 d7d5 e4d5 d8d5 b1c3 d5e5 f1e2 c8g4 d2d4 g4e2 g1e2 e5a5 e1g1 b8c6',
  ].map(line);
  const LONG = line('b2b4 b8a6 b1c3 e7e6 a2a3 a6b8 e2e3 c7c5 b4b5 d7d5 d2d3 g8e7 d1f3 e7g6 c1b2 g6e5 f3g3 f8d6 h2h4 e5g6 g3g4 h7h5 g4e2 b8d7');
  const nodes = 30_000;
  const ask = (moves: string[]) => ({
    threats: engine.threats({ moves, nodes }),
    suggest: engine.suggest({ moves, nodes }),
    judge: engine.judge({ moves, nodes }),
    evaluate: engine.evaluate({ moves, nodes }),
    tryMove: engine.tryMove({ fen: Game.fromMoves(undefined, moves.slice(0, -1)).fen(), uci: moves[moves.length - 1], nodes }),
  });

  it('端末の速さでも、直前に読んだ局面でも変わらない', () => {
    const first = PLACES.map(ask);
    const review = engine.review({ moves: LONG, playerColor: 'w', nodes: 200_000 });
    // 逆の順に、相手の手番をはさみながら、毎秒およそ12万局面を読む端末で
    clock(4);
    expect(engine.review({ moves: LONG, playerColor: 'w', nodes: 200_000 })).toEqual(review);
    for (let i = PLACES.length - 1; i >= 0; i--) {
      engine.think({ moves: PLACES[(i + 2) % PLACES.length], profile: profileFor('rino'), seed: i });
      expect(ask(PLACES[i]), PLACES[i].join(' ')).toEqual(first[i]);
    }
  });

  it('とても遅い端末では、決めた時間で切り上げて、それでも答える', () => {
    const moves = PLACES[1], fen = Game.fromMoves(undefined, moves.slice(0, -1)).fen(), last = moves[moves.length - 1];
    const asks = {
      threats: () => engine.threats({ moves }),
      suggest: () => engine.suggest({ moves }).length > 0,
      judge: () => engine.judge({ moves }).bestUci,
      evaluate: () => engine.evaluate({ moves }).scoreCp,
      tryMove: () => engine.tryMove({ fen, uci: last }).grade,
      review: () => engine.review({ moves: LONG, playerColor: 'w' }),
    } satisfies Record<keyof typeof EFFORT, () => unknown>;
    for (const kind of Object.keys(asks) as (keyof typeof EFFORT)[]) {
      clock(16); // 毎秒およそ3万局面
      const t = performance.now();
      expect(asks[kind](), kind).toBeTruthy();
      const spent = performance.now() - t;
      expect(spent, kind).toBeGreaterThan(EFFORT[kind].timeMs * 0.3);
      expect(spent, kind).toBeLessThan(EFFORT[kind].timeMs * 1.25);
    }
  });
});
