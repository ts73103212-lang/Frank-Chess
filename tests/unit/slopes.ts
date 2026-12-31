// 地面の高さの見張り。街の試験（cities/all.test.ts）と、しくみの試験（ground.test.ts）で使う
import { groundAt } from '../../src/world/ground';
import { inZones, type TownMap } from '../../src/world/townmap';

/** 登れる坂の、いちばん急なところ（1m 進むごとの高さ m） */
const STEEP = 0.6;
/** 街歩きのカメラ: フランクの南 7.9m、足もとから 3.35m。src/world/camera.ts の FollowCamera と同じ */
const BACK = 7.9, HIGH = 3.35;

/** 歩ける範囲を 0.25m ごとに調べ、がけ・急すぎる坂・手前の地面にかくれる所を集める（1種類につき、はじめの3つ） */
export function steep(map: TownMap): string[] {
  if (!map.ground.length) return [];
  const g = (x: number, z: number): number => groundAt(map.ground, x, z), seen: Record<string, string[]> = {}, d = 0.25;
  const add = (k: string, x: number, z: number, v: number): void => void (seen[k] ??= []).push(`${k} x=${x.toFixed(2)} z=${z.toFixed(2)} (${v.toFixed(2)})`);
  for (const q of map.zones) {
    const [x0, x1, z0, z1] = 'disc' in q && q.disc ? [q.disc[0] - q.disc[2], q.disc[0] + q.disc[2], q.disc[1] - q.disc[2], q.disc[1] + q.disc[2]] : q.rect!;
    for (let x = x0; x <= x1; x += d)
      for (let z = z0; z <= z1; z += d) {
        if (!inZones([q], x, z)) continue;
        const h = g(x, z);
        for (const [dx, dz] of [[d, 0], [0, d]]) {
          const r = Math.abs(g(x + dx, z + dz) - h) / d;
          if (inZones(map.zones, x + dx, z + dz) && r > STEEP + 1e-6) add('急すぎる', x, z, r);
        }
        // カメラから、フランクの胸の高さまでの線が、地面の上を通る
        for (const t of [0.2, 0.4, 0.6, 0.8, 1]) {
          const over = h + 0.6 + (HIGH - 0.6) * t - g(x, z + BACK * t);
          if (over < 0.35 * t) add('手前の地面にかくれる', x, z, over);
        }
      }
  }
  return Object.values(seen).flatMap((l) => l.slice(0, 3));
}

/** まわり r m の、歩ける所の高さの差 */
export function bumpy(map: TownMap, x: number, z: number, r: number): number {
  if (!map.ground.length) return 0;
  const h: number[] = [groundAt(map.ground, x, z)];
  for (let i = 0; i < 16; i++) for (const k of [0.5, 1]) {
    const a = (i / 16) * Math.PI * 2, p = [x + Math.sin(a) * r * k, z + Math.cos(a) * r * k] as const;
    if (inZones(map.zones, ...p)) h.push(groundAt(map.ground, ...p));
  }
  return Math.max(...h) - Math.min(...h);
}
