import { existsSync, readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AlleyCats, type AlleyKind } from '../../src/characters/alleyCats';
import type { CatId, Dog } from '../../src/characters/dog';
import { createDog } from '../../src/characters/create';
import { rng } from '../../src/core/math';

vi.mock('../../src/characters/fur', async (real) => ({ ...(await real<object>()), furStrands: () => new THREE.Texture() }));

/** 絵を外したモデルを読む。画面のない所でも、本物のねこを動かせる */
async function load(name: string): Promise<GLTF> {
  const b = readFileSync(new URL(`../../public/assets/models/${name}.glb`, import.meta.url)), n = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + n));
  for (const m of j.materials ?? []) {
    delete m.occlusionTexture;
    delete m.pbrMetallicRoughness?.baseColorTexture;
  }
  delete j.textures;
  delete j.images;
  const raw = Buffer.from(JSON.stringify(j)), text = Buffer.concat([raw, Buffer.alloc((4 - (raw.length % 4)) % 4, ' ')]), head = Buffer.alloc(20), bin = b.subarray(20 + n);
  [0x46546c67, 2, 20 + text.length + bin.length, text.length, 0x4e4f534a].forEach((v, i) => head.writeUInt32LE(v, i * 4));
  return new GLTFLoader().parseAsync(new Uint8Array(Buffer.concat([head, text, bin])).buffer, '');
}
const size = (path: string): number => statSync(new URL(`../../public/assets/${path}`, import.meta.url)).size;
const at = (d: Dog, bone: string): THREE.Vector3 => d.bone(bone).getWorldPosition(new THREE.Vector3());
const H = 1 / 60;
beforeEach(() => void vi.spyOn(Math, 'random').mockImplementation(rng(7)));

describe.each<CatId>(['tito', 'adriano'])('対局するねこ: %s', (id) => {
  const seated = async (): Promise<Dog> => {
    const d = createDog(id, await load(id));
    d.place(0, 0, 0);
    d.setPose('sit_idle', 0);
    return d;
  };

  it('どの気分・仕草でも、体が乱れず、頭が胸より上にある', async () => {
    const d = await seated();
    for (const mood of ['normal', 'smile', 'surprise', 'sad'] as const)
      for (const pose of ['sit_idle', 'sit_think', 'sit_happy', 'sit_sad'] as const) {
        d.mood = mood;
        d.setPose(pose);
        for (let t = 0; t < 1.5; t += H) d.update(H);
        d.root.updateMatrixWorld(true);
        const p = [at(d, 'head'), at(d, 'hand_L'), at(d, 'hand_R')];
        expect(p.flatMap((v) => v.toArray()).every(Number.isFinite), `${mood} ${pose}`).toBe(true);
        expect(p[0].y, `${mood} ${pose} 頭の高さ`).toBeGreaterThan(at(d, 'chest').y);
        for (const v of p) expect(v.length(), `${mood} ${pose}`).toBeLessThan(2 * d.height);
      }
  });

  it('駒を動かす手が、前へ伸びて、もどる', async () => {
    const d = await seated(), z = (): number => Math.max(at(d, 'hand_L').z, at(d, 'hand_R').z);
    for (let t = 0; t < 1; t += H) d.update(H);
    const rest = z();
    let far = -9;
    d.play('sit_move');
    for (let t = 0; t < 3; t += H) {
      d.update(H);
      far = Math.max(far, z());
    }
    expect(far - rest, '手が伸びた長さ(m)').toBeGreaterThan(0.08);
    expect(Math.abs(z() - rest), 'もどったあとのずれ(m)').toBeLessThan(0.05);
  });

  it('顔の絵が、会話と対局に使う分だけそろっている', () => {
    for (const f of ['smile', 'thinking', 'check', 'in-check', 'win', 'loss', 'shade']) expect(existsSync(new URL(`../../public/assets/portraits/${id}_${f}.webp`, import.meta.url)), `${id}_${f}`).toBe(true);
  });

  it('犬より軽い', () => expect(size(`models/${id}.glb`)).toBeLessThan(700_000));
});

describe('街のねこ', () => {
  const kinds: AlleyKind[] = ['loaf', 'sit', 'sleep'];

  it('3匹とも、床から頭まで20〜60cm。毛の層は、軽いときには描かない', async () => {
    const c = new AlleyCats(await load('cats'), kinds.map((kind, i) => ({ kind, x: i, z: 0 })));
    for (const x of c.cats) expect(x.height, x.kind).toBeGreaterThan(0.1);
    for (const x of c.cats) expect(x.height, x.kind).toBeLessThan(0.6);
    const drawn = (): number => c.cats.reduce((n, x) => n + x.root.children.filter((o) => o.visible).length, 0);
    c.setFur(6);
    const furry = drawn();
    c.setFur(0);
    expect(furry - drawn()).toBe(3);
  });

  it('フランクが近づくと、起きている2匹は顔を向ける。離れると、また前を向く', async () => {
    const c = new AlleyCats(await load('cats'), kinds.map((kind) => ({ kind, x: 0, z: 0 })));
    const turn = (i: number): number => {
      const u = (c.cats[i] as unknown as { u: { uTurn: { value: THREE.Matrix3 } } }).u.uTurn.value.elements;
      return Math.atan2(u[6], u[8]);
    };
    const watch = (p: THREE.Vector3 | null): number[] => {
      c.lookAt = p;
      for (let t = 0; t < 3; t += H) c.update(H);
      return kinds.map((_, i) => turn(i));
    };
    const near = watch(new THREE.Vector3(1.2, 0.6, 1.2));
    expect(near[0]).toBeGreaterThan(0.3);
    expect(near[1]).toBeGreaterThan(0.3);
    expect(Math.abs(near[2]), '眠っているねこ').toBeLessThan(0.1);
    for (const y of watch(null)) expect(Math.abs(y)).toBeLessThan(0.3);
  });

  it('3匹あわせて 250KB までの軽さ', () => expect(size('models/cats.glb')).toBeLessThan(250_000));
});
