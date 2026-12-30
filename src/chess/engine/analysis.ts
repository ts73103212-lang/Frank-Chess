// 指すためではなく「教えるため」の読み。狙いの説明、良い手の紹介、1手の採点、負けた対局のふり返り。
// 子どもや初心者に見せるものなので、間違った警告を出さないことを一番大事にしている。

import { Game, START_FEN } from '../rules';
import { LOST_CP } from '../types';
import type {
  Color,
  Effort,
  GameRef,
  MoveJudge,
  PieceType,
  SuggestTag,
  Suggestion,
  Threat,
  TryGrade,
  TryResult,
  TurningPoint,
  TurningTheme,
} from '../types';
import {
  ATT,
  ATT_BIT,
  BISHOP,
  DIRS,
  F_CASTLE,
  F_EP,
  KING,
  KNIGHT,
  PAWN,
  QUEEN,
  ROOK,
  SEE_VALUE,
  SQ64,
  S_GP,
  S_SIDE,
  board,
  capOf,
  checkers,
  count,
  flagOf,
  fromOf,
  fromUci,
  givesCheck,
  isAttacked,
  kingOf,
  legalMoves,
  list,
  loadLine,
  makeMove,
  makeNull,
  promoOf,
  see,
  st,
  toOf,
  toUci,
  typeOf,
  unmakeMove,
  unmakeNull,
  DOUBLE_CHECK,
} from './board';
import { evaluate } from './eval';
import { publicScore, winChance } from './score';
import { MATE, MATE_BOUND, type RootLine, clearMemory, mateDistance, resetTable, scoreMove, searchPosition } from './search';

const TYPE_NAMES = ' pnbrqk';
const nameOf = (type: number): PieceType => TYPE_NAMES[type] as PieceType;

/** 詰みの点を、駒の損得と同じ物差しで比べられる大きさに縮める */
const flatten = (score: number): number => Math.max(-2000, Math.min(2000, score));

/**
 * 教えるための読みも、相手の強さと同じく、局面の数で量を決める。
 * 時間で決めると、端末の速さやそのときの混み具合で、同じ局面でも答えが変わってしまう。
 * timeMs は、遅い端末で待たせすぎないための上限で、ふだんは届かない。
 */
export const EFFORT = {
  threats: { nodes: 160_000, timeMs: 1600 },
  suggest: { nodes: 240_000, timeMs: 2000 },
  judge: { nodes: 160_000, timeMs: 1200 },
  evaluate: { nodes: 80_000, timeMs: 800 },
  tryMove: { nodes: 160_000, timeMs: 1600 },
  review: { nodes: 2_400_000, timeMs: 10_000 },
} satisfies Record<string, Effort>;

const effortOf = (kind: keyof typeof EFFORT, ask: Partial<Effort>): Effort => ({
  nodes: ask.nodes ?? EFFORT[kind].nodes,
  timeMs: ask.timeMs ?? EFFORT[kind].timeMs,
});
const part = (e: Effort, k: number): Effort => ({ nodes: Math.round(e.nodes * k), timeMs: e.timeMs * k });

/** まっさらな記憶から始める。直前に何を読んでいても、同じ局面には同じ答えを返すため */
function fresh(megabytes = 4): void {
  resetTable(megabytes);
  clearMemory();
}

function load(ref: GameRef): void {
  loadLine(ref.startFen ?? START_FEN, ref.moves);
}

// ---------------------------------------------------------------- 形勢

export function evaluatePosition(ref: GameRef & Partial<Effort>): { scoreCp: number; mateIn?: number } {
  fresh();
  load(ref);
  const sign = st[S_SIDE] === 0 ? 1 : -1;
  if (legalMoves().length === 0) return checkers() !== 0 ? { scoreCp: sign * -100000, mateIn: 0 } : { scoreCp: 0 };
  const best = searchPosition({ depth: 60, ...effortOf('evaluate', ref) }).lines[0];
  const mate = mateDistance(best.score);
  const result: { scoreCp: number; mateIn?: number } = { scoreCp: sign * publicScore(best.score) };
  if (mate !== undefined) result.mateIn = sign * mate;
  return result;
}

// ---------------------------------------------------------------- 両取りの見分け

interface Target {
  square: number;
  type: number;
}

/**
 * at にいる駒が同時に狙っている、値打ちのある相手の駒。
 * 自分より高い駒、守られていない駒、キングだけを数える。串刺しの後ろの駒も含める。
 */
function strikes(at: number): Target[] {
  const code = board[at];
  const type = code & 7;
  const side = code & 8 ? 0 : 1;
  const foe = 16 >> side;
  const out: Target[] = [];
  const consider = (s: number, behind: boolean): void => {
    const t = board[s] & 7;
    const worth = t === KING || SEE_VALUE[t] > SEE_VALUE[type] + 40 || (t !== PAWN && !isAttacked(s, side ^ 1));
    if (worth && (!behind || t !== PAWN)) out.push({ square: s, type: t });
  };
  if (type >= BISHOP && type <= QUEEN) {
    for (let d = type === BISHOP ? 4 : 0; d < (type === ROOK ? 4 : 8); d++) {
      let s = at + DIRS[d];
      while (board[s] === 0) s += DIRS[d];
      if ((board[s] & foe) === 0) continue;
      const front = board[s] & 7;
      consider(s, false);
      if (front === PAWN) continue;
      s += DIRS[d];
      while (board[s] === 0) s += DIRS[d];
      if ((board[s] & foe) !== 0 && SEE_VALUE[board[s] & 7] < SEE_VALUE[front]) consider(s, true);
    }
    return out;
  }
  for (let t = PAWN; t <= KING; t++) {
    for (let i = 0; i < count[t | foe]; i++) {
      const s = list[((t | foe) << 4) + i];
      if ((ATT[s - at + 128] & ATT_BIT[code]) !== 0) consider(s, false);
    }
  }
  return out;
}

/**
 * side の駒が from から動いて道が開いたとき、後ろに控えていた味方が新しく狙う駒（開き攻撃・開き王手）。
 * 指したあとの盤で呼ぶ。
 */
function unveiled(from: number, to: number, side: number): Target[] {
  const out: Target[] = [];
  for (let d = 0; d < 8; d++) {
    let s = from + DIRS[d];
    while (board[s] === 0) s += DIRS[d];
    const code = board[s];
    if (s === to || (code & (8 << side)) === 0 || (code & 7) < BISHOP || (code & 7) > QUEEN) continue;
    if ((ATT[from - s + 128] & ATT_BIT[code]) === 0) continue;
    let t = from - DIRS[d];
    while (board[t] === 0) t -= DIRS[d];
    if (t === to || (board[t] & (16 >> side)) === 0) continue;
    const type = board[t] & 7;
    if (type === KING || SEE_VALUE[type] > SEE_VALUE[code & 7] + 40 || (type !== PAWN && !isAttacked(t, side ^ 1))) {
      out.push({ square: t, type });
    }
  }
  return out;
}

const publicTargets = (targets: Target[]): Threat['targets'] =>
  targets.map((t) => ({ square: SQ64[t.square], type: nameOf(t.type) }));

const victimSquare = (m: number): number =>
  flagOf(m) === F_EP ? toOf(m) + (typeOf(m) === PAWN && toOf(m) > fromOf(m) ? -16 : 16) : toOf(m);

// ---------------------------------------------------------------- 狙い

/** 手番側がこのまま何もしなければ、相手が何をしてくるか */
export function findThreats(ref: GameRef & Partial<Effort> & { max?: number }): Threat[] {
  fresh();
  load(ref);
  const effort = effortOf('threats', ref);
  const max = ref.max ?? 3;
  if (legalMoves().length === 0) return [];
  const found = checkers() !== 0 ? threatsInCheck(effort) : threatsAfterPass(effort);
  const rank = (t: Threat): number => (t.kind === 'check' ? 3e5 : t.kind === 'mate' ? 2e5 - (t.mateIn ?? 0) : t.lossCp);
  return found.sort((a, b) => rank(b) - rank(a)).slice(0, max);
}

function describeThreat(kind: Threat['kind'], m: number, targets: Target[], lossCp: number): Threat {
  return {
    kind,
    uci: toUci(m),
    from: SQ64[fromOf(m)],
    to: SQ64[toOf(m)],
    attacker: nameOf(typeOf(m)),
    targets: publicTargets(targets),
    lossCp: Math.round(lossCp),
  };
}

/** 王手されているときは、まずその王手のことを伝える */
function threatsInCheck(effort: Effort): Threat[] {
  const side = st[S_SIDE];
  const king = kingOf(side);
  const out: Threat[] = [];
  const ck = checkers();
  const givers: number[] = [];
  for (let type = PAWN; type <= QUEEN; type++) {
    const code = type | (16 >> side);
    for (let i = 0; i < count[code]; i++) {
      const s = list[(code << 4) + i];
      if (ck === DOUBLE_CHECK ? givesCheckFrom(s, king) : s === ck) givers.push(s);
    }
  }
  for (const s of givers) {
    const m = s | (king << 8) | ((board[s] & 7) << 24);
    out.push(describeThreat('check', m, [{ square: king, type: KING }], 0));
  }

  const standing = evaluate();
  const best = searchPosition({ depth: 40, ...effort }).lines[0];
  const mate = mateDistance(best.score);
  if (mate !== undefined && mate < 0 && mate >= -3 && best.pv.length > 1) {
    const t = describeThreat('mate', best.pv[1], [{ square: king, type: KING }], 100000 - (MATE + best.score));
    out.push({ ...t, mateIn: -mate });
    return out;
  }
  // 王手をかけている駒が、逃げたあとに別の駒を取る（王手と両取り）
  const loss = standing - best.score;
  for (const s of givers) {
    const others = strikes(s).filter((t) => t.type !== KING);
    if (loss < 150 || others.length === 0 || best.pv.length < 2) continue;
    const next = best.pv[1];
    if (fromOf(next) !== s || !others.some((t) => t.square === toOf(next))) continue;
    out.push(describeThreat('fork', next, [{ square: king, type: KING }, ...others], loss));
  }
  return out;
}

function givesCheckFrom(s: number, king: number): boolean {
  const code = board[s];
  if ((ATT[king - s + 128] & ATT_BIT[code]) === 0) return false;
  if ((code & 7) < BISHOP) return true;
  return DIRS.some((d) => {
    let t = s + d;
    while (board[t] === 0) t += d;
    return t === king;
  });
}

/** 手番を相手に渡して、本当に損をする手だけを拾う */
function threatsAfterPass(effort: Effort): Threat[] {
  const start = performance.now();
  const side = st[S_SIDE];
  const mine = flatten(searchPosition({ depth: 40, ...part(effort, 0.35) }).lines[0].score);
  const still = flatten(evaluate());
  // 損の基準になる「何も起きないとき」の形勢。自分に大きな得のある手が残っているときは、
  // それを逃した分まで「狙われている」と数えてしまわないよう、いまの駒の損得を使う
  const calm = mine > still + 120 ? still : Math.max(mine, still);

  makeNull();
  const { nodes, timeMs } = part(effort, 0.62);
  const outcome = searchPosition({ depth: 40, nodes, timeMs: timeMs / 2, totalMs: timeMs, window: 700, shallower: 3, keepMemory: true });
  const left = (): number => effort.timeMs - (performance.now() - start);
  const lines = outcome.lines.filter((l) => l.exact);
  const top = lines.length > 0 ? flatten(lines[0].score) : 0;
  const out: Threat[] = [];
  const taken = new Set<number>();
  const has = (kind: Threat['kind']): boolean => out.some((t) => t.kind === kind);

  for (const line of lines) {
    const m = line.move;
    const mate = mateDistance(line.score);
    // 4手以上先の詰みは、いま伝えても分かりにくい。駒の損得のほうで伝える
    if (mate !== undefined && mate > 0 && mate <= 3) {
      if (has('mate')) continue;
      const t = describeThreat('mate', m, [{ square: kingOf(side), type: KING }], 100000 - (MATE - line.score));
      out.push({ ...t, mateIn: mate });
      continue;
    }
    const cost = Math.min(calm + flatten(line.score), 2000);
    const gain = capOf(m) !== 0 || promoOf(m) !== 0 ? see(m) : 0;
    /** 相手にとって一番良い手か、それに近い手か */
    const favourite = flatten(line.score) >= top - 60;

    if (promoOf(m) !== 0) {
      if (gain >= 250 && !has('promotion')) {
        const targets = capOf(m) !== 0 ? [{ square: toOf(m), type: capOf(m) }] : [];
        out.push(describeThreat('promotion', m, targets, Math.max(cost, gain)));
      }
      continue;
    }
    // 取ったついでに両取りになる手は、両取りのほうを伝える
    if (cost >= 150 && Math.min(mine + flatten(line.score), 2000) >= 120) {
      const fork = forkThreat(line, cost, left);
      if (fork && cost >= gain + 120) {
        if (!out.some((t) => t.kind === 'fork' && t.to === fork.to)) out.push(fork);
        continue;
      }
    }
    // 取ると見かけほど得にならない手は、相手の本命でないかぎり狙いとは呼ばない。
    // 逆に差し引きでは五分でも、相手がすぐにでも取りたい駒があるなら知らせる
    const real = cost >= (favourite ? 60 : Math.max(80, gain * 0.6));
    if (gain >= 80 && (real || (favourite && gain >= 250))) {
      const square = victimSquare(m);
      if (taken.has(square)) continue;
      taken.add(square);
      out.push(describeThreat('capture', m, [{ square, type: capOf(m) }], cost >= 60 ? cost : gain));
    }
  }
  // 昇格まであと1歩のポーンは、取り合いの計算には出てこないので別に見る
  if (!has('promotion')) {
    for (const line of lines) {
      const m = line.move;
      if (typeOf(m) !== PAWN || promoOf(m) !== 0 || line.pv.length < 3) continue;
      const again = line.pv[2];
      const cost = calm + flatten(line.score);
      if (promoOf(again) !== 0 && fromOf(again) === toOf(m) && cost >= 200) {
        out.push(describeThreat('promotion', m, [], cost));
        break;
      }
    }
  }
  unmakeNull();
  return out;
}

/** 両取りの確認: 動いた駒が2つ以上を狙い、最善の受けのあとでも実際に1つ取れる */
function forkThreat(line: RootLine, cost: number, left: () => number): Threat | null {
  const m = line.move;
  if (see(m) < -20) return null;
  makeMove(m);
  const targets = strikes(toOf(m));
  for (const t of unveiled(fromOf(m), toOf(m), st[S_SIDE] ^ 1)) {
    if (!targets.some((x) => x.square === t.square)) targets.push(t);
  }
  let proven = false;
  if (targets.length >= 2) {
    let pv = line.pv.slice(1);
    if (pv.length < 2 && left() > 5) {
      pv = searchPosition({ depth: 6, nodes: 10_000, timeMs: Math.min(200, left()), keepMemory: true }).lines[0]?.pv ?? [];
    }
    if (pv.length >= 2 && capOf(pv[1]) !== 0) {
      makeMove(pv[0]);
      proven = see(pv[1]) >= 100;
      unmakeMove();
      // 開き王手などでは、守りのついた駒が取られることもある。取られる駒は必ず入れておく
      const victim = toOf(pv[1]);
      if (proven && !targets.some((t) => t.square === victim)) targets.push({ square: victim, type: capOf(pv[1]) });
    }
  }
  unmakeMove();
  return proven ? describeThreat('fork', m, targets, cost) : null;
}

// ---------------------------------------------------------------- 良い手の紹介

/** 相手がすぐ取って得をする、自分の駒 */
function hanging(side: number): { square: number; loss: number }[] {
  const turn = st[S_SIDE];
  if (turn === side) {
    if (checkers() !== 0) return [];
    makeNull();
  }
  const worst = new Map<number, number>();
  for (const m of legalMoves()) {
    if (capOf(m) === 0) continue;
    const loss = see(m);
    const square = victimSquare(m);
    if (loss >= 80 && loss > (worst.get(square) ?? 0)) worst.set(square, loss);
  }
  if (turn === side) unmakeNull();
  return [...worst].map(([square, loss]) => ({ square, loss }));
}

export function suggestMoves(ref: GameRef & Partial<Effort> & { count?: number }): Suggestion[] {
  fresh();
  load(ref);
  const { nodes, timeMs } = effortOf('suggest', ref);
  const wanted = ref.count ?? 3;
  if (legalMoves().length === 0) return [];
  const outcome = searchPosition({ depth: 40, nodes, timeMs: timeMs * 0.45, totalMs: timeMs, window: 130, shallower: 2 });
  const lines = outcome.lines.filter((l) => l.exact);
  if (lines.length === 0) lines.push(outcome.lines[0]);
  const side = st[S_SIDE];
  const inDanger = hanging(side);
  const top = lines[0].score;
  return lines
    .filter((l) => top < MATE_BOUND || l.score >= MATE_BOUND)
    .map((l) => ({ line: l, tags: tagsFor(l, side, inDanger) }))
    // 点がほぼ同じなら、理由を言葉にしやすい手を先に見せる
    .sort((a, b) => b.line.score + clarity(b.tags) - (a.line.score + clarity(a.tags)))
    .slice(0, wanted)
    .map(({ line, tags }) => {
      const s: Suggestion = { uci: toUci(line.move), scoreCp: publicScore(line.score), tags };
      const mate = mateDistance(line.score);
      if (mate !== undefined) s.mateIn = mate;
      return s;
    });
}

const clarity = (tags: SuggestTag[]): number =>
  tags.includes('win-piece') || tags.includes('castle') ? 15 : tags.includes('develop') || tags.includes('escape') ? 10 : tags[0] === 'solid' ? 0 : 5;

function tagsFor(line: RootLine, side: number, inDanger: { square: number; loss: number }[]): SuggestTag[] {
  const m = line.move;
  const tags: SuggestTag[] = [];
  const type = typeOf(m);
  const to = toOf(m);
  const ply = st[S_GP];
  const mate = mateDistance(line.score);
  if (mate !== undefined && mate > 0) tags.push('mate');
  const gain = see(m);
  if (capOf(m) !== 0 && gain >= 80) tags.push('win-piece');
  if (promoOf(m) !== 0) tags.push('promote');
  if (givesCheck(m)) tags.push('check');
  if (flagOf(m) === F_CASTLE) tags.push('castle');

  const saved = inDanger.find((d) => d.square === fromOf(m));
  makeMove(m);
  const still = hanging(side);
  const targets = strikes(to);
  const threatens = hanging(side ^ 1).filter((d) => d.square !== to);
  unmakeMove();
  if (saved && !still.some((d) => d.square === to)) tags.push('escape');
  if (inDanger.some((d) => d.square !== fromOf(m) && !still.some((s) => s.square === d.square))) tags.push('defend');
  const next = line.pv[2];
  if (targets.length >= 2 && gain >= -20 && next !== undefined && fromOf(next) === to && targets.some((t) => t.square === toOf(next))) {
    tags.push('fork');
  }

  const home = side === 0 ? 2 : 9;
  const homeFile = (fromOf(m) & 15) - 4;
  if (ply < 30 && fromOf(m) >> 4 === home && ((type === KNIGHT && (homeFile === 1 || homeFile === 6)) || (type === BISHOP && (homeFile === 2 || homeFile === 5)))) {
    tags.push('develop');
  }
  const file = (to & 15) - 4;
  const row = to >> 4;
  if (ply < 40 && (row === 5 || row === 6) && (file === 3 || file === 4) && type !== QUEEN && type !== KING) tags.push('center');
  const rank = side === 0 ? row - 2 : 9 - row;
  if (type === PAWN && promoOf(m) === 0 && rank >= 5) tags.push('promote');
  if (threatens.length > 0 && !tags.includes('fork')) tags.push('attack');
  if (tags.length === 0) tags.push('solid');
  return tags;
}

// ---------------------------------------------------------------- 直前の1手の採点

export function judgeLastMove(ref: GameRef & Partial<Effort>): MoveJudge {
  if (ref.moves.length === 0) throw new Error('まだ1手も指されていません');
  fresh();
  load({ startFen: ref.startFen, moves: ref.moves.slice(0, -1) });
  const played = fromUci(ref.moves[ref.moves.length - 1]);
  if (played === 0) throw new Error(`${ref.moves[ref.moves.length - 1]} は指せません`);
  const pair = comparePlayed(played, effortOf('judge', ref));
  const result: MoveJudge = {
    bestCp: publicScore(pair.best.score),
    playedCp: publicScore(pair.played.score),
    lossCp: Math.max(0, flatten(pair.best.score) - flatten(pair.played.score)),
    bestUci: toUci(pair.best.move),
  };
  if (pair.played.pv.length > 1) result.replyUci = toUci(pair.played.pv[1]);
  const mate = mateDistance(pair.played.score);
  if (mate !== undefined && mate < 0) result.allowsMateIn = -mate;
  return result;
}

/** 最善手と実際の手を、同じ深さの本当の点で並べる */
function comparePlayed(played: number, effort: Effort): { best: RootLine; played: RootLine; nodes: number } {
  const outcome = searchPosition({ depth: 40, ...part(effort, 0.6) });
  const best = outcome.lines[0];
  if (best.move === played) return { best, played: best, nodes: outcome.nodes };
  const line = scoreMove(played, outcome.depth, part(effort, 0.4));
  const nodes = outcome.nodes + line.nodes;
  // 指した手の方が良く見えたなら、最善手の側の読み落とし。損はなかったことにする
  return line.score > best.score ? { best: line, played: line, nodes } : { best, played: line, nodes };
}

// ---------------------------------------------------------------- 負けた対局のふり返り

/** 言葉で説明しやすい失敗ほど、学びになる */
const LESSON: Record<TurningTheme, number> = {
  'allowed-mate': 1.25,
  'missed-mate': 1.15,
  'hung-piece': 1.3,
  'missed-capture': 1.1,
  fork: 1.2,
  positional: 0.55,
};

export function reviewGame(
  ref: GameRef & Partial<Effort> & { playerColor: Color; max?: number },
  onProgress?: (done: number, total: number) => void,
): TurningPoint[] {
  const max = ref.max ?? 2;
  const effort = effortOf('review', ref);
  const n = ref.moves.length;
  const player = ref.playerColor === 'w' ? 0 : 1;
  const start = performance.now();
  /** ここまでに読んだ局面の数 */
  let spent = 0;
  fresh(16);

  load({ startFen: ref.startFen, moves: [] });
  const firstSide = st[S_SIDE];
  const isPlayers = (ply: number): boolean => ((ply & 1) ^ firstSide) === player;
  const shortlist = Math.max(4, max * 3);
  const total = n + 1 + shortlist;

  // 1回目: 終わりから初手へさかのぼって全局面をざっと読む。先の局面の読みが置換表に残っているので、
  // 前から順に読むより、少ない時間で「どこで流れが変わったか」が正確に分かる
  const scores = new Array<number>(n + 1).fill(0);
  const slice = part(effort, 0.5 / (n + 1));
  slice.nodes = Math.min(GLANCE, slice.nodes);
  for (let i = n; i >= 0; i--) {
    load({ startFen: ref.startFen, moves: ref.moves.slice(0, i) });
    const sign = st[S_SIDE] === player ? 1 : -1;
    if (legalMoves().length === 0) scores[i] = checkers() !== 0 ? sign * -MATE : 0;
    else {
      const outcome = searchPosition({ depth: 30, ...slice, keepMemory: true });
      scores[i] = sign * outcome.lines[0].score;
      spent += outcome.nodes;
    }
    onProgress?.(n + 1 - i, total);
  }

  const drops: { ply: number; drop: number }[] = [];
  const slips: { ply: number; drop: number }[] = [];
  for (let ply = 0; ply < n; ply++) {
    if (!isPlayers(ply)) continue;
    const drop = winChance(scores[ply]) - winChance(scores[ply + 1]);
    const loss = flatten(scores[ply]) - flatten(scores[ply + 1]);
    if (drop > 0.05 && scores[ply] > -650) drops.push({ ply, drop: drop * playable(scores[ply]) });
    // 勝敗には響かなくなった後の失敗。分岐点が足りないときの控えにする
    else if (loss >= SLIP * 0.7 && scores[ply] > -MATE_BOUND) slips.push({ ply, drop: loss });
  }
  drops.sort((a, b) => b.drop - a.drop);
  slips.sort((a, b) => b.drop - a.drop);

  // 2回目: 落ち込みの大きい順に、最善手と実際の手をじっくり比べる
  const points: { point: TurningPoint; value: number }[] = [];
  const spare: { point: TurningPoint; value: number }[] = [];
  const picks = [...drops, ...slips].slice(0, shortlist);
  for (let k = 0; k < picks.length; k++) {
    const waiting = picks.length - k;
    const { point, nodes } = examine(ref, picks[k].ply, {
      nodes: Math.max(GLANCE, Math.round((effort.nodes - spent) / waiting)),
      timeMs: Math.max(60, (effort.timeMs - (performance.now() - start)) / waiting),
    });
    spent += nodes;
    // 言葉で説明しにくい場面は、はっきり流れが変わったときだけ取り上げる
    if (point && point.winDrop >= (point.theme === 'positional' ? 0.12 : 0.08)) {
      points.push({ point, value: point.winDrop * LESSON[point.theme] * playable(point.bestCp) });
    } else if (point && point.theme !== 'positional') {
      const loss = flatten(point.bestCp) - flatten(point.playedCp);
      if (loss >= SLIP) spare.push({ point, value: loss * LESSON[point.theme] });
    }
    onProgress?.(n + 1 + Math.round(((k + 1) * shortlist) / picks.length), total);
  }
  onProgress?.(total, total);

  points.sort((a, b) => b.value - a.value);
  spare.sort((a, b) => b.value - a.value);
  const chosen: TurningPoint[] = [];
  // 1つの崩れの中の連続したミスばかりにならないよう、離れた場面を優先する。
  // 早くに大きく崩れた一局では2つ目が見つかりにくいので、足りない分は、駒を失った場面から補う
  for (const [list, gap] of [[points, 8], [points, 4], [spare, 4]] as const) {
    for (const { point } of list) {
      if (chosen.length >= max) break;
      if (chosen.every((c) => Math.abs(c.ply - point.ply) >= gap)) chosen.push(point);
    }
  }
  return chosen.sort((a, b) => a.ply - b.ply);
}

/** 1局面をざっと見るときに読む局面の数 */
const GLANCE = 18_000;
/** 勝敗が決まった後でも、これだけの損(百分の一ポーン)なら、覚えておく値打ちがある */
const SLIP = 150;

/** まだ勝負になっていた局面ほど大きい重み */
const playable = (score: number): number => 0.35 + 0.65 * Math.min(1, winChance(score) * 1.6);

function examine(ref: GameRef, ply: number, effort: Effort): { point: TurningPoint | null; nodes: number } {
  const moves = ref.moves.slice(0, ply);
  load({ startFen: ref.startFen, moves });
  const played = fromUci(ref.moves[ply]);
  if (played === 0) return { point: null, nodes: 0 };
  const { nodes, ...pair } = comparePlayed(played, effort);
  if (pair.best.move === played) return { point: null, nodes };
  const { theme, focus } = themeOf(pair.best, pair.played);
  const point: TurningPoint = {
    ply,
    fen: Game.fromMoves(ref.startFen, moves).fen(),
    played: toUci(played),
    best: toUci(pair.best.move),
    bestLine: pair.best.pv.map(toUci),
    refutation: pair.played.pv.slice(1).map(toUci),
    bestCp: publicScore(pair.best.score),
    playedCp: publicScore(pair.played.score),
    winDrop: winChance(pair.best.score) - winChance(pair.played.score),
    theme,
    focus,
  };
  return { point, nodes };
}

interface Spoils {
  /** 差し引きの得（指した側から見て） */
  net: number;
  /** 取った中で一番高い駒の、手順が始まる前のマス */
  square: number;
  value: number;
}

/**
 * 手順の先頭から数手をたどり、先に指す側がどれだけ駒を得るかを数える。
 * 取り合いの途中で数えるのをやめると片方だけ得に見えるので、落ち着くところまで追う。
 */
function spoilsOf(line: readonly number[], first: number): Spoils {
  const result: Spoils = { net: 0, square: 0, value: 0 };
  const origin = new Map<number, number>();
  for (let i = first; i < line.length; i++) {
    const m = line[i];
    const mine = (i - first) % 2 === 0;
    if (i - first >= 6 && capOf(m) === 0) break;
    const value = SEE_VALUE[capOf(m)] + (promoOf(m) !== 0 ? SEE_VALUE[promoOf(m)] - SEE_VALUE[PAWN] : 0);
    result.net += mine ? value : -value;
    if (mine && capOf(m) !== 0 && SEE_VALUE[capOf(m)] > result.value) {
      const at = victimSquare(m);
      result.value = SEE_VALUE[capOf(m)];
      result.square = origin.get(at) ?? at;
    }
    origin.set(toOf(m), origin.get(fromOf(m)) ?? fromOf(m));
    origin.delete(fromOf(m));
  }
  return result;
}

/** 何が起きたのかを、初心者に伝わる言葉の種類に分ける。盤は played を指す前の局面 */
function themeOf(best: RootLine, played: RootLine): { theme: TurningTheme; focus: number[] } {
  const side = st[S_SIDE];
  if (played.score <= -MATE_BOUND && best.score > -MATE_BOUND) {
    return { theme: 'allowed-mate', focus: [SQ64[kingOf(side)]] };
  }
  if (best.score >= MATE_BOUND && played.score < MATE_BOUND) {
    return { theme: 'missed-mate', focus: [SQ64[fromOf(best.move)], SQ64[kingOf(side ^ 1)]] };
  }
  const reply = played.pv[1];
  const next = played.pv[3];
  const lost = spoilsOf(played.pv, 1);
  // 指した手そのものが取る手だったなら、その分は得をしている
  const damage = lost.net - SEE_VALUE[capOf(played.move)];
  if (reply !== undefined && next !== undefined && capOf(next) !== 0 && SEE_VALUE[capOf(next)] > SEE_VALUE[capOf(reply)]) {
    makeMove(played.move);
    makeMove(reply);
    const targets = strikes(toOf(reply));
    for (const t of unveiled(fromOf(reply), toOf(reply), side ^ 1)) {
      if (!targets.some((x) => x.square === t.square)) targets.push(t);
    }
    unmakeMove();
    unmakeMove();
    if (damage >= 150 && targets.length >= 2 && targets.some((t) => t.square === toOf(next))) {
      // 盤には指す前の局面を見せるので、いま動かした駒は元のマスで示す
      const focus = targets.map((t) => SQ64[t.square === toOf(played.move) ? fromOf(played.move) : t.square]);
      return { theme: 'fork', focus };
    }
  }
  if (damage >= 150) {
    const from = lost.square === toOf(played.move) ? fromOf(played.move) : lost.square;
    return { theme: 'hung-piece', focus: [SQ64[from]] };
  }
  const missed = spoilsOf(best.pv, 0);
  if (missed.net >= 150 && missed.net >= SEE_VALUE[capOf(played.move)] + 150) {
    return { theme: 'missed-capture', focus: [SQ64[fromOf(best.move)], SQ64[missed.square]] };
  }
  return { theme: 'positional', focus: [SQ64[fromOf(best.move)]] };
}

// ---------------------------------------------------------------- 分岐点での指し直し

export function tryAgain(req: { fen: string; uci: string; best?: string; playedUci?: string } & Partial<Effort>): TryResult {
  fresh();
  load({ startFen: req.fen, moves: [] });
  const tried = fromUci(req.uci);
  if (tried === 0) throw new Error(`${req.uci} は指せません`);
  const effort = effortOf('tryMove', req);
  const outcome = searchPosition({ depth: 40, ...part(effort, 0.4) });
  let best = outcome.lines[0];
  const known = new Map<number, RootLine>([[best.move, best]]);
  const scoreOf = (uci: string): RootLine | undefined => {
    const m = fromUci(uci);
    if (m === 0) return undefined;
    const line = known.get(m) ?? scoreMove(m, outcome.depth, part(effort, 0.2));
    known.set(m, line);
    return line;
  };
  const hinted = req.best ? scoreOf(req.best) : undefined;
  if (hinted && hinted.score > best.score) best = hinted;
  const mine = scoreOf(req.uci)!;
  if (mine.score > best.score) best = mine;
  const mistake = req.playedUci ? scoreOf(req.playedUci) : undefined;

  const result: TryResult = {
    grade: gradeOf(req, best, mine, mistake),
    scoreCp: publicScore(mine.score),
    lossCp: Math.max(0, flatten(best.score) - flatten(mine.score)),
    line: mine.pv.slice(1).map(toUci),
  };
  if (mine.pv.length > 1) result.reply = toUci(mine.pv[1]);
  return result;
}

function gradeOf(
  req: { uci: string; best?: string; playedUci?: string }, best: RootLine, mine: RootLine, mistake: RootLine | undefined,
): TryGrade {
  const loss = flatten(best.score) - flatten(mine.score);
  const drop = winChance(best.score) - winChance(mine.score);
  // 前と同じ手は、読みの誤差で良く見えても「同じ失敗」として扱う
  if (req.uci === req.playedUci && req.uci !== req.best) return 'same-mistake';
  if (req.uci === req.best || mine === best || loss <= 12) return 'best';
  // 負けに近い局面では、どの手でも勝率がほとんど動かない。駒の損で測らないと、また駒を捨てる手まで「いい手」になる
  if (best.score < LOST_CP) {
    if (loss <= 60) return 'good';
    if (loss <= SLIP * 0.8) return 'okay';
    return mistake && loss > flatten(best.score) - flatten(mistake.score) + 200 ? 'worse' : 'same-mistake';
  }
  if (loss <= 60 || drop <= 0.05) return 'good';
  if (!mistake) return drop <= 0.15 ? 'okay' : 'worse';
  const before = winChance(best.score) - winChance(mistake.score);
  if (drop <= before * 0.55 || drop <= 0.1) return 'okay';
  return winChance(mine.score) < winChance(mistake.score) - 0.05 ? 'worse' : 'same-mistake';
}
