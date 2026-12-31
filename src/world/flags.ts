// 祭りのあとの街。旗と洗たく物とひもは1つの形にまとめて焼いてあるので、つながった面ごとに見分けて、旗だけを外す。
import type * as THREE from 'three';

/** つながった面の組。三角の旗は 5点3枚。たて長の大きな旗は、しま1本ごとに 3列で、2×段の数の面 */
const isPennant = (points: number, faces: number): boolean => points === 5 && faces === 3;
const isBanner = (points: number, faces: number): boolean => points % 3 === 0 && points >= 9 && faces === ((points / 3 - 1) * 4);
/** 三角の旗は、これだけに1枚が、まだひもに残っている */
const LEFT = 9;

/** 旗を外した面の並び。旗が無ければ null */
export function withoutFlags(index: ArrayLike<number>, count: number): number[] | null {
  const up = Int32Array.from({ length: count }, (_, i) => i);
  const root = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  for (let i = 0; i < index.length; i += 3) {
    const a = root(index[i]);
    up[root(index[i + 1])] = a;
    up[root(index[i + 2])] = a;
  }
  const points = new Map<number, Set<number>>(), faces = new Map<number, number>();
  for (let i = 0; i < index.length; i++) {
    const r = root(index[i]);
    (points.get(r) ?? points.set(r, new Set()).get(r)!).add(index[i]);
    if (i % 3 === 0) faces.set(r, (faces.get(r) ?? 0) + 1);
  }
  const gone = new Set<number>();
  let n = 0;
  for (const [r, p] of points) {
    if (isPennant(p.size, faces.get(r)!)) {
      if (n++ % LEFT !== 4) gone.add(r);
    } else if (isBanner(p.size, faces.get(r)!)) gone.add(r);
  }
  if (!gone.size) return null;
  const keep: number[] = [];
  for (let i = 0; i < index.length; i += 3) if (!gone.has(root(index[i]))) keep.push(index[i], index[i + 1], index[i + 2]);
  return keep;
}

/** 旗を外す・もどす。もとの並びは、形といっしょに持っておく */
export function furl(g: THREE.BufferGeometry, on: boolean): void {
  const own = g.userData as { hung?: THREE.BufferAttribute | null };
  if (!on) {
    if (own.hung) g.setIndex(own.hung);
    return;
  }
  const hung = (own.hung ??= g.index);
  if (!hung) return;
  const keep = withoutFlags(hung.array, g.attributes.position.count);
  if (keep) g.setIndex(keep);
}
