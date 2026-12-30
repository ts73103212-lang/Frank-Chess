import { vi } from 'vitest';

// テスト共通の小道具

let ms = 0;
/**
 * 時計を差しかえる。エンジンは512局面ごとに時計を見るので、1回に進む時間(ミリ秒)が、端末の遅さになる。
 * 0 なら止まった時計で、答えは読んだ局面の数だけで決まる。本物の時計は、機械が混むと進み方が変わるので、
 * 答えの中身を確かめる試験には使わない。
 */
export function clock(step: number): void {
  vi.stubGlobal('performance', { now: () => (ms += step) });
}
export const realClock = (): void => void vi.unstubAllGlobals();

/** 種つき乱数。失敗したときに同じ対局を再現できるようにする */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
