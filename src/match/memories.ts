// 旅の記憶。街でおぼえたことを、フランクが盤の上で使ったかどうかを見つける。
// 強さにも勝ち負けにも関係しない。まちがって鳴るくらいなら鳴らさないので、どれも、たしかなときだけ。
import { Game } from '../chess/rules';
import type { Color, Move, Piece, PieceType, Square } from '../chess/types';

/** 旅の順。門の音と同じ並び（0 = バーリの友だち） */
export const MEMORIES = ['luca', 'fabio', 'ale', 'marco', 'rino', 'gianluigi', 'andrea'] as const;
export type Memory = (typeof MEMORIES)[number];

const VALUE: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 99 };
const BIG = 3;
/** 形勢のゆれと見なす幅（センチポーン） */
const NOISE = 35;
/** 静かな一手が「よくした」と言える幅 */
const BETTER = 60;

const inside = (f: number, r: number) => f >= 0 && f < 8 && r >= 0 && r < 8;
const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]] as const;
const RAYS = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] } as const;

const lead = (b: readonly (Piece | null)[], me: Color): number => b.reduce((a, p) => a + (!p || p.type === 'k' ? 0 : p.color === me ? VALUE[p.type] : -VALUE[p.type]), 0);

/** m のナイトが、2つ以上の大きな駒（王をふくむ）を同時にねらい、しかも取られないか */
function forks(g: Game, m: Move): boolean {
  if (m.piece !== 'n' || m.promotion || g.attackersOf(m.to, m.color === 'w' ? 'b' : 'w').length) return false;
  const f = m.to & 7, r = m.to >> 3;
  return KNIGHT.filter(([a, b]) => {
    const p = inside(f + a, r + b) ? g.pieceAt((r + b) * 8 + f + a) : null;
    return p && p.color !== m.color && VALUE[p.type] >= 5;
  }).length >= 2;
}

/** 動いた駒が、王の前の大きな駒を、いま新しく動けなくしたか（ピン）。取られるなら、数えない */
function pins(g: Game, m: Move): boolean {
  if (m.promotion || m.check || !'brq'.includes(m.piece) || g.attackersOf(m.to, m.color === 'w' ? 'b' : 'w').length) return false;
  const rays = m.piece === 'q' ? [...RAYS.b, ...RAYS.r] : RAYS[m.piece as 'b' | 'r'];
  return rays.some(([a, b]) => {
    let held: Piece | null = null, at: Square = -1;
    for (let f = (m.to & 7) + a, r = (m.to >> 3) + b; inside(f, r); f += a, r += b) {
      const p = g.pieceAt(r * 8 + f);
      if (!p) continue;
      if (p.color === m.color) return false;
      if (held) return p.type === 'k' && VALUE[held.type] >= BIG && held.type !== 'k' && !moved(m, at, a, b);
      held = p;
      at = r * 8 + f;
    }
    return false;
  });
}
/** 同じ筋の上をすべっただけなら、前からのピン */
function moved(m: Move, at: Square, a: number, b: number): boolean {
  const df = (at & 7) - (m.from & 7), dr = (at >> 3) - (m.from >> 3);
  return Math.sign(df) === a && Math.sign(dr) === b && (a === 0 || b === 0 || Math.abs(df) === Math.abs(dr));
}

/**
 * フランクが指し、兄が答えたあとの盤で、いま新しく成り立ったものを返す。
 * evals[n] は、n 手めを指し終えたときの、フランクから見た形勢。兄の読みなので、兄が指した所にだけある。
 */
export function remember(startFen: string | undefined, moves: readonly string[], me: Color, evals: ReadonlyMap<number, number>): Memory[] {
  const now = Game.fromMoves(startFen, moves), hist = now.history(), n = hist.length, mine = hist[n - 2];
  if (!mine || mine.color !== me) return [];
  const out: Memory[] = [], upTo = (k: number) => Game.fromMoves(startFen, moves.slice(0, k)), at = (k: number) => evals.get(k);
  const after = upTo(n - 1), was = at(n - 2), is = at(n);
  if (mine.castle) out.push('fabio');
  if (mine.promotion) out.push('gianluigi');
  if (forks(after, mine) || pins(after, mine)) out.push('ale');
  if (mine.check && hist[n - 4]?.check) out.push('rino');
  if (is === undefined) return out;
  const here = lead(now.board(), me), before = lead(upTo(n - 2).board(), me);
  if (was === undefined) return out.concat(gift());
  if (mine.captured && !mine.promotion && here - before >= 2 && is >= was - NOISE && is > -NOISE) out.push('luca');
  if (!mine.captured && !mine.check && !mine.castle && !mine.promotion && here >= before && is - was >= BETTER) out.push('andrea');
  return out.concat(gift());

  // さし出した駒は、つぎの一手と答えまで見る。すぐ取り返せるなら、ただの交換
  function gift(): Memory[] {
    const gave = hist[n - 4], took = hist[n - 3], first = at(n - 4);
    if (is === undefined || first === undefined || gave?.color !== me || !took?.captured || took.to !== gave.to || VALUE[took.captured] < BIG) return [];
    const start = lead(upTo(n - 4).board(), me);
    return here - start <= -2 && is >= first - NOISE && is > -NOISE && (mine.check || !!mine.captured) ? ['marco'] : [];
  }
}

export const bit = (m: Memory): number => 1 << MEMORIES.indexOf(m);
export const heard = (mask: number): Memory[] => MEMORIES.filter((m) => mask & bit(m));
