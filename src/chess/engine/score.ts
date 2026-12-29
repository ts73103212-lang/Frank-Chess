// 探索の内部の点と、画面へ渡す点の変換

import { MATE, MATE_BOUND } from './search';

/** 公開用の点。詰みは ±(100000 - 手数) */
export function publicScore(score: number): number {
  if (score >= MATE_BOUND) return 100000 - (MATE - score);
  if (score <= -MATE_BOUND) return -100000 + (MATE + score);
  return score;
}

/** 勝ちやすさ 0..1。同じ1ポーンの差でも、互角の局面と勝勢の局面では重みが違う */
export function winChance(score: number): number {
  if (score >= MATE_BOUND) return 1;
  if (score <= -MATE_BOUND) return 0;
  return 1 / (1 + Math.exp(-score / 230));
}
