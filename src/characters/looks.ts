import type { LipShape } from './mouth';
import type { FurDogId, Mood } from './dog';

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
  /** 片方の口角だけの、にやり笑い 0..1。本人の左の口を閉じ、右だけを開く（jaw が開いているときだけ見える） */
  smirk: number;
  /** 口をすぼめて「お」の形にする */
  round: number;
  /** 舌を出す */
  tongue: number;
  /** 耳: -1=外へ寝る 0=ふだん 1=ぴん */
  ear: number;
  /** 耳の先が前へ折れて垂れる 0..1。本人の左と右 */
  foldL: number;
  foldR: number;
  /** 耳が、折れずに外へ寝る(rad)。本人の左と右。片耳だけ寝かせるときに。両耳なら ear を負に */
  outL: number;
  outR: number;
  /** 黒目の大きさの倍率。小さくすると、驚いて白目が見える。ふだんは 1 */
  iris: number;
  /** 本人の右目だけを、つむる 0..1（ウインク） */
  wink: number;
  /** 口のまわりごと曲げる。bend=口角を下げて、への字に(身長を 1 とする長さ) purse=口角を鼻先へ寄せて「お」に 0..1。lips を書いた犬だけに効く */
  bend: number;
  purse: number;
  /** 細く開けた口に、並んだ歯を見せる 0..1。lips を書いた犬だけに効く */
  teeth: number;
}
const F = (o: Partial<Face>): Face => ({ up: 47, down: -44, slant: -7, happy: 0, pupil: 0.57, gx: 0, gy: 0.08, by: 2, bt: -9, bc: 9, odd: 0, jaw: 0, smile: 0.35, smirk: 0, round: 0, tongue: 0, ear: 0.1, foldL: 0, foldR: 0, outL: 0, outR: 0, iris: 1, wink: 0, bend: 0, purse: 0, teeth: 0, ...o });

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
   * at は目の中心から見た位置(外, 上)と傾き(度)、size は [長さの半分, 太さの半分, 外の端の細さ, 目頭から太くなりきる所(-1=目頭 1=外の端)]。長さの単位は眼球の半径。
   * paint のときは、縁を毛束の形にぎざぎざにする。keep は、白い毛を染めずに残す度合い 0..1（まゆを横切る白い傷など。書かなければ 0）
   */
  brow: { tint: Rgb; paint: Rgb | null; amount: number; at: [number, number, number]; size: [number, number, number, number]; keep?: number };
  /** 折れた耳のすき間からのぞく所を塗る、外の毛の色 */
  ear: Rgb;
  /** 目のまわりの線 */
  line: Rgb;
  /** その線の太さの倍率 */
  lineWide: number;
  /** 下まぶたの側だけの、線の太さの倍率。書かなければ lineWide と同じ */
  lineLow?: number;
  /** 上まぶたの線を、目尻へ向かって太くする量(度)。アイラインの、はね上げ。書かなければ 0 */
  lineOut?: number;
  /** 目頭の側だけ、線を細くする度合い 0..1。書かなければ 0 */
  lineIn?: number;
  /** ごわごわの毛の度合い 0..1。大きいほど、毛束の間が深く割れて、先がとがる。書かなければ 0 */
  spike?: number;
  /** 目のまわりに落とす、やわらかい濃い色と、その効き具合 0..1（0 で塗らない）。まぶたには塗らない（塗ると、黒い円盤に見える） */
  socket: [number, number, number, number];
  /** 下を向いた白い毛（あごの下・お腹）に掛ける色。白い毛は光を通すので、床からの黄色い照り返しだけだと汚れて見える */
  glow: Rgb;
  /** 口をへの字に結ぶとき、口角の黒い線を消す毛の色 */
  mouth: Rgb;
  /**
   * 毛の縁に差す、夕日の色の光の強さ。[毛の根もと, 毛先で足す分]。
   * 毛の色と関係なく足すので、濃い毛では、わきの下のようなくぼみが黄色くくすむ。そのときは根もとを 0 に近づける
   */
  rim: [number, number];
}

export interface Look {
  /** 虹彩: 色・縁・下側の光 */
  iris: [string, string, string];
  /** 黒目の大きさ（目の開きに対する割合）。小さいほど、白目が見えて鋭い目になる */
  irisSize: number;
  /** 下まぶたの縁の傾き(度)。+で、目頭が下がり、目尻が上がる。設計書の eye.corner と組。書かなければ 0 */
  lidLow?: number;
  /** 口をへの字に結ぶとき、口角を fur.mouth の色で塗る強さ。口角が色のある毛の中にある犬は 0（白い丸が出る）。書かなければ 1 */
  pout?: number;
  /** 口のまわりごと曲げる犬の、口の形（mouth.ts）。書かなければ、口角の骨だけで動かす */
  lips?: LipShape;
  /** 耳のばねの硬さ。大きいほど、ゆれが小さく早くおさまる */
  earStiff: number;
  /** 立つだけの犬。動いても4本足にならず、足を踏みかえてついていく。書かなければ、動くと4本足になる */
  upright?: boolean;
  /** 垂れ耳のゆれの向きと大きさ 0..1。設計書の ear.hang と組。書かなければ立ち耳 */
  earHang?: number;
  /** 折れ耳の、垂れた先のゆれの大きさ 0..1。設計書の ear.fold と組。ぴんと立てる気分では、折り目が少し開いて先が上がる */
  earFold?: number;
  /** 立ち耳を横へ倒すとき、根もとと、まん中から先が、それぞれ受け持つ割合。大きい耳は、根もとを小さく先を大きくすると、帽子のようにならず垂れる。書かなければ [0.6, 0.75] */
  earDrop?: [number, number];
  /** 長いしっぽ（骨 tail2 から先）をふる大きさ 0..1。そのぶん、おしりの振りを小さくする。書かなければ、しっぽの無い犬 */
  tailWag?: number;
  /** 座っているあいだ、しっぽの根もとを持ち上げる量(rad)。根もとから真下へ垂れるしっぽが、いすを突き抜けないように。書かなければ 0 */
  tailLift?: number;
  /** 体のいちばん長い毛の、皮からの高さ（身長の割合）。毛の層の数を、画面の大きさに合わせて減らすときに使う。書かなければ 0.03。毛の短い犬は小さくすると、見た目を変えずに軽くなる */
  furDeep?: number;
  /** 「お」の口（round）のとき、下あごを左右から細める割合。幅の広い口でも、丸くすぼまる。書かなければ 0 */
  purse?: number;
  /** 走っている間、口を開けて舌を出す度合い 0..1。0 なら、気分どおりの口のまま */
  pant: number;
  /**
   * 4本足の歩幅の限り。どれも、手足の骨の長さの何倍まで伸ばしてよいか。hind=後ろ足 fore=前足 [着く所, 着いたままでいる所]。
   * 体のはずみで離れる分を残しておく（前は、駆け足で胸が大きくはずむ）。stretch は、これ以上は骨を伸ばさない限度。
   * 短い足の犬は、骨より長く伸ばさないと歩幅が出ない。足の長い犬は 1 より小さくする。
   *
   * 歩幅そのものは「進む速さ × 1周期の時間」で決まる。cycle は、ゆっくり歩くときの、その時間の倍率。大きいほど、大またに歩く（上の限りも一緒に広げる）。
   * high は、運ぶ足を上げる高さの倍率 [後ろ足, 前足]。どちらも、書かなければ 1。
   * reach は、運ぶ前足を、着く所よりどれだけ前へ振り出すか（身長の割合）。書かなければ 0
   */
  stride: { hind: [number, number]; fore: [number, number]; stretch: number; cycle?: number; high?: [number, number]; reach?: number };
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
    lineWide: 1,
    socket: [0, 0, 0, 0],
    glow: [1, 1, 1],
    mouth: [0.80, 0.70, 0.62],
    rim: [0.35, 0.65],
  },
};

/** 犬ごとの見た目。形と毛の色は tools/dogs/<犬>.py、動く顔と、光の下での色みはここ */
export const LOOKS: Record<FurDogId, Look> = {
  frank: FRANK,
  // 設計書 tools/dogs/daniele.py と組。本人が見本ページで決めた形
  daniele: {
    ...FRANK,
    iris: ['#6cabd3', '#1c3f5c', '#b2e0f6'],
    irisSize: 0.67,
    earStiff: 230,
    pant: 0,
    stride: { hind: [1.5, 1.56], fore: [1.45, 1.55], stretch: 1.59, cycle: 1.6, high: [1.4, 2.2], reach: 0.16 },
    face: {
      all: { up: 27, down: -11, slant: 20, gy: 0.34, pupil: 0.44, by: -3, bt: 25, bc: 11, jaw: -7, smile: 0.7 },
      smile: { up: 30, down: -10, slant: 14, by: 0, bt: 18, jaw: 4, smile: 0.95, tongue: 0 },
      grin: { up: 34, down: -14, slant: 12, by: 2, bt: 14, jaw: 13, smile: 1, tongue: 0.2 },
      joy: { by: 6, bt: -6, bc: 16, jaw: 18, smile: 1, tongue: 0.2 },
      surprise: { up: 52, down: -31, slant: -4, gy: 0.06, pupil: 0.42, by: 10, bt: -6, bc: 14, jaw: 17, smile: -0.3, round: 1.1 },
      sad: { up: 24, down: -22, slant: -20, gy: -0.1, by: 2, bt: -26, bc: 4, jaw: -5, smile: -1.0, ear: -1.15, foldL: 0.12, foldR: 0.12 },
      think: { up: 27, down: -13, slant: 8, gy: 0.04, by: 0, bt: 14, bc: 10, smile: -0.95, foldR: 0, outR: 0.75 },
      bold: { up: 23, down: -9, slant: 26, by: -7, bt: 30, smile: 0.9 },
      proud: { up: 26, down: -10, slant: 12, by: 1, bt: 14, jaw: 0, smile: 0.9 },
      worry: { up: 38, down: -26, slant: -8, gy: 0.15, by: 5, bt: -14, bc: 8, jaw: 0, smile: -0.5 },
      sleepy: { up: 6, slant: 4, gy: 0, by: -2, bt: 8 },
    },
    fur: {
      ...FRANK.fur,
      root: [[0.50, 0.48, 0.56], [0.88, 0.82, 0.82]],
      brow: { tint: [1, 1, 1], paint: [0.90, 0.89, 0.97], amount: 1, at: [0.49, 1.13, -1], size: [1.56, 0.54, 0.35, -1.0] },
      ear: [0.058, 0.060, 0.105],
      line: [0.008, 0.008, 0.012],
      lineWide: 0.45,
      socket: [0.024, 0.025, 0.044, 0.5],
      glow: [1.26, 1.30, 1.60],
      rim: [0, 0.35],
    },
  },
  // 設計書 tools/dogs/luca.py と組。顔と耳は、本人が見本ページで決めた形。6つの気分は、表情の絵6枚に合わせた。smile proud worry sleepy は絵が無いので、その間の顔
  luca: {
    ...FRANK,
    iris: ['#86400f', '#240c04', '#e88a22'],
    irisSize: 0.86,
    earStiff: 90,
    upright: true,
    earHang: 0.8,
    tailWag: 1,
    lips: { axis: 0.039, drop: 0.020, reach: 0.15, paint: 0, hill: 0 },
    face: {
      normal: { slant: -13, bt: -15, by: 5, jaw: -3, smile: 0.75 },
      smile: { slant: -13, bt: -15, by: 7, jaw: 10, smile: 1 },
      grin: { slant: -12, bt: -14, by: 8, jaw: 20 },
      joy: { jaw: 24 },
      sad: { up: 23, down: -42, slant: -24, gx: 0.1, gy: -0.36, by: 4, bt: -34, jaw: -5, smile: 0, bend: 0.042 },
      think: { up: 32, down: -31, slant: 6, gx: 0.4, gy: -0.24, by: -1, bt: 9, bc: 6, odd: 1.2, jaw: -5, smile: 0, bend: 0.03, purse: 0.2, foldR: 0 },
      worry: { up: 40, slant: -16, bt: -24, jaw: -4, smile: 0, bend: 0.022 },
      sleepy: { jaw: -4, smile: 0.5 },
      bold: { up: 27, odd: 0.6, jaw: 8, smile: 1, teeth: 1 },
      surprise: { up: 58, down: -53, gx: 0.15, pupil: 0.44, iris: 0.8, by: 17, jaw: 21, smile: 0, round: 0.6, purse: 0.6 },
    },
    fur: {
      ...FRANK.fur,
      root: [[0.80, 0.62, 0.46], [0.95, 0.88, 0.79]],
      brow: { tint: [0.34, 0.19, 0.11], paint: null, amount: 1, at: [0.02, 1.58, -10], size: [1.55, 0.56, 0.35, -0.55] },
      ear: [0.75, 0.33, 0.09],
      line: [0.050, 0.020, 0.010],
      lineWide: 0.8,
      mouth: [0.90, 0.68, 0.45],
    },
  },
  // 設計書 tools/dogs/fabio.py と組。6つの気分は、表情の絵6枚に合わせた。smile proud worry sleepy は絵が無いので、その間の顔
  fabio: {
    ...FRANK,
    iris: ['#8f430f', '#1f0a04', '#cf6f1c'],
    irisSize: 0.65,
    earStiff: 220,
    upright: true,
    earFold: 0.6,
    tailWag: 0.8,
    tailLift: 0.95,
    pout: 0,
    lips: { axis: 0.0504, drop: 0.050, reach: -0.12, paint: 1, hill: 0.0167 },
    face: {
      all: { up: 29, down: -28, slant: -4, jaw: -6, smile: 0.1, pupil: 0.54, bc: 13 },
      smile: { down: -25, jaw: 6, smile: 0.4, tongue: 0.2 },
      grin: { up: 27, down: -24, slant: 0, jaw: 11, smile: 0.7, tongue: 0, teeth: 1 },
      joy: { jaw: 22, smile: 0.7, tongue: 0.15 },
      surprise: { up: 40, down: -38, gx: 0.15, pupil: 0.44, iris: 0.74, by: 12, bc: 14, jaw: 20, smile: 0, round: 0.5, purse: 0.55, bend: 0.02 },
      sad: { up: 14, down: -28, slant: -19, gx: 0.15, gy: -0.4, by: 1, bt: -30, bc: 5, jaw: -5, smile: 0, bend: 0.08, ear: -1, foldL: 0, foldR: 0 },
      think: { up: 20, down: -24, slant: 13, gx: 0.36, gy: -0.24, by: -4, bt: 16, bc: 7, odd: 0.4, jaw: -5, smile: 0, bend: 0.07, foldR: 0 },
      bold: { up: 18, down: -20, slant: 14, by: -6, bt: 20, bc: 7, jaw: -5, smile: 0.4 },
      proud: { up: 19, down: -25, slant: 3, jaw: -5, smile: 0.4 },
      worry: { up: 31, down: -30, slant: -12, pupil: 0.5, bt: -22, bc: 6, jaw: -5, smile: 0, bend: 0.055 },
      sleepy: { up: 3, down: -24, smile: 0 },
    },
    fur: {
      ...FRANK.fur,
      brow: { tint: [0.22, 0.17, 0.20], paint: null, amount: 1, at: [0.02, 1.08, 2], size: [0.94, 0.17, 0.35, -0.35], keep: 1 },
      ear: [0.50, 0.12, 0.03],
      line: [0.021, 0.009, 0.006],
      lineWide: 0.35,
      rim: [0.45, 0.95],
    },
  },
  // 設計書 tools/dogs/ale.py と組。いつもの顔は手本の3面に合わせた。6つの気分は、表情の絵6枚に合わせた。smile proud worry sleepy は絵が無いので、その間の顔
  ale: {
    ...FRANK,
    iris: ['#985808', '#2c1404', '#dc8e18'],
    irisSize: 0.66,
    lidLow: 18,
    earStiff: 170,
    upright: true,
    earFold: 0.8,
    tailWag: 0.7,
    lips: { axis: 0.039, drop: 0.036, reach: 0.15, paint: 0, hill: 0 },
    face: {
      all: { up: 24, down: -29, slant: -6, gy: -0.12, jaw: -9, smile: 1, pupil: 0.6, by: 4, bt: 0, bc: 16 },
      smile: { up: 28, by: 5, jaw: 4, smile: 1, tongue: 0 },
      grin: { up: 29, by: 6, jaw: 16, smile: 1, tongue: 0.3 },
      joy: { by: 7, jaw: 18, smile: 1, tongue: 0.35 },
      surprise: { up: 40, down: -36, slant: -2, gx: 0.15, gy: 0, pupil: 0.46, iris: 0.78, by: 11, bt: -6, jaw: 12, smile: 0, round: 0.6, purse: 0.5, bend: 0.014 },
      sad: { up: 2, down: -31, slant: -17, gx: 0.15, gy: -0.4, iris: 0.88, by: -3, bt: -32, bc: 4, jaw: -9, smile: 0, bend: 0.016, ear: -1, foldL: 0, foldR: 0 },
      think: { up: 12, down: -30, slant: 9, gx: 0.4, gy: -0.3, by: -3, bt: 16, bc: 6, odd: 1, jaw: -9, smile: 0, bend: 0.02, foldR: 0 },
      bold: { up: 20, down: -27, slant: 9, pupil: 0.5, by: -6, bt: 17, bc: 6, odd: 0.3, jaw: -9, smile: 1, wink: 1 },
      proud: { up: 14, down: -29, by: 5, jaw: -8, smile: 0.9 },
      worry: { up: 26, down: -31, slant: -12, pupil: 0.5, by: 2, bt: -22, bc: 5, jaw: -8, smile: 0, bend: 0.012 },
      sleepy: { up: 2, down: -29, by: -2, bt: -3, smile: 0.4 },
    },
    fur: {
      ...FRANK.fur,
      root: [[0.62, 0.58, 0.62], [0.91, 0.84, 0.80]],
      brow: { tint: [1, 1, 1], paint: [0.80, 0.71, 0.66], amount: 1, at: [0.12, 1.25, -8], size: [0.98, 0.34, 0.12, -1] },
      ear: [0.20, 0.17, 0.19],
      line: [0.010, 0.008, 0.009],
      lineWide: 0.62,
      lineLow: 0.45,
      lineOut: 11,
      lineIn: 1,
      glow: [1.10, 1.22, 1.50],
    },
  },
  // 設計書 tools/dogs/marco.py と組。いつもの顔は手本の3面、ほかの気分は表情の絵6枚に合わせる
  marco: {
    ...FRANK,
    iris: ['#8f4a0c', '#200c04', '#d8902c'],
    irisSize: 0.76,
    earStiff: 200,
    upright: true,
    earFold: 0.6,
    furDeep: 0.017,
    purse: 0.5,
    face: {
      all: { up: 23, down: -24, slant: 14, gy: 0, pupil: 0.5, by: -4, bt: 22, bc: 8, jaw: -4, smile: 0 },
      normal: { jaw: 15, smile: 0.3, tongue: 0.2 },
      smile: { slant: 4, bt: 12, by: 4, jaw: 16, smile: 0.5, tongue: 0.2 },
      grin: { up: 38, down: -30, slant: 4, by: 7, bt: 10, bc: 12, jaw: 21, smile: 0.6, tongue: 0.3 },
      joy: { by: 12, bt: -4, bc: 16, jaw: 23, smile: 0.65, tongue: 0.3 },
      surprise: { up: 66, down: -60, slant: -4, gx: 0.12, pupil: 0.40, by: 17, bt: -10, bc: 20, jaw: 22, smile: -1.3, round: 0.75 },
      sad: { up: 12, down: -40, slant: -20, gx: 0.05, gy: -0.7, by: -7, bt: -34, bc: 0, jaw: -4, smile: -1, ear: -0.35, foldL: 0.02, foldR: 0.02 },
      think: { up: 18, down: -34, slant: 4, gx: 0.30, gy: -0.25, by: -1, bt: 10, bc: 4, odd: 1.3, smile: -0.9, foldR: 0 },
      bold: { up: 19, down: -24, slant: 20, by: -5, bt: 30, bc: 6, jaw: 4.5, smile: 0.8 },
      proud: { up: 20, down: -28, slant: 8, bt: 14, jaw: 8, smile: 0.5 },
      worry: { up: 38, down: -36, slant: -8, by: 9, bt: -18, bc: 4, jaw: 0, smile: -0.5, ear: -0.25 },
      sleepy: { up: 2, down: -28, slant: 4, bt: 6 },
    },
    fur: {
      ...FRANK.fur,
      root: [[0.72, 0.52, 0.40], [0.91, 0.82, 0.75]],
      brow: { tint: [1, 1, 1], paint: [0.022, 0.018, 0.020], amount: 1, at: [-0.05, 0.84, 6], size: [1.35, 0.58, 0.6, -0.9] },
      ear: [0.30, 0.09, 0.025],
      line: [0.012, 0.009, 0.010],
      lineWide: 0.7,
      mouth: [0.062, 0.050, 0.052],
      socket: [0.030, 0.022, 0.022, 0.45],
      rim: [0.40, 0.85],
    },
  },
  // 設計書 tools/dogs/rino.py と組。気分の顔は、手本の6枚に合わせた
  rino: {
    ...FRANK,
    iris: ['#3f8f2a', '#0f2a0a', '#8fd04a'],
    irisSize: 0.48,
    earStiff: 200,
    upright: true,
    earFold: 0.7,
    tailWag: 0.7,
    face: {
      all: { up: 30, down: -38, slant: 6, pupil: 0.5, bc: 8, tongue: 0 },
      normal: { up: 24, down: -35, slant: 21, gx: 0.36, by: -13, bt: 25, bc: 4, jaw: 3.5, smile: 1.32, smirk: 1 },
      smile: { up: 34, down: -35, slant: 6, by: 2, bt: 1, bc: 12, jaw: 7, smile: 1.62 },
      grin: { up: 28, down: -30, slant: 14, gx: 0.25, gy: 0.14, by: -7, bt: 16, bc: 8, jaw: 16, smile: 1.72 },
      joy: { by: 13, bt: -8, bc: 27, jaw: 23, smile: 1.72 },
      surprise: { up: 54, down: -42, slant: -4, gx: 0.28, pupil: 0.46, by: 11, bt: -8, bc: 21, jaw: 14, smile: -0.6, round: 1.4 },
      sad: { up: 15, down: -36, slant: -23, gy: -0.6, by: 0, bt: -32, bc: 7, jaw: -4, smile: -0.98, ear: -1.25, foldL: 1, foldR: 1 },
      think: { up: 20, down: -36, slant: 14, gx: 0.62, gy: -0.36, by: -13, bt: 21, bc: 5, odd: 0, jaw: -4, smile: -0.95, foldR: 0 },
      bold: { up: 21, down: -33, slant: 23, gx: 0.12, by: -15, bt: 28, bc: 5, jaw: 4.5, smile: 1.52, smirk: 1 },
      proud: { up: 27, down: -34, slant: 12, by: -2, bt: 14, jaw: 2.5, smile: 1.32, smirk: 1 },
      worry: { up: 38, down: -40, slant: -8, pupil: 0.48, by: 4, bt: -16, bc: 6, jaw: -3, smile: -0.4 },
      sleepy: { up: 4, down: -36, slant: 4, by: -4, bt: 6, jaw: -4, smile: 0.92 },
    },
    fur: {
      ...FRANK.fur,
      root: [[0.60, 0.42, 0.32], [0.90, 0.81, 0.78]],
      brow: { tint: [0.045, 0.032, 0.028], paint: null, amount: 1, at: [0.02, 0.95, 0], size: [1.30, 0.36, 0.25, -0.60] },
      ear: [0.42, 0.12, 0.03],
      lineWide: 0.55,
      spike: 0.85,
    },
  },
  // 設計書 tools/dogs/gianluigi.py と組。いつもの顔は手本の3面、6つの気分は表情の絵6枚に合わせる。smile proud worry sleepy は絵が無いので、その間の顔
  gianluigi: {
    ...FRANK,
    iris: ['#74390e', '#1c0a04', '#c4701f'],
    irisSize: 0.72,
    earStiff: 230,
    earDrop: [0.45, 0.95],
    upright: true,
    tailWag: 0.8,
    tailLift: 0.9,
    lips: { axis: 0.050, drop: 0.030, reach: 0.2, paint: 1, hill: 0 },
    face: {
      all: { up: 33, down: -26, slant: 8, gx: 0.3, gy: 0, pupil: 0.5, by: -3, bt: 17, bc: 13, jaw: -5, smile: 0.6 },
      smile: { by: 1, bt: 8, jaw: 7, smile: 0.9 },
      grin: { up: 33, down: -24, slant: 5, gx: 0.35, gy: 0.08, by: 3, bt: 6, jaw: 16, smile: 1, tongue: 0.4 },
      joy: { by: 6, bt: -4, bc: 16, jaw: 21, smile: 1, tongue: 0.4 },
      surprise: { up: 56, down: -48, slant: -4, gx: 0.3, pupil: 0.42, iris: 0.76, by: 30, bt: -12, bc: 20, jaw: 18, smile: 0, round: 0.9, purse: 0.6, bend: 0.012 },
      sad: { up: -14, down: -20, slant: -14, gy: -0.3, by: 3, bt: -42, bc: 5, jaw: -5, smile: 0, bend: 0.030, ear: -0.7, foldL: 0, foldR: 0, outL: 0.68, outR: 0.68 },
      think: { up: 21, down: -30, slant: 14, gx: 0.5, gy: -0.36, by: -6, bt: 23, bc: 6, odd: 0, smile: 0, bend: 0.022, foldR: 0, outL: 0.55 },
      bold: { up: 20, down: -23, slant: 20, gx: 0.1, by: -7, bt: 27, bc: 7, smile: 1 },
      proud: { up: 24, down: -25, slant: 8, by: 0, bt: 10, jaw: -4, smile: 0.9 },
      worry: { up: 38, down: -36, slant: -8, by: 5, bt: -18, bc: 5, smile: -0.2, ear: -0.2 },
      sleepy: { up: 4, down: -26, slant: 4, by: -4, bt: 6, smile: 0.4 },
    },
    fur: {
      ...FRANK.fur,
      root: [[0.62, 0.48, 0.40], [0.92, 0.83, 0.74]],
      brow: { tint: [1, 1, 1], paint: [0.026, 0.019, 0.021], amount: 1, at: [0.10, 0.92, 0], size: [1.60, 0.60, 0.40, -0.92] },
      ear: [0.040, 0.030, 0.032],
      line: [0.012, 0.008, 0.008],
      lineWide: 0.28,
      lineLow: 0.15,
      mouth: [0.045, 0.034, 0.038],
      rim: [0, 0.5],
    },
  },
  // 設計書 tools/dogs/andrea.py と組。気分の顔は、手本の6枚に合わせた
  andrea: {
    ...FRANK,
    iris: ['#cc760e', '#3a1804', '#fdb030'],
    irisSize: 0.62,
    earStiff: 150,
    upright: true,
    earFold: 0.8,
    tailWag: 0.7,
    tailLift: 0.45,
    purse: 0.4,
    lips: { axis: 0.039, drop: 0.030, reach: 0.15, paint: 0, hill: 0 },
    face: {
      all: { up: 9, down: -29, slant: -13, gy: 0, pupil: 0.55, by: 6, bt: -4, bc: 16, jaw: -5, smile: 0.8 },
      smile: { up: 14, by: 7, jaw: 4, smile: 0.95 },
      grin: { up: 27, down: -30, slant: -6, gx: 0.2, by: 9, bc: 18, jaw: 19, smile: 1, tongue: 0 },
      joy: { by: 10, bt: -8, bc: 20, jaw: 22, smile: 1, tongue: 0 },
      surprise: { up: 52, down: -48, slant: -4, gx: 0.12, gy: 0.06, pupil: 0.44, iris: 0.80, by: 15, bt: -8, bc: 20, jaw: 19, smile: 0, round: 1.35 },
      sad: { up: -2, down: -32, slant: -22, gx: 0.15, gy: -0.45, by: 4, bt: -52, bc: 2, jaw: -5, smile: 0, bend: 0.028, ear: -1.1, foldL: 0, foldR: 0 },
      think: { up: 12, down: -30, slant: 6, gx: 0.4, gy: -0.28, by: -2, bt: 24, bc: 4, odd: 2, jaw: -5, smile: 0, bend: 0.022, foldR: 0 },
      bold: { up: 14, down: -26, slant: 18, gy: 0.05, pupil: 0.48, by: -9, bt: 36, bc: 5, odd: 0.3, jaw: -5, smile: 1 },
      proud: { up: 9, down: -28, slant: -4, by: 7, bt: 4, jaw: -5, smile: 1 },
      worry: { up: 24, down: -32, slant: -16, pupil: 0.5, by: 5, bt: -34, bc: 4, jaw: -5, smile: 0, bend: 0.014 },
      sleepy: { up: -4, down: -27, by: 0, smile: 0.4 },
    },
    fur: {
      ...FRANK.fur,
      root: [[0.62, 0.58, 0.62], [0.91, 0.84, 0.80]],
      brow: { tint: [0.24, 0.22, 0.24], paint: null, amount: 1, at: [0.03, 1.42, -2], size: [1.18, 0.38, 0.25, -0.7] },
      ear: [0.050, 0.040, 0.046],
      line: [0.010, 0.008, 0.009],
      lineWide: 0.32,
      lineLow: 0.2,
      spike: 0.18,
      glow: [1.10, 1.20, 1.42],
      rim: [0, 0.35],
    },
  },
};

/** その犬の、気分ごとの顔 */
export function facesOf(look: Look): Record<Mood, Face> {
  return Object.fromEntries((Object.keys(FACES) as Mood[]).map((m) => [m, { ...FACES[m], ...look.face.all, ...look.face[m] }])) as Record<Mood, Face>;
}
