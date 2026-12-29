// 棋風の見分け方。候補手1つずつに「攻めっ気」「連携」などの度合いを付け、相手ごとの好みで点にする。
// ここで付く点は、読みの点が近い候補どうしの優先順位にだけ使う。実力は変えない。

import type { StyleWeights } from '../types';
import {
  ATT,
  ATT_BIT,
  BISHOP,
  DIRS,
  F_CASTLE,
  KING,
  KNIGHT,
  KNIGHT_DIRS,
  MAX_PLY,
  PAWN,
  QUEEN,
  ROOK,
  SEE_VALUE,
  S_CASTLE,
  S_GP,
  S_SIDE,
  board,
  capOf,
  checkers,
  count,
  flagOf,
  fromOf,
  genCaptures,
  givesCheck,
  isLegal,
  kingOf,
  legalMoves,
  list,
  makeMove,
  makeNull,
  mv,
  promoOf,
  see,
  st,
  toOf,
  typeOf,
  undo,
  unmakeMove,
  unmakeNull,
} from './board';

/** 好み1.0・度合い1.0のときの加点(センチポーン相当) */
const BONUS_SCALE = 45;

const clamp = (v: number, lo = -1, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
const rankFor = (s: number, side: number): number => (side === 0 ? (s >> 4) - 2 : 9 - (s >> 4));
const fileOf = (s: number): number => (s & 15) - 4;
const kingSteps = (a: number, b: number): number =>
  Math.max(Math.abs((a >> 4) - (b >> 4)), Math.abs((a & 15) - (b & 15)));

/** 盤全体の利きを数えた見取り図。速さは要らないので、読みやすさを優先して毎回作り直す */
class Survey {
  /** 利いている駒の数。白が先、黒は +192 */
  readonly hits = new Uint8Array(384);
  /** 利いている駒のうち一番安いものの種類。0 はなし */
  readonly cheapest = new Uint8Array(384);
  readonly mobility = [0, 0];

  take(): void {
    this.hits.fill(0);
    this.cheapest.fill(0);
    this.mobility[0] = 0;
    this.mobility[1] = 0;
    for (let type = PAWN; type <= KING; type++) {
      for (let side = 0; side < 2; side++) {
        const code = type | (8 << side);
        for (let i = 0; i < count[code]; i++) this.mark(list[(code << 4) + i], type, side);
      }
    }
  }

  private mark(s: number, type: number, side: number): void {
    const off = side * 192;
    const add = (t: number): void => {
      if (board[t] === 32) return;
      this.hits[off + t]++;
      if (this.cheapest[off + t] === 0) this.cheapest[off + t] = type;
      // ポーンに取られるマスへは事実上動けない
      if (type >= KNIGHT && type <= QUEEN && (board[t] & (8 << side)) === 0 && this.cheapest[(192 - off) + t] !== PAWN) {
        this.mobility[side]++;
      }
    };
    if (type === PAWN) {
      const f = side === 0 ? 16 : -16;
      add(s + f - 1);
      add(s + f + 1);
    } else if (type === KNIGHT) {
      for (const d of KNIGHT_DIRS) add(s + d);
    } else if (type === KING) {
      for (const d of DIRS) add(s + d);
    } else {
      for (let d = type === BISHOP ? 4 : 0; d < (type === ROOK ? 4 : 8); d++) {
        let t = s + DIRS[d];
        while (board[t] === 0) {
          add(t);
          t += DIRS[d];
        }
        add(t);
      }
    }
  }
}

const before = new Survey();
const after = new Survey();

/** side の駒を1つずつ見る。キングを除く */
function eachPiece(side: number, minType: number, visit: (s: number, type: number) => void): void {
  for (let type = minType; type <= QUEEN; type++) {
    const code = type | (8 << side);
    for (let i = 0; i < count[code]; i++) visit(list[(code << 4) + i], type);
  }
}

/** キングのまわり9マスへの利きの数 */
function ringHits(survey: Survey, attacker: number, king: number): number {
  let n = survey.hits[attacker * 192 + king];
  for (const d of DIRS) n += survey.hits[attacker * 192 + king + d];
  return n;
}

const CENTER = [0x57, 0x58, 0x67, 0x68]; // d4, e4, d5, e5
const WIDE = [0x46, 0x47, 0x48, 0x49, 0x56, 0x59, 0x66, 0x69, 0x76, 0x77, 0x78, 0x79];

function centerHold(survey: Survey, side: number): number {
  let n = 0;
  for (const s of CENTER) {
    n += survey.hits[side * 192 + s] - survey.hits[(side ^ 1) * 192 + s];
    if (board[s] !== 0) n += (board[s] & (8 << side)) !== 0 ? 1.5 : -1.5;
  }
  for (const s of WIDE) n += 0.25 * (survey.hits[side * 192 + s] - survey.hits[(side ^ 1) * 192 + s]);
  return n;
}

/** 相手の駒を直線上で縛っている数（ピンと串刺し）。取られるだけの駒は数えない */
function lineTactics(survey: Survey, side: number): number {
  const foe = 16 >> side;
  let n = 0;
  for (let type = BISHOP; type <= QUEEN; type++) {
    const code = type | (8 << side);
    for (let i = 0; i < count[code]; i++) {
      const s = list[(code << 4) + i];
      if (survey.hits[(side ^ 1) * 192 + s] > 0 && survey.hits[side * 192 + s] === 0) continue;
      for (let d = type === BISHOP ? 4 : 0; d < (type === ROOK ? 4 : 8); d++) {
        let t = s + DIRS[d];
        while (board[t] === 0) t += DIRS[d];
        const front = board[t];
        if ((front & foe) === 0) continue;
        t += DIRS[d];
        while (board[t] === 0) t += DIRS[d];
        const back = board[t];
        if ((back & foe) === 0) continue;
        const a = SEE_VALUE[front & 7];
        const b = SEE_VALUE[back & 7];
        if (a >= SEE_VALUE[KNIGHT] && b > a) n += (back & 7) === KING ? 1 : 0.7; // ピン
        else if (a > b && b >= SEE_VALUE[KNIGHT] && a > SEE_VALUE[type]) n += 0.8; // 串刺し
      }
    }
  }
  return n;
}

/** 相手がすぐ取って得をする最大の値（いまの手番側の取る手から） */
function bestCapture(): number {
  const base = MAX_PLY * 256;
  const end = genCaptures(base);
  const ck = checkers();
  let best = 0;
  for (let i = base; i < end; i++) {
    const m = mv[i];
    const v = see(m);
    if (v > best && isLegal(m, ck)) best = v;
  }
  return best;
}

/** 次の1手で詰ませる狙いがあるか。手番を渡して確かめる */
function threatensMate(): boolean {
  if (checkers() !== 0) return false;
  makeNull();
  let found = false;
  for (const m of legalMoves()) {
    if (!givesCheck(m)) continue;
    makeMove(m);
    found = legalMoves().length === 0;
    unmakeMove();
    if (found) break;
  }
  unmakeNull();
  return found;
}

/** 自分より高い駒、または守られていない駒への利き。値打ちで重みをつける */
function pressure(survey: Survey, side: number): number {
  let n = 0;
  eachPiece(side ^ 1, PAWN, (s, type) => {
    const by = survey.cheapest[side * 192 + s];
    if (by === 0) return;
    const guarded = survey.hits[(side ^ 1) * 192 + s] > 0;
    if (!guarded || SEE_VALUE[by] + 40 < SEE_VALUE[type]) n += SEE_VALUE[type] / 500;
  });
  return n;
}

function forkTargets(at: number, type: number, side: number, survey: Survey): number {
  const code = type | (8 << side);
  let n = 0;
  for (let t = PAWN; t <= KING; t++) {
    const foe = t | (16 >> side);
    for (let i = 0; i < count[foe]; i++) {
      const s = list[(foe << 4) + i];
      if ((ATT[s - at + 128] & ATT_BIT[code]) === 0) continue;
      if (type >= BISHOP && type <= QUEEN && !sees(at, s)) continue;
      const loose = survey.hits[(side ^ 1) * 192 + s] === 0;
      if (t === KING || SEE_VALUE[t] > SEE_VALUE[type] + 40 || (loose && t !== PAWN)) n++;
    }
  }
  return n;
}

function sees(a: number, b: number): boolean {
  for (const d of DIRS) {
    let t = a + d;
    while (board[t] === 0) t += d;
    if (t === b) return true;
  }
  return false;
}

const homeRow = (side: number): number => (side === 0 ? 2 : 9);
function undevelopedMinors(side: number): number {
  let n = 0;
  for (const type of [KNIGHT, BISHOP]) {
    const code = type | (8 << side);
    for (let i = 0; i < count[code]; i++) {
      const s = list[(code << 4) + i];
      if (s >> 4 === homeRow(side) && isMinorHome(type, fileOf(s))) n++;
    }
  }
  return n;
}
const isMinorHome = (type: number, file: number): boolean =>
  type === KNIGHT ? file === 1 || file === 6 : file === 2 || file === 5;

function isPassed(s: number, side: number): boolean {
  const foePawn = PAWN | (16 >> side);
  const step = side === 0 ? 16 : -16;
  for (const shift of [-1, 0, 1]) {
    for (let t = s + shift + step; board[t] !== 32; t += step) if (board[t] === foePawn) return false;
  }
  return true;
}

function weakPawns(side: number): number {
  const code = PAWN | (8 << side);
  const files = new Array<number>(10).fill(0);
  for (let i = 0; i < count[code]; i++) files[fileOf(list[(code << 4) + i]) + 1]++;
  let n = 0;
  for (let f = 1; f <= 8; f++) {
    if (files[f] > 1) n += files[f] - 1;
    if (files[f] > 0 && files[f - 1] === 0 && files[f + 1] === 0) n++;
  }
  return n;
}

/** 味方（ポーン以外）どうしで守り合っている数と、つながったルーク */
function teamwork(survey: Survey, side: number): number {
  let n = 0;
  eachPiece(side, KNIGHT, (s, type) => {
    const by = survey.cheapest[side * 192 + s];
    if (survey.hits[side * 192 + s] > (by === PAWN ? 1 : 0)) n++;
    if (type === ROOK) {
      const code = ROOK | (8 << side);
      for (let i = 0; i < count[code]; i++) {
        const other = list[(code << 4) + i];
        if (other !== s && (ATT[other - s + 128] & ATT_BIT[code]) !== 0 && sees(s, other)) n += 0.5;
      }
    }
  });
  return n;
}

/** 浮き駒（守りのない駒）。取られかけているほど重い */
function looseness(survey: Survey, side: number): number {
  let n = 0;
  eachPiece(side, PAWN, (s, type) => {
    if (survey.hits[side * 192 + s] > 0) return;
    const hit = survey.hits[(side ^ 1) * 192 + s] > 0;
    n += (type === PAWN ? 0.4 : 1) * (hit ? 1.6 : 1);
  });
  return n;
}

type Traits = Required<StyleWeights>;

/** 1手の特徴を測る。どの項目もおおむね -1..+1 に収める */
function traitsOf(m: number, side: number, quiet: Survey): Traits {
  const from = fromOf(m);
  const to = toOf(m);
  const type = typeOf(m);
  const cap = capOf(m);
  const promo = promoOf(m);
  const castle = flagOf(m) === F_CASTLE;
  const foe = side ^ 1;
  const foeKing = kingOf(foe);
  const ownKing = kingOf(side);
  const ply = st[S_GP];
  const exchange = see(m);
  const check = givesCheck(m);
  const homeMinors = undevelopedMinors(side);
  const opening = ply < 26 && homeMinors > 0;
  const passer = type === PAWN && isPassed(from, side);
  const last = ply > 0 ? undo[(ply - 1) << 4] : 0;
  const recapture = cap !== 0 && last !== 0 && capOf(last) !== 0 && toOf(last) === to;

  const ringBefore = ringHits(quiet, side, foeKing);
  const ownRingBefore = ringHits(quiet, foe, ownKing);
  const centerBefore = centerHold(quiet, side);
  const linesBefore = lineTactics(quiet, side);
  const pressureBefore = pressure(quiet, side);
  const teamBefore = teamwork(quiet, side);
  const looseBefore = looseness(quiet, side);
  const weakBefore = weakPawns(side);
  const rookHadCastle = (st[S_CASTLE] & (side === 0 ? 3 : 12)) !== 0;

  makeMove(m);
  after.take();
  const now = after;
  const offered = Math.max(0, bestCapture() - SEE_VALUE[cap]);
  const mateThreat = threatensMate();
  const kingNow = kingOf(side);
  const ringGain = ringHits(now, side, foeKing) - ringBefore;
  const forks = promo ? 0 : forkTargets(to, type, side, now);
  const safeThere = now.hits[foe * 192 + to] === 0 || exchange >= 0;
  const t: Traits = {
    aggression: 0, queenEarly: 0, trades: 0, development: 0, kingSafety: 0, coordination: 0, knights: 0, pins: 0,
    sacrifice: 0, threats: 0, checks: 0, solidity: 0, pawnPush: 0, center: 0, restriction: 0,
  };

  // 攻め: 相手キングのまわりへの利き、キングへの接近、キング側へのポーンの突撃
  t.aggression = ringGain / 3;
  if (type >= KNIGHT && type <= QUEEN) t.aggression += (kingSteps(from, foeKing) - kingSteps(to, foeKing)) / 5;
  if (type === PAWN && Math.abs(fileOf(to) - fileOf(foeKing)) <= 1 && Math.abs(fileOf(to) - fileOf(kingNow)) > 2) {
    t.aggression += 0.5;
  }

  // クイーンの早出し: 小駒が出そろう前にクイーンを動かす。得な取りや取り返しは早出しとは呼ばない
  if (ply < 30 && homeMinors >= 2) {
    if (type === QUEEN && exchange < 100 && !recapture) t.queenEarly = 1;
    else if (type === PAWN && quietQueenHome(side) && opensQueen(from, side)) t.queenEarly = 0.3;
  }

  // 交換: 同じくらいの値段の駒を取る、または取らせる形にする
  if (cap >= KNIGHT && Math.abs(exchange) <= 60) t.trades = 1;
  else if (cap === PAWN && Math.abs(exchange) <= 30 && type === PAWN) t.trades = 0.3;
  else if (type >= KNIGHT && type <= QUEEN && now.cheapest[foe * 192 + to] === type && offered <= 60) t.trades = 0.5;

  // 展開: 小駒を初期位置から出す。同じ駒を何度も動かす、端のポーンを突く、は遅い
  if (opening) {
    if (castle) t.development = 0.8;
    else if ((type === KNIGHT || type === BISHOP) && from >> 4 === homeRow(side) && isMinorHome(type, fileOf(from))) {
      const rim = fileOf(to) === 0 || fileOf(to) === 7;
      t.development = rim ? 0.4 : 1;
    } else if (type === PAWN) t.development = fileOf(from) === 3 || fileOf(from) === 4 ? 0.4 : -0.3;
    else if (type === KING) t.development = -1;
    else if (cap === 0 && !check) t.development = type === QUEEN ? -0.5 : -0.4;
  }

  // 自分のキングの安全
  if (castle) t.kingSafety = 1;
  else {
    t.kingSafety = clamp((ownRingBefore - ringHits(now, foe, kingNow)) / 4, -0.6, 0.6);
    if (type === KING && rookHadCastle && ply < 40) t.kingSafety -= 0.8;
    if (type === PAWN && kingSteps(from, ownKing) <= 1 && ply < 60) t.kingSafety -= 0.4;
  }

  t.coordination = (teamwork(now, side) - teamBefore) / 2;

  if (type === KNIGHT) {
    const ring = Math.max(Math.abs(fileOf(to) - 3.5), Math.abs((to >> 4) - 5.5)) - 0.5;
    t.knights = 0.35 + 0.12 * (2 - ring) + (safeThere && forks >= 2 ? 0.8 : 0);
    if (cap === KNIGHT || (cap === BISHOP && exchange <= 40)) t.knights -= 0.4;
  }

  t.pins = lineTactics(now, side) - linesBefore;

  // 犠牲: 差し引きで駒を差し出している量。候補に残っている時点で、読みの上では見返りがある
  if (offered >= 80) t.sacrifice = Math.min(1, offered / 300);

  t.threats = (pressure(now, side) - pressureBefore) / 1.5 + (mateThreat ? 0.8 : 0);
  if (safeThere && forks >= 2 && type !== KNIGHT) t.threats += 0.4;

  if (check) t.checks = offered >= 200 ? 0.4 : 1;

  t.solidity = (looseBefore - looseness(now, side)) / 2 + (weakBefore - weakPawns(side)) * 0.4 - (offered >= 80 ? 0.6 : 0);

  if (type === PAWN) {
    const rank = rankFor(to, side);
    t.pawnPush = promo ? 1 : 0.25 + (rank >= 4 ? 0.15 * (rank - 3) : 0) + (passer ? 0.5 : 0);
  }

  t.center = (centerHold(now, side) - centerBefore) / 4;
  // 相手の動ける手がどれだけ減ったか
  t.restriction = (quiet.mobility[foe] - now.mobility[foe]) / 8;

  unmakeMove();
  for (const key of Object.keys(t) as (keyof Traits)[]) t[key] = clamp(t[key]);
  return t;
}

const quietQueenHome = (side: number): boolean => board[(homeRow(side) << 4) | 7] === (QUEEN | (8 << side));
/** クイーンの通り道(d列かe列かc列)を開けるポーンか */
const opensQueen = (from: number, side: number): boolean =>
  rankFor(from, side) === 1 && fileOf(from) >= 2 && fileOf(from) <= 4;

/** 棋風による加点(センチポーン相当)。いまの局面の候補手に対して呼ぶ */
export function styleBonuses(moves: readonly number[], style: StyleWeights): number[] {
  const wanted = (Object.keys(style) as (keyof StyleWeights)[]).filter((k) => style[k]);
  if (wanted.length === 0) return moves.map(() => 0);
  const side = st[S_SIDE];
  before.take();
  return moves.map((m) => {
    const traits = traitsOf(m, side, before);
    let sum = 0;
    for (const key of wanted) sum += style[key]! * traits[key];
    return sum * BONUS_SCALE;
  });
}

/** テストと調整用に、1手の特徴をそのまま見る */
export function inspectMove(m: number): Traits {
  before.take();
  return traitsOf(m, st[S_SIDE], before);
}
