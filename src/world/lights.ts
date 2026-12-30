// 時刻ごとの光の色。街の焼き込み(tools/world の LIGHTS)と同じ時刻に見えるように合わせる。
// 街だけの光は、その街の index.ts の lights に書くと、ここに加わる。
import type { LightName } from './townmap';

export interface LightLook {
  /** 空の上のほうの色。遠景の絵の上端と同じ */
  top: string;
  /** 犬や駒に当たる光 */
  sky: string;
  ground: string;
  hemi: number;
  sun: string;
  power: number;
  /** 毛のふちの光と、空気中の粒の色 */
  rim: string;
  motes: string;
}
export const LIGHTS: Record<LightName, LightLook> = {
  day: { top: '#5e9be9', sky: '#dfeaff', ground: '#c79a6a', hemi: 1.75, sun: '#ffe2b8', power: 2.7, rim: '#ffd9a0', motes: '#ffebb8' },
  sunset: { top: '#3b3366', sky: '#b9a4d6', ground: '#b5674a', hemi: 1.5, sun: '#ff9a52', power: 3.3, rim: '#ffb070', motes: '#ffc48a' },
  /** もやのかかった朝。影がやわらかい */
  morning: { top: '#a9c3dc', sky: '#e6edf4', ground: '#b9a78c', hemi: 1.95, sun: '#fff0d6', power: 1.9, rim: '#fff1d0', motes: '#fff6dc' },
  /** 日がしずんだ直後の青い時間。街の明かりが主役 */
  dusk: { top: '#24305e', sky: '#8d9bd0', ground: '#a06a4c', hemi: 1.5, sun: '#ffb27a', power: 1.7, rim: '#ffc08a', motes: '#ffd9a0' },
  /** 夜。頭の上の街灯やろうそくの光で見る */
  night: { top: '#0d1230', sky: '#6f7cb4', ground: '#8a5a38', hemi: 1.35, sun: '#ffc182', power: 2.1, rim: '#ffcf98', motes: '#ffd59a' },
};
