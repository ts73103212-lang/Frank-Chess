// 局面の評価。白から見た点を [中盤, 終盤] の2本立てで積み、駒の減り具合で混ぜる。
// 数値は evalParams.ts にある。自前の自己対局から調整したもので、他のエンジンの表は使っていない。

import {
  BISHOP,
  BLACK,
  DIRS,
  KING,
  KING_SLOT,
  KNIGHT,
  KNIGHT_DIRS,
  PAWN,
  PSQ,
  QUEEN,
  ROOK,
  STEP,
  S_HALF,
  S_PHASE,
  S_PHI,
  S_PLO,
  S_PSQ,
  S_SIDE,
  SQ64,
  WHITE,
  board,
  count,
  list,
  st,
} from './board';
import { RAW } from './evalParams';
import { kpkWins } from './kpk';

/** 中盤点と終盤点を1つの整数に詰める。足し引きが1回で済む */
const pack = (mg: number, eg: number): number => (mg << 16) + eg;
export const unpackMg = (s: number): number => (s + 0x8000) >> 16;
export const unpackEg = (s: number): number => (s << 16) >> 16;

const table = (rows: readonly (readonly [number, number])[]): Int32Array =>
  Int32Array.from(rows, ([mg, eg]) => pack(mg, eg));

/** 調整用に、名前で引ける形で公開する（tools/chess/tune.mjs が書き換える） */
export const TABLES = {
  value: table(RAW.value),
  pawnPst: table(RAW.pawnPst),
  knightPst: table(RAW.knightPst),
  bishopPst: table(RAW.bishopPst),
  rookPst: table(RAW.rookPst),
  queenPst: table(RAW.queenPst),
  kingPst: table(RAW.kingPst),
  knightMobility: table(RAW.knightMobility),
  bishopMobility: table(RAW.bishopMobility),
  rookMobility: table(RAW.rookMobility),
  queenMobility: table(RAW.queenMobility),
  pawn: table(RAW.pawn),
  supported: table(RAW.supported),
  phalanx: table(RAW.phalanx),
  passed: table(RAW.passed),
  passedFree: table(RAW.passedFree),
  passedSafe: table(RAW.passedSafe),
  passedOwnKing: table(RAW.passedOwnKing),
  passedFoeKing: table(RAW.passedFoeKing),
  piece: table(RAW.piece),
  threatPawn: table(RAW.threatPawn),
  threatMinor: table(RAW.threatMinor),
  threatRook: table(RAW.threatRook),
  hanging: table(RAW.hanging),
  shield: table(RAW.shield),
  storm: table(RAW.storm),
};
/** キングの危険度。点ではなく「危険の単位」で、最後に2乗して点へ直す */
export const DANGER = Int32Array.from(RAW.danger);

const {
  knightMobility: MOB_N,
  bishopMobility: MOB_B,
  rookMobility: MOB_R,
  queenMobility: MOB_Q,
  pawn: PAWN_T,
  supported: SUPPORTED,
  phalanx: PHALANX,
  passed: PASSED,
  passedFree: PASSED_FREE,
  passedSafe: PASSED_SAFE,
  passedOwnKing: PASSED_OWN_KING,
  passedFoeKing: PASSED_FOE_KING,
  piece: PIECE_T,
  threatPawn: THREAT_PAWN,
  threatMinor: THREAT_MINOR,
  threatRook: THREAT_ROOK,
  hanging: HANGING,
  shield: SHIELD,
  storm: STORM,
} = TABLES;

// PAWN_T の並び
const P_ISOLATED = 0;
const P_ISOLATED_OPEN = 1;
const P_BACKWARD = 2;
const P_BACKWARD_OPEN = 3;
const P_DOUBLED = 4;
// PIECE_T の並び
const T_BISHOP_PAIR = 0;
const T_BAD_BISHOP = 1;
const T_ROOK_OPEN = 2;
const T_ROOK_HALF = 3;
const T_ROOK_SEVENTH = 4;
const T_ROOK_BEHIND = 5;
const T_KNIGHT_OUTPOST = 6;
const T_BISHOP_OUTPOST = 7;
const T_TEMPO = 8;
const T_PASSED_PROTECTED = 9;
// DANGER の並び
const D_KNIGHT = 0;
const D_BISHOP = 1;
const D_ROOK = 2;
const D_QUEEN = 3;
const D_HIT = 4;
const D_WEAK = 5;
const D_CHECK_N = 6;
const D_CHECK_B = 7;
const D_CHECK_R = 8;
const D_CHECK_Q = 9;
const D_NO_QUEEN = 10;
const D_BASE = 11;

/** 駒価値と位置表を盤へ渡す。値を変えたら呼び直す */
export function installPsq(): void {
  const pst = [
    TABLES.pawnPst, TABLES.knightPst, TABLES.bishopPst, TABLES.rookPst, TABLES.queenPst, TABLES.kingPst,
  ];
  for (let type = PAWN; type <= KING; type++) {
    for (let i = 0; i < 64; i++) {
      const s = (((i >> 3) + 2) << 4) | ((i & 7) + 4);
      const mirrored = (((7 - (i >> 3)) + 2) << 4) | ((i & 7) + 4);
      const v = TABLES.value[type] + pst[type - 1][i];
      PSQ[((type | 8) << 8) | s] = v;
      PSQ[((type | 16) << 8) | mirrored] = -v;
    }
  }
  pawnTab.fill(0);
}

/** マスの差 → キングの歩数 */
const DIST = new Uint8Array(256);
for (let a = 0; a < 64; a++) {
  for (let b = 0; b < 64; b++) {
    const diff = ((a >> 3) - (b >> 3)) * 16 + (a & 7) - (b & 7);
    DIST[diff + 128] = Math.max(Math.abs((a >> 3) - (b >> 3)), Math.abs((a & 7) - (b & 7)));
  }
}

// 利きの地図。白が先、黒が +192。1 ポーン, 2 ナイト, 4 ビショップ, 8 ルーク, 16 クイーン, 32 キング, 64 二重以上
const att = new Uint8Array(384);
const att32 = new Int32Array(att.buffer);
const BLACK_OFF = 192;

// ポーンの形はめったに変わらないので覚えておく。
// [鍵, 点, 白の通過ポーン, 黒の通過ポーン, 白min, 白max, 黒min, 黒max, 白の色別数, 黒の色別数]
// 段は「自分側から数えて何段目か(2..7)」を列ごとに4ビットで持つ。0 はなし
const PAWN_ENTRIES = 4096;
const pawnTab = new Int32Array(PAWN_ENTRIES * 16);
const E_SCORE = 1;
const E_PASSED = 2;
const E_MIN = 4;
const E_COLOR = 8;
const minRank = new Int32Array(20);
const maxRank = new Int32Array(20);

const nibble = (packed: number, file: number): number => (packed >>> (file << 2)) & 15;

function pawnEntry(): number {
  const hi = st[S_PHI];
  const e = (st[S_PLO] & (PAWN_ENTRIES - 1)) << 4;
  // 鍵0は空の記録と区別できないので、必ず計算し直す
  if (pawnTab[e] === hi && hi !== 0) return e;
  pawnTab[e] = hi;
  minRank.fill(0);
  maxRank.fill(0);
  for (let side = 0; side < 2; side++) {
    const code = PAWN | (8 << side);
    const base = code << 4;
    const g = side * 10 + 1;
    let colors = 0;
    for (let i = base + count[code] - 1; i >= base; i--) {
      const s = list[i];
      const f = g + (s & 15) - 4;
      const n = side === WHITE ? (s >> 4) - 1 : 10 - (s >> 4);
      if (minRank[f] === 0 || n < minRank[f]) minRank[f] = n;
      if (n > maxRank[f]) maxRank[f] = n;
      colors += ((s >> 4) + s) & 1 ? 1 : 16;
    }
    pawnTab[e + E_COLOR + side] = colors;
    let lo = 0;
    let hiPack = 0;
    for (let f = 7; f >= 0; f--) {
      lo = (lo << 4) | minRank[g + f];
      hiPack = (hiPack << 4) | maxRank[g + f];
    }
    pawnTab[e + E_MIN + side * 2] = lo;
    pawnTab[e + E_MIN + side * 2 + 1] = hiPack;
  }
  pawnTab[e + E_SCORE] = pawnSide(e, WHITE) - pawnSide(e, BLACK);
  return e;
}

function pawnSide(e: number, side: number): number {
  const code = PAWN | (8 << side);
  const foePawn = PAWN | (16 >> side);
  const base = code << 4;
  const forward = side === WHITE ? 16 : -16;
  const own = side * 10 + 1;
  const foe = 11 - side * 10;
  let score = 0;
  let passed = 0;
  for (let i = base + count[code] - 1; i >= base; i--) {
    const s = list[i];
    const f = (s & 15) - 4;
    const n = side === WHITE ? (s >> 4) - 1 : 10 - (s >> 4);
    const supported = board[s - forward - 1] === code || board[s - forward + 1] === code;
    const phalanx = board[s - 1] === code || board[s + 1] === code;
    // 相手ポーンの段は相手側から数えているので 9 から引いてこちらの段に直す
    const foeSame = minRank[foe + f];
    const open = foeSame === 0 || 9 - foeSame <= n;
    if (supported) score += SUPPORTED[n];
    if (phalanx) score += PHALANX[n];
    if (maxRank[own + f] !== n) score += PAWN_T[P_DOUBLED];
    if (minRank[own + f - 1] === 0 && minRank[own + f + 1] === 0) {
      score += PAWN_T[open ? P_ISOLATED_OPEN : P_ISOLATED];
    } else if (!supported && !phalanx) {
      const left = minRank[own + f - 1];
      const right = minRank[own + f + 1];
      const stop = s + forward;
      if (
        (left === 0 || left > n) &&
        (right === 0 || right > n) &&
        (board[stop + forward - 1] === foePawn || board[stop + forward + 1] === foePawn)
      ) {
        score += PAWN_T[open ? P_BACKWARD_OPEN : P_BACKWARD];
      }
    }
    if (open && maxRank[own + f] === n) {
      const left = minRank[foe + f - 1];
      const right = minRank[foe + f + 1];
      if ((left === 0 || 9 - left <= n) && (right === 0 || 9 - right <= n)) {
        score += PASSED[n];
        if (supported) score += PIECE_T[T_PASSED_PROTECTED];
        passed |= n << (f << 2);
      }
    }
  }
  pawnTab[e + E_PASSED + side] = passed;
  return score;
}

/** 駒の働き。動けるマスの数、拠点、開いた列。ついでに利きの地図を作る */
function pieces(e: number, side: number): number {
  const own = 8 << side;
  const oo = side === WHITE ? 0 : BLACK_OFF;
  const fo = BLACK_OFF - oo;
  const minOwn = pawnTab[e + E_MIN + side * 2];
  const minFoe = pawnTab[e + E_MIN + 2 - side * 2];
  let score = 0;

  let code = KNIGHT | own;
  let base = code << 4;
  for (let i = base + count[code] - 1; i >= base; i--) {
    const s = list[i];
    let mobility = 0;
    for (let d = 0; d < 8; d++) {
      const t = s + KNIGHT_DIRS[d];
      const x = board[t];
      if (x === 32) continue;
      const a = att[oo + t];
      att[oo + t] = a === 0 ? 2 : a | 66;
      if ((x & own) === 0 && (att[fo + t] & 1) === 0) mobility++;
    }
    score += MOB_N[mobility];
    if (isOutpost(s, side, oo, minFoe)) score += PIECE_T[T_KNIGHT_OUTPOST];
  }

  code = BISHOP | own;
  base = code << 4;
  if (count[code] > 1) score += PIECE_T[T_BISHOP_PAIR];
  for (let i = base + count[code] - 1; i >= base; i--) {
    const s = list[i];
    let mobility = 0;
    for (let d = 4; d < 8; d++) {
      const step = DIRS[d];
      let t = s + step;
      let x = board[t];
      while (x !== 32) {
        const a = att[oo + t];
        att[oo + t] = a === 0 ? 4 : a | 68;
        if ((x & own) === 0 && (att[fo + t] & 1) === 0) mobility++;
        if (x !== 0) break;
        t += step;
        x = board[t];
      }
    }
    score += MOB_B[mobility];
    const colors = pawnTab[e + E_COLOR + side];
    score += PIECE_T[T_BAD_BISHOP] * (((s >> 4) + s) & 1 ? colors & 15 : colors >> 4);
    if (isOutpost(s, side, oo, minFoe)) score += PIECE_T[T_BISHOP_OUTPOST];
  }

  code = ROOK | own;
  base = code << 4;
  for (let i = base + count[code] - 1; i >= base; i--) {
    const s = list[i];
    let mobility = 0;
    for (let d = 0; d < 4; d++) {
      const step = DIRS[d];
      let t = s + step;
      let x = board[t];
      while (x !== 32) {
        const a = att[oo + t];
        att[oo + t] = a === 0 ? 8 : a | 72;
        if ((x & own) === 0 && (att[fo + t] & 1) === 0) mobility++;
        if (x !== 0) break;
        t += step;
        x = board[t];
      }
    }
    score += MOB_R[mobility];
    const f = (s & 15) - 4;
    if (nibble(minOwn, f) === 0) score += PIECE_T[nibble(minFoe, f) === 0 ? T_ROOK_OPEN : T_ROOK_HALF];
    if (s >> 4 === (side === WHITE ? 8 : 3)) {
      const foeKing = list[KING_SLOT + ((side ^ 1) << 7)];
      if (foeKing >> 4 === (side === WHITE ? 9 : 2)) score += PIECE_T[T_ROOK_SEVENTH];
    }
  }

  code = QUEEN | own;
  base = code << 4;
  for (let i = base + count[code] - 1; i >= base; i--) {
    const s = list[i];
    let mobility = 0;
    for (let d = 0; d < 8; d++) {
      const step = DIRS[d];
      let t = s + step;
      let x = board[t];
      while (x !== 32) {
        const a = att[oo + t];
        att[oo + t] = a === 0 ? 16 : a | 80;
        if ((x & own) === 0 && (att[fo + t] & 1) === 0) mobility++;
        if (x !== 0) break;
        t += step;
        x = board[t];
      }
    }
    score += MOB_Q[mobility];
  }
  return score;
}

/** 味方ポーンに支えられ、相手ポーンにはもう追い払われないマスか */
function isOutpost(s: number, side: number, oo: number, minFoe: number): boolean {
  const n = side === WHITE ? (s >> 4) - 1 : 10 - (s >> 4);
  if (n < 4 || n > 6 || (att[oo + s] & 1) === 0) return false;
  const f = (s & 15) - 4;
  const left = f > 0 ? nibble(minFoe, f - 1) : 0;
  const right = f < 7 ? nibble(minFoe, f + 1) : 0;
  return (left === 0 || 9 - left <= n) && (right === 0 || 9 - right <= n);
}

/** side が相手の駒にかけている圧力 */
function threats(side: number): number {
  const oo = side === WHITE ? 0 : BLACK_OFF;
  const fo = BLACK_OFF - oo;
  const foe = 16 >> side;
  let score = 0;
  let code = PAWN | foe;
  let base = code << 4;
  for (let i = base + count[code] - 1; i >= base; i--) {
    const s = list[i];
    if (att[oo + s] !== 0 && att[fo + s] === 0) score += HANGING[PAWN];
  }
  for (let type = KNIGHT; type <= QUEEN; type++) {
    code = type | foe;
    base = code << 4;
    for (let i = base + count[code] - 1; i >= base; i--) {
      const s = list[i];
      const a = att[oo + s];
      if (a === 0) continue;
      if ((a & 1) !== 0) score += THREAT_PAWN[type];
      else if ((a & 6) !== 0) score += THREAT_MINOR[type];
      else if ((a & 8) !== 0) score += THREAT_ROOK[type];
      if (att[fo + s] === 0) score += HANGING[type];
    }
  }
  return score;
}

/** キングのまわりのマス。前方2段目まで含める。白11個、黒11個 */
const RING = new Int8Array([
  16, -16, 1, -1, 17, -17, 15, -15, 31, 32, 33,
  16, -16, 1, -1, 17, -17, 15, -15, -31, -32, -33,
]);

/** side のキングの安全。ポーンの盾と、相手の駒の集まり具合 */
function kingSafety(e: number, side: number): number {
  const k = list[KING_SLOT + (side << 7)];
  const oo = side === WHITE ? 0 : BLACK_OFF;
  const fo = BLACK_OFF - oo;
  const foe = 16 >> side;

  let score = 0;
  const f = (k & 15) - 4;
  const kn = side === WHITE ? (k >> 4) - 1 : 10 - (k >> 4);
  const middle = f === 0 ? 1 : f === 7 ? 6 : f;
  const ownMin = pawnTab[e + E_MIN + side * 2];
  const foeMax = pawnTab[e + E_MIN + 3 - side * 2];
  for (let g = middle - 1; g <= middle + 1; g++) {
    let n = nibble(ownMin, g);
    if (n < kn) n = 0;
    score += SHIELD[n];
    const m = nibble(foeMax, g);
    if (m !== 0 && 9 - m >= kn) {
      // 目の前で止まっている相手ポーンは、まだ道を開けない
      const blocked = n !== 0 && 9 - m === n + 1;
      if (!blocked) score += STORM[9 - m];
    }
  }

  let kinds = 0;
  let hits = 0;
  let weak = 0;
  const ring = side * 11;
  for (let i = ring; i < ring + 11; i++) {
    const t = k + RING[i];
    const a = att[fo + t];
    if (a === 0) continue;
    kinds |= a;
    hits += (a & 64) === 0 ? 1 : 2;
    if ((att[oo + t] & 31) === 0) weak++;
  }
  if ((kinds & 30) === 0) return score;

  let danger = DANGER[D_BASE] + hits * DANGER[D_HIT] + weak * DANGER[D_WEAK];
  if ((kinds & 2) !== 0) danger += DANGER[D_KNIGHT];
  if ((kinds & 4) !== 0) danger += DANGER[D_BISHOP];
  if ((kinds & 8) !== 0) danger += DANGER[D_ROOK];
  if ((kinds & 16) !== 0) danger += DANGER[D_QUEEN];
  if (count[QUEEN | foe] === 0) danger += DANGER[D_NO_QUEEN];

  // 守られていないマスからの王手がどれだけあるか
  if (count[KNIGHT | foe] !== 0) {
    for (let d = 0; d < 8; d++) {
      const t = k + KNIGHT_DIRS[d];
      if ((att[fo + t] & 2) !== 0 && att[oo + t] === 0 && (board[t] & foe) === 0) {
        danger += DANGER[D_CHECK_N];
        break;
      }
    }
  }
  let queenCheck = 0;
  let rookCheck = 0;
  let bishopCheck = 0;
  for (let d = 0; d < 8; d++) {
    const step = DIRS[d];
    const line = d < 4 ? 8 : 4;
    let t = k + step;
    while (board[t] === 0) {
      const a = att[fo + t];
      if ((a & (line | 16)) !== 0) {
        const guard = att[oo + t];
        if (guard === 0) {
          if ((a & 16) !== 0) queenCheck = 1;
          if ((a & line) !== 0) {
            if (d < 4) rookCheck = 1;
            else bishopCheck = 1;
          }
        } else if (guard === 32 && (a & 64) !== 0 && (a & 16) !== 0) {
          queenCheck = 1; // キングしか守っていないマスへの、支えのあるクイーンの接近
        }
      }
      t += step;
    }
  }
  danger += queenCheck * DANGER[D_CHECK_Q] + rookCheck * DANGER[D_CHECK_R] + bishopCheck * DANGER[D_CHECK_B];
  if (danger > 0) {
    if (danger > 700) danger = 700;
    score -= pack((danger * danger) >> 8, danger >> 3);
  }
  return score;
}

/** 通過ポーン。進めるか、両キングの近さ、後ろのルーク */
function passers(e: number, side: number): number {
  let packed = pawnTab[e + E_PASSED + side];
  if (packed === 0) return 0;
  const oo = side === WHITE ? 0 : BLACK_OFF;
  const fo = BLACK_OFF - oo;
  const own = 8 << side;
  const forward = side === WHITE ? 16 : -16;
  const ownKing = list[KING_SLOT + (side << 7)];
  const foeKing = list[KING_SLOT + ((side ^ 1) << 7)];
  const foe = 16 >> side;
  const foeHasPieces =
    count[KNIGHT | foe] + count[BISHOP | foe] + count[ROOK | foe] + count[QUEEN | foe] !== 0;
  let score = 0;
  for (let f = 0; packed !== 0; f++, packed >>>= 4) {
    const n = packed & 15;
    if (n === 0) continue;
    const s = ((side === WHITE ? n + 1 : 10 - n) << 4) | (f + 4);
    const stop = s + forward;
    if (board[stop] === 0) {
      score += PASSED_FREE[n];
      if (att[fo + stop] === 0) score += PASSED_SAFE[n];
    }
    score += PASSED_OWN_KING[n] * DIST[ownKing - stop + 128] + PASSED_FOE_KING[n] * DIST[foeKing - stop + 128];
    const rook = ROOK | own;
    for (let i = (rook << 4) + count[rook] - 1; i >= rook << 4; i--) {
      // 真後ろにいて、間がすべて空いているルークだけを数える
      if (STEP[s - list[i] + 128] !== forward) continue;
      let t = list[i] + forward;
      while (board[t] === 0) t += forward;
      if (t === s) score += PIECE_T[T_ROOK_BEHIND];
    }
    if (!foeHasPieces) score += runner(side, s, n, foeKing);
  }
  return score;
}

/** 相手がキングとポーンだけのとき、追いつかれずに昇格できるか（正方形の法則） */
function runner(side: number, s: number, n: number, foeKing: number): number {
  const forward = side === WHITE ? 16 : -16;
  let t = s + forward;
  while (board[t] === 0) t += forward;
  if (board[t] !== 32) return 0;
  const goal = t - forward;
  const steps = n === 2 ? 5 : 8 - n;
  const chase = DIST[foeKing - goal + 128] - (st[S_SIDE] === side ? 0 : 1);
  return steps < chase ? pack(0, 560 - steps * 30) : 0;
}

// ---------------------------------------------------------------- 駒が少ない終盤

const CENTER_DIST = new Uint8Array(192);
/** 明マスの隅・暗マスの隅までのマンハッタン距離 */
const CORNER_LIGHT = new Uint8Array(192);
const CORNER_DARK = new Uint8Array(192);
for (let i = 0; i < 64; i++) {
  const f = i & 7;
  const r = i >> 3;
  const s = ((r + 2) << 4) | (f + 4);
  CENTER_DIST[s] = Math.max(3 - f, f - 4) + Math.max(3 - r, r - 4);
  CORNER_LIGHT[s] = Math.min(f + 7 - r, 7 - f + r);
  CORNER_DARK[s] = Math.min(f + r, 14 - f - r);
}
const UNIT = new Int32Array([0, 0, 3, 3, 5, 9, 0]);

const forceUnits = (side: number): number => {
  const own = 8 << side;
  return (
    3 * (count[KNIGHT | own] + count[BISHOP | own]) + UNIT[ROOK] * count[ROOK | own] + UNIT[QUEEN] * count[QUEEN | own]
  );
};

/** 裸のキングを詰ませる側から見た点。端へ追い、キングを近づけるほど高い */
function mopUp(strong: number): number {
  const own = 8 << strong;
  const sk = list[KING_SLOT + (strong << 7)];
  const wk = list[KING_SLOT + ((strong ^ 1) << 7)];
  const near = 14 - 2 * DIST[sk - wk + 128];
  const queens = count[QUEEN | own];
  const rooks = count[ROOK | own];
  const knights = count[KNIGHT | own];
  const bishops = count[BISHOP | own];
  let value = 700 + 100 * forceUnits(strong) + 100 * count[PAWN | own];
  if (queens + rooks === 0 && bishops === 1 && knights === 1) {
    // ビショップと同じ色の隅でしか詰まない
    const b = list[(BISHOP | own) << 4];
    const corner = ((b >> 4) + b) & 1 ? CORNER_LIGHT[wk] : CORNER_DARK[wk];
    value += 12 * CENTER_DIST[wk] + 26 * (7 - corner) + 6 * near;
  } else {
    value += 24 * CENTER_DIST[wk] + 8 * near;
  }
  return value;
}

/** 勝ち筋の乏しい駒割りで、終盤の点を縮める割合（64分率） */
function drawScale(strong: number): number {
  const weak = strong ^ 1;
  const own = 8 << strong;
  const foe = 8 << weak;
  const pawns = count[PAWN | own];
  const strongForce = forceUnits(strong);
  const weakForce = forceUnits(weak);
  if (pawns === 0) {
    if (strongForce <= 3) return 0;
    // ナイト2つだけでは、相手が正しく逃げれば詰まない
    if (strongForce === 6 && count[KNIGHT | own] === 2 && count[PAWN | foe] === 0) return 0;
    if (strongForce - weakForce <= 3) return strongForce <= 5 ? 6 : 14;
  }
  if (count[BISHOP | own] === 1 && count[BISHOP | foe] === 1) {
    const a = list[(BISHOP | own) << 4];
    const b = list[(BISHOP | foe) << 4];
    if ((((a >> 4) + a) & 1) !== (((b >> 4) + b) & 1)) {
      return strongForce === 3 && weakForce === 3 ? 18 + 5 * pawns : 50;
    }
  }
  if (pawns > 0 && strongForce === 3 && count[BISHOP | own] === 1 && weakForce === 0) return wrongCorner(strong);
  if (pawns === 1 && weakForce > 0 && strongForce - weakForce <= 0) return 40;
  return 64;
}

/** ビショップと端のポーンだけで、昇格マスの色がビショップと違うと勝てない */
function wrongCorner(strong: number): number {
  const own = 8 << strong;
  const pawnBase = (PAWN | own) << 4;
  const file = list[pawnBase] & 15;
  if (file !== 4 && file !== 11) return 64;
  let steps = 6;
  for (let i = pawnBase + count[PAWN | own] - 1; i >= pawnBase; i--) {
    if ((list[i] & 15) !== file) return 64;
    steps = Math.min(steps, strong === WHITE ? 9 - (list[i] >> 4) : (list[i] >> 4) - 2);
  }
  const goal = ((strong === WHITE ? 9 : 2) << 4) | file;
  const b = list[(BISHOP | own) << 4];
  if ((((b >> 4) + b) & 1) === (((goal >> 4) + goal) & 1)) return 64;
  const far = DIST[list[KING_SLOT + ((strong ^ 1) << 7)] - goal + 128];
  if (far <= 1) return 0;
  // 守るキングが、ポーンにも相手のキングにも先を越されずに隅へ入れるなら、事実上の引き分け
  return far <= steps && far < DIST[list[KING_SLOT + (strong << 7)] - goal + 128] ? 2 : 40;
}

// ---------------------------------------------------------------- まとめ

/** 手番側から見た点（センチポーン） */
export function evaluate(): number {
  const side = st[S_SIDE];
  const pawns = count[PAWN | 8] + count[PAWN | 16];
  const phase = st[S_PHASE];

  if (phase <= 12) {
    // 片方が裸のキングなら、一般の評価ではなく詰ませ方だけを見る
    const whiteForce = forceUnits(WHITE);
    const blackForce = forceUnits(BLACK);
    if (blackForce === 0 && count[PAWN | 16] === 0) {
      if (canForceMate(WHITE, whiteForce)) return side === WHITE ? mopUp(WHITE) : 0 - mopUp(WHITE);
    } else if (whiteForce === 0 && count[PAWN | 8] === 0) {
      if (canForceMate(BLACK, blackForce)) return side === BLACK ? mopUp(BLACK) : 0 - mopUp(BLACK);
    }
    if (whiteForce + blackForce === 0 && pawns === 1) return pawnEnding();
  }

  for (let w = 9; w < 41; w += 4) {
    att32[w] = 0;
    att32[w + 1] = 0;
    att32[w + 48] = 0;
    att32[w + 49] = 0;
  }
  const e = pawnEntry();
  let base = (PAWN | 8) << 4;
  for (let i = base + count[PAWN | 8] - 1; i >= base; i--) {
    const s = list[i];
    if (board[s + 15] !== 32) att[s + 15] = att[s + 15] === 0 ? 1 : 65;
    if (board[s + 17] !== 32) att[s + 17] = att[s + 17] === 0 ? 1 : 65;
  }
  base = (PAWN | 16) << 4;
  for (let i = base + count[PAWN | 16] - 1; i >= base; i--) {
    const s = list[i] + BLACK_OFF;
    if (board[s - BLACK_OFF - 15] !== 32) att[s - 15] = att[s - 15] === 0 ? 1 : 65;
    if (board[s - BLACK_OFF - 17] !== 32) att[s - 17] = att[s - 17] === 0 ? 1 : 65;
  }
  const wk = list[KING_SLOT];
  const bk = list[KING_SLOT + 128];
  for (let d = 0; d < 8; d++) {
    let t = wk + DIRS[d];
    if (board[t] !== 32) att[t] = att[t] === 0 ? 32 : att[t] | 96;
    t = bk + DIRS[d];
    if (board[t] !== 32) att[BLACK_OFF + t] = att[BLACK_OFF + t] === 0 ? 32 : att[BLACK_OFF + t] | 96;
  }

  let s = st[S_PSQ] + pawnTab[e + E_SCORE];
  s += pieces(e, WHITE) - pieces(e, BLACK);
  s += threats(WHITE) - threats(BLACK);
  s += passers(e, WHITE) - passers(e, BLACK);
  s += kingSafety(e, WHITE) - kingSafety(e, BLACK);
  s += side === WHITE ? PIECE_T[T_TEMPO] : -PIECE_T[T_TEMPO];

  const mg = unpackMg(s);
  let eg = unpackEg(s);
  if (eg !== 0) eg = ((eg * drawScale(eg > 0 ? WHITE : BLACK)) / 64) | 0;
  const mid = phase > 24 ? 24 : phase;
  let v = ((mg * mid + eg * (24 - mid)) / 24) | 0;
  // 進展のない局面が続くほど引き分けに近づける。勝っている側が手を進めるようになる
  v = ((v * (200 - st[S_HALF])) / 200) | 0;
  // -v だと 0 が -0 になり、整数として速く扱えなくなる
  return side === WHITE ? v : 0 - v;
}

/** ポーンなしで、裸のキングを必ず詰ませられる駒があるか。ポーンがあれば昇格を狙えるので対象外 */
function canForceMate(strong: number, force: number): boolean {
  const own = 8 << strong;
  if (count[QUEEN | own] + count[ROOK | own] > 0) return true;
  if (count[PAWN | own] > 0 || force < 6) return false;
  if (count[BISHOP | own] >= 1 && count[KNIGHT | own] >= 1) return true;
  if (count[KNIGHT | own] >= 3) return true;
  if (count[BISHOP | own] < 2) return false;
  let colors = 0;
  const base = (BISHOP | own) << 4;
  for (let i = base; i < base + count[BISHOP | own]; i++) colors |= ((list[i] >> 4) + list[i]) & 1 ? 1 : 2;
  return colors === 3;
}

/** キングとポーン1つ対キング。勝ち負けは表で正確に分かる */
function pawnEnding(): number {
  const strong = count[PAWN | 8] === 1 ? WHITE : BLACK;
  const side = st[S_SIDE];
  const flip = strong === WHITE ? 0 : 56;
  const pawn = SQ64[list[(PAWN | (8 << strong)) << 4]] ^ flip;
  const sk = SQ64[list[KING_SLOT + (strong << 7)]] ^ flip;
  const wk = SQ64[list[KING_SLOT + ((strong ^ 1) << 7)]] ^ flip;
  if (!kpkWins(sk, pawn, wk, side === strong)) return 0;
  const v = 560 + 28 * (pawn >> 3);
  return side === strong ? v : 0 - v;
}

installPsq();
