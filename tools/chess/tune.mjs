// 評価の数値を、自己対局の結果に合わせて調整する（Texel 方式）。データは gen-data.mjs で作った自前のものだけを使う。
// 使い方: node --import ./tools/chess/ts-hooks.mjs tools/chess/tune.mjs <出力.ts> <データ...>
//
// 評価はほとんどの項目について「使った回数 × 数値」の足し算なので、局面ごとに回数を一度だけ数えておけば、
// あとは評価関数を呼ばずに当てはめができる。キングの危険度だけは2乗が入るので、傾きで近似して数回くり返す。
import { readFileSync, writeFileSync } from 'node:fs';
import { S_PHI, S_PSQ, S_SIDE, SQ64, count, list, setFen, st } from '../../src/chess/engine/board.ts';
import { DANGER, TABLES, evaluate, installPsq, unpackEg, unpackMg } from '../../src/chess/engine/eval.ts';
import { prepareKpk } from '../../src/chess/engine/kpk.ts';

const [, , out, ...files] = process.argv;
const ROUNDS = Number(process.env.ROUNDS ?? 2);
const EPOCHS = Number(process.env.EPOCHS ?? 60);
/** 初期値へ引き戻す強さ。出番の少ない項目が偶然に振り回されないようにする */
const PULL = Number(process.env.PULL ?? 2e-7);
/** 勝敗そのものと、読みの点のどちらをどれだけ信じるか */
const RESULT_WEIGHT = Number(process.env.RESULT_WEIGHT ?? 0.5);
const STEP = 256;

prepareKpk();
const seen = new Set();
const rows = [];
for (const file of files) {
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    const [fen, score, result] = line.split('|');
    const key = fen.split(' ').slice(0, 4).join(' ');
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ fen, score: Number(score), result: Number(result) });
  }
}
seen.clear();
const n = rows.length;
console.log('局面', n);

// ---- 調整する項目の一覧。位置表は左右対称な駒（ナイト・ビショップ・ルーク・クイーン）では左右をまとめる
const PST = { pawnPst: 1, knightPst: 2, bishopPst: 3, rookPst: 4, queenPst: 5, kingPst: 6 };
const params = [];
const slot = {};
for (const name of Object.keys(TABLES)) {
  slot[name] = new Int32Array(TABLES[name].length).fill(-1);
  for (let i = 0; i < TABLES[name].length; i++) {
    if (name === 'value' && (i === 0 || i === 6)) continue;
    if (name === 'pawnPst' && (i < 8 || i >= 56)) continue;
    const mirrored = name in PST && name !== 'pawnPst' && name !== 'kingPst' ? Math.min(i, i ^ 7) : i;
    if (mirrored !== i) {
      slot[name][i] = slot[name][mirrored];
      continue;
    }
    slot[name][i] = params.length;
    params.push({ name, row: i, mg: unpackMg(TABLES[name][i]), eg: unpackEg(TABLES[name][i]) });
  }
}
const P = params.length;
const D = DANGER.length;
const counted = Object.keys(TABLES).filter((k) => k !== 'value' && !(k in PST));
console.log('項目', P * 2 + D);

const prior = new Float64Array(P * 2 + D);
params.forEach((p, i) => {
  prior[i * 2] = p.mg;
  prior[i * 2 + 1] = p.eg;
});
for (let i = 0; i < D; i++) prior[P * 2 + i] = DANGER[i];
const theta = prior.slice();

function install(values) {
  for (const name of Object.keys(TABLES)) {
    for (let i = 0; i < TABLES[name].length; i++) {
      const s = slot[name][i];
      if (s >= 0) TABLES[name][i] = (Math.round(values[s * 2]) << 16) + Math.round(values[s * 2 + 1]);
    }
  }
  for (let i = 0; i < D; i++) DANGER[i] = Math.round(values[P * 2 + i]);
  installPsq();
}

// ---- 局面ごとの回数を数える
const base = new Float32Array(n);
const mgWeight = new Float32Array(n);
const egWeight = new Float32Array(n);
const dangerSlope = new Float32Array(n * D);
const offset = new Int32Array(n + 1);
let index = new Int16Array(n * 90);
let amount = new Float32Array(n * 90);
let used = 0;
let fresh = 1;

const whiteEval = () => {
  // ポーンの記憶を使わせないため、鍵を毎回変える
  st[S_PHI] = ++fresh;
  const v = evaluate();
  return st[S_SIDE] === 0 ? v : -v;
};
function push(i, v) {
  if (used === index.length) {
    const a = new Int16Array(Math.round(used * 1.3));
    a.set(index);
    index = a;
    const b = new Float32Array(Math.round(used * 1.3));
    b.set(amount);
    amount = b;
  }
  index[used] = i;
  amount[used++] = v;
}

function measure() {
  used = 0;
  const local = new Float64Array(P);
  for (let i = 0; i < n; i++) {
    offset[i] = used;
    setFen(rows[i].fen);
    const v0 = whiteEval();
    base[i] = v0;
    const psq = st[S_PSQ];
    st[S_PSQ] = psq + (STEP << 16);
    const mg = (whiteEval() - v0) / STEP;
    st[S_PSQ] = psq + STEP;
    const eg = (whiteEval() - v0) / STEP;
    st[S_PSQ] = psq;
    mgWeight[i] = mg;
    egWeight[i] = eg;
    local.fill(0);
    if (mg === 0 && eg === 0) continue; // 表引きの終盤など、数値が関係ない局面
    for (const [name, type] of Object.entries(PST)) {
      for (const side of [0, 1]) {
        const code = type | (8 << side);
        for (let k = 0; k < count[code]; k++) {
          const sq = SQ64[list[(code << 4) + k]] ^ (side === 0 ? 0 : 56);
          const s = slot[name][sq];
          if (s >= 0) local[s] += side === 0 ? 1 : -1;
          if (slot.value[type] >= 0) local[slot.value[type]] += side === 0 ? 1 : -1;
        }
      }
    }
    const viaMg = Math.abs(mg) >= Math.abs(eg);
    const weight = viaMg ? mg : eg;
    const bump = viaMg ? STEP << 16 : STEP;
    for (const name of counted) {
      const t = TABLES[name];
      for (let r = 0; r < t.length; r++) {
        const keep = t[r];
        t[r] = keep + bump;
        const times = Math.round((whiteEval() - v0) / STEP / weight);
        t[r] = keep;
        if (times !== 0) local[slot[name][r]] += times;
      }
    }
    for (let k = 0; k < D; k++) {
      const keep = DANGER[k];
      DANGER[k] = keep + 8;
      dangerSlope[i * D + k] = (whiteEval() - v0) / 8;
      DANGER[k] = keep;
    }
    for (let k = 0; k < P; k++) if (local[k] !== 0) push(k, local[k]);
  }
  offset[n] = used;
}

// ---- 当てはめ
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
/** 読みの点から勝率への換算の幅。調整の前後で点の物差しが変わらないよう、最初に一度だけ決める */
let scale = 0;
{
  let bestLoss = Infinity;
  for (let s = 80; s <= 500; s += 5) {
    let loss = 0;
    for (const r of rows) loss += (sigmoid(r.score / s) - r.result) ** 2;
    if (loss < bestLoss) {
      bestLoss = loss;
      scale = s;
    }
  }
  console.log('換算の幅', scale, '読みの点の誤差', (bestLoss / n).toFixed(5));
}
const target = Float32Array.from(rows, (r) => RESULT_WEIGHT * r.result + (1 - RESULT_WEIGHT) * sigmoid(r.score / scale));
// 同じ対局の局面が両方に混ざらないよう、連続した塊ごとに分ける
const isHeldOut = (i) => ((i / 500) | 0) % 12 === 0;
const train = [];
const held = [];
for (let i = 0; i < n; i++) (isHeldOut(i) ? held : train).push(i);

function predict(i, delta) {
  let mg = 0;
  let eg = 0;
  for (let k = offset[i]; k < offset[i + 1]; k++) {
    mg += amount[k] * delta[index[k] * 2];
    eg += amount[k] * delta[index[k] * 2 + 1];
  }
  let v = base[i] + mg * mgWeight[i] + eg * egWeight[i];
  for (let k = 0; k < D; k++) v += dangerSlope[i * D + k] * delta[P * 2 + k];
  return v;
}
const lossOver = (ids, delta) => {
  let sum = 0;
  for (const i of ids) sum += (sigmoid(predict(i, delta) / scale) - target[i]) ** 2;
  return sum / ids.length;
};

for (let round = 0; round < ROUNDS; round++) {
  const t0 = performance.now();
  install(theta);
  measure();
  console.log(`${round + 1}回目 数え上げ ${((performance.now() - t0) / 1000).toFixed(1)}秒 ${(used / n).toFixed(0)}項目/局面`);
  const from = theta.map(Math.round);
  const size = P * 2 + D;
  const delta = new Float64Array(size);
  const m = new Float64Array(size);
  const v = new Float64Array(size);
  const g = new Float64Array(size);
  console.log('  前: 学習', lossOver(train, delta).toFixed(6), '確認', lossOver(held, delta).toFixed(6));
  const batch = 8192;
  let t = 0;
  let bestHeld = Infinity;
  let best = delta.slice();
  for (let epoch = 0; epoch < EPOCHS; epoch++) {
    for (let i = train.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      const x = train[i];
      train[i] = train[j];
      train[j] = x;
    }
    const rate = 0.6 * (1 - epoch / EPOCHS) ** 1.5 + 0.02;
    for (let b = 0; b + batch <= train.length || b === 0; b += batch) {
      g.fill(0);
      const end = Math.min(train.length, b + batch);
      for (let q = b; q < end; q++) {
        const i = train[q];
        const p = sigmoid(predict(i, delta) / scale);
        const d = ((p - target[i]) * p * (1 - p) * 2) / scale / (end - b);
        const dm = d * mgWeight[i];
        const de = d * egWeight[i];
        for (let k = offset[i]; k < offset[i + 1]; k++) {
          g[index[k] * 2] += amount[k] * dm;
          g[index[k] * 2 + 1] += amount[k] * de;
        }
        for (let k = 0; k < D; k++) g[P * 2 + k] += dangerSlope[i * D + k] * d;
      }
      t++;
      for (let k = 0; k < size; k++) {
        const grad = g[k] + 2 * PULL * (from[k] + delta[k] - prior[k]);
        m[k] = 0.9 * m[k] + 0.1 * grad;
        v[k] = 0.999 * v[k] + 0.001 * grad * grad;
        delta[k] -= (rate * (m[k] / (1 - 0.9 ** t))) / (Math.sqrt(v[k] / (1 - 0.999 ** t)) + 1e-9);
      }
    }
    if (epoch % 5 === 4) {
      const h = lossOver(held, delta);
      if (h < bestHeld) {
        bestHeld = h;
        best = delta.slice();
      }
      if (epoch % 15 === 14) console.log(`  ${epoch + 1}周 学習 ${lossOver(train, delta).toFixed(6)} 確認 ${h.toFixed(6)}`);
    }
  }
  for (let k = 0; k < size; k++) theta[k] = from[k] + best[k];
}
install(theta);

// ---- 書き出し
const format = (list) => {
  const per = list.length === 64 ? 8 : list.length > 10 ? 7 : list.length;
  let text = '';
  for (let i = 0; i < list.length; i += per) {
    text += `    ${list.slice(i, i + per).map((x) => `[${unpackMg(x)}, ${unpackEg(x)}]`).join(', ')},\n`;
  }
  return text;
};
let source = `// 評価の数値。すべて [中盤, 終盤] の組（センチポーン）。
// 素朴な初期値から始めて、自前エンジンどうしの対局の勝敗に合うように tools/chess/tune.mjs で調整した。
// 位置表は白から見た向きで、a1 が先頭、h8 が末尾。

type Pair = readonly [number, number];

export const RAW: Record<Exclude<EvalTable, 'danger'>, readonly Pair[]> & { danger: readonly number[] } = {
`;
for (const name of Object.keys(TABLES)) source += `  ${name}: [\n${format([...TABLES[name]])}  ],\n`;
source += `  danger: [${[...DANGER].join(', ')}],\n};\n\nexport type EvalTable =\n`;
source += `${[...Object.keys(TABLES), 'danger'].map((k) => `  | '${k}'`).join('\n')};\n`;
writeFileSync(out, source);
