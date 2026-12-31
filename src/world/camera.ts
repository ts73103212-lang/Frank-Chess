import * as THREE from 'three';
import { clamp, damp, easeInOut, lerp } from '../core/math';
import { inZone, type Zone } from './townmap';

export interface ShotDef {
  eye: THREE.Vector3;
  at: THREE.Vector3;
  /** 縦の画角(度) */
  fov: number;
  /** カメラから、ここまでの間にある物は描かない(m) */
  cut?: number;
}
export type ShotFn = (portrait: boolean, aspect: number, t: number) => ShotDef;

export const shot = (ex: number, ey: number, ez: number, ax: number, ay: number, az: number, fov: number): ShotDef => ({
  eye: new THREE.Vector3(ex, ey, ez),
  at: new THREE.Vector3(ax, ay, az),
  fov,
});

/** 何も言わない構図での、いちばん近くに描く物までの間(m) */
const NEAR = 0.12;
/** 決められた構図の間を、いつでもなめらかにつなぐカメラ */
export class CameraRig {
  readonly cam = new THREE.PerspectiveCamera(50, 1, NEAR, 260);
  private fn: ShotFn = () => shot(0, 3.3, 9, 0, 1, 0, 50);
  private from: ShotDef | null = null;
  private k = 1;
  private dur = 1;
  private cur: ShotDef = shot(0, 3.3, 9, 0, 1, 0, 50);
  private t = 0;
  private shakeAmp = 0;
  private shakeT = 0;
  /** 画面のゆれを使わない設定 */
  calm = false;

  /** fn の構図へ sec 秒かけて移る。0 なら切り替え */
  to(fn: ShotFn, sec = 0.9): void {
    this.from = sec > 0 ? { eye: this.cur.eye.clone(), at: this.cur.at.clone(), fov: this.cur.fov, cut: this.cur.cut } : null;
    this.fn = fn;
    this.k = sec > 0 ? 0 : 1;
    this.dur = Math.max(0.001, sec);
    this.t = 0;
  }
  get moving(): boolean {
    return this.k < 1;
  }
  /** 構図の移動が終わるまで待つ。盤が動いている間に駒を触らせないために使う */
  settle(max = 6000): Promise<void> {
    const t0 = performance.now();
    return new Promise((ok) => {
      const look = () => (this.moving && performance.now() - t0 < max ? setTimeout(look, 30) : ok());
      look();
    });
  }

  shake(a: number): void {
    if (!this.calm) this.shakeAmp = Math.max(this.shakeAmp, a);
  }

  update(dt: number, w: number, h: number): void {
    const aspect = w / h;
    this.t += dt;
    const s = this.fn(aspect < 1, aspect, this.t), cut = s.cut ?? NEAR;
    if (this.k < 1 && this.from) {
      this.k = Math.min(1, this.k + dt / this.dur);
      const e = easeInOut(this.k);
      this.cur.eye.lerpVectors(this.from.eye, s.eye, e);
      this.cur.at.lerpVectors(this.from.at, s.at, e);
      this.cur.fov = lerp(this.from.fov, s.fov, e);
      this.cur.cut = lerp(this.from.cut ?? NEAR, cut, e);
    } else {
      this.cur.eye.copy(s.eye);
      this.cur.at.copy(s.at);
      this.cur.fov = s.fov;
      this.cur.cut = cut;
    }
    const c = this.cam;
    c.position.copy(this.cur.eye);
    if (this.shakeAmp > 0.0005) {
      this.shakeT += dt;
      c.position.x += Math.sin(this.shakeT * 71) * this.shakeAmp;
      c.position.y += Math.sin(this.shakeT * 93 + 1) * this.shakeAmp * 0.7;
      this.shakeAmp *= Math.exp(-9 * dt);
    }
    c.lookAt(this.cur.at);
    if (Math.abs(c.fov - this.cur.fov) > 1e-3 || Math.abs(c.aspect - aspect) > 1e-4 || Math.abs(c.near - this.cur.cut) > 0.01) {
      c.fov = this.cur.fov;
      c.aspect = aspect;
      c.near = this.cur.cut;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
  }
}

/** 庭と路地での向き。[x, 角度] の折れ線 */
const HOME_YAW: [number, number][] = [
  [-7, 30], [-4, 17], [-1, 3], [2, -5], [5, -19], [6.8, -20], [8.2, 4], [9.5, 5], [13, 2], [17, 0], [20.5, 6], [24.5, 0], [28, -9], [31, -20],
];
function along(l: readonly [number, number][], x: number): number {
  if (x <= l[0][0]) return l[0][1];
  for (let i = 1; i < l.length; i++)
    if (x <= l[i][0]) {
      const t = (x - l[i - 1][0]) / (l[i][0] - l[i - 1][0]);
      return lerp(l[i - 1][1], l[i][1], t * t * (3 - 2 * t));
    }
  return l[l.length - 1][1];
}

/**
 * 街歩きのカメラ。いつも南から北を見て、場所ごとに少しだけ向きと見上げ方を変える。
 * 指で回す操作は要らない代わりに、見せたい風景が自然に入るよう決めてある。
 */
export class FollowCamera {
  private focus = new THREE.Vector3();
  private ahead = new THREE.Vector3();
  private yaw = 0;
  private lift = 0;
  private cut = 0;
  private near = 0;
  private idle = 0;
  private init = false;

  /** rise は、その場の地面の、フランクの足もとからの高さ */
  constructor(private zones: readonly Zone[] = [], private rise: (x: number, z: number) => number = () => 0) {}

  snap(p: THREE.Vector3): void {
    this.focus.copy(p);
    this.ahead.set(0, 0, 0);
    [this.yaw, this.lift, this.cut] = this.view(p.x, p.z);
    this.init = true;
  }

  /** その場所での [向き(ラジアン), 見上げる量(m), すぐ手前の、描かない分(m)] */
  private view(x: number, z: number): [number, number, number] {
    const q = this.zones.find((v) => inZone(v, x, z)), d = THREE.MathUtils.degToRad;
    if (q?.yaw) return [d(along(q.yaw, x)), q.lift, q.cut ?? 0];
    // 奥（北）にいるときは、横を向きすぎない
    return [d(along(HOME_YAW, x)) * clamp(1.1 - Math.max(0, -z - 4) * 0.1, 0.6, 1), q?.lift ?? 0, q?.cut ?? 0];
  }

  update(dt: number, p: THREE.Vector3, vx: number, vz: number): void {
    if (!this.init) this.snap(p);
    const sp = Math.hypot(vx, vz);
    this.idle = sp > 0.1 ? 0 : this.idle + dt;
    this.near += ((this.idle > 1.6 ? 1 : 0) - this.near) * damp(0.9, dt);
    const e = damp(2.4, dt);
    // 先を見る量には限りを置く。走る主人公が、画面のはしへ寄りすぎない
    const k = Math.min(1, 3 / Math.max(sp, 1e-3));
    this.ahead.x += (vx * k * 0.42 - this.ahead.x) * e;
    this.ahead.z += (vz * k * 0.36 - this.ahead.z) * e;
    const f = damp(7, dt);
    this.focus.x += (p.x + this.ahead.x - this.focus.x) * f;
    this.focus.z += (p.z + this.ahead.z - this.focus.z) * f;
    const [yaw, lift, cut] = this.view(p.x, p.z);
    this.yaw += (yaw - this.yaw) * damp(1.7, dt);
    this.lift += (lift - this.lift) * damp(1.3, dt);
    this.cut += (cut - this.cut) * damp(5, dt);
  }

  get heading(): number {
    return this.yaw;
  }

  readonly fn: ShotFn = (portrait, aspect) => {
    const n = this.near;
    const fov = portrait ? lerp(52, 47, n) : clamp(46 / Math.max(aspect, 1) + 14, 30, 46);
    const d = portrait ? lerp(7.9, 6.6, n) : lerp(8.6, 7.4, n);
    const h = portrait ? lerp(3.35, 2.6, n) : lerp(3.0, 2.4, n);
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const fx = this.focus.x, fz = this.focus.z;
    // 目線は頭の少し上。縦長では空と足もとの両方が入る高さにする
    const ay = (portrait ? 1.12 : 0.95) + this.lift, ex = fx + s * d, ez = fz + c * d;
    // 平らな所なら、3.3m までの床と低い物は、もともと画面の下に外れている。止まって寄ったときと、カメラの足もとが高い坂では、短くする
    const up = Math.max(0, this.rise(ex, ez), this.rise(ex - s * 2.5, ez - c * 2.5));
    return { eye: new THREE.Vector3(ex, h, ez), at: new THREE.Vector3(fx - s * 0.7, ay, fz - c * 0.7), fov, cut: Math.max(NEAR, this.cut * lerp(1, 0.76, n) - up / 0.6) };
  };
}
