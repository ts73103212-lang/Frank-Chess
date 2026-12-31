// ナポリだけのしかけの決まり。どの街にも同じ試験は all.test.ts。
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CITY } from '../../../src/cities';
import { bell, done, GATE, passed, start, step, tap } from '../../../src/cities/napoli/blind';
import { gust, RING, SEATS, watch } from '../../../src/cities/napoli/ring';
import { endAt } from '../../../src/cities/napoli/scope';

const city = CITY.get('napoli')!;
/** play は、たたく側（0 ならたたかない）を決める。0.4秒に1回まで */
const walk = (side: 1 | -1, play: (b: number) => 1 | -1 | 0) => {
  const w = start(side);
  for (let last = -1; !done(w) && w.t < 60; ) {
    step(w, 1 / 60);
    const p = play(bell(w));
    if (p && w.t - last > 0.4) (tap(w, p), (last = w.t));
  }
  return w;
};

describe('目かくし歩き', () => {
  it('何もしないと、どちらの側でも、馬の間からそれる', () => {
    for (const s of [1, -1] as const) expect(passed(walk(s, () => 0)), String(s)).toBe(false);
  });
  it('鈴の鳴るほうをたたけば、15秒ほどで通れる', () => {
    for (const s of [1, -1] as const) {
      const w = walk(s, (b) => (Math.abs(b) > 0.12 ? (b > 0 ? 1 : -1) : 0));
      expect(passed(w)).toBe(true);
      expect(Math.abs(w.x)).toBeLessThan(GATE * 0.6);
      expect(w.t).toBeGreaterThan(12);
      expect(w.t).toBeLessThan(18);
    }
  });
  it('片側ばかりたたいても、必ず終わる', () => {
    for (const s of [1, -1] as const) for (const p of [1, -1] as const) expect(walk(s, () => p).t).toBeLessThan(40);
  });
});

it('望遠鏡は、左右のはしだけで見つかる', () => {
  expect([0, 0.05, 0.3, 0.5, 0.8, 0.96, 1].map(endAt)).toEqual(['left', 'left', null, null, null, 'right', 'right']);
});

describe('仲間の輪', () => {
  it('見物のねこは、まん中から 3.2 m より外。馬の台には、かさならない', () => {
    for (const s of SEATS) {
      expect(Math.hypot(s.x - RING.x, s.z - RING.z)).toBeGreaterThan(3.2);
      expect(Math.abs(s.x) < 3.2 || s.z > -36.4).toBe(true);
    }
  });
  it('ラリーが続くと、風が強くなる。はてはある', () => {
    expect(gust(0)).toBe(1);
    expect(gust(6)).toBeGreaterThan(2);
    expect(gust(99)).toBe(gust(12));
    expect(() => watch(0.016, new THREE.Vector3(0, 1, 0))).not.toThrow();
  });
});

it('赤い角は、下町の通りに3つ。どれも同じ手帳の1ページ', () => {
  const l = city.places.filter((p) => p.find === 'napoli_corno');
  expect(l.map((p) => p.area)).toEqual(['spacca', 'spacca', 'spacca']);
});

it('卵城の一局は、3つの盤とねこの一局と、みんなの輪がすんでから', () => {
  const need = (id: string) => [...(city.tasks.find((t) => t.id === id)!.needs ?? [])].sort();
  expect(need('duel')).toEqual(['ball']);
  expect(need('ball')).toEqual(['cat', 'cavallo', 'cortile', 'forno']);
  expect(city.stand.at(-1)).toMatchObject({ after: 'ball', area: 'ovo' });
});
