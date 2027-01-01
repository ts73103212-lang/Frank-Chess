import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CITY, ROUTE } from '../../src/cities';
import { createDog } from '../../src/characters/create';
import type { DogId } from '../../src/characters/dog';
import { rushing } from '../../src/core/pictures';
import { Stage } from '../../src/world/stage';
import { World } from '../../src/world/world';
import { DOGS } from './kennel';

vi.mock('../../src/characters/fur', async (real) => ({ ...(await real<object>()), furStrands: () => new THREE.Texture() }));

/** 手放されずに生きている物。使い終えた街や犬の分が残ると、絵の持ち分をその分だけ食い、やがて場所の境目ごとに読み直しになる */
const alive = new Set<string>();
const track = <T extends THREE.Texture | THREE.BufferGeometry | THREE.Material>(name: string, x: T): T => {
  alive.add(name);
  (x as THREE.Texture).addEventListener('dispose', () => alive.delete(name));
  return x;
};
/** 読みこみを途中で止めておく絵の名前 */
let stuck: { on: RegExp; go: (() => void)[] } | null = null;
vi.mock('../../src/core/assets', () => ({
  AssetScope: class {
    private own_: { dispose(): void }[] = [];
    private gone = false;
    constructor(readonly name: string) {}
    async json(path: string): Promise<unknown> {
      return JSON.parse(readFileSync(new URL(`../../public/assets/${path}`, import.meta.url), 'utf8'));
    }
    async texture(path: string): Promise<THREE.Texture> {
      const hold = stuck?.on.test(path) ? stuck : null;
      await (hold ? new Promise<void>((r) => hold.go.push(r)) : Promise.resolve());
      const t = track(`${this.name}: ${path}`, new THREE.Texture());
      if (this.gone) t.dispose();
      return this.own(t);
    }
    async model(): Promise<{ scene: THREE.Group }> {
      return { scene: new THREE.Group().add(new THREE.Group()) };
    }
    own<T extends { dispose(): void }>(x: T): T {
      this.own_.push(x);
      return x;
    }
    dispose(): void {
      this.gone = true;
      for (const x of this.own_.splice(0)) x.dispose();
    }
  },
}));
beforeEach(() => {
  alive.clear();
  stuck = null;
});

/** 絵だけを白紙に替えたモデル */
async function load(id: DogId): Promise<GLTF> {
  const b = readFileSync(new URL(`../../public/assets/models/${id}.glb`, import.meta.url)), n = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + n));
  for (const m of j.materials ?? []) {
    delete m.occlusionTexture;
    delete m.pbrMetallicRoughness?.baseColorTexture;
  }
  delete j.textures;
  delete j.images;
  const raw = Buffer.from(JSON.stringify(j)), text = Buffer.concat([raw, Buffer.alloc((4 - (raw.length % 4)) % 4, ' ')]), head = Buffer.alloc(20), bin = b.subarray(20 + n);
  [0x46546c67, 2, 20 + text.length + bin.length, text.length, 0x4e4f534a].forEach((v, i) => head.writeUInt32LE(v, i * 4));
  const g = await new GLTFLoader().parseAsync(new Uint8Array(Buffer.concat([head, text, bin])).buffer, '');
  g.scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m?.name !== 'fur') return;
    m.map = track(`${id} 毛の色`, new THREE.Texture());
    m.aoMap = track(`${id} 毛の模様`, new THREE.Texture());
  });
  return g;
}

describe('帰った犬とねこは、絵も形も残さない', () => {
  it.each<DogId>([...DOGS, 'tito', 'adriano'])('%s', async (id) => {
    const d = createDog(id, await load(id)), bones = new Set<THREE.Skeleton>();
    expect([...alive].sort(), '試験のしくみ: 2枚の絵を見張れている').toEqual([`${id} 毛の模様`, `${id} 毛の色`]);
    d.root.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      track(`${id} 形 ${m.name}`, m.geometry);
      track(`${id} 描き方 ${m.name}`, m.material as THREE.Material);
      if (m.isSkinnedMesh) bones.add(m.skeleton.computeBoneTexture());
    });
    expect(bones.size).toBeGreaterThan(0);
    d.dispose();
    expect([...alive]).toEqual([]);
    for (const s of bones) expect(s.boneTexture, '骨の動きを入れる絵').toBeNull();
  });
});

describe('街を替えると、前の街の絵は残らない', () => {
  const gpu = { capabilities: { getMaxAnisotropy: () => 4 }, initTexture: () => undefined } as unknown as THREE.WebGLRenderer;
  beforeAll(() => void vi.stubGlobal('window', globalThis));
  afterAll(() => void vi.unstubAllGlobals());
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  /** 前の街から持ちこしてよいのは、どの街でも使い回す絵だけ */
  const left = () => [...alive].filter((n) => !/^(world|tiles):/.test(n) && !/: textures\/(rome_|pano_(garden|arena|river|terrace))/.test(n));
  it.each(ROUTE.filter((c) => c !== 'roma' && c !== '_sample'))('%s: となりの遠景だけが先に開いていても', async (city) => {
    const w = new World(gpu, false), p = new THREE.Vector3(), beat = setInterval(() => w.update(p, p), 4);
    try {
      await w.load();
      // となりの場所は、建物の絵だけがまだ届かない。遠景は、もう開いている
      stuck = { on: new RegExp(`${city}_\\w+_a\\.webp`), go: [] };
      const gone = w.go(city, CITY.get(city)!.lift.area);
      await sleep(60);
      stuck.go.splice(0).forEach((f) => f());
      await gone;
      await sleep(120);
      expect(stuck.go.length, '試験のしくみ: となりが、読みこみの途中').toBeGreaterThan(0);
      await w.go('roma', 'garden');
      stuck.go.splice(0).forEach((f) => f());
      await sleep(120);
      expect(left()).toEqual([]);
    } finally {
      clearInterval(beat);
      w.dispose();
    }
  });
});

describe('急いで読む合図', () => {
  it('友だちを読めなくても、急ぎっぱなしにならない', async () => {
    const stage = { bring: () => Promise.reject(new Error('電波')), world: { gather: async () => undefined }, casting: new Map(), furnish: null };
    await expect(Stage.prototype.gather.call(stage as unknown as Stage, 'luca')).rejects.toThrow('電波');
    expect(rushing()).toBe(false);
  });
});
