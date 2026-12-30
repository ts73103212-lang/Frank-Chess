// 同じ試験を何度もくり返し、「まれに落ちる」試験を見つけて、落ち方ごとに数える。
// 使い方: node tools/chess/repeat.mjs [--minutes=20] [--busy=2] [--path=tests/unit/chess] [--seed=1]
//
// 毎回、試験の順番を入れかえる（順番で結果が変わる＝前の試験の名残がある、を見つけるため）。
// --busy=N は、同時に CPU を使い切る仕事を N 本走らせる（混んだ端末のまね。時間にたよる試験を見つけるため）。
// 落ちたら、試験の名前・理由・順番の番号を出す。同じ番号で --seed=番号 --minutes=0 とすれば、同じ順番で1回だけ回せる。
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';

const flag = (name, or) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? or;
const minutes = Number(flag('minutes', 20)), busy = Number(flag('busy', 2)), path = flag('path', 'tests/unit/chess');
let seed = Number(flag('seed', 1));

const dir = '.cache/repeat', out = `${dir}/run-${process.pid}.json`;
mkdirSync(dir, { recursive: true });
const load = Array.from({ length: busy }, () => spawn(process.execPath, ['-e', 'for (;;) Math.sqrt(Math.random())'], { stdio: 'ignore' }));
process.on('exit', () => load.forEach((p) => p.kill()));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(130));

const until = Date.now() + minutes * 60_000, fails = new Map(), secs = [];
let tests = 0;
do {
  const t0 = Date.now(), args = ['node_modules/vitest/vitest.mjs', 'run', path, '--reporter=json', `--outputFile=${out}`, '--sequence.shuffle', `--sequence.seed=${seed}`];
  const code = await new Promise((f) => spawn(process.execPath, args, { stdio: 'ignore' }).on('exit', f));
  secs.push((Date.now() - t0) / 1000);
  let r = null;
  try {
    r = JSON.parse(readFileSync(out, 'utf8'));
    rmSync(out);
  } catch {
    // 結果のファイルがないのは、試験の前で止まったとき。下で数える
  }
  const bad = [];
  if (!r) bad.push(['（結果が残らなかった）', `終了コード ${code}`]);
  for (const f of r?.testResults ?? []) {
    if (f.status === 'failed' && !f.assertionResults.some((a) => a.status === 'failed')) bad.push([f.name, f.message]);
    for (const a of f.assertionResults) {
      tests++;
      if (a.status === 'failed') bad.push([a.fullName, a.failureMessages[0] ?? '']);
    }
  }
  for (const [name, why] of bad) {
    // 数字だけが違う落ち方は、同じ落ち方として数える
    const line = why.split('\n')[0].slice(0, 200), key = `${name}\n    ${line.replace(/-?\d+(\.\d+)?/g, 'N')}`;
    const e = fails.get(key) ?? { n: 0, seeds: [] };
    e.n++;
    e.seeds.push(seed);
    fails.set(key, e);
    console.log(`落ちた（順番 ${seed}、${secs.length}回め）: ${name}\n    ${line}`);
  }
  seed++;
} while (Date.now() < until);

const mean = secs.reduce((a, b) => a + b, 0) / secs.length;
console.log(`${path} を ${secs.length}回、のべ ${tests}件（1回 平均${mean.toFixed(0)}秒・最長${Math.max(...secs).toFixed(0)}秒、負荷 ${busy}本）`);
if (!fails.size) console.log('落ちた試験 なし');
for (const [key, e] of [...fails].sort((a, b) => b[1].n - a[1].n)) console.log(`${e.n}回: ${key}\n    順番 ${e.seeds.slice(0, 8).join(', ')}`);
process.exit(fails.size ? 1 : 0);
