// 街の当たり判定。箱と円だけの2次元で、壁ぎわは止まらずにすべる。

export interface BoxCollider {
  t: 'box';
  /** 最小の角 [x, z] */
  a: [number, number];
  b: [number, number];
  low?: boolean;
}
export interface CylCollider {
  t: 'cyl';
  c: [number, number];
  r: number;
  low?: boolean;
}
export type Collider = BoxCollider | CylCollider;

/** 半径 r の円を障害物の外へ押し出す。何回か繰り返すと角でも安定する */
export function resolve(x: number, z: number, r: number, cs: readonly Collider[], out: { x: number; z: number; hit: boolean } = { x: 0, z: 0, hit: false }): { x: number; z: number; hit: boolean } {
  out.hit = false;
  for (let k = 0; k < 4; k++) {
    let moved = false;
    for (const c of cs) {
      if (c.t === 'cyl') {
        const dx = x - c.c[0], dz = z - c.c[1];
        const d = Math.hypot(dx, dz), m = c.r + r;
        if (d < m) {
          const n = d > 1e-5 ? 1 / d : 0;
          x = c.c[0] + (n ? dx * n : 1) * m;
          z = c.c[1] + (n ? dz * n : 0) * m;
          moved = true;
        }
      } else {
        const nx = Math.min(Math.max(x, c.a[0]), c.b[0]), nz = Math.min(Math.max(z, c.a[1]), c.b[1]);
        const dx = x - nx, dz = z - nz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-9) {
          const d = Math.sqrt(d2);
          x = nx + (dx / d) * r;
          z = nz + (dz / d) * r;
        } else {
          // 中に入り込んだときは、いちばん近い辺から出す
          const l = x - c.a[0], ri = c.b[0] - x, t = z - c.a[1], b = c.b[1] - z;
          const m = Math.min(l, ri, t, b);
          if (m === l) x = c.a[0] - r;
          else if (m === ri) x = c.b[0] + r;
          else if (m === t) z = c.a[1] - r;
          else z = c.b[1] + r;
        }
        moved = true;
      }
    }
    if (!moved) break;
    out.hit = true;
  }
  out.x = x;
  out.z = z;
  return out;
}

/** その点に半径 r の円を置けるか */
export function isFree(x: number, z: number, r: number, cs: readonly Collider[]): boolean {
  for (const c of cs) {
    if (c.t === 'cyl') {
      if (Math.hypot(x - c.c[0], z - c.c[1]) < c.r + r) return false;
    } else {
      const nx = Math.min(Math.max(x, c.a[0]), c.b[0]), nz = Math.min(Math.max(z, c.a[1]), c.b[1]);
      if ((x - nx) ** 2 + (z - nz) ** 2 < r * r) return false;
    }
  }
  return true;
}
