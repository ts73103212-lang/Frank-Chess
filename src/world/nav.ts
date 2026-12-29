// タップした場所までの道のり。当たり判定から粗い格子を作り、A* で障害物をよける。
import { isFree, type Collider } from './collision';

export interface NavBounds {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
export type P2 = { x: number; z: number };

export class NavGrid {
  readonly cell = 0.25;
  readonly w: number;
  readonly h: number;
  private free: Uint8Array;

  constructor(
    private b: NavBounds,
    private cs: readonly Collider[],
    private r: number,
  ) {
    this.w = Math.ceil((b.x1 - b.x0) / this.cell);
    this.h = Math.ceil((b.z1 - b.z0) / this.cell);
    this.free = new Uint8Array(this.w * this.h);
    this.scan(0, this.w - 1, 0, this.h - 1);
  }
  private scan(i0: number, i1: number, j0: number, j1: number): void {
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) this.free[j * this.w + i] = isFree(this.cx(i), this.cz(j), this.r + 0.03, this.cs) ? 1 : 0;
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

  /** 2点間をまっすぐ歩けるか */
  clear(a: P2, b: P2): boolean {
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.12);
    for (let i = 1; i < n; i++) if (!isFree(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n, this.r, this.cs)) return false;
    return true;
  }

  path(from: P2, to: P2): P2[] | null {
    const goal = isFree(to.x, to.z, this.r, this.cs) ? to : this.nearest(to.x, to.z);
    if (!goal) return null;
    if (this.clear(from, goal)) return [goal];
    const s = this.nearest(from.x, from.z, 6);
    if (!s) return null;
    const [si, sj] = this.idx(s.x, s.z), [gi, gj] = this.idx(goal.x, goal.z);
    const N = this.w * this.h, W = this.w;
    const start = sj * W + si, end = gj * W + gi;
    const g = new Float32Array(N).fill(Infinity), from_ = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const heap: [number, number][] = [];
    const push = (f: number, n: number) => {
      heap.push([f, n]);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = (): number => {
      const top = heap[0][1], last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    const est = (n: number) => Math.hypot((n % W) - gi, Math.floor(n / W) - gj);
    g[start] = 0;
    push(est(start), start);
    while (heap.length) {
      const n = pop();
      if (n === end) break;
      if (closed[n]) continue;
      closed[n] = 1;
      const ci = n % W, cj = (n / W) | 0;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const i = ci + di, j = cj + dj;
          if (i < 0 || j < 0 || i >= W || j >= this.h) continue;
          const m = j * W + i;
          if (closed[m] || (!this.free[m] && m !== end)) continue;
          if (di && dj && (!this.free[cj * W + i] || !this.free[j * W + ci])) continue;
          const c = g[n] + (di && dj ? 1.4142 : 1);
          if (c < g[m]) {
            g[m] = c;
            from_[m] = n;
            push(c + est(m), m);
          }
        }
    }
    if (from_[end] < 0) return null;
    const cells: P2[] = [goal];
    for (let n = from_[end]; n >= 0 && n !== start; n = from_[n]) cells.push({ x: this.cx(n % W), z: this.cz((n / W) | 0) });
    cells.reverse();
    // 見通せる所まで角を省き、自然な曲がり方にする
    const out: P2[] = [];
    let cur = from, i = 0;
    while (i < cells.length) {
      let k = i;
      for (let j = cells.length - 1; j > i; j--)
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
}
