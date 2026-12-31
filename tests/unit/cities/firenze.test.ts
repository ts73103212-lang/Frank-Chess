// フィレンツェだけのしかけの決まり。どの街にも同じ試験は all.test.ts。
import { describe, expect, it } from 'vitest';
import map from '../../../public/assets/models/firenze_map.json';
import { CITY } from '../../../src/cities';
import { lands, sway, TRIES } from '../../../src/cities/firenze/porcellino';
import { mapUv, TINT } from '../../../src/cities/firenze/quadri';
import { groundAt } from '../../../src/world/ground';
import { readTown, type RawTown } from '../../../src/world/townmap';

const city = CITY.get('firenze')!;
const { ground } = readTown(map as unknown as RawTown), high = (x: number, z: number) => groundAt(ground, x, z);

describe('絵の中', () => {
  it('まっすぐ前が絵のまん中。右を見れば右、上を見れば上', () => {
    expect(mapUv(0, 2.2, -10)[0]).toBeCloseTo(0.5);
    expect(mapUv(3, 2.2, -10)[0]).toBeGreaterThan(0.55);
    expect(mapUv(0, 6, -10)[1]).toBeGreaterThan(mapUv(0, 0, -10)[1] + 0.2);
  });
  it('3枚とも、入る前にカメラが寄り、会話の間に中へ入る。色は1枚ずつちがう', () => {
    const p = city.tasks.filter((t) => t.kind === 'puzzle');
    expect(p).toHaveLength(3);
    for (const t of p) expect(t.before!.filter((l) => l.act)).toHaveLength(2);
    expect(new Set(TINT.map((t) => t.film)).size).toBe(3);
  });
});

describe('高さ', () => {
  it('橋のまん中は岸より 1.5 m、丘の上は 3 m 高い。回廊と絵の中は平ら', () => {
    expect(high(6.2, -0.9)).toBeCloseTo(1.5);
    expect(high(city.lift.x, city.lift.z)).toBeCloseTo(3);
    for (const x of [-10, 21.4, 26.8, 32.2, 36.9]) expect(high(x, 0)).toBe(0);
  });
});

describe('子ぶたの運だめし', () => {
  it('まん中で落とせば入り、はしでは外れる。3回まで', () => {
    expect([lands(0), lands(0.3), lands(0.5), lands(-1)]).toEqual([true, true, false, false]);
    expect(TRIES).toBe(3);
    for (let t = 0; t < 3; t += 0.1) expect(Math.abs(sway(t))).toBeLessThanOrEqual(1);
  });
});
