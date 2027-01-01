// 駒の動き方では行けるのに、行くと自分のキングが取られるので指せないマス。
// 何も出さないと、印の出し忘れに見える。はじめての人にも、わけが分かるようにする

import type { Game } from '../chess/rules';
import type { Square } from '../chess/types';
import { PIECE_NAME } from './board2d';
import type { Marks } from './board3d';

export interface Barred {
  to: Square;
  /** そこへ動いたとき、キングを取れる相手の駒 */
  by: Square[];
  /** ✕の印を出すか。チェックされている間は、キングのほかの駒が✕だらけになるので、押したときだけ答える */
  mark: boolean;
}

/** はじめて✕が出たとき（2回まで）に出す */
export const WHAT_IS_NO = '×は、行くとキングが取られるマス。\n押すと、だれに取られるか分かるよ';

export function barredMoves(g: Game, from: Square): Barred[] {
  const mark = !g.inCheck() || g.pieceAt(from)?.type === 'k';
  return g.barred(from).map((b) => ({ ...b, mark }));
}

export function whyNot(g: Game, from: Square, b: Barred): { text: string; arrow: NonNullable<Marks['arrow']> } {
  const by = b.by[0], foe = PIECE_NAME[g.pieceAt(by)!.type], king = g.pieceAt(from)?.type === 'k', prey = g.pieceAt(b.to);
  const text = king
    ? prey
      ? `その${PIECE_NAME[prey.type]}は、${foe}が守っている。\nキングでは、取れないよ`
      : `相手の${foe}が、ねらっている。\nキングが取られるから、行けないよ`
    : g.inCheck()
      ? 'いまは、チェックされている。\n先に、キングを助けよう'
      : `この駒がどくと、\nキングが${foe}に取られてしまうよ`;
  return { text, arrow: { from: by, to: king ? b.to : g.kingSquare(g.turn), tone: 'warn' } };
}
