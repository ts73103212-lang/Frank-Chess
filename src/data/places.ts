import type { IconName } from '../ui/dom';
import type { AreaName } from '../world/townmap';

/** 兄の立つ所。はじめはぶどう棚の下、そのあとは庭の大きな盤のそば。街のしるしを集める間は、城の閉じた門の前 */
export const BROTHER_AT = {
  pergola: { x: 4.95, z: -1.95, yaw: -0.95 },
  board: { x: 0.9, z: -0.9, yaw: -0.35 },
  gate: { x: -9.5, z: -50.4, yaw: -0.3 },
};
/** 兄の体の太さ(m)。胸の毛と、下ろした腕まで入る */
export const BROTHER_R = 0.34;

/** ローマで調べられる物の場所。x, z: 位置(m)、r: ボタンが出る距離(m)、h: 印の高さ(m) */
export interface Place {
  x: number;
  z: number;
  r: number;
  h: number;
}

export const ROME_PLACES = {
  tree: { x: -5.35, z: -5.75, r: 1.5, h: 1.6 },
  bowls: { x: -7.0, z: -2.76, r: 1.0, h: 0.7 },
  house: { x: -7.6, z: -1.35, r: 1.0, h: 1.5 },
  dome: { x: -2.0, z: -7.6, r: 1.15, h: 1.25 },
  menu: { x: 10.4, z: 0.17, r: 1.0, h: 1.25 },
  table: { x: 13.05, z: 0.95, r: 1.0, h: 1.1 },
  radio: { x: 12.2, z: -0.3, r: 0.95, h: 1.7 },
  poster: { x: 17.0, z: -0.3, r: 0.9, h: 1.9 },
  nasone: { x: 24.6, z: -1.95, r: 1.15, h: 1.45 },
  arena: { x: 22.0, z: -6.2, r: 1.2, h: 1.25 },
  pine: { x: 30.2, z: -4.35, r: 1.7, h: 1.6 },
  station: { x: 31.4, z: 1.7, r: 1.4, h: 1.9 },
} satisfies Record<string, Place>;

/** 庭と路地の外で調べられる物。at は、街を作る道具（tools/world/areas）が決めた点の名前か、じかの場所 [x, z] */
export interface TownPlace {
  id: string;
  area: AreaName;
  at: string | readonly [number, number];
  r: number;
  h: number;
  label: string;
  icon: IconName;
  /** 手帳に書く物（data/rome.ts の FINDS） */
  find?: string;
  /** 近づくまで印を出さない */
  quiet?: boolean;
}

/** r は、歩いてよい範囲から物までの間も入れた広さ。川辺の店や猫のいる台は、見えない壁の少し向こうにある */
export const TOWN_PLACES: readonly TownPlace[] = [
  { id: 'arco', area: 'arena', at: [26.3, -8.4], r: 1.3, h: 2.0, label: '見上げる', icon: 'eye', quiet: true },
  { id: 'ottanta', area: 'arena', at: [30, -30.9], r: 1.7, h: 2.1, label: '見上げる', icon: 'eye', find: 'ottanta' },
  { id: 'limonata', area: 'arena', at: [37.3, -30.3], r: 1.6, h: 1.9, label: '味見する', icon: 'search', find: 'limonata' },
  { id: 'cat1', area: 'arena', at: 'cat1', r: 1.25, h: 1.05, label: 'なでる', icon: 'hand', find: 'gatti' },
  { id: 'cat2', area: 'arena', at: 'cat2', r: 1.5, h: 1.3, label: 'なでる', icon: 'hand', find: 'gatti', quiet: true },
  { id: 'cat3', area: 'arena', at: 'cat3', r: 1.9, h: 0.9, label: 'なでる', icon: 'hand', find: 'gatti', quiet: true },
  { id: 'tevere', area: 'river', at: [-2.9, -22.2], r: 1.3, h: 1.25, label: 'ながめる', icon: 'eye', find: 'tevere' },
  { id: 'libri', area: 'river', at: 'stall', r: 2.5, h: 1.6, label: 'のぞく', icon: 'search', find: 'libri' },
  { id: 'easel', area: 'river', at: 'easel', r: 2.1, h: 1.7, label: 'のぞく', icon: 'search', quiet: true },
  { id: 'flowers', area: 'river', at: 'flowers', r: 2.2, h: 1.6, label: 'かぐ', icon: 'hand', quiet: true },
  { id: 'cathole', area: 'river', at: 'cathole', r: 1.75, h: 0.8, label: 'のぞく', icon: 'search', quiet: true },
  { id: 'angeli', area: 'river', at: [-9.6, -28.4], r: 1.3, h: 1.9, label: '見上げる', icon: 'eye', find: 'angeli' },
  { id: 'trough', area: 'castle', at: 'trough', r: 1.3, h: 1.6, label: 'のぞく', icon: 'search', quiet: true },
  { id: 'hut', area: 'castle', at: 'hut', r: 1.2, h: 1.5, label: 'のぞく', icon: 'search', quiet: true },
  { id: 'castello', area: 'castle', at: [-5.4, -51.4], r: 1.4, h: 1.9, label: '見上げる', icon: 'eye', find: 'castello' },
  { id: 'bell', area: 'terrace', at: 'bell', r: 1.4, h: 1.9, label: '鳴らす', icon: 'hand', find: 'campana' },
  { id: 'scope', area: 'terrace', at: 'scope', r: 1.3, h: 1.5, label: 'のぞく', icon: 'eye', find: 'cannocchiale' },
  { id: 'basket', area: 'terrace', at: 'basket', r: 1.1, h: 0.9, label: '見る', icon: 'search', quiet: true },
  { id: 'girandola', area: 'terrace', at: [-5.6, -201.2], r: 1.4, h: 1.3, label: 'ながめる', icon: 'eye', find: 'girandola' },
];
