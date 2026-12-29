// 先生モードの確認。はじめて指す人を模したボットと対局させ、勝てるか・自然に終わるかを数える。
// 使い方: node --import ./tools/chess/ts-hooks.mjs tools/chess/teach.mjs <プロフィールID> <ボット> <局数> [--show] [--black] [--set=項目:値,...]
//   ボット: random（でたらめ。取れる駒は半分くらい取る） greedy（目先の駒得だけ） careful（ただで取られる手は避ける）
//           novice（1手先だけを、見落としだらけで読む。ルールを覚えて数局の人に近い）
//           child（novice よりさらに見落としが多い。今日はじめて駒に触った人に近い）
import { capOf, checkers, fromUci, legalMoves, loadLine, makeMove, promoOf, see, toUci, unmakeMove } from '../../src/chess/engine/board.ts';
import { createEngine } from '../../src/chess/engine/engine.ts';
import { seeded } from '../../src/chess/engine/random.ts';
import { PROFILES } from '../../src/chess/profiles.ts';
import { Game, START_FEN } from '../../src/chess/rules.ts';

const [, , id, bot, gamesText, ...flags] = process.argv;
const games = Number(gamesText ?? 20);
const show = flags.includes('--show');
const botWhite = !flags.includes('--black');
const engine = createEngine();
const profile = structuredClone(PROFILES[id]);
// 調整用: --set=noiseCp:30,oversight:0.1
for (const pair of flags.find((f) => f.startsWith('--set='))?.slice(6).split(',') ?? []) {
  const [key, value] = pair.split(':');
  profile.strength[key] = Number(value);
}
const VALUE = [0, 1, 3, 3, 5, 9, 0];
const player = (id, noiseCp, oversight) => ({
  id, style: {}, strength: { maxDepth: 1, nodes: 400, timeMs: 500, noiseCp, oversight, marginCp: 60, book: 'none' },
});
const HUMANS = { novice: player('novice', 130, 0.6), child: player('child', 230, 0.8) };

export function botMove(kind, moves, random) {
  loadLine(START_FEN, moves);
  const legal = legalMoves();
  const mates = legal.filter((m) => {
    makeMove(m);
    const mate = legalMoves().length === 0 && checkers() !== 0;
    unmakeMove();
    return mate;
  });
  // 1手詰めは、慣れた人なら気づく。はじめての人は半分くらい見逃す
  if (mates.length && random() < (kind === 'random' ? 0.5 : 0.85)) return toUci(mates[0]);
  const pick = (list) => toUci(list[Math.floor(random() * list.length)]);
  const captures = legal.filter((m) => capOf(m) || promoOf(m) === 5);
  if (kind === 'random') return captures.length && random() < 0.5 ? pick(captures) : pick(legal);
  if (kind === 'greedy') {
    if (!captures.length) return pick(legal);
    const best = Math.max(...captures.map((m) => VALUE[capOf(m)] + (promoOf(m) ? 8 : 0)));
    return pick(captures.filter((m) => VALUE[capOf(m)] + (promoOf(m) ? 8 : 0) === best));
  }
  const gains = captures.filter((m) => see(m) >= 80);
  if (gains.length && random() < 0.85) return pick(gains);
  const safe = legal.filter((m) => see(m) >= -30);
  return pick(random() < 0.85 && safe.length ? safe : legal);
}

const total = { win: 0, draw: 0, loss: 0 };
const lengths = [];
const reasons = {};
let maxLead = 0;
let earliestLoss = Infinity;
// 不自然さの目安: 動かした駒がその場でただ取られる手の数と、大差がついてから詰むまでの手数
let thrown = 0;
let teacherMoves = 0;
const wins = [];
const finishing = [];
for (let g = 0; g < games; g++) {
  const random = seeded(g * 977 + 5);
  const game = new Game();
  let lead = -9999;
  let decided = 0;
  let text = '';
  while (!game.status().over && game.ply < 400) {
    const botTurn = (game.ply % 2 === 0) === botWhite;
    let note = '';
    let uci;
    if (botTurn && HUMANS[bot]) uci = engine.think({ moves: game.uciMoves(), profile: HUMANS[bot], seed: g * 17 + game.ply }).uci;
    else if (botTurn) uci = botMove(bot, game.uciMoves(), random);
    else {
      const r = engine.think({ moves: game.uciMoves(), profile, seed: g * 31 + game.ply });
      uci = r.uci;
      teacherMoves++;
      loadLine(START_FEN, game.uciMoves());
      if (see(fromUci(uci)) <= -150) thrown++;
      if (r.scoreCp < -900 && decided === 0) decided = game.ply;
      if (r.scoreCp > -600) decided = 0;
      lead = Math.max(lead, r.scoreCp);
      note = r.fromBook ? '' : `{${(r.scoreCp / 100).toFixed(1)}}`;
    }
    const ply = game.ply;
    const m = game.move(uci);
    text += (ply % 2 === 0 ? `${ply / 2 + 1}. ` : '') + m.san + note + ' ';
  }
  const status = game.status();
  const botColor = botWhite ? 'w' : 'b';
  const outcome = status.winner === null ? 'draw' : status.winner === botColor ? 'win' : 'loss';
  total[outcome]++;
  lengths.push(game.ply);
  if (outcome === 'win') {
    wins.push(game.ply);
    finishing.push(game.ply - decided);
  }
  if (outcome === 'loss') earliestLoss = Math.min(earliestLoss, game.ply);
  reasons[`${outcome}:${status.reason ?? '長すぎ'}`] = (reasons[`${outcome}:${status.reason ?? '長すぎ'}`] ?? 0) + 1;
  if (lead < 90000) maxLead += lead;
  if (show) console.log(`--- ${outcome} ${status.reason} ${game.ply}\n${text}\n`);
}
for (const list of [lengths, wins, finishing]) list.sort((x, y) => x - y);
console.log(JSON.stringify({ id, bot, games, ...total, median: lengths[games >> 1], shortest: lengths[0], longest: lengths[games - 1], earliestLoss, winLength: wins[wins.length >> 1], fromDecidedToMate: finishing[finishing.length >> 1], thrownPer100: +((100 * thrown) / teacherMoves).toFixed(1), averageBestLead: Math.round(maxLead / games), reasons }));
