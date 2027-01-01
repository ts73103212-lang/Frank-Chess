// 対局の進行役。画面を持たず、手番・時計・AI・保存・待った・助言だけを受け持つ。

import { profileFor } from '../chess/profiles';
import { Game, squareName, START_FEN } from '../chess/rules';
import type {
  AiProfile, Color, DrawReason, Effort, EndReason, GameRef, Move, MoveInput, MoveJudge, Suggestion, ThinkRequest, ThinkResult, Threat, TryResult, TurningPoint,
} from '../chess/types';
import { modelOf } from '../characters/coat';
import type { MatchOptions, OpponentId, SavedGame } from '../core/save';
import { STORY_GAMES } from '../data/storyGames';

/** 進行役が使うAIの窓口。EngineClient がそのまま当てはまる */
export interface EngineLike {
  think(req: ThinkRequest): Promise<ThinkResult>;
  threats(req: GameRef & Partial<Effort> & { max?: number }): Promise<Threat[]>;
  suggest(req: GameRef & Partial<Effort> & { count?: number }): Promise<Suggestion[]>;
  judge(req: GameRef & Partial<Effort>): Promise<MoveJudge>;
  evaluate(req: GameRef & Partial<Effort>): Promise<{ scoreCp: number; mateIn?: number }>;
  review(req: GameRef & Partial<Effort> & { playerColor: Color; max?: number }, onProgress?: (d: number, t: number) => void): Promise<TurningPoint[]>;
  tryMove(req: { fen: string; uci: string; best?: string; playedUci?: string } & Partial<Effort>): Promise<TryResult>;
  cancel(): void;
}

export type MatchResult = 'win' | 'loss' | 'draw';
export type Phase =
  | 'mine' // 自分の番
  | 'check' // 先生が自分の手を見ている
  | 'ask' // 先生が「もう一回見てごらん」と待っている
  | 'foe' // 相手が考えている
  | 'over';

export type SessionEvent =
  | { type: 'phase'; phase: Phase }
  | { type: 'move'; move: Move; by: 'me' | 'foe'; think?: ThinkResult }
  | { type: 'warn'; judge: MoveJudge; move: Move }
  | { type: 'undo'; count: number }
  | { type: 'eval'; mine: number }
  | { type: 'over'; result: MatchResult; reason: EndReason; winner: Color | null };

export interface SessionOptions {
  saved: SavedGame;
  engine: EngineLike;
  onSave: (g: SavedGame | null) => void;
  /** 相手の手が早すぎないように置く間。試験では0にできる */
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
}

/** 相手の強さと棋風。物語では、慣れている子のほかは、相手ごとに決めた「さくさく進める」強さ。兄だけは、いつも本気 */
export function strengthOf(g: SavedGame): AiProfile {
  const { level } = g.options;
  return profileFor(g.mode === 'story' && (level === 'easy' || g.opponent === 'daniele') ? STORY_GAMES[g.opponent].profile : `${modelOf(g.opponent)}-${level}`);
}

/** 声をかける損の大きさ（センチポーン） */
const WARN_CP = 230;
/** 同じ局面で続けて声をかける回数 */
const WARN_MAX = 2;
const MATE = 90000;

export function startFenFor(o: MatchOptions): string | undefined {
  if (o.handicap === 'none') return undefined;
  const foeBlack = o.side === 'w';
  const drop = o.handicap === 'queen' ? 3 : 0;
  const cut = (row: string): string => {
    const c = [...row];
    c[drop] = '1';
    return c.join('');
  };
  const [b, w] = [foeBlack ? cut('rnbqkbnr') : 'rnbqkbnr', foeBlack ? 'RNBQKBNR' : cut('RNBQKBNR')];
  const right = o.handicap === 'rook' ? (foeBlack ? 'KQk' : 'Kkq') : 'KQkq';
  return `${b}/pppppppp/8/8/8/8/PPPPPPPP/${w} w ${right} - 0 1`;
}

export function newGame(opponent: OpponentId, mode: 'story' | 'free', options: MatchOptions, seed: number, now = Date.now()): SavedGame {
  return {
    opponent, mode, options, startFen: startFenFor(options), moves: [],
    clock: options.base > 0 ? { w: options.base * 1000, b: options.base * 1000 } : null,
    seed, undos: 0, hintsUsed: 0, startedAt: now,
  };
}

const isAbort = (e: unknown): boolean => e instanceof Error && e.name === 'AbortError';

export class MatchSession {
  readonly saved: SavedGame;
  readonly game: Game;
  readonly me: Color;
  readonly foe: Color;
  phase: Phase = 'mine';
  clock: { w: number; b: number } | null;
  /** メニューを開いている間など、時計を止める */
  paused = false;
  /** 場面の用意がすんで、一局が始まったか。それまで時計は進まない */
  private begun = false;
  on: (e: SessionEvent) => void = () => undefined;
  /** 自分から見た最新の形勢 */
  mine = 0;
  /** 相手が手を決めてから、指すまでの間を、場面の側で決めたいとき。undefined を返せば、いつもの間 */
  pace: ((r: ThinkResult) => Promise<void> | undefined) | null = null;
  private engine: EngineLike;
  private onSave: (g: SavedGame | null) => void;
  private wait: (ms: number) => Promise<void>;
  private now: () => number;
  /** 取り消し・待ったのたびに進む番号。古い返事を見分ける */
  private epoch = 0;
  private warned = new Map<string, number>();
  private saveAcc = 0;

  constructor(o: SessionOptions) {
    this.saved = o.saved;
    this.engine = o.engine;
    this.onSave = o.onSave;
    this.wait = o.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = o.now ?? (() => performance.now());
    this.me = o.saved.options.side;
    this.foe = this.me === 'w' ? 'b' : 'w';
    this.game = MatchSession.restore(o.saved);
    this.saved.moves = this.game.uciMoves();
    this.clock = o.saved.clock ? { ...o.saved.clock } : null;
  }

  /** 記録から局面を作り直す。読めない手があれば、その手前で止める */
  private static restore(g: SavedGame): Game {
    let game: Game;
    try {
      game = new Game(g.startFen ?? START_FEN);
    } catch {
      game = new Game();
      g.startFen = undefined;
    }
    for (const u of g.moves) {
      let ok: Move | null = null;
      try {
        ok = game.move(u);
      } catch {
        ok = null;
      }
      if (!ok) break;
    }
    return game;
  }

  get options(): MatchOptions {
    return this.saved.options;
  }
  get ref(): GameRef {
    return { startFen: this.saved.startFen, moves: this.game.uciMoves() };
  }
  get myTurn(): boolean {
    return this.game.turn === this.me;
  }

  start(): void {
    this.begun = true;
    if (this.game.status().over) return this.finish();
    if (this.myTurn) this.setPhase('mine');
    else void this.foeTurn();
  }

  private setPhase(p: Phase): void {
    this.phase = p;
    this.on({ type: 'phase', phase: p });
  }

  private store(): void {
    this.saved.moves = this.game.uciMoves();
    this.saved.clock = this.clock ? { w: Math.round(this.clock.w), b: Math.round(this.clock.b) } : null;
    this.onSave(this.saved);
  }
  /** 画面を離れる直前など、いまの残り時間も含めて書く */
  suspend(): void {
    if (this.phase !== 'over') this.store();
  }

  // ---------------------------------------------------------------- 指す

  play(m: MoveInput): boolean {
    if (this.phase !== 'mine' || !this.game.isLegal(m)) return false;
    const mover = this.game.turn;
    const move = this.game.move(m);
    if (!move) return false;
    this.epoch++;
    this.engine.cancel(); // 途中のヒントはもう古い
    if (this.clock) this.clock[mover] += this.options.inc * 1000;
    this.store();
    this.on({ type: 'move', move, by: 'me' });
    if (this.game.status().over) this.finish();
    else if (this.options.teacher) void this.teacher(move);
    else void this.foeTurn();
    return true;
  }

  private async teacher(move: Move): Promise<void> {
    const at = ++this.epoch;
    const moves = this.game.uciMoves(), key = moves.slice(0, -1).join(' ');
    if ((this.warned.get(key) ?? 0) >= WARN_MAX) return this.foeTurn();
    this.setPhase('check');
    let j: MoveJudge | null = null;
    try {
      j = await this.engine.judge(this.ref);
    } catch {
      j = null;
    }
    if (at !== this.epoch) return;
    if (j && this.shouldWarn(j)) {
      this.warned.set(key, (this.warned.get(key) ?? 0) + 1);
      this.setPhase('ask');
      this.on({ type: 'warn', judge: j, move });
      return;
    }
    return this.foeTurn();
  }

  private shouldWarn(j: MoveJudge): boolean {
    if (j.allowsMateIn !== undefined && j.allowsMateIn <= 2 && j.bestCp > -MATE) return true;
    if (j.lossCp < WARN_CP) return false;
    // もう大きく負けている・指した後もまだ大きく勝っているときは、水を差さない
    return j.bestCp > -900 && j.playedCp < 500;
  }

  /** 先生の問いへの返事。true=考えなおす */
  answerWarn(again: boolean): void {
    if (this.phase !== 'ask') return;
    if (!again) {
      void this.foeTurn();
      return;
    }
    this.epoch++;
    this.game.undo();
    this.store();
    this.on({ type: 'undo', count: 1 });
    this.setPhase('mine');
  }

  private async foeTurn(): Promise<void> {
    const at = ++this.epoch;
    this.setPhase('foe');
    const t0 = this.now();
    if (this.foeClaims()) return this.finish();
    let r: ThinkResult | null = null;
    const profile = strengthOf(this.saved);
    for (let i = 0; i < 2 && !r; i++) {
      try {
        r = await this.engine.think({ ...this.ref, profile, seed: this.saved.seed + this.game.ply });
      } catch (e) {
        if (at !== this.epoch || isAbort(e)) return;
      }
      if (at !== this.epoch) return;
    }
    // 1手に最低これだけは間を置く。早すぎると、何が起きたか見落とす
    const own = r ? this.pace?.(r) : undefined, rest = 620 + Math.min(500, this.game.legalMoves().length * 9) - (this.now() - t0);
    if (own) await own;
    else if (rest > 0) await this.wait(rest);
    if (at !== this.epoch) return;
    const mover = this.game.turn;
    let move = r ? this.game.move(r.uci) : null;
    if (!move) {
      // AIが動かない端末でも対局を止めない。取れる駒があれば取る程度の手を選ぶ
      console.warn('AIの手を得られなかったため、簡易な手で続けます');
      const list = this.game.legalMoves();
      const v = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 } as const;
      list.sort((a, b) => Number(b.mate) - Number(a.mate) || (b.captured ? v[b.captured] : 0) - (a.captured ? v[a.captured] : 0));
      move = this.game.move(list[0].uci);
    }
    if (!move) return;
    if (this.clock) this.clock[mover] += this.options.inc * 1000;
    if (r) this.setEval(-r.scoreCp);
    this.store();
    this.on({ type: 'move', move, by: 'foe', think: r ?? undefined });
    if (this.game.status().over) return this.finish();
    this.setPhase('mine');
  }

  private setEval(mine: number): void {
    this.mine = mine;
    this.on({ type: 'eval', mine });
  }

  /** 相手が不利なときは、相手も引き分けを申告する */
  private foeClaims(): boolean {
    const c = this.game.drawClaim();
    if (!(c.threefold || c.fifty) || this.mine < 150) return false;
    return this.game.claimDraw();
  }

  // ---------------------------------------------------------------- 待った

  get canUndo(): boolean {
    if (!this.options.undo || this.phase === 'over' || this.phase === 'ask') return false;
    const mine = this.game.history().filter((m) => m.color === this.me).length;
    return mine > 0;
  }

  undo(): void {
    if (!this.canUndo) return;
    this.epoch++;
    this.engine.cancel();
    let n = 0;
    do {
      this.game.undo();
      n++;
    } while (!this.myTurn);
    this.saved.undos++;
    this.store();
    this.on({ type: 'undo', count: n });
    this.setPhase('mine');
  }

  // ---------------------------------------------------------------- 時計

  tick(dt: number): void {
    if (!this.clock || !this.begun || this.paused || (this.phase !== 'mine' && this.phase !== 'foe')) return;
    const c = this.game.turn;
    this.clock[c] = Math.max(0, this.clock[c] - dt * 1000);
    this.saveAcc += dt;
    if (this.clock[c] <= 0) {
      this.epoch++;
      this.engine.cancel();
      this.game.timeout(c);
      this.finish();
    } else if (this.saveAcc > 5) {
      this.saveAcc = 0;
      this.store();
    }
  }

  // ---------------------------------------------------------------- 終わり方

  resign(): void {
    if (this.phase === 'over') return;
    this.epoch++;
    this.engine.cancel();
    this.game.resign(this.me);
    this.finish();
  }

  /** いま申告できる引き分け。手を指すことで成り立つ場合は、その手も返す */
  drawOffer(): { kind: 'threefold' | 'fifty'; move?: Move } | null {
    if (this.phase !== 'mine') return null;
    const c = this.game.drawClaim();
    if (c.threefold) return { kind: 'threefold' };
    if (c.fifty) return { kind: 'fifty' };
    for (const m of this.game.legalMoves()) {
      const d = this.game.drawClaimWithMove(m);
      if (d.threefold) return { kind: 'threefold', move: m };
      if (d.fifty) return { kind: 'fifty', move: m };
    }
    return null;
  }
  claimDraw(): boolean {
    const o = this.drawOffer();
    if (!o) return false;
    this.epoch++;
    if (!this.game.claimDraw(o.move)) return false;
    this.finish();
    return true;
  }

  private finish(): void {
    const s = this.game.status();
    this.epoch++;
    this.phase = 'over';
    this.onSave(null);
    this.on({ type: 'phase', phase: 'over' });
    this.on({ type: 'over', result: s.winner === null ? 'draw' : s.winner === this.me ? 'win' : 'loss', reason: s.reason ?? 'agreement', winner: s.winner });
  }

  // ---------------------------------------------------------------- 助言

  private async ask<T>(f: () => Promise<T>): Promise<T | undefined> {
    const at = this.epoch;
    try {
      const v = await f();
      return at === this.epoch ? v : undefined;
    } catch {
      return undefined;
    }
  }
  /** 次に何を狙われている？ 何も無ければ null、調べられなければ undefined */
  async threat(): Promise<Threat | null | undefined> {
    if (this.phase !== 'mine') return undefined;
    const r = await this.ask(() => this.engine.threats({ ...this.ref, max: 1 }));
    if (!r) return undefined;
    this.saved.hintsUsed++;
    return r[0] ?? null;
  }
  async suggest(): Promise<Suggestion | undefined> {
    if (this.phase !== 'mine') return undefined;
    const r = await this.ask(() => this.engine.suggest({ ...this.ref, count: 1 }));
    if (r?.length) this.saved.hintsUsed++;
    return r?.[0];
  }

  dispose(): void {
    this.epoch++;
    this.engine.cancel();
    this.on = () => undefined;
  }
}

/** 引き分けの理由の呼び名 */
export const DRAW_TEXT: Record<DrawReason, string> = {
  stalemate: '動かせる手がない（ステイルメイト）',
  insufficient: 'もう、どちらもメイトを作れない',
  fivefold: '同じ局面が5回あらわれた',
  seventyfive: '75手のあいだ、駒もポーンも動きがなかった',
  threefold: '同じ局面が3回あらわれた',
  fifty: '50手のあいだ、駒もポーンも動きがなかった',
  'timeout-insufficient': '時間切れ。でも相手にもメイトを作る駒がない',
  agreement: 'おたがいの合意',
};
export { squareName };
