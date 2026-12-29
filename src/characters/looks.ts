import type { DogId, Mood } from './dog';

/** 顔。角度は度、まゆの高さは mm */
export interface Face {
  /** 上まぶた・下まぶたの縁の仰角 */
  up: number;
  down: number;
  /** まぶたの傾き。+できりっと、-でしょんぼり */
  slant: number;
  /** 1 で、にっこり閉じた目（⌒） */
  happy: number;
  pupil: number;
  /** 何も見ていないときの視線 */
  gx: number;
  gy: number;
  /** まゆ: 高さ、傾き(+で怒り、-で困り)、曲がり。odd は左右の差（+で、本人の左目を丸く開き、右のまゆを下げる） */
  by: number;
  bt: number;
  bc: number;
  odd: number;
  /** 口の開き(度)。負にすると、下あごを押し上げて、くちびるどうしを細い線まで閉じる */
  jaw: number;
  /** 口角。+で上がる */
  smile: number;
  /** 口をすぼめて「お」の形にする */
  round: number;
  /** 舌を出す */
  tongue: number;
  /** 耳: -1=外へ寝る 0=ふだん 1=ぴん */
  ear: number;
  /** 耳の先が前へ折れて垂れる 0..1。本人の左と右 */
  foldL: number;
  foldR: number;
}
const F = (o: Partial<Face>): Face => ({ up: 47, down: -44, slant: -7, happy: 0, pupil: 0.57, gx: 0, gy: 0.08, by: 2, bt: -9, bc: 9, odd: 0, jaw: 0, smile: 0.35, round: 0, tongue: 0, ear: 0.1, foldL: 0, foldR: 0, ...o });

/** 気分ごとの顔。フランクの丸い目で決めてある。ほかの犬は、ちがう所だけを LOOKS の face に書く */
const FACES: Record<Mood, Face> = {
  normal: F({}),
  smile: F({ up: 47, down: -42, by: 5, bt: -10, bc: 10, jaw: 8, smile: 0.8, tongue: 0.45, ear: 0.25 }),
  grin: F({ up: 47, down: -41, by: 6, bt: -10, bc: 10, jaw: 13, smile: 1, tongue: 1, ear: 0.5 }),
  joy: F({ up: 46, down: -39, happy: 1, by: 7, bt: -10, bc: 10, jaw: 19, smile: 1, tongue: 0.8, ear: 0.4 }),
  surprise: F({ up: 57, down: -52, pupil: 0.46, by: 14, bt: -11, bc: 12, jaw: 16, smile: -0.5, round: 1, tongue: 0, ear: 1 }),
  sad: F({ up: 36, down: -44, slant: -22, gy: -0.26, by: 3, bt: -30, bc: 1, smile: -1.4, ear: -0.7, foldL: 1, foldR: 1 }),
  think: F({ up: 38, down: -44, slant: 3, gx: 0.24, gy: -0.12, by: 0, bt: 2, bc: 5, odd: 1, smile: -0.15, ear: 0, foldR: 1 }),
  bold: F({ up: 25, down: -33, slant: 16, pupil: 0.5, by: -9, bt: 22, bc: 2, jaw: 5, smile: 1, ear: 0.7 }),
  proud: F({ up: 26, down: -38, slant: 3, by: 5, bt: 2, jaw: 3, smile: 0.8, ear: 0.4 }),
  worry: F({ up: 50, down: -46, slant: -9, pupil: 0.5, by: 7, bt: -23, bc: 3, jaw: 3, smile: -0.5, ear: -0.4 }),
  sleepy: F({ up: 2, down: -34, by: -2, bt: -5, smile: 0.2, ear: -0.2, gy: -0.1 }),
};

/** 線形の色 0..1。#rrggbb ではなく、シェーダーの中でそのまま掛ける・塗る値 */
type Rgb = [number, number, number];

/** 毛の色にかかわる所 */
export interface FurTint {
  /** 根もとの陰として掛ける色。色のある毛と、白い毛 */
  root: [Rgb, Rgb];
  /**
   * まゆ。毛を染める（tint を掛ける）か、塗りかえる（paint。白いまゆなど）。効き具合は amount 0..1（0 で描かない）。
   * at は目の中心から見た位置(外, 上)と傾き(度)、size は [長さの半分, 太さ, 外の端の細さ, 目頭から太くなりきる所(-1=目頭 1=外の端)]。長さの単位は眼球の半径。
   * paint のときは、縁を毛束の形にぎざぎざにする
   */
  brow: { tint: Rgb; paint: Rgb | null; amount: number; at: [number, number, number]; size: [number, number, number, number] };
  /** 折れた耳のすき間からのぞく所を塗る、外の毛の色 */
  ear: Rgb;
  /** 目のまわりの線 */
  line: Rgb;
  /** 口をへの字に結ぶとき、口角の黒い線を消す毛の色 */
  mouth: Rgb;
}

export interface Look {
  /** 虹彩: 色・縁・下側の光 */
  iris: [string, string, string];
  /** 黒目の大きさ（目の開きに対する割合）。小さいほど、白目が見えて鋭い目になる */
  irisSize: number;
  /** 耳のばねの硬さ。大きいほど、ゆれが小さく早くおさまる */
  earStiff: number;
  /** 走っている間、口を開けて舌を出す度合い 0..1。0 なら、気分どおりの口のまま */
  pant: number;
  /**
   * 4本足の歩幅の限り。どれも、手足の骨の長さの何倍まで伸ばしてよいか。hind=後ろ足 fore=前足 [着く所, 着いたままでいる所]。
   * 体のはずみで離れる分を残しておく（前は、駆け足で胸が大きくはずむ）。stretch は、これ以上は骨を伸ばさない限度。
   * 短い足の犬は、骨より長く伸ばさないと歩幅が出ない。足の長い犬は 1 より小さくする
   */
  stride: { hind: [number, number]; fore: [number, number]; stretch: number };
  /** 顔のうち、共通の顔（FACES）とちがう所。all はどの気分にも効かせる所で、そのあとに気分ごとの分を重ねる */
  face: Partial<Record<Mood | 'all', Partial<Face>>>;
  fur: FurTint;
}

const FRANK: Look = {
  iris: ['#8f4112', '#2b0f05', '#f09a34'],
  irisSize: 0.83,
  earStiff: 150,
  pant: 1,
  stride: { hind: [1.4, 1.46], fore: [1.25, 1.42], stretch: 1.5 },
  face: {},
  fur: {
    root: [[0.66, 0.46, 0.33], [0.91, 0.82, 0.75]],
    brow: { tint: [0.42, 0.27, 0.20], paint: null, amount: 0.88, at: [0.40, 1.46, -15], size: [0.86, 0.36, 0.22, -0.40] },
    ear: [0.66, 0.215, 0.030],
    line: [0.021, 0.009, 0.006],
    mouth: [0.80, 0.70, 0.62],
  },
};

/** 犬ごとの見た目。形と毛の色は tools/dogs/<犬>.py、動く顔と、光の下での色みはここ */
export const LOOKS: Record<DogId, Look> = {
  frank: FRANK,
  // 作り直しの前の仮の値。版2のモデルを作るときに、手本を見ながら決める
  daniele: { ...FRANK, iris: ['#3f9bd6', '#123a66', '#9fe0ff'], earStiff: 230, pant: 0 },
};

/** その犬の、気分ごとの顔 */
export function facesOf(look: Look): Record<Mood, Face> {
  return Object.fromEntries((Object.keys(FACES) as Mood[]).map((m) => [m, { ...FACES[m], ...look.face.all, ...look.face[m] }])) as Record<Mood, Face>;
}
