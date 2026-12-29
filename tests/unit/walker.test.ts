import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { Dog } from '../../src/characters/dog';
import { Stepper, type UprightFoot } from '../../src/characters/gait';
import { rng } from '../../src/core/math';
import { BROTHER_AT, BROTHER_R, ROME_PLACES } from '../../src/data/places';
import { isFree, type Collider } from '../../src/world/collision';
import { NavGrid } from '../../src/world/nav';
import { DOG_RADIUS, Walker } from '../../src/world/walker';

const puppet = (fours: number): Dog => ({ root: { position: { x: 0, y: 0, z: 0 } }, yaw: 0, height: 1, fours, speed: 0, going: false, gait: { walk: { speed: 1.15 }, run: { speed: 2.6 } } }) as unknown as Dog;
/** 北側(z=-2)に壁、まん中に植木鉢がある庭 */
const WALL: Collider = { t: 'box', a: [-6, -2.6], b: [6, -2] };
const POT: Collider = { t: 'cyl', c: [2, 0], r: 0.28 };
/** フランクのモデルに書いてある、4本足のときの足と鼻先の位置 */
const QUAD = (() => {
  const b = readFileSync(new URL('../../public/assets/models/frank.glb', import.meta.url));
  const j = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))) as { nodes: { extras?: { quad?: { hind: { p: number[] }; fore: { p: number[] }; nose: [number, number] } } }[] };
  return j.nodes.find((n) => n.extras?.quad)!.extras!.quad!;
})();
/** 4本足のとき、鼻先は体の中心からこれだけ前に出る(m) */
const NOSE = QUAD.nose[1];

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
  const p = d.root.position, step = new Stepper({ hind: { x: QUAD.hind.p[0], z: QUAD.hind.p[2] }, fore: { x: QUAD.fore.p[0], z: QUAD.fore.p[2] }, scale: 1 });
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

  it('画面をたたけば、どこからでも調べる物に届く。手前の鉢に鼻がつかえても、何も起きないままにしない', () => {
    const cs = city(), nav = new NavGrid({ x0: -8, x1: 32, z0: -8, z1: 5.4 }, cs, DOG_RADIUS), r = rng(7), bad: string[] = [];
    const open = (x: number, z: number): boolean => {
      const end = isFree(x, z, DOG_RADIUS + 0.02, cs) && nav.path({ x: -5.6, z: -1.2 }, { x, z })?.at(-1);
      return !!end && Math.hypot(end.x - x, end.z - z) < 0.3;
    };
    for (const [id, s] of Object.entries(ROME_PLACES)) {
      // はじめの3つは、前に届かなかった場所
      const from: [number, number][] = id === 'poster' ? [[20.87, 2.79]] : id === 'dome' ? [[-3.86, -7.46]] : id === 'table' ? [[18.35, 2.17]] : [];
      while (from.length < 14) {
        const a = r() * 6.283, d = s.r + 0.2 + r() * 5, x = s.x + Math.sin(a) * d, z = s.z + Math.cos(a) * d;
        if (x > -7.8 && x < 31.6 && z > -7.6 && z < 4.8 && open(x, z)) from.push([x, z]);
      }
      for (const [x, z] of from) {
        const d = puppet(0), w = new Walker(d, cs, nav), body = legs(d), use = vi.fn();
        d.root.position.x = x;
        d.root.position.z = z;
        w.approach(s, use);
        for (let t = 0; t < 12 && !use.mock.calls.length; t += 1 / 60) {
          w.update(1 / 60, 0, 0);
          body.tick(1 / 60);
        }
        if (!use.mock.calls.length) bad.push(`${id}: (${x.toFixed(2)}, ${z.toFixed(2)}) から`);
      }
    }
    expect(bad).toEqual([]);
  });

  it.each(Object.entries(BROTHER_AT))('兄の向こう側をたたいたら、よけて回り込む。鼻先が兄に入らない（%s）', (_, { x: bx, z: bz }) => {
    const cs = city(), nav = new NavGrid({ x0: -8, x1: 32, z0: -8, z1: 5.4 }, cs, DOG_RADIUS), bad: string[] = [];
    // 兄の立つ所は、道を調べた後に決まる
    const r = BROTHER_R, box: Collider = { t: 'cyl', c: [bx, bz], r };
    cs.push(box);
    nav.refresh(bx, bz, r);
    let tried = 0;
    for (let deg = 0; deg < 360; deg += 10)
      for (const far of [1.1, 1.8, 2.6]) {
        const a = (deg * Math.PI) / 180, at = (k: number) => ({ x: bx + Math.sin(a) * far * k, z: bz + Math.cos(a) * far * k }), from = at(1), to = at(-1);
        if (![from, to].every((q) => isFree(q.x, q.z, DOG_RADIUS + 0.05, cs))) continue;
        tried++;
        const d = puppet(0), w = new Walker(d, cs, nav), body = legs(d), done = vi.fn();
        d.root.position.x = from.x;
        d.root.position.z = from.z;
        w.goTo(to.x, to.z, { onArrive: done });
        let near = 9;
        for (let t = 0; t < 8 && !done.mock.calls.length; t += 1 / 60) {
          w.update(1 / 60, 0, 0);
          body.tick(1 / 60);
          const [nx, nz] = nose(d);
          if (d.fours > 0.95) near = Math.min(near, Math.hypot(nx - bx, nz - bz));
        }
        const left = Math.hypot(d.root.position.x - to.x, d.root.position.z - to.z);
        if (left > 0.4 || near < r - 0.02) bad.push(`${deg}度 ${far}m: 残り ${left.toFixed(2)}m、鼻先は兄の中心から ${near.toFixed(2)}m`);
      }
    expect(tried).toBeGreaterThan(40);
    expect(bad).toEqual([]);
    // どけたら、また通れる
    cs.pop();
    nav.refresh(bx, bz, r);
    expect(nav.path({ x: bx - 1, z: bz }, { x: bx + 1, z: bz })).toHaveLength(1);
  });

  it('道の途中に後から置かれた物でふさがれたら、あきらめて止まる。届く所なら用事は済ませる', () => {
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
