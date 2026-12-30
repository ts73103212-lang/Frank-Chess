// タップした場所までの道のり。歩いてよい範囲と当たり判定から粗い格子を作り、A* で障害物をよける。
import { isFree, type Collider } from './collision';
import { inZones, type Zone } from './townmap';

export interface NavBounds {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
export type P2 = { x: number; z: number };

/** 小さい順に取り出す入れ物。街ぜんたいの道を探すので、ごみを出さない形にしておく */
class Heap {
  private f: number[] = [];
  private n: number[] = [];
  get size(): number {
    return this.n.length;
  }
  push(f: number, n: number): void {
    let i = this.n.length;
    this.f.push(f);
    this.n.push(n);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.f[p] <= f) break;
      this.f[i] = this.f[p];
      this.n[i] = this.n[p];
      i = p;
    }
    this.f[i] = f;
    this.n[i] = n;
  }
  pop(): number {
    const top = this.n[0], f = this.f.pop()!, n = this.n.pop()!, len = this.n.length;
    if (len) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= len) break;
        if (c + 1 < len && this.f[c + 1] < this.f[c]) c++;
        if (this.f[c] >= f) break;
        this.f[i] = this.f[c];
        this.n[i] = this.n[c];
        i = c;
      }
      this.f[i] = f;
      this.n[i] = n;
    }
    return top;
  }
}

/** 一度に見通す長さ（格子の数）。街の端から端までを毎回確かめると、長い道で引っかかる */
const LOOK = 80;

export class NavGrid {
  readonly cell = 0.25;
  readonly w: number;
  readonly h: number;
  private free: Uint8Array;

  constructor(
    private b: NavBounds,
    private cs: readonly Collider[],
    private r: number,
    /** 歩いてよい範囲。無ければ、四角の中のどこでも */
    readonly zones: readonly Zone[] | null = null,
  ) {
    this.w = Math.ceil((b.x1 - b.x0) / this.cell);
    this.h = Math.ceil((b.z1 - b.z0) / this.cell);
    this.free = new Uint8Array(this.w * this.h);
    this.rebuild();
  }
  /** 街の一部を読みこんだ・手放したあとに、作り直す */
  rebuild(): void {
    this.scan(0, this.w - 1, 0, this.h - 1);
  }
  private scan(i0: number, i1: number, j0: number, j1: number): void {
    const { free, w: W } = this;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) free[j * W + i] = !this.zones || inZones(this.zones, this.cx(i), this.cz(j)) ? 1 : 0;
    // 物のまわりの格子だけを調べる。街が広がっても、かかる時間は物の数だけで決まる
    const k = this.r + 0.03;
    for (const c of this.cs) {
      const [x0, x1, z0, z1] = c.t === 'cyl' ? [c.c[0] - c.r, c.c[0] + c.r, c.c[1] - c.r, c.c[1] + c.r] : [c.a[0], c.b[0], c.a[1], c.b[1]];
      const a0 = Math.max(i0, Math.floor((x0 - k - this.b.x0) / this.cell)), a1 = Math.min(i1, Math.ceil((x1 + k - this.b.x0) / this.cell));
      const b0 = Math.max(j0, Math.floor((z0 - k - this.b.z0) / this.cell)), b1 = Math.min(j1, Math.ceil((z1 + k - this.b.z0) / this.cell));
      const one = [c];
      for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) if (free[j * W + i] && !isFree(this.cx(i), this.cz(j), k, one)) free[j * W + i] = 0;
    }
  }
  /** 半径 r の物を置いた・どけたあとに、その近くだけを調べ直す */
  refresh(x: number, z: number, r: number): void {
    const k = r + this.r + this.cell, [i0, j0] = this.idx(x - k, z - k), [i1, j1] = this.idx(x + k, z + k);
    this.scan(i0, i1, j0, j1);
  }
  private cx(i: number): number {
    return this.b.x0 + (i + 0.5) * this.cell;
  }
  private cz(j: number): number {
    return this.b.z0 + (j + 0.5) * this.cell;
  }
  private idx(x: number, z: number): [number, number] {
    const c = (v: number, n: number) => Math.min(Math.max(v, 0), n - 1);
    return [c(Math.floor((x - this.b.x0) / this.cell), this.w), c(Math.floor((z - this.b.z0) / this.cell), this.h)];
  }

  /** いちばん近い、立てる場所 */
  nearest(x: number, z: number, maxCells = 14): P2 | null {
    const [i0, j0] = this.idx(x, z);
    let best: P2 | null = null, bd = Infinity;
    for (let r = 0; r <= maxCells; r++) {
      for (let j = j0 - r; j <= j0 + r; j++)
        for (let i = i0 - r; i <= i0 + r; i++) {
          if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue;
          if (i < 0 || j < 0 || i >= this.w || j >= this.h || !this.free[j * this.w + i]) continue;
          const d = (this.cx(i) - x) ** 2 + (this.cz(j) - z) ** 2;
          if (d < bd) {
            bd = d;
            best = { x: this.cx(i), z: this.cz(j) };
          }
        }
      if (best) return best;
    }
    return null;
  }

  /** そこに立てるか */
  open(x: number, z: number): boolean {
    return (!this.zones || inZones(this.zones, x, z)) && isFree(x, z, this.r, this.cs);
  }
  /** 2点間をまっすぐ歩けるか */
  clear(a: P2, b: P2): boolean {
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.12), r = this.r;
    const x0 = Math.min(a.x, b.x) - r, x1 = Math.max(a.x, b.x) + r, z0 = Math.min(a.z, b.z) - r, z1 = Math.max(a.z, b.z) + r;
    const near = this.cs.filter((c) => (c.t === 'cyl' ? c.c[0] + c.r > x0 && c.c[0] - c.r < x1 && c.c[1] + c.r > z0 && c.c[1] - c.r < z1 : c.b[0] > x0 && c.a[0] < x1 && c.b[1] > z0 && c.a[1] < z1));
    for (let i = 1; i < n; i++) {
      const x = a.x + ((b.x - a.x) * i) / n, z = a.z + ((b.z - a.z) * i) / n;
      if ((this.zones && !inZones(this.zones, x, z)) || !isFree(x, z, r, near)) return false;
    }
    return true;
  }

  /** となりの格子へ。斜めは、角をこすらない時だけ */
  private around(n: number, f: (m: number, cost: number) => void, also = -1): void {
    const { w: W, h: H, free } = this, ci = n % W, cj = (n / W) | 0;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= W || j >= H) continue;
        const m = j * W + i;
        if (!free[m] && m !== also) continue;
        if (di && dj && (!free[cj * W + i] || !free[j * W + ci])) continue;
        f(m, di && dj ? 1.4142 : 1);
      }
  }

  path(from: P2, to: P2): P2[] | null {
    const goal = this.open(to.x, to.z) ? to : this.nearest(to.x, to.z);
    if (!goal) return null;
    if (this.clear(from, goal)) return [goal];
    const s = this.nearest(from.x, from.z, 6);
    if (!s) return null;
    const [si, sj] = this.idx(s.x, s.z), [gi, gj] = this.idx(goal.x, goal.z);
    const N = this.w * this.h, W = this.w;
    const start = sj * W + si, end = gj * W + gi;
    const g = new Float32Array(N).fill(Infinity), back = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const heap = new Heap();
    const est = (n: number) => Math.hypot((n % W) - gi, Math.floor(n / W) - gj);
    g[start] = 0;
    heap.push(est(start), start);
    while (heap.size) {
      const n = heap.pop();
      if (n === end) break;
      if (closed[n]) continue;
      closed[n] = 1;
      this.around(n, (m, k) => {
        const c = g[n] + k;
        if (closed[m] || c >= g[m]) return;
        g[m] = c;
        back[m] = n;
        heap.push(c + est(m), m);
      }, end);
    }
    if (back[end] < 0) return null;
    const cells: P2[] = [goal];
    for (let n = back[end]; n >= 0 && n !== start; n = back[n]) cells.push({ x: this.cx(n % W), z: this.cz((n / W) | 0) });
    return this.pull(from, cells.reverse());
  }

  /** 見通せる所まで角を省き、自然な曲がり方にする */
  private pull(from: P2, cells: P2[]): P2[] {
    const out: P2[] = [];
    let cur = from, i = 0;
    while (i < cells.length) {
      let k = i;
      for (let j = Math.min(cells.length - 1, i + LOOK); j > i; j--)
        if (this.clear(cur, cells[j])) {
          k = j;
          break;
        }
      out.push(cells[k]);
      cur = cells[k];
      i = k + 1;
    }
    return out;
  }

  /** 街のどこからでも、目的地までの遠さ。道しるべの足あとは、これを下っていく */
  field(goal: P2): Float32Array | null {
    const s = this.nearest(goal.x, goal.z);
    if (!s) return null;
    const [gi, gj] = this.idx(s.x, s.z), d = new Float32Array(this.w * this.h).fill(Infinity), heap = new Heap(), start = gj * this.w + gi;
    d[start] = 0;
    heap.push(0, start);
    const done = new Uint8Array(d.length);
    while (heap.size) {
      const n = heap.pop();
      if (done[n]) continue;
      done[n] = 1;
      this.around(n, (m, k) => {
        const c = d[n] + k;
        if (c >= d[m]) return;
        d[m] = c;
        heap.push(c, m);
      });
    }
    return d;
  }
  /** いまいる所から目的地へ向かう道の、はじめの len m。着いているか、道が無ければ空 */
  trail(field: Float32Array, from: P2, len: number): P2[] {
    const s = this.nearest(from.x, from.z, 6);
    if (!s) return [];
    let [i, j] = this.idx(s.x, s.z), n = j * this.w + i;
    if (!Number.isFinite(field[n])) return [];
    const cells: P2[] = [];
    for (let left = len / this.cell; left > 0 && field[n] > 0; ) {
      let best = n, step = 0;
      this.around(n, (m, k) => {
        if (field[m] + k * 0.001 < field[best]) [best, step] = [m, k];
      });
      if (best === n) break;
      n = best;
      left -= step;
      [i, j] = [n % this.w, (n / this.w) | 0];
      cells.push({ x: this.cx(i), z: this.cz(j) });
    }
    return cells.length ? this.pull(from, cells) : [];
  }
  /** その格子から目的地までの長さ(m) */
  distance(field: Float32Array, at: P2): number {
    const s = this.nearest(at.x, at.z, 6);
    if (!s) return Infinity;
    const [i, j] = this.idx(s.x, s.z);
    return field[j * this.w + i] * this.cell;
  }
}
