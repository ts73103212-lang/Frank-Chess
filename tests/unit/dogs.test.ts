import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDog } from '../../src/characters/create';
import type { Dog, DogId } from '../../src/characters/dog';
import type { FurDog } from '../../src/characters/furDog';
import { facesOf, LOOKS } from '../../src/characters/looks';
import { rng } from '../../src/core/math';
import { DOGS, UPRIGHT, WALKERS } from './kennel';

/** 絵を外したモデルを読む。骨と動きだけを使うので、画面のない所でも本物の犬を動かせる */
async function load(id: DogId): Promise<GLTF> {
  const b = readFileSync(new URL(`../../public/assets/models/${id}.glb`, import.meta.url)), n = b.readUInt32LE(12);
  const j = JSON.parse(b.toString('utf8', 20, 20 + n));
  for (const m of j.materials) {
    delete m.occlusionTexture;
    delete m.pbrMetallicRoughness?.baseColorTexture;
  }
  delete j.textures;
  delete j.images;
  const head = Buffer.alloc(20), text = Buffer.from(JSON.stringify(j).padEnd(Math.ceil(Buffer.byteLength(JSON.stringify(j)) / 4) * 4)), bin = b.subarray(20 + n);
  // GLB の先頭: 印・版・全体の長さ・JSON の長さと印
  [0x46546c67, 2, 20 + text.length + bin.length, text.length, 0x4e4f534a].forEach((v, i) => head.writeUInt32LE(v, i * 4));
  return new GLTFLoader().parseAsync(new Uint8Array(Buffer.concat([head, text, bin])).buffer, '');
}

const H = 1 / 60;
beforeEach(() => {
  // 1つの値に固定すると、three が付ける識別番号まで同じになり、動きが混ざる
  vi.spyOn(Math, 'random').mockImplementation(rng(7));
});
/** 本番の造形の犬を立たせる。骨組みは1匹ごとに要るので、そのつど読む */
async function furry(id: DogId = 'frank'): Promise<FurDog> {
  const d = createDog(id, await load(id)) as FurDog;
  d.place(0, 0, 0);
  d.setPose('idle', 0);
  for (let t = 0; t < 0.4; t += H) d.update(H);
  return d;
}
const at = (d: Dog, bone: string): THREE.Vector3 => d.bone(bone).getWorldPosition(new THREE.Vector3());
/** 進む。速さ v は、1秒に身長の何倍か。turn は1秒に回る角度(rad) */
function go(d: Dog, sec: number, v: number, o: { dt?: number; turn?: number; each?: () => void } = {}): void {
  const dt = o.dt ?? H;
  for (let t = 0; t < sec - 1e-9; t += dt) {
    d.yaw += (o.turn ?? 0) * dt;
    d.root.position.x += Math.sin(d.yaw) * v * d.height * dt;
    d.root.position.z += Math.cos(d.yaw) * v * d.height * dt;
    d.update(dt);
    o.each?.();
  }
}
const LIMBS = [['leg1_L', 'leg2_L', 'foot_L'], ['leg1_R', 'leg2_R', 'foot_R'], ['arm1_L', 'arm2_L', 'hand_L'], ['arm1_R', 'arm2_R', 'hand_R']];
const lengths = (d: Dog): number[] => LIMBS.map(([a, b, c]) => at(d, a).distanceTo(at(d, b)) + at(d, b).distanceTo(at(d, c)));

describe.each(WALKERS)('%s の4本足', (id) => {
  it('駆けている途中で1こま長く止まっても、急に向きが変わっても、手足が間のびしない', async () => {
    const d = await furry(id), rest = lengths(d);
    let worst = 0;
    const each = (): void => lengths(d).forEach((l, i) => (worst = Math.max(worst, l / rest[i])));
    // 止まる瞬間が、足運びのどこに当たっても同じであること
    for (let k = 0; k < 24; k++) {
      d.place(0, 0, 0);
      go(d, 1 + k * 0.013, 2.6);
      d.root.position.z += 2.6 * d.height * 0.1;
      d.update(0.1);
      each();
      go(d, 0.3, 2.6, { each });
    }
    expect(worst, '1こま 0.1 秒止まったあと').toBeLessThan(1.6);
    for (const a of [1.6, 2.4, -2.9]) {
      d.place(0, 0, 0);
      go(d, 1, 1.2);
      d.yaw += a;
      go(d, 0.5, 0, { each });
    }
    expect(worst, '向きが急に変わったあと').toBeLessThan(1.6);
  });

  /** 床にぴたりと着いた足が、置いた点からずれている量（身長 1 あたり）。かかとが上がっている間は、つま先を軸に足首が動くので数えない */
  const drags = (d: FurDog): number[] => d.step.feet.map((f, i) => {
    const p = at(d, LIMBS[i][2]);
    return f.down && f.pitch === 0 && (i < 2 || d.step.low) ? Math.hypot(p.x - f.x, p.z - f.z) / d.height : 0;
  });
  it('急に曲がりながら駆けても、床に着いた足は、着いた瞬間から動かない', async () => {
    const d = await furry(id), bad: string[] = [];
    for (const v of [0.6, 1.2, 1.9, 2.6])
      for (const turn of [0, 3, -3, 6, -6, 8, -8]) {
        let worst = 0;
        d.place(0, 0, 0);
        go(d, 0.8, v, { turn });
        go(d, 1.6, v, { turn, each: () => (worst = Math.max(worst, ...drags(d))) });
        if (worst > 0.001) bad.push(`毎秒${v}身長・${turn}rad: ${(worst * 1000).toFixed(1)}mm`);
      }
    expect(bad).toEqual([]);
  });

  it('駆け足から遅くなるときも、床に着いた足を引きずらない', async () => {
    const d = await furry(id), off: number[] = [];
    // 遅くなり始める瞬間が、足運びのどこに当たっても同じであること
    for (let k = 0; k < 24; k++) {
      d.place(0, 0, 0);
      go(d, 1 + k * 0.021, 2.6);
      for (let v = 2.6; v > 1.1; v -= 2.5 * H) go(d, H, v, { each: () => off.push(...drags(d)) });
      go(d, 0.4, 1.1, { each: () => off.push(...drags(d)) });
    }
    // 足運びが切り替わる途中の、ほんの1こまだけは残る（直す前は、最大4.4cmを数こま引きずっていた）
    expect(off.filter((x) => x > 0.001).length / off.length, 'ずれていた割合').toBeLessThan(0.002);
    expect(Math.max(...off), 'いちばん大きなずれ(m)').toBeLessThan(0.02);
  });
});

describe.each(UPRIGHT)('立ったままの %s', (id) => {
  it('横・前・うしろへ動いても、向きを変えても、4本足にならず、床に着いた足がすべらず、足が間のびしない', async () => {
    const d = await furry(id), rest = lengths(d), bad: string[] = [];
    // リフティングの位置取りくらいの速さ（1秒に身長の何倍か）と、進む向き
    for (const v of [0.15, 0.35, 0.6])
      for (const way of [0, Math.PI / 2, -Math.PI / 2, Math.PI])
        for (const turn of [0, 1.5]) {
          d.place(0, 0, 0);
          let slip = 0, long = 0, four = 0, was: THREE.Vector3[] = [];
          for (let t = 0; t < 2.4; t += H) {
            // 1秒動いて、止まる
            const s = t < 1.2 ? v * d.height * H : 0;
            d.root.position.x += Math.sin(way) * s;
            d.root.position.z += Math.cos(way) * s;
            if (t < 1.2) d.yaw += turn * H;
            const down = d.step.feet.map((f) => f.down);
            d.update(H);
            const now = [0, 1].map((i) => at(d, LIMBS[i][2]));
            // 前のこまも今のこまも床に着いていた足は、動いていないこと
            if (was.length) now.forEach((p, i) => (slip = Math.max(slip, down[i] && d.step.feet[i].down && d.step.feet[i].pitch === 0 ? Math.hypot(p.x - was[i].x, p.z - was[i].z) / d.height : 0)));
            was = now;
            lengths(d).forEach((l, i) => (long = Math.max(long, l / rest[i])));
            four = Math.max(four, d.fours);
          }
          if (slip > 0.001 || long > 1.6 || four > 0) bad.push(`毎秒${v}身長・向き${way.toFixed(1)}・回る${turn}: すべり ${(slip * 1000).toFixed(1)}mm のび ${long.toFixed(2)} 4本足 ${four}`);
        }
    expect(bad).toEqual([]);
  });

  it('どの気分・仕草でも、垂れた耳の先が頭の中へ入らない', async () => {
    const d = await furry(id), bad: string[] = [], q = new THREE.Quaternion();
    /** 頭から見た、耳の先のほうの骨の、外への離れ(身長 1 あたり)。折れ耳は、垂れた先の位置がモデルに書いてある */
    const out = (n: 'L' | 'R'): number => {
      const fold = d.bone(`ear2_${n}`).userData.tip as [number, number, number] | undefined;
      const tip = new THREE.Vector3(...(fold ?? [0, 0.05 * d.height, 0])).applyQuaternion(d.bone(`ear2_${n}`).getWorldQuaternion(q)).add(at(d, `ear2_${n}`)).sub(at(d, 'head')).applyQuaternion(d.bone('head').getWorldQuaternion(q).invert());
      return (Math.abs(tip.x) * (Math.sign(tip.x) === (n === 'L' ? 1 : -1) ? 1 : -1)) / d.height;
    };
    const first = Math.min(out('L'), out('R'));
    for (const mood of Object.keys(facesOf(LOOKS[id])) as Dog['mood'][])
      for (const pose of ['idle', 'talk', 'think', 'wave', 'sad', 'sit_idle', 'sit_happy', 'sit_sad'] as const) {
        d.mood = mood;
        d.setPose(pose);
        let least = 1;
        go(d, 0.9, 0, { turn: 3, each: () => (least = Math.min(least, out('L'), out('R'))) });
        if (least < first - 0.02) bad.push(`${mood}・${pose}: ${least.toFixed(3)}（立ち姿 ${first.toFixed(3)}）`);
      }
    expect(bad).toEqual([]);
  });
});

/** 動きをやめた瞬間に、手や頭がずれてよい量（身長に対する割合）。アーレは腕が身長の 30%（フランクは 23%）と長く、同じ速さで腕を下ろしても手先が大きく動く */
const JUMP: Partial<Record<DogId, number>> = { ale: 0.058 };

describe.each(DOGS)('%s の体', (id) => {
  it('よろこぶ・びっくりを途中でやめても、手や頭が一瞬で飛ばない', async () => {
    const d = await furry(id);
    for (const shot of ['cheer', 'surprise'] as const)
      for (const sec of [0.2, 0.35, 0.5, 0.7]) {
        go(d, 0.6, 0);
        d.play(shot);
        go(d, sec, 0);
        const was = ['hand_L', 'hand_R', 'head'].map((b) => at(d, b));
        d.stopShot();
        d.update(H);
        ['hand_L', 'hand_R', 'head'].forEach((b, i) => expect(at(d, b).distanceTo(was[i]), `${shot} を ${sec} 秒でやめたときの ${b}(m)`).toBeLessThan((JUMP[id] ?? 0.05) * d.height));
      }
  });

  it('目を閉じたときだけ、目のまわりの輪を沈める。開いた目では、形を変えない', async () => {
    const d = await furry(id), faces = facesOf(LOOKS[id]), shut = (): number[] => d.fur.uniforms.uShut.value.toArray();
    const settle = (mood: Dog['mood']): number[] => {
      d.mood = mood;
      let least = [1, 1];
      // まばたきの間は閉じるので、いちばん開いている時をとる
      for (let t = 0; t < 2; t += H) {
        d.update(H);
        if (t > 1) least = shut().map((v, i) => Math.min(v, least[i]));
      }
      return least;
    };
    for (const [mood, f] of Object.entries(faces) as [Dog['mood'], (typeof faces)['normal']][]) {
      if (f.happy === 1) for (const v of settle(mood)) expect(v, `${mood} にっこり閉じた目`).toBeGreaterThan(0.95);
      else if (f.up - f.down > 55) expect(settle(mood), `${mood} 開いた目`).toEqual([0, 0]);
    }
  });
});

describe('2匹の視線', () => {
  it('兄は、立ち上がったフランクの顔を見る。4本足のときの高さを見つづけない', async () => {
    const f = await furry(), d = createDog('daniele', await load('daniele'));
    d.place(0, 1.1, Math.PI);
    d.setPose('idle', 0);
    /** 兄の頭の、うつむき具合(rad) */
    const tilt = (): number => new THREE.Vector3(0, 0, 1).applyQuaternion(d.bone('head').getWorldQuaternion(new THREE.Quaternion())).y;
    d.lookAt = f;
    for (let t = 0; t < 1.5; t += H) d.update(H);
    const standing = tilt();
    // 4本足のまま着いて、そこで見はじめる
    f.place(0, -1.2, 0);
    go(f, 1.2 / 1.15, 1.15);
    expect(f.fours).toBe(1);
    d.lookAt = f;
    for (let t = 0; t < 2; t += H) {
      f.update(H);
      d.update(H);
    }
    expect(f.fours).toBe(0);
    expect(Math.abs(tilt() - standing), '立ち姿を見たときとの差').toBeLessThan(0.04);
  });
});
