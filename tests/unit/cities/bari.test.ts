// バーリだけのしかけの決まり。どの街にも同じ試験は all.test.ts。
import { describe, expect, it } from 'vitest';
import { CITY } from '../../../src/cities';
import { flicked } from '../../../src/cities/bari/pasta';
import { edge, PERIOD, tide } from '../../../src/cities/bari/sea';
import { better, DEALS, GOODS, worth } from '../../../src/cities/bari/swap';

const city = CITY.get('bari')!;

describe('とりかえっこ市場', () => {
  it('品物の値打ちは、駒の値打ちと同じ', () => {
    expect(Object.values(GOODS).map((g) => [g.types.join(''), g.worth])).toEqual([['p', 1], ['nb', 3], ['r', 5], ['q', 9]]);
  });
  it('3回の答えは、右・おなじ・右。どれも、数えないと分からない差', () => {
    expect(DEALS.map(better)).toEqual(['right', 'same', 'right']);
    expect(DEALS.map((d) => [worth(d.left), worth(d.right)])).toEqual([[4, 5], [9, 9], [9, 10]]);
    for (const d of DEALS) expect(better({ left: d.right, right: d.left })).toBe({ left: 'right', same: 'same', right: 'left' }[better(d)]);
  });
});

it('パスタは、軽くふれただけでは丸まらず、どちらへはらっても丸まる', () => {
  expect(flicked(6, 4)).toBe(false);
  for (const [x, y] of [[60, 0], [-60, 0], [0, 60], [0, -60], [40, 40]]) expect(flicked(x, y)).toBe(true);
});

describe('波', () => {
  it('寄せて引く。とぎれず、くり返す', () => {
    expect(tide(0)).toBe(0);
    expect(tide(PERIOD * 0.35)).toBe(1);
    expect(tide(PERIOD * 0.9)).toBe(0);
    for (let t = 0; t < PERIOD * 2; t += 0.05) expect(Math.abs(tide(t + 0.05) - tide(t))).toBeLessThan(0.06);
  });
  it('いちばん手前でも、2匹の足もとの少し先まで。いちばん奥は、岸の段', () => {
    const at = city.lift.z, far = edge(PERIOD * 0.35);
    expect(far).toBeGreaterThan(at + 0.4);
    expect(far).toBeLessThan(at + 2.2);
    expect(edge(0)).toBeLessThan(-5);
  });
});

it('港の一局は、3つの盤とねこの一局が全部すんでから', () => {
  const duel = city.tasks.find((t) => t.kind === 'match')!;
  expect([...duel.needs!].sort()).toEqual(['barca', 'cat', 'chiesa', 'pasta']);
  expect(city.stand.at(-1)).toMatchObject({ after: 'barca', area: 'porto' });
});
