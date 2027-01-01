import { describe, expect, it } from 'vitest';
import { LiftMatch, WINDOW } from '../../src/lifting/core';
import { about, chances, measure } from '../../src/lifting/skill';

describe('速さテストの計算', () => {
  const ball = (at: number, special = false) => ({ at, dur: 0.56, wide: 0.06, rally: 100, special });
  it('球ごとに、いちばん近い指を数える。押さなかった球と、得意技の球は、腕前に入れない', () => {
    const s = measure([ball(1), ball(2), ball(3), ball(4, true)], [1.02, 1.9, 2.04, 4.2]);
    expect(s.off).toEqual([20, 40, null, 200]);
    expect([s.n, s.mean, Math.round(s.sd)]).toEqual([2, 30, 14]);
  });
  it('ずれが大きいほど、見こみは下がる', () => {
    const l = [5, 22, 30, 37, 48, 90].map((x) => chances(x));
    for (let i = 1; i < l.length; i++) expect(l[i].reach).toBeLessThanOrEqual(l[i - 1].reach), expect(l[i].final).toBeLessThanOrEqual(l[i - 1].final);
    expect(chances(30).reach).toBeCloseTo(0.523);
    expect([about(0.001), about(0.52), about(0.99)]).toEqual(['ほとんどなし', '約50%', 'ほぼ確実']);
  });
  it('40球の試し: 落としても止まらず、ラリーは100回めのまま、球の速さも決めたとおり', () => {
    for (const least of [0.56, 0.45, 0.4]) {
      const m = new LiftMatch({ level: 'ex', seed: 3, keep: 95, steady: true, drill: 40, from: 100, power: least < 0.56 ? { least, haste: [0.0125, 0.5, 10] } : {} }), durs = new Set<number>();
      m.advance(1.2);
      m.tap(1.3);
      for (let i = 0; m.state !== 'over' && i < 20000; i++) {
        if (m.flight?.to === 'player') {
          durs.add(+m.flight.dur.toFixed(3));
          expect(m.rally).toBe(100);
          if (m.taken % 5) m.tap(m.arrival);
          else m.advance(m.arrival + WINDOW.bad + 0.01);
        } else m.advance(m.t + 0.01);
      }
      expect([m.state, m.taken, m.score.rival, m.stats.specials]).toEqual(['over', 40, 8, 0]);
      expect([...durs]).toEqual([least]);
    }
  });
});
