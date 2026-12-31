import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { groundAt, type Hill, terrain } from '../../src/world/ground';
import { type RawTown, readTown, type TownMap } from '../../src/world/townmap';
import { bumpy, steep } from './slopes';

const bridge: Hill = { rect: [0, 10, -2, 2], axis: 'x', h: [[0, 0], [5, 1.5], [10, 0]] };
const stairs: Hill = { rect: [10, 14, -12, -2], axis: 'z', h: [[-12, 2], [-2, 0]], steps: 8 };
const top: Hill = { rect: [8, 20, -20, -12], axis: 'z', h: [[-20, 2], [-12, 2]] };
const all = [bridge, stairs, top];

/** 床の形を真上から見て、その点の高さを読む */
function read({ position: p, index }: ReturnType<typeof terrain>, x: number, z: number): number[] {
  const out: number[] = [], v = (i: number) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
  for (let k = 0; k < index.length; k += 3) {
    const [a, b, c] = [v(index[k]), v(index[k + 1]), v(index[k + 2])];
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(d) < 1e-9) continue;
    const s = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, t = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
    if (s > 1e-6 && t > 1e-6 && s + t < 1 - 1e-6) out.push(a[1] * s + b[1] * t + c[1] * (1 - s - t));
  }
  return out;
}

describe('地面の高さ', () => {
  it('書いていない所は 0。橋はまん中がいちばん高く、階段は登りきった所で広場とつながる', () => {
    expect(groundAt(all, -3, 0)).toBe(0);
    expect(groundAt(all, 5, 0)).toBe(1.5);
    expect(groundAt(all, 2.5, 1)).toBeCloseTo(0.75);
    expect(groundAt(all, 12, -7)).toBeCloseTo(1);
    expect(groundAt(all, 12, -11.999)).toBeCloseTo(groundAt(all, 12, -12.001), 2);
  });

  it('床の形は、どこでも1枚だけで、歩く高さと合う（階段は、段の半分まで）', () => {
    const g = terrain(all, [-4, 20, -20, 4]);
    for (let x = -3.9; x < 20; x += 0.3717)
      for (let z = -19.9; z < 4; z += 0.4133) {
        const h = read(g, x, z);
        expect(h, `${x} ${z}`).toHaveLength(1);
        const half = x > 10 && x < 14 && z > -12 && z < -2 ? 2 / 8 / 2 + 1e-6 : 1e-6;
        expect(Math.abs(h[0] - groundAt(all, x, z)), `${x} ${z}`).toBeLessThanOrEqual(half);
      }
  });

  it('平らな床は、いままでどおり四角1枚', () => {
    expect(terrain([], [0, 1, 0, 1])).toEqual({ position: [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1], index: [0, 2, 1, 0, 3, 2] });
    expect(terrain(all, [30, 40, 0, 1]).index).toHaveLength(6);
  });

  it('町割りの北向きの座標を、ゲームの向きに直す', () => {
    const raw = { ambScale: 1, colorScale: 1, lights: {}, areas: {}, zones: [], venues: {}, ground: [{ rect: [10, 14, 2, 12], axis: 'y', h: [[2, 0], [12, 2]], steps: 8 }] } as unknown as RawTown;
    expect(readTown(raw).ground).toEqual([stairs]);
    expect(readTown({ ...raw, ground: undefined }).ground).toEqual([]);
  });

  it('見張り: なめらかな坂は通し、がけ・急な坂・南へ深く下りる坂は見つける', () => {
    const town = (ground: Hill[], ...rects: [number, number, number, number][]) => ({ ground, zones: rects.map((rect, i) => ({ id: `${i}`, area: 'a', rect })) }) as unknown as TownMap;
    expect(steep(town(all, [-4, 0, -2, 4], [0, 10, -2, 2], [10, 14, -12, -2], [8, 20, -20, -12]))).toEqual([]);
    expect(steep(town([{ rect: [0, 9, -9, 0], axis: 'z', h: [[-9, 2], [0, 2]] }], [-4, 9, -9, 3])).map((s) => s.split(' ')[0])).toContain('急すぎる');
    const down: Hill[] = [{ rect: [0, 5, -20, 0], axis: 'z', h: [[-20, 0], [-10, 0], [0, 5]] }, { rect: [0, 5, 0, 10], axis: 'z', h: [[0, 5], [10, 5]] }];
    expect(steep(town(down, [0, 5, -20, 10])).map((s) => s.split(' ')[0])).toEqual(Array(3).fill('手前の地面にかくれる'));
    expect(bumpy(town(all, [8, 20, -20, -2]), 12, -16, 2.5)).toBe(0);
    expect(bumpy(town(all, [8, 20, -20, -2]), 12, -13, 2.5)).toBeGreaterThan(0.2);
  });

  it('光を焼く側（plan.py）の高さと床の形も、ゲームと同じ', () => {
    const py = `import sys, json
sys.path.insert(0, 'tools/world')
import plan
plan.GROUND = json.loads(sys.argv[1])
V, F = plan.terrain((-4, 20, -4, 20))
P = [(-3.3 + i * 1.9, -3.7 + j * 1.7) for i in range(12) for j in range(13)]
print(json.dumps(dict(at=[(x, y, plan.ground(x, y)) for x, y in P], points=len(V), top=sum(v[2] for v in V))))`;
    const north = all.map((q) => ({ ...q, rect: [q.rect[0], q.rect[1], -q.rect[3], -q.rect[2]], axis: q.axis === 'x' ? 'x' : 'y', h: q.axis === 'x' ? q.h : q.h.map(([z, v]) => [-z, v]).reverse() }));
    const got = JSON.parse(execFileSync('python3', ['-c', py, JSON.stringify(north)], { encoding: 'utf8' })) as { at: [number, number, number][]; points: number; top: number };
    for (const [x, y, h] of got.at) expect(h, `${x} ${y}`).toBeCloseTo(groundAt(all, x, -y));
    const g = terrain(all, [-4, 20, -20, 4]);
    expect(got.points).toBe(g.position.length / 3);
    expect(got.top).toBeCloseTo(g.position.filter((_, i) => i % 3 === 1).reduce((a, b) => a + b, 0), 3);
  });
});
