// 対局相手の「実力」と「棋風」。実力は読みの量・揺らぎ・見落としで決め、棋風は近い候補の中の好みだけを決める。
// 強さは nodes（局面数）で決めているので、端末の速さでは変わらない。timeMs は遅い端末のための上限。
// 例外は最強のダニエレ（daniele-ex）で、時間いっぱいまで読む。

import type { AiProfile, StrengthConfig, StyleWeights } from './types';

export type CharacterId = 'daniele' | 'luca' | 'fabio' | 'ale' | 'marco' | 'rino' | 'gianluigi' | 'andrea';
export type Level = 'easy' | 'normal' | 'hard' | 'ex';

type Book = StrengthConfig['book'];

/** 深さ, 局面数, 揺らぎ, 見落とし, 棋風で選ぶ幅, 定跡, 時間の上限 */
const power = (
  maxDepth: number, nodes: number, noiseCp: number, oversight: number, marginCp: number, book: Book, timeMs = 1200,
): StrengthConfig => ({ maxDepth, nodes, noiseCp, oversight, marginCp, book, timeMs });

const STYLES: Record<CharacterId, StyleWeights> = {
  /** 手本になる自然な指し方 */
  daniele: { development: 0.8, center: 0.6, kingSafety: 0.6, coordination: 0.3, solidity: 0.3 },
  /** うれしくなるとすぐクイーンが飛び出す */
  luca: { queenEarly: 1, aggression: 0.9, checks: 0.6, threats: 0.3, kingSafety: -0.2, development: -0.2 },
  /** 仲間どうしで守り合い、キャスリングしてから反撃する */
  fabio: { coordination: 1, kingSafety: 1, development: 0.6, threats: 0.4, solidity: 0.4, queenEarly: -0.5 },
  /** ナイトの跳躍と、線で縛る技が好き */
  ale: { knights: 1, pins: 1, threats: 0.3, center: 0.3, development: 0.3 },
  /** 気前よく駒を差し出して攻める */
  marco: { sacrifice: 1, aggression: 1, checks: 0.5, trades: -0.5, pawnPush: 0.2 },
  /** 毎手なにかを狙ってくる */
  rino: { threats: 1, checks: 0.6, aggression: 0.4, restriction: 0.2 },
  /** 隙を作らず交換して、終盤のポーンで勝つ */
  gianluigi: { solidity: 1, kingSafety: 0.8, trades: 0.6, pawnPush: 0.4, coordination: 0.5, aggression: -0.4, sacrifice: -0.8, queenEarly: -0.6 },
  /** 盤面全体で相手の居場所を減らしていく */
  andrea: { restriction: 1, center: 0.9, coordination: 0.4, development: 0.5, solidity: 0.3, queenEarly: -0.4 },
};

/** 強化再戦での成長。直すのは弱点で、その子らしさは残す */
const GROWN: Record<Exclude<CharacterId, 'daniele'>, StyleWeights> = {
  /** クイーンを温存し、仲間を展開してから総攻撃 */
  luca: { queenEarly: -1, development: 1, coordination: 0.4, kingSafety: 0.5, aggression: 1, checks: 0.4, sacrifice: 0.3 },
  /** 守りの連携がそのまま反撃の形になる */
  fabio: { coordination: 1, kingSafety: 0.8, development: 0.7, threats: 0.8, aggression: 0.4, solidity: 0.4, queenEarly: -0.6 },
  /** ナイトの拠点づくりと、両取りの下準備まで見せる */
  ale: { knights: 1, pins: 1, center: 0.6, threats: 0.6, restriction: 0.4, development: 0.5 },
  /** 準備を整えてから、理にかなった犠牲で突き破る */
  marco: { sacrifice: 1, aggression: 1, development: 0.7, checks: 0.4, threats: 0.4, trades: -0.4, kingSafety: 0.3 },
  /** 狙いを重ねながら、逃げ道も減らしていく */
  rino: { threats: 1, restriction: 0.6, checks: 0.4, aggression: 0.5, coordination: 0.3 },
  /** 堅い守りから、通過ポーンを押し上げてくる */
  gianluigi: { solidity: 1, pawnPush: 0.8, trades: 0.5, kingSafety: 0.7, coordination: 0.6, restriction: 0.4, sacrifice: -0.5, queenEarly: -0.6 },
  /** 中央を握り、相手の動ける場所を順番に消していく */
  andrea: { restriction: 1, center: 1, coordination: 0.6, solidity: 0.5, development: 0.6, kingSafety: 0.4, queenEarly: -0.5 },
};

const LEVELS: Record<CharacterId, Record<'easy' | 'normal' | 'hard', StrengthConfig>> = {
  daniele: {
    easy: { ...power(2, 1500, 60, 0.35, 70, 'simple'), mercyLeadCp: 250 },
    normal: power(3, 3000, 55, 0.24, 45, 'simple'),
    hard: power(4, 7000, 40, 0.15, 38, 'simple'),
  },
  luca: {
    easy: power(1, 700, 125, 0.62, 110, 'none'),
    normal: power(2, 1500, 75, 0.38, 95, 'none'),
    hard: power(3, 3000, 55, 0.24, 75, 'none'),
  },
  fabio: {
    easy: power(2, 1200, 95, 0.48, 70, 'simple'),
    normal: power(3, 2500, 60, 0.28, 55, 'simple'),
    hard: power(4, 5000, 42, 0.17, 45, 'simple'),
  },
  ale: {
    easy: power(3, 2500, 62, 0.28, 60, 'simple'),
    normal: power(4, 4500, 48, 0.2, 50, 'simple'),
    hard: power(5, 9000, 34, 0.12, 40, 'simple'),
  },
  marco: {
    easy: power(3, 3500, 55, 0.23, 80, 'simple'),
    normal: power(5, 9000, 38, 0.14, 62, 'simple'),
    hard: power(6, 14000, 28, 0.09, 60, 'full'),
  },
  rino: {
    easy: power(4, 5000, 46, 0.18, 50, 'simple'),
    normal: power(5, 12000, 29, 0.09, 42, 'simple'),
    hard: power(6, 17000, 24, 0.07, 35, 'full'),
  },
  gianluigi: {
    easy: power(5, 9000, 36, 0.12, 35, 'simple'),
    normal: power(6, 18000, 26, 0.08, 30, 'full'),
    hard: power(7, 28000, 20, 0.05, 26, 'full', 1500),
  },
  andrea: {
    easy: power(6, 16000, 28, 0.08, 35, 'full'),
    normal: power(7, 24000, 22, 0.06, 28, 'full', 1500),
    hard: power(9, 55000, 14, 0.025, 22, 'full', 2000),
  },
};

const EX: Record<Exclude<CharacterId, 'daniele'>, StrengthConfig> = {
  luca: power(6, 15000, 28, 0.08, 45, 'simple'),
  fabio: power(7, 24000, 24, 0.06, 32, 'full', 1500),
  ale: power(7, 32000, 20, 0.05, 32, 'full', 1500),
  marco: power(8, 45000, 16, 0.035, 45, 'full', 1500),
  rino: power(9, 65000, 13, 0.02, 30, 'full', 1800),
  gianluigi: power(10, 90000, 10, 0.012, 22, 'full', 2000),
  andrea: power(12, 150000, 7, 0.005, 18, 'full', 2500),
};

/** 第0章。はじめて駒に触る弟のために、勝ちすぎず、考える時間と隙を残す */
const FIRST: AiProfile = {
  id: 'daniele-first',
  strength: { maxDepth: 2, nodes: 2500, timeMs: 800, noiseCp: 30, oversight: 0.55, marginCp: 50, mercyLeadCp: 130, book: 'simple' },
  style: { development: 1, center: 0.6, kingSafety: 0.5, coordination: 0.4, queenEarly: -0.8, checks: -0.3 },
};

/**
 * 旅の終わりに待つ、本気の兄。
 * 穏やかに駒を整え、相手の動ける場所を静かに減らしていく。手加減も揺らぎもなく、迷いの幅だけがわずかにある。
 */
const FINAL: AiProfile = {
  id: 'daniele-ex',
  strength: { maxDepth: 60, timeMs: 2800, noiseCp: 0, oversight: 0, marginCp: 8, book: 'full' },
  style: { restriction: 0.7, coordination: 0.5, solidity: 0.5, center: 0.4, kingSafety: 0.3, aggression: 0.3, development: 0.4, queenEarly: -0.4 },
};

const table: Record<string, AiProfile> = { [FIRST.id]: FIRST, [FINAL.id]: FINAL };
for (const id of Object.keys(LEVELS) as CharacterId[]) {
  for (const level of ['easy', 'normal', 'hard'] as const) {
    table[`${id}-${level}`] = { id: `${id}-${level}`, strength: LEVELS[id][level], style: STYLES[id] };
  }
  if (id !== 'daniele') table[`${id}-ex`] = { id: `${id}-ex`, strength: EX[id], style: GROWN[id] };
}

/** キーは `luca-normal`, `luca-ex`, `daniele-first`, `daniele-ex` など */
export const PROFILES: Record<string, AiProfile> = table;

/**
 * 相手と難易度から設定を引く。`daniele-first` や `luca-ex` のような完成したIDを渡してもよい（難易度は無視する）。
 */
export function profileFor(character: string, level: Level = 'normal'): AiProfile {
  const profile = PROFILES[character] ?? PROFILES[`${character}-${level}`];
  if (!profile) throw new Error(`対局相手の設定がありません: ${character} (${level})`);
  return profile;
}
