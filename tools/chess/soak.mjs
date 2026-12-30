// 対局の通し試し。まれにしか起きない不具合を、たくさんの対局を最後まで回して探す。
// 使い方: node --import ./tools/chess/ts-hooks.mjs tools/chess/soak.mjs [--minutes=5] [--jobs=3] [--seed=1] [--games=N] [--only=対局番号]
//
// ゲームと同じ進行役(MatchSession)と窓口(EngineClient)に本物のエンジンをつなぎ、人のまねをした動かし方をする:
//   でたらめな手・強い手・行ったり来たり・待った・考え中の待った・途中でやめたヒント・閉じて開き直す・時間切れ・引き分けの申告・投了
// 1手ごとに、別々に書かれた2つの規則(rules.ts と board.ts)の合法手をつき合わせ、進行が止まっていないかを見る。
// ときどきヒントを2回きき、直前の読みや端末の速さを変えても、答えが同じかを見る。
//
// 見つけた失敗は .cache/soak/ に、対局番号と棋譜つきで残る。--only=番号 で、その対局だけをそのまま再現できる。
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkers, legalMoves, loadLine, toUci } from '../../src/chess/engine/board.ts';
import { EngineClient } from '../../src/chess/engine/client.ts';
import { createEngine } from '../../src/chess/engine/engine.ts';
import { seeded } from '../../src/chess/engine/random.ts';
import { PROFILES } from '../../src/chess/profiles.ts';
import { Game, START_FEN } from '../../src/chess/rules.ts';
import { MatchSession, newGame } from '../../src/match/session.ts';

const flag = (name, or) => {
  const f = process.argv.find((a) => a.startsWith(`--${name}=`));
  return f ? Number(f.slice(name.length + 3)) : or;
};
const minutes = flag('minutes', 5), jobs = flag('jobs', 3), seed0 = flag('seed', 1), only = flag('only', 0), limit = flag('games', Infinity);
const shard = flag('shard', -1);

// ---------------------------------------------------------------- 手分けして回し、まとめる

function parent() {
  const dir = '.cache/soak';
  mkdirSync(dir, { recursive: true });
  const log = `${dir}/${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jsonl`;
  const sum = { games: 0, plies: 0, hints: 0, acts: {}, ends: {}, fails: {} };
  let left = jobs;
  for (let i = 0; i < jobs; i++) {
    const p = spawn(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), `--shard=${i}`, `--jobs=${jobs}`, `--seed=${seed0}`, `--minutes=${minutes}`, `--games=${limit === Infinity ? 1e9 : limit}`], { stdio: ['ignore', 'pipe', 'inherit'] });
    let buf = '';
    p.stdout.on('data', (d) => {
      buf += d;
      for (let k; (k = buf.indexOf('\n')) >= 0; buf = buf.slice(k + 1)) take(JSON.parse(buf.slice(0, k)));
    });
    p.on('close', (code) => {
      if (code) take({ fail: 'こわれて止まった', game: -1, detail: `手分け${i} 終了番号${code}` });
      if (--left === 0) done();
    });
  }
  const add = (to, from) => Object.entries(from).forEach(([k, v]) => (to[k] = (to[k] ?? 0) + v));
  function take(m) {
    if (m.fail) {
      appendFileSync(log, `${JSON.stringify(m)}\n`);
      if (!sum.fails[m.fail]) console.log(`失敗: ${m.fail} 対局${m.game} ${m.detail}`);
      add(sum.fails, { [m.fail]: 1 });
      return;
    }
    sum.games++;
    sum.plies += m.plies;
    sum.hints += m.hints;
    add(sum.acts, m.acts);
    add(sum.ends, { [m.end]: 1 });
  }
  function done() {
    const list = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join('、') || 'なし';
    console.log(`対局 ${sum.games}、手数 ${sum.plies}、ヒントの突き合わせ ${sum.hints}`);
    console.log(`終わり方: ${list(sum.ends)}`);
    console.log(`動かし方: ${list(sum.acts)}`);
    const n = Object.values(sum.fails).reduce((a, b) => a + b, 0);
    console.log(n ? `失敗 ${n}件（${list(sum.fails)}）。くわしくは ${log}` : '失敗 0件');
    process.exitCode = n ? 1 : 0;
  }
}

// ---------------------------------------------------------------- 1つの手分け

async function child() {
  const stop = Date.now() + minutes * 60_000;
  const engine = createEngine();
  const note = console.warn;
  for (let n = only || seed0 + shard; only ? n === only : Date.now() < stop && n - seed0 < limit; n += only ? 1 : jobs) {
    const bag = { game: n, fails: 0, acts: {}, hints: 0, plies: 0, end: '' };
    bag.fail = (kind, detail, session) => {
      if (bag.fails++ > 3) return; // 1つの失敗から続けて出るものは、数件だけ残す
      const s = session?.saved;
      console.log(JSON.stringify({ fail: kind, game: n, detail, moves: s?.moves.join(' '), startFen: s?.startFen, options: s?.options, foe: s?.opponent }));
    };
    console.warn = (m) => bag.fail('AIの手が得られず、代わりの手で続けた', String(m));
    try {
      await play(n, engine, bag);
    } catch (e) {
      bag.fail('例外', e instanceof Error ? (e.stack ?? e.message).split('\n').slice(0, 6).join(' | ') : String(e));
    }
    console.warn = note;
    console.log(JSON.stringify({ game: n, plies: bag.plies, hints: bag.hints, acts: bag.acts, end: bag.end }));
    await new Promise((r) => setImmediate(r)); // 書き出しがたまらないように、一息入れる
  }
}

/** 本物のエンジンを、少し遅れて返事をする Worker のように見せる */
function fakeWorker(engine, random) {
  const w = {
    onmessage: null, dead: false,
    postMessage(q) {
      const { id, method, payload } = structuredClone(q);
      const later = (k) => setImmediate(() => {
        if (w.dead) return;
        if (k > 0) return later(k - 1);
        let data;
        try {
          data = { id, kind: 'result', value: engine[method](payload) };
        } catch (e) {
          data = { id, kind: 'error', message: e.message };
        }
        w.onmessage?.({ data: structuredClone(data) });
      });
      later(Math.floor(random() * 4));
    },
    terminate() {
      w.dead = true;
    },
  };
  return w;
}

const LEVELS = ['easy', 'normal', 'hard'];
const strong = { id: 'soak', style: {}, strength: { maxDepth: 6, nodes: 6000, timeMs: 1e9, noiseCp: 0, oversight: 0, marginCp: 0, book: 'none' } };
const weak = { id: 'soak-weak', style: {}, strength: { maxDepth: 1, nodes: 400, timeMs: 1e9, noiseCp: 150, oversight: 0.6, marginCp: 60, book: 'none' } };

async function play(n, engine, bag) {
  const random = seeded(n * 7919 + 17), chance = (p) => random() < p, pick = (a) => a[Math.floor(random() * a.length)];
  const did = (k) => (bag.acts[k] = (bag.acts[k] ?? 0) + 1);
  const style = pick(['random', 'random', 'weak', 'weak', 'strong', 'shuttle']);
  const options = {
    level: pick(LEVELS), side: pick(['w', 'b']), handicap: pick(['none', 'none', 'queen', 'rook']),
    teacher: chance(0.4), hints: true, undo: chance(0.8), base: chance(0.25) ? 60 : 0, inc: chance(0.5) ? 2 : 0,
  };
  const turn = () => new Promise((r) => setImmediate(r));
  let kept; // 端末に残っている記録
  const open = (saved) => {
    const client = new EngineClient(() => fakeWorker(engine, random));
    const s = new MatchSession({ saved, engine: client, onSave: (g) => (kept = g && JSON.stringify(g)), wait: async () => { for (let i = Math.floor(random() * 3); i > 0; i--) await turn(); } });
    s.client = client;
    s.on = (e) => {
      if (e.type === 'over') bag.over = (bag.over ?? 0) + 1;
    };
    return s;
  };
  let s = open(newGame('daniele', chance(0.5) ? 'story' : 'free', options, n, 1));
  bag.over = 0;
  s.start();
  let last = null;

  for (let guard = 0; guard < 700; guard++) {
    // ---- 相手の手番が終わるまで待つ。考え中の待ったと時間切れも、ここで起こす
    for (let k = 0; s.phase !== 'mine' && s.phase !== 'ask' && s.phase !== 'over'; k++) {
      if (k > 4000) return bag.fail('進行が止まった', `場面 ${s.phase}`, s);
      if (chance(0.004) && s.canUndo) {
        did('考え中の待った');
        s.undo();
      }
      if (s.clock) s.tick(random() * 0.02);
      await turn();
    }
    if (s.phase === 'over') break;
    if (s.phase === 'ask') {
      did('先生の声かけ');
      s.answerWarn(chance(0.6));
      continue;
    }
    audit(s, bag);
    const g = s.game, legal = g.legalMoves(), before = g.fen();
    if (g.ply >= 300) {
      s.resign();
      break;
    }

    // ---- 寄り道
    if (chance(0.05)) {
      did('指せない手');
      const from = Math.floor(random() * 64), to = Math.floor(random() * 64), ok = legal.some((m) => m.from === from && m.to === to);
      if (!ok && (s.play({ from, to }) || g.fen() !== before)) bag.fail('指せない手が通った', `${from}-${to}`, s);
    }
    if (chance(0.05)) {
      did('閉じて開き直す');
      s.suspend();
      s.dispose();
      if (!kept) return bag.fail('記録が残っていない', before, s);
      s = open(JSON.parse(kept));
      if (s.game.fen() !== before) return bag.fail('開き直すと局面が変わる', `${before} → ${s.game.fen()}`, s);
      if (s.game.repetitionCount() !== g.repetitionCount()) bag.fail('開き直すと千日手の数が変わる', before, s);
      s.start();
      continue;
    }
    if (chance(0.05) && s.canUndo) {
      did('待った');
      s.undo();
      if (!s.myTurn || s.phase !== 'mine') bag.fail('待ったの後に自分の番にならない', s.phase, s);
      continue;
    }
    if (chance(0.06)) {
      const kind = pick(['threat', 'suggest']), hurry = chance(0.4), p = s[kind]();
      did(hurry ? 'ヒントを待たずに指す' : 'ヒント');
      if (!hurry) {
        const r = await p;
        if (r === undefined && legal.length) bag.fail('ヒントが返らない', kind, s);
        if (kind === 'suggest' && r && !legal.some((m) => m.uci === r.uci)) bag.fail('指せない手を勧めた', r.uci, s);
        if (s.phase !== 'mine' || g.fen() !== before) bag.fail('ヒントで局面が変わった', kind, s);
      }
    }
    if (chance(0.04)) steady(s, engine, bag, random);
    if (chance(0.3)) {
      const o = s.drawOffer();
      if (g.fen() !== before) bag.fail('引き分けの下調べで局面が変わった', before, s);
      if (o && chance(0.5)) {
        did('引き分けの申告');
        if (!s.claimDraw() || s.phase !== 'over') bag.fail('引き分けを申告できない', o.kind, s);
        break;
      }
    }
    if (chance(0.002)) {
      did('投了');
      s.resign();
      break;
    }
    if (s.clock && chance(0.02)) {
      s.tick(random() * 40);
      if (s.phase === 'over') break;
    }

    // ---- 指す
    let m;
    if (style === 'random') m = pick(legal);
    else if (style === 'shuttle') {
      const back = last && legal.find((x) => x.from === last.to && x.to === last.from);
      m = back && chance(0.85) ? back : pick(legal.filter((x) => x.piece !== 'p' && !x.captured)) ?? pick(legal);
    } else {
      const u = engine.think({ startFen: s.saved.startFen, moves: g.uciMoves(), profile: style === 'strong' ? strong : weak, seed: n + g.ply }).uci;
      m = legal.find((x) => x.uci === u);
      if (!m) return bag.fail('AIが指せない手を選んだ', u, s);
    }
    last = m;
    if (!s.play(m)) return bag.fail('指せるはずの手が通らない', m.uci, s);
    if (s.phase === 'foe' && chance(0.02) && s.canUndo) {
      did('指した直後の待った');
      s.undo();
    }
  }

  // ---- 終わり
  bag.plies = s.game.ply;
  if (s.phase !== 'over') return bag.fail('終わらない', s.phase, s);
  await turn();
  if (bag.over !== 1) bag.fail('終わりの知らせが1回でない', String(bag.over), s);
  if (kept !== null) bag.fail('終わった対局の記録が残っている', '', s);
  const st = s.game.status();
  bag.end = String(st.reason);
  audit(s, bag);
  const moves = s.game.uciMoves(), ref = { startFen: s.saved.startFen, moves };
  if (st.winner && st.winner !== s.me && moves.length > 5 && chance(0.25)) {
    // 負けた一局のふり返りと、分かれ道での指し直し
    did('ふり返り');
    const ask = () => engine.review({ ...ref, playerColor: s.me, max: 2, nodes: 300_000, timeMs: 1e9 });
    const points = ask();
    engine.think({ moves: ['e2e4'], profile: PROFILES['rino-normal'], seed: 1 });
    if (JSON.stringify(ask()) !== JSON.stringify(points)) bag.fail('ふり返りの答えが2回で違う', '', s);
    for (const p of points) {
      const at = new Game(p.fen), can = at.legalMoves();
      if (!can.some((m) => m.uci === p.best) || !can.some((m) => m.uci === p.played) || p.best === p.played) bag.fail('ふり返りの手がおかしい', JSON.stringify(p), s);
      const r = engine.tryMove({ fen: p.fen, uci: pick(can).uci, best: p.best, playedUci: p.played, nodes: 40_000, timeMs: 1e9 });
      if (engine.tryMove({ fen: p.fen, uci: p.best, best: p.best, playedUci: p.played, nodes: 40_000, timeMs: 1e9 }).grade === 'worse') bag.fail('すすめた手を悪いと言う', JSON.stringify(p), s);
      if (!r.grade) bag.fail('指し直しに答えない', p.fen, s);
    }
  }
  s.dispose();
  s.client.dispose();
}

/** 局面・規則・場面のつじつま */
function audit(s, bag) {
  const g = s.game, fen = g.fen(), moves = g.uciMoves(), start = s.saved.startFen ?? START_FEN;
  const mine = g.legalMoves().map((m) => m.uci).sort().join(' ');
  loadLine(start, moves);
  const theirs = legalMoves().map(toUci).sort().join(' '), check = checkers() !== 0;
  const over = g.status();
  if (mine !== theirs && !(over.over && mine === '')) bag.fail('2つの規則で合法手が違う', `${fen}\n${mine}\n${theirs}`, s);
  if (g.inCheck() !== check) bag.fail('2つの規則で王手が違う', fen, s);
  const again = Game.fromMoves(start, moves);
  if (again.fen() !== fen) bag.fail('並べ直すと局面が違う', `${fen} / ${again.fen()}`, s);
  if (new Game(fen).legalMoves().map((m) => m.uci).sort().join(' ') !== mine && !over.over) bag.fail('局面だけから始めると合法手が違う', fen, s);
  // 千日手の数え方を、別のやり方でもう一度
  const seen = new Map(), key = (x) => {
    const [b, t, c, ep] = x.fen().split(' ');
    return [b, t, c, ep !== '-' && x.legalMoves().some((m) => m.piece === 'p' && m.captured && Math.abs(m.from - m.to) % 8 !== 0 && x.pieceAt(m.to) === null) ? ep : '-'].join(' ');
  };
  const walk = new Game(start);
  seen.set(key(walk), 1);
  for (const u of moves) {
    walk.move(u);
    const k = key(walk);
    seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const count = seen.get(key(walk));
  if (count !== g.repetitionCount()) bag.fail('千日手の数が違う', `${count} / ${g.repetitionCount()}`, s);
  const quiet = Number(fen.split(' ')[4]);
  if (!over.over && (mine === '' || count >= 5 || quiet >= 150)) bag.fail('終わっているのに続いている', `${fen} 同じ局面${count}回`, s);
  if (over.over !== (s.phase === 'over')) bag.fail('場面と局面が合わない', `${s.phase} ${over.reason}`, s);
  if (over.reason === 'checkmate' && !(check && theirs === '')) bag.fail('詰みでないのに詰み', fen, s);
  if (over.reason === 'stalemate' && (check || theirs !== '')) bag.fail('ステイルメイトの判定違い', fen, s);
  if (s.phase === 'mine' && !s.myTurn) bag.fail('自分の番でないのに指せる', fen, s);
  if (s.clock && (s.clock.w < 0 || s.clock.b < 0)) bag.fail('残り時間がマイナス', JSON.stringify(s.clock), s);
}

/** 同じ局面に2回きく。間に別の読みをはさみ、2回目は遅い端末の時計にする。答えが違えば失敗 */
function steady(s, engine, bag, random) {
  const ref = { startFen: s.saved.startFen, moves: s.game.uciMoves() };
  const slow = random() * 3;
  const asks = {
    狙い: () => engine.threats({ ...ref, max: 3 }),
    ヒント: () => engine.suggest({ ...ref, count: 3 }),
    声かけ: () => (ref.moves.length ? engine.judge(ref) : null),
    形勢: () => engine.evaluate(ref),
    相手の手: () => ({ ...engine.think({ ...ref, profile: PROFILES['ale-normal'], seed: 5 }), timeMs: 0 }),
  };
  const kinds = Object.keys(asks), kind = kinds[Math.floor(random() * kinds.length)];
  const real = globalThis.performance;
  const at = (step, f) => {
    let ms = 0;
    Object.defineProperty(globalThis, 'performance', { value: { now: () => (ms += step) }, configurable: true, writable: true });
    try {
      return JSON.stringify(f());
    } finally {
      Object.defineProperty(globalThis, 'performance', { value: real, configurable: true, writable: true });
    }
  };
  const a = at(0, asks[kind]);
  engine.think({ moves: ['e2e4', 'e7e5'], profile: PROFILES['marco-normal'], seed: 3 });
  engine.evaluate({ moves: ['d2d4'], nodes: 5000 });
  const b = at(slow, asks[kind]);
  bag.hints++;
  if (a !== b) bag.fail(`${kind}の答えが2回で違う`, `${s.game.fen()}\n${a}\n${b}`, s);
}

if (shard < 0 && !only) parent();
else await child();
