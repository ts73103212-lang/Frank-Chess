// 速さテストの計算。指の時刻から、ずれ（ばらつき）とくせを出し、100回まで届く見こみを言う。画面には依存しない。
import { clamp, lerp } from '../core/math';

/** 弟へ飛んできた球。at は着く時刻(秒)、wide はそのときの判定の幅(秒) */
export interface Came {
  at: number;
  dur: number;
  wide: number;
  rally: number;
  special: boolean;
}
export interface Skill {
  /** 球ごとの、押した時刻のずれ(ミリ秒)。+なら遅い。押さなかった球は null */
  off: (number | null)[];
  /** ばらつき(標準偏差)とくせ(平均)。ミリ秒 */
  sd: number;
  mean: number;
  /** 測れた球の数 */
  n: number;
}

/** これより離れた指は、その球をねらったものではない(秒) */
const NEAR = 0.3;
export function measure(balls: readonly Came[], taps: readonly number[]): Skill {
  const off = balls.map((b) => {
    const d = taps.map((t) => t - b.at).filter((x) => Math.abs(x) < NEAR).sort((a, c) => Math.abs(a) - Math.abs(c))[0];
    return d === undefined ? null : Math.round(d * 1000);
  });
  // 得意技の球は、動きがちがうので、腕前の数には入れない
  const v = off.filter((x, i): x is number => x !== null && !balls[i].special), n = v.length, mean = n ? v.reduce((a, b) => a + b, 0) / n : 0;
  return { off, n, mean, sd: n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0 };
}

/** ずれ(ミリ秒)ごとの、いまの決まりで100回まで届く割合と、決勝（5点先取）に勝てる割合。tools/lifting/rally.mjs と同じ数え方で、前もって数えた */
const SD = [15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70];
const REACH = [0.98, 0.905, 0.749, 0.523, 0.316, 0.169, 0.089, 0.046, 0.021, 0.005, 0.001];
const FINAL = [1, 1, 0.988, 0.793, 0.386, 0.097, 0.018, 0.002, 0, 0, 0];
const read = (l: readonly number[], sd: number): number => {
  const x = clamp(sd, SD[0], SD[SD.length - 1]), i = Math.min(SD.length - 2, SD.findIndex((s, k) => x >= s && x <= SD[k + 1]));
  return lerp(l[i], l[i + 1], (x - SD[i]) / (SD[i + 1] - SD[i]));
};
export const chances = (sd: number): { reach: number; final: number } => ({ reach: read(REACH, sd), final: read(FINAL, sd) });
/** 割合を、ことばに。0 と 100 は言い切らない */
export const about = (p: number): string => (p < 0.03 ? 'ほとんどなし' : p > 0.97 ? 'ほぼ確実' : `約${Math.round(p * 20) * 5 || 5}%`);
