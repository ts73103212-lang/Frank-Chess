import { beforeAll, describe, expect, it } from 'vitest';
import { type Engine, createEngine } from '../../../src/chess/engine/engine';
import { Game, START_FEN, parseSquare, squareName } from '../../../src/chess/rules';
import type { Threat } from '../../../src/chess/types';
import './helpers';

let engine: Engine;
beforeAll(() => {
  engine = createEngine();
});

const line = (text: string): string[] => (text ? text.split(' ') : []);
const sq = parseSquare;
const brief = (t: Threat): string => `${t.kind} ${t.uci} ${t.targets.map((x) => x.type + squareName(x.square)).sort().join(',')}`;
// 時間は長めに取る。ほかの試験とCPUを取り合うと、ふだんの 0.26 秒では、読みがまれに足りなくなる
const threatsOf = (startFen: string | undefined, moves = ''): Threat[] => engine.threats({ startFen, moves: line(moves), timeMs: 1000 });

describe('threats: 次に何を狙われている？', { timeout: 30_000 }, () => {
  it('1手詰めの狙いを最優先で伝える', () => {
    const [top] = threatsOf(undefined, 'e2e4 e7e5 f1c4 b8c6 d1h5');
    expect(top).toMatchObject({ kind: 'mate', uci: 'h5f7', attacker: 'q', mateIn: 1, from: sq('h5'), to: sq('f7') });
    expect(top.targets).toEqual([{ square: sq('e8'), type: 'k' }]);
  });

  it('2手以上かかる詰みの狙いにも気づく', () => {
    // 黒がパスすると、クイーンとルークで階段状に詰まされる
    const [top] = threatsOf('6k1/8/8/8/8/8/R7/1Q5K b - - 0 1');
    expect(top.kind).toBe('mate');
    expect(top.mateIn).toBeGreaterThanOrEqual(1);
    expect(top.mateIn).toBeLessThanOrEqual(3);
  });

  it('ただで取られる駒を伝える', () => {
    expect(threatsOf('rnbqk1nr/pppp1ppp/8/2b1p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 1', 'b2b4').map(brief)[0]).toBe('capture b4c5 bc5');
    // 守られていても、安い駒に取られるなら損
    expect(threatsOf('r1bqkbnr/ppp2ppp/2n5/3p4/3P4/2NB1N2/PPP2PPP/R1BQK2R b KQkq - 0 1', 'd8d6 c3b5').map(brief)).toContain('capture b5d6 qd6');
  });

  it('アンパッサンで取られるポーンは、実際に立っているマスで示す', () => {
    const found = threatsOf('4k3/8/8/8/3p4/8/2P5/4K2R w - - 0 1', 'c2c4');
    expect(found.every((t) => t.targets.every((x) => new Game('4k3/8/8/8/2Pp4/8/8/4K2R b - c3 0 1').pieceAt(x.square) !== null))).toBe(true);
  });

  it('ナイトの両取りを、狙われている駒ごと伝える', () => {
    const found = threatsOf('r1bqkbnr/pppp1ppp/8/4p3/3nP3/2N5/PPPP1PPP/R1B1KBNR w KQkq - 0 1');
    expect(brief(found[0])).toBe('fork d4c2 ke1,ra1');
  });

  it('昇格の狙いを伝える', () => {
    const [top] = threatsOf('6k1/8/8/8/8/8/p5PP/6K1 w - - 0 1');
    expect(top).toMatchObject({ kind: 'promotion', uci: 'a2a1q', attacker: 'p' });
    expect(top.lossCp).toBeGreaterThan(500);
  });

  it('王手されているときは、まず王手をかけている駒を答える', () => {
    const found = threatsOf('r3k3/8/8/8/8/8/2n5/R3K3 w - - 0 1');
    expect(found[0]).toMatchObject({ kind: 'check', from: sq('c2'), to: sq('e1'), attacker: 'n' });
    expect(found.map(brief)).toContain('fork c2a1 ke1,ra1');
  });

  it('両王手なら、両方の駒を答える', () => {
    // 黒ナイトが動いて、後ろのルークからも王手が入った形
    const found = threatsOf('4r1k1/8/8/8/8/5n2/8/4K3 w - - 0 1').filter((t) => t.kind === 'check');
    expect(found.map((t) => squareName(t.from)).sort()).toEqual(['e8', 'f3']);
  });

  it.each([
    ['初期配置', undefined, ''],
    ['守られたポーンに、クイーンが当たっているだけ', 'rnb1kbnr/pppp1ppp/8/4p3/4P2q/2N5/PPPP1PPP/R1BQKBNR w KQkq - 0 1', ''],
    ['定跡どおりのイタリアン', undefined, 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d3 d7d6'],
    ['同じ値段の駒どうしが、守られて向かい合っている', undefined, 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5 a4b3 d7d6'],
    ['守られたルークどうしの向かい合い', '2kr4/5ppp/8/8/8/8/5PPP/2KR4 w - - 0 1', ''],
    ['裸のキングだけの相手', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', ''],
  ])('間違った警告を出さない: %s', (_, startFen, moves) => {
    expect(threatsOf(startFen, moves).map(brief)).toEqual([]);
  });

  it('報告する手は、手番を渡したときに相手が本当に指せる手', () => {
    const game = new Game();
    for (const uci of line('e2e4 e7e5 d2d4 e5d4 c2c3 d4c3 f1c4 c3b2 c1b2 d8g5 g1f3 g5g2 h1g1 g2h3')) game.move(uci);
    const found = threatsOf(undefined, game.uciMoves().join(' '));
    const parts = game.fen().split(' ');
    const passed = new Game([parts[0], 'b', parts[2], '-', '0', '1'].join(' '));
    for (const t of found) expect(passed.legalMoves().map((m) => m.uci)).toContain(t.uci);
  });

  it('件数と時間の指定を守る', () => {
    const startFen = 'r3k2r/8/8/3Q4/8/8/8/R3K2R b KQkq - 0 1';
    expect(engine.threats({ startFen, moves: [], max: 1 })).toHaveLength(1);
    const t = performance.now();
    engine.threats({ startFen, moves: [], timeMs: 80 });
    expect(performance.now() - t).toBeLessThan(200);
  });

  it('終わった対局では何も返さない', () => {
    expect(threatsOf(undefined, 'f2f3 e7e5 g2g4 d8h4')).toEqual([]);
  });
});

describe('suggest: 良い手の紹介', () => {
  // 時間は長めに取る。ほかの試験とCPUを取り合うと、ふだんの 0.4 秒では、点を付け終わらない手がまれに抜ける
  const tagsOf = (startFen: string | undefined, moves: string, uci: string): string[] =>
    engine.suggest({ startFen, moves: line(moves), count: 40, timeMs: 1600 }).find((s) => s.uci === uci)?.tags ?? [];

  it('詰みがあれば、詰みだけを勧める', () => {
    const found = engine.suggest({ startFen: '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', moves: [] });
    expect(found[0]).toMatchObject({ uci: 'a1a8', mateIn: 1 });
    expect(found[0].tags).toEqual(expect.arrayContaining(['mate', 'check']));
    expect(found.every((s) => s.mateIn !== undefined && s.mateIn > 0)).toBe(true);
  });

  it('手の理由を札で示す', () => {
    expect(tagsOf('rnbqkb1r/pppppppp/8/8/4n3/3P4/PPP1PPPP/RNBQKBNR w KQkq - 0 1', '', 'd3e4')).toContain('win-piece');
    expect(tagsOf(undefined, 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8c5', 'e1g1')).toContain('castle');
    expect(tagsOf(undefined, 'e2e4 e7e5', 'g1f3')).toEqual(expect.arrayContaining(['develop', 'attack']));
    expect(tagsOf('8/P5k1/8/8/8/8/8/6K1 w - - 0 1', '', 'a7a8q')).toContain('promote');
    expect(tagsOf('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', '', 'd5c7')).toEqual(expect.arrayContaining(['fork', 'check']));
    // b4 で追われたビショップを逃がす
    expect(tagsOf('rnbqk1nr/pppp1ppp/8/2b1p3/1P2P3/5N2/P1PP1PPP/RNBQKB1R b KQkq - 0 1', '', 'c5b6')).toContain('escape');
  }, 30_000);

  it('指定した件数までの、互いに近い点の合法手を返す', () => {
    const game = new Game();
    const found = engine.suggest({ moves: [], count: 3 });
    expect(found).toHaveLength(3);
    for (const s of found) {
      expect(game.isLegal({ from: sq(s.uci.slice(0, 2)), to: sq(s.uci.slice(2, 4)) })).toBe(true);
      expect(s.tags.length).toBeGreaterThan(0);
      expect(s.scoreCp).toBeGreaterThan(-100);
    }
  });
});

describe('judge: 直前の1手の採点', () => {
  it('良い手は損なし、駒を捨てる手は大きな損と相手の返し手つき', () => {
    expect(engine.judge({ moves: line('e2e4 e7e5 g1f3') }).lossCp).toBeLessThan(40);
    const bad = engine.judge({ moves: line('e2e4 e7e5 d1h5 b8c6 h5e5') });
    expect(bad.lossCp).toBeGreaterThan(500);
    expect(bad.replyUci).toBe('c6e5');
    expect(bad.bestUci).not.toBe('h5e5');
    expect(bad.allowsMateIn).toBeUndefined();
  });

  it('詰みを許した手には手数がつく', () => {
    expect(engine.judge({ moves: line('f2f3 e7e5 g2g4') })).toMatchObject({ allowsMateIn: 1, replyUci: 'd8h4' });
  });

  it('詰ませた手は最善', () => {
    const j = engine.judge({ moves: line('f2f3 e7e5 g2g4 d8h4') });
    expect(j).toMatchObject({ lossCp: 0, bestUci: 'd8h4' });
    expect(j.playedCp).toBeGreaterThan(90000);
  });
});

describe('evaluate: 白から見た形勢', () => {
  it('手番に関係なく、白が良ければ正になる', () => {
    expect(engine.evaluate({ startFen: '4k3/8/8/8/8/8/8/Q3K3 w - - 0 1', moves: [] }).scoreCp).toBeGreaterThan(500);
    expect(engine.evaluate({ startFen: '4k3/8/8/8/8/8/8/Q3K3 b - - 0 1', moves: [] }).scoreCp).toBeGreaterThan(500);
    expect(engine.evaluate({ startFen: 'q3k3/8/8/8/8/8/8/4K3 w - - 0 1', moves: [] }).scoreCp).toBeLessThan(-500);
  });

  it('詰みの手数も白から見た符号にする', () => {
    expect(engine.evaluate({ startFen: '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', moves: [] }).mateIn).toBe(1);
    expect(engine.evaluate({ startFen: 'r3k3/8/8/8/8/8/5PPP/6K1 b - - 0 1', moves: [] }).mateIn).toBe(-1);
    expect(engine.evaluate({ moves: line('f2f3 e7e5 g2g4 d8h4') })).toEqual({ scoreCp: -100000, mateIn: 0 });
    expect(engine.evaluate({ startFen: '7k/8/8/8/8/8/5q2/7K w - - 0 1', moves: [] })).toEqual({ scoreCp: 0 });
  });
});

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
    const t = performance.now();
    const points = engine.review({ moves: lost, playerColor: 'w' }, (done, all) => {
      steps.push(done);
      total = all;
    });
    expect(performance.now() - t).toBeLessThan(8000);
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
    const points = engine.review({ moves, playerColor: 'b', timeMs: 800 });
    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({ ply: 5, played: 'g8f6', theme: 'allowed-mate', focus: [sq('e8')] });
    expect(points[0].refutation[0]).toBe('h5f7');
  });

  it('早くに大きく崩れた一局でも、駒を失った場面を2つ目の分岐点として返す', () => {
    // 白が3手目にクイーン、5手目にナイトをただで渡す。2つ目のミスは、勝率にはほとんど響かない
    const moves = line('e2e4 e7e5 d1h5 b8c6 h5f7 e8f7 g1f3 g8f6 f3e5 c6e5 d2d4 e5c6');
    const t = performance.now();
    const points = engine.review({ moves, playerColor: 'w', timeMs: 2500 });
    expect(performance.now() - t).toBeLessThan(5000);
    expect(points.map((p) => [p.ply, p.played, p.theme])).toEqual([[4, 'h5f7', 'hung-piece'], [8, 'f3e5', 'hung-piece']]);
    expect(points[1].bestCp - points[1].playedCp).toBeGreaterThanOrEqual(150);
  });

  it('負けが決まった後でも、小さな損は分岐点に数えない', () => {
    // クイーンを失った後は、目立つ損のない手だけを指している
    const moves = line('e2e4 e7e5 d1h5 b8c6 h5f7 e8f7 g1f3 g8f6 b1c3 f8c5 f1c4 d7d5 c4b3 h8f8 e1g1 f7g8');
    const points = engine.review({ moves, playerColor: 'w', timeMs: 2000 });
    expect(points[0]).toMatchObject({ ply: 4, played: 'h5f7' });
    for (const p of points.slice(1)) expect(p.bestCp - p.playedCp).toBeGreaterThanOrEqual(150);
  });

  it('短い対局・見どころのない対局・途中局面からの対局でも壊れない', () => {
    expect(engine.review({ moves: [], playerColor: 'w', timeMs: 100 })).toEqual([]);
    expect(engine.review({ moves: line('e2e4 e7e5 g1f3 b8c6'), playerColor: 'w', timeMs: 300 })).toEqual([]);
    const startFen = 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1';
    expect(() => engine.review({ startFen, moves: line('e7e5 e2e4'), playerColor: 'b', timeMs: 200 })).not.toThrow();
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
