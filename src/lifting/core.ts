// リフティング対決の決まりごと。画面にもこま数にも依存せず、すべて「経過時間」で判定する。
// 画面側は advance(今の時刻) と tap(押した時刻) を呼び、返ってきた出来事を演出にするだけ。

import { clamp, rng } from '../core/math';

export type Side = 'player' | 'rival';
export type Grade = 'perfect' | 'great' | 'good' | 'bad';
export type SpecialKind = 'spin' | 'tempo';
export type LiftLevel = 'easy' | 'normal' | 'hard';

/** 判定の幅(秒)。中心からのずれがこの値以内 */
export const WINDOW: Record<Grade, number> = { perfect: 0.055, great: 0.105, good: 0.165, bad: 0.23 };
/** 蹴った球が相手に届くまでの時間(秒) */
export const FLIGHT: Record<Grade, number> = { perfect: 0.78, great: 0.95, good: 1.2, bad: 1.42 };
/** 球の頂点の高さ(m) */
export const APEX: Record<Grade, number> = { perfect: 1.15, great: 1.55, good: 2.35, bad: 2.9 };
/** 早すぎる空振りのあと、足が戻るまでの時間。この間に押すとまた最初から数え直す */
export const LOCK = 0.3;
export const TARGET = 5;
export const STREAK = 3;

export interface Flight {
  from: Side;
  to: Side;
  t0: number;
  dur: number;
  apex: number;
  grade: Grade | 'serve';
  /** 横へのふくらみ(m) */
  curve: number;
  /** 着地点の横ずれ(m)。BAD の乱れ */
  off: number;
  special: SpecialKind | null;
  /** 緩急: 0 なら等速。大きいほど、はじめはゆっくり・あとから速い */
  warp: number;
}

export type LiftEvent =
  | { type: 'serve'; t: number; side: Side }
  | { type: 'kick'; t: number; side: Side; grade: Grade; delta: number; special: SpecialKind | null; rally: number }
  | { type: 'armed'; t: number; side: Side }
  | { type: 'whiff'; t: number; side: Side }
  | { type: 'miss'; t: number; side: Side; why: 'late' | 'none' }
  | { type: 'point'; t: number; side: Side; player: number; rival: number; rally: number }
  | { type: 'ready'; t: number; side: Side }
  | { type: 'over'; t: number; winner: Side };

export type LiftState = 'serve' | 'rally' | 'point' | 'over';

/** 相手の腕前: 蹴る時刻のずれの標準偏差(秒)。返球の質を決める */
const SIGMA: Record<LiftLevel, number> = { easy: 0.115, normal: 0.085, hard: 0.062 };
/** 相手が取りこぼす割合のもと */
const SLIP: Record<LiftLevel, number> = { easy: 0.062, normal: 0.03, hard: 0.015 };
/** 判定のやさしさ */
const EASE: Record<LiftLevel, number> = { easy: 1.18, normal: 1, hard: 1 };
/** 受ける球による、相手の取りこぼしやすさ。低く速い球ほど取りにくい */
const PRESSURE: Record<Grade | 'serve', number> = { perfect: 1.75, great: 1.1, good: 0.65, bad: 0.4, serve: 0.15 };

export interface LiftOptions {
  level: LiftLevel;
  seed: number;
  first?: Side;
  playerSpecial?: SpecialKind;
  rivalSpecial?: SpecialKind;
  /** 画面が目に届くまでの遅れ(秒)。押した時刻をこの分だけ戻して渡すので、失点の判断も同じだけ待つ */
  lag?: number;
}

export interface LiftStats {
  bestRally: number;
  perfect: number;
  great: number;
  good: number;
  bad: number;
  specials: number;
}

const other = (s: Side): Side => (s === 'player' ? 'rival' : 'player');

export function gradeOf(delta: number, ease = 1): Grade | null {
  const d = Math.abs(delta);
  // PERFECT の幅だけは、難易度でもラリーの長さでも変えない
  if (d <= WINDOW.perfect) return 'perfect';
  if (d <= WINDOW.great * ease) return 'great';
  if (d <= WINDOW.good * ease) return 'good';
  if (d <= WINDOW.bad * ease) return 'bad';
  return null;
}

/**
 * 押すのがいつも遅い（早い）ときの、設定「リフティングの判定」のおすすめ値(ミリ秒)。直すほどでなければ null。
 * 端末の音や画面の遅れも、本人のくせも、同じ1つの補正で合わせられる。
 */
export function suggestOffset(deltas: readonly number[], current: number): number | null {
  const n = deltas.length;
  if (n < 8) return null;
  const mean = deltas.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(deltas.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  // たまたまの偏りと見分けがつくときだけ
  if (Math.abs(mean) < 0.022 || Math.abs(mean) < (2.2 * sd) / Math.sqrt(n)) return null;
  const to = clamp(Math.round((current + mean * 1000) / 5) * 5, -100, 100);
  return to === current ? null : to;
}

export class LiftMatch {
  state: LiftState = 'serve';
  readonly score: Record<Side, number> = { player: 0, rival: 0 };
  server: Side;
  flight: Flight | null = null;
  rally = 0;
  readonly streak: Record<Side, number> = { player: 0, rival: 0 };
  readonly armed: Record<Side, boolean> = { player: false, rival: false };
  readonly stats: LiftStats = { bestRally: 0, perfect: 0, great: 0, good: 0, bad: 0, specials: 0 };
  readonly level: LiftLevel;
  winner: Side | null = null;
  t = 0;
  private lockUntil = -1;
  /** 相手が蹴る予定。球が飛び始めた時点で一度だけ決める（こま数で結果が変わらない） */
  private plan: { at: number; delta: number; grade: Grade | null } | null = null;
  private wait = 0;
  private rand: () => number;
  private readonly ease: number;
  private readonly lag: number;
  private specialOf: Record<Side, SpecialKind>;

  constructor(o: LiftOptions) {
    this.level = o.level;
    this.server = o.first ?? 'player';
    this.rand = rng(o.seed);
    this.ease = EASE[o.level];
    this.lag = o.lag ?? 0;
    this.specialOf = { player: o.playerSpecial ?? 'spin', rival: o.rivalSpecial ?? 'tempo' };
    this.wait = 1.1;
  }

  /** 正規乱数 */
  private gauss(): number {
    const u = Math.max(1e-9, this.rand()), v = this.rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /** ラリーが続くほど少しずつ速くなる倍率 */
  get pace(): number {
    return 1 - Math.min(0.32, this.rally * 0.02);
  }
  /** ラリーが続くほど判定も少しずつ細くなる。長引いた打ち合いに山場をつくる */
  get tight(): number {
    return this.ease * (1 - Math.min(0.5, Math.max(0, this.rally - 2) * 0.036));
  }

  get arrival(): number {
    return this.flight ? this.flight.t0 + this.flight.dur : Infinity;
  }
  /** 相手の次の動き。画面が、足を振る動きを先に始めるために使う。hit=false は取りこぼし */
  get rivalNext(): { at: number; hit: boolean; special: boolean } | null {
    const p = this.plan;
    return p ? { at: p.at, hit: !!p.grade, special: this.armed.rival && !!p.grade && p.grade !== 'bad' } : null;
  }
  /** 相手から始めるときの、蹴り出しの時刻 */
  get rivalServeAt(): number | null {
    return this.state === 'serve' && this.server === 'rival' ? this.wait : null;
  }
  /** いま、足が戻りきっていないか */
  locked(t = this.t): boolean {
    return t < this.lockUntil;
  }

  private launch(from: Side, t: number, grade: Grade | 'serve', special: SpecialKind | null): void {
    const g = grade === 'serve' ? 'good' : grade;
    let dur = grade === 'serve' ? 1.2 : Math.max(0.56, FLIGHT[g] * this.pace);
    let apex = APEX[g] * (0.55 + 0.45 * this.pace);
    let curve = (this.rand() - 0.5) * 0.24, off = 0, warp = 0;
    if (grade === 'bad') {
      off = (this.rand() < 0.5 ? -1 : 1) * (0.25 + this.rand() * 0.3);
      curve = off * 1.4;
    }
    if (special === 'spin') {
      dur = Math.max(0.72, FLIGHT.great * 0.9 * this.pace);
      apex = 1.35;
      curve = 1.15;
    } else if (special === 'tempo') {
      // 緩急。全体の時間は短くしないので、必ず見てから間に合う
      dur = Math.max(1.12, 1.35 * this.pace);
      apex = 2.0;
      warp = 1.35;
    }
    this.flight = { from, to: other(from), t0: t, dur, apex, grade, curve, off, special, warp };
    this.plan = null;
    if (this.flight.to === 'rival') this.planRival();
  }

  private planRival(): void {
    const f = this.flight!;
    let slip = SLIP[this.level] * PRESSURE[f.grade] * (1 + this.rally * 0.13 + Math.max(0, this.rally - 8) * 0.3); // 長く続くと疲れてくる
    if (f.special) slip = Math.max(slip * 2.6, 0.3);
    const lead = this.score.rival - this.score.player;
    if (lead >= 3) slip *= 1.5; // 大差のときは少し肩の力が抜ける
    if (lead <= -3) slip *= 0.75;
    const miss = this.rand() < Math.min(slip, 0.72);
    const g = this.gauss() * SIGMA[this.level] * (f.grade === 'perfect' ? 1.15 : 1);
    const delta = miss ? WINDOW.bad + 0.02 : clamp(g, -WINDOW.bad, WINDOW.bad);
    this.plan = { at: f.t0 + f.dur + delta, delta, grade: miss ? null : gradeOf(delta) };
  }

  private kick(side: Side, t: number, grade: Grade, delta: number, out: LiftEvent[]): void {
    this.rally++;
    this.stats.bestRally = Math.max(this.stats.bestRally, this.rally);
    if (side === 'player') this.stats[grade]++;
    let special: SpecialKind | null = null;
    // そろった次の1本が GOOD 以上なら得意技になる
    if (this.armed[side] && grade !== 'bad') {
      special = this.specialOf[side];
      this.armed[side] = false;
      this.streak[side] = 0;
      if (side === 'player') this.stats.specials++;
    } else if (grade === 'perfect') {
      this.streak[side]++;
    } else {
      this.streak[side] = 0;
      this.armed[side] = false;
    }
    out.push({ type: 'kick', t, side, grade, delta, special, rally: this.rally });
    if (!special && this.streak[side] >= STREAK && !this.armed[side]) {
      this.armed[side] = true;
      out.push({ type: 'armed', t, side });
    }
    this.launch(side, t, grade, special);
  }

  private lose(side: Side, t: number, why: 'late' | 'none', out: LiftEvent[]): void {
    out.push({ type: 'miss', t, side, why });
    const w = other(side);
    this.score[w]++;
    out.push({ type: 'point', t, side: w, player: this.score.player, rival: this.score.rival, rally: this.rally });
    this.streak.player = this.streak.rival = 0;
    this.armed.player = this.armed.rival = false;
    this.flight = null;
    this.plan = null;
    if (this.score[w] >= TARGET) {
      this.state = 'over';
      this.winner = w;
      out.push({ type: 'over', t, winner: w });
      return;
    }
    this.state = 'point';
    this.server = side; // 落とした側から始める
    this.wait = t + 1.5;
  }

  private serve(side: Side, t: number, out: LiftEvent[]): void {
    this.rally = 0;
    this.state = 'rally';
    this.lockUntil = -1;
    out.push({ type: 'serve', t, side });
    this.launch(side, t, 'serve', null);
  }

  /** 時刻 t まで進める。t までに起きたことを、起きた順に返す */
  advance(t: number): LiftEvent[] {
    const out: LiftEvent[] = [];
    for (let guard = 0; guard < 64; guard++) {
      if (this.state === 'over') break;
      if (this.state === 'point') {
        if (t < this.wait) break;
        const at = this.wait;
        this.state = 'serve';
        out.push({ type: 'ready', t: at, side: this.server });
        this.wait = at + 0.75;
        continue;
      }
      if (this.state === 'serve') {
        if (this.server === 'player' || t < this.wait) break;
        this.serve('rival', this.wait, out);
        continue;
      }
      const f = this.flight!;
      if (f.to === 'rival') {
        const p = this.plan!;
        if (t < p.at) break;
        if (p.grade) this.kick('rival', p.at, p.grade, p.delta, out);
        else this.lose('rival', p.at, 'late', out);
        continue;
      }
      const dead = f.t0 + f.dur + WINDOW.bad * this.tight + this.lag;
      if (t <= dead) break;
      this.lose('player', dead, 'none', out);
    }
    this.t = Math.max(this.t, t);
    return out;
  }

  /** 画面のどこかを押した。t は押した瞬間の時刻 */
  tap(t: number): LiftEvent[] {
    const out = this.advance(t);
    if (this.state === 'over' || this.state === 'point') return out;
    if (this.state === 'serve') {
      if (this.server === 'player') this.serve('player', t, out);
      return out;
    }
    const f = this.flight!;
    if (f.to !== 'player') {
      // 自分の番でないときの空振り。連打していると、いざという時に足が出ない
      this.lockUntil = t + LOCK;
      return out;
    }
    const locked = t < this.lockUntil;
    const delta = t - (f.t0 + f.dur);
    const g = gradeOf(delta, this.tight);
    if (locked || !g) {
      this.lockUntil = t + LOCK;
      if (!locked) out.push({ type: 'whiff', t, side: 'player' });
      return out;
    }
    this.kick('player', t, g, delta, out);
    return out;
  }
}

export interface BallPose {
  /** 0=蹴った側 1=受ける側 */
  k: number;
  /** 出発点と到着点を結ぶ線からの高さ(m) */
  arc: number;
  /** 横へのふくらみ(m) */
  bend: number;
  /** 0..1 の進み具合(時間) */
  u: number;
}

/** 飛んでいる球の位置。出発点と到着点の間のどこか(k)と、そこからの高さ・ふくらみで表す */
export function ballPose(f: Flight, t: number): BallPose {
  const u = clamp((t - f.t0) / f.dur, 0, 1.6);
  // 緩急: 着く時刻は変えずに、途中の進み方だけを曲げる
  const k = f.warp > 0 && u < 1 ? u ** (1 + f.warp * 0.55) * (0.55 + 0.45 * u) : u;
  return { k, arc: 4 * f.apex * k * (1 - k), bend: Math.sin(Math.min(k, 1) * Math.PI) * f.curve, u };
}
