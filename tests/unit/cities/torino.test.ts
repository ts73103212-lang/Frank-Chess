// トリノだけのしかけの決まり。どの街にも同じ試験は all.test.ts。
import { describe, expect, it } from 'vitest';
import { CITY } from '../../../src/cities';
import { advance, begin, look, period, seen, SLABS, slabZ, tick } from '../../../src/cities/torino/marcia';
import { cry, STOPS } from '../../../src/cities/torino/tram';

const city = CITY.get('torino')!;

describe('ポーンの行進', () => {
  it('番犬は、よそを向いた所から始まる。こちらを見るのは、1往復の2割から半分', () => {
    const m = begin();
    m.phase = 0.2;
    expect(seen(m)).toBe(false);
    let n = 0;
    for (let i = 0; i < 1000; i++) n += seen({ n: 0, back: 0, phase: i / 1000 }) ? 1 : 0;
    expect(n).toBeGreaterThan(200);
    expect(n).toBeLessThan(500);
  });
  it('見ていない間は1つ進み、見られている間は1つもどるだけ。はじめからにはならない', () => {
    const m = { n: 0, back: 0, phase: 0.25 };
    for (let i = 1; i <= 5; i++) {
      expect(advance(m)).toBe(true);
      expect(m.n).toBe(i);
    }
    m.phase = 0.5;
    expect(advance(m)).toBe(false);
    expect([m.n, m.back]).toEqual([4, 1]);
    expect(advance({ ...m, n: 0 })).toBe(false);
    m.phase = 0.25;
    for (let i = 0; i < 9; i++) advance(m);
    expect(m.n).toBe(SLABS);
  });
  it('3回もどされたら、見まわすのがゆっくりになり、すき間が長くなる', () => {
    const gap = (back: number): number => {
      const m = { n: 0, back, phase: 0 };
      let s = 0;
      for (let t = 0; t < period(back); t += 0.02) {
        tick(m, 0.02);
        if (!seen(m)) s += 0.02;
      }
      return s / 2;
    };
    expect(gap(0)).toBeGreaterThan(1.6);
    expect(gap(3)).toBeGreaterThan(gap(2) * 1.35);
  });
  it('顔の向きは、とぎれず、左右おなじ', () => {
    for (let k = 0; k < 1; k += 0.005) {
      expect(Math.abs(look(k + 0.005) - look(k))).toBeLessThan(0.08);
      expect(look(k)).toBeCloseTo(-look(k + 0.5), 6);
    }
  });
  it('敷石は、絵（plan.py の8枚）と同じ所。8枚目のすぐ前に、番犬がいる', () => {
    expect(slabZ(1)).toBeCloseTo(2.175, 3);
    expect(slabZ(SLABS)).toBeCloseTo(-7.975, 3);
    const s = city.stand[0], d = slabZ(SLABS) - s.z;
    expect(d).toBeGreaterThan(1.4);
    expect(d).toBeLessThan(1.95);
  });
});

it('電車は、のりばの前に着く。ことばは、行き先で変わる', () => {
  for (const [k, area] of [['reale', 'palazzo'], ['riva', 'riva']] as const) expect(city.places.some((p) => p.id === `tram_${k}` && p.area === area)).toBe(true);
  expect(STOPS.reale.x).toBeLessThan(STOPS.riva.x);
  expect(cry(2000, 'riva')).not.toBe(cry(2000, 'reale'));
});
