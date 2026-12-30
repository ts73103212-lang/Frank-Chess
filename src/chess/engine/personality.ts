// 「誰が指しているか」を決める層。読みの結果(点)に、見落とし・揺らぎ・手加減・棋風を重ねて1手を選ぶ。
//
// 順番が大事で、
//   1. 実力   … 深さと局面数。何が見えているか
//   2. 見落とし … この1手のあいだ、相手の駒を1つ見ていない
//   3. 揺らぎ  … 形勢判断のぶれ
//   4. 棋風   … ここまでの点で「ほぼ同じ」になった候補の中からだけ選ぶ
// とすることで、棋風を変えても実力は変わらない。

import type { AiProfile, Candidate, StrengthConfig, StyleWeights, ThinkResult } from '../types';
import {
  BISHOP,
  KING,
  KNIGHT,
  PAWN,
  QUEEN,
  ROOK,
  SEE_VALUE,
  S_GP,
  S_HI,
  S_LO,
  S_SIDE,
  SQ64,
  capOf,
  checkers,
  count,
  kingOf,
  legalMoves,
  list,
  makeMove,
  promoOf,
  repetitions,
  see,
  st,
  toOf,
  toUci,
  undo,
  unmakeMove,
} from './board';
import { bookMoves } from './book';
import { evaluate } from './eval';
import { gaussian, seeded } from './random';
import { publicScore } from './score';
import { MATE, MATE_BOUND, type RootLine, mateDistance, searchPosition } from './search';
import { styleBonuses } from './style';

/** 先生モードで手本になる、自然で穏やかな指し方 */
const NATURAL: StyleWeights = {
  development: 1, kingSafety: 0.8, center: 0.6, coordination: 0.5, solidity: 0.4, pawnPush: 0.2, threats: -0.4, checks: -0.5,
};

/** 1手に使ってよい量。局面に応じて strength から決める */
interface Plan extends StrengthConfig {
  nodes: number;
}

const units = (side: number): number => {
  const own = 8 << side;
  return 3 * (count[KNIGHT | own] + count[BISHOP | own]) + 5 * count[ROOK | own] + 9 * count[QUEEN | own];
};

/**
 * 勝ちきるだけの局面では、弱い設定でも見落としや揺らぎを抑えて深めに読む。
 * 人間の初級者でも「あとは詰ますだけ」なら集中するし、駒を行き来させるだけの相手は面白くない。
 */
function planFor(strength: StrengthConfig, teaching: boolean): Plan {
  const plan: Plan = { ...strength, nodes: strength.nodes ?? Infinity };
  if (teaching) return plan;
  const side = st[S_SIDE];
  const lead = units(side) - units(side ^ 1);
  const foeUnits = units(side ^ 1);
  const mating = foeUnits === 0 && units(side) >= 5;
  // 相手に小駒ひとつほどしか残っていない勝ちの終盤。浅い読みだと、ポーンを進めきれずに王が行き来してしまう
  const winning = foeUnits <= 3 && checkers() === 0 && evaluate() >= 350;
  if (mating || winning) {
    plan.noiseCp = 0;
    plan.oversight = 0;
    plan.marginCp = Math.min(plan.marginCp, 15);
    plan.maxDepth = Math.max(plan.maxDepth, 9);
    plan.nodes = Math.max(plan.nodes, 60000);
  } else if (lead >= 5) {
    plan.noiseCp *= 0.5;
    plan.oversight *= 0.5;
    plan.maxDepth = Math.max(plan.maxDepth, 4);
    plan.nodes = Math.max(plan.nodes, 8000);
  }
  return plan;
}

/**
 * この1手で見落とす相手の駒を選ぶ。
 * 遠くから利く駒とナイトは見落としやすく、いま動いたばかりの駒には気づきやすい。
 */
function pickBlindSquare(random: () => number): number {
  const foe = 16 >> st[S_SIDE];
  const gp = st[S_GP];
  const moved = gp > 0 ? toOf(undo[(gp - 1) << 4]) : 0;
  const ease = [0, 0.5, 1.7, 2, 1.4, 1.2, 0];
  const options: { square: number; weight: number }[] = [];
  let total = 0;
  for (let type = PAWN; type < KING; type++) {
    const code = type | foe;
    for (let i = 0; i < count[code]; i++) {
      const square = list[(code << 4) + i];
      const weight = ease[type] * (square === moved ? 0.35 : 1);
      options.push({ square, weight });
      total += weight;
    }
  }
  let r = random() * total;
  for (const o of options) {
    r -= o.weight;
    if (r <= 0) return o.square;
  }
  return 0;
}

/** 1手で詰む手があるか */
function matesNow(moves: readonly number[]): boolean {
  return moves.some((m) => {
    makeMove(m);
    const mate = checkers() !== 0 && legalMoves().length === 0;
    unmakeMove();
    return mate;
  });
}

/** 定跡から1手。よく指される手ほど、棋風に合う手ほど選ばれやすい */
function pickFromBook(profile: AiProfile, random: () => number): { move: number; candidates: Candidate[] } | null {
  const kind = profile.strength.book;
  if (kind === 'none') return null;
  // 千日手模様で定跡の局面に戻ってきたときは、同じ手を繰り返さず自分で考える
  if (repetitions() > 1) return null;
  const options = bookMoves(kind);
  if (options.length === 0) return null;
  const bonuses = styleBonuses(options.map((o) => o.move), profile.style);
  const weights = options.map((o, i) => Math.sqrt(o.weight) * Math.exp(bonuses[i] / 30));
  let r = random() * weights.reduce((a, b) => a + b, 0);
  let pick = options.length - 1;
  for (let i = 0; i < options.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      pick = i;
      break;
    }
  }
  return {
    move: options[pick].move,
    candidates: options.map((o, i) => ({ uci: toUci(o.move), scoreCp: scoreAfter(o.move), styleBonus: Math.round(bonuses[i]) })),
  };
}

function scoreAfter(move: number): number {
  makeMove(move);
  const v = 0 - evaluate();
  unmakeMove();
  return v;
}

interface Weighed {
  line: RootLine;
  /** 揺らぎを足した、本人にとっての点 */
  felt: number;
  bonus: number;
}

/** 点の近い候補だけを残し、その中で棋風に合う手を選ぶ */
function pickByStyle(lines: RootLine[], plan: Plan, style: StyleWeights, random: () => number): Weighed[] {
  const all: Weighed[] = lines.map((line) => ({
    line,
    felt: Math.abs(line.score) >= MATE_BOUND ? line.score : line.score + gaussian(random) * plan.noiseCp,
    bonus: 0,
  }));
  const top = Math.max(...all.map((w) => w.felt));
  const near = all.filter((w) => w.felt >= top - plan.marginCp);
  if (near.length > 1) {
    const bonuses = styleBonuses(near.map((w) => w.line.move), style);
    near.forEach((w, i) => (w.bonus = bonuses[i]));
  }
  return near.sort((a, b) => b.felt + b.bonus - (a.felt + a.bonus));
}

// ---------------------------------------------------------------- 先生モード

/** 両者合計でこの手数までは、しっかり手加減する。そのあと少しずつ緩めて、必ず終局へ向かわせる */
const PATIENCE = 80;
/** 相手がリードしているなら、詰ませるまでの時間もたっぷり待つ（リードが大きいほど長く） */
const EXTRA_PATIENCE = 100;
/** 手加減を緩め始めてからこの手数で、先生はやめて普通に指す */
const FADE = 45;
/** 手数(patience)を決めた対局では、相手がこれだけリードしたら、狙われた駒にも詰みの筋にも気づかなくなる */
const YIELD = 300;
/** ただし、はじめのこの手数（両者合計）は、どんなに差があっても普通に指す。駒の少ない局面やハンデ戦のため */
const CALM = 12;

/** 手加減をしてよい残り手数。0以下なら、もう緩め始めている */
const patienceLeft = (balance: number, patience = PATIENCE): number =>
  patience + Math.max(0, Math.min(EXTRA_PATIENCE, (-150 - balance) / 3)) - st[S_GP];

/** 手加減中の先生が目指してよい点の上限 */
function kindLimit(limit: number, balance: number, left: number, snatch = balance < -250 ? 100 : 200): number {
  // せっかく相手が作ったリードを、一発の反撃で取り返してしまわない
  return Math.min(limit, balance + snatch) + Math.max(0, 0 - left) * 14;
}

/** 相手の直前の手 */
const lastMove = (): number => (st[S_GP] > 0 ? undo[(st[S_GP] - 1) << 4] : 0);

/** いまの形勢。駒を取られた直後なら取られる前で測る（取り返せる駒まで「負けている」と数えないため） */
function settledBalance(): number {
  const last = lastMove();
  const here = evaluate();
  if (last === 0 || capOf(last) === 0) return here;
  unmakeMove();
  const before = 0 - evaluate();
  makeMove(last);
  return Math.max(here, before);
}

/**
 * 相手に考える余地を残す選び方。
 * 大きく勝ってしまう手は見送り、時々わざと隙を見せながら、その中でいちばん自然な手を指す。
 * 指せる手がどれも条件に合わなければ null。
 */
function pickKindly(lines: RootLine[], limit: number, profile: AiProfile, random: () => number): Weighed[] | null {
  const { patience, snatchCp, oversight: slip } = profile.strength;
  const brisk = patience !== undefined;
  const best = lines[0].score;
  const here = evaluate();
  const balance = Math.min(best, settledBalance());
  const left = patienceLeft(balance, patience);
  const cap = kindLimit(limit, balance, left, snatchCp);
  const yielding = brisk && st[S_GP] > CALM && balance <= -YIELD;

  const last = lastMove();
  const answers = (m: number): boolean => last !== 0 && capOf(last) !== 0 && toOf(m) === toOf(last);
  const gainOf = (m: number): number => (capOf(m) !== 0 || promoOf(m) !== 0 ? Math.max(0, see(m)) : 0);
  // 詰み・引き分けになる手は、ほかに指す手があるかぎり選ばない
  const playable = lines.filter((l) => {
    if (l.score >= MATE_BOUND) return false;
    makeMove(l.move);
    const ends = legalMoves().length === 0 || repetitions() >= 3;
    unmakeMove();
    return !ends;
  });
  // 見送るのは「いま手に入る得」だけ。先の得は、次の手番でまた見送ればよい。
  // 取られた駒を取り返すのは当たり前の手なので、いつでも指してよい
  const modest = playable.filter((l) => {
    return answers(l.move) || here + gainOf(l.move) <= Math.max(cap, balance + 70);
  });

  // 駒を取れるチャンスを時々残す。勝ちすぎているほどよく、五分のまま長引いているときも少しずつ多めに。
  // 見え見えの捨て駒はしない。弟が自分で見つけるから、うれしい
  const excess = Math.max(0, balance - cap);
  // 相手がリードしたあとも、たまに隙を見せて差が開いていくようにする（初心者は少しのリードでは勝ちきれない）
  const chance = excess > 0 ? 0.4 + excess / 1000 : balance > -200 ? slip * (1 + st[S_GP] / 35) : slip * 0.6;
  const generous = yielding || (st[S_GP] > 8 && left > 0 && random() < chance);
  // 普段は小駒まで。大きく勝っているときは、狙われたルークやクイーンにも「気づかない」。
  // 手数を決めた対局では、半分を過ぎても五分のままならルーク、終わり近くではクイーンも
  const late = brisk ? st[S_GP] / patience : 0;
  const slack = yielding || late >= 0.8 ? 950 : late >= 0.5 ? 520 : 350;
  const gift = generous ? Math.max(slack, Math.min(excess + 150, 950)) : 60;
  const floor = Math.min(balance, cap) - (generous ? slack + 10 : 90);
  const risks = new Map(modest.map((l) => [l.move, offered(l.move)]));
  let pool = modest.filter((l) => {
    const risk = risks.get(l.move)!;
    const seen = l.score >= floor || (yielding && l.score <= -MATE_BOUND);
    return seen && risk <= gift && (risk < 80 || see(l.move) > -80);
  });
  if (pool.length === 0) pool = modest.filter((l) => l.score >= floor - 110);
  // どの手も勝ちすぎになるなら、その中で一番控えめな手
  if (pool.length === 0) pool = playable.filter((l) => l.score >= floor).slice(-1);
  // まだ早いうちは、少し損でも詰まさない手を探す
  if (pool.length === 0 && left > 0) pool = playable.filter((l) => l.score > -400).slice(0, 1);
  if (pool.length === 0) return null;

  const bonuses = styleBonuses(pool.map((l) => l.move), { ...NATURAL, ...profile.style });
  return pool
    .map((line, i) => ({
      line,
      felt: line.score,
      bonus:
        bonuses[i] + gaussian(random) * 12 + (answers(line.move) ? 70 : 0) - (returnsHome(line.move) ? 40 : 0) +
        (yielding ? invitation(line.move) : 0) +
        (snatchCp === undefined ? 0 : Math.min(snatchCp, gainOf(line.move)) * 0.3) +
        (generous ? Math.min(brisk ? 350 : gift, risks.get(line.move)!) * 0.15 : Math.max(-200, line.score - best) * 0.08),
    }))
    .sort((x, y) => y.bonus - x.bonus);
}

/** 先生にはもう反撃の駒がほとんどなく、相手には詰ませるだけの駒がある */
function isHopeless(brisk: boolean): boolean {
  if (brisk && st[S_GP] <= CALM) return false;
  const side = st[S_SIDE];
  const own = units(side);
  const lost = own <= 3 ? 700 : brisk ? 1200 : own <= 6 ? 1000 : 1500;
  return units(side ^ 1) >= 5 && evaluate() <= -lost;
}

/**
 * 勝負がついたあとの先生。王が中央で粘ると、詰ませ方を知らない弟はいつまでも終われない。
 * 少しずつ盤の端へ下がり、1手詰めのできる形へ入っていく。落ちている駒は拾わず、ステイルメイトになりやすい所も避ける。
 * 急ぐ対局(brisk)では、駒が残っているうちにここへ来る。端に沿って相手の王へ近づき、狙われた駒は放っておく。
 */
function pickSurrender(lines: RootLine[], random: () => number, brisk: boolean): Weighed[] {
  return lines
    .map((line) => {
      const m = line.move;
      let bonus = gaussian(random) * 5 - (capOf(m) !== 0 ? SEE_VALUE[capOf(m)] / 4 : 0) + invitation(m);
      makeMove(m);
      const own = SQ64[kingOf(st[S_SIDE] ^ 1)];
      const foe = SQ64[kingOf(st[S_SIDE])];
      unmakeMove();
      const file = Math.min(own & 7, 7 - (own & 7));
      const rank = Math.min(own >> 3, 7 - (own >> 3));
      if (brisk) {
        bonus -= Math.max(Math.abs((own & 7) - (foe & 7)), Math.abs((own >> 3) - (foe >> 3))) * 8 + Math.min(file, rank) * 12;
        // 取られるマスへ自分から出ていくと、わざとらしい
        bonus += offered(m) * 0.03 - (see(m) <= -80 ? 40 : 0);
      } else bonus -= (file + rank) * 6 + Math.min(file, rank) * 10;
      return { line, felt: line.score, bonus };
    })
    .sort((a, b) => b.bonus - a.bonus);
}

/** その手のあと、自分の王がどれだけ詰まされやすいか。1手で詰む形ほど高く、ステイルメイトになりやすい形ほど低い */
function invitation(m: number): number {
  makeMove(m);
  let mates = 0;
  let stalemates = 0;
  for (const reply of legalMoves()) {
    makeMove(reply);
    if (legalMoves().length === 0) {
      if (checkers() !== 0) mates++;
      else stalemates++;
    }
    unmakeMove();
  }
  unmakeMove();
  return (mates > 0 ? 60 : 0) - Math.min(60, stalemates * 15);
}

/** その手のあと、相手がすぐ取って得をする量（こちらが取った分は差し引く） */
function offered(m: number): number {
  makeMove(m);
  let worst = 0;
  for (const reply of legalMoves()) if (capOf(reply) !== 0) worst = Math.max(worst, see(reply));
  unmakeMove();
  return Math.max(0, worst - SEE_VALUE[capOf(m)]);
}

/** さっき動かした駒を元の場所へ戻すだけの手 */
function returnsHome(m: number): boolean {
  const gp = st[S_GP];
  if (gp < 2) return false;
  const last = undo[(gp - 2) << 4];
  return last !== 0 && toOf(last) === (m & 255) && (last & 255) === toOf(m);
}

// ---------------------------------------------------------------- 1手を決める

export interface Turn {
  profile: AiProfile;
  seed: number;
  /** 考え始めた時刻。局面の読み込みにかかった時間も持ち時間に含める */
  start: number;
  /** 前の手番の読みを引き継いでよいか */
  keepMemory: boolean;
}

/** いま盤に載っている局面で1手を選ぶ */
export function decide(turn: Turn): ThinkResult {
  const { profile, start } = turn;
  const { strength, style } = profile;
  const moves = legalMoves();
  if (moves.length === 0) throw new Error('指せる手がありません（対局は終わっています）');
  // 種だけだと毎手同じ癖が出るので、局面も混ぜる
  const random = seeded(turn.seed ^ st[S_LO] ^ Math.imul(st[S_HI], 31));

  const book = pickFromBook(profile, random);
  if (book) {
    return {
      uci: toUci(book.move),
      scoreCp: scoreAfter(book.move),
      depth: 0,
      nodes: 0,
      timeMs: performance.now() - start,
      pv: [toUci(book.move)],
      candidates: book.candidates,
      fromBook: true,
    };
  }

  const limit = strength.mercyLeadCp;
  const { patience = PATIENCE } = strength;
  const brisk = strength.patience !== undefined;
  const hopeless = limit !== undefined && isHopeless(brisk);
  const teaching =
    limit !== undefined && (hopeless || patienceLeft(settledBalance(), patience) > (-FADE * patience) / PATIENCE);
  const plan = planFor(strength, teaching);
  // 先生モードの隙は pickKindly がわざと作るので、読みのほうは曇らせない。
  // 目の前の1手詰めは初心者でも気づきやすいので、駒の見落としとは別に扱う（下の dozing）
  const unseen = !teaching && random() < plan.oversight ? pickBlindSquare(random) : 0;
  const blind = unseen !== 0 && matesNow(moves) ? 0 : unseen;
  // 詰みに気づかないこともたまにある。そのときも代わりの手に点が要るので、先に決めておく
  const dozing = random() < plan.oversight * 0.3;
  // 揺らぎで選ばれうる範囲まで、すべて本当の点を付ける
  const window = teaching || dozing ? 2 * MATE : Math.round(plan.marginCp + 4 * plan.noiseCp);

  const outcome = searchPosition({
    depth: moves.length === 1 ? Math.min(6, plan.maxDepth) : plan.maxDepth,
    nodes: Number.isFinite(plan.nodes) ? plan.nodes : undefined,
    timeMs: plan.timeMs * (window > 40 ? 0.6 : 0.8),
    totalMs: plan.timeMs,
    start,
    window: moves.length === 1 ? undefined : window,
    blind,
    keepMemory: turn.keepMemory,
  });
  const lines = withoutOddPromotions(outcome.lines.filter((l) => l.exact));
  if (lines.length === 0) lines.push(outcome.lines[0]);

  let ranked: Weighed[] | null = null;
  if (hopeless) ranked = pickSurrender(lines, random, brisk);
  else if (teaching) ranked = pickKindly(lines, limit, profile, random);
  if (!ranked) {
    const best = lines[0];
    if (best.score >= MATE_BOUND) {
      // 詰みが見えたら、一番短い手順をまっすぐ選ぶ
      const rest = dozing ? lines.filter((l) => l.score < MATE_BOUND) : [];
      ranked = pickByStyle(rest.length > 0 ? rest : [best], plan, style, random);
    } else {
      ranked = pickByStyle(teaching ? forgiving(lines, random) : lines, plan, style, random);
    }
  }

  const chosen = ranked[0].line;
  return {
    uci: toUci(chosen.move),
    scoreCp: publicScore(chosen.score),
    mateIn: mateDistance(chosen.score),
    depth: outcome.depth,
    nodes: outcome.nodes,
    timeMs: performance.now() - start,
    pv: chosen.pv.map(toUci),
    candidates: ranked.map((w) => ({
      uci: toUci(w.line.move),
      scoreCp: publicScore(w.line.score),
      styleBonus: Math.round(w.bonus),
    })),
    fromBook: false,
  };
}

/**
 * クイーンになれるのに、理由もなくルークやビショップになる手を外す。
 * すぐ取り返される場面などでは点が並ぶため、放っておくと気まぐれで選んでしまう。
 */
function withoutOddPromotions(lines: RootLine[]): RootLine[] {
  return lines.filter((l) => {
    const promo = promoOf(l.move);
    if (promo === 0 || promo === QUEEN) return true;
    const queen = lines.find((o) => promoOf(o.move) === QUEEN && (o.move & 0xffff) === (l.move & 0xffff));
    return queen === undefined || l.score > queen.score + 60;
  });
}

/**
 * 大きく負けているときの先生は、自分が詰まされる筋に気づかないふりをすることがある。
 * せっかく駒得した初心者が、詰みまでたどり着けるようにするため。
 */
function forgiving(lines: RootLine[], random: () => number): RootLine[] {
  if (checkers() !== 0 || evaluate() > -450 || random() < 0.4) return lines;
  const floor = Math.max(-900, evaluate());
  return lines.map((l) => (l.score <= -MATE_BOUND && l.score > -MATE + 1 ? { ...l, score: floor } : l));
}

