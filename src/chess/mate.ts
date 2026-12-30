// 詰めチェスの答え合わせ。n 手以内に、相手がどう返しても詰む手をさがす。
import type { Game } from './rules';

/** 自分の番で、n 手以内に必ず詰ませられる手(uci) */
export function mating(g: Game, n: number): string[] {
  return g.legalMoves().filter((m) => m.mate || (n > 1 && forces(g, m.uci, n))).map((m) => m.uci);
}
/** その手を指せば、どう返されても、残り n-1 手で詰むか */
function forces(g: Game, uci: string, n: number): boolean {
  g.move(uci);
  const ok = !g.status().over && g.legalMoves().every((r) => {
    g.move(r.uci);
    const yes = !g.status().over && can(g, n - 1);
    g.undo();
    return yes;
  });
  g.undo();
  return ok;
}
const can = (g: Game, n: number): boolean => {
  const l = g.legalMoves();
  return l.some((m) => m.mate) || (n > 1 && l.some((m) => forces(g, m.uci, n)));
};

/** 相手の番で、いちばん長くねばる返事(uci)。あと n 手で詰む形のとき、もっと早く終わる返事は選ばない */
export function stubborn(g: Game, n: number): string[] {
  const all = g.legalMoves().map((m) => m.uci);
  if (n < 2) return all;
  const long = all.filter((r) => {
    g.move(r);
    const quick = can(g, n - 1);
    g.undo();
    return !quick;
  });
  return long.length ? long : all;
}
