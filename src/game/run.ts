// ランダム連戦。見た目は、だれが来るか分からないくじ引き。じつは、やさしい相手から始まって、さいごに強い相手が来る。
// そこまで全勝なら、「本気」を選べる子が、さいごの席にすわる（本人の希望、2027-01-01）。
import type { OpponentId } from '../core/save';

export const RUNS = [3, 5] as const;
export type RunLength = (typeof RUNS)[number];

/** くじの箱に入る相手 */
export interface Entry {
  id: OpponentId;
  cat: boolean;
  power: number;
  /** 「本気」を選べるなら、その強さ。選べなければ 0 */
  ex: number;
}
const pick = <T>(l: readonly T[], rnd: () => number): T => l[Math.min(l.length - 1, Math.floor(rnd() * l.length))];

/** ねこは街ごとにいて数が多いので、ふだんは1匹だけ。犬が足りないときだけ、ねこで埋める */
function drawn(pool: readonly Entry[], n: number, rnd: () => number): Entry[] {
  const dogs = pool.filter((e) => !e.cat), cats = pool.filter((e) => e.cat).map((e) => [rnd(), e] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  return [...dogs, ...cats.slice(0, Math.max(1, n - dogs.length))];
}

/** n 匹を、弱いほうから順に。きっちりは並べず、となりとは入れかわることがある。いちばんうしろは、強い子の中から */
export function lineup(pool: readonly Entry[], n: number, rnd: () => number = Math.random): OpponentId[] {
  const all = drawn(pool, n, rnd);
  if (all.length < n) return [];
  const strong = [...all].sort((a, b) => b.power - a.power), last = pick(strong.slice(0, all.length > n ? Math.min(3, all.length - n + 1) : 1), rnd);
  const others = strong.filter((e) => e !== last), below = others.filter((e) => e.power <= last.power);
  // さいごの子より強い子は、数が足りるなら、きょうは休み
  const rest = (below.length >= n - 1 ? below : others.slice(-(n - 1))).map((e) => [e.power + rnd() * 1.4, e] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const size = rest.length / (n - 1);
  return [...Array.from({ length: n - 1 }, (_, i) => pick(rest.slice(Math.floor(i * size), Math.floor((i + 1) * size)), rnd).id), last.id];
}

/** さいごの一局の前に、もう一度くじを引く。ここまで全勝で、まだ出ていない「本気」の子がいれば、その子が来る */
export function encore(pool: readonly Entry[], foes: readonly OpponentId[], marks: readonly string[], rnd: () => number = Math.random): OpponentId | null {
  if (marks.length !== foes.length - 1 || marks.some((m) => m !== 'win')) return null;
  const met = new Set(foes.slice(0, -1)), best = pool.filter((e) => e.ex && !met.has(e.id)).sort((a, b) => b.ex - a.ex).slice(0, 3);
  return best.length ? pick(best, rnd).id : null;
}
