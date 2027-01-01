// リフティングの小さな世界大会「ムンディアリート」の決まり。画面は持たない（docs/CUP.md）。
// 一回戦はフランクだけが戦い、残った8匹で二回戦・準決勝・決勝。フランクは、合わせて4戦。
import { clamp } from '../core/math';
import type { Cup, SaveData } from '../core/save';
import { FRIENDS } from '../data/friends';
import type { LiftOptions } from '../lifting/core';

export const CUP_NAME = 'ムンディアリート', CUP_SUB = '小さな世界大会';
export const ME = 'frank';
/** 4つの試合。相手が落とす回のはばと、先取の点（本人の希望） */
export const ROUNDS = [
  { name: '一回戦', lo: 40, hi: 60, target: 3 },
  { name: '二回戦', lo: 50, hi: 70, target: 3 },
  { name: '準決勝', lo: 70, hi: 90, target: 3 },
  { name: '決勝', lo: 80, hi: 110, target: 5 },
] as const;
/** リフティングをする所のある街。会場は、ここからくじで決める */
export const GROUNDS = ['roma', 'bari', 'napoli', 'firenze', 'bologna', 'venezia', 'torino', 'milano'] as const;

type Rnd = () => number;
const mix = <T>(l: readonly T[], rnd: Rnd): T[] => {
  const a = [...l];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rnd() * (i + 1)));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** くじを引く。ダニエレは反対の山、アンドレアは二回戦では当たらない。どちらも一回戦には出ない（勝つたびに強くなるように） */
export function drawCup(rnd: Rnd = Math.random, grounds: readonly string[] = GROUNDS): Cup {
  const [first, second, ...low] = mix(Object.keys(FRIENDS).filter((id) => id !== 'daniele' && id !== 'andrea'), rnd), r = mix([...low, 'andrea'], rnd);
  return { first, seats: [ME, second, r[0], r[1], r[2], 'daniele', r[3], r[4]], grounds: mix(grounds, rnd).slice(0, ROUNDS.length), scores: [], won: [], best: 0 };
}

/** その回に出る子。となりどうしが戦う。round は 1=二回戦 */
export const entrants = (c: Cup, round: number): string[] => (round < 2 ? c.seats : (c.won[round - 2] ?? []));
/** 世界一。まだなら null */
export const champion = (c: Cup): string | null => c.won[ROUNDS.length - 2]?.[0] ?? null;
/** フランクのつぎの試合。大会がすんでいれば null */
export function nextMatch(c: Cup): { round: number; foe: string; ground: string } | null {
  if (champion(c)) return null;
  const round = c.scores.length;
  return { round, foe: round ? entrants(c, round)[1] : c.first, ground: c.grounds[round] };
}
/** a が b に勝つ割合。本気のチェスの強さの差から。ルカがダニエレに勝つのは、5回に1回 */
export const chance = (a: string, b: string): number => 1 / (1 + 10 ** ((FRIENDS[b].keep - FRIENDS[a].keep) / 48.5));

/** フランクの試合が終わった。同じ回のほかの試合も決める。負けたら、残りの回もすべて決まる */
export function settle(c: Cup, win: boolean, score: readonly [number, number], rnd: Rnd = Math.random): void {
  const at = c.scores.length;
  c.scores.push([...score]);
  if (at === 0 && !win) c.seats[0] = c.first;
  for (let round = Math.max(1, at); round < ROUNDS.length && (!win || round === at); round++) {
    const l = entrants(c, round);
    c.won.push(Array.from({ length: l.length / 2 }, (_, i) => {
      const a = l[i * 2], b = l[i * 2 + 1];
      if (a === ME) return win ? a : b;
      return rnd() < chance(a, b) ? a : b;
    }));
  }
}

export interface News {
  round: number;
  win: string;
  lose: string;
  /** 番くるわせ */
  upset: boolean;
}
/** その回の、フランクのいない試合の結果 */
export function newsOf(c: Cup, round: number): News[] {
  const l = entrants(c, round), won = c.won[round - 1] ?? [];
  return won.flatMap((w, i) => {
    const pair = [l[i * 2], l[i * 2 + 1]], lose = pair[0] === w ? pair[1] : pair[0];
    return pair.includes(ME) ? [] : [{ round, win: w, lose, upset: FRIENDS[lose].keep - FRIENDS[w].keep >= 8 }];
  });
}

/**
 * 判定の幅と速さ。本人の腕前に合わせて、大会だけで変えるところ（友だちとの1対1は変えない）。
 * いまは「本気」と同じ。速さテストの結果で決める。
 */
export const TUNING: Partial<NonNullable<LiftOptions['power']>> = {};
/** その試合の決まり。同じ試合でも、強い子は少し長くつづく */
export function rulesOf(round: number, foe: string): Pick<LiftOptions, 'target' | 'keep' | 'power'> {
  const r = ROUNDS[round], s = clamp((FRIENDS[foe].keep - 40) / 30, 0, 1);
  return { target: r.target, keep: r.lo + (r.hi - r.lo) * (0.25 + 0.5 * s), power: TUNING };
}

/** 大会がすんだ。歴代に書きのこして、片づける */
export function closeCup(d: SaveData, now = Date.now()): void {
  const c = d.cup, who = c && champion(c);
  if (!c || !who) return;
  d.cups.n++;
  if (who === ME) d.cups.won++;
  d.cups.hall = [...d.cups.hall, { n: d.cups.n, who, at: now }].slice(-50);
  d.cup = null;
}
/** はじめての優勝のごほうび、金のボールを使えるか */
export const goldBall = (d: Pick<SaveData, 'cups'>): boolean => d.cups.won > 0;
