import * as THREE from 'three';
import { AssetScope } from '../core/assets';
import { smooth } from '../core/math';
import { THUMB } from '../core/astc';
import { restPictures } from '../core/pictures';
import type { Collider } from './collision';
import { groundAt, terrain } from './ground';
import { LIGHTS } from './lights';
import { type FloorLight, bakedMaterial, detailTexture, floorMaterial, leafMaterial, panoMesh, shared, vertexMaterial, waterMaterial } from './shaders';
import { type AreaDef, type AreaName, type FloorDef, inZone, type LightName, type RawTown, readTown, type Rect, type TownMap, type Zone } from './townmap';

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
  private data: Uint8Array | null;
  private n = THUMB;
  constructor(
    private region: Rect,
    private sun: THREE.Vector3,
    tex: THREE.Texture,
  ) {
    this.data = (tex.userData.thumb as Uint8Array | null | undefined) ?? null;
  }
  contains(x: number, z: number): boolean {
    const [x0, x1, z0, z1] = this.region;
    return x >= x0 && x < x1 && z >= z0 && z < z1;
  }
  /** 高さ h の点の日当たり 0..1 */
  at(x: number, z: number, h = 0): number {
    if (!this.data) return 1;
    const k = h / this.sun.y;
    const px = x - this.sun.x * k, pz = z - this.sun.z * k;
    const [x0, x1, z0, z1] = this.region;
    const u = (px - x0) / (x1 - x0), v = (pz - z0) / (z1 - z0);
    const n = this.n;
    const fx = Math.min(Math.max(u * n - 0.5, 0), n - 1.001), fy = Math.min(Math.max(v * n - 0.5, 0), n - 1.001);
    const i = fx | 0, j = fy | 0, a = fx - i, b = fy - j, d = this.data;
    const g = (p: number, q: number) => d[q * n + p];
    return ((g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b) / 255;
  }
}

/** 街の素材の名前のはじめ。ローマだけは、街が1つだったころの名前のまま */
export const filePrefix = (city: string): string => (city === 'roma' || city === '_sample' ? 'rome' : city);
/** 行き先の場所。見取り図を読んでから決めるなら、関数で */
export type Pick = AreaName | ((t: TownMap) => AreaName);
/** となりの場所の遠景へ溶かし替える時間(秒) */
const MELT = 0.7;
/** 同時に持っておく場所の数。いまいる所と、両どなり */
const KEEP = 3;
/** 読めなかったとなりを、もう一度ためすまでの間(ミリ秒) */
const RETRY = 5000;
/** どれか1つでも読めなければ、読めた分も手放してから知らせる */
const all = <T extends readonly unknown[] | []>(s: AssetScope, l: T): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }> =>
  Promise.all(l).catch((e) => {
    s.dispose();
    throw e;
  });
/** 遠景を貼る球の、いちばん大きな半径(m)。カメラに映る限り(260m)より内側 */
const PANO_R = 200;

interface Place {
  def: AreaDef;
  scope: AssetScope;
  group: THREE.Group;
  light: SunMap;
  /** 城門や小舟のような、動く物 */
  parts: Map<string, THREE.Object3D[]>;
  /** 最後にいた順。遠くて古い所から手放す */
  seenAt: number;
}
interface Pano {
  mesh: THREE.Mesh;
  /** 手前の木立。庭だけ */
  near: THREE.Mesh | null;
  solid: THREE.Material;
  veil: THREE.MeshBasicMaterial;
  scope: AssetScope;
  at: THREE.Vector3;
  far: number;
  tex: THREE.Texture;
  users: Set<AreaName>;
}

/**
 * いまいる街。1つの街だけを、場所ごとに読みこみ、いまいる所と両どなりだけを持つ。
 * 歩いてよい範囲(zones)と当たり判定(colliders)は、読みこんだ場所の分だけが入る同じ配列で、
 * 歩く・よける・道を探す・カメラの全員が、これを見る。
 */
export class World {
  readonly group = new THREE.Group();
  readonly sun = new THREE.Vector3(0, 1, 0);
  readonly skyColor = new THREE.Color(LIGHTS.day.top);
  /** 床の盤の光: 8x8、各マスの色 */
  readonly glow: THREE.DataTexture;
  readonly colliders: Collider[] = [];
  readonly zones: Zone[] = [];
  /** いまいる街（data/cities.ts の id） */
  city = '';
  town!: TownMap;
  light: LightName = 'day';
  area: AreaName = '';
  /** 街を手放す直前と、新しい見取り図を読んだ直後（場所を読む前） */
  onLeave: (() => void) | null = null;
  onArrive: (() => void) | null = null;
  /** 歩ける範囲か、よける物が変わった */
  onTown: (() => void) | null = null;
  /** 材質の用意。見せる前に済ませて、引っかかりをなくす */
  prepare: ((o: THREE.Object3D) => Promise<unknown>) | null = null;

  /** 何か所もで使い回す絵 */
  private common: AssetScope;
  private places = new Map<AreaName, Place>();
  private panos = new Map<string, Pano>();
  private pending = new Map<AreaName, Promise<void>>();
  private uploads: { tex: THREE.Texture; done: () => void }[] = [];
  /** となりの先読みを休んでいるか */
  private resting = false;
  /** 1こまも落としたくない場面（リフティング）の間、となりの先読みを休む。どこかへ移るときは、自分で起きる */
  rest(on: boolean): void {
    this.resting = on;
    restPictures(on);
  }
  private clock = 0;
  /** 離れた場所へ移るとちゅう。元の場所の光や遠景を、用意ができるまで変えない */
  private leaving = 0;
  /** 何度めの街か。読みこみの途中で街を替えたら、前の街の分は捨てる */
  era = 0;
  /** くり返しの床。街ごとに手放す */
  private tiles: AssetScope;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private lowRes: boolean,
    private onProgress?: (done: number, total: number) => void,
  ) {
    this.common = new AssetScope('world', lowRes, onProgress);
    this.tiles = new AssetScope('tiles', lowRes, onProgress);
    this.group.name = 'world';
    this.glow = this.common.own(new THREE.DataTexture(new Uint8Array(8 * 8 * 4), 8, 8));
    this.glow.magFilter = this.glow.minFilter = THREE.NearestFilter;
    this.glow.needsUpdate = true;
    if (!shared.uDetail.value) shared.uDetail.value = detailTexture();
  }

  /** はじめの読みこみ。題名画面は、ローマの庭 */
  async load(): Promise<void> {
    await this.start('roma', 'garden');
    await this.open('garden');
  }

  /** 街の見取り図を読み、前の街をまるごと手放す。2つの街を、同時には持たない */
  private async start(city: string, pick: Pick): Promise<AreaName> {
    const town = readTown(await this.common.json<RawTown>(`models/${filePrefix(city)}_map.json`));
    const area = typeof pick === 'string' ? pick : pick(town);
    if (this.town) {
      this.onLeave?.();
      this.era++;
      this.pending.clear();
      window.clearTimeout(this.again);
      for (const n of [...this.places.keys()]) this.close(n);
      this.tiles.dispose();
      this.tiles = new AssetScope('tiles', this.lowRes);
    }
    this.city = city;
    this.town = town;
    this.area = area;
    this.fade.clear();
    this.setLight(town.areas[area].light);
    this.onArrive?.();
    return area;
  }

  /** 別の街へ行く（幕の裏で使う）。見取り図が読めなければ、前の街のまま失敗する */
  async go(city: string, pick: Pick): Promise<void> {
    if (city === this.city) return this.travel(typeof pick === 'string' ? pick : pick(this.town));
    this.rest(false);
    this.leaving++;
    let area: AreaName;
    try {
      area = await this.start(city, pick);
    } finally {
      this.leaving--;
    }
    await this.travel(area);
  }
  /** 立てる場所が1つでもあるか。街を替える途中で読めなくなると、無くなる */
  get alive(): boolean {
    return this.places.size > 0;
  }

  /** 仕掛けの場所 */
  point(name: string): THREE.Vector3 {
    for (const a of Object.values(this.town.areas)) if (a.points[name]) return new THREE.Vector3(...a.points[name]);
    throw new Error(`world: ${name} という場所は無い`);
  }
  /** その場所にある形の、横と縦の半分の長さ。書いていなければ 0.3m */
  size(name: string): [number, number] {
    for (const a of Object.values(this.town.areas)) if (a.sizes[name]) return a.sizes[name];
    return [0.3, 0.3];
  }
  hasPoint(name: string): boolean {
    return Object.values(this.town.areas).some((a) => a.points[name]);
  }
  /** 動く物。まだ読みこんでいなければ空 */
  part(name: string): THREE.Object3D[] {
    return [...this.places.values()].flatMap((p) => p.parts.get(name) ?? []);
  }

  isOpen(name: AreaName): boolean {
    return this.places.has(name);
  }
  /** いま画面に出している場所か */
  shown(name: AreaName): boolean {
    return !!this.places.get(name)?.group.visible;
  }
  /** 形がもう用意されている場所か。作りかけの街でも遊べるように、無い所は飛ばす */
  exists(name: AreaName): boolean {
    return !!this.town.areas[name]?.ready;
  }
  open(name: AreaName): Promise<void> {
    if (!this.exists(name) || this.places.has(name)) return Promise.resolve();
    let p = this.pending.get(name);
    if (!p) {
      const mine = this.build(this.town.areas[name]).finally(() => this.pending.get(name) === mine && this.pending.delete(name));
      p = mine;
      this.pending.set(name, p);
    }
    return p;
  }
  /** その場所へ入った。となりを先に読んでおき、遠くなった所を手放す。戻り値は、その場所そのものの用意 */
  enter(name: AreaName): Promise<void> {
    this.area = name;
    this.setLight(this.town.areas[name].light);
    const here = this.open(name);
    const p = this.places.get(name);
    if (p) p.seenAt = ++this.clock;
    void here.then(() => this.around(name), () => undefined);
    return here;
  }
  private again = 0;
  /** となりを順に読む。読めない所があっても、残りは読む。少しおいて、もう一度ためす（それまでは、見えない壁のまま） */
  private async around(name: AreaName): Promise<void> {
    let left = false;
    const era = this.era, here = () => this.era === era && this.area === name;
    // となりを読む前に、もう遠い所を手放しておく。読んでからだと、その間だけ余分に持つことになる
    this.trim(KEEP - this.town.areas[name].near.filter((n) => !this.places.has(n)).length);
    for (const n of this.town.areas[name].near) {
      while (this.resting && here()) await new Promise((r) => setTimeout(r, 200));
      if (here()) await this.open(n).catch(() => (left = true));
    }
    if (this.era !== era) return;
    this.trim();
    if (!left || !here()) return;
    window.clearTimeout(this.again);
    this.again = window.setTimeout(() => this.area === name && void this.around(name), RETRY);
  }

  /** 歩いては行けない所へ移る（幕の裏で使う）。用意ができた瞬間に、光も遠景も切り替わる */
  async travel(name: AreaName): Promise<void> {
    this.rest(false);
    this.leaving++;
    try {
      await this.open(name);
    } finally {
      this.leaving--;
    }
    await this.enter(name);
  }

  private setLight(l: LightName): void {
    this.light = l;
    this.sun.set(...this.town.lights[l].sun).normalize();
    this.skyColor.set(this.town.lights[l].sky ?? LIGHTS[l].top);
  }

  private distance(a: AreaName, b: AreaName): number {
    let ring: AreaName[] = [a];
    const seen = new Set(ring);
    for (let d = 0; ring.length; d++) {
      if (ring.includes(b)) return d;
      ring = ring.flatMap((n) => this.town.areas[n].near).filter((n) => !seen.has(n) && seen.add(n));
    }
    return 99;
  }
  private trim(keep = KEEP): void {
    const near = new Set([this.area, ...this.town.areas[this.area].near]);
    const far = [...this.places.keys()].filter((n) => !near.has(n)).sort((a, b) => this.distance(this.area, b) - this.distance(this.area, a) || this.places.get(a)!.seenAt - this.places.get(b)!.seenAt);
    while (this.places.size > keep && far.length) this.close(far.shift()!);
  }
  private close(name: AreaName): void {
    const p = this.places.get(name);
    if (!p) return;
    this.places.delete(name);
    p.group.removeFromParent();
    p.scope.dispose();
    const mine = new Set<Collider>(p.def.colliders);
    for (let i = this.colliders.length - 1; i >= 0; i--) if (mine.has(this.colliders[i])) this.colliders.splice(i, 1);
    const pano = this.panos.get(p.def.pano.tex);
    pano?.users.delete(name);
    if (pano && !pano.users.size) {
      pano.mesh.removeFromParent();
      pano.near?.removeFromParent();
      pano.scope.dispose();
      this.panos.delete(p.def.pano.tex);
    }
    this.fence();
  }
  /** 読みこんである場所の範囲だけを、町割りの順に並べる */
  private fence(): void {
    this.zones.splice(0, this.zones.length, ...this.town.zones.filter((z) => this.places.has(z.area)));
    this.onTown?.();
  }

  /** 絵を1枚ずつ、こまを分けて転送する。はじめの読みこみだけは、待たせず一度に */
  private send(tex: THREE.Texture[]): Promise<unknown> {
    if (!this.places.size) return Promise.resolve();
    return Promise.all(tex.map((t) => new Promise<void>((done) => this.uploads.push({ tex: t, done }))));
  }

  private tile(name: string): Promise<THREE.Texture> {
    return this.tiles.texture(`textures/${name}.jpg`, { shape: 'solid', repeat: true, anisotropy: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()) });
  }

  private async build(def: AreaDef): Promise<void> {
    const era = this.era, { name } = def, file = `${filePrefix(this.city)}_${name}`, s = new AssetScope(file, this.lowRes, this.places.size ? undefined : this.onProgress);
    const an = Math.min(4, this.renderer.capabilities.getMaxAnisotropy()), big = { shape: 'solid', anisotropy: an, shrink: true } as const;
    const floorTex = (f: FloorDef) => (f.tile ? this.tile(f.tex) : s.texture(`textures/${f.tex}.jpg`, { shape: 'solid', anisotropy: an * 2 }));
    const [gltf, ta, tb, leaf, sun, amb, pano, floors] = await all(s, [
      s.model(`models/${file}.glb`),
      s.texture(`textures/${file}_a.webp`, big),
      s.texture(`textures/${file}_b.webp`, big),
      this.common.texture('textures/foliage.webp', { anisotropy: 2 }),
      s.texture(`textures/${file}_sun.jpg`, { shape: 'gray', srgb: false, mipmaps: false }),
      s.texture(`textures/${file}_amb.jpg`, { srgb: false, mipmaps: false }),
      this.pano(def),
      Promise.all(def.floors.map(async (f) => ({ f, tex: await floorTex(f), gloss: f.gloss ? await s.texture(`textures/${f.gloss}.jpg`, { shape: 'gray', srgb: false, anisotropy: 2 }) : undefined }))),
    ]);
    if (era !== this.era) return s.dispose();
    const g = new THREE.Group(), parts: Place['parts'] = new Map(), { colorScale, ambScale } = this.town, L = this.town.lights[def.light];
    g.name = name;
    const sunV = new THREE.Vector3(...L.sun).normalize();
    for (const o of [...gltf.scene.children[0].children]) {
      const m = o as THREE.Mesh, [head, part] = m.name.split('@'), kind = head.split('_').pop();
      if (kind === 'a') m.material = s.own(bakedMaterial(ta));
      else if (kind === 'b') m.material = s.own(bakedMaterial(tb));
      else if (kind === 'leaf') m.material = s.own(leafMaterial(leaf, colorScale));
      else if (kind === 'water') m.material = s.own(waterMaterial({ pano: pano.tex, sun: sunV, color: def.water }));
      else m.material = s.own(vertexMaterial(colorScale, kind === 'cloth'));
      s.own(m.geometry); // 読んだ木から抜き出すので、ここで持ち主を決めておかないと、手放せない
      if (kind === 'leaf') m.renderOrder = 2;
      if (part) parts.set(part, [...(parts.get(part) ?? []), m]);
      else {
        m.matrixAutoUpdate = false;
        m.updateMatrix();
      }
      g.add(m);
    }
    const [x0, x1, z0, z1] = def.region;
    const base = { sun, amb, region: [x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)] as [number, number, number, number], sunE: new THREE.Vector3(...L.irradiance).multiplyScalar(sunV.y), ambScale };
    for (const { f, tex, gloss } of floors) {
      const r = f.rect, k = f.tile ? 1 / f.tile : 0;
      const map: [number, number, number, number] = r && !f.tile ? [r[0], r[2], 1 / (r[1] - r[0]), 1 / (r[3] - r[2])] : [0, 0, k, k];
      g.add(this.floor(s, f, floorMaterial({ ...base, hill: this.town.ground.length > 0, albedo: tex, gloss, map, ...(f.glow ? { glow: this.glow, board: [FLOOR_BOARD.x0, FLOOR_BOARD.z0, 1 / 6.8, 1 / 6.8] as [number, number, number, number] } : {}) })));
    }
    g.updateMatrixWorld(true);
    await Promise.all([this.send([ta, tb, sun, amb, pano.tex, ...floors.map((q) => q.tex)]), this.places.size ? this.prepare?.(g) : null]);
    if (era !== this.era) return s.dispose();
    this.places.set(name, { def, scope: s, group: g, light: new SunMap(def.region, sunV, sun), parts, seenAt: ++this.clock });
    pano.users.add(name);
    this.colliders.push(...def.colliders);
    g.visible = false;
    this.group.add(g);
    this.fence();
  }

  private async pano(def: AreaDef): Promise<Pano> {
    const { tex: key, at, far } = def.pano, hit = this.panos.get(key);
    if (hit) return hit;
    const era = this.era, s = new AssetScope(`pano_${key}`, this.lowRes, this.places.size ? undefined : this.onProgress), o = { mipmaps: false, shrink: true };
    // 遠景は、はしまで不透明。手前の木立だけ、透けがある
    const [tex, nt] = await Promise.all([s.texture(`textures/pano_${key}_far.jpg`, { ...o, shape: 'solid' }), def.pano.near ? s.texture(`textures/pano_${key}_near.webp`, { ...o, shape: 'cut' }) : null]);
    const again = this.panos.get(key);
    if (again) return s.dispose(), again;
    if (era !== this.era) {
      s.dispose();
      throw new Error('街が替わった');
    }
    // 遠景は街の外側の球に貼る。手前の木立を近い球に置き、歩くとわずかにずれて奥行きが出る
    const mesh = panoMesh(tex, Math.min(far, PANO_R), false), near = nt && panoMesh(nt, 42, true), c = new THREE.Vector3(...at);
    const solid = mesh.material as THREE.MeshBasicMaterial, veil = solid.clone();
    veil.transparent = true;
    veil.color = solid.color;
    for (const m of [mesh, near]) {
      if (!m) continue;
      m.position.copy(c);
      m.visible = false;
      s.own(m.geometry);
      s.own(m.material as THREE.Material);
      this.group.add(m);
    }
    s.own(veil);
    const p: Pano = { mesh, near, solid, veil, scope: s, at: c, far, tex, users: new Set() };
    this.panos.set(key, p);
    return p;
  }

  private floor(s: AssetScope, f: FloorDef, mat: THREE.Material): THREE.Mesh {
    let geo: THREE.BufferGeometry;
    if (f.disc) {
      geo = new THREE.CircleGeometry(f.disc[2], 64).rotateX(-Math.PI / 2).translate(f.disc[0], this.ground(f.disc[0], f.disc[1]), f.disc[1]);
    } else {
      const t = terrain(this.town.ground, f.rect!);
      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(t.position, 3));
      geo.setIndex(t.index);
    }
    const m = new THREE.Mesh(s.own(geo), s.own(mat));
    m.matrixAutoUpdate = false;
    m.renderOrder = 1;
    return m;
  }

  /** その点を歩ける範囲に含む場所 */
  areaAt(x: number, z: number): AreaName | null {
    return this.zones.find((q) => inZone(q, x, z))?.area ?? null;
  }
  /** 歩く所の高さ(m)。平らな街では、いつも 0 */
  ground(x: number, z: number): number {
    return this.town.ground.length ? groundAt(this.town.ground, x, z) : 0;
  }
  /** その場所に当たる日ざし 0..1 */
  sunAt(x: number, z: number, h = 0.5): number {
    const a = this.areaAt(x, z), p = (a && this.places.get(a)) || [...this.places.values()].find((q) => q.light.contains(x, z)) || this.places.get(this.area);
    return p ? p.light.at(x, z, h) : 1;
  }
  /** 床に当たる光。床の盤が、まわりの床と同じ日なたと日かげを受けるために使う */
  floorLight(name: AreaName): FloorLight | null {
    const m = this.places.get(name)?.group.children.find((o) => o.renderOrder === 1) as THREE.Mesh | undefined;
    const u = (m?.material as THREE.ShaderMaterial | undefined)?.uniforms;
    return u ? { tSun: u.tSun, tAmb: u.tAmb, uRegion: u.uRegion, uSunE: u.uSunE, uAmbScale: u.uAmbScale } : null;
  }

  private fade = new Map<string, number>();
  private last = performance.now();
  /** 遠景の重なり具合。となりの場所へ入ると、少しの間だけ2枚を重ねて溶かす */
  private melt(): [string, number][] {
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000), key = this.town.areas[this.area].pano.tex;
    this.last = now;
    if (!this.panos.has(key)) return [...this.fade];
    if (!this.fade.size) this.fade.set(key, 1);
    let rest = 1;
    for (const [k, v] of this.fade) {
      if (k === key) continue;
      const n = this.panos.has(k) ? v - dt / MELT : 0;
      if (n <= 0) this.fade.delete(k);
      else {
        this.fade.set(k, n);
        rest -= n;
      }
    }
    this.fade.delete(key);
    this.fade.set(key, Math.max(0, rest));
    return [...this.fade];
  }
  /** ローマは、門や川べりを通る位置で、2枚を重ねて溶かす */
  private weights(x: number, z: number): [string, number][] {
    if (this.city !== 'roma') return this.melt();
    if (this.light === 'sunset') return [['terrace', 1]];
    if (z < -13) {
      const k = smooth(9, 11.5, x);
      return [['river', 1 - k], ['arena', k]];
    }
    const k = smooth(7.6, 9.4, x);
    return [['garden', 1 - k], ['arena', k]];
  }

  /** p は主人公、eye はカメラ。eye の高さは、街の座標で */
  update(p: THREE.Vector3, eye: THREE.Vector3): void {
    const up = this.resting ? undefined : this.uploads.shift();
    if (up) {
      this.renderer.initTexture(up.tex);
      up.done();
    }
    // 歩いて次の場所へ入ったら、その先を読み始める
    const a = this.areaAt(p.x, p.z);
    if (a && a !== this.area && !this.leaving) void this.enter(a).catch(() => undefined);
    // 見えない場所は、まとめて描画から外す
    const here = this.zones.filter((q) => inZone(q, p.x, p.z, -0.05)).map((q) => q.id);
    if (here.length) for (const q of this.places.values()) q.group.visible = here.some((id) => q.def.seen.includes(id));
    let base = false;
    const w = this.weights(p.x, p.z).filter(([k, v]) => v > 0 && this.panos.has(k)), only = w.length === 1;
    for (const [k, o] of this.panos) {
      const v = w.find((q) => q[0] === k)?.[1] ?? 0;
      o.mesh.visible = v > 0;
      if (o.near) {
        o.near.visible = v > 0;
        (o.near.material as THREE.MeshBasicMaterial).opacity = v;
      }
      if (v <= 0) continue;
      const solid = only || !base;
      o.mesh.material = solid ? o.solid : o.veil;
      o.mesh.renderOrder = solid ? -10 : -8.5;
      o.veil.opacity = v;
      base = true;
      // 本物の街は、もっとずっと遠い。球をカメラに付いて動かし、その遠さにふさわしいだけずらす
      o.mesh.position.copy(o.at).sub(eye).multiplyScalar(Math.min(1, PANO_R / o.far)).add(eye);
      o.mesh.updateMatrixWorld();
    }
  }

  dispose(): void {
    for (const n of [...this.places.keys()]) this.close(n);
    this.group.removeFromParent();
    this.tiles.dispose();
    this.common.dispose();
  }
}
