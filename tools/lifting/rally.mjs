// 長いラリーと大会の下調べ。ゲームには入らない、数えるための道具。
//
//   node --experimental-transform-types --no-warnings --import ./tools/chess/ts-hooks.mjs tools/lifting/rally.mjs <何を> [回数]
//     speed  相手が一度も落とさないとき、何回めに、球がどれだけ速く、判定がどれだけ細いか。腕前ごとに、何回まで届くか
//     cup    大会の4戦を、いまの「本気」の作りのまま遊ぶと、相手が落とす回・1試合の長さ・勝てる割合はどうなるか
//     draw   組み合わせの決め方ごとに、だれが、どの試合の相手になりやすいか
//
// 「ずれ」は、押す時刻のばらつき（標準偏差）。人の腕前の代わり。人がどれくらいずれるかは、ここでは分からない（速さテストのページではかる）。
const { LiftMatch, WINDOW, earnest } = await import('../../src/lifting/core.ts');
const { rng } = await import('../../src/core/math.ts');
const { FRIENDS } = await import('../../src/data/friends.ts');

const [what = 'speed', count] = process.argv.slice(2), at = (a, k) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))], pct = (v) => `${(v * 100).toFixed(0)}%`, ms = (v) => `${(v * 1000).toFixed(0)}`;
const bell = (seed) => { const r = rng(seed * 7919 + 13); return () => Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r()); };
/** フランクの番を、ずれ sigma 秒の人が押す。m の時計を、球が相手へ向かうまで進める */
function kick(m, z, sigma) {
  const f = m.flight, ev = m.tap(Math.max(m.arrival + z() * sigma, m.t + 0.001));
  for (let i = 0; m.flight === f && m.state === 'rally' && i < 400; i++) ev.push(...m.advance(m.t + 0.02));
  return ev;
}

/** 速さテスト用の相手。一度も落とさず、いつも PERFECT で返す */
function steady(m) {
  const plan = m.planRival;
  m.planRival = function () {
    plan.call(this);
    if (!this.plan.grade) this.plan = { at: this.flight.t0 + this.flight.dur + 0.02, delta: 0.02, grade: 'perfect' };
  };
  Object.assign(m.power, { slip: 0, tire: () => 0, awe: () => 0 });
  return m;
}
function speed(N) {
  const run = (seed, sigma, stop) => {
    const m = steady(new LiftMatch({ level: 'ex', seed, rivalSpecial: 'tempo', keep: 95 })), z = bell(seed), taps = [];
    m.advance(1.2);
    m.tap(1.3);
    for (let last = null; m.state === 'rally' && m.rally < stop; ) {
      if (m.flight.to !== 'player') { m.advance(m.t + 0.02); continue; }
      if (!m.flight.special) taps.push({ n: m.rally, dur: m.flight.dur, gap: last === null ? null : m.arrival - last, wide: WINDOW.bad * m.tight });
      last = m.arrival;
      kick(m, z, sigma);
    }
    return { n: m.rally, taps };
  };
  const all = Array.from({ length: N }, (_, i) => run(i + 1, 0.03, 112)).flatMap((x) => x.taps);
  for (const [a, b] of [[1, 10], [20, 24], [38, 42], [58, 62], [78, 82], [96, 104]]) {
    const z = all.filter((x) => x.n >= a && x.n <= b), mid = (k) => at(z.map((x) => x[k]).filter((v) => v !== null), 0.5);
    console.log(`${a}〜${b}回め  球がとどくまで ${mid('dur').toFixed(2)}秒  押す間かく ${mid('gap').toFixed(2)}秒  判定の幅 ±${ms(mid('wide'))}ミリ秒（せまいほう5% ±${ms(at(z.map((x) => x.wide), 0.05))}）`);
  }
  for (const s of [0.025, 0.03, 0.035, 0.04, 0.045, 0.05]) {
    const a = Array.from({ length: N }, (_, i) => run(i + 1, s, 400).n);
    console.log(`ずれ ${ms(s)}ミリ秒の人: 50回まで届く ${pct(a.filter((x) => x >= 50).length / N)}  80回 ${pct(a.filter((x) => x >= 80).length / N)}  100回 ${pct(a.filter((x) => x >= 100).length / N)}`);
  }
}

const ROUNDS = [['一回戦', 40, 60, 3], ['二回戦', 50, 70, 3], ['準決勝', 70, 90, 3], ['決勝', 80, 110, 5]];
const C = (a, b) => { let c = 1; for (let i = 0; i < b; i++) c = (c * (a - i)) / (i + 1); return c; };
/** 1点を取る割合 p から、n 点先取に勝つ割合と、試合の点の数 */
const win = (p, n) => Array.from({ length: n }, (_, k) => C(n - 1 + k, k) * p ** n * (1 - p) ** k).reduce((a, b) => a + b);
const points = (p, n) => Array.from({ length: n }, (_, k) => (n + k) * C(n - 1 + k, k) * (p ** n * (1 - p) ** k + (1 - p) ** n * p ** k)).reduce((a, b) => a + b);
function cup(N) {
  for (const floor of [undefined, 0.5]) {
    console.log(floor ? `\n■ 判定を、もとの ${pct(floor)} より細くしないとき` : '■ 判定の細くなり方は、いまの「本気」のまま');
    for (const [name, lo, hi, n] of ROUNDS) {
      const keep = (lo + hi) / 2, out = [];
      let drops;
      for (const sigma of [0, 0.03, 0.035, 0.045, 0.055]) {
        const pts = [];
        let sec = 0;
        for (let seed = 1; seed <= N; seed++) {
          const m = new LiftMatch({ level: 'ex', seed, rivalSpecial: 'tempo', keep }), z = bell(seed);
          if (floor) m.power.floor = floor;
          for (let g = 0; m.state !== 'over' && g < 9000; g++) {
            const ev = m.state === 'serve' && m.server === 'player' ? m.tap(m.t + 0.35) : m.state === 'rally' && m.flight.to === 'player' ? kick(m, z, sigma) : m.advance(m.t + 0.05);
            pts.push(...ev.filter((e) => e.type === 'point'));
          }
          sec += m.t;
        }
        const mine = pts.filter((e) => e.side === 'player'), p = mine.length / pts.length;
        if (!sigma) drops = [0.05, 0.5, 0.95].map((k) => at(mine.map((e) => e.rally), k));
        else out.push(`${ms(sigma)}: ${pct(win(p, n))}・${((sec / pts.length) * points(p, n) / 60).toFixed(1)}分`);
      }
      console.log(`${name}（${n}点・ねらい ${lo}〜${hi}回、keep ${keep}）  相手が落とす回 5%/中/95% ${drops.join('/')}  ずれごとの 勝てる割合・長さ  ${out.join('  ')}`);
    }
  }
}

function draw(N) {
  // 本気のチェスの強さ（tools/chess/spar.mjs で数えた値）
  const R = { luca: 1615, ale: 1700, fabio: 1756, marco: 1931, rino: 2084, gianluigi: 2121, andrea: 2576, daniele: 2851 }, ids = Object.keys(R), names = (c) => ids.map((x) => `${FRIENDS[x].name}${pct((c[x] ?? 0) / N)}`).join(' ');
  const mix = (l) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  for (const [how, S] of [['くじだけ', 2000], ['強い2匹は奥の山', 2000], ['強い2匹は奥の山', 2400]]) {
    const p = (a, b) => 1 / (1 + 10 ** ((R[b] - R[a]) / S)), beat = (a, b) => (Math.random() < p(a, b) ? a : b), c = [{}, {}, {}, {}];
    for (let i = 0; i < N; i++) {
      let first, o;
      if (how === 'くじだけ') [first, ...o] = mix(ids);
      else {
        // ダニエレは反対の山。アンドレアは、二回戦の相手にはならない。どちらも一回戦には出ない
        const low = mix(ids.slice(0, 6));
        first = low.pop();
        const second = low.pop(), rest = mix([...low, 'andrea']);
        o = [second, rest[0], rest[1], rest[2], 'daniele', rest[3], rest[4]];
      }
      [first, o[0], beat(o[1], o[2]), beat(beat(o[3], o[4]), beat(o[5], o[6]))].forEach((x, k) => (c[k][x] = (c[k][x] ?? 0) + 1));
    }
    console.log(`\n${how}（差 ${S} で 10倍）  ルカがダニエレに勝つ ${pct(p('luca', 'daniele'))}`);
    ROUNDS.forEach(([r], k) => console.log(`  ${r}の相手  ${names(c[k])}`));
  }
}

({ speed: () => speed(+(count ?? 400)), cup: () => cup(+(count ?? 200)), draw: () => draw(+(count ?? 80000)) })[what]();
