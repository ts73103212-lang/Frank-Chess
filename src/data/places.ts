/** 兄の立つ所。はじめはぶどう棚の下、そのあとは大きな盤のそば */
export const BROTHER_AT = {
  pergola: { x: 4.95, z: -1.95, yaw: -0.95 },
  board: { x: 0.9, z: -0.9, yaw: -0.35 },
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
  arena: { x: 23.2, z: -6.2, r: 1.2, h: 1.25 },
  pine: { x: 28.6, z: -4.2, r: 1.7, h: 1.6 },
  station: { x: 31.4, z: 1.7, r: 1.4, h: 1.9 },
} satisfies Record<string, Place>;
