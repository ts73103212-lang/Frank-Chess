import { describe, expect, it } from 'vitest';
import { FL, FR, HL, HR, Stepper, type GaitSpec, type UprightFoot } from '../../src/characters/gait';
import { DASH } from '../../src/world/walker';

/** 体を動かして足運びを進める、小さな実験台。寸法はフランクに近い値 */
class Bench {
  readonly spec: GaitSpec;
  readonly s: Stepper;
  readonly root = { x: 0, z: 0, yaw: 0 };
  readonly up: [UprightFoot, UprightFoot] = [{ x: 0.12, z: 0, yaw: 0, free: false }, { x: -0.12, z: 0, yaw: 0, free: false }];
  v = 0;
  t = 0;
  /** 置いたままの足が、1こまで動いた最大の距離(m) */
  slip = 0;
  /** 体の基準の位置から、置いた足が前後に離れた最大の距離(m) */
  reach = 0;
  lands: { i: number; t: number }[] = [];
  constructor(more: Partial<GaitSpec> = {}) {
    this.spec = { hind: { x: 0.108, z: -0.262 }, fore: { x: 0.098, z: 0.112 }, scale: 1, ...more };
    this.s = new Stepper(this.spec);
    this.s.onLand = (i) => this.lands.push({ i, t: this.t });
    this.tick(1 / 60);
    this.slip = 0; // 最初の1こまは、原点から立ち位置へ足を置くだけ
  }
  going = false;
  tick(dt: number, stay = false): void {
    const { s, root } = this, was = s.feet.map((f) => ({ x: f.x, z: f.z, down: f.down, y: f.y }));
    this.t += dt;
    root.x += Math.sin(root.yaw) * this.v * dt;
    root.z += Math.cos(root.yaw) * this.v * dt;
    s.update({ dt, root, stay, going: this.going, up: this.up, hand: [{ x: root.x + 0.15, y: 0.4, z: root.z + 0.17 }, { x: root.x - 0.15, y: 0.4, z: root.z + 0.17 }] });
    s.feet.forEach((f, i) => {
      if (!f.down || !was[i].down || (i >= FL && !s.low)) return;
      this.slip = Math.max(this.slip, Math.hypot(f.x - was[i].x, f.z - was[i].z));
      if (s.low && s.q >= 1) {
        const n = Math.sin(root.yaw), c = Math.cos(root.yaw);
        this.reach = Math.max(this.reach, Math.abs((f.x - root.x) * n + (f.z - root.z) * c - (i < 2 ? this.spec.hind.z : this.spec.fore.z)));
      }
    });
  }
  run(sec: number, dt: number | (() => number) = 1 / 60, turn = 0, stay = false): this {
    for (const end = this.t + sec; this.t < end - 1e-9; ) {
      const h = typeof dt === 'number' ? dt : dt();
      this.root.yaw += turn * h;
      this.tick(h, stay);
    }
    return this;
  }
}

describe('4本足の足運び', () => {
  it.each([['歩き', 0.45], ['速歩', 1.15], ['駆け足', 2.6], ['全速力', 2.6 * DASH], ['その先', 3.9]])('%s: 床に置いた足は、まっすぐでも曲がっても動かない', (_, v) => {
    const b = new Bench();
    b.v = v;
    b.run(1.5).run(1.2, 1 / 60, 2.2).run(0.8, 1 / 60, -3);
    expect(b.s.low).toBe(true);
    expect(b.slip, '置いた足のずれ(m)').toBeLessThan(1e-9);
    // 足が体から離れすぎると、手足が伸びて見える
    expect(b.reach, '基準からの前後のずれ(m)').toBeLessThan(0.3);
  });

  it('こまの間隔がばらついても、置いた足は動かず、足運びの速さも変わらない', () => {
    const steps = (dt: number | (() => number)): number => {
      const b = new Bench();
      b.v = 1.15;
      b.run(1);
      b.lands.length = 0;
      b.run(4, dt);
      expect(b.slip).toBeLessThan(1e-9);
      return b.lands.length;
    };
    let n = 0;
    const want = steps(1 / 60);
    expect(want).toBeGreaterThan(30);
    for (const dt of [1 / 30, 1 / 120, () => [1 / 60, 1 / 25, 1 / 45, 1 / 18][n++ % 4]]) expect(Math.abs(steps(dt) - want), '4秒の歩数の差').toBeLessThanOrEqual(3);
  });

  it('速歩では、対角の前足と後ろ足がそろって着く', () => {
    const b = new Bench();
    b.v = 1.15;
    b.run(1.5);
    b.lands.length = 0;
    b.run(2);
    const at = (i: number) => b.lands.filter((l) => l.i === i).map((l) => l.t);
    for (const [f, h] of [[FL, HR], [FR, HL]] as const) {
      const hind = at(h);
      for (const t of at(f).slice(1, -1)) expect(Math.min(...hind.map((x) => Math.abs(x - t))), '対角の足とのずれ(秒)').toBeLessThan(0.035);
    }
  });

  describe('犬ごとの歩き方', () => {
    /** 歩きの4秒間の、歩数・足を上げた高さ・着いた所より前へ出した距離 */
    const gait = (more: Partial<GaitSpec>, i: number) => {
      const b = new Bench(more);
      b.v = 0.55;
      b.run(1.5);
      b.lands.length = 0;
      let high = 0, front = -9, over = 0;
      for (let n = 0; n < 240; n++) {
        const f = b.s.feet[i], was = f.down;
        b.tick(1 / 60);
        high = Math.max(high, f.y);
        if (!f.down) front = Math.max(front, f.z);
        else if (!was) {
          over = Math.max(over, front - f.z);
          front = -9;
        }
      }
      expect(b.slip, '置いた足のずれ(m)').toBeLessThan(1e-9);
      return { steps: b.lands.length, high, over };
    };

    it('cycle を大きくすると、同じ速さのまま、ゆっくり大またになる', () => {
      const ratio = gait({}, FL).steps / gait({ cycle: 1.5 }, FL).steps;
      expect(ratio, '歩数の比').toBeGreaterThan(1.4);
      expect(ratio, '歩数の比').toBeLessThan(1.6);
    });

    it('high は、後ろ足と前足の上がる高さを別々に変える', () => {
      const h = (more: Partial<GaitSpec>) => [HL, FL].map((i) => gait(more, i).high), [hind, fore] = h({}), [h2, f2] = h({ high: [1.3, 2] });
      expect(h2 / hind).toBeCloseTo(1.3, 1);
      expect(f2 / fore).toBeCloseTo(2, 1);
    });

    it('reach を書くと、前足だけを着く所より前へ振り出してから、引き戻して着く', () => {
      expect(gait({}, FL).over).toBeLessThan(0.002);
      expect(gait({ reach: 0.12 }, FL).over).toBeGreaterThan(0.05);
      expect(gait({ reach: 0.12 }, HL).over).toBeLessThan(0.002);
    });

    it('大またで高く足を上げる歩き方でも、曲がる・止まる・走るときに、置いた足は動かない', () => {
      const b = new Bench({ cycle: 1.5, high: [1.3, 2], reach: 0.14 });
      for (const [v, turn] of [[0.55, 0], [0.55, 2.2], [1.15, -3], [2.6, 2], [0.8, 0], [0, 0], [0.55, 4]]) {
        b.v = v;
        b.run(0.9, 1 / 60, turn);
      }
      expect(b.slip, '置いた足のずれ(m)').toBeLessThan(1e-9);
    });
  });

  it('動き出すとすぐ4本足になり、止まると立ち上がって、足をそろえる', () => {
    const b = new Bench();
    b.run(0.5);
    expect([b.s.low, b.s.q]).toEqual([false, 0]);
    b.v = 1.3;
    b.run(0.4);
    expect([b.s.low, b.s.q]).toEqual([true, 1]);
    b.run(1);
    b.v = 0;
    b.run(1.2);
    expect([b.s.low, b.s.q, b.s.arm], '1.2秒後には、立って手も自由').toEqual([false, 0, 0]);
    for (const i of [HL, HR] as const) {
      const f = b.s.feet[i], u = b.up[i as 0 | 1], c = Math.cos(b.root.yaw), n = Math.sin(b.root.yaw);
      expect(f.down).toBe(true);
      expect(Math.hypot(f.x - (b.root.x + u.x * c + u.z * n), f.z - (b.root.z - u.x * n + u.z * c)), '立ち位置とのずれ(m)').toBeLessThan(0.031);
    }
  });

  it('駆けている途中で1こま長く止まっても、足が前の歩へ飛んで戻らない', () => {
    let back = 0;
    // 止まる瞬間が、足運びのどこに当たっても同じであること
    for (let k = 0; k < 30; k++) {
      const b = new Bench();
      b.v = 2.6;
      b.run(1 + k * 0.011);
      let was = b.s.feet.map((f) => f.z);
      for (const dt of [0.1, 1 / 60, 1 / 60, 1 / 60, 1 / 60]) {
        b.tick(dt);
        b.s.feet.forEach((f, i) => (back = Math.max(back, was[i] - f.z)));
        was = b.s.feet.map((f) => f.z);
      }
    }
    expect(back, '1こまで後ろへ動いた最大の距離(m)').toBeLessThan(0.02);
  });

  it('壁につかえている間は、4本足のまま足を止めて待つ。押すのをやめると立つ', () => {
    const b = new Bench();
    b.going = true;
    b.v = 2;
    b.run(1);
    b.v = 0;
    b.run(0.6);
    b.lands.length = 0;
    b.run(3);
    expect([b.s.low, b.s.q, b.lands.length], '押している間は、姿勢も足音も変わらない').toEqual([true, 1, 0]);
    expect(b.s.feet.every((f) => f.down && f.pitch < 0.01), '4本とも床に着いている').toBe(true);
    // 進めるようになったら、すぐ歩き出す
    b.v = 1.2;
    b.run(0.5);
    expect(b.lands.length).toBeGreaterThan(2);
    b.v = 0;
    b.going = false;
    b.run(1);
    expect([b.s.low, b.s.q]).toEqual([false, 0]);
  });

  it('椅子や蹴る構えの間は、動かされても4本足にならない', () => {
    const b = new Bench();
    b.v = 0.8;
    b.run(0.6, 1 / 60, 0, true);
    expect([b.s.low, b.s.q]).toEqual([false, 0]);
  });

  it('その場でゆっくり向きを変えるだけなら、立ったまま踏みかえる', () => {
    const b = new Bench();
    b.run(0.8, 1 / 60, 2);
    expect(b.s.low).toBe(false);
    expect(b.lands.length, '踏みかえた回数').toBeGreaterThan(1);
    expect(b.slip).toBeLessThan(1e-9);
  });

  it('蹴る足は、動きの速さに遅れずについていく', () => {
    const b = new Bench(), u = b.up[1];
    b.run(0.3);
    u.free = true;
    // 引いた足を 55ms で 30cm 前へ振り出す
    u.z = -0.06;
    b.run(0.25, 1 / 60, 0, true);
    for (const z of [0.05, 0.16, 0.25]) {
      u.z = z;
      b.tick(1 / 60, true);
    }
    expect(b.s.feet[HR].z, '振り出した足の前後の位置(m)').toBeCloseTo(0.25, 2);
    expect(b.s.feet[HL].z, '軸足は動かない').toBeCloseTo(0, 3);
  });

  it('別の場所へ移したときは、足もその場に置き直す', () => {
    const b = new Bench();
    b.v = 2;
    b.run(0.7);
    b.v = 0;
    b.root.x = 30;
    b.root.z = -12;
    b.s.reset();
    b.tick(1 / 60);
    expect([b.s.low, b.s.q, b.s.v]).toEqual([false, 0, 0]);
    for (const i of [HL, HR]) expect(Math.hypot(b.s.feet[i].x - 30, b.s.feet[i].z + 12)).toBeLessThan(0.2);
  });
});
