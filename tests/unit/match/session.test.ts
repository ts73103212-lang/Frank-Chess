import { describe, expect, it, vi } from 'vitest';
import type { MoveJudge, Suggestion, ThinkResult, Threat, TurningPoint } from '../../../src/chess/types';
import { Game } from '../../../src/chess/rules';
import type { SavedGame } from '../../../src/core/save';
import { MatchSession, newGame, strengthOf, type EngineLike, type SessionEvent } from '../../../src/match/session';
import { STORY_GAMES } from '../../../src/data/storyGames';

const opts = (o: Partial<SavedGame['options']> = {}): SavedGame['options'] => ({
  level: 'easy', side: 'w', handicap: 'none', teacher: false, hints: true, undo: true, base: 0, inc: 0, ...o,
});
const abort = (): Error => Object.assign(new Error('cancel'), { name: 'AbortError' });

/** 台本どおりに指す代役。取り消されると、本物と同じく AbortError で終わる */
class FakeEngine implements EngineLike {
  plays: string[] = [];
  judged: Partial<MoveJudge>[] = [];
  threatList: Threat[] = [];
  suggestions: Suggestion[] = [];
  points: TurningPoint[] = [];
  hold = false;
  failNext = 0;
  calls: string[] = [];
  evals = 0;
  private waiting: { reject: (e: Error) => void }[] = [];
  private run<T>(name: string, f: () => T): Promise<T> {
    this.calls.push(name);
    if (this.failNext > 0) {
      this.failNext--;
      return Promise.reject(new Error('worker died'));
    }
    if (this.hold) return new Promise<T>((_, reject) => this.waiting.push({ reject }));
    return Promise.resolve().then(f);
  }
  think(req: { startFen?: string; moves: string[] }): Promise<ThinkResult> {
    return this.run('think', () => {
      const uci = this.plays.shift() ?? Game.fromMoves(req.startFen, req.moves).legalMoves()[0].uci;
      return { uci, scoreCp: 0, depth: 1, nodes: 1, timeMs: 1, pv: [uci], candidates: [], fromBook: false };
    });
  }
  judge(): Promise<MoveJudge> {
    return this.run('judge', () => ({ bestCp: 0, playedCp: 0, lossCp: 0, bestUci: 'a2a3', ...(this.judged.shift() ?? {}) }));
  }
  threats(): Promise<Threat[]> {
    return this.run('threats', () => this.threatList);
  }
  suggest(): Promise<Suggestion[]> {
    return this.run('suggest', () => this.suggestions);
  }
  evaluate(): Promise<{ scoreCp: number }> {
    return this.run('evaluate', () => ({ scoreCp: this.evals }));
  }
  review(): Promise<TurningPoint[]> {
    return this.run('review', () => this.points);
  }
  tryMove(): Promise<never> {
    return Promise.reject(new Error('unused'));
  }
  cancel(): void {
    const w = this.waiting;
    this.waiting = [];
    this.hold = false;
    w.forEach((x) => x.reject(abort()));
  }
}

function setup(o: Partial<SavedGame['options']> = {}, init: Partial<SavedGame> = {}) {
  const engine = new FakeEngine();
  const saves: (SavedGame | null)[] = [];
  const log: SessionEvent[] = [];
  const saved: SavedGame = { ...newGame('daniele', 'free', opts(o), 7, 1000), ...init };
  const s = new MatchSession({ saved, engine, onSave: (g) => saves.push(g && structuredClone(g)), wait: () => Promise.resolve() });
  s.on = (e) => log.push(e);
  return { engine, saves, log, s };
}
const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
const mv = (u: string) => ({ from: (u.charCodeAt(0) - 97) + (+u[1] - 1) * 8, to: (u.charCodeAt(2) - 97) + (+u[3] - 1) * 8, promotion: u[4] as 'q' | undefined });

describe('対局の進行', () => {
  it('自分が指すと相手が考え、指し返すと手番が戻る', async () => {
    const { s, engine, log } = setup();
    engine.plays = ['e7e5'];
    s.start();
    expect(s.phase).toBe('mine');
    expect(s.play(mv('e2e4'))).toBe(true);
    expect(s.phase).toBe('foe');
    await settle();
    expect(s.phase).toBe('mine');
    expect(s.game.uciMoves()).toEqual(['e2e4', 'e7e5']);
    expect(log.filter((e) => e.type === 'move').map((e) => (e.type === 'move' ? [e.move.uci, e.by] : 0))).toEqual([['e2e4', 'me'], ['e7e5', 'foe']]);
  });

  it('反則の手・相手の番の手は受け付けない', async () => {
    const { s, engine } = setup();
    s.start();
    expect(s.play(mv('e2e5'))).toBe(false);
    engine.hold = true;
    s.play(mv('e2e4'));
    expect(s.play(mv('d2d4'))).toBe(false);
    expect(s.game.uciMoves()).toEqual(['e2e4']);
  });

  it('黒を持つと相手から始まる', async () => {
    const { s, engine } = setup({ side: 'b' });
    engine.plays = ['d2d4'];
    s.start();
    expect(s.phase).toBe('foe');
    await settle();
    expect(s.game.uciMoves()).toEqual(['d2d4']);
    expect(s.phase).toBe('mine');
  });

  it('1手ごとに保存される（相手の手も）', async () => {
    const { s, engine, saves } = setup();
    engine.plays = ['e7e5'];
    s.start();
    s.play(mv('e2e4'));
    expect(saves.at(-1)?.moves).toEqual(['e2e4']);
    await settle();
    expect(saves.at(-1)?.moves).toEqual(['e2e4', 'e7e5']);
  });
});

describe('指すまでの間を、場面の側で決める（pace）', () => {
  it('約束が終わるまで指さず、終わったら指す。undefined なら、いつもの間', async () => {
    const { s, engine } = setup();
    engine.plays = ['e7e5', 'b8c6'];
    let go = (): void => undefined;
    s.pace = () => new Promise<void>((ok) => (go = ok));
    s.start();
    s.play(mv('e2e4'));
    await settle();
    expect([s.phase, s.game.ply]).toEqual(['foe', 1]);
    go();
    await settle();
    expect([s.phase, s.game.ply]).toEqual(['mine', 2]);
    s.pace = () => undefined;
    s.play(mv('g1f3'));
    await settle();
    expect(s.game.ply).toBe(4);
  });
  it('待っている間に「待った」をしたら、古い手は指さない', async () => {
    const { s, engine } = setup();
    engine.plays = ['e7e5'];
    let go = (): void => undefined;
    s.pace = () => new Promise<void>((ok) => (go = ok));
    s.start();
    s.play(mv('e2e4'));
    await settle();
    s.undo();
    go();
    await settle();
    expect(s.game.ply).toBe(0);
  });
});

describe('中断と再開', () => {
  it('自分の番で閉じれば、自分の番から', () => {
    const { s, engine } = setup({}, { moves: ['e2e4', 'e7e5'] });
    s.start();
    expect(s.phase).toBe('mine');
    expect(s.game.turn).toBe('w');
    expect(engine.calls).not.toContain('think');
  });

  it('相手が考えている間に閉じれば、相手の番から考え直す', async () => {
    const { s, engine } = setup({}, { moves: ['e2e4'] });
    engine.plays = ['c7c5'];
    s.start();
    expect(s.phase).toBe('foe');
    await settle();
    expect(s.game.uciMoves()).toEqual(['e2e4', 'c7c5']);
    expect(s.phase).toBe('mine');
  });

  it('壊れた手順は、読めるところまで戻す', () => {
    const { s } = setup({}, { moves: ['e2e4', 'e7e5', 'e4e9', 'xx'] });
    expect(s.game.uciMoves()).toEqual(['e2e4', 'e7e5']);
  });

  it('残り時間も引き継ぐ', () => {
    const { s } = setup({ base: 300 }, { moves: ['e2e4', 'e7e5'], clock: { w: 12000, b: 34000 } });
    s.start();
    s.tick(2);
    expect(s.clock).toEqual({ w: 10000, b: 34000 });
  });

  it('決着した局は記録から消える', async () => {
    const { s, saves, log, engine } = setup({}, { moves: ['f2f3', 'e7e5', 'g2g4'] });
    engine.plays = ['d8h4'];
    s.start();
    await settle();
    expect(s.phase).toBe('over');
    expect(saves.at(-1)).toBeNull();
    const end = log.find((e) => e.type === 'over');
    expect(end).toMatchObject({ type: 'over', result: 'loss', reason: 'checkmate' });
  });
});

describe('待った', () => {
  it('自分の番なら、相手の手と自分の手を戻す', async () => {
    const { s, engine } = setup();
    engine.plays = ['e7e5'];
    s.start();
    s.play(mv('e2e4'));
    await settle();
    expect(s.canUndo).toBe(true);
    s.undo();
    expect(s.game.uciMoves()).toEqual([]);
    expect(s.phase).toBe('mine');
    expect(s.saved.undos).toBe(1);
  });

  it('相手が考えている間でも戻せて、遅れてきた手は捨てる', async () => {
    const { s, engine } = setup();
    engine.hold = true;
    s.start();
    s.play(mv('e2e4'));
    s.undo();
    await settle();
    expect(s.game.uciMoves()).toEqual([]);
    expect(s.phase).toBe('mine');
  });

  it('黒番の1手目より前には戻せない', async () => {
    const { s, engine } = setup({ side: 'b' });
    engine.plays = ['e2e4'];
    s.start();
    await settle();
    expect(s.canUndo).toBe(false);
  });

  it('設定で切れる', async () => {
    const { s } = setup({ undo: false });
    s.start();
    s.play(mv('e2e4'));
    await settle();
    expect(s.canUndo).toBe(false);
  });
});

describe('先生モード', () => {
  it('大きな損なら相手は待ち、考えなおすと1手だけ戻る', async () => {
    const { s, engine, log } = setup({ teacher: true });
    engine.judged = [{ lossCp: 480, bestCp: 30, playedCp: -450, replyUci: 'd8h4' }];
    s.start();
    s.play(mv('e2e4'));
    await settle();
    expect(s.phase).toBe('ask');
    expect(log.some((e) => e.type === 'warn')).toBe(true);
    expect(engine.calls).not.toContain('think');
    s.answerWarn(true);
    expect(s.phase).toBe('mine');
    expect(s.game.uciMoves()).toEqual([]);
  });

  it('このままいく、なら相手が考えはじめる', async () => {
    const { s, engine } = setup({ teacher: true });
    engine.judged = [{ lossCp: 480, bestCp: 30, playedCp: -450 }];
    engine.plays = ['e7e5'];
    s.start();
    s.play(mv('e2e4'));
    await settle();
    s.answerWarn(false);
    await settle();
    expect(s.game.uciMoves()).toEqual(['e2e4', 'e7e5']);
  });

  it('小さな損や、もう大差がついている時は口をはさまない', async () => {
    const { s, engine } = setup({ teacher: true });
    engine.judged = [{ lossCp: 90, bestCp: 40, playedCp: -50 }, { lossCp: 700, bestCp: -1500, playedCp: -2200 }];
    engine.plays = ['e7e5', 'd7d5'];
    s.start();
    s.play(mv('e2e4'));
    await settle();
    s.play(mv('d2d4'));
    await settle();
    expect(s.game.uciMoves()).toHaveLength(4);
  });

  it('同じ局面で続けて止めるのは2回まで', async () => {
    const { s, engine } = setup({ teacher: true });
    engine.judged = [{ lossCp: 500, playedCp: -500 }, { lossCp: 500, playedCp: -500 }, { lossCp: 500, playedCp: -500 }];
    engine.plays = ['e7e5'];
    s.start();
    for (const u of ['e2e4', 'd2d4']) {
      s.play(mv(u));
      await settle();
      s.answerWarn(true);
    }
    s.play(mv('g2g4'));
    await settle();
    expect(s.game.uciMoves()).toEqual(['g2g4', 'e7e5']);
  });
});

describe('時計', () => {
  it('手番の側だけが減り、指すと加算される', async () => {
    const { s, engine } = setup({ base: 60, inc: 2 });
    engine.hold = true;
    s.start();
    s.tick(5);
    expect(s.clock).toEqual({ w: 55000, b: 60000 });
    s.play(mv('e2e4'));
    expect(s.clock).toEqual({ w: 57000, b: 60000 });
    s.tick(3);
    expect(s.clock).toEqual({ w: 57000, b: 57000 });
  });

  it('時間切れで負け', () => {
    const { s, log } = setup({ base: 10 });
    s.start();
    s.tick(10.5);
    expect(s.phase).toBe('over');
    expect(log.at(-1)).toMatchObject({ type: 'over', result: 'loss', reason: 'timeout' });
  });

  it('止めている間は減らない', () => {
    const { s } = setup({ base: 60 });
    s.start();
    s.paused = true;
    s.tick(5);
    expect(s.clock!.w).toBe(60000);
  });

  it('先生に止められている間も減らない', async () => {
    const { s, engine } = setup({ base: 60, teacher: true });
    engine.judged = [{ lossCp: 480, bestCp: 30, playedCp: -450 }];
    s.start();
    s.play(mv('e2e4'));
    await settle();
    s.tick(20);
    expect(s.clock).toEqual({ w: 60000, b: 60000 });
  });
});

describe('終わり方', () => {
  it('投了', () => {
    const { s, log } = setup();
    s.start();
    s.resign();
    expect(log.at(-1)).toMatchObject({ type: 'over', result: 'loss', reason: 'resign' });
  });

  it('3回同じ局面なら申告できて、引き分けになる', async () => {
    const { s, engine, log } = setup({}, { moves: ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1'] });
    engine.plays = ['f6g8'];
    engine.evals = 0;
    s.start();
    await settle();
    expect(s.drawOffer()).toMatchObject({ kind: 'threefold' });
    s.claimDraw();
    expect(log.at(-1)).toMatchObject({ type: 'over', result: 'draw', reason: 'threefold' });
  });

  it('自分が詰ませれば勝ち', () => {
    const { s, log } = setup({}, { moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6'] });
    s.start();
    s.play(mv('h5f7'));
    expect(log.at(-1)).toMatchObject({ type: 'over', result: 'win', reason: 'checkmate', winner: 'w' });
  });
});

describe('相手の強さ', () => {
  const foes = ['daniele', 'tito', 'adriano'] as const;
  it('物語では、相手ごとに決めた強さ。「ふつう」「つよい」を選んだら、その強さ。旅の終わりの兄は、いつも本気', () => {
    for (const level of ['easy', 'normal', 'hard'] as const) expect(strengthOf(newGame('daniele', 'story', opts({ level }), 1)).id).toBe('daniele-ex');
    for (const foe of foes.slice(1)) {
      expect(strengthOf(newGame(foe, 'story', opts(), 1)).id).toBe(STORY_GAMES[foe].profile);
      for (const level of ['normal', 'hard'] as const) expect(strengthOf(newGame(foe, 'story', opts({ level }), 1)).id).toBe(`${foe}-${level}`);
    }
  });
  it('フリーバトルでは、だれが相手でも3段階から選べて、上ほど深く読む', () => {
    for (const foe of foes) {
      const [a, b, c] = (['easy', 'normal', 'hard'] as const).map((level) => strengthOf(newGame(foe, 'free', opts({ level }), 1)));
      expect([a.id, b.id, c.id]).toEqual([`${foe}-easy`, `${foe}-normal`, `${foe}-hard`]);
      const nodes = [a, b, c].map((q) => q.strength.nodes ?? 0);
      expect(nodes[0]).toBeGreaterThan(0);
      expect(nodes[1]).toBeGreaterThan(nodes[0]);
      expect(nodes[2]).toBeGreaterThan(nodes[1]);
    }
  });
});

describe('AIの不調', () => {
  it('1度の失敗は、もう一度考え直す', async () => {
    const { s, engine } = setup();
    engine.failNext = 1;
    engine.plays = ['e7e5'];
    s.start();
    s.play(mv('e2e4'));
    await settle();
    expect(s.game.uciMoves()).toEqual(['e2e4', 'e7e5']);
  });

  it('続けて失敗しても、合法な手で対局は続く', async () => {
    const { s, engine } = setup();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    engine.failNext = 5;
    s.start();
    s.play(mv('e2e4'));
    await settle();
    expect(s.game.uciMoves()).toHaveLength(2);
    expect(s.phase).toBe('mine');
  });
});

describe('ヒント', () => {
  it('狙いを1つ返し、使った回数を数える', async () => {
    const { s, engine } = setup();
    engine.threatList = [{ kind: 'mate', uci: 'd8h4', from: 59, to: 31, attacker: 'q', targets: [], lossCp: 9000, mateIn: 1 }];
    s.start();
    expect(await s.threat()).toMatchObject({ kind: 'mate' });
    expect(s.saved.hintsUsed).toBe(1);
  });

  it('読んでいる途中で指したら、古いヒントは出さない', async () => {
    const { s, engine } = setup();
    s.start();
    engine.hold = true;
    const p = s.threat();
    s.play(mv('e2e4'));
    await settle();
    expect(await p).toBeUndefined();
  });
});

describe('駒落ち', () => {
  it('兄のクイーン落ちで始まる', () => {
    const { s } = setup({ handicap: 'queen' });
    expect(s.game.pieceAt(59)).toBeNull();
    const { s: b } = setup({ handicap: 'queen', side: 'b' });
    expect(b.game.pieceAt(3)).toBeNull();
    expect(b.game.pieceAt(59)?.type).toBe('q');
  });
  it('ルーク落ちは、その側にキャスリングできない', () => {
    const { s } = setup({ handicap: 'rook' });
    expect(s.game.pieceAt(56)).toBeNull();
    expect(s.game.fen()).toContain(' w KQk ');
  });
});
