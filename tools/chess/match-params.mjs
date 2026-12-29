// 評価の数値どうしの対戦。調整した値が本当に強くなったかを、同じ局面数・先後入れ替えで確かめる。
// 使い方: node --import ./tools/chess/ts-hooks.mjs tools/chess/match-params.mjs <A.ts> <B.ts> <組数> [1手の局面数] [種]
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { S_HALF, S_SIDE, checkers, legalMoves, loadLine, makeMove, repetitions, st, toUci } from '../../src/chess/engine/board.ts';
import { DANGER, TABLES, installPsq } from '../../src/chess/engine/eval.ts';
import { prepareKpk } from '../../src/chess/engine/kpk.ts';
import { seeded } from '../../src/chess/engine/random.ts';
import { MATE_BOUND, resetTable, searchPosition } from '../../src/chess/engine/search.ts';
import { START_FEN } from '../../src/chess/rules.ts';

const [, , fileA, fileB, pairsText, nodesText, seedText] = process.argv;
const pairs = Number(pairsText ?? 100);
const nodes = Number(nodesText ?? 5000);
const random = seeded(Number(seedText ?? 1));
prepareKpk();
const load = async (file) => {
  const { RAW } = await import(pathToFileURL(resolve(file)).href);
  const packed = {};
  for (const name of Object.keys(TABLES)) packed[name] = Int32Array.from(RAW[name], ([mg, eg]) => (mg << 16) + eg);
  return { packed, danger: Int32Array.from(RAW.danger) };
};
const sets = [await load(fileA), await load(fileB)];
const install = (set) => {
  for (const name of Object.keys(TABLES)) TABLES[name].set(set.packed[name]);
  DANGER.set(set.danger);
  installPsq();
};

function opening() {
  for (;;) {
    const line = [];
    loadLine(START_FEN, []);
    const plies = 6 + Math.floor(random() * 3);
    for (let i = 0; i < plies; i++) {
      const moves = legalMoves();
      if (!moves.length) break;
      const m = moves[Math.floor(random() * moves.length)];
      line.push(toUci(m));
      makeMove(m);
    }
    if (line.length < plies || !legalMoves().length) continue;
    install(sets[0]);
    loadLine(START_FEN, line);
    resetTable(1);
    if (Math.abs(searchPosition({ depth: 12, nodes: 8000, timeMs: 1000 }).lines[0].score) < 90) return line;
  }
}

/** 白から見た結果 */
function play(line, white, black) {
  const moves = line.slice();
  const last = [0, 0];
  let agreed = 0;
  for (;;) {
    const side = moves.length & 1;
    install(side === 0 ? white : black);
    loadLine(START_FEN, moves);
    const legal = legalMoves();
    if (!legal.length) return checkers() ? (st[S_SIDE] === 0 ? 0 : 1) : 0.5;
    if (st[S_HALF] >= 100 || repetitions() >= 3 || moves.length > 300) return 0.5;
    resetTable(1);
    const best = searchPosition({ depth: 40, nodes, timeMs: 5000 }).lines[0];
    last[side] = side === 0 ? best.score : -best.score;
    if (Math.abs(best.score) >= MATE_BOUND) return best.score > 0 === (side === 0) ? 1 : 0;
    agreed = Math.min(...last) > 700 || Math.max(...last) < -700 ? agreed + 1 : 0;
    if (agreed >= 6) return last[0] > 0 ? 1 : 0;
    moves.push(toUci(best.move));
  }
}

let win = 0;
let draw = 0;
let loss = 0;
const started = performance.now();
for (let i = 0; i < pairs; i++) {
  const line = opening();
  for (const r of [play(line, sets[0], sets[1]), 1 - play(line, sets[1], sets[0])]) {
    if (r === 1) win++;
    else if (r === 0) loss++;
    else draw++;
  }
}
const n = win + draw + loss;
const p = (win + draw / 2) / n;
const spread = Math.sqrt((win * (1 - p) ** 2 + draw * (0.5 - p) ** 2 + loss * p ** 2) / n / n);
const elo = (x) => Math.round(-400 * Math.log10(1 / x - 1));
console.log(JSON.stringify({ n, win, draw, loss, elo: elo(p), low: elo(p - 1.96 * spread), high: elo(p + 1.96 * spread), seconds: Math.round((performance.now() - started) / 1000) }));
