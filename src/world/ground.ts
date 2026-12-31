// 地面の高さ。坂・アーチの橋・階段。町割り（tools/world の plan.py の GROUND）で決め、床の形も、犬や物の高さも、ここから出す。
import type { Rect } from './townmap';

/** この四角の中は、axis にそった折れ線 h の高さになる。steps は、登りきるまでの段の数（無ければ坂） */
export interface Hill {
  rect: Rect;
  axis: 'x' | 'z';
  /** [位置, 高さ] を、位置の小さい順に */
  h: [number, number][];
  steps?: number;
}

function along(h: readonly [number, number][], t: number): number {
  if (t <= h[0][0]) return h[0][1];
  for (let i = 1; i < h.length; i++)
    if (t <= h[i][0]) {
      const [a, p] = h[i - 1], [b, q] = h[i];
      return p + ((q - p) * (t - a)) / (b - a);
    }
  return h[h.length - 1][1];
}
const holds = ({ rect: r }: Hill, x: number, z: number): boolean => x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3];

/** その場の、歩く高さ(m)。書いていない所は 0。重なっていれば、先に書いた物 */
export function groundAt(hills: readonly Hill[], x: number, z: number): number {
  for (const q of hills) if (holds(q, x, z)) return along(q.h, q.axis === 'x' ? x : z);
  return 0;
}

/** 段の境目の位置と、その間の段の高さ。犬は、段のまん中を通る坂の上を歩く */
function treads(q: Hill): { at: number; to: number; y: number }[] {
  const all = q.h.slice(1).reduce((s, [, y], i) => s + Math.abs(y - q.h[i][1]), 0), out: { at: number; to: number; y: number }[] = [];
  for (let i = 1; i < q.h.length; i++) {
    const [a, p] = q.h[i - 1], [b, r] = q.h[i], n = p === r ? 1 : Math.max(1, Math.round((q.steps! * Math.abs(r - p)) / all));
    for (let k = 0; k < n; k++) out.push({ at: a + ((b - a) * k) / n, to: a + ((b - a) * (k + 1)) / n, y: p + ((r - p) * (k + 0.5)) / n });
  }
  return out;
}

/** 床の四角を、地面の高さに合わせて折った形。段の立ち上がりと、がけの横の面も付ける */
export function terrain(hills: readonly Hill[], [x0, x1, z0, z1]: Rect): { position: number[]; index: number[] } {
  const near = hills.filter(({ rect: r }) => r[0] < x1 && r[1] > x0 && r[2] < z1 && r[3] > z0), steps = new Map(near.filter((q) => q.steps).map((q) => [q, treads(q)]));
  const cuts = (axis: 'x' | 'z', lo: number, hi: number): number[] => {
    const k = axis === 'x' ? 0 : 2, l = [lo, hi];
    for (const q of near) {
      l.push(q.rect[k], q.rect[k + 1]);
      if (q.axis === axis) l.push(...(steps.get(q)?.map((t) => t.at) ?? q.h.map((p) => p[0])).filter((v) => v > q.rect[k] && v < q.rect[k + 1]));
    }
    const s = l.filter((v) => v >= lo && v <= hi).sort((a, b) => a - b);
    return s.filter((v, i) => !i || v - s[i - 1] > 1e-4);
  };
  const X = cuts('x', x0, x1), Z = cuts('z', z0, z1), position: number[] = [], index: number[] = [];
  // 高さは、ます目のまん中がどの坂に入るかで決める。境目で、となりの高さと取りちがえない
  const height = (i: number, j: number): ((x: number, z: number) => number) => {
    const cx = (X[i] + X[i + 1]) / 2, cz = (Z[j] + Z[j + 1]) / 2, q = near.find((h) => holds(h, cx, cz));
    if (!q) return () => 0;
    const c = q.axis === 'x' ? cx : cz, t = steps.get(q)?.find((s) => c >= s.at && c <= s.to);
    return t ? () => t.y : (x, z) => along(q.h, q.axis === 'x' ? x : z);
  };
  const H = Array.from({ length: X.length - 1 }, (_, i) => Array.from({ length: Z.length - 1 }, (_, j) => height(i, j)));
  const quad = (...p: [number, number, number][]): void => {
    const n = position.length / 3;
    for (const v of p) position.push(...v);
    index.push(n, n + 2, n + 1, n, n + 3, n + 2);
  };
  for (let i = 0; i + 1 < X.length; i++)
    for (let j = 0; j + 1 < Z.length; j++) {
      const a = X[i], b = X[i + 1], c = Z[j], d = Z[j + 1], h = H[i][j];
      quad([a, h(a, c), c], [b, h(b, c), c], [b, h(b, d), d], [a, h(a, d), d]);
      // となりとの段差をふさぐ。どちらが高くても見えるように、両面で描く材質を使う
      for (const [q, x, z, u, v] of [[H[i + 1]?.[j], b, c, b, d], [H[i][j + 1], a, d, b, d]] as const) {
        if (!q || (Math.abs(q(x, z) - h(x, z)) < 1e-3 && Math.abs(q(u, v) - h(u, v)) < 1e-3)) continue;
        quad([x, h(x, z), z], [u, h(u, v), v], [u, q(u, v), v], [x, q(x, z), z]);
      }
    }
  return { position, index };
}
