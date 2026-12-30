import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Engine, createEngine } from '../../../src/chess/engine/engine';
import { Game, parseSquare, squareName } from '../../../src/chess/rules';
import type { Threat } from '../../../src/chess/types';
import { clock, realClock } from './helpers';

let engine: Engine;
beforeAll(() => {
  engine = createEngine();
});

beforeEach(() => clock(0));
afterEach(realClock);

const line = (text: string): string[] => (text ? text.split(' ') : []);
const sq = parseSquare;
const brief = (t: Threat): string => `${t.kind} ${t.uci} ${t.targets.map((x) => x.type + squareName(x.square)).sort().join(',')}`;
const threatsOf = (startFen: string | undefined, moves = ''): Threat[] => engine.threats({ startFen, moves: line(moves) });

describe('threats: 次に何を狙われている？', () => {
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

  it('件数の指定を守る', () => {
    expect(engine.threats({ startFen: 'r3k2r/8/8/3Q4/8/8/8/R3K2R b KQkq - 0 1', moves: [], max: 1 })).toHaveLength(1);
  });

  it('終わった対局では何も返さない', () => {
    expect(threatsOf(undefined, 'f2f3 e7e5 g2g4 d8h4')).toEqual([]);
  });
});

describe('suggest: 良い手の紹介', () => {
  const tagsOf = (startFen: string | undefined, moves: string, uci: string): string[] =>
    engine.suggest({ startFen, moves: line(moves), count: 40 }).find((s) => s.uci === uci)?.tags ?? [];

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
  });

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
