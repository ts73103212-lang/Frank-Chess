// リフティング対決の決まりごと。画面にもこま数にも依存せず、すべて「経過時間」で判定する。
// 画面側は advance(今の時刻) と tap(押した時刻) を呼び、返ってきた出来事を演出にするだけ。

import { clamp, lerp, rng } from '../core/math';

export type Side = 'player' | 'rival';
export type Grade = 'perfect' | 'great' | 'good' | 'bad';
/**
 * 得意技。フランクは回転(spin)、兄は緩急(tempo)、ルカはヘディング(header)、ファビオは吸収(absorb)、アーレは虹の軌道(rainbow)、
 * マルコは低弾道(bullet)、リーノは速いテンポ(quick)、ジャンルイジは一度の救出(rescue)、アンドレアは滞空(float)
 */
export type SpecialKind = 'spin' | 'tempo' | 'header' | 'absorb' | 'rainbow' | 'bullet' | 'quick' | 'rescue' | 'float';
interface Trick {
  /** 届くまでの秒。least を下回らないので、必ず見てから間に合う */
  dur: number;
  least: number;
  apex: number;
  curve?: number;
  warp?: number;
  /** 蹴る前に、足もとで止めておく秒 */
  hold?: number;
  /** 空のてっぺんで止まって見える度合い 0..1 */
  hang?: number;
  /** このあとの何本かを、速いテンポにする */
  rush?: number;
  /** フランクが借りて使ったときに、相手がどれだけ落としやすくなるか（無ければ 1倍）。長く飛ぶ技は、そのかわり、ひと息つける */
  bite?: number;
}
export const TRICKS: Record<SpecialKind, Trick> = {
  spin: { dur: 0.855, least: 0.72, apex: 1.35, curve: 1.15 },
  // 緩急。全体の時間は短くしないので、必ず見てから間に合う
  tempo: { dur: 1.35, least: 1.12, apex: 2.0, warp: 1.35 },
  header: { dur: 1.12, least: 0.92, apex: 1.0, bite: 1.25 },
  absorb: { dur: 0.95, least: 0.8, apex: 1.5, hold: 0.55 },
  rainbow: { dur: 1.75, least: 1.4, apex: 3.3, curve: 0.5 },
  bullet: { dur: 0.8, least: 0.68, apex: 0.45, bite: 1.6 },
  quick: { dur: 0.82, least: 0.68, apex: 0.95, rush: 3, bite: 1.25 },
  rescue: { dur: 1.5, least: 1.25, apex: 2.7 },
  float: { dur: 1.7, least: 1.4, apex: 2.5, hang: 0.8 },
};
/** 速いテンポの間の、届くまでの時間の倍率 */
const RUSH = 0.87;
/** ふつう / 本気（二周目に開く。開く条件は、遊ぶ人には知らせない） */
export type LiftLevel = 'normal' | 'ex';

/** 判定の幅(秒)。中心からのずれがこの値以内 */
export const WINDOW: Record<Grade, number> = { perfect: 0.055, great: 0.105, good: 0.165, bad: 0.23 };
/** 蹴った球が相手に届くまでの時間(秒) */
export const FLIGHT: Record<Grade, number> = { perfect: 0.78, great: 0.95, good: 1.2, bad: 1.42 };
/** 球の頂点の高さ(m) */
export const APEX: Record<Grade, number> = { perfect: 1.15, great: 1.55, good: 2.35, bad: 2.9 };
/** 早すぎる空振りのあと、足が戻るまでの時間。この間に押すとまた最初から数え直す */
export const LOCK = 0.3;
/** 1本の球がとどくまでの、いちばん短い時間(秒) */
export const SHORTEST = 0.56;
/** 先にこの点を取ったら勝ち。デュースはない。大会の試合は、試合ごとに渡す（LiftOptions の target） */
export const TARGET = 3;
export const STREAK = 3;

/** 落ちる場所の、定位置からのずれ(m)。x は画面の右、z は手前へ向かって + */
export interface Spot {
  x: number;
  z: number;
}
/** いっぱいのときのゆれ幅(m)。out は画面の外側へ（2匹とも画面に残るまで）、in は相手のほうへ */
export const REACH = { out: 0.3, in: 0.5, z: 0.8 };

export interface Flight {
  from: Side;
  to: Side;
  t0: number;
  dur: number;
  apex: number;
  grade: Grade | 'serve';
  /** 横へのふくらみ(m) */
  curve: number;
  /** 落ちる場所 */
  spot: Spot;
  /** 受ける側が、いま立っている所からそこまで走る大変さ。0 なら動かずに蹴れる。1 で、着くのがやっと */
  run: number;
  special: SpecialKind | null;
  /** 緩急: 0 なら等速。大きいほど、はじめはゆっくり・あとから速い */
  warp: number;
  /** 滞空: 0 なら等速。大きいほど、てっぺんで止まって見える */
  hang: number;
}

export type LiftEvent =
  | { type: 'serve'; t: number; side: Side }
  /** open: 相手のいない側へ蹴れた（弟だけ） */
  | { type: 'kick'; t: number; side: Side; grade: Grade; delta: number; special: SpecialKind | null; rally: number; open: boolean }
  | { type: 'armed'; t: number; side: Side }
  | { type: 'whiff'; t: number; side: Side }
  | { type: 'miss'; t: number; side: Side; why: 'late' | 'none' }
  | { type: 'point'; t: number; side: Side; player: number; rival: number; rally: number }
  | { type: 'ready'; t: number; side: Side }
  | { type: 'over'; t: number; winner: Side };

export type LiftState = 'serve' | 'rally' | 'point' | 'over';

/** 強さごとの調整値 */
export interface Power {
  /** 相手の腕前: 蹴る時刻のずれの標準偏差(秒)。返球の質を決める */
  sigma: number;
  /** 相手が取りこぼす割合のもと */
  slip: number;
  /** ラリーが rally 回続いたときの、取りこぼしの増えかた。長く続くと疲れてくる */
  tire: (rally: number) => number;
  /** 相手が返してくる長さの限り。はじめの回数から落としやすくなり、あとの回数では必ず落とす（無ければ、限りなし） */
  end?: readonly [number, number];
  /** 弟の得意技を取りこぼす割合の下限 */
  awe: (rally: number) => number;
  /** 相手が、弟の立っている所と逆の側をねらう割合 */
  wit: number;
  /** 判定のやさしさと、ラリー1回ごとに細くなる量・細くなる限り */
  ease: number;
  shrink: number;
  floor: number;
  /** ラリー1回ごとに球が速くなる量・速くなる限り・何回めをこえてからか（無ければ、はじめから） */
  haste: readonly [number, number, number?];
  /** 1本の球がとどくまでの、いちばん短い時間(秒)。無ければ SHORTEST */
  least?: number;
  /** ラリーが何回になると落ちる場所がゆれはじめ、何回でゆれ幅がいっぱいになるか */
  sway: readonly [number, number];
}
/**
 * 本気の相手。keep は、返してくる回数のまん中（相手ごとの数は data/friends.ts）。その少し前までは、まず落とさない。
 * 長くつづく相手ほど、弟の判定が細くなるのも、落ちる所がゆれるのも、ゆっくりにする。長いだけで、勝てない相手にしないため。
 * 球は、10回までは同じ速さで、そこからほんの少しずつ速くなる（本人の希望）
 */
export const earnest = (keep: number): Power => {
  const slow = Math.max(1, keep / 46) ** 0.8;
  return {
    sigma: 0.02, slip: 0.0003, tire: (n) => 1 + Math.max(0, n - keep + 9) ** 2 * 1.5, awe: (n) => lerp(0.002, 0.55, clamp((n - keep + 7) / 12, 0, 1)), wit: 0.48,
    ease: 1, shrink: 0.0128 / slow, floor: 0.34, haste: [0.0125, 0.36, 10], sway: [4, 28 * slow],
  };
};
/** 救出は、取りこぼすはずの球を拾うので、そのぶん長くつづく */
const SAVES = 5;
export const POWER: Record<LiftLevel, Power> = {
  // ふつうの相手は、長くて20〜25回まで返してくる（本人の希望）
  normal: { sigma: 0.052, slip: 0.0058, tire: (n) => (n < 8 ? 0.55 + n * 0.05 : 0.95 + (n - 8) * 0.45), end: [19, 24], awe: () => 0.3, wit: 0, ease: 1.03, shrink: 0.034, floor: 0.446, haste: [0.02, 0.32], sway: [2, 9] },
  ex: earnest(46),
};
/** 走って1秒に進める距離(m)。楽に走る速さと、いちばん急いだときの速さ */
const DASH = 1.3, SPRINT = 4;
/** 蹴ったあと、次の球までに定位置へ戻る割合。戻りきらないので、逆をつく値打ちがある */
export const BACK = 0.25;
/** 受ける球による、相手の取りこぼしやすさ。低く速い球ほど取りにくい */
export const PRESSURE: Record<Grade | 'serve', number> = { perfect: 1.15, great: 1.1, good: 0.7, bad: 0.4, serve: 0.15 };
/** 受ける球による、弟の判定の広さ。低く速い球ほど合わせにくく、高くゆるい球ほど合わせやすい */
export const SOFT: Record<Grade | 'serve', number> = { perfect: 0.88, great: 1, good: 1.2, bad: 1.12, serve: 1.2 };
/** 点差による、相手の気合い。1点勝つごとに肩の力が抜けて取りこぼしが ahead 増え、1点負けるごとに behind 倍へ減る */
export const TENSION = { ahead: 0.15, behind: 0.8 };
/** 走らせることの値打ち: 取りこぼしは still + far×(走る大変さの2乗) 倍、蹴る時刻のずれは 1 + shaky×(走る大変さ) 倍になる */
export const CHASE = { still: 0.2, far: 8, shaky: 1.6, loose: 0.9, narrow: 0.55 };
/** 相手が片側へ寄っているとき、空いている側へ蹴るなら判定がこれだけ広く(wide)、寄っている側へは狭く(narrow)なる */
export const OPEN = { wide: 0.6, narrow: 0.2 };
/** 蹴る時刻のずれで、どれだけ奥・手前へ寄るか。すこしずらせば(least)はっきり寄り、full 秒のずれでいっぱいになる */
export const DEPTH = { least: 0.55, full: 0.06, noise: 0.15 };

export interface LiftOptions {
  level: LiftLevel;
  seed: number;
  first?: Side;
  /** フランクの得意技。省けば回転。大会では、勝った相手から借りられる */
  playerSpecial?: SpecialKind;
  rivalSpecial?: SpecialKind;
  /** 本気の相手が返してくる回数のまん中 */
  keep?: number;
  /** 先取の点。省けば TARGET */
  target?: number;
  /** 強さの一部だけを変える（大会・速さテスト） */
  power?: Partial<Power>;
  /** 打ち始めを、ラリー何回めとして始めるか（場面をえらぶ・速さテスト） */
  from?: number;
  /** 相手が一度も落とさず、いつも PERFECT で返す（速さテスト） */
  steady?: boolean;
  /** 球の数。この数だけ受けたら終わる。落としてもすぐ次の球が来て、ラリーの回数は from のまま。得意技は出ない（速さテスト） */
  drill?: number;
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

export const HOME: Spot = { x: 0, z: 0 };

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
  /** 次の球を待って立っている所 */
  readonly stand: Record<Side, Spot> = { player: HOME, rival: HOME };
  t = 0;
  private lockUntil = -1;
  /** 相手が蹴る予定。球が飛び始めた時点で一度だけ決める（こま数で結果が変わらない） */
  private plan: { at: number; delta: number; grade: Grade | null; saved?: boolean } | null = null;
  /** 速いテンポが、あと何本続くか */
  private rush = 0;
  /** その速いテンポを始めた側。フランクのときは、フランクの球だけが速い（相手は、そのぶん落としやすい） */
  private rusher: Side = 'rival';
  /** フランクの「救出」は、1試合に1度だけ（1点に1度だと、どの試合もほぼ勝ててしまう） */
  private rescued = false;
  private wait = 0;
  private rand: () => number;
  private readonly power: Power;
  private readonly lag: number;
  private specialOf: Record<Side, SpecialKind>;
  readonly target: number;
  /** 弟が受けた球の数 */
  taken = 0;

  constructor(private readonly o: LiftOptions) {
    this.level = o.level;
    this.server = o.first ?? 'player';
    this.rand = rng(o.seed);
    const power = o.level === 'ex' && o.keep ? earnest(o.keep - (o.rivalSpecial === 'rescue' ? SAVES : 0)) : POWER[o.level];
    this.power = o.power ? { ...power, ...o.power } : power;
    this.target = o.target ?? TARGET;
    this.lag = o.lag ?? 0;
    this.specialOf = { player: o.playerSpecial ?? 'spin', rival: o.rivalSpecial ?? 'tempo' };
    this.wait = 1.1;
  }

  /** 正規乱数 */
  private gauss(): number {
    const u = Math.max(1e-9, this.rand()), v = this.rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /** ラリーが続くほど少しずつ速くなる。球がとどくまでの時間の倍率 */
  get pace(): number {
    const [step, most, from = 0] = this.power.haste;
    return 1 - Math.min(most, Math.max(0, this.rally - from) * step);
  }
  private get least(): number {
    return this.power.least ?? SHORTEST;
  }
  /** ラリーが続くほど、また遠くへ走らされた球ほど、判定が細くなる。長引いた打ち合いに山場をつくる */
  get tight(): number {
    const { ease, shrink, floor } = this.power, f = this.flight;
    return ease * Math.max(floor, 1 - Math.max(0, this.rally - 2) * shrink) * SOFT[f?.grade ?? 'serve'] * (1 - CHASE.narrow * Math.min(1, f?.run ?? 0));
  }
  /** 相手のいない側。way: -1=奥（はやめ） +1=手前（おそめ） 0=どちらも同じ、room: 空き具合 0..1 */
  get open(): { way: -1 | 0 | 1; room: number } {
    const z = this.stand.rival.z;
    return { way: z < 0 ? 1 : z > 0 ? -1 : 0, room: Math.min(1, Math.abs(z) / (REACH.z * 0.6)) };
  }
  /** delta 秒ずれて蹴ったときの判定の広さ */
  private give(delta: number): number {
    const { way, room } = this.open;
    return this.tight * (way === 0 ? 1 : Math.sign(delta) === way ? 1 + OPEN.wide * room : 1 - OPEN.narrow * room);
  }
  /** 落ちる場所のゆれ幅。はじめは定位置(0)、ラリーが続くと広がっていく(1) */
  get sway(): number {
    const [from, full] = this.power.sway;
    return clamp((this.rally - from) / (full - from), 0, 1) * this.near;
  }
  /** SHORTEST より速い球は、そのぶん近くに落ちる。走る大変さを、速さで増やさないため（大会・速さテスト） */
  private get near(): number {
    return Math.min(1, Math.max(this.least, FLIGHT.perfect * this.pace) / SHORTEST);
  }

  get arrival(): number {
    return this.flight ? this.flight.t0 + this.flight.dur : Infinity;
  }
  /** 相手の次の動き。画面が、足を振る動きを先に始めるために使う。hit=false は取りこぼし */
  get rivalNext(): { at: number; hit: boolean; special: boolean } | null {
    const p = this.plan;
    return p ? { at: p.at, hit: !!p.grade, special: this.uses('rival', p.grade, p.saved) } : null;
  }
  /** そろった次の1本が GOOD 以上なら得意技になる。救出だけは、取りこぼすはずだった球でしか出ない */
  private uses(side: Side, grade: Grade | null, saved = false): boolean {
    return !this.o.drill && this.armed[side] && !!grade && grade !== 'bad' && (this.specialOf[side] !== 'rescue' || saved);
  }
  /** 相手から始めるときの、蹴り出しの時刻 */
  get rivalServeAt(): number | null {
    return this.state === 'serve' && this.server === 'rival' ? this.wait : null;
  }
  /** いま、足が戻りきっていないか */
  locked(t = this.t): boolean {
    return t < this.lockUntil;
  }

  /**
   * 落ちる場所を決める。奥か手前かは蹴った時刻で決まり（はやめは奥、おそめは手前）、左右は運まかせ。
   * どちらも sway の分だけなので、打ち始めは必ず定位置に落ちる。BAD だけは、いつでも乱れる
   */
  private aim(from: Side, grade: Grade, delta: number): Spot {
    const to = other(from), r = (): number => this.rand() * 2 - 1;
    let side = r(), way = Math.sign(-delta || r()), k = this.sway;
    // 走らされていると、ねらう余裕がない
    const pressed = from === 'rival' ? Math.min(1, this.flight?.run ?? 0) : 0;
    if (from === 'rival' && this.stand[to].z !== 0 && this.rand() < this.power.wit * (1 - pressed)) way = Math.sign(this.stand[to].z);
    let deep = clamp(way * (DEPTH.least + (1 - DEPTH.least) * Math.min(1, Math.abs(delta) / DEPTH.full)) + DEPTH.noise * r(), -1, 1);
    if (grade === 'bad') {
      side = Math.sign(side) * (0.6 + 0.4 * Math.abs(side));
      deep = r();
      k = Math.max(k, 0.75);
    }
    const x = side * k * (side > 0 ? REACH.out : REACH.in), at = this.stand[to], soft = pressed * CHASE.loose;
    // 体勢をくずした返球は、弟の立っている近くへ甘く入る
    return { x: lerp(to === 'rival' ? x : -x, at.x, soft), z: lerp(-deep * k * REACH.z, at.z, soft) };
  }

  private launch(from: Side, t: number, grade: Grade | 'serve', special: SpecialKind | null, delta = 0): void {
    const g = grade === 'serve' ? 'good' : grade, to = other(from), spot = grade === 'serve' ? HOME : this.aim(from, grade, delta);
    let dur = grade === 'serve' ? 1.2 : Math.max(this.least, FLIGHT[g] * this.pace);
    let apex = APEX[g] * (0.55 + 0.45 * this.pace);
    let curve = (this.rand() - 0.5) * 0.24, warp = 0, hang = 0, hold = 0;
    if (grade === 'bad') curve = (this.rand() < 0.5 ? -1 : 1) * (0.35 + this.rand() * 0.42);
    if (special) {
      const k = TRICKS[special];
      dur = Math.max(k.least, k.dur * this.pace);
      ({ apex } = k);
      ({ curve = 0, warp = 0, hang = 0, hold = 0 } = k);
      this.rush = k.rush ?? 0;
      this.rusher = from;
    } else if (this.rush > 0 && (this.rusher === 'rival' || from === 'player')) {
      this.rush--;
      dur = Math.max(this.least, dur * RUSH);
    }
    const at = this.stand[to], run = Math.hypot(spot.x - at.x, spot.z - at.z) / (dur * DASH);
    this.flight = { from, to, t0: t + hold, dur, apex, grade, curve, spot, run, special, warp, hang };
    this.stand[to] = { x: spot.x * (1 - BACK), z: spot.z * (1 - BACK) };
    this.plan = null;
    if (to === 'rival') this.planRival();
  }

  private planRival(): void {
    const f = this.flight!;
    if (this.o.steady) return void (this.plan = { at: f.t0 + f.dur + 0.02, delta: 0.02, grade: 'perfect' });
    let slip = this.power.slip * PRESSURE[f.grade] * this.power.tire(this.rally);
    slip *= CHASE.still + CHASE.far * Math.min(1.2, f.run) ** 2; // 走らされるほど届きにくい
    if (f.special) slip = Math.max(slip * 2.6, this.power.awe(this.rally)) * (TRICKS[f.special].bite ?? 1);
    else if (this.rush > 0 && this.rusher === 'player') slip *= 1.5;
    const lead = this.score.rival - this.score.player;
    slip *= lead > 0 ? 1 + TENSION.ahead * lead : TENSION.behind ** -lead;
    // 終わりの近い打ち合い: from 回から落としやすくなり、to 回では、必ず落とす
    const [from, to] = this.power.end ?? [Infinity, Infinity], last = this.rally >= from ? Math.min(1, (this.rally - from + 1) / (to - from + 1)) : 0;
    let miss = this.rand() < Math.max(last, Math.min(slip, 0.72));
    const saved = miss && last < 1 && this.armed.rival && this.specialOf.rival === 'rescue';
    if (saved) miss = false;
    const g = this.gauss() * this.power.sigma * (f.grade === 'perfect' ? 1.15 : 1) * (1 + CHASE.shaky * Math.min(1, f.run));
    let delta = miss ? WINDOW.bad + 0.02 : clamp(g, -WINDOW.bad, WINDOW.bad);
    // 走りつく前には蹴れない。そのときは、早すぎる分だけ遅れて蹴る
    if (delta < (f.run * f.dur * DASH) / SPRINT + 0.2 - f.dur) delta = -delta;
    // 救出: 落ちるぎりぎりで跳びついて、高くゆるく返す
    if (saved) delta = WINDOW.good * 0.8;
    this.plan = { at: f.t0 + f.dur + delta, delta, grade: miss ? null : saved ? 'good' : gradeOf(delta), saved };
  }

  private kick(side: Side, t: number, grade: Grade, delta: number, out: LiftEvent[], saved = this.plan?.saved): void {
    const { way, room } = this.open, open = side === 'player' && grade !== 'bad' && room > 0.35 && Math.sign(delta) === way;
    if (!this.o.drill) this.rally++;
    this.stats.bestRally = Math.max(this.stats.bestRally, this.rally);
    if (side === 'player') this.stats[grade]++;
    let special: SpecialKind | null = null;
    if (this.uses(side, grade, saved)) {
      special = this.specialOf[side];
      this.armed[side] = false;
      this.streak[side] = 0;
      if (side === 'player') this.stats.specials++;
    } else if (grade === 'perfect') {
      this.streak[side]++;
    } else if (!(this.armed[side] && this.specialOf[side] === 'rescue')) {
      this.streak[side] = 0;
      this.armed[side] = false;
    }
    out.push({ type: 'kick', t, side, grade, delta, special, rally: this.rally, open });
    if (!special && !this.o.drill && this.streak[side] >= STREAK && !this.armed[side] && !(side === 'player' && this.rescued)) {
      this.armed[side] = true;
      out.push({ type: 'armed', t, side });
    }
    if (side === 'player' && this.spent(t, out)) return;
    this.launch(side, t, grade, special, delta);
  }
  /** 速さテストの球を、ぜんぶ受けおわったか */
  private spent(t: number, out: LiftEvent[]): boolean {
    if (++this.taken < (this.o.drill ?? Infinity)) return false;
    this.state = 'over';
    this.winner = 'player';
    this.flight = this.plan = null;
    out.push({ type: 'over', t, winner: 'player' });
    return true;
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
    this.stand.player = this.stand.rival = HOME;
    if (side === 'player' && this.spent(t, out)) return;
    if (!this.o.drill && this.score[w] >= this.target) {
      this.state = 'over';
      this.winner = w;
      out.push({ type: 'over', t, winner: w });
      return;
    }
    this.state = 'point';
    this.server = this.o.drill ? 'rival' : side; // 落とした側から始める
    this.wait = t + (this.o.drill ? 0.45 : 1.5);
  }

  private serve(side: Side, t: number, out: LiftEvent[]): void {
    this.rally = this.o.from ?? 0;
    this.rush = 0;
    this.state = 'rally';
    this.lockUntil = -1;
    out.push({ type: 'serve', t, side });
    this.launch(side, t, this.o.drill ? 'perfect' : 'serve', null);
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
        this.wait = at + (this.o.drill ? 0.55 : 0.75);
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
      const dead = f.t0 + f.dur + WINDOW.bad * this.give(1) + this.lag;
      if (t <= dead) break;
      // 借りた「救出」: 落とすはずの球を、1試合に1度だけ、足もとで拾う
      if (!this.rescued && this.armed.player && this.specialOf.player === 'rescue' && !this.o.drill) {
        this.rescued = true;
        this.kick('player', dead, 'good', WINDOW.good * 0.8, out, true);
        continue;
      }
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
    const g = gradeOf(delta, this.give(delta));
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
  let k = f.warp > 0 && u < 1 ? u ** (1 + f.warp * 0.55) * (0.55 + 0.45 * u) : u;
  if (f.hang > 0 && u < 1) k = lerp(u, 0.5 + 4 * (u - 0.5) ** 3, f.hang);
  return { k, arc: 4 * f.apex * k * (1 - k), bend: Math.sin(Math.min(k, 1) * Math.PI) * f.curve, u };
}
