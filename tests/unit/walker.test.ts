import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { Dog } from '../../src/characters/dog';
import { Stepper, type UprightFoot } from '../../src/characters/gait';
import { rng } from '../../src/core/math';
import { isFree, type Collider } from '../../src/world/collision';
import { NavGrid } from '../../src/world/nav';
import { DOG_RADIUS, Walker } from '../../src/world/walker';

const puppet = (fours: number): Dog => ({ root: { position: { x: 0, y: 0, z: 0 } }, yaw: 0, height: 1, fours, speed: 0, going: false, gait: { walk: { speed: 1.15 }, run: { speed: 2.6 } } }) as unknown as Dog;
/** 北側(z=-2)に壁、まん中に植木鉢がある庭 */
const WALL: Collider = { t: 'box', a: [-6, -2.6], b: [6, -2] };
const POT: Collider = { t: 'cyl', c: [2, 0], r: 0.28 };
/** 4本足のとき、鼻先は体の中心からこれだけ前に出る(m) */
const NOSE = 0.44;

function yard(fours: number, more: Collider[] = []): { w: Walker; d: Dog; run: (sec: number, dx: number, dz: number, each?: () => void, hz?: number) => void } {
  const cs = [WALL, POT];
  const d = puppet(fours);
  const w = new Walker(d, cs, new NavGrid({ x0: -6, x1: 6, z0: -4, z1: 4 }, cs, DOG_RADIUS));
  // more は、道を調べた後に置かれた物（道すじは、それを知らない）
  cs.push(...more);
  return {
    w,
    d,
    run: (sec, dx, dz, each, hz = 60) => {
      for (let i = 0; i < Math.round(sec * hz); i++) {
        w.update(1 / hz, dx, dz);
        each?.();
      }
    },
  };
}
/** 本物の足運びをつなぎ、姿勢が変わった回数を数える */
function legs(d: Dog): { step: Stepper; flips: number; tick: (dt: number) => void } {
  const p = d.root.position, step = new Stepper({ hind: { x: 0.108, z: -0.262 }, fore: { x: 0.098, z: 0.112 }, scale: 1 });
  const up: [UprightFoot, UprightFoot] = [{ x: 0.12, z: 0, yaw: 0, free: false }, { x: -0.12, z: 0, yaw: 0, free: false }];
  const o = {
    step,
    flips: 0,
    tick: (dt: number) => {
      const was = step.low;
      step.update({ dt, root: { x: p.x, z: p.z, yaw: d.yaw }, stay: false, going: d.going, up, hand: [{ x: p.x, y: 0.4, z: p.z }, { x: p.x, y: 0.4, z: p.z }] });
      if (step.low !== was) o.flips++;
    },
  };
  Object.defineProperty(d, 'fours', { get: () => step.q });
  return o;
}
/** 街の当たり判定（rome.ts と同じく、Blender の y を -z に読みかえる） */
function city(): Collider[] {
  const j = JSON.parse(readFileSync(new URL('../../public/assets/models/rome.json', import.meta.url), 'utf8')) as { colliders: Collider[] };
  return j.colliders.map((c) => (c.t === 'cyl' ? { ...c, c: [c.c[0], -c.c[1]] } : { ...c, a: [c.a[0], -c.b[1]], b: [c.b[0], -c.a[1]] }));
}
const nose = (d: Dog): [number, number] => [d.root.position.x + Math.sin(d.yaw) * NOSE, d.root.position.z + Math.cos(d.yaw) * NOSE];

describe('壁ぎわの歩き', () => {
  it('立っている犬は、体の円で壁に止まる', () => {
    const { d, run } = yard(0);
    run(3, 0, -1);
    expect(d.root.position.z).toBeCloseTo(-2 + DOG_RADIUS, 2);
  });

  it('4本足で駆けても、鼻先が壁や植木鉢に入らない', () => {
    const a = yard(1);
    a.run(3, 0, -1, () => expect(nose(a.d)[1], '壁と鼻先').toBeGreaterThan(-2.011));
    const b = yard(1);
    b.run(3, 1, 0, () => {
      const [x, z] = nose(b.d);
      expect(Math.hypot(x - 2, z), '鉢の中心と鼻先').toBeGreaterThan(0.27);
    });
  });

  it.each([['まっすぐ', 0, -1], ['すこし斜め', 0.25, -1], ['ななめ', 0.8, -0.8], ['そっと', 0, -0.3]])('壁に押し続けている間は4本足のまま、離すと立つ（%s）', (_, dx, dz) => {
    const { d, run } = yard(0), body = legs(d);
    d.yaw = Math.PI;
    run(5, dx, dz, () => body.tick(1 / 60));
    expect([body.step.low, body.flips], '押している間').toEqual([true, 1]);
    run(1, 0, 0, () => body.tick(1 / 60));
    expect([body.step.low, body.flips, d.fours], '離したあと').toEqual([false, 2, 0]);
  });

  it.each([30, 60, 120])('本物の庭と路地で、どこからどの向きへ押し続けても、立つ・4本足を小刻みに繰り返さない（毎秒%iこま）', (hz) => {
    const cs = city(), nav = new NavGrid({ x0: -8, x1: 32, z0: -8, z1: 5.4 }, cs, DOG_RADIUS), r = rng(5), bad: string[] = [];
    // はじめの3つは、前に繰り返した場所
    const tries = [[5.02, 0.05, 118], [-6.4, 2.41, 216], [9.31, 0.73, 252]];
    while (tries.length < 90) {
      const x = -7.8 + r() * 39, z = -7.6 + r() * 12.4;
      if (isFree(x, z, DOG_RADIUS, cs)) tries.push([x, z, r() * 360]);
    }
    for (const [x, z, deg] of tries) {
      const d = puppet(0), w = new Walker(d, cs, nav), body = legs(d), a = (deg * Math.PI) / 180;
      d.root.position.x = x;
      d.root.position.z = z;
      for (let t = 0; t < 7; t += 1 / hz) {
        w.update(1 / hz, Math.sin(a), Math.cos(a));
        body.tick(1 / hz);
      }
      if (body.flips > 1) bad.push(`(${x.toFixed(2)}, ${z.toFixed(2)}) から ${deg.toFixed(0)}度: ${body.flips}回`);
    }
    expect(bad).toEqual([]);
  });

  it('壁にそって進む速さは、画面の更新が毎秒 30・60・120 回のどれでも、ほぼ同じ', () => {
    const [a, b, c] = [30, 60, 120].map((hz) => {
      const { d, run } = yard(1);
      d.root.position.x = -5;
      d.root.position.z = -1.5;
      run(3, 0.7, -0.7, undefined, hz);
      return d.root.position.x + 5;
    });
    expect(b).toBeGreaterThan(1.5);
    for (const x of [a, c]) expect(Math.abs(x / b - 1), `進んだ距離 ${[a, b, c].map((v) => v.toFixed(2)).join(' / ')}m`).toBeLessThan(0.06);
  });

  it('壁にそって歩くときは、遅くならない', () => {
    const { w, d, run } = yard(1);
    d.root.position.x = -4;
    d.root.position.z = -2 + DOG_RADIUS + 0.01;
    d.yaw = Math.PI / 2;
    run(1.5, 1, 0);
    expect(w.vx).toBeGreaterThan(2.4);
  });

  it('壁のすぐ手前を行き先にしても、鼻がつかえたまま止まらずに着く', () => {
    const { w, d, run } = yard(1), done = vi.fn();
    expect(w.goTo(0.4, -1.7, { onArrive: done })).toBe(true);
    run(4, 0, 0);
    expect(done).toHaveBeenCalledTimes(1);
    expect(Math.hypot(d.root.position.x - 0.4, d.root.position.z + 1.7)).toBeLessThan(0.3);
  });

  it('道の途中に後から置かれた物でふさがれたら、あきらめて止まる。届く所なら用事は済ませる', () => {
    // 兄が立っている所は、道すじを作ったあとに決まる
    const { w, d, run } = yard(1, [{ t: 'box', a: [-3, 0.6], b: [3, 0.9] }]), done = vi.fn();
    expect(w.goTo(0, 2.5, { onArrive: done })).toBe(true);
    run(4, 0, 0);
    expect([w.walking, d.going, done.mock.calls.length]).toEqual([false, false, 1]);
  });

  it('その場で向きを変えるときは、少しずつ回る。歩き出したら、そちらを優先する', () => {
    const { w, d, run } = yard(0);
    let was = 0, most = 0;
    w.turnTo(2.8);
    run(0.8, 0, 0, () => {
      most = Math.max(most, Math.abs(d.yaw - was));
      was = d.yaw;
    });
    expect(d.yaw).toBeCloseTo(2.8, 3);
    expect(most, '1こまに回る角度(rad)').toBeLessThan(0.14);
    w.turnTo(0);
    run(0.5, 1, 0);
    run(0.5, 0, 0);
    expect(d.yaw, '歩いた向きのまま').toBeCloseTo(Math.PI / 2, 1);
  });
});
