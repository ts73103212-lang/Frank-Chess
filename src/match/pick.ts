// 指の位置から「どのマスのつもりか」を決める。3Dでも真上でも同じ決め方にする。
// 画面に見えている物だけでなく、いま選べる相手だけを候補にして、いちばん近いものを選ぶ。

import type { Square } from '../chess/types';

export interface Spot {
  sq: Square;
  /** マスの中心 */
  x: number;
  y: number;
  size: number;
  /** 駒の頭。無ければマスの中心と同じ */
  tx: number;
  ty: number;
}

/** 点と線分の距離 */
export function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

/** 指から、そのマス（立っている駒の頭まで）への近さ。1マスの長さが1 */
export const gap = (px: number, py: number, s: Spot): number => Math.min(Math.hypot(px - s.x, py - s.y), segDist(px, py, s.x, s.y, s.tx, s.ty)) / Math.max(s.size, 1);

/** 駒を選ぶ。足もとから頭までのどこを押しても、その駒とみなす */
export function pickPiece(px: number, py: number, own: readonly Spot[], slack = 0.62): Square | null {
  let best: Square | null = null, bd = Infinity;
  for (const s of own) {
    const d = segDist(px, py, s.x, s.y, s.tx, s.ty) / Math.max(s.size, 1);
    // 足もと側をわずかに優先し、奥の駒の頭と手前の駒の足もとが重なったときに手前を選ぶ
    const foot = Math.hypot(px - s.x, py - s.y) / Math.max(s.size, 1);
    const score = d + foot * 0.12;
    if (d <= Math.max(slack, 22 / Math.max(s.size, 1)) && score < bd) {
      bd = score;
      best = s.sq;
    }
  }
  return best;
}

/**
 * 移動先を選ぶ。合法な移動先だけを候補にし、隣り合う候補との境目に近い、どちらとも取れる押し方は受け付けない。
 * 返り値 'unsure' は「近くに候補はあるが、決めきれない」。
 */
export function pickTarget(px: number, py: number, targets: readonly Spot[]): Square | 'unsure' | null {
  const l = targets
    .map((s) => ({ sq: s.sq, d: Math.min(Math.hypot(px - s.x, py - s.y), segDist(px, py, s.x, s.y, s.tx, s.ty) + s.size * 0.12) / Math.max(s.size, 1), px: 22 / Math.max(s.size, 1) }))
    .sort((a, b) => a.d - b.d);
  const a = l[0], b = l[1];
  if (!a || a.d > Math.max(0.68, a.px)) return null;
  if (b && b.d - a.d < 0.07 && a.d > 0.4) return 'unsure';
  return a.sq;
}
