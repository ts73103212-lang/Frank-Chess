// 街の見取り図。tools/world/plan.py で決めたことを bake.py が rome_map.json に書き出し、ここで読む。
// 見取り図は y が北向き、ゲームは z が南向き。読んだときに一度だけ裏返し、ゲームの中では三次元の座標だけを使う。
import type { Collider } from './collision';

export type AreaName = 'garden' | 'alley' | 'arena' | 'river' | 'castle' | 'terrace';
export type LightName = 'day' | 'sunset';
export type VenueId = 'garden' | 'cafe' | 'arena' | 'tito' | 'bridge' | 'gate' | 'terrace';
/** [西, 東, 北, 南] */
export type Rect = [number, number, number, number];

/** 歩いてよい範囲。フランクの体の中心は、四角と円を合わせた中から、決して出ない（見えない壁） */
export interface Zone {
  id: string;
  area: AreaName;
  rect?: Rect;
  /** [中心x, 中心z, 半径] */
  disc?: [number, number, number];
  /** カメラの向き。[x, 角度] の折れ線。無い場所は camera.ts の庭と路地の表を使う */
  yaw?: [number, number][];
  /** 見上げる量(m) */
  lift: number;
}
export interface FloorDef {
  tex: string;
  gloss?: string;
  rect?: Rect;
  disc?: [number, number, number];
  /** くり返しの長さ(m)。無ければ、1枚の絵を四角いっぱいに貼る */
  tile?: number;
  /** 庭の大きな盤の光を重ねる床 */
  glow?: boolean;
}
export interface AreaDef {
  name: AreaName;
  light: LightName;
  /** 床の光の絵が受け持つ四角 */
  region: Rect;
  near: AreaName[];
  /** この場所の形が見える、歩ける範囲の名前 */
  seen: string[];
  pano: { tex: string; at: [number, number, number]; far: number; near: boolean };
  floors: FloorDef[];
  colliders: Collider[];
  /** 仕掛けの場所。[x, 高さ, z] */
  points: Record<string, [number, number, number]>;
  /** 形に光を重ねる仕掛けの、[横の半分, 縦の半分](m) */
  sizes: Record<string, [number, number]>;
  ready: boolean;
}
/** 指す場所。table は石のテーブル、floor は床の大きな盤 */
export interface Venue {
  id: VenueId;
  area: AreaName;
  kind: 'table' | 'floor';
  x: number;
  z: number;
  /** 1マスの長さ(m) */
  sq: number;
}
export interface LightDef {
  sun: [number, number, number];
  irradiance: [number, number, number];
}
export interface TownMap {
  ambScale: number;
  colorScale: number;
  lights: Record<LightName, LightDef>;
  areas: Record<AreaName, AreaDef>;
  zones: Zone[];
  venues: Record<VenueId, Venue>;
}

/** 石のテーブルの盤の、1マスの長さ */
export const TABLE_SQ = 0.1145;

type P4 = [number, number, number, number];
interface RawArea {
  light: LightName;
  region: P4;
  near: AreaName[];
  seen: string[];
  pano: { tex: string; at: [number, number, number]; far: number; near?: boolean };
  floors: { tex: string; gloss?: string; rect?: P4; disc?: [number, number, number]; tile?: number; glow?: boolean }[];
  colliders: Collider[];
  points: Record<string, number[]>;
  ready: boolean;
}
export interface RawTown {
  ambScale: number;
  colorScale: number;
  lights: Record<LightName, LightDef>;
  areas: Record<AreaName, RawArea>;
  zones: { id: string; area: AreaName; lift: number; rect?: P4; disc?: [number, number, number]; yaw?: [number, number][] }[];
  venues: Record<VenueId, { area: AreaName; kind: 'table' | 'floor'; at: [number, number]; sq?: number }>;
}

const flipRect = ([x0, x1, y0, y1]: P4): Rect => [x0, x1, -y1, -y0];
const flipDisc = ([x, y, r]: [number, number, number]): [number, number, number] => [x, -y, r];
const flipCollider = (c: Collider): Collider => (c.t === 'cyl' ? { ...c, c: [c.c[0], -c.c[1]] } : { ...c, a: [c.a[0], -c.b[1]], b: [c.b[0], -c.a[1]] });
const shape = (o: { rect?: P4; disc?: [number, number, number] }) => ({ rect: o.rect && flipRect(o.rect), disc: o.disc && flipDisc(o.disc) });

export function readTown(raw: RawTown): TownMap {
  const areas = {} as Record<AreaName, AreaDef>, venues = {} as Record<VenueId, Venue>;
  for (const [k, a] of Object.entries(raw.areas) as [AreaName, RawArea][])
    areas[k] = {
      ...a,
      name: k,
      region: flipRect(a.region),
      pano: { tex: a.pano.tex, far: a.pano.far, near: !!a.pano.near, at: [a.pano.at[0], a.pano.at[2], -a.pano.at[1]] },
      floors: a.floors.map((f) => ({ ...f, ...shape(f) })),
      colliders: a.colliders.map(flipCollider),
      points: Object.fromEntries(Object.entries(a.points).map(([n, p]) => [n, [p[0], p[2] ?? 0, -p[1]] as [number, number, number]])),
      sizes: Object.fromEntries(Object.entries(a.points).flatMap(([n, p]) => (p.length > 5 ? [[n, [p[3], p[5]] as [number, number]]] : []))),
    };
  for (const [k, v] of Object.entries(raw.venues) as [VenueId, RawTown['venues'][VenueId]][])
    venues[k] = { id: k, area: v.area, kind: v.kind, x: v.at[0], z: -v.at[1], sq: v.sq ?? TABLE_SQ };
  return { ambScale: raw.ambScale, colorScale: raw.colorScale, lights: raw.lights, areas, zones: raw.zones.map((z) => ({ ...z, ...shape(z) })), venues };
}

// ---------------------------------------------------------------- 見えない壁

/** 範囲の中か。m を足すと、ふちから m だけ内側かどうか */
export function inZone(q: Zone, x: number, z: number, m = 0): boolean {
  if (q.disc) return Math.hypot(x - q.disc[0], z - q.disc[1]) <= q.disc[2] - m;
  const r = q.rect!;
  return x >= r[0] + m && x <= r[1] - m && z >= r[2] + m && z <= r[3] - m;
}
export function inZones(l: readonly Zone[], x: number, z: number, m = 0): boolean {
  for (const q of l) if (inZone(q, x, z, m)) return true;
  return false;
}
/** 合わせた範囲の中で、いちばん近い点。中にいれば、そのまま */
export function clampZones(l: readonly Zone[], x: number, z: number, out: { x: number; z: number; hit: boolean } = { x: 0, z: 0, hit: false }): { x: number; z: number; hit: boolean } {
  let best = Infinity, bx = x, bz = z;
  for (const q of l) {
    let nx: number, nz: number;
    if (q.disc) {
      const dx = x - q.disc[0], dz = z - q.disc[1], d = Math.hypot(dx, dz), k = d > q.disc[2] ? q.disc[2] / d : 1;
      nx = q.disc[0] + dx * k;
      nz = q.disc[1] + dz * k;
    } else {
      const r = q.rect!;
      nx = Math.min(Math.max(x, r[0]), r[1]);
      nz = Math.min(Math.max(z, r[2]), r[3]);
    }
    const d = (nx - x) ** 2 + (nz - z) ** 2;
    if (d < best) {
      best = d;
      bx = nx;
      bz = nz;
      if (d === 0) break;
    }
  }
  out.hit = best > 0 && best < Infinity;
  out.x = bx;
  out.z = bz;
  return out;
}
