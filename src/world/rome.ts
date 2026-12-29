import * as THREE from 'three';
import { AssetScope } from '../core/assets';
import { smooth } from '../core/math';
import type { Collider } from './collision';
import { bakedMaterial, detailTexture, floorMaterial, leafMaterial, panoMesh, shared, vertexMaterial } from './shaders';

type Region = [number, number, number, number];
interface RomeData {
  sun: [number, number, number];
  sunIrradiance: [number, number, number];
  ambScale: number;
  colorScale: number;
  regions: Record<ChunkName, Region>;
  colliders: Collider[];
  points: Record<string, number[]>;
}
export type ChunkName = 'garden' | 'alley';

/** 庭の大きなチェス盤（three の座標。z は南が +） */
export const FLOOR_BOARD = { x0: -4.4, z0: -4.6, s: 0.85 };
/** 盤の上なら [列0-7, 段0-7]。段は南(手前)から */
export function floorSquare(x: number, z: number): [number, number] | null {
  const f = Math.floor((x - FLOOR_BOARD.x0) / FLOOR_BOARD.s);
  const n = Math.floor((z - FLOOR_BOARD.z0) / FLOOR_BOARD.s);
  return f >= 0 && f < 8 && n >= 0 && n < 8 ? [f, 7 - n] : null;
}
export function floorSquareCenter(file: number, rank: number): [number, number] {
  return [FLOOR_BOARD.x0 + (file + 0.5) * FLOOR_BOARD.s, FLOOR_BOARD.z0 + (7 - rank + 0.5) * FLOOR_BOARD.s];
}

/** 日なた・日かげを調べる粗い地図 */
class SunMap {
  private data: Uint8ClampedArray | null = null;
  private n = 128;
  constructor(
    private region: Region,
    private sun: THREE.Vector3,
    tex: THREE.Texture,
  ) {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = this.n;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(tex.image as CanvasImageSource, 0, 0, this.n, this.n);
      this.data = g.getImageData(0, 0, this.n, this.n).data;
    } catch {
      this.data = null;
    }
  }
  contains(x: number): boolean {
    return x >= this.region[0] && x < this.region[1];
  }
  /** 高さ h の点の日当たり 0..1 */
  at(x: number, z: number, h = 0): number {
    if (!this.data) return 1;
    const k = h / this.sun.y;
    const px = x - this.sun.x * k, pz = z - this.sun.z * k;
    const [x0, x1, y0, y1] = this.region;
    const u = (px - x0) / (x1 - x0), v = (pz + y1) / (y1 - y0);
    const n = this.n;
    const fx = Math.min(Math.max(u * n - 0.5, 0), n - 1.001), fy = Math.min(Math.max(v * n - 0.5, 0), n - 1.001);
    const i = fx | 0, j = fy | 0, a = fx - i, b = fy - j, d = this.data;
    const g = (p: number, q: number) => d[(q * n + p) * 4];
    return ((g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b) / 255;
  }
}

export class Rome {
  readonly group = new THREE.Group();
  readonly scope: AssetScope;
  data!: RomeData;
  colliders: Collider[] = [];
  readonly sun = new THREE.Vector3(0, 1, 0);
  /** 床の盤の光: 8x8、各マスの色 */
  readonly glow: THREE.DataTexture;
  private sunMaps: SunMap[] = [];
  private chunks = new Map<ChunkName, { group: THREE.Group; far: THREE.Mesh; near: THREE.Mesh }>();
  private pending = new Map<ChunkName, Promise<void>>();
  /** 空の上のほうの色。遠景の絵の上端と同じ */
  readonly skyColor = new THREE.Color('#5e9be9');

  constructor(
    private aniso: number,
    lowRes: boolean,
    onProgress?: (done: number, total: number) => void,
  ) {
    this.scope = new AssetScope('rome', lowRes, onProgress);
    this.group.name = 'rome';
    this.glow = this.scope.own(new THREE.DataTexture(new Uint8Array(8 * 8 * 4), 8, 8));
    this.glow.magFilter = this.glow.minFilter = THREE.NearestFilter;
    this.glow.needsUpdate = true;
    if (!shared.uDetail.value) shared.uDetail.value = detailTexture();
  }

  async load(): Promise<void> {
    this.data = await this.scope.json<RomeData>('models/rome.json');
    this.sun.set(...this.data.sun).normalize();
    // Blender(x東, y北) → three(x東, z南)
    this.colliders = this.data.colliders.map((c) =>
      c.t === 'cyl' ? { ...c, c: [c.c[0], -c.c[1]] } : { ...c, a: [c.a[0], -c.b[1]], b: [c.b[0], -c.a[1]] },
    );
    await this.loadChunk('garden');
  }

  /** 街の点。three の座標 [x, z] に直して返す */
  point(name: string): THREE.Vector3 {
    const p = this.data.points[name];
    return new THREE.Vector3(p[0], p[2] ?? 0, -p[1]);
  }

  loadChunk(name: ChunkName): Promise<void> {
    let p = this.pending.get(name);
    if (!p) {
      p = this.build(name);
      this.pending.set(name, p);
    }
    return p;
  }
  isLoaded(name: ChunkName): boolean {
    return this.chunks.has(name);
  }

  private async build(name: ChunkName): Promise<void> {
    const s = this.scope, d = this.data;
    const place = name === 'garden' ? 'garden' : 'piazza';
    const an = this.aniso;
    const [gltf, ta, tb, leaf, sun, amb, far, near, ...fl] = await Promise.all([
      s.model(`models/rome_${name}.glb`),
      s.texture(`textures/rome_${name}_a.webp`, { anisotropy: Math.min(4, an), shrink: true }),
      s.texture(`textures/rome_${name}_b.webp`, { anisotropy: Math.min(4, an), shrink: true }),
      s.texture('textures/foliage.webp', { anisotropy: 2 }),
      s.texture(`textures/rome_${name}_sun.jpg`, { srgb: false, mipmaps: false }),
      s.texture(`textures/rome_${name}_amb.jpg`, { srgb: false, mipmaps: false }),
      s.texture(`textures/pano_${place}_far.jpg`, { mipmaps: false, shrink: true }),
      s.texture(`textures/pano_${place}_near.webp`, { mipmaps: false, shrink: true }),
      ...(name === 'garden'
        ? [
            s.texture('textures/rome_floor.jpg', { anisotropy: Math.min(8, an) }),
            s.texture('textures/rome_floor_gloss.jpg', { srgb: false, anisotropy: 2 }),
            s.texture('textures/grass.jpg', { repeat: true, anisotropy: Math.min(4, an) }),
          ]
        : [s.texture('textures/cobble.jpg', { repeat: true, anisotropy: Math.min(8, an) })]),
    ]);
    if (s.disposed) return;
    const g = new THREE.Group();
    g.name = name;
    for (const o of [...gltf.scene.children[0].children]) {
      const m = o as THREE.Mesh;
      const kind = m.name.split('_').pop();
      if (kind === 'a') m.material = s.own(bakedMaterial(ta));
      else if (kind === 'b') m.material = s.own(bakedMaterial(tb));
      else if (kind === 'leaf') m.material = s.own(leafMaterial(leaf, d.colorScale));
      else m.material = s.own(vertexMaterial(d.colorScale, kind === 'cloth'));
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      if (kind === 'leaf') m.renderOrder = 2;
      g.add(m);
    }
    const [x0, x1, y0, y1] = d.regions[name];
    const region: Region = [x0, -y1, 1 / (x1 - x0), 1 / (y1 - y0)];
    const sunE = new THREE.Vector3(...d.sunIrradiance).multiplyScalar(this.sun.y);
    const base = { sun, amb, region, sunE, ambScale: d.ambScale };
    if (name === 'garden') {
      g.add(
        this.floor(-8, 8, -8, 5, floorMaterial({ ...base, albedo: fl[0], gloss: fl[1], map: [-8, -8, 1 / 16, 1 / 13], glow: this.glow, board: [FLOOR_BOARD.x0, FLOOR_BOARD.z0, 1 / 6.8, 1 / 6.8] })),
        this.floor(-24, 8.36, 5, 20, floorMaterial({ ...base, albedo: fl[2], map: [0, 0, 1 / 2.2, 1 / 2.2] })),
      );
    } else {
      g.add(this.floor(8.0, 40, -7, 20, floorMaterial({ ...base, albedo: fl[0], map: [0, 0, 1 / 2.6, 1 / 2.6] })));
    }
    // 遠景は街の外側の球に貼る。手前の木立を近い球に置き、歩くとわずかにずれて奥行きが出る
    const cx = name === 'garden' ? 0 : 26;
    const fm = panoMesh(far, 90, false), nm = panoMesh(near, 42, true);
    for (const m of [fm, nm]) {
      m.position.set(cx, 3.0, 3);
      m.updateMatrix();
      m.matrixAutoUpdate = false;
      s.own(m.geometry);
      s.own(m.material as THREE.Material);
      m.visible = name === 'garden';
      if (name !== 'garden') m.renderOrder += 0.5;
      this.group.add(m);
    }
    this.sunMaps.push(new SunMap(d.regions[name], this.sun, sun));
    this.chunks.set(name, { group: g, far: fm, near: nm });
    this.group.add(g);
    this.group.updateMatrixWorld(true);
  }

  private floor(x0: number, x1: number, z0: number, z1: number, mat: THREE.Material): THREE.Mesh {
    const geo = this.scope.own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute([x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1], 3));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    const m = new THREE.Mesh(geo, this.scope.own(mat));
    m.matrixAutoUpdate = false;
    m.renderOrder = 1;
    return m;
  }

  /** その場所に当たる日ざし 0..1 */
  sunAt(x: number, z: number, h = 0.5): number {
    const m = this.sunMaps.find((s) => s.contains(x)) ?? this.sunMaps[0];
    return m ? m.at(x, z, h) : 1;
  }

  /** 遠景は、いまいる側のものだけを描く。門をくぐる間だけ重ねて溶かす */
  update(focusX: number, eyeX: number): void {
    const k = this.chunks.has('alley') ? smooth(7.6, 9.4, focusX) : 0;
    for (const [n, c] of this.chunks) {
      const east = n === 'alley';
      c.far.visible = c.near.visible = east ? k > 0 : k < 1;
      if (!east) continue;
      const f = c.far.material as THREE.MeshBasicMaterial, m = c.near.material as THREE.MeshBasicMaterial;
      if (f.transparent !== k < 1) {
        f.transparent = k < 1;
        f.needsUpdate = true;
      }
      f.opacity = m.opacity = k;
    }
    // 庭からは路地の床や小物が塀に隠れる。まとめて描画から外す
    const alley = this.chunks.get('alley');
    if (alley) alley.group.visible = eyeX > -12;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.scope.dispose();
    this.chunks.clear();
  }
}
