// 正式な8×8チェスのルール。画面・記録・保存データが拠りどころにする「正」の実装。
// 速さより正しさを優先し、1手ごとに不変の局面(Position)を積む。だから undo は必ず元どおりになる。
// AI は engine/board.ts の高速盤を別に持ち、両者が同じ合法手を出すことをテストで突き合わせている。

import type {
  Color,
  DrawClaim,
  GameStatus,
  Move,
  MoveInput,
  Piece,
  PieceType,
  PromotionType,
  Square,
} from './types';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// ---------------------------------------------------------------- 表記

const FILES = 'abcdefgh';

export function squareName(sq: Square): string {
  if (!Number.isInteger(sq) || sq < 0 || sq > 63) throw new RangeError(`盤の外のマスです: ${sq}`);
  return FILES[sq & 7] + String((sq >> 3) + 1);
}

export function parseSquare(name: string): Square {
  if (!/^[a-h][1-8]$/.test(name)) throw new RangeError(`マスの名前ではありません: ${name}`);
  return (name.charCodeAt(1) - 49) * 8 + (name.charCodeAt(0) - 97);
}

export function moveToUci(m: MoveInput): string {
  return squareName(m.from) + squareName(m.to) + (m.promotion ?? '');
}

export function parseUci(uci: string): MoveInput {
  const hit = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci);
  if (!hit) throw new RangeError(`手の表記ではありません: ${uci}`);
  const input: MoveInput = { from: parseSquare(hit[1]), to: parseSquare(hit[2]) };
  if (hit[3]) input.promotion = hit[3] as PromotionType;
  return input;
}

// ---------------------------------------------------------------- 内部表現

// 駒番号: 白 1..6、黒 9..14（+8 が黒）。0 は空き
const PAWN = 1;
const KNIGHT = 2;
const BISHOP = 3;
const ROOK = 4;
const QUEEN = 5;
const KING = 6;
const BLACK_BIT = 8;

const TYPE_LETTERS = ' pnbrqk';
const PROMOTION_ORDER = [QUEEN, ROOK, BISHOP, KNIGHT] as const;

const PIECE_OBJECTS: (Piece | null)[] = Array.from({ length: 16 }, (_, code) => {
  const type = code & 7;
  if (type < PAWN || type > KING) return null;
  return Object.freeze({ color: code & BLACK_BIT ? 'b' : 'w', type: TYPE_LETTERS[type] as PieceType });
});

const typeOf = (code: number): PieceType => TYPE_LETTERS[code & 7] as PieceType;
const isBlack = (code: number): boolean => (code & BLACK_BIT) !== 0;
const colorOf = (black: boolean): Color => (black ? 'b' : 'w');

const CASTLE_WK = 1;
const CASTLE_WQ = 2;
const CASTLE_BK = 4;
const CASTLE_BQ = 8;

/** そのマスから駒が動く、または取られると失われるキャスリング権 */
const CASTLE_LOSS = new Uint8Array(64);
CASTLE_LOSS[0] = CASTLE_WQ;
CASTLE_LOSS[4] = CASTLE_WK | CASTLE_WQ;
CASTLE_LOSS[7] = CASTLE_WK;
CASTLE_LOSS[56] = CASTLE_BQ;
CASTLE_LOSS[60] = CASTLE_BK | CASTLE_BQ;
CASTLE_LOSS[63] = CASTLE_BK;

/** 0..3 が縦横、4..7 が斜め */
const DIRECTIONS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
const KNIGHT_STEPS: readonly (readonly [number, number])[] = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];

function reach(sq: Square, [df, dr]: readonly [number, number], limit: number): Square[] {
  const out: Square[] = [];
  let f = (sq & 7) + df;
  let r = (sq >> 3) + dr;
  while (out.length < limit && f >= 0 && f < 8 && r >= 0 && r < 8) {
    out.push(r * 8 + f);
    f += df;
    r += dr;
  }
  return out;
}

const SQUARES = Array.from({ length: 64 }, (_, sq) => sq);
const RAYS = SQUARES.map((sq) => DIRECTIONS.map((d) => reach(sq, d, 7)));
const KNIGHT_TO = SQUARES.map((sq) => KNIGHT_STEPS.flatMap((d) => reach(sq, d, 1)));
const KING_TO = SQUARES.map((sq) => DIRECTIONS.flatMap((d) => reach(sq, d, 1)));
/** そのマスに白(黒)ポーンがいるとき利いているマス */
const WHITE_PAWN_HITS = SQUARES.map((sq) => [...reach(sq, [-1, 1], 1), ...reach(sq, [1, 1], 1)]);
const BLACK_PAWN_HITS = SQUARES.map((sq) => [...reach(sq, [-1, -1], 1), ...reach(sq, [1, -1], 1)]);

/** sq に利いている by 側の駒のマス。first=true なら1つ見つけた時点で返す */
function attackers(cells: Int8Array, sq: Square, byBlack: boolean, first: boolean): Square[] {
  const side = byBlack ? BLACK_BIT : 0;
  const out: Square[] = [];
  // ポーンの利きは向きが非対称なので、相手側ポーンの利きを sq から逆にたどる
  for (const s of (byBlack ? WHITE_PAWN_HITS : BLACK_PAWN_HITS)[sq]) {
    if (cells[s] === (PAWN | side)) out.push(s);
  }
  if (first && out.length) return out;
  for (const s of KNIGHT_TO[sq]) if (cells[s] === (KNIGHT | side)) out.push(s);
  for (const s of KING_TO[sq]) if (cells[s] === (KING | side)) out.push(s);
  if (first && out.length) return out;
  const rays = RAYS[sq];
  for (let d = 0; d < 8; d++) {
    for (const s of rays[d]) {
      const code = cells[s];
      if (code === 0) continue;
      if (code === (QUEEN | side) || code === ((d < 4 ? ROOK : BISHOP) | side)) out.push(s);
      break;
    }
    if (first && out.length) return out;
  }
  return out;
}

const attacked = (cells: Int8Array, sq: Square, byBlack: boolean): boolean =>
  attackers(cells, sq, byBlack, true).length > 0;

type RawKind = 'normal' | 'ep' | 'castleK' | 'castleQ';

interface RawMove {
  from: Square;
  to: Square;
  /** 昇格先の駒番号(色なし)。0 は昇格なし */
  promo: number;
  kind: RawKind;
}

/** 1局面。作ったあとは書き換えない */
class Position {
  readonly cells: Int8Array;
  readonly black: boolean;
  readonly castling: number;
  /** 直前に2マス進んだポーンの後ろのマス。なければ -1 */
  readonly ep: number;
  readonly half: number;
  readonly full: number;
  private legalCache: RawMove[] | null = null;
  private keyCache: string | null = null;

  constructor(cells: Int8Array, black: boolean, castling: number, ep: number, half: number, full: number) {
    this.cells = cells;
    this.black = black;
    this.castling = castling;
    this.ep = ep;
    this.half = half;
    this.full = full;
  }

  king(black: boolean): Square {
    return this.cells.indexOf(KING | (black ? BLACK_BIT : 0));
  }

  inCheck(): boolean {
    return attacked(this.cells, this.king(this.black), !this.black);
  }

  legal(): RawMove[] {
    this.legalCache ??= this.pseudo().filter((m) => {
      const after = this.play(m);
      return !attacked(after.cells, after.king(this.black), !this.black);
    });
    return this.legalCache;
  }

  barred(from: Square): { to: Square; by: Square[] }[] {
    const out = new Map<Square, Square[]>();
    for (const m of this.pseudo()) {
      if (m.from !== from || out.has(m.to)) continue;
      const after = this.play(m), by = attackers(after.cells, after.king(this.black), !this.black, false);
      if (by.length) out.set(m.to, by);
    }
    return [...out].map(([to, by]) => ({ to, by }));
  }

  private pseudo(): RawMove[] {
    const { cells, black } = this;
    const out: RawMove[] = [];
    const add = (from: Square, to: Square, kind: RawKind = 'normal', promo = 0): void => {
      out.push({ from, to, promo, kind });
    };
    const canLand = (to: Square): boolean => cells[to] === 0 || isBlack(cells[to]) !== black;

    for (let from = 0; from < 64; from++) {
      const code = cells[from];
      if (code === 0 || isBlack(code) !== black) continue;
      switch (code & 7) {
        case PAWN:
          this.pawnMoves(from, add);
          break;
        case KNIGHT:
          for (const to of KNIGHT_TO[from]) if (canLand(to)) add(from, to);
          break;
        case KING:
          for (const to of KING_TO[from]) if (canLand(to)) add(from, to);
          this.castles(from, add);
          break;
        default: {
          const type = code & 7;
          const rays = RAYS[from];
          for (let d = type === BISHOP ? 4 : 0; d < (type === ROOK ? 4 : 8); d++) {
            for (const to of rays[d]) {
              if (canLand(to)) add(from, to);
              if (cells[to] !== 0) break;
            }
          }
        }
      }
    }
    return out;
  }

  private pawnMoves(from: Square, add: (f: Square, t: Square, k?: RawKind, p?: number) => void): void {
    const { cells, black } = this;
    const step = black ? -8 : 8;
    const rank = from >> 3;
    const lastRank = black ? 0 : 7;
    const push = (to: Square): void => {
      if (to >> 3 === lastRank) for (const promo of PROMOTION_ORDER) add(from, to, 'normal', promo);
      else add(from, to);
    };
    const one = from + step;
    if (cells[one] === 0) {
      push(one);
      if (rank === (black ? 6 : 1) && cells[one + step] === 0) add(from, one + step);
    }
    for (const to of (black ? BLACK_PAWN_HITS : WHITE_PAWN_HITS)[from]) {
      if (cells[to] !== 0) {
        if (isBlack(cells[to]) !== black) push(to);
      } else if (to === this.ep) {
        add(from, to, 'ep');
      }
    }
  }

  private castles(from: Square, add: (f: Square, t: Square, k?: RawKind) => void): void {
    const { cells, black, castling } = this;
    const kingSide = castling & (black ? CASTLE_BK : CASTLE_WK);
    const queenSide = castling & (black ? CASTLE_BQ : CASTLE_WQ);
    if (!kingSide && !queenSide) return;
    // 王手されている間、通過点・到着点に敵の利きがある間はキャスリングできない
    const safe = (...squares: Square[]): boolean => squares.every((s) => !attacked(cells, s, !black));
    const empty = (...squares: Square[]): boolean => squares.every((s) => cells[s] === 0);
    if (kingSide && empty(from + 1, from + 2) && safe(from, from + 1, from + 2)) {
      add(from, from + 2, 'castleK');
    }
    if (queenSide && empty(from - 1, from - 2, from - 3) && safe(from, from - 1, from - 2)) {
      add(from, from - 2, 'castleQ');
    }
  }

  play(m: RawMove): Position {
    const cells = this.cells.slice();
    const code = cells[m.from];
    const pawn = (code & 7) === PAWN;
    const capture = cells[m.to] !== 0 || m.kind === 'ep';
    cells[m.from] = 0;
    cells[m.to] = m.promo ? m.promo | (code & BLACK_BIT) : code;
    if (m.kind === 'ep') {
      cells[m.to + (this.black ? 8 : -8)] = 0;
    } else if (m.kind === 'castleK') {
      cells[m.to - 1] = cells[m.to + 1];
      cells[m.to + 1] = 0;
    } else if (m.kind === 'castleQ') {
      cells[m.to + 1] = cells[m.to - 2];
      cells[m.to - 2] = 0;
    }
    const doubleStep = pawn && Math.abs(m.to - m.from) === 16;
    return new Position(
      cells,
      !this.black,
      this.castling & ~(CASTLE_LOSS[m.from] | CASTLE_LOSS[m.to]),
      doubleStep ? (m.from + m.to) / 2 : -1,
      pawn || capture ? 0 : this.half + 1,
      this.full + (this.black ? 1 : 0),
    );
  }

  /** FIDE 9.2.3 の「同一局面」。アンパッサンは実際に合法な時だけ局面の違いとみなす */
  key(): string {
    if (this.keyCache === null) {
      const ep = this.ep >= 0 && this.legal().some((m) => m.kind === 'ep') ? this.ep : -1;
      // 駒番号は2桁もあるため、区切りなしでつなぐと別の局面が同じ文字列になりうる
      this.keyCache = `${this.cells.join()}|${this.black ? 'b' : 'w'}|${this.castling}|${ep}`;
    }
    return this.keyCache;
  }

  fen(): string {
    const rows: string[] = [];
    for (let rank = 7; rank >= 0; rank--) {
      let row = '';
      let gap = 0;
      for (let file = 0; file < 8; file++) {
        const code = this.cells[rank * 8 + file];
        if (code === 0) {
          gap++;
          continue;
        }
        if (gap) row += gap;
        gap = 0;
        const letter = typeOf(code);
        row += isBlack(code) ? letter : letter.toUpperCase();
      }
      rows.push(row + (gap || ''));
    }
    const castling =
      (this.castling & CASTLE_WK ? 'K' : '') +
      (this.castling & CASTLE_WQ ? 'Q' : '') +
      (this.castling & CASTLE_BK ? 'k' : '') +
      (this.castling & CASTLE_BQ ? 'q' : '');
    return [
      rows.join('/'),
      this.black ? 'b' : 'w',
      castling || '-',
      this.ep >= 0 ? squareName(this.ep) : '-',
      this.half,
      this.full,
    ].join(' ');
  }

  static parse(fen: string): Position {
    const fail = (why: string): never => {
      throw new Error(`FENが正しくありません（${why}）: ${fen}`);
    };
    const fields = typeof fen === 'string' ? fen.trim().split(/\s+/) : [];
    // 手作りの局面で省かれがちな手数2項目だけは補う
    if (fields.length === 4) fields.push('0', '1');
    if (fields.length !== 6) fail('項目の数');
    const [placement, turn, castlingText, epText, halfText, fullText] = fields as [
      string, string, string, string, string, string,
    ];

    const cells = new Int8Array(64);
    const rows = placement.split('/');
    if (rows.length !== 8) fail('段の数');
    rows.forEach((row, i) => {
      let file = 0;
      let lastWasDigit = false;
      for (const ch of row) {
        if (ch >= '1' && ch <= '8') {
          if (lastWasDigit) fail('数字の連続');
          file += Number(ch);
          lastWasDigit = true;
          continue;
        }
        lastWasDigit = false;
        const type = TYPE_LETTERS.indexOf(ch.toLowerCase());
        if (type < PAWN) fail(`駒の文字 ${ch}`);
        if (file > 7) fail('マスの数');
        cells[(7 - i) * 8 + file] = ch === ch.toLowerCase() ? type | BLACK_BIT : type;
        file++;
      }
      if (file !== 8) fail('マスの数');
    });

    for (const side of [0, BLACK_BIT]) {
      const mine = cells.filter((c) => c !== 0 && (c & BLACK_BIT) === side);
      if (mine.filter((c) => (c & 7) === KING).length !== 1) fail('キングの数');
      if (mine.filter((c) => (c & 7) === PAWN).length > 8 || mine.length > 16) fail('駒の数');
    }
    for (let file = 0; file < 8; file++) {
      if ((cells[file] & 7) === PAWN || (cells[56 + file] & 7) === PAWN) fail('端の段のポーン');
    }

    if (turn !== 'w' && turn !== 'b') fail('手番');
    const black = turn === 'b';

    if (!/^(-|K?Q?k?q?)$/.test(castlingText) || castlingText === '') fail('キャスリング');
    let castling = 0;
    const grant = (letter: string, bit: number, king: Square, rook: Square, side: number): void => {
      if (!castlingText.includes(letter)) return;
      if (cells[king] !== (KING | side) || cells[rook] !== (ROOK | side)) fail('キャスリング権と駒の位置');
      castling |= bit;
    };
    grant('K', CASTLE_WK, 4, 7, 0);
    grant('Q', CASTLE_WQ, 4, 0, 0);
    grant('k', CASTLE_BK, 60, 63, BLACK_BIT);
    grant('q', CASTLE_BQ, 60, 56, BLACK_BIT);

    let ep = -1;
    if (epText !== '-') {
      if (!/^[a-h][36]$/.test(epText)) fail('アンパッサン');
      ep = parseSquare(epText);
      const back = black ? -8 : 8; // 2マス進んだ側から見た後ろ
      const pawn = PAWN | (black ? 0 : BLACK_BIT);
      if (ep >> 3 !== (black ? 2 : 5) || cells[ep] !== 0 || cells[ep + back] !== 0 || cells[ep - back] !== pawn) {
        fail('アンパッサン');
      }
    }

    if (!/^\d+$/.test(halfText) || !/^\d+$/.test(fullText) || Number(fullText) < 1) fail('手数');
    const position = new Position(cells, black, castling, ep, Number(halfText), Number(fullText));
    if (attacked(cells, position.king(!black), black)) fail('手番でない側に王手');
    return position;
  }
}

// ---------------------------------------------------------------- 駒不足

interface Force {
  pawns: number;
  knights: number;
  /** 明マス・暗マスのビショップ */
  lightBishops: number;
  darkBishops: number;
  majors: number;
}

function forceOf(cells: Int8Array, black: boolean): Force {
  const force: Force = { pawns: 0, knights: 0, lightBishops: 0, darkBishops: 0, majors: 0 };
  for (let sq = 0; sq < 64; sq++) {
    const code = cells[sq];
    if (code === 0 || isBlack(code) !== black) continue;
    const type = code & 7;
    if (type === PAWN) force.pawns++;
    else if (type === KNIGHT) force.knights++;
    else if (type === ROOK || type === QUEEN) force.majors++;
    else if (type === BISHOP) {
      if (((sq >> 3) + (sq & 7)) & 1) force.lightBishops++;
      else force.darkBishops++;
    }
  }
  return force;
}

/** 互いにどう指しても詰みが起こらない駒だけか (FIDE 5.2.2 のうち、駒の種類だけで決まる場合) */
function deadPosition(cells: Int8Array): boolean {
  const w = forceOf(cells, false);
  const b = forceOf(cells, true);
  if (w.pawns + b.pawns + w.majors + b.majors > 0) return false;
  const knights = w.knights + b.knights;
  const light = w.lightBishops + b.lightBishops;
  const dark = w.darkBishops + b.darkBishops;
  if (knights === 0) return light === 0 || dark === 0;
  return knights === 1 && light + dark === 0;
}

/** black 側が、相手がどんなに協力しても詰ませられないか (FIDE 6.9) */
function cannotMate(cells: Int8Array, black: boolean): boolean {
  const me = forceOf(cells, black);
  const foe = forceOf(cells, !black);
  if (me.pawns + me.majors > 0) return false;
  const bishops = me.lightBishops + me.darkBishops;
  if (me.knights === 0 && bishops === 0) return true;
  if (me.knights > 0) {
    // ナイト1つでも、相手の駒が逃げ道をふさげば詰みは作れる。クイーンだけは必ず取り返せるので例外
    if (me.knights > 1 || bishops > 0) return false;
    const foeRooks = foe.majors - countType(cells, QUEEN, !black);
    return foe.pawns + foe.knights + foe.lightBishops + foe.darkBishops + foeRooks === 0;
  }
  if (me.lightBishops > 0 && me.darkBishops > 0) return false;
  // 片方の色のビショップだけなら、逆の色のマスをふさぐ相手の駒が要る
  const foeOpposite = me.lightBishops > 0 ? foe.darkBishops : foe.lightBishops;
  return foe.pawns + foe.knights + foeOpposite === 0;
}

function countType(cells: Int8Array, type: number, black: boolean): number {
  const code = type | (black ? BLACK_BIT : 0);
  return cells.reduce((n, c) => (c === code ? n + 1 : n), 0);
}

// ---------------------------------------------------------------- 対局

const ONGOING: GameStatus = Object.freeze({ over: false, winner: null, reason: null });
const NO_CLAIM: DrawClaim = Object.freeze({ threefold: false, fifty: false });
const CAPTURED_ORDER = 'qrbnp';

export class Game {
  readonly startFen: string;
  private readonly positions: Position[];
  private readonly moves: Move[] = [];
  /** 申告・投了・時間切れ・合意など、盤面だけでは決まらない終わり方 */
  private ending: GameStatus | null = null;
  private statusCache: GameStatus | null = null;
  private movesCache: Move[] | null = null;

  constructor(startFen: string = START_FEN) {
    const start = Position.parse(startFen);
    this.positions = [start];
    this.startFen = start.fen();
  }

  static fromMoves(startFen: string | undefined, uciMoves: readonly string[]): Game {
    const game = new Game(startFen);
    uciMoves.forEach((uci, ply) => {
      if (!game.move(uci)) throw new Error(`${ply}手目(0始まり)の ${uci} は指せません: ${game.fen()}`);
    });
    return game;
  }

  private get now(): Position {
    return this.positions[this.positions.length - 1];
  }

  get turn(): Color {
    return colorOf(this.now.black);
  }

  get ply(): number {
    return this.moves.length;
  }

  pieceAt(sq: Square): Piece | null {
    return PIECE_OBJECTS[this.now.cells[sq] ?? 0] ?? null;
  }

  board(): (Piece | null)[] {
    return Array.from(this.now.cells, (code) => PIECE_OBJECTS[code] ?? null);
  }

  /** 終局後は空になる */
  legalMoves(from?: Square): Move[] {
    if (this.status().over) return [];
    const all = this.allMoves();
    return from === undefined ? all.slice() : all.filter((m) => m.from === from);
  }

  /** 駒の動き方では行けるのに、行くと自分のキングが取られるマス。by は、そのときキングを取れる相手の駒 */
  barred(from: Square): { to: Square; by: Square[] }[] {
    if (this.status().over) return [];
    return this.now.barred(from);
  }

  isLegal(m: MoveInput): boolean {
    return this.find(m) !== undefined;
  }

  needsPromotion(from: Square, to: Square): boolean {
    return this.legalMoves(from).some((m) => m.to === to && m.promotion !== undefined);
  }

  move(m: MoveInput | string): Move | null {
    let input: MoveInput;
    if (typeof m === 'string') {
      try {
        input = parseUci(m);
      } catch {
        return null;
      }
    } else {
      input = m;
    }
    const move = this.find(input);
    if (!move) return null;
    this.positions.push(this.now.play(toRaw(move)));
    this.moves.push(move);
    this.changed();
    return move;
  }

  undo(): Move | null {
    this.ending = null;
    const move = this.moves.pop() ?? null;
    if (move) this.positions.pop();
    this.changed();
    return move;
  }

  history(): readonly Move[] {
    return this.moves.slice();
  }

  uciMoves(): string[] {
    return this.moves.map((m) => m.uci);
  }

  /** アンパッサンのマスはFENの規格どおり、取れる駒がなくても2マス進んだ直後なら必ず書く */
  fen(): string {
    return this.now.fen();
  }

  inCheck(): boolean {
    return this.now.inCheck();
  }

  kingSquare(c: Color): Square {
    return this.now.king(c === 'b');
  }

  attackersOf(sq: Square, by: Color): Square[] {
    return attackers(this.now.cells, sq, by === 'b', false).sort((a, b) => a - b);
  }

  status(): GameStatus {
    this.statusCache ??= this.ending ?? this.automaticStatus();
    return this.statusCache;
  }

  private automaticStatus(): GameStatus {
    const now = this.now;
    const draw = (reason: GameStatus['reason']): GameStatus => ({ over: true, winner: null, reason });
    if (now.legal().length === 0) {
      // 75手目でちょうど詰んだ場合も詰みが優先 (FIDE 9.6.2)
      return now.inCheck() ? { over: true, winner: colorOf(!now.black), reason: 'checkmate' } : draw('stalemate');
    }
    if (deadPosition(now.cells)) return draw('insufficient');
    if (this.repetitionCount() >= 5) return draw('fivefold');
    if (now.half >= 150) return draw('seventyfive');
    return ONGOING;
  }

  drawClaim(): DrawClaim {
    if (this.status().over) return NO_CLAIM;
    return { threefold: this.repetitionCount() >= 3, fifty: this.now.half >= 100 };
  }

  drawClaimWithMove(m: MoveInput): DrawClaim {
    const move = this.find(m);
    if (!move) return NO_CLAIM;
    const next = this.now.play(toRaw(move));
    const key = next.key();
    const seen = this.positions.reduce((n, p) => (p.key() === key ? n + 1 : n), 0);
    return { threefold: seen >= 2, fifty: next.half >= 100 };
  }

  /** m を渡すと「この手を指せば引き分けになる」という申告。規則どおり、その手は盤上には指さない */
  claimDraw(m?: MoveInput): boolean {
    const claim = m ? this.drawClaimWithMove(m) : this.drawClaim();
    if (!claim.threefold && !claim.fifty) return false;
    this.end({ over: true, winner: null, reason: claim.threefold ? 'threefold' : 'fifty' });
    return true;
  }

  resign(c: Color): void {
    this.end({ over: true, winner: c === 'w' ? 'b' : 'w', reason: 'resign' });
  }

  timeout(c: Color): void {
    const winner: Color = c === 'w' ? 'b' : 'w';
    if (cannotMate(this.now.cells, winner === 'b')) {
      this.end({ over: true, winner: null, reason: 'timeout-insufficient' });
    } else {
      this.end({ over: true, winner, reason: 'timeout' });
    }
  }

  agreeDraw(): void {
    this.end({ over: true, winner: null, reason: 'agreement' });
  }

  repetitionCount(): number {
    const key = this.now.key();
    let count = 0;
    // 取る手・ポーンの手より前には同じ局面がないので、そこまでさかのぼれば足りる
    for (let i = this.positions.length - 1; i >= 0; i--) {
      if (this.positions[i].key() === key) count++;
      if (this.positions[i].half === 0) break;
    }
    return count;
  }

  halfmoveClock(): number {
    return this.now.half;
  }

  material(): { w: Record<PieceType, number>; b: Record<PieceType, number> } {
    const zero = (): Record<PieceType, number> => ({ p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 });
    const count = { w: zero(), b: zero() };
    for (const code of this.now.cells) if (code) count[colorOf(isBlack(code))][typeOf(code)]++;
    return count;
  }

  /**
   * 取られた駒。強い順。昇格した駒が取られたときは、もとのポーンとして数える
   * （そうしないとクイーンが2つ取られたように見える）。
   */
  captured(): { w: PieceType[]; b: PieceType[] } {
    const lost: { w: PieceType[]; b: PieceType[] } = { w: [], b: [] };
    const promoted = new Set<Square>();
    for (const m of this.moves) {
      if (m.captured) {
        const at = m.capturedSquare ?? m.to;
        lost[m.color === 'w' ? 'b' : 'w'].push(promoted.delete(at) ? 'p' : m.captured);
      }
      if (promoted.delete(m.from) || m.promotion) promoted.add(m.to);
    }
    const strongFirst = (a: PieceType, b: PieceType): number => CAPTURED_ORDER.indexOf(a) - CAPTURED_ORDER.indexOf(b);
    lost.w.sort(strongFirst);
    lost.b.sort(strongFirst);
    return lost;
  }

  private find(m: MoveInput): Move | undefined {
    if (this.status().over) return undefined;
    return this.allMoves().find((l) => l.from === m.from && l.to === m.to && l.promotion === m.promotion);
  }

  private allMoves(): Move[] {
    if (!this.movesCache) {
      const now = this.now;
      this.movesCache = now.legal().map((raw) => describe(now, raw));
    }
    return this.movesCache;
  }

  private end(status: GameStatus): void {
    if (this.status().over) return;
    this.ending = status;
    this.changed();
  }

  private changed(): void {
    this.statusCache = null;
    this.movesCache = null;
  }
}

function toRaw(m: Move): RawMove {
  return {
    from: m.from,
    to: m.to,
    promo: m.promotion ? TYPE_LETTERS.indexOf(m.promotion) : 0,
    kind: m.enPassant ? 'ep' : m.castle === 'K' ? 'castleK' : m.castle === 'Q' ? 'castleQ' : 'normal',
  };
}

function describe(pos: Position, raw: RawMove): Move {
  const code = pos.cells[raw.from];
  const after = pos.play(raw);
  const check = after.inCheck();
  const mate = check && after.legal().length === 0;
  const input: MoveInput = { from: raw.from, to: raw.to };
  if (raw.promo) input.promotion = typeOf(raw.promo) as PromotionType;

  const move: Move = {
    ...input,
    color: colorOf(pos.black),
    piece: typeOf(code),
    check,
    mate,
    san: sanOf(pos, raw) + (mate ? '#' : check ? '+' : ''),
    uci: moveToUci(input),
  };
  const capturedSquare = raw.kind === 'ep' ? raw.to + (pos.black ? 8 : -8) : raw.to;
  const captured = pos.cells[capturedSquare];
  if (captured) {
    move.captured = typeOf(captured);
    move.capturedSquare = capturedSquare;
  }
  if (raw.kind === 'ep') move.enPassant = true;
  if (raw.kind === 'castleK') move.castle = 'K';
  if (raw.kind === 'castleQ') move.castle = 'Q';
  return move;
}

function sanOf(pos: Position, raw: RawMove): string {
  if (raw.kind === 'castleK') return 'O-O';
  if (raw.kind === 'castleQ') return 'O-O-O';
  const code = pos.cells[raw.from];
  const target = squareName(raw.to);
  const capture = pos.cells[raw.to] !== 0 || raw.kind === 'ep' ? 'x' : '';
  if ((code & 7) === PAWN) {
    const promo = raw.promo ? `=${typeOf(raw.promo).toUpperCase()}` : '';
    return (capture ? FILES[raw.from & 7] : '') + capture + target + promo;
  }
  // 同じマスへ行ける同種の駒が「合法手として」あるときだけ、列→段→両方の順で区別する
  const rivals = pos.legal().filter((m) => m.to === raw.to && m.from !== raw.from && pos.cells[m.from] === code);
  let hint = '';
  if (rivals.length) {
    const name = squareName(raw.from);
    if (rivals.every((m) => (m.from & 7) !== (raw.from & 7))) hint = name[0];
    else if (rivals.every((m) => m.from >> 3 !== raw.from >> 3)) hint = name[1];
    else hint = name;
  }
  return typeOf(code).toUpperCase() + hint + capture + target;
}

/** 合法手の木の葉を数える。生成の正しさを既知の値と突き合わせるための検証用 */
export function perft(fen: string, depth: number): number {
  const walk = (pos: Position, d: number): number => {
    const moves = pos.legal();
    if (d <= 1) return d === 1 ? moves.length : 1;
    return moves.reduce((sum, m) => sum + walk(pos.play(m), d - 1), 0);
  };
  return walk(Position.parse(fen), depth);
}
