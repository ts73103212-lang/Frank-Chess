import type { Dog } from '../characters/dog';
import { angDiff, clamp, damp, lerp } from '../core/math';
import { resolve, type Collider } from './collision';
import type { NavGrid, P2 } from './nav';

export const DOG_RADIUS = 0.3;

/** 主人公を歩かせる。足の運びは「実際に進んだ距離」から決めるので、壁に当たっても足だけが滑ることはない */
export class Walker {
  speed = 0;
  vx = 0;
  vz = 0;
  private path: P2[] = [];
  private onArrive: (() => void) | null = null;
  private stop = 0.06;
  private stuck = 0;
  private r = { x: 0, z: 0, hit: false };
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

  goTo(x: number, z: number, o: { stop?: number; onArrive?: () => void } = {}): boolean {
    const p = this.dog.root.position;
    const path = this.nav.path({ x: p.x, z: p.z }, { x, z });
    if (!path || !path.length) return false;
    this.path = path;
    this.target = path[path.length - 1];
    this.stop = o.stop ?? 0.06;
    this.onArrive = o.onArrive ?? null;
    this.stuck = 0;
    return true;
  }

  cancel(): void {
    this.path = [];
    this.target = null;
    this.onArrive = null;
  }

  halt(): void {
    this.cancel();
    this.speed = this.vx = this.vz = 0;
    this.dog.speed = 0;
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
      if (e < (last ? this.stop : 0.16)) {
        this.path.shift();
        if (!this.path.length) {
          const f = this.onArrive;
          this.cancel();
          this.speed *= 0.4;
          f?.();
        }
      } else {
        // 遠ければ駆け足、着く前にゆるめる
        const want = left > 2.4 ? 1 : clamp(0.2 + (left - this.stop) * 0.42, 0.14, 0.62);
        dx = (ex / e) * want;
        dz = (ez / e) * want;
        m = want;
        this.stuck = this.speed > 0.4 && Math.hypot(this.vx, this.vz) < 0.12 ? this.stuck + dt : 0;
        if (this.stuck > 0.7) this.cancel();
      }
    }
    m = clamp(m, 0, 1);
    const want = m < 0.02 ? 0 : m < 0.6 ? lerp(0.35, g.walk.speed * 1.12, m / 0.6) : lerp(g.walk.speed * 1.12, g.run.speed, (m - 0.6) / 0.4);
    let turn = 0;
    if (m > 0.02) {
      const ty = Math.atan2(dx, dz), df = angDiff(d.yaw, ty);
      const rate = lerp(11, 7.5, clamp(this.speed / g.run.speed, 0, 1));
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
    }
    const sx = Math.sin(d.yaw), sz = Math.cos(d.yaw);
    const nx = p.x + sx * this.speed * dt, nz = p.z + sz * this.speed * dt;
    const q = resolve(nx, nz, DOG_RADIUS, this.cs, this.r);
    const mx = q.x - p.x, mz = q.z - p.z;
    p.x = q.x;
    p.z = q.z;
    const h = Math.max(dt, 1e-4);
    this.vx = mx / h;
    this.vz = mz / h;
    const along = (mx * sx + mz * sz) / h;
    if (q.hit) this.speed = Math.min(this.speed, Math.max(0.25, Math.hypot(this.vx, this.vz) * 1.25));
    // その場で向きを変えるときは、小さく足踏みさせる
    const pivot = Math.abs(turn / h) * 0.055;
    d.speed = Math.abs(along) > 0.03 ? Math.max(along, pivot) : pivot > 0.12 ? pivot : 0;
  }
}
