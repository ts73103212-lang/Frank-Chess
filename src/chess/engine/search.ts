// 読みの本体。反復深化 + PVS。候補手を絞る工夫（置換表・ナルムーブ・LMR・枝刈り）で深く読む。
// 根では、最善手に近い手すべてに「上限」ではなく本当の点を付けられるようにしてある。
// 棋風で手を選ぶとき、点が当てにならないと実力まで変わってしまうため。

import {
  KNIGHT,
  MAX_PLY,
  QUEEN,
  SEE_VALUE,
  SQ64,
  S_GP,
  S_HALF,
  S_HI,
  S_LO,
  S_PLO,
  S_SIDE,
  checkers,
  count,
  genCaptures,
  genQuiets,
  givesCheck,
  isLegal,
  isPseudoLegal,
  legalMoves,
  makeMove,
  makeNull,
  mv,
  seeAtLeast,
  st,
  undo,
  unmakeMove,
  unmakeNull,
} from './board';
import { evaluate } from './eval';

/** 詰みの点。ここから手数を引く */
export const MATE = 30000;
/** 絶対値がこれ以上なら詰みが見えている */
export const MATE_BOUND = 29000;
const INF = 31000;
const NONE = 32001;

// ---------------------------------------------------------------- 置換表

const BOUND_UPPER = 1;
const BOUND_LOWER = 2;
const BOUND_EXACT = 3;

// 1件16バイト: [鍵, 手|鍵の続き5ビット, 点<<16|静的評価, 深さ|境界<<8|世代<<10]。4件で1組
let tt = new Int32Array(1 << 14);
let ttMask = (tt.length >> 4) - 1;
let generation = 0;

/**
 * 置換表の大きさ(MB)を決めて空にする。
 * 一度確保した分は手放さず先頭だけを使う。相手が変わるたびに大きな配列を作り直すと、端末のメモリを圧迫するため。
 */
export function resetTable(megabytes: number): void {
  let buckets = 256;
  while (buckets * 2 * 64 <= megabytes * 1048576) buckets *= 2;
  if (tt.length < buckets * 16) tt = new Int32Array(buckets * 16);
  else tt.fill(0, 0, buckets * 16);
  ttMask = buckets - 1;
  generation = 0;
}

/** いま使っている置換表の大きさ(MB) */
export const tableSize = (): number => ((ttMask + 1) * 64) / 1048576;

const scoreToTable = (v: number, ply: number): number => (v >= MATE_BOUND ? v + ply : v <= -MATE_BOUND ? v - ply : v);
const scoreFromTable = (v: number, ply: number): number => (v >= MATE_BOUND ? v - ply : v <= -MATE_BOUND ? v + ply : v);

/** 見つかれば tt の添字、なければ -1 */
function probe(): number {
  const lo = st[S_LO];
  const hi = st[S_HI];
  const base = (lo & ttMask) << 4;
  for (let i = base; i < base + 16; i += 4) {
    if (tt[i] === hi && tt[i + 1] >>> 27 === lo >>> 27 && tt[i + 3] !== 0) return i;
  }
  return -1;
}

function store(move: number, score: number, staticEval: number, depth: number, bound: number, ply: number): void {
  const lo = st[S_LO];
  const hi = st[S_HI];
  const base = (lo & ttMask) << 4;
  let slot = base;
  let worst = 1 << 20;
  for (let i = base; i < base + 16; i += 4) {
    const info = tt[i + 3];
    if (tt[i] === hi && tt[i + 1] >>> 27 === lo >>> 27 && info !== 0) {
      // 同じ局面の深い記録を、浅い読みの上限・下限で消さない
      if (bound !== BOUND_EXACT && depth + 3 < (info & 255) && info >> 10 === generation) return;
      if (move === 0) move = tt[i + 1] & 0x7ffffff;
      slot = i;
      break;
    }
    const worth = info === 0 ? -1000 : (info & 255) - (((generation - (info >> 10)) & 63) << 3);
    if (worth < worst) {
      worst = worth;
      slot = i;
    }
  }
  tt[slot] = hi;
  tt[slot + 1] = move | ((lo >>> 27) << 27);
  tt[slot + 2] = (scoreToTable(score, ply) << 16) | (staticEval & 0xffff);
  tt[slot + 3] = (depth < 0 ? 0 : depth) | (bound << 8) | (generation << 10);
}

// ---------------------------------------------------------------- 手の並べ替えに使う記憶

const history = new Int16Array(2 * 4096);
const captureHistory = new Int16Array(24 * 64 * 8);
/** 直前(1手前・2手前)の手を受けたときの相性 */
const followHistory = new Int16Array(768 * 768);
const counterMove = new Int32Array(768);
const killers = new Int32Array((MAX_PLY + 4) * 2);
/** 静的評価のくせを、ポーンの形ごとに覚えて直す */
const correction = new Int32Array(2 * 16384);

export function clearMemory(): void {
  history.fill(0);
  captureHistory.fill(0);
  followHistory.fill(0);
  counterMove.fill(0);
  killers.fill(0);
  correction.fill(0);
}

/** 次の対局の手番へ。古い記録を捨てずに弱める */
function ageMemory(): void {
  for (let i = 0; i < history.length; i++) history[i] >>= 1;
  killers.fill(0);
}

const HISTORY_MAX = 12000;
const historyBonus = (depth: number): number => Math.min(1500, 14 * depth * depth + 90 * depth - 60);

const fromTo = (m: number, side: number): number => (side << 12) | (SQ64[m & 255] << 6) | SQ64[(m >> 8) & 255];
/** 動いた駒と行き先を 0..767 に詰める */
const pieceTo = (m: number, side: number): number =>
  ((side * 6 + ((m >> 24) & 7) - 1) << 6) | SQ64[(m >> 8) & 255];
const captureIndex = (m: number, side: number): number =>
  ((((side * 6 + ((m >> 24) & 7)) << 6) | SQ64[(m >> 8) & 255]) << 3) | ((m >> 16) & 7);

// ---------------------------------------------------------------- 1手ごとの作業場所

const staticEvals = new Int32Array(MAX_PLY + 8);
/** この深さで指した手の pieceTo。ナルムーブや根より前は -1 */
const played = new Int32Array(MAX_PLY + 8);
const checkGiven = new Uint8Array(MAX_PLY + 8);
const excluded = new Int32Array(MAX_PLY + 8);
const pv = new Int32Array((MAX_PLY + 8) * (MAX_PLY + 8));
const pvLength = new Int32Array(MAX_PLY + 8);
const PV_WIDTH = MAX_PLY + 8;
const scores = new Int32Array(mv.length);
const tried = new Int32Array((MAX_PLY + 8) * 128);

const LMR = new Uint8Array(64 * 64);
for (let d = 1; d < 64; d++) {
  for (let n = 1; n < 64; n++) LMR[(d << 6) | n] = Math.max(0, Math.round(0.55 + (Math.log(d) * Math.log(n)) / 2.15));
}

let nodes = 0;
let nodeLimit = 0;
let deadline = 0;
let stopped = false;
let rootDepth = 0;
/** ナルムーブの確かめ読み中は、この手数までナルムーブを使わない */
let nullBlockedUntil = 0;
/**
 * 見落としの再現用。1手目の返事で、このマスにいる相手の駒の手を「見えていない」ことにする。
 * 0 なら全部見えている。
 */
let blindSquare = 0;

const now = (): number => performance.now();

function countNode(): void {
  nodes++;
  if (nodes >= nodeLimit) stopped = true;
  else if ((nodes & 511) === 0 && now() >= deadline) stopped = true;
}

/** 読みの途中で同じ局面に戻ったら引き分け扱い。対局ですでに現れた局面は、2回目があったときだけ */
function isRepetition(ply: number): boolean {
  const half = st[S_HALF];
  if (half < 4) return false;
  const gp = st[S_GP];
  const lo = st[S_LO];
  const hi = st[S_HI];
  let seen = 0;
  const end = gp - half;
  for (let i = gp - 4; i >= end; i -= 2) {
    const u = i << 4;
    if (undo[u + 4] === lo && undo[u + 5] === hi) {
      if (i > gp - ply || ++seen === 2) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- 手を1つずつ良さそうな順に取り出す

const STAGE_TABLE = 0;
const STAGE_CAPTURE_GEN = 1;
const STAGE_CAPTURE = 2;
const STAGE_KILLER1 = 3;
const STAGE_KILLER2 = 4;
const STAGE_COUNTER = 5;
const STAGE_QUIET_GEN = 6;
const STAGE_QUIET = 7;
const STAGE_BAD_CAPTURE = 8;
const STAGE_DONE = 9;

const stage = new Uint8Array(MAX_PLY + 8);
const cursor = new Int32Array(MAX_PLY + 8);
const tail = new Int32Array(MAX_PLY + 8);
const badTail = new Int32Array(MAX_PLY + 8);
const tableMove = new Int32Array(MAX_PLY + 8);
const skipQuiets = new Uint8Array(MAX_PLY + 8);

function startPicker(ply: number, hashMove: number, first: number): void {
  stage[ply] = first;
  tableMove[ply] = hashMove;
  skipQuiets[ply] = 0;
}

/** 範囲の中で一番点の高い手を先頭へ持ってくる。全部を並べ替えるより、途中で打ち切れる分だけ得 */
function pickBest(from: number, end: number): number {
  let best = from;
  let bestScore = scores[from];
  for (let i = from + 1; i < end; i++) {
    if (scores[i] > bestScore) {
      bestScore = scores[i];
      best = i;
    }
  }
  const m = mv[best];
  if (best !== from) {
    mv[best] = mv[from];
    scores[best] = scores[from];
    mv[from] = m;
    scores[from] = bestScore;
  }
  return m;
}

function scoreCaptures(from: number, end: number, side: number): void {
  for (let i = from; i < end; i++) {
    const m = mv[i];
    const promo = (m >> 19) & 7;
    let v = SEE_VALUE[(m >> 16) & 7] * 12 + (captureHistory[captureIndex(m, side)] >> 3);
    if (promo === QUEEN) v += 9000;
    else if (promo !== 0) v -= promo === KNIGHT ? 2000 : 20000;
    scores[i] = v - ((m >> 24) & 7);
  }
}

function scoreQuiets(from: number, end: number, side: number, ply: number): void {
  const a = ply > 0 ? played[ply - 1] : -1;
  const b = ply > 1 ? played[ply - 2] : -1;
  const baseA = a < 0 ? -1 : a * 768;
  const baseB = b < 0 ? -1 : b * 768;
  for (let i = from; i < end; i++) {
    const m = mv[i];
    const p = pieceTo(m, side);
    let v = history[fromTo(m, side)];
    if (baseA >= 0) v += followHistory[baseA + p];
    if (baseB >= 0) v += followHistory[baseB + p];
    scores[i] = v;
  }
}

function nextMove(ply: number): number {
  const base = ply << 8;
  const hashMove = tableMove[ply];
  const side = st[S_SIDE];
  for (;;) {
    switch (stage[ply]) {
      case STAGE_TABLE:
        stage[ply] = STAGE_CAPTURE_GEN;
        if (hashMove !== 0 && isPseudoLegal(hashMove)) return hashMove;
        tableMove[ply] = 0;
        break;
      case STAGE_CAPTURE_GEN: {
        const end = genCaptures(base);
        scoreCaptures(base, end, side);
        cursor[ply] = base;
        tail[ply] = end;
        badTail[ply] = base;
        stage[ply] = STAGE_CAPTURE;
        break;
      }
      case STAGE_CAPTURE: {
        if (cursor[ply] >= tail[ply]) {
          stage[ply] = STAGE_KILLER1;
          break;
        }
        const m = pickBest(cursor[ply]++, tail[ply]);
        if (m === hashMove) break;
        // 損な取りは、静かな手をすべて試したあとに回す。空いた前方に詰めて残す
        if (!seeAtLeast(m, 0)) {
          mv[badTail[ply]++] = m;
          break;
        }
        return m;
      }
      case STAGE_KILLER1: {
        stage[ply] = STAGE_KILLER2;
        const m = killers[ply << 1];
        if (skipQuiets[ply] === 0 && m !== 0 && m !== hashMove && isPseudoLegal(m)) return m;
        break;
      }
      case STAGE_KILLER2: {
        stage[ply] = STAGE_COUNTER;
        const m = killers[(ply << 1) | 1];
        if (skipQuiets[ply] === 0 && m !== 0 && m !== hashMove && isPseudoLegal(m)) return m;
        break;
      }
      case STAGE_COUNTER: {
        stage[ply] = STAGE_QUIET_GEN;
        const m = ply > 0 && played[ply - 1] >= 0 ? counterMove[played[ply - 1]] : 0;
        if (
          skipQuiets[ply] === 0 && m !== 0 && m !== hashMove &&
          m !== killers[ply << 1] && m !== killers[(ply << 1) | 1] && isPseudoLegal(m)
        ) return m;
        break;
      }
      case STAGE_QUIET_GEN: {
        if (skipQuiets[ply] !== 0) {
          cursor[ply] = base;
          stage[ply] = STAGE_BAD_CAPTURE;
          break;
        }
        const start = tail[ply];
        const end = genQuiets(start);
        scoreQuiets(start, end, side, ply);
        cursor[ply] = start;
        tail[ply] = end;
        stage[ply] = STAGE_QUIET;
        break;
      }
      case STAGE_QUIET: {
        if (skipQuiets[ply] !== 0 || cursor[ply] >= tail[ply]) {
          cursor[ply] = base;
          stage[ply] = STAGE_BAD_CAPTURE;
          break;
        }
        const m = pickBest(cursor[ply]++, tail[ply]);
        if (m === hashMove || m === killers[ply << 1] || m === killers[(ply << 1) | 1]) break;
        if (ply > 0 && played[ply - 1] >= 0 && m === counterMove[played[ply - 1]]) break;
        return m;
      }
      case STAGE_BAD_CAPTURE: {
        if (cursor[ply] >= badTail[ply]) {
          stage[ply] = STAGE_DONE;
          return 0;
        }
        return mv[cursor[ply]++];
      }
      default:
        return 0;
    }
  }
}

function bump(memory: Int16Array, i: number, bonus: number): void {
  // 上限に近いほど伸びにくくして、古い傾向に引きずられないようにする
  memory[i] += bonus - (((memory[i] * Math.abs(bonus)) / HISTORY_MAX) | 0);
}

function rewardQuiet(m: number, side: number, ply: number, bonus: number): void {
  bump(history, fromTo(m, side), bonus);
  const p = pieceTo(m, side);
  if (ply > 0 && played[ply - 1] >= 0) bump(followHistory, played[ply - 1] * 768 + p, bonus);
  if (ply > 1 && played[ply - 2] >= 0) bump(followHistory, played[ply - 2] * 768 + p, bonus);
}

/** 手番側にポーンとキング以外の駒があるか。なければ「1手パス」はあてにならない */
function hasPieces(side: number): boolean {
  const own = 8 << side;
  return count[own | 2] + count[own | 3] + count[own | 4] + count[own | 5] > 0;
}

function saveLine(ply: number, m: number): void {
  const row = ply * PV_WIDTH;
  const next = row + PV_WIDTH;
  const n = pvLength[ply + 1];
  pv[row] = m;
  for (let i = 0; i < n; i++) pv[row + 1 + i] = pv[next + i];
  pvLength[ply] = n + 1;
}

const correctionIndex = (): number => (st[S_SIDE] << 14) | (st[S_PLO] & 16383);

// ---------------------------------------------------------------- 本体

function search(depth: number, alpha: number, beta: number, ply: number, cut: boolean): number {
  pvLength[ply] = 0;
  if (depth <= 0) return quiesce(alpha, beta, ply, 0);
  countNode();
  if (stopped) return 0;

  const inCheck = checkGiven[ply] !== 0;
  const ck = inCheck ? checkers() : 0;
  if (isRepetition(ply)) return 0;
  if (st[S_HALF] >= 100 && (!inCheck || legalMoves().length > 0)) return 0;
  if (ply >= MAX_PLY - 2) return inCheck ? 0 : evaluate();

  // もっと短い詰みが見つかっているなら、それより長い話はしない
  if (alpha < ply - MATE) alpha = ply - MATE;
  if (beta > MATE - ply - 1) beta = MATE - ply - 1;
  if (alpha >= beta) return alpha;

  const pvNode = beta - alpha > 1;
  const skip = excluded[ply];
  const side = st[S_SIDE];
  const blind = ply === 1 && blindSquare !== 0;

  let hashMove = 0;
  let hashScore = NONE;
  let hashDepth = -1;
  let hashBound = 0;
  let rawEval = NONE;
  const slot = skip !== 0 || blind ? -1 : probe();
  if (slot >= 0) {
    const info = tt[slot + 3];
    hashMove = tt[slot + 1] & 0x7ffffff;
    hashScore = scoreFromTable(tt[slot + 2] >> 16, ply);
    rawEval = (tt[slot + 2] << 16) >> 16;
    hashDepth = info & 255;
    hashBound = (info >> 8) & 3;
    if (
      !pvNode && hashDepth >= depth && st[S_HALF] < 90 &&
      (hashBound & (hashScore >= beta ? BOUND_LOWER : BOUND_UPPER)) !== 0
    ) {
      return hashScore;
    }
  }

  let staticEval = NONE;
  let estimate = NONE;
  let improving = false;
  if (!inCheck) {
    if (skip !== 0) {
      staticEval = staticEvals[ply];
    } else {
      if (rawEval === NONE) rawEval = evaluate();
      staticEval = rawEval + (correction[correctionIndex()] >> 8);
    }
    estimate = staticEval;
    if (hashScore !== NONE && (hashBound & (hashScore > staticEval ? BOUND_LOWER : BOUND_UPPER)) !== 0) {
      estimate = hashScore;
    }
    const before = ply >= 2 ? staticEvals[ply - 2] : NONE;
    improving = before === NONE || staticEval > before;
  }
  staticEvals[ply] = staticEval;

  if (!pvNode && !inCheck && skip === 0 && !blind) {
    // 評価がすでに大きく上回っているなら、浅い読みで覆ることはまずない
    if (depth <= 8 && estimate < MATE_BOUND && beta > -MATE_BOUND && estimate - 78 * depth + (improving ? 70 : 0) >= beta) {
      return estimate;
    }
    // 逆に大きく下回っているなら、取り合いだけ確かめて見切る。
    // もっと短い詰みを探しているあいだは、駒の損得で見切ると詰みまで捨ててしまう
    if (depth <= 3 && alpha < MATE_BOUND && estimate + 220 + 170 * (depth - 1) < alpha) {
      const v = quiesce(alpha, alpha + 1, ply, 0);
      if (v <= alpha || stopped) return v;
    }
    // ナルムーブ: 1手パスしてもなお良いなら、この局面は十分良い
    if (
      depth >= 3 && estimate >= beta && staticEval >= beta - 18 * depth + 120 && ply >= nullBlockedUntil &&
      played[ply - 1] >= 0 && beta > -MATE_BOUND && hasPieces(side)
    ) {
      const reduction = 3 + (depth >> 2) + Math.min(3, ((estimate - beta) / 190) | 0);
      played[ply] = -1;
      checkGiven[ply + 1] = 0;
      makeNull();
      let v = 0 - search(depth - 1 - reduction, -beta, 1 - beta, ply + 1, !cut);
      unmakeNull();
      if (stopped) return 0;
      if (v >= beta) {
        if (v >= MATE_BOUND) v = beta;
        const thin = count[(8 << side) | 4] + count[(8 << side) | 5] === 0;
        if (nullBlockedUntil !== 0 || (depth < 12 && !(thin && depth >= 5))) return v;
        // 動かない方が良い局面(ツークツワンク)がありうるので、パスなしで確かめる
        nullBlockedUntil = ply + ((3 * (depth - reduction)) >> 2) + 1;
        const w = search(depth - 1 - reduction, beta - 1, beta, ply, false);
        nullBlockedUntil = 0;
        if (stopped) return 0;
        if (w >= beta) return v;
      }
    }
  }

  // 頼れる手の当てがない局面は、少し浅く読んで当てを作る方が結局速い
  if (depth >= 4 && hashMove === 0 && skip === 0 && (pvNode || cut)) depth--;

  startPicker(ply, hashMove, STAGE_TABLE);
  const triedBase = ply << 7;
  const alphaStart = alpha;
  // ポーンだけの終盤は1手の差が勝敗を分けるので、見込みだけでは捨てない
  const prunable = hasPieces(side);
  let best = -INF;
  let bestMove = 0;
  let moveCount = 0;
  let quietCount = 0;
  let captureCount = 0;

  for (;;) {
    const m = nextMove(ply);
    if (m === 0) break;
    if (m === skip) continue;
    if (blind && (m & 255) === blindSquare) continue;
    if (!isLegal(m, ck)) continue;
    moveCount++;
    const quiet = (m & 0x3f0000) === 0;
    const check = givesCheck(m);

    let reduction = LMR[((depth > 63 ? 63 : depth) << 6) | (moveCount > 63 ? 63 : moveCount)];
    let quietScore = 0;
    if (quiet) {
      const p = pieceTo(m, side);
      quietScore = history[fromTo(m, side)];
      if (ply > 0 && played[ply - 1] >= 0) quietScore += followHistory[played[ply - 1] * 768 + p];
      if (ply > 1 && played[ply - 2] >= 0) quietScore += followHistory[played[ply - 2] * 768 + p];
    }

    // 浅いところでは、見込みの薄い手を読まずに捨てる
    if (prunable && best > -MATE_BOUND) {
      if (quiet && !check) {
        if (moveCount > (improving ? 4 + depth * depth : 3 + (depth * depth >> 1))) {
          skipQuiets[ply] = 1;
          continue;
        }
        const left = depth - 1 - reduction < 0 ? 0 : depth - 1 - reduction;
        if (!inCheck && left <= 6 && alpha < MATE_BOUND && staticEval + 110 + 95 * left <= alpha) {
          skipQuiets[ply] = 1;
          continue;
        }
        if (left <= 4 && quietScore < -3200 * (left + 1)) continue;
        if (left <= 7 && !seeAtLeast(m, -24 * left * left)) continue;
      } else if (depth <= 6 && !seeAtLeast(m, quiet ? -60 * depth : -95 * depth)) {
        continue;
      }
    }

    let extension = 0;
    if (
      m === hashMove && skip === 0 && depth >= 7 && ply < rootDepth * 2 &&
      hashDepth >= depth - 3 && (hashBound & BOUND_LOWER) !== 0 && Math.abs(hashScore) < MATE_BOUND
    ) {
      // この手だけが飛び抜けて良いなら、1手深く読む
      const target = hashScore - 2 * depth;
      excluded[ply] = m;
      const v = search((depth - 1) >> 1, target - 1, target, ply, cut);
      excluded[ply] = 0;
      if (stopped) return 0;
      if (v < target) extension = !pvNode && v < target - 24 ? 2 : 1;
      else if (target >= beta) return target;
      else if (hashScore >= beta) extension = -1;
      startPicker(ply, hashMove, STAGE_CAPTURE_GEN);
      staticEvals[ply] = staticEval;
    } else if (check && depth <= 10 && ply < rootDepth * 2 && seeAtLeast(m, -20)) {
      extension = 1;
    }

    const next = depth - 1 + extension;
    played[ply] = pieceTo(m, side);
    checkGiven[ply + 1] = check ? 1 : 0;
    makeMove(m);
    let v: number;
    if (moveCount === 1) {
      v = 0 - search(next, -beta, -alpha, ply + 1, !pvNode && !cut);
    } else {
      if (depth >= 3 && (quiet || moveCount > 4)) {
        if (!pvNode) reduction++;
        if (cut) reduction++;
        if (!improving) reduction++;
        if (check || inCheck) reduction--;
        if (quiet) {
          if (m === killers[ply << 1] || m === killers[(ply << 1) | 1]) reduction--;
          reduction -= (quietScore / 7000) | 0;
        } else {
          reduction >>= 1;
        }
        if (reduction < 0) reduction = 0;
        if (reduction > next - 1) reduction = next > 1 ? next - 1 : 0;
      } else {
        reduction = 0;
      }
      v = 0 - search(next - reduction, -alpha - 1, -alpha, ply + 1, true);
      if (v > alpha && reduction > 0) v = 0 - search(next, -alpha - 1, -alpha, ply + 1, !cut);
      if (pvNode && v > alpha && v < beta) v = 0 - search(next, -beta, -alpha, ply + 1, false);
    }
    unmakeMove();
    if (stopped) return 0;

    if (v > best) {
      best = v;
      if (v > alpha) {
        bestMove = m;
        if (pvNode) saveLine(ply, m);
        if (v >= beta) {
          const bonus = historyBonus(depth);
          if (quiet) {
            if (killers[ply << 1] !== m) {
              killers[(ply << 1) | 1] = killers[ply << 1];
              killers[ply << 1] = m;
            }
            if (ply > 0 && played[ply - 1] >= 0) counterMove[played[ply - 1]] = m;
            rewardQuiet(m, side, ply, bonus);
            for (let i = 0; i < quietCount; i++) rewardQuiet(tried[triedBase + i], side, ply, -bonus);
          } else {
            bump(captureHistory, captureIndex(m, side), bonus);
          }
          for (let i = 0; i < captureCount; i++) bump(captureHistory, captureIndex(tried[triedBase + 127 - i], side), -bonus);
          break;
        }
        alpha = v;
      }
    }
    if (quiet) {
      if (quietCount < 64) tried[triedBase + quietCount++] = m;
    } else if (captureCount < 32) {
      tried[triedBase + 127 - captureCount++] = m;
    }
  }

  if (moveCount === 0) {
    if (skip !== 0) return alpha;
    // 見落としている駒しか動けないときは、詰みではなく「何も起きない」とみなす
    if (blind && legalMoves().length > 0) return inCheck ? 0 : staticEval;
    return inCheck ? ply - MATE : 0;
  }

  if (skip === 0 && !blind) {
    const bound = best >= beta ? BOUND_LOWER : best > alphaStart ? BOUND_EXACT : BOUND_UPPER;
    store(bestMove, best, rawEval, depth, bound, ply);
    // 静かな局面で読みと評価がずれていたら、そのポーンの形のくせとして覚える
    if (
      !inCheck && (bestMove === 0 || (bestMove & 0x3f0000) === 0) && Math.abs(best) < MATE_BOUND &&
      !(bound === BOUND_LOWER && best <= staticEval) && !(bound === BOUND_UPPER && best >= staticEval)
    ) {
      const i = correctionIndex();
      const weight = depth > 15 ? 16 : depth + 1;
      let error = best - staticEval;
      if (error > 160) error = 160;
      else if (error < -160) error = -160;
      correction[i] += ((error * 256 - correction[i]) * weight) >> 8;
    }
  }
  return best;
}

/** 取り合いが収まるまで読む。静かになった局面だけを評価にかける */
function quiesce(alpha: number, beta: number, ply: number, qply: number): number {
  pvLength[ply] = 0;
  countNode();
  if (stopped) return 0;
  const inCheck = checkGiven[ply] !== 0;
  if (inCheck && isRepetition(ply)) return 0;
  if (ply >= MAX_PLY - 2) return inCheck ? 0 : evaluate();

  const pvNode = beta - alpha > 1;
  const blind = ply === 1 && blindSquare !== 0;
  let hashMove = 0;
  let rawEval = NONE;
  let best = -INF;
  let futility = 0;
  const slot = blind ? -1 : probe();
  let hashScore = NONE;
  let hashBound = 0;
  if (slot >= 0) {
    hashMove = tt[slot + 1] & 0x7ffffff;
    hashScore = scoreFromTable(tt[slot + 2] >> 16, ply);
    rawEval = (tt[slot + 2] << 16) >> 16;
    hashBound = (tt[slot + 3] >> 8) & 3;
    if (!pvNode && (hashBound & (hashScore >= beta ? BOUND_LOWER : BOUND_UPPER)) !== 0) return hashScore;
  }

  if (!inCheck) {
    if (rawEval === NONE) rawEval = evaluate();
    best = rawEval + (correction[correctionIndex()] >> 8);
    if (hashScore !== NONE && (hashBound & (hashScore > best ? BOUND_LOWER : BOUND_UPPER)) !== 0) best = hashScore;
    if (best >= beta) {
      if (slot < 0 && !blind) store(0, best, rawEval, 0, BOUND_LOWER, ply);
      return best;
    }
    futility = best + 150;
    if (best > alpha) alpha = best;
  }

  const base = ply << 8;
  const side = st[S_SIDE];
  let end = genCaptures(base);
  scoreCaptures(base, end, side);
  if (inCheck) {
    const start = end;
    end = genQuiets(start);
    scoreQuiets(start, end, side, ply);
    for (let i = start; i < end; i++) scores[i] -= 60000;
  }
  if (hashMove !== 0) {
    for (let i = base; i < end; i++) {
      if (mv[i] === hashMove) {
        scores[i] = 1 << 24;
        break;
      }
    }
  }
  const ck = inCheck ? checkers() : 0;
  const alphaStart = alpha;
  let bestMove = 0;
  let moveCount = 0;
  for (let i = base; i < end; i++) {
    const m = pickBest(i, end);
    if (blind && (m & 255) === blindSquare) continue;
    if (!inCheck || best > -MATE_BOUND) {
      const promo = (m >> 19) & 7;
      if (promo !== 0 && promo !== QUEEN && !inCheck) continue;
      if (!inCheck) {
        // 取っても届かないなら読まない
        const reach = futility + SEE_VALUE[(m >> 16) & 7] + (promo !== 0 ? 800 : 0);
        if (reach <= alpha && !(qply < 2 && givesCheck(m))) {
          if (reach > best) best = reach;
          continue;
        }
      }
      if (!seeAtLeast(m, 0)) continue;
    }
    if (!isLegal(m, ck)) continue;
    moveCount++;
    played[ply] = pieceTo(m, side);
    checkGiven[ply + 1] = givesCheck(m) ? 1 : 0;
    makeMove(m);
    const v = 0 - quiesce(-beta, -alpha, ply + 1, qply + 1);
    unmakeMove();
    if (stopped) return 0;
    if (v > best) {
      best = v;
      if (v > alpha) {
        bestMove = m;
        if (pvNode) saveLine(ply, m);
        if (v >= beta) break;
        alpha = v;
      }
    }
  }
  if (inCheck && moveCount === 0 && best === -INF) {
    if (blind && legalMoves().length > 0) return 0;
    return ply - MATE;
  }
  if (!blind) {
    store(bestMove, best, rawEval, 0, best >= beta ? BOUND_LOWER : best > alphaStart ? BOUND_EXACT : BOUND_UPPER, ply);
  }
  return best;
}

// ---------------------------------------------------------------- 根

export interface RootLine {
  move: number;
  /** 手番側から見た点 */
  score: number;
  /** 本当の点なら true。false は「これより良くはない」という上限 */
  exact: boolean;
  pv: number[];
  nodes: number;
}

export interface Limits {
  depth: number;
  nodes?: number;
  /** 反復深化に使う時間(ミリ秒)。window を使う場合は、そのあとの確かめ読みを含まない。nodes があれば、ただの上限 */
  timeMs: number;
  /** 候補の確かめ読みまで含めた締め切り。省略時は timeMs と同じ */
  totalMs?: number;
  /** 計測の起点。省略時は呼んだ時刻 */
  start?: number;
  /** 最善手との差がこの値以内の手すべてに本当の点を付ける。省略時は最善手だけ */
  window?: number;
  /** 確かめ読みをこの手数だけ浅く済ませる。多くの手を短い時間で比べたいときに使う */
  shallower?: number;
  /** 見えていない相手の駒のマス（見落としの再現） */
  blind?: number;
  /** この手だけを調べる */
  only?: readonly number[];
  /** 手の並べ替えの記憶を前の読みから引き継ぐ。同じ対局の続きを読むときに使う */
  keepMemory?: boolean;
}

export interface SearchOutcome {
  /** 良い順 */
  lines: RootLine[];
  depth: number;
  nodes: number;
}

/** 詰みの点から手数(指す側の回数)を求める。詰みでなければ undefined */
export function mateDistance(score: number): number | undefined {
  if (score >= MATE_BOUND) return (MATE - score + 1) >> 1;
  if (score <= -MATE_BOUND) return -((MATE + score + 1) >> 1);
  return undefined;
}

/** 根の手を1つ読む */
function searchRootMove(line: RootLine, depth: number, alpha: number, beta: number, cut: boolean): number {
  const m = line.move;
  played[0] = pieceTo(m, st[S_SIDE]);
  checkGiven[1] = givesCheck(m) ? 1 : 0;
  const before = nodes;
  makeMove(m);
  const v = 0 - search(depth, -beta, -alpha, 1, cut);
  unmakeMove();
  line.nodes += nodes - before;
  return v;
}

function keepLine(line: RootLine, score: number): void {
  line.score = score;
  line.exact = true;
  line.pv = [line.move];
  for (let i = 0; i < pvLength[1]; i++) line.pv.push(pv[PV_WIDTH + i]);
}

/** 深さ depth で全候補を読み、先頭を最善手にする。途中で止まったら false */
function iterate(lines: RootLine[], depth: number, alpha: number, beta: number): { score: number; done: boolean } {
  let best = -INF;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let v: number;
    if (i === 0) {
      v = searchRootMove(line, depth - 1, alpha, beta, false);
    } else {
      let reduction = 0;
      if (depth >= 4 && i > 3 && (line.move & 0x3f0000) === 0 && checkGiven[0] === 0) {
        reduction = Math.min(depth - 2, Math.max(0, LMR[((depth > 63 ? 63 : depth) << 6) | (i > 63 ? 63 : i)] - 1));
      }
      v = searchRootMove(line, depth - 1 - reduction, alpha, alpha + 1, true);
      if (!stopped && v > alpha && reduction > 0) v = searchRootMove(line, depth - 1, alpha, alpha + 1, true);
      if (!stopped && v > alpha && v < beta) v = searchRootMove(line, depth - 1, alpha, beta, false);
    }
    if (stopped) return { score: best, done: false };
    if (v > best) best = v;
    if (v > alpha) {
      keepLine(line, v);
      // 良い手が見つかるたびに先頭へ。途中で時間切れになっても先頭を指せばよい
      lines.splice(i, 1);
      lines.unshift(line);
      if (v >= beta) return { score: v, done: true };
      alpha = v;
    } else {
      line.score = v;
      line.exact = false;
    }
  }
  return { score: best, done: true };
}

/**
 * いまの局面を読む。合法手がなければ lines は空。
 * 時間が1msしかなくても、合法手があれば必ず1つは返す。
 */
export function searchPosition(limits: Limits): SearchOutcome {
  const start = limits.start ?? now();
  const moves = limits.only ? limits.only.slice() : legalMoves();
  const side = st[S_SIDE];
  generation = (generation + 1) & 63;
  if (limits.keepMemory) ageMemory();
  else clearMemory();
  nodes = 0;
  nodeLimit = limits.nodes ?? Infinity;
  deadline = start + limits.timeMs;
  stopped = false;
  blindSquare = limits.blind ?? 0;
  nullBlockedUntil = 0;
  excluded.fill(0);
  staticEvals.fill(NONE);
  played.fill(-1);
  checkGiven[0] = checkers() === 0 ? 0 : 1;
  if (checkGiven[0] === 0) staticEvals[0] = evaluate();

  // 時間がまったくなくてもまともな手になるよう、最初は損得だけで並べておく
  const lines: RootLine[] = moves
    .map((move) => {
      const quick = ((move & 0x3f0000) !== 0 && seeAtLeast(move, 1) ? 100 + SEE_VALUE[(move >> 16) & 7] : 0) +
        (history[fromTo(move, side)] >> 8) - (seeAtLeast(move, 0) ? 0 : 500);
      return { move, score: quick, exact: false, pv: [move], nodes: 0 };
    })
    .sort((a, b) => b.score - a.score);
  if (lines.length === 0) return { lines, depth: 0, nodes: 0 };

  // 候補の確かめ読みをするなら、その分の局面数を残しておく。候補の幅が広いほど多く要る
  const reserve = limits.window === undefined ? 1 : limits.window > 40 ? 0.5 : 0.75;
  // 時間切れ・局面数切れでも、最初の深さだけは終わらせる
  const realDeadline = deadline;
  const realNodes = nodeLimit * reserve;
  let reached = 0;
  let previous = 0;
  let stable = 0;
  const maxDepth = Math.min(limits.depth, MAX_PLY - 10);
  for (let depth = 1; depth <= maxDepth; depth++) {
    rootDepth = depth;
    deadline = depth === 1 ? Infinity : realDeadline;
    nodeLimit = depth === 1 ? Infinity : realNodes;
    const bestBefore = lines[0].move;
    let margin = 22;
    let alpha = depth >= 5 ? previous - margin : -INF;
    let beta = depth >= 5 ? previous + margin : INF;
    let result = { score: 0, done: false };
    for (const line of lines) line.nodes >>= 1;
    for (;;) {
      result = iterate(lines, depth, alpha, beta);
      if (!result.done) break;
      if (result.score <= alpha && alpha > -INF) {
        beta = (alpha + beta) >> 1;
        alpha = result.score - margin;
      } else if (result.score >= beta && beta < INF) {
        beta = result.score + margin;
      } else break;
      margin *= 3;
      if (margin > 600) {
        alpha = -INF;
        beta = INF;
      }
    }
    if (!result.done) break;
    reached = depth;
    previous = result.score;
    // 2番手以降は、時間をかけて否定した手ほど惜しい手なので先に読む
    const head = lines.shift()!;
    lines.sort((a, b) => b.nodes - a.nodes);
    lines.unshift(head);
    stable = head.move === bestBefore ? stable + 1 : 0;

    if (lines.length === 1 && depth >= 4) break;
    if (Math.abs(previous) >= MATE_BOUND && depth > 2 * Math.abs(mateDistance(previous)!) + 1) break;
    // 局面数で量を決めた読みは、見切りも局面数だけで決める。時計を混ぜると、混んだ端末で答えが変わる
    if (limits.nodes !== undefined ? nodes > realNodes * 0.7 : now() - start > limits.timeMs * (stable >= 6 ? 0.42 : 0.6)) break;
  }

  if (limits.window !== undefined && lines.length > 1) {
    deadline = start + (limits.totalMs ?? limits.timeMs);
    nodeLimit = limits.nodes ?? Infinity;
    stopped = false;
    refine(lines, Math.max(1, reached - (limits.shallower ?? 0)), limits.window);
  }
  blindSquare = 0;
  return { lines, depth: Math.max(1, reached), nodes };
}

/** 最善手との差が window 以内の手すべてに、同じ深さの本当の点を付けて良い順に並べる */
function refine(lines: RootLine[], depth: number, window: number): void {
  const head = lines[0];
  let best = head.score;
  if (!head.exact) {
    // 深さ1すら読めていないことはないが、上限のままなら読み直す
    const v = searchRootMove(head, depth - 1, -INF, INF, false);
    if (stopped) return;
    keepLine(head, v);
    best = v;
  }
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    // 詰みが見えているときに幅を広く取ると、下限が点の範囲を突き抜ける
    const floor = Math.max(-INF, best - window - 1);
    if (!line.exact && line.score <= floor) continue; // もう十分悪いと分かっている
    let v = floor === -INF ? INF : searchRootMove(line, depth - 1, floor, floor + 1, true);
    if (!stopped && v > floor) v = searchRootMove(line, depth - 1, floor, INF, false);
    if (stopped) {
      line.exact = false;
      line.score = Math.min(line.score, floor);
      for (let j = i + 1; j < lines.length; j++) lines[j].exact = false;
      break;
    }
    if (v > floor) {
      keepLine(line, v);
      if (v > best) best = v;
    } else {
      line.score = v;
      line.exact = false;
    }
  }
  lines.sort((a, b) => (a.exact === b.exact ? b.score - a.score : a.exact ? -1 : 1));
}

/**
 * 指定した手1つの本当の点。searchPosition の直後に同じ局面で呼ぶと、同じ深さで比べられる。
 * 局面数か時間が足りなければ、読み終えた一番深い結果を返す。
 */
export function scoreMove(move: number, depth: number, limits: { nodes: number; timeMs: number }): RootLine {
  const limit = now() + limits.timeMs;
  const line: RootLine = { move, score: 0, exact: false, pv: [move], nodes: 0 };
  nodes = 0;
  stopped = false;
  for (let d = Math.max(1, Math.min(depth, 4)); d <= depth; d++) {
    deadline = line.exact ? limit : Infinity;
    nodeLimit = line.exact ? limits.nodes : Infinity;
    rootDepth = d;
    const v = searchRootMove(line, d - 1, -INF, INF, false);
    if (stopped) break;
    keepLine(line, v);
  }
  return line;
}

/** 取り合いだけを読んだ点（手番側から） */
export function quietScore(): number {
  nodes = 0;
  nodeLimit = Infinity;
  deadline = Infinity;
  stopped = false;
  blindSquare = 0;
  checkGiven[0] = checkers() === 0 ? 0 : 1;
  return quiesce(-INF, INF, 0, 0);
}
