// AI専用の高速盤。番兵つき16幅の盤 + 駒リスト。
// 探索は1秒に何十万局面も通るので、オブジェクトを作らず型付き配列だけで動かす。
// 状態はモジュールに1つ。エンジンは Worker の中で1つずつ順番に考えるため、これで足りる。

export const WHITE = 0;
export const BLACK = 1;

export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

/** 駒番号 = 種類 | 色ビット。白 8、黒 16。番兵 32 はどちらの色にも見えない */
export const W_BIT = 8;
const EDGE = 32;

/** 段(+2)と列(+4)をずらした16幅の盤。ナイトの跳び先まで番兵に収まる */
export const board = new Uint8Array(192).fill(EDGE);
/** 0..63 → 内部のマス */
export const SQ_OF = new Uint8Array(64);
/** 内部のマス → 0..63 */
export const SQ64 = new Uint8Array(192);
for (let i = 0; i < 64; i++) {
  const s = (((i >> 3) + 2) << 4) | ((i & 7) + 4);
  SQ_OF[i] = s;
  SQ64[s] = i;
  board[s] = 0;
}

// ---------------------------------------------------------------- 利きの早見表

export const DIRS = new Int8Array([16, -16, 1, -1, 17, -17, 15, -15]);
export const KNIGHT_DIRS = new Int8Array([33, 31, 18, 14, -14, -18, -31, -33]);

/** 駒番号ごとの利きビット。ポーンだけは色で向きが違う */
export const ATT_BIT = new Uint8Array(24);
const BIT_WP = 1;
const BIT_BP = 2;
const BIT_N = 4;
const BIT_B = 8;
const BIT_R = 16;
const BIT_Q = 32;
const BIT_K = 64;
for (const bit of [8, 16]) {
  ATT_BIT[PAWN | bit] = bit === 8 ? BIT_WP : BIT_BP;
  ATT_BIT[KNIGHT | bit] = BIT_N;
  ATT_BIT[BISHOP | bit] = BIT_B;
  ATT_BIT[ROOK | bit] = BIT_R;
  ATT_BIT[QUEEN | bit] = BIT_Q;
  ATT_BIT[KING | bit] = BIT_K;
}

/** ATT[行き先 - 出発 + 128] & ATT_BIT[駒] が 0 でなければ、空の盤でその駒の利きが届く */
export const ATT = new Uint8Array(256);
/** 同じ差で、一直線に並ぶなら1マス分の歩幅。並ばなければ 0 */
export const STEP = new Int8Array(256);
for (let d = 0; d < 8; d++) {
  for (let k = 1; k < 8; k++) {
    const i = DIRS[d] * k + 128;
    STEP[i] = DIRS[d];
    ATT[i] |= BIT_Q | (d < 4 ? BIT_R : BIT_B) | (k === 1 ? BIT_K : 0);
  }
  ATT[KNIGHT_DIRS[d] + 128] |= BIT_N;
}
ATT[15 + 128] |= BIT_WP;
ATT[17 + 128] |= BIT_WP;
ATT[-15 + 128] |= BIT_BP;
ATT[-17 + 128] |= BIT_BP;

// ---------------------------------------------------------------- 状態

export const S_SIDE = 0;
export const S_CASTLE = 1;
export const S_EP = 2;
export const S_HALF = 3;
export const S_LO = 4;
export const S_HI = 5;
export const S_PLO = 6;
export const S_PHI = 7;
/** 駒価値と位置表の合計（白 - 黒）。上位16ビットが中盤、下位16ビットが終盤 */
export const S_PSQ = 8;
export const S_PHASE = 9;
export const S_GP = 10;
/**
 * 数値を配列に置くのは、32ビットのハッシュを普通の変数に入れると
 * ブラウザによっては小整数に収まらず、書くたびにメモリ確保が起きるため。
 */
export const st = new Int32Array(16);

/** 駒リスト: list[駒番号*16 + 番号] = マス */
export const list = new Uint8Array(24 * 16);
export const count = new Uint8Array(24);
const index = new Uint8Array(192);

/** list の中のキングの位置。白 224、黒 352 */
export const KING_SLOT = 224;

const MAX_GAME_PLY = 2048;
/** 1手につき16個。[手, 権利, ep, 半手数, ハッシュ×2, ポーンハッシュ×2, 位置点, 進行度, 取った駒の番号, 昇格ポーンの番号] */
export const undo = new Int32Array(MAX_GAME_PLY * 16);

/** 駒価値+位置表。evalParams から注入する（駒番号<<8 | マス） */
export const PSQ = new Int32Array(24 << 8);
const PHASE_OF = new Uint8Array([0, 0, 1, 1, 2, 4, 0]);

// ---------------------------------------------------------------- 手の符号化
// bit0-7 出発, 8-15 到着, 16-18 取る駒, 19-21 昇格, 22-23 特殊, 24-26 動く駒。27ビットに収める

export const F_EP = 1;
export const F_CASTLE = 2;
export const F_DOUBLE = 3;

export const fromOf = (m: number): number => m & 255;
export const toOf = (m: number): number => (m >> 8) & 255;
export const capOf = (m: number): number => (m >> 16) & 7;
export const promoOf = (m: number): number => (m >> 19) & 7;
export const flagOf = (m: number): number => (m >> 22) & 3;
export const typeOf = (m: number): number => (m >> 24) & 7;
/** 取る手または昇格 */
export const isTactical = (m: number): boolean => (m & 0x3f0000) !== 0;

export const MAX_PLY = 96;
/** 手の置き場。1手数につき256個 */
export const mv = new Int32Array((MAX_PLY + 8) * 256);

// ---------------------------------------------------------------- ハッシュ

const Z_LO = new Int32Array(24 << 8);
const Z_HI = new Int32Array(24 << 8);
const Z_EP = new Int32Array(32);
const Z_CASTLE = new Int32Array(32);
const Z_SIDE = new Int32Array(2);
{
  let x = 0x2f6b1a3d;
  const next = (): number => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return Math.imul(x, 0x9e3779b1) | 0;
  };
  for (let i = 0; i < Z_LO.length; i++) {
    Z_LO[i] = next();
    Z_HI[i] = next();
  }
  for (let i = 0; i < 32; i++) {
    Z_EP[i] = next();
    Z_CASTLE[i] = next();
  }
  Z_SIDE[0] = next();
  Z_SIDE[1] = next();
}

const CASTLE_WK = 1;
const CASTLE_WQ = 2;
const CASTLE_BK = 4;
const CASTLE_BQ = 8;
/** そのマスが動く・取られると残るキャスリング権 */
const CASTLE_KEEP = new Uint8Array(192).fill(15);
CASTLE_KEEP[SQ_OF[0]] = 15 & ~CASTLE_WQ;
CASTLE_KEEP[SQ_OF[4]] = 15 & ~(CASTLE_WK | CASTLE_WQ);
CASTLE_KEEP[SQ_OF[7]] = 15 & ~CASTLE_WK;
CASTLE_KEEP[SQ_OF[56]] = 15 & ~CASTLE_BQ;
CASTLE_KEEP[SQ_OF[60]] = 15 & ~(CASTLE_BK | CASTLE_BQ);
CASTLE_KEEP[SQ_OF[63]] = 15 & ~CASTLE_BK;

// ---------------------------------------------------------------- 局面の設定

function put(code: number, s: number): void {
  board[s] = code;
  const n = count[code]++;
  list[(code << 4) + n] = s;
  index[s] = n;
  const z = (code << 8) | s;
  st[S_LO] ^= Z_LO[z];
  st[S_HI] ^= Z_HI[z];
  st[S_PSQ] += PSQ[z];
  st[S_PHASE] += PHASE_OF[code & 7];
  if ((code & 7) === PAWN) {
    st[S_PLO] ^= Z_LO[z];
    st[S_PHI] ^= Z_HI[z];
  }
}

/** FENを読む。正しさは呼び出し側（rules.ts）で確かめてある前提 */
export function setFen(fen: string): void {
  const [placement, turn, castling, ep, half] = fen.split(' ');
  for (let i = 0; i < 64; i++) board[SQ_OF[i]] = 0;
  count.fill(0);
  st.fill(0);
  placement.split('/').forEach((row, r) => {
    let file = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') {
        file += Number(ch);
        continue;
      }
      const type = ' pnbrqk'.indexOf(ch.toLowerCase());
      put(type | (ch === ch.toLowerCase() ? 16 : 8), SQ_OF[(7 - r) * 8 + file]);
      file++;
    }
  });
  st[S_SIDE] = turn === 'b' ? BLACK : WHITE;
  if (st[S_SIDE] === BLACK) {
    st[S_LO] ^= Z_SIDE[0];
    st[S_HI] ^= Z_SIDE[1];
  }
  let rights = 0;
  if (castling.includes('K')) rights |= CASTLE_WK;
  if (castling.includes('Q')) rights |= CASTLE_WQ;
  if (castling.includes('k')) rights |= CASTLE_BK;
  if (castling.includes('q')) rights |= CASTLE_BQ;
  st[S_CASTLE] = rights;
  st[S_LO] ^= Z_CASTLE[rights << 1];
  st[S_HI] ^= Z_CASTLE[(rights << 1) | 1];
  if (ep && ep !== '-') {
    const s = SQ_OF[(ep.charCodeAt(1) - 49) * 8 + ep.charCodeAt(0) - 97];
    setEp(s, s + (st[S_SIDE] === WHITE ? -16 : 16), st[S_SIDE]);
  }
  st[S_HALF] = Number(half ?? 0);
}

/** 取れる相手ポーンがいるときだけ記録する。いないのに記録すると同じ局面が別物に見えてしまう */
function setEp(target: number, pushed: number, capturer: number): void {
  const pawn = PAWN | (W_BIT << capturer);
  if (board[pushed - 1] !== pawn && board[pushed + 1] !== pawn) return;
  st[S_EP] = target;
  st[S_LO] ^= Z_EP[(target & 15) << 1];
  st[S_HI] ^= Z_EP[((target & 15) << 1) | 1];
}

// ---------------------------------------------------------------- 指す・戻す

export function makeMove(m: number): void {
  const u = st[S_GP] << 4;
  const side = st[S_SIDE];
  const from = m & 255;
  const to = (m >> 8) & 255;
  const flag = (m >> 22) & 3;
  const promo = (m >> 19) & 7;
  const code = board[from];
  const castling = st[S_CASTLE];
  const ep = st[S_EP];
  let lo = st[S_LO];
  let hi = st[S_HI];
  let psq = st[S_PSQ];
  let half = st[S_HALF] + 1;
  undo[u] = m;
  undo[u + 1] = castling;
  undo[u + 2] = ep;
  undo[u + 3] = half - 1;
  undo[u + 4] = lo;
  undo[u + 5] = hi;
  undo[u + 6] = st[S_PLO];
  undo[u + 7] = st[S_PHI];
  undo[u + 8] = psq;
  undo[u + 9] = st[S_PHASE];

  if (ep !== 0) {
    lo ^= Z_EP[(ep & 15) << 1];
    hi ^= Z_EP[((ep & 15) << 1) | 1];
    st[S_EP] = 0;
  }

  if ((m & 0x70000) !== 0) {
    const at = flag === F_EP ? to + (side === WHITE ? -16 : 16) : to;
    const victim = board[at];
    const base = victim << 4;
    const n = --count[victim];
    const i = index[at];
    undo[u + 10] = i;
    if (i !== n) {
      const last = list[base + n];
      list[base + i] = last;
      index[last] = i;
    }
    board[at] = 0;
    const z = (victim << 8) | at;
    lo ^= Z_LO[z];
    hi ^= Z_HI[z];
    psq -= PSQ[z];
    if ((victim & 7) === PAWN) {
      st[S_PLO] ^= Z_LO[z];
      st[S_PHI] ^= Z_HI[z];
    } else {
      st[S_PHASE] -= PHASE_OF[victim & 7];
    }
    half = 0;
  }

  const i = index[from];
  const zf = (code << 8) | from;
  board[from] = 0;
  lo ^= Z_LO[zf];
  hi ^= Z_HI[zf];
  psq -= PSQ[zf];

  if (promo !== 0) {
    const base = code << 4;
    const n = --count[code];
    undo[u + 11] = i;
    if (i !== n) {
      const last = list[base + n];
      list[base + i] = last;
      index[last] = i;
    }
    st[S_PLO] ^= Z_LO[zf];
    st[S_PHI] ^= Z_HI[zf];
    const piece = promo | (code & 24);
    const k = count[piece]++;
    list[(piece << 4) + k] = to;
    index[to] = k;
    board[to] = piece;
    const zt = (piece << 8) | to;
    lo ^= Z_LO[zt];
    hi ^= Z_HI[zt];
    psq += PSQ[zt];
    st[S_PHASE] += PHASE_OF[promo];
    half = 0;
  } else {
    list[(code << 4) + i] = to;
    index[to] = i;
    board[to] = code;
    const zt = (code << 8) | to;
    lo ^= Z_LO[zt];
    hi ^= Z_HI[zt];
    psq += PSQ[zt];
    if ((code & 7) === PAWN) {
      st[S_PLO] ^= Z_LO[zf] ^ Z_LO[zt];
      st[S_PHI] ^= Z_HI[zf] ^ Z_HI[zt];
      half = 0;
      if (flag === F_DOUBLE) {
        const enemyPawn = PAWN | (16 >> side);
        if (board[to - 1] === enemyPawn || board[to + 1] === enemyPawn) {
          const target = (from + to) >> 1;
          st[S_EP] = target;
          lo ^= Z_EP[(target & 15) << 1];
          hi ^= Z_EP[((target & 15) << 1) | 1];
        }
      }
    } else if (flag === F_CASTLE) {
      const rookFrom = to > from ? to + 1 : to - 2;
      const rookTo = to > from ? to - 1 : to + 1;
      const rook = ROOK | (code & 24);
      const r = index[rookFrom];
      board[rookFrom] = 0;
      board[rookTo] = rook;
      list[(rook << 4) + r] = rookTo;
      index[rookTo] = r;
      const za = (rook << 8) | rookFrom;
      const zb = (rook << 8) | rookTo;
      lo ^= Z_LO[za] ^ Z_LO[zb];
      hi ^= Z_HI[za] ^ Z_HI[zb];
      psq += PSQ[zb] - PSQ[za];
    }
  }

  const rights = castling & CASTLE_KEEP[from] & CASTLE_KEEP[to];
  if (rights !== castling) {
    lo ^= Z_CASTLE[castling << 1] ^ Z_CASTLE[rights << 1];
    hi ^= Z_CASTLE[(castling << 1) | 1] ^ Z_CASTLE[(rights << 1) | 1];
    st[S_CASTLE] = rights;
  }
  st[S_LO] = lo ^ Z_SIDE[0];
  st[S_HI] = hi ^ Z_SIDE[1];
  st[S_PSQ] = psq;
  st[S_HALF] = half;
  st[S_SIDE] = side ^ 1;
  st[S_GP]++;
}

export function unmakeMove(): void {
  const gp = --st[S_GP];
  const u = gp << 4;
  const m = undo[u];
  const side = (st[S_SIDE] ^= 1);
  st[S_CASTLE] = undo[u + 1];
  st[S_EP] = undo[u + 2];
  st[S_HALF] = undo[u + 3];
  st[S_LO] = undo[u + 4];
  st[S_HI] = undo[u + 5];
  st[S_PLO] = undo[u + 6];
  st[S_PHI] = undo[u + 7];
  st[S_PSQ] = undo[u + 8];
  st[S_PHASE] = undo[u + 9];

  const from = m & 255;
  const to = (m >> 8) & 255;
  const flag = (m >> 22) & 3;

  if ((m & 0x380000) !== 0) {
    count[board[to]]--;
    board[to] = 0;
    putBack(PAWN | (W_BIT << side), from, undo[u + 11]);
  } else {
    const code = board[to];
    const i = index[to];
    board[to] = 0;
    board[from] = code;
    list[(code << 4) + i] = from;
    index[from] = i;
    if (flag === F_CASTLE) {
      const rookFrom = to > from ? to + 1 : to - 2;
      const rookTo = to > from ? to - 1 : to + 1;
      const rook = board[rookTo];
      const r = index[rookTo];
      board[rookTo] = 0;
      board[rookFrom] = rook;
      list[(rook << 4) + r] = rookFrom;
      index[rookFrom] = r;
    }
  }

  const cap = (m >> 16) & 7;
  if (cap !== 0) {
    putBack(cap | (16 >> side), flag === F_EP ? to + (side === WHITE ? -16 : 16) : to, undo[u + 10]);
  }
}

/** 取り除いた駒をリストの元の番号へ戻す。並び順まで戻すので、同じ局面では同じ順に手が並ぶ */
function putBack(code: number, s: number, i: number): void {
  const base = code << 4;
  const n = count[code]++;
  if (i !== n) {
    const moved = list[base + i];
    list[base + n] = moved;
    index[moved] = n;
  }
  list[base + i] = s;
  index[s] = i;
  board[s] = code;
}

/** 手番だけを渡す。半手数を0にして、前の局面との千日手判定を切る */
export function makeNull(): void {
  const u = st[S_GP] << 4;
  undo[u] = 0;
  undo[u + 1] = st[S_CASTLE];
  undo[u + 2] = st[S_EP];
  undo[u + 3] = st[S_HALF];
  undo[u + 4] = st[S_LO];
  undo[u + 5] = st[S_HI];
  const ep = st[S_EP];
  if (ep !== 0) {
    st[S_LO] ^= Z_EP[(ep & 15) << 1];
    st[S_HI] ^= Z_EP[((ep & 15) << 1) | 1];
    st[S_EP] = 0;
  }
  st[S_LO] ^= Z_SIDE[0];
  st[S_HI] ^= Z_SIDE[1];
  st[S_HALF] = 0;
  st[S_SIDE] ^= 1;
  st[S_GP]++;
}

export function unmakeNull(): void {
  const u = --st[S_GP] << 4;
  st[S_SIDE] ^= 1;
  st[S_EP] = undo[u + 2];
  st[S_HALF] = undo[u + 3];
  st[S_LO] = undo[u + 4];
  st[S_HI] = undo[u + 5];
}

// ---------------------------------------------------------------- 利き

/** 間の駒を見て、s から sq まで一直線に通っているか */
function clearLine(sq: number, s: number): boolean {
  const d = STEP[s - sq + 128];
  let t = sq + d;
  while (t !== s) {
    if (board[t] !== 0) return false;
    t += d;
  }
  return true;
}

export function isAttacked(sq: number, by: number): boolean {
  if (by === WHITE) {
    if (board[sq - 15] === (PAWN | 8) || board[sq - 17] === (PAWN | 8)) return true;
  } else if (board[sq + 15] === (PAWN | 16) || board[sq + 17] === (PAWN | 16)) return true;
  const bit = W_BIT << by;
  let code = KNIGHT | bit;
  for (let i = (code << 4) + count[code] - 1; i >= code << 4; i--) {
    if ((ATT[list[i] - sq + 128] & BIT_N) !== 0) return true;
  }
  if ((ATT[list[KING_SLOT + (by << 7)] - sq + 128] & BIT_K) !== 0) return true;
  code = BISHOP | bit;
  for (let i = (code << 4) + count[code] - 1; i >= code << 4; i--) {
    if ((ATT[list[i] - sq + 128] & BIT_B) !== 0 && clearLine(sq, list[i])) return true;
  }
  code = ROOK | bit;
  for (let i = (code << 4) + count[code] - 1; i >= code << 4; i--) {
    if ((ATT[list[i] - sq + 128] & BIT_R) !== 0 && clearLine(sq, list[i])) return true;
  }
  code = QUEEN | bit;
  for (let i = (code << 4) + count[code] - 1; i >= code << 4; i--) {
    if ((ATT[list[i] - sq + 128] & BIT_Q) !== 0 && clearLine(sq, list[i])) return true;
  }
  return false;
}

export const kingOf = (side: number): number => list[KING_SLOT + (side << 7)];

export function inCheckNow(): boolean {
  const side = st[S_SIDE];
  return isAttacked(list[KING_SLOT + (side << 7)], side ^ 1);
}

export const DOUBLE_CHECK = 255;
/** 手番側のキングへの王手。0 なし、255 両王手、それ以外は王手している駒のマス */
export function checkers(): number {
  const side = st[S_SIDE];
  const k = list[KING_SLOT + (side << 7)];
  const bit = 16 >> side;
  let found = 0;
  for (let type = PAWN; type < KING; type++) {
    const code = type | bit;
    const base = code << 4;
    for (let i = base + count[code] - 1; i >= base; i--) {
      const s = list[i];
      if ((ATT[k - s + 128] & ATT_BIT[code]) === 0) continue;
      if (type >= BISHOP && !clearLine(k, s)) continue;
      if (found !== 0) return DOUBLE_CHECK;
      found = s;
    }
  }
  return found;
}

// ---------------------------------------------------------------- 手の生成（疑似合法）

/** 取る手と昇格。mv[n] から書き、次の空き番号を返す */
export function genCaptures(n: number): number {
  const side = st[S_SIDE];
  const own = W_BIT << side;
  const foe = 16 >> side;
  const forward = side === WHITE ? 16 : -16;
  const lastButOne = side === WHITE ? 8 : 3;

  let code = PAWN | own;
  let base = code << 4;
  for (let i = base + count[code] - 1; i >= base; i--) {
    const from = list[i];
    const m = from | (PAWN << 24);
    if (from >> 4 === lastButOne) {
      const one = from + forward;
      if (board[one] === 0) n = addPromotions(n, m | (one << 8));
      let x = board[one - 1];
      if ((x & foe) !== 0) n = addPromotions(n, m | ((one - 1) << 8) | ((x & 7) << 16));
      x = board[one + 1];
      if ((x & foe) !== 0) n = addPromotions(n, m | ((one + 1) << 8) | ((x & 7) << 16));
    } else {
      const a = from + forward - 1;
      const b = a + 2;
      let x = board[a];
      if ((x & foe) !== 0) mv[n++] = m | (a << 8) | ((x & 7) << 16);
      x = board[b];
      if ((x & foe) !== 0) mv[n++] = m | (b << 8) | ((x & 7) << 16);
    }
  }
  const ep = st[S_EP];
  if (ep !== 0) {
    const a = ep - forward - 1;
    const b = a + 2;
    if (board[a] === code) mv[n++] = a | (ep << 8) | (PAWN << 16) | (F_EP << 22) | (PAWN << 24);
    if (board[b] === code) mv[n++] = b | (ep << 8) | (PAWN << 16) | (F_EP << 22) | (PAWN << 24);
  }

  code = KNIGHT | own;
  base = code << 4;
  for (let i = base + count[code] - 1; i >= base; i--) {
    const from = list[i];
    for (let d = 0; d < 8; d++) {
      const to = from + KNIGHT_DIRS[d];
      const x = board[to];
      if ((x & foe) !== 0) mv[n++] = from | (to << 8) | ((x & 7) << 16) | (KNIGHT << 24);
    }
  }
  for (let type = BISHOP; type <= QUEEN; type++) {
    code = type | own;
    base = code << 4;
    const first = type === BISHOP ? 4 : 0;
    const last = type === ROOK ? 4 : 8;
    for (let i = base + count[code] - 1; i >= base; i--) {
      const from = list[i];
      for (let d = first; d < last; d++) {
        const step = DIRS[d];
        let to = from + step;
        while (board[to] === 0) to += step;
        const x = board[to];
        if ((x & foe) !== 0) mv[n++] = from | (to << 8) | ((x & 7) << 16) | (type << 24);
      }
    }
  }
  const k = list[KING_SLOT + (side << 7)];
  for (let d = 0; d < 8; d++) {
    const to = k + DIRS[d];
    const x = board[to];
    if ((x & foe) !== 0) mv[n++] = k | (to << 8) | ((x & 7) << 16) | (KING << 24);
  }
  return n;
}

function addPromotions(n: number, m: number): number {
  mv[n] = m | (QUEEN << 19);
  mv[n + 1] = m | (KNIGHT << 19);
  mv[n + 2] = m | (ROOK << 19);
  mv[n + 3] = m | (BISHOP << 19);
  return n + 4;
}

/** 取らない手（昇格を除く） */
export function genQuiets(n: number): number {
  const side = st[S_SIDE];
  const own = W_BIT << side;
  const forward = side === WHITE ? 16 : -16;
  const lastButOne = side === WHITE ? 8 : 3;
  const home = side === WHITE ? 3 : 8;

  if ((st[S_CASTLE] & (side === WHITE ? CASTLE_WK | CASTLE_WQ : CASTLE_BK | CASTLE_BQ)) !== 0) {
    const k = list[KING_SLOT + (side << 7)];
    if (canCastle(k, k + 2)) mv[n++] = k | ((k + 2) << 8) | (F_CASTLE << 22) | (KING << 24);
    if (canCastle(k, k - 2)) mv[n++] = k | ((k - 2) << 8) | (F_CASTLE << 22) | (KING << 24);
  }

  let code = KNIGHT | own;
  let base = code << 4;
  for (let i = base + count[code] - 1; i >= base; i--) {
    const from = list[i];
    for (let d = 0; d < 8; d++) {
      const to = from + KNIGHT_DIRS[d];
      if (board[to] === 0) mv[n++] = from | (to << 8) | (KNIGHT << 24);
    }
  }
  for (let type = BISHOP; type <= QUEEN; type++) {
    code = type | own;
    base = code << 4;
    const first = type === BISHOP ? 4 : 0;
    const last = type === ROOK ? 4 : 8;
    for (let i = base + count[code] - 1; i >= base; i--) {
      const from = list[i];
      for (let d = first; d < last; d++) {
        const step = DIRS[d];
        for (let to = from + step; board[to] === 0; to += step) mv[n++] = from | (to << 8) | (type << 24);
      }
    }
  }
  const k = list[KING_SLOT + (side << 7)];
  for (let d = 0; d < 8; d++) {
    const to = k + DIRS[d];
    if (board[to] === 0) mv[n++] = k | (to << 8) | (KING << 24);
  }

  code = PAWN | own;
  base = code << 4;
  for (let i = base + count[code] - 1; i >= base; i--) {
    const from = list[i];
    const row = from >> 4;
    const one = from + forward;
    if (board[one] !== 0 || row === lastButOne) continue;
    mv[n++] = from | (one << 8) | (PAWN << 24);
    if (row === home && board[one + forward] === 0) {
      mv[n++] = from | ((one + forward) << 8) | (F_DOUBLE << 22) | (PAWN << 24);
    }
  }
  return n;
}

/** 権利・間のマス・通過点と到着点の利きまで確かめる。だから生成されたキャスリングは必ず合法 */
function canCastle(k: number, to: number): boolean {
  const side = st[S_SIDE];
  const short = to > k;
  const right = side === WHITE ? (short ? CASTLE_WK : CASTLE_WQ) : short ? CASTLE_BK : CASTLE_BQ;
  if ((st[S_CASTLE] & right) === 0) return false;
  const step = short ? 1 : -1;
  if (board[k + step] !== 0 || board[to] !== 0 || (!short && board[to - 1] !== 0)) return false;
  const foe = side ^ 1;
  return !isAttacked(k, foe) && !isAttacked(k + step, foe) && !isAttacked(to, foe);
}

/**
 * 置換表やキラーから持ってきた手が、いまの局面で動かせる形か。
 * 手そのものは必ずどこかの局面で生成されたものなので、局面に依存する条件だけを見る。
 */
export function isPseudoLegal(m: number): boolean {
  const side = st[S_SIDE];
  const from = m & 255;
  const to = (m >> 8) & 255;
  const type = (m >> 24) & 7;
  const flag = (m >> 22) & 3;
  const cap = (m >> 16) & 7;
  const code = type | (W_BIT << side);
  if (board[from] !== code) return false;
  if (flag === F_EP) return st[S_EP] === to && (ATT[to - from + 128] & ATT_BIT[code]) !== 0;
  if (board[to] !== (cap === 0 ? 0 : cap | (16 >> side))) return false;
  if (type === PAWN) {
    // 別の色の手番で作られた手は向きが合わない
    if (cap !== 0) return (ATT[to - from + 128] & ATT_BIT[code]) !== 0;
    const forward = side === WHITE ? 16 : -16;
    if (flag === F_DOUBLE) return to - from === 2 * forward && board[from + forward] === 0;
    return to - from === forward;
  }
  if (flag === F_CASTLE) return canCastle(from, to);
  if ((ATT[to - from + 128] & ATT_BIT[code]) === 0) return false;
  return type === KNIGHT || type === KING || clearLine(to, from);
}

/** 疑似合法手が、自分のキングを取られる手でないか。ck には checkers() の値を渡す */
export function isLegal(m: number, ck: number): boolean {
  const side = st[S_SIDE];
  const from = m & 255;
  const to = (m >> 8) & 255;
  const flag = (m >> 22) & 3;
  const k = list[KING_SLOT + (side << 7)];
  if (from === k) {
    if (flag === F_CASTLE) return true;
    // キングをどけて調べないと、王手の直線上を真後ろへ逃げる手を見逃す
    board[k] = 0;
    const bad = isAttacked(to, side ^ 1);
    board[k] = KING | (W_BIT << side);
    return !bad;
  }
  if (flag === F_EP) {
    const at = to + (side === WHITE ? -16 : 16);
    const pawn = board[from];
    const victim = board[at];
    board[from] = 0;
    board[at] = 0;
    board[to] = pawn;
    const bad = isAttacked(k, side ^ 1);
    board[from] = pawn;
    board[at] = victim;
    board[to] = 0;
    return !bad;
  }
  if (ck !== 0) {
    if (ck === DOUBLE_CHECK) return false;
    if (to !== ck) {
      const line = STEP[ck - k + 128];
      if (line === 0 || STEP[to - k + 128] !== line) return false;
      if (line > 0 ? to > ck : to < ck) return false;
    }
  }
  const d = STEP[from - k + 128];
  if (d === 0 || STEP[to - k + 128] === d) return true;
  let s = k + d;
  while (board[s] === 0) s += d;
  if (s !== from) return true;
  s += d;
  while (board[s] === 0) s += d;
  const x = board[s];
  return (x & (16 >> side)) === 0 || (x & 7) < BISHOP || (ATT[k - s + 128] & ATT_BIT[x]) === 0;
}

/** 指す前に、王手になる手かを調べる。枝刈りで王手を捨てないために使う */
export function givesCheck(m: number): boolean {
  const side = st[S_SIDE];
  const from = m & 255;
  const to = (m >> 8) & 255;
  const flag = (m >> 22) & 3;
  if (flag === F_EP || flag === F_CASTLE) {
    makeMove(m);
    const check = isAttacked(list[KING_SLOT + ((side ^ 1) << 7)], side);
    unmakeMove();
    return check;
  }
  const own = W_BIT << side;
  const k = list[KING_SLOT + ((side ^ 1) << 7)];
  const promo = (m >> 19) & 7;
  const type = promo !== 0 ? promo : (m >> 24) & 7;
  if ((ATT[k - to + 128] & ATT_BIT[type | own]) !== 0) {
    if (type < BISHOP || type === KING) return true;
    const d = STEP[k - to + 128];
    let s = to + d;
    while (s !== k && (board[s] === 0 || s === from)) s += d;
    if (s === k) return true;
  }
  // 動いた駒の後ろから利きが通る場合（開き王手）
  const d = STEP[from - k + 128];
  if (d === 0 || STEP[to - k + 128] === d) return false;
  let s = k + d;
  while (board[s] === 0) s += d;
  if (s !== from) return false;
  s += d;
  while (board[s] === 0) s += d;
  const x = board[s];
  return (x & own) !== 0 && (x & 7) >= BISHOP && (x & 7) !== KING && (ATT[k - s + 128] & ATT_BIT[x]) !== 0;
}

// ---------------------------------------------------------------- 取り合いの損得(SEE)

/** 取り合いを数えるときの駒の値段 */
export const SEE_VALUE = new Int32Array([0, 100, 325, 335, 500, 975, 20000]);
const gain = new Int32Array(40);
const frontSq = new Uint8Array(8);
const frontCode = new Uint8Array(8);

function advanceFront(d: number, after: number, target: number): void {
  const step = DIRS[d];
  let s = after + step;
  while (board[s] === 0) s += step;
  const x = board[s];
  frontSq[d] = s;
  frontCode[d] = x !== EDGE && (ATT[target - s + 128] & ATT_BIT[x]) !== 0 ? x : 0;
}

/** その手から始まる、行き先のマスでの取り合いの損得。互いに損な取り返しはしない前提 */
export function see(m: number): number {
  const from = m & 255;
  const to = (m >> 8) & 255;
  const flag = (m >> 22) & 3;
  if (flag === F_CASTLE) return 0;
  let side = st[S_SIDE];
  const promo = (m >> 19) & 7;
  let onSquare = promo !== 0 ? promo : (m >> 24) & 7;
  gain[0] = SEE_VALUE[(m >> 16) & 7] + (promo !== 0 ? SEE_VALUE[promo] - SEE_VALUE[PAWN] : 0);

  // 動いた駒の後ろに隠れていた駒も取り合いに加わるので、出発点は空けて調べる
  const mover = board[from];
  board[from] = 0;
  const at = flag === F_EP ? to + (side === WHITE ? -16 : 16) : 0;
  const victim = at !== 0 ? board[at] : 0;
  if (at !== 0) board[at] = 0;

  for (let d = 0; d < 8; d++) advanceFront(d, to, to);
  let whiteKnights = 0;
  let blackKnights = 0;
  for (let i = ((KNIGHT | 8) << 4) + count[KNIGHT | 8] - 1; i >= (KNIGHT | 8) << 4; i--) {
    if (list[i] !== from && (ATT[list[i] - to + 128] & BIT_N) !== 0) whiteKnights++;
  }
  for (let i = ((KNIGHT | 16) << 4) + count[KNIGHT | 16] - 1; i >= (KNIGHT | 16) << 4; i--) {
    if (list[i] !== from && (ATT[list[i] - to + 128] & BIT_N) !== 0) blackKnights++;
  }

  let depth = 0;
  side ^= 1;
  for (;;) {
    const own = W_BIT << side;
    let best = 7;
    let bestDir = -1;
    let rivals = side === WHITE ? blackKnights : whiteKnights;
    for (let d = 0; d < 8; d++) {
      const x = frontCode[d];
      if (x === 0) continue;
      if ((x & own) === 0) rivals++;
      else if ((x & 7) < best) {
        best = x & 7;
        bestDir = d;
      }
    }
    const knights = side === WHITE ? whiteKnights : blackKnights;
    if (knights > 0 && best > KNIGHT) {
      best = KNIGHT;
      bestDir = -1;
    }
    if (best === 7) break;
    // キングは、相手の利きが残っているマスには取り返しに行けない
    if (best === KING && rivals > 0) break;
    depth++;
    gain[depth] = SEE_VALUE[onSquare] - gain[depth - 1];
    // 取り返しても「やめておく」より良くならないなら、ここで終わる（この打ち切りは答えを変えない）
    if (gain[depth] <= -gain[depth - 1]) {
      depth--;
      break;
    }
    onSquare = best;
    if (bestDir >= 0) advanceFront(bestDir, frontSq[bestDir], to);
    else if (side === WHITE) whiteKnights--;
    else blackKnights--;
    side ^= 1;
  }
  while (depth > 0) {
    if (gain[depth] > -gain[depth - 1]) gain[depth - 1] = -gain[depth];
    depth--;
  }

  board[from] = mover;
  if (at !== 0) board[at] = victim;
  return gain[0];
}

/** 取り合いの損得が threshold 以上か。多くは最初の比較だけで決まる */
export function seeAtLeast(m: number, threshold: number): boolean {
  const promo = (m >> 19) & 7;
  const won = SEE_VALUE[(m >> 16) & 7] + (promo !== 0 ? SEE_VALUE[promo] - SEE_VALUE[PAWN] : 0);
  if (won < threshold) return false;
  if (won - SEE_VALUE[promo !== 0 ? promo : (m >> 24) & 7] >= threshold) return true;
  return see(m) >= threshold;
}

// ---------------------------------------------------------------- 変換と補助

/** 合法手をすべて配列で返す。探索の外（根や分析）で使う */
export function legalMoves(): number[] {
  const base = MAX_PLY * 256;
  const ck = checkers();
  const out: number[] = [];
  const end = genQuiets(genCaptures(base));
  for (let i = base; i < end; i++) if (isLegal(mv[i], ck)) out.push(mv[i]);
  return out;
}

const FILE_NAMES = 'abcdefgh';
const nameOf = (s: number): string => FILE_NAMES[(s & 15) - 4] + String((s >> 4) - 1);

export function toUci(m: number): string {
  return nameOf(m & 255) + nameOf((m >> 8) & 255) + ' nbrq'.charAt(Math.max(0, promoOf(m) - 1)).trim();
}

/** いまの局面の合法手から探す。なければ 0 */
export function fromUci(uci: string): number {
  return legalMoves().find((m) => toUci(m) === uci) ?? 0;
}

/** 初期局面から手順を進める。千日手の判定に過去の局面が要るため、FENではなく手順で受け取る */
export function loadLine(startFen: string, uciMoves: readonly string[]): void {
  setFen(startFen);
  if (uciMoves.length > MAX_GAME_PLY - MAX_PLY * 2) throw new Error('手順が長すぎます');
  uciMoves.forEach((uci, ply) => {
    const m = fromUci(uci);
    if (m === 0) throw new Error(`${ply}手目(0始まり)の ${uci} は指せません`);
    makeMove(m);
  });
}

/** いまの局面が何回目か（今回を含む） */
export function repetitions(): number {
  const gp = st[S_GP];
  const lo = st[S_LO];
  const hi = st[S_HI];
  let seen = 1;
  for (let i = gp - 2; i >= 0 && i >= gp - st[S_HALF]; i -= 2) {
    if (undo[(i << 4) + 4] === lo && undo[(i << 4) + 5] === hi) seen++;
  }
  return seen;
}

/** 検証用 */
export function perftFast(depth: number, ply = 0): number {
  const base = ply * 256;
  const ck = checkers();
  const end = genQuiets(genCaptures(base));
  let nodes = 0;
  for (let i = base; i < end; i++) {
    const m = mv[i];
    if (!isLegal(m, ck)) continue;
    if (depth <= 1) {
      nodes++;
      continue;
    }
    makeMove(m);
    nodes += perftFast(depth - 1, ply + 1);
    unmakeMove();
  }
  return nodes;
}
