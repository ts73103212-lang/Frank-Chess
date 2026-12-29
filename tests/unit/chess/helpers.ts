import { vi } from 'vitest';

// 読みをたくさん走らせるテストなので、ほかの重い処理と同時に動く環境でも時間切れにならない上限にしておく
vi.setConfig({ testTimeout: 60000 });

// テスト共通の小道具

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
