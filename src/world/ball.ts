import * as THREE from 'three';
import { clamp } from '../core/math';
import { resolve, type Collider } from './collision';
import { clampZones, type Zone } from './townmap';

export const BALL_R = 0.155;

/** 革のサッカーボール。32枚の面を式で描くので画像は要らない */
export function ballTexture(w = 512): THREE.Texture {
  const h = w / 2, d = new Uint8Array(w * h * 4);
  const g = (1 + Math.sqrt(5)) / 2;
  const P: number[][] = [], H: number[][] = [];
  const nrm = (v: number[]) => {
    const l = Math.hypot(v[0], v[1], v[2]);
    return v.map((x) => x / l);
  };
  for (const a of [-1, 1]) for (const b of [-g, g]) P.push(nrm([0, a, b]), nrm([a, b, 0]), nrm([b, 0, a]));
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) H.push(nrm([a, b, c]));
  for (const a of [-1 / g, 1 / g]) for (const b of [-g, g]) H.push(nrm([0, a, b]), nrm([a, b, 0]), nrm([b, 0, a]));
  const all = [...P.map((v) => [...v, 1]), ...H.map((v) => [...v, 0])];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const th = ((y + 0.5) / h) * Math.PI, ph = ((x + 0.5) / w) * Math.PI * 2;
      const nx = -Math.cos(ph) * Math.sin(th), ny = Math.cos(th), nz = Math.sin(ph) * Math.sin(th);
      let a = -9, b = -9, pent = 0;
      for (const v of all) {
        // 五角形は少し小さい面なので、境い目の位置を足し算で寄せる
        const q = nx * v[0] + ny * v[1] + nz * v[2] - (v[3] ? 0.021 : 0);
        if (q > a) {
          b = a;
          a = q;
          pent = v[3];
        } else if (q > b) b = q;
      }
      const seam = clamp((a - b) / 0.016, 0, 1), puff = 0.9 + 0.1 * clamp((a - 0.86) / 0.12, 0, 1);
      const n = 0.985 + 0.03 * Math.sin(x * 12.9898 + y * 78.233) * Math.cos(x * 3.1 - y * 5.7);
      const c = pent ? [44, 42, 50] : [246, 240, 228];
      const i = (y * w + x) * 4, k = (0.42 + 0.58 * seam) * puff * n;
      d[i] = c[0] * k;
      d[i + 1] = c[1] * k;
      d[i + 2] = c[2] * k;
      d[i + 3] = 255;
    }
  const t = new THREE.DataTexture(d, w, h);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const _ax = new THREE.Vector3(), _q = new THREE.Quaternion();

/** 庭に転がっているボール。押すと転がり、壁や鉢ではね返る */
/** 歩ける範囲から、これより外へ出たボールは取りに行けない(m) */
export const OVER = 1.5;

export class FreeBall {
  readonly pos = new THREE.Vector3(1.9, BALL_R, 1.6);
  readonly vel = new THREE.Vector3();
  readonly rot = new THREE.Quaternion();
  active = true;
  onBounce?: (speed: number) => void;
  onWall?: (x: number, z: number, speed: number) => void;
  private r = { x: 0, z: 0, hit: false };
  private c = { x: 0, z: 0, hit: false };
  /** 塀や川の向こうへ飛んだ。(x, z) は、いちばん近い街の中 */
  onLost?: (x: number, z: number) => void;

  constructor(
    private cs: readonly Collider[],
    /** 犬が歩ける範囲。少しはみ出しただけなら、ゆるい坂のように転がって戻る */
    private zones: readonly Zone[] = [],
  ) {}

  reset(x: number, z: number): void {
    this.pos.set(x, BALL_R, z);
    this.vel.set(0, 0, 0);
  }

  kick(vx: number, vy: number, vz: number): void {
    this.vel.set(vx, vy, vz);
  }

  update(dt: number): void {
    if (!this.active) return;
    let t = Math.min(dt, 0.1);
    while (t > 0) {
      const h = Math.min(t, 1 / 90);
      t -= h;
      this.step(h);
    }
  }

  private step(h: number): void {
    const p = this.pos, v = this.vel;
    const air = p.y > BALL_R + 0.004 || v.y > 0.05;
    if (air) v.y -= 9.0 * h;
    else {
      // 石畳の転がり。止まりぎわは早めに落ち着かせる
      const s = Math.hypot(v.x, v.z);
      const f = s > 0 ? Math.max(0, s - (0.55 + s * 0.42) * h) / s : 0;
      v.x *= f;
      v.z *= f;
    }
    p.addScaledVector(v, h);
    if (p.y < BALL_R) {
      p.y = BALL_R;
      if (v.y < -0.7) {
        this.onBounce?.(-v.y);
        v.y = -v.y * 0.56;
        v.x *= 0.92;
        v.z *= 0.92;
      } else v.y = 0;
    }
    const q = resolve(p.x, p.z, BALL_R, this.cs, this.r);
    if (q.hit) {
      let nx = q.x - p.x, nz = q.z - p.z;
      const l = Math.hypot(nx, nz);
      if (l > 1e-6) {
        nx /= l;
        nz /= l;
        const d = v.x * nx + v.z * nz;
        if (d < 0) {
          const sp = -d;
          v.x -= 1.62 * d * nx;
          v.z -= 1.62 * d * nz;
          if (sp > 0.5) this.onWall?.(q.x - nx * BALL_R, q.z - nz * BALL_R, sp);
        }
      }
      p.x = q.x;
      p.z = q.z;
    }
    if (this.zones.length && clampZones(this.zones, p.x, p.z, this.c).hit) {
      const dx = this.c.x - p.x, dz = this.c.z - p.z;
      v.x += dx * 9 * h;
      v.z += dz * 9 * h;
      if (Math.hypot(dx, dz) > OVER) this.onLost?.(this.c.x, this.c.z);
    }
    const s = Math.hypot(v.x, v.z);
    if (s > 1e-3) {
      _ax.set(v.z / s, 0, -v.x / s);
      this.rot.premultiply(_q.setFromAxisAngle(_ax, (s * h) / BALL_R));
      if (this.rot.lengthSq() > 0) this.rot.normalize();
    }
  }
}
