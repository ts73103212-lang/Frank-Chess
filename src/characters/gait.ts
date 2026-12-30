/**
 * 4本足の足運び。立つ⇔4本足の切り替えと、足をいつ・どこへ置くかを決める。
 *
 * 接地している足は床の1点に留めたままにし、離れた足だけを次の着地点へ運ぶ。
 * だから、速さや向きが変わっても足は床を滑らない。描画には触れない、数だけの部品。
 */

export const HL = 0, HR = 1, FL = 2, FR = 3;
export type FootIx = 0 | 1 | 2 | 3;

/** 足を置く基準の位置。x は外向き、z は前向き(m) */
export interface Rest {
  x: number;
  z: number;
  under?: Under;
}
/** 付け根の真下の点と、そこから足が届く距離(m) */
export interface Under {
  x: number;
  z: number;
  /** 着地点は、この距離の中に収める */
  land: number;
  /** 着いたままここまで離れたら、順番を待たずに踏みかえる */
  hold: number;
}
export interface GaitSpec {
  /** 後ろ足・前足 */
  hind: Rest;
  fore: Rest;
  /** 背の高さ(m)。足を上げる高さや踏みかえる幅を、これに合わせる */
  scale: number;
  /** 歩きの、足を運ぶ1周期の時間の倍率。書かなければ 1。速歩と駆け足には効かせない（足が届かなくなる） */
  cycle?: number;
  /** 運ぶ足を上げる高さの倍率 [後ろ足, 前足]。書かなければ 1 */
  high?: [number, number];
  /** 運ぶ前足を、着く所よりどれだけ前へ振り出すか(m)。書かなければ 0 */
  reach?: number;
}

export interface Foot {
  /** 床に置いた点（世界座標）。y は床からの高さ（背の高さを 1 とする） */
  x: number;
  z: number;
  y: number;
  yaw: number;
  /** つま先を軸にした、かかとの上がり(rad) */
  pitch: number;
  down: boolean;
  /** 運んでいる途中の割合 0..1。置いてあれば 1 */
  s: number;
}

interface Track extends Foot {
  fx: number;
  fz: number;
  fy: number;
  fyaw: number;
  /** 位相で運ぶときの始点。負なら時間で運ぶ */
  u0: number;
  t: number;
  dur: number;
  lift: number;
  wait: number;
  /** 動きに従っている足の、動きの位置からのずれ。従っていなければ null */
  off: { x: number; z: number; yaw: number } | null;
}

export interface Root {
  x: number;
  z: number;
  yaw: number;
}

export interface UprightFoot {
  /** 立ち姿での足の位置（体の座標）。free は、動きに合わせて床を離れている足 */
  x: number;
  z: number;
  yaw: number;
  free: boolean;
}

export interface StepInput {
  dt: number;
  root: Root;
  /** 立ったままでいる場面（椅子・ボールを蹴る・大きな仕草） */
  stay: boolean;
  /** 進もうとしている間。壁につかえて止まっていても、4本足のままでいる */
  going?: boolean;
  up: [UprightFoot, UprightFoot];
  /** いまの手首の位置（世界座標。y は、手をついたときからの高さ）。前足を下ろし始める点になる */
  hand: { x: number; y: number; z: number }[];
}

const TAU = Math.PI * 2;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const ss = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const frac = (x: number) => x - Math.floor(x);
const ang = (a: number, b: number) => ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;

/** 着地する位相。歩き(1本ずつ) / 速歩(対角の2本) / 駆け足(後ろ2本→前2本) */
const LAND = [
  [0, 0.5, 0.25, 0.75],
  [0, 0.5, 0.5, 1.0],
  [0, 0.1, 0.46, 0.56],
] as const;
const DUTY = [0.66, 0.5, 0.3];

/** 速さごとの、歩き・速歩・駆け足の割合 */
export function gaitMix(v: number): [number, number, number] {
  const a = 1 - ss(0.45, 0.8, v), c = ss(1.5, 1.95, v);
  return [a, 1 - a - c, c];
}
/** 1周期の時間(s)。短い足なので、小さくすばやく運ぶ */
export function cycleTime(v: number): number {
  if (v < 1.15) return 0.5 + (0.36 - 0.5) * clamp((v - 0.35) / 0.8, 0, 1);
  return 0.36 + (0.31 - 0.36) * clamp((v - 1.15) / 1.45, 0, 1) - 0.05 * fast(v);
}
/** 全速力の割合 0..1。足の届く長さは変わらないので、速い分は、足を速く回し、宙にいる間を長くしてかせぐ */
const fast = (v: number): number => clamp((v - 2.6) / 1.3, 0, 1);

const DOWN_AT = 0.3, UP_AT = 0.15, UP_WAIT = 0.11;

export class Stepper {
  readonly feet: Foot[];
  /** 0=立つ 1=4本足 */
  q = 0;
  /** 4本足になろうとしているか */
  low = false;
  /** 前足をどれだけ足として使うか（0 なら手は仕草のまま） */
  arm = 0;
  phase = 0;
  mix: [number, number, number] = [1, 0, 0];
  /** 進む速さ・体の向きに沿った速さ・回る速さ */
  v = 0;
  forward = 0;
  spin = 0;
  onLand?: (i: FootIx) => void;

  private tr: Track[];
  private under: Under[];
  private vx = 0;
  private vz = 0;
  private still = 0;
  private px = 0;
  private pz = 0;
  private pyaw = 0;
  private fresh = true;

  constructor(readonly spec: GaitSpec) {
    this.tr = [0, 1, 2, 3].map(() => ({ x: 0, z: 0, y: 0, yaw: 0, pitch: 0, down: true, s: 1, fx: 0, fz: 0, fy: 0, fyaw: 0, u0: 0, t: 0, dur: 0, lift: 0, wait: 0, off: null }));
    this.feet = this.tr;
    this.under = [spec.hind, spec.fore].map((r) => r.under ?? { x: r.x, z: r.z, land: Infinity, hold: 0.3 * spec.scale });
  }

  /** 瞬間移動したとき。足もその場に置き直す */
  reset(): void {
    this.fresh = true;
    this.q = this.arm = this.v = this.vx = this.vz = this.spin = this.forward = this.phase = this.still = 0;
    this.low = false;
  }

  private rest(i: number): [number, number] {
    const f = i < 2 ? this.spec.hind : this.spec.fore;
    return [i % 2 ? -f.x : f.x, f.z];
  }

  private lift(f: Track, dur: number, lift: number, u0 = -1): void {
    f.fx = f.x;
    f.fz = f.z;
    f.fy = f.y;
    f.fyaw = f.yaw;
    f.u0 = u0;
    f.t = 0;
    f.dur = dur;
    f.lift = lift;
    f.down = false;
    f.s = 0;
  }

  /** s: 運んだ割合。(x,z,yaw): 着地点 */
  private carry(f: Track, s: number, x: number, z: number, yaw: number): void {
    f.s = s;
    const e = s * s * (3 - 2 * s);
    f.x = f.fx + (x - f.fx) * e;
    f.z = f.fz + (z - f.fz) * e;
    f.yaw = f.fyaw + ang(f.fyaw, yaw) * e;
    // 早めに上げて、ゆっくり下ろす
    f.y = f.fy * (1 - e) + f.lift * Math.sin(Math.PI * Math.pow(s, 0.8));
  }

  private land(f: Track, i: number): void {
    f.y = 0;
    f.s = 1;
    f.down = true;
    this.onLand?.(i as FootIx);
  }

  update(o: StepInput): void {
    const { dt, root, up } = o, h = Math.max(dt, 1e-4), k = this.spec.scale;
    if (this.fresh) {
      this.px = root.x;
      this.pz = root.z;
      this.pyaw = root.yaw;
    }
    const mvx = (root.x - this.px) / h, mvz = (root.z - this.pz) / h, sw = clamp(ang(this.pyaw, root.yaw) / h, -12, 12);
    this.px = root.x;
    this.pz = root.z;
    this.pyaw = root.yaw;
    const e = 1 - Math.exp(-28 * dt);
    this.vx += (mvx - this.vx) * e;
    this.vz += (mvz - this.vz) * e;
    this.spin += (sw - this.spin) * e;
    const v = (this.v = Math.hypot(this.vx, this.vz)), sy = Math.sin(root.yaw), cy = Math.cos(root.yaw);
    this.forward = this.vx * sy + this.vz * cy;

    // ---- 立つか、4本足か
    const was = this.low;
    if (o.stay) this.low = false;
    else if (!this.low && v > DOWN_AT) this.low = true;
    else if (this.low) {
      this.still = !o.going && v < UP_AT && Math.abs(this.spin) < 4 ? this.still + dt : 0;
      if (this.still > UP_WAIT) this.low = false;
    }
    if (this.low) this.q = Math.min(1, this.q + dt / 0.22);
    else this.q = Math.max(0, this.q - dt / 0.34);

    const at = (x: number, z: number, t: number, fx: number, fz: number, yaw: number): [number, number] => {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      return [x + this.vx * t + fx * c + fz * s, z + this.vz * t - fx * s + fz * c];
    };

    if (this.fresh) {
      this.fresh = false;
      for (let i = 0; i < 4; i++) {
        const f = this.tr[i], u = up[i as 0 | 1];
        const [rx, rz] = i < 2 ? [u.x, u.z] : this.rest(i);
        [f.x, f.z] = at(root.x, root.z, 0, rx, rz, root.yaw);
        f.yaw = root.yaw + (i < 2 ? u.yaw : 0);
        f.y = f.pitch = f.wait = 0;
        f.off = null;
        f.down = true;
        f.s = 1;
      }
    }

    // ---- 位相を進める。回るときも足は動くので、その分も足す
    const travel = (v + 0.17 * k * Math.abs(this.spin)) / k, eff = Math.max(travel, 0.25);
    this.mix = gaitMix(eff);
    const T = cycleTime(eff) * (1 + ((this.spec.cycle ?? 1) - 1) * this.mix[0]), high = this.spec.high ?? [1, 1];
    if (this.low && !was) {
      this.phase = 0.08;
      this.still = 0;
      for (const i of [FL, FR]) {
        const f = this.tr[i], p = o.hand[i - 2];
        f.x = p.x;
        f.z = p.z;
        f.y = p.y;
        f.yaw = root.yaw;
        this.lift(f, i === FL ? 0.2 : 0.17, 0.02);
      }
      for (const i of [HL, HR]) this.tr[i].wait = 0;
    }
    const [ma, mb, mc] = this.mix, duty = DUTY[0] * ma + DUTY[1] * mb + (DUTY[2] - 0.06 * fast(eff)) * mc;

    if (this.low) {
      // つかえて進めない間は、運びかけの足を置いて待つ。足音も止まる
      const halt = travel < 0.06;
      // 1こまが長くても、接地している区間を飛びこえない。飛びこえると、足が前の歩の始点へ戻ってしまう
      if (!halt || this.tr.some((f) => !f.down)) this.phase = frac(this.phase + Math.min(dt / T, 0.9 * duty));
      this.arm = 1;
      for (let i = 0; i < 4; i++) {
        this.tr[i].off = null;
        const f = this.tr[i], land = LAND[0][i] * ma + LAND[1][i] * mb + LAND[2][i] * mc;
        const p = frac(this.phase - land), stance = p < duty, u = (p - duty) / (1 - duty);
        const [rx, rz] = this.rest(i), j = this.under[i >> 1];
        /** t 秒後の、付け根の真下 */
        const joint = (t: number): [number, number] => at(root.x, root.z, t, i % 2 ? -j.x : j.x, j.z, root.yaw + clamp(this.spin * t, -0.8, 0.8));
        const [hx, hz] = joint(0), far = Math.hypot(f.x - hx, f.z - hz) > j.hold;
        if (f.down && !stance && !halt) this.lift(f, 0, (0.034 + 0.03 * mb + 0.052 * mc) * high[i >> 1], u);
        else if (f.down && far && p > duty * 0.35) this.lift(f, 0.12, 0.045);
        if (!f.down) {
          const timed = f.u0 < 0;
          if (timed) f.t += dt;
          const s = timed ? Math.min(1, f.t / f.dur) : stance ? 1 : clamp((u - f.u0) / Math.max(1 - f.u0, 0.05), 0, 1);
          const left = Math.max(0, timed ? f.dur - f.t : stance ? 0 : (1 - u) * (1 - duty) * T);
          // 接地のちょうど真ん中で、足が基準の位置に来るように置く
          const ahead = clamp(left + (duty * T) / 2, 0, 0.4), yaw = root.yaw + clamp(this.spin * ahead, -0.8, 0.8);
          const [x, z] = at(root.x, root.z, ahead, rx, rz, yaw);
          // 急に曲がると、外側の足の着地点が、脚の届く所より外へ出る。着くときの付け根から届く所まで寄せる
          const [jx, jz] = joint(left), m = Math.min(1, j.land / Math.max(Math.hypot(x - jx, z - jz), 1e-6));
          this.carry(f, s, jx + (x - jx) * m, jz + (z - jz) * m, yaw);
          if (this.spec.reach && i >= FL) {
            // 前へ振り出してから、少し引き戻して着く。向きを変えている間は、控えめに
            const out = this.spec.reach * (ma + 0.5 * mb) * ss(0.25, 0.65, s) * (1 - ss(0.75, 1, s)) * ss(0.06, 0.3, travel) * (1 - ss(1, 3, Math.abs(this.spin)));
            f.x += Math.sin(f.yaw) * out;
            f.z += Math.cos(f.yaw) * out;
          }
          // 離れた直後はつま先が残り、着く前につま先を上げる。前足はとくに大きく上げて、肉球を見せる
          const toe = i < FL ? 0.2 * ss(0.5, 0.8, s) * (1 - ss(0.85, 1, s)) : (0.55 * ma + 0.4 * mb + 0.2 * mc) * ss(0.35, 0.65, s) * (1 - ss(0.72, 1, s));
          f.pitch = 0.62 * (1 - ss(0.25, 0.75, s)) * (1 - 0.35 * ma) - toe;
          if (s >= 1) this.land(f, i);
        }
        if (f.down) f.pitch = 0.62 * (1 - 0.35 * ma) * ss(0.55, 1, p / duty) * ss(0.06, 0.3, travel) * (stance ? 1 : 0);
      }
      return;
    }

    // ---- 立っている間。前足は手に戻し、後ろ足は必要なときだけ踏みかえる
    this.arm = Math.max(0, this.arm - dt / 0.26);
    const rise = this.q > 0.02;
    for (const i of [HL, HR]) {
      const f = this.tr[i], u = up[i as 0 | 1], other = this.tr[1 - i];
      const [x, z] = at(root.x, root.z, 0, u.x, u.z, root.yaw), yaw = root.yaw + u.yaw;
      if (u.free) {
        // 動きに合わせて床を離れる足は、離れたときのずれだけを消していく。
        // 位置そのものを追いかけると、蹴る足が遅れて球に届かない
        const k = Math.exp(-14 * dt), o = (f.off ??= { x: f.x - x, z: f.z - z, yaw: ang(yaw, f.yaw) });
        f.x = x + (o.x *= k);
        f.z = z + (o.z *= k);
        f.yaw = yaw + (o.yaw *= k);
        f.y *= k;
        f.pitch *= k;
        f.down = true;
        f.s = 1;
        f.wait = 0;
        continue;
      }
      f.off = null;
      f.pitch *= Math.exp(-18 * dt);
      const d = Math.hypot(f.x - x, f.z - z), dy = Math.abs(ang(f.yaw, yaw));
      if (f.down) {
        if (d > 0.03 * k || dy > 0.3) {
          // 片足ずつ。立ち上がるときだけ、少しずらして両足で軽く跳ぶ
          f.wait += dt;
          if (rise ? i === HL || f.wait > 0.05 || other.s > 0.2 : other.down || other.s > 0.8) {
            this.lift(f, rise ? 0.23 : 0.16, rise ? 0.06 : 0.034);
            f.wait = 0;
          }
        }
      }
      if (!f.down) {
        f.t += dt;
        if (f.u0 >= 0) {
          // 歩いている途中で止まった足は、そのまま立ち位置へ運ぶ
          f.u0 = -1;
          f.fx = f.x;
          f.fz = f.z;
          f.fy = f.y;
          f.fyaw = f.yaw;
          f.t = 0;
          f.dur = 0.2;
          f.lift = 0.03;
        }
        const s = Math.min(1, f.t / Math.max(f.dur, 1e-3)), left = Math.max(0, f.dur - f.t);
        const yw = yaw + clamp(this.spin * left, -0.6, 0.6);
        const [tx, tz] = at(root.x, root.z, left, u.x, u.z, yw - u.yaw);
        this.carry(f, s, tx, tz, yw);
        if (s >= 1) this.land(f, i);
      }
    }
    for (const i of [FL, FR]) {
      const f = this.tr[i];
      f.down = false;
      f.pitch *= Math.exp(-10 * dt);
    }
  }
}
