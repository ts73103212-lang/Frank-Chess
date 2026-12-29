// 強さの計測。相手には外部の Stockfish（別途インストールしたもの。配布物には含めない）か、自前の設定を使う。
// 使い方:
//   node --import ./tools/chess/ts-hooks.mjs tools/chess/spar.mjs <A> <B> <局数> [--time=ミリ秒] [--seed=種] [--pgn=ファイル]
//   A, B: プロフィールID（luca-normal など。luca-normal~plain で棋風なし）か sf:<UCI_Elo>[@1手のミリ秒] か sfskill:<0-20>[@1手のミリ秒]
//   --time は nodes の指定がない設定（daniele-ex）の1手の時間を上書きする
// 先後は1局ごとに入れ替える。結果は A から見た勝ち・引き分け・負けと、Elo差の推定(95%区間)。
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { createEngine } from '../../src/chess/engine/engine.ts';
import { PROFILES } from '../../src/chess/profiles.ts';
import { Game } from '../../src/chess/rules.ts';

const args = process.argv.slice(2);
const option = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const [nameA, nameB, gamesText] = args.filter((a) => !a.startsWith('--'));
const games = Number(gamesText ?? 20);
const seed = Number(option('seed', '1'));
const timeOverride = option('time', '');
const pgn = option('pgn', '');
const engine = createEngine();

function ownPlayer(id) {
  const profile = structuredClone(PROFILES[id.replace('~plain', '')]);
  if (id.endsWith('~plain')) profile.style = {};
  if (timeOverride && profile.strength.nodes === undefined) profile.strength.timeMs = Number(timeOverride);
  const stats = { moves: 0, ms: 0, nodes: 0, depth: 0, searched: 0, worst: 0 };
  return {
    name: id,
    stats,
    async move(game, s) {
      const r = engine.think({ moves: game.uciMoves(), profile, seed: s });
      stats.moves++;
      stats.ms += r.timeMs;
      stats.worst = Math.max(stats.worst, r.timeMs);
      if (!r.fromBook) {
        stats.searched++;
        stats.nodes += r.nodes;
        stats.depth += r.depth;
      }
      return { uci: r.uci, score: r.scoreCp };
    },
    quit() {},
  };
}

function stockfish(spec) {
  const [kind, rest] = spec.split(':');
  const [level, ms = '100'] = rest.split('@');
  const child = spawn('/usr/games/stockfish', [], { stdio: ['pipe', 'pipe', 'ignore'] });
  let buffer = '';
  let waiting = null;
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let at;
    while ((at = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, at).trim();
      buffer = buffer.slice(at + 1);
      waiting?.(line);
    }
  });
  const send = (text) => child.stdin.write(`${text}\n`);
  const until = (test) =>
    new Promise((resolve) => {
      waiting = (line) => {
        if (test(line)) {
          waiting = null;
          resolve(line);
        }
      };
    });
  let score = 0;
  const ready = (async () => {
    let wait = until((l) => l === 'uciok');
    send('uci');
    await wait;
    send('setoption name Threads value 1');
    send('setoption name Hash value 64');
    if (kind === 'sf') {
      send('setoption name UCI_LimitStrength value true');
      send(`setoption name UCI_Elo value ${level}`);
    } else {
      send(`setoption name Skill Level value ${level}`);
    }
    wait = until((l) => l === 'readyok');
    send('isready');
    await wait;
  })();
  return {
    name: spec,
    async move(game) {
      await ready;
      if (game.ply <= 1) send('ucinewgame');
      const wait = until((l) => {
        const m = / score (cp|mate) (-?\d+)/.exec(l);
        if (m) score = m[1] === 'cp' ? Number(m[2]) : Math.sign(Number(m[2]) || -1) * 100000;
        return l.startsWith('bestmove');
      });
      send(`position startpos moves ${game.uciMoves().join(' ')}`);
      send(`go movetime ${ms}`);
      return { uci: (await wait).split(' ')[1], score };
    },
    quit() {
      send('quit');
    },
  };
}

const make = (name) => (name.startsWith('sf') ? stockfish(name) : ownPlayer(name));
const a = make(nameA);
const b = make(nameB);
const tally = { win: 0, draw: 0, loss: 0 };
const started = performance.now();

for (let g = 0; g < games; g++) {
  const aWhite = (g + seed) % 2 === 0;
  const players = aWhite ? [a, b] : [b, a];
  const game = new Game();
  let result = null; // 白から見た 1, 0.5, 0
  const hopeless = [0, 0];
  while (result === null) {
    const status = game.status();
    if (status.over) {
      result = status.winner === 'w' ? 1 : status.winner === 'b' ? 0 : 0.5;
      break;
    }
    const claim = game.drawClaim();
    if (claim.threefold || claim.fifty || game.ply >= 400) {
      result = 0.5;
      break;
    }
    const side = game.ply & 1;
    const { uci, score } = await players[side].move(game, seed * 7919 + g * 1009 + game.ply);
    if (!game.move(uci)) throw new Error(`${players[side].name} が反則: ${uci} ${game.fen()}`);
    // 双方が大差と認めた対局は、時間の節約のために投了とみなす
    hopeless[side] = score < -1100 ? -1 : score > 1100 ? 1 : 0;
    const agreed = hopeless[0] !== 0 && hopeless[0] === -hopeless[1];
    players.streak = agreed ? (players.streak ?? 0) + 1 : 0;
    if (players.streak >= 8) result = hopeless[0] > 0 ? 1 : 0;
  }
  const scoreA = aWhite ? result : 1 - result;
  tally[scoreA === 1 ? 'win' : scoreA === 0.5 ? 'draw' : 'loss']++;
  if (pgn) {
    const text = game.history().map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}. ` : '') + m.san).join(' ');
    appendFileSync(pgn, `[White "${players[0].name}"]\n[Black "${players[1].name}"]\n[Result "${result === 1 ? '1-0' : result === 0 ? '0-1' : '1/2-1/2'}"]\n\n${text}\n\n`);
  }
  process.stdout.write(scoreA === 1 ? '1' : scoreA === 0.5 ? '=' : '0');
}
process.stdout.write('\n');
a.quit();
b.quit();

const n = games;
const p = (tally.win + tally.draw / 2) / n;
const elo = (x) => -400 * Math.log10(1 / Math.min(Math.max(x, 0.5 / n), 1 - 0.5 / n) - 1);
const spread = Math.sqrt((tally.win * (1 - p) ** 2 + tally.draw * (0.5 - p) ** 2 + tally.loss * p ** 2) / n / n);
const line = {
  a: a.name, b: b.name, games: n, ...tally, score: +p.toFixed(3),
  eloDiff: Math.round(elo(p)), low: Math.round(elo(p - 1.96 * spread)), high: Math.round(elo(p + 1.96 * spread)),
  seconds: Math.round((performance.now() - started) / 1000),
};
for (const [key, player] of [['aStats', a], ['bStats', b]]) {
  const s = player.stats;
  if (!s) continue;
  line[key] = {
    msPerMove: Math.round(s.ms / s.moves), worstMs: Math.round(s.worst), depth: +(s.depth / s.searched).toFixed(1),
    nodesPerMove: Math.round(s.nodes / s.searched), knps: Math.round(s.nodes / s.ms),
  };
}
console.log(JSON.stringify(line));
process.exit(0);
