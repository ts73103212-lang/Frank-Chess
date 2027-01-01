import type { Dog } from '../characters/dog';
import { angDiff, clamp, damp, lerp } from '../core/math';
import { resolve, type Collider } from './collision';
import type { NavGrid, P2 } from './nav';
import { clampZones, inZones } from './townmap';

export const DOG_RADIUS = 0.3;
/** 主人公が走る速さの倍率。街を広げたとき、本人が iPhone で遊んで決めた（1.5 は少し速く、1.3 は少し遅い） */
export const DASH = 1.4;
/** 4本足のときの頭の円。体の円より前に出る鼻先を、壁や鉢に入れないために使う。背の高さを 1 とする */
const HEAD = { z: 0.35, r: 0.24 };
/** 鼻がつかえたら、ここまで近ければ着いたことにする(m) */
const NOSE_STOP = 0.36;
/** 手前の鉢などにつかえて止まっても、ここまで近ければ用事は届く(m)。鼻先が体の円より前に出る分を見込む */
const REACH = 0.5;
/** 壁などにつかえたときに、残しておく速さ(m/s) */
const SHUFFLE = 0.25;

/** 主人公を歩かせる。足の運びは「実際に進んだ距離」から決めるので、壁に当たっても足だけが滑ることはない */
export class Walker {
  speed = 0;
  /** 走る速さの倍率。歩きには効かせない */
  dash = 1;
  vx = 0;
  vz = 0;
  private path: P2[] = [];
  private onArrive: (() => void) | null = null;
  private stop = 0.06;
  private pace = 1;
  private stuck = 0;
  private r = { x: 0, z: 0, hit: false };
  private c = { x: 0, z: 0, hit: false };
  private nosed = false;
  private face: number | null = null;
  /** 目的地の印を出す位置 */
  target: P2 | null = null;

  constructor(
    readonly dog: Dog,
    private cs: readonly Collider[],
    private nav: NavGrid,
  ) {}

  get walking(): boolean {
    return this.path.length > 0;
  }

  goTo(x: number, z: number, o: { stop?: number; onArrive?: () => void; /** 1 は駆け足、0.6 なら歩いたまま */ pace?: number } = {}): boolean {
    const p = this.dog.root.position;
    const path = this.nav.path({ x: p.x, z: p.z }, { x, z });
    if (!path || !path.length) return false;
    this.path = path;
    this.target = path[path.length - 1];
    this.stop = o.stop ?? 0.06;
    this.pace = o.pace ?? 1;
    this.onArrive = o.onArrive ?? null;
    this.stuck = 0;
    return true;
  }

  /** 物の手前まで歩き、届いたら用事を始める */
  approach(s: { x: number; z: number; r: number }, use: () => void): boolean {
    const p = this.dog.root.position, far = () => Math.hypot(s.x - p.x, s.z - p.z), a0 = Math.atan2(p.x - s.x, p.z - s.z), k = s.r * 0.72;
    // まっすぐ近寄る所がふさがっていたら、左右へ30度ずつ回り込んで、空いている側から寄る。どこも空いていなければ、いちばん近い所まで
    const side = (i: number) => ({ x: s.x + Math.sin(a0 + i * (Math.PI / 6)) * k, z: s.z + Math.cos(a0 + i * (Math.PI / 6)) * k });
    const to = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6].map(side).find((q) => this.nav.open(q.x, q.z)) ?? this.nav.nearest(s.x, s.z, 30) ?? side(0);
    return this.goTo(to.x, to.z, { stop: 0.1, onArrive: () => void (far() < s.r + REACH && use()) });
  }

  cancel(): void {
    this.path = [];
    this.target = null;
    this.onArrive = null;
  }

  private arrive(): void {
    const f = this.onArrive;
    this.cancel();
    this.speed *= 0.4;
    f?.();
  }

  /**
   * 見えない壁。歩いてよい範囲へ戻し、戻した先が物の中なら、もう一度よける。
   * それでも決まらない角では、前のこまの場所にとどまる。街がどんな形でも、外へは出ない
   */
  private keep(q: { x: number; z: number; hit: boolean }): void {
    const zs = this.nav.zones, c = this.c, p = this.dog.root.position;
    if (!zs?.length) return;
    for (let i = 0; i < 3 && clampZones(zs, q.x, q.z, c).hit; i++) {
      resolve(c.x, c.z, DOG_RADIUS, this.cs, q);
      q.hit = true;
    }
    if (!inZones(zs, q.x, q.z, -1e-6) && inZones(zs, p.x, p.z, -1e-6)) {
      q.x = p.x;
      q.z = p.z;
    }
  }

  halt(): void {
    this.cancel();
    this.speed = this.vx = this.vz = 0;
    this.dog.going = false;
  }

  /** その場で向きを変える。歩き出したら、そちらが先 */
  turnTo(yaw: number): void {
    this.face = yaw;
  }

  /** dx, dz: 進みたい向き(世界座標)、長さ 0..1 が力の入れ具合 */
  update(dt: number, dx: number, dz: number): void {
    const d = this.dog, p = d.root.position, g = d.gait;
    let m = Math.hypot(dx, dz);
    if (m > 0.02) this.cancel();
    else if (this.path.length) {
      const n = this.path[0], last = this.path.length === 1;
      const ex = n.x - p.x, ez = n.z - p.z, e = Math.hypot(ex, ez);
      let left = e;
      for (let i = 1; i < this.path.length; i++) left += Math.hypot(this.path[i].x - this.path[i - 1].x, this.path[i].z - this.path[i - 1].z);
      if (e < Math.max(last ? this.stop : 0.16, this.nosed ? NOSE_STOP : 0)) {
        this.path.shift();
        if (!this.path.length) this.arrive();
      } else {
        // 遠ければ駆け足、着く前にゆるめる
        const want = Math.min(this.pace, left > 2.4 ? 1 : clamp(0.2 + (left - this.stop) * 0.42, 0.14, 0.62));
        dx = (ex / e) * want;
        dz = (ez / e) * want;
        m = want;
        // 道をふさがれて進めなければ、あきらめる。用事が届く距離かどうかは、頼んだ側が決める
        this.stuck = Math.hypot(this.vx, this.vz) < 0.12 ? this.stuck + dt : 0;
        if (this.stuck > 0.7) {
          this.arrive();
          m = 0;
        }
      }
    }
    m = clamp(m, 0, 1);
    const want = m < 0.02 ? 0 : m < 0.6 ? lerp(0.35, g.walk.speed * 1.12, m / 0.6) : lerp(g.walk.speed * 1.12, g.run.speed * this.dash, (m - 0.6) / 0.4);
    let turn = 0;
    d.going = m > 0.02;
    if (d.going) {
      this.face = null;
      const ty = Math.atan2(dx, dz), df = angDiff(d.yaw, ty);
      const rate = lerp(11, 8.5, clamp(this.speed / g.run.speed, 0, 1));
      turn = clamp(df * 12, -rate, rate) * dt;
      if (Math.abs(turn) > Math.abs(df)) turn = df;
      d.yaw = angDiff(0, d.yaw + turn);
      // 向き直っている間は速度を落とす。体の向きにしか進まないので、横すべりしない
      const align = clamp(Math.cos(angDiff(d.yaw, ty)), 0, 1);
      const w = want * (0.12 + 0.88 * align);
      this.speed += (w - this.speed) * damp(w > this.speed ? 9 : 11, dt);
    } else {
      this.speed += (0 - this.speed) * damp(13, dt);
      if (this.speed < 0.05) this.speed = 0;
      if (this.face !== null) {
        const df = angDiff(d.yaw, this.face);
        turn = clamp(df * 12, -8, 8) * dt;
        if (Math.abs(df) < 0.01 || Math.abs(turn) > Math.abs(df)) [turn, this.face] = [df, null];
        d.yaw = angDiff(0, d.yaw + turn);
      }
    }
    const sx = Math.sin(d.yaw), sz = Math.cos(d.yaw);
    const nx = p.x + sx * this.speed * dt, nz = p.z + sz * this.speed * dt;
    const q = resolve(nx, nz, DOG_RADIUS, this.cs, this.r);
    this.nosed = false;
    if (d.fours > 0) {
      const f = HEAD.z * d.height * d.fours, bx = q.x, bz = q.z;
      resolve(bx + sx * f, bz + sz * f, HEAD.r * d.height, this.cs, q);
      this.nosed = q.hit;
      // 頭を戻した分だけ下がったら、体がほかの物に入っていないかをもう一度みる
      resolve(q.x - sx * f, q.z - sz * f, DOG_RADIUS, this.cs, q);
      q.hit ||= this.nosed || bx !== nx || bz !== nz;
    }
    this.keep(q);
    const mx = q.x - p.x, mz = q.z - p.z;
    p.x = q.x;
    p.z = q.z;
    const h = Math.max(dt, 1e-4);
    this.vx = mx / h;
    this.vz = mz / h;
    // 進めなかった分だけ速さを落とす。落ち方は経過時間で決め、こまの間隔では変えない
    if (q.hit && this.speed > SHUFFLE) this.speed = Math.max(SHUFFLE, this.speed * Math.min(1, (Math.hypot(this.vx, this.vz) * 1.25) / this.speed) ** (h * 60));
  }
}
