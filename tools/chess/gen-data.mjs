// 評価の数値を調整するための自己対局データを作る。外部エンジンは使わない。
// 使い方: node --import ./tools/chess/ts-hooks.mjs tools/chess/gen-data.mjs <出力> <秒> <種> [1手の局面数]
// 出力は1行に「FEN|白から見た読みの点|白から見た結果(1,0.5,0)」。
import { createWriteStream } from 'node:fs';
import { legalMoves, loadLine, checkers, isTactical, makeMove, repetitions, st, S_HALF, S_SIDE, toUci } from '../../src/chess/engine/board.ts';
import { resetTable, searchPosition, MATE_BOUND } from '../../src/chess/engine/search.ts';
import { prepareKpk } from '../../src/chess/engine/kpk.ts';
import { Game, START_FEN } from '../../src/chess/rules.ts';

const [, , out, seconds, seedText, nodesText] = process.argv;
const nodes = Number(nodesText ?? 3000);
let a = Number(seedText) >>> 0;
const random = () => {
  a = (a + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), a | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

prepareKpk();
const file = createWriteStream(out, { flags: 'a' });
const end = performance.now() + Number(seconds) * 1000;
let games = 0;
let positions = 0;
const results = [0, 0, 0];

while (performance.now() < end) {
  // 同じ序盤ばかりにならないよう、最初の数手はでたらめに指す
  const line = [];
  loadLine(START_FEN, []);
  const randomPlies = 7 + Math.floor(random() * 4);
  let dead = false;
  for (let i = 0; i < randomPlies; i++) {
    const moves = legalMoves();
    if (!moves.length) {
      dead = true;
      break;
    }
    const m = moves[Math.floor(random() * moves.length)];
    line.push(toUci(m));
    makeMove(m);
  }
  if (dead || !legalMoves().length) continue;
  resetTable(2);
  const first = searchPosition({ depth: 20, nodes: 6000, timeMs: 1000 });
  if (Math.abs(first.lines[0].score) > 250) continue;

  const samples = [];
  let result = null;
  let calm = 0;
  let decided = 0;
  for (let ply = line.length; ply < 260 && result === null; ply++) {
    const moves = legalMoves();
    const side = st[S_SIDE];
    if (!moves.length) {
      result = checkers() ? (side === 0 ? 0 : 1) : 0.5;
      break;
    }
    if (st[S_HALF] >= 100 || repetitions() >= 3) {
      result = 0.5;
      break;
    }
    const r = searchPosition({ depth: 24, nodes, timeMs: 1000, keepMemory: true });
    const best = r.lines[0];
    const white = side === 0 ? best.score : -best.score;
    if (!checkers() && !isTactical(best.move) && Math.abs(white) < 2000 && ply > randomPlies + 2) {
      samples.push([line.slice(), white]);
    }
    if (Math.abs(white) >= MATE_BOUND) result = white > 0 ? 1 : 0;
    decided = Math.abs(white) > 1400 ? decided + 1 : 0;
    if (decided >= 6) result = white > 0 ? 1 : 0;
    calm = ply > 90 && Math.abs(white) < 12 ? calm + 1 : 0;
    if (calm >= 14) result = 0.5;
    line.push(toUci(best.move));
    makeMove(best.move);
  }
  if (result === null) result = 0.5;
  results[result === 1 ? 0 : result === 0.5 ? 1 : 2]++;
  games++;
  // 隣り合う局面はほとんど同じ情報なので、間引いて残す
  const game = new Game();
  let at = 0;
  for (const [moves, white] of samples) {
    if (random() < 0.35) continue;
    while (at < moves.length) game.move(moves[at++]);
    file.write(`${game.fen()}|${white}|${result}\n`);
    positions++;
  }
}
file.end();
console.log(JSON.stringify({ games, positions, results }));
