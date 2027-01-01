// 1人の人が、画面を閉じずに「はじめから」旅の終わりの先まで遊びきるのを、まねる。街と街のつなぎ、落ちる所、重くなっていく所をさがす道具
//
//   tools/world/look/build.sh
//   node --experimental-transform-types --no-warnings --import ./tools/chess/ts-hooks.mjs tools/play/whole.mjs
//
//   OUT=<写真と記録の置き場>  SIZE=375x667  SPEED=<歩く時間を何倍速で>  TOUR=1（街の物ぜんぶにさわる）
//   FROM=<街の id か、記録の JSON ファイル>（そこから始める） UNTIL=<街か step>（そこで終わる） LIMIT=<分>
//   CHAOS=<0〜1>（押すたびに、その割合で、2度押し・閉じて開き直す・裏へ回す・メニュー・描画が切れる・電波が切れる、のどれか） SEED=<数>
//
// 詰めチェスは答えを指し、対局は数手を本当に指してから決着だけを呼び、リフティングは届く時刻にたたく。
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mating } from '../../src/chess/mate.ts';
import { Game } from '../../src/chess/rules.ts';
import { rng } from '../../src/core/math.ts';
import { LESSONS, shortest } from '../../src/data/lessons.ts';
import { PUZZLES, puzzleLesson } from '../../src/data/puzzles.ts';
import { booted, launch, serve } from '../world/look/srv.mjs';

const E = process.env, OUT = E.OUT ?? '.cache/whole', SPEED = +(E.SPEED ?? 2.5), TOUR = E.TOUR === '1', CHAOS = +(E.CHAOS ?? 0), LIMIT = +(E.LIMIT ?? 110);
const [W, H] = (E.SIZE ?? '375x667').split('x').map(Number), rnd = rng(+(E.SEED ?? 1)), T0 = Date.now();
mkdirSync(OUT, { recursive: true });
const LOG = `${OUT}/log.txt`;
writeFileSync(LOG, '');
const at = () => { const s = Math.round((Date.now() - T0) / 1000); return `${String(Math.floor(s / 60)).padStart(3)}:${String(s % 60).padStart(2, '0')}`; };
const say = (...a) => { const t = `${at()} ${a.join(' ')}`; console.log(t); appendFileSync(LOG, t + '\n'); };
const problems = [];
const bad = (t) => { problems.push(`${at()} ${t}`); say('★', t); };

const S = await serve(), b = await launch();
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, locale: 'ja-JP' });
// 長くかかった仕事を、そのときの場面といっしょに書きとめる
await ctx.addInitScript(() => {
  window.__long = [];
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) {
      const f = window.fc, veil = !!document.querySelector('.veil.on, #boot');
      if (e.duration > 90) window.__long.push([Math.round(e.duration), f?.mode?.name ?? '-', f?.stage?.world?.city ?? '', f?.stage?.world?.area ?? '', veil ? '幕' : '', f?.talk?.open ? '会話' : '']);
    }
  }).observe({ type: 'longtask', buffered: true });
});
let p, cdp, expected = 0; // expected: わざと電波を切っている間の、読みこみの失敗
async function page() {
  p = await ctx.newPage();
  p.on('pageerror', (e) => bad(`例外 ${e.message} ${(e.stack ?? '').split('\n').slice(1, 4).map((x) => x.trim().replace(/http\S+\//, '')).join(' < ')}`));
  p.on('console', (m) => m.type() === 'error' && !expected && bad(`記録 ${m.text().slice(0, 300)}`));
  p.on('response', (r) => r.status() >= 400 && !/favicon/.test(r.url()) && bad(`読めない ${r.status()} ${r.url().split('/').slice(-2).join('/')}`));
  await p.goto(`${S.url}/game/index.html?debug`);
  await ready();
}
async function ready() {
  await booted(p);
  await p.evaluate(({ v }) => { fc.timeScale = 1; fc.save.data.settings.fps = true; fc.applySettings(); window.__speed = v; }, { v: SPEED });
  cdp = await ctx.newCDPSession(p);
  await cdp.send('Performance.enable');
}
await page();
if (E.FROM) {
  const ROUTE = ['roma', 'bari', 'napoli', 'firenze', 'bologna', 'venezia', 'torino', 'milano'], i = ROUTE.indexOf(E.FROM);
  const x = i < 0 ? JSON.parse(readFileSync(E.FROM, 'utf8')) : { started: true, exp: 'new', step: 'after', city: E.FROM, visited: ROUTE.slice(0, i + 1), flags: { ticket: 1, marks: 31, lifted: 1 }, trips: {} };
  await p.evaluate((x) => { Object.assign(fc.save.data, x); fc.save.save(); fc.persist = () => undefined; fc.mode = null; }, x);
  await p.reload();
  await ready();
}

// ---------------------------------------------------------------- 画面を見る

const look = () => p.evaluate(() => {
  const clean = (t) => (t ?? '').replace(/[\u200b\u2060\s]+/g, ''), m = fc.mode, d = fc.save.data, st = fc.stage;
  const seen = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && c.display !== 'none' && !e.disabled && e.getAttribute('aria-disabled') !== 'true' && !e.closest('[hidden]'); };
  const f = st?.frank?.root.position, trip = d.trips[d.city];
  const over = ['.result', '.endcard', '.sheet-back', '.promo'].map((s) => [...document.querySelectorAll(s)].filter(seen).pop()).find(Boolean) ?? null;
  const buttons = [...(over ?? document).querySelectorAll('button')].filter(seen);
  window.__b = buttons;
  return {
    mode: m?.name ?? null, busy: !!m?.busy, veil: !!document.querySelector('.veil.on'), talk: fc.talk.open, text: clean(document.querySelector('.talk-text')?.textContent),
    choices: [...document.querySelectorAll('.choice')].filter(seen).map((e) => clean(e.firstChild?.textContent || e.textContent)),
    over: over ? over.className : null, b: buttons.map((e) => ({ t: clean(e.textContent) || e.getAttribute('aria-label') || '', a: e.getAttribute('aria-label') ?? '', id: e.id, c: e.className, hud: !!e.closest('.hud-btns') || e.id === 'action' || e.id === 'mini-map' })),
    lot: !!document.querySelector('#lot'), duel: !!document.querySelector('#duel'),
    goal: clean(document.querySelector('.goal')?.textContent), city: d.city, step: d.step, area: st?.world?.area, done: trip ? Object.keys(trip.done).length : 0, marks: d.flags.marks ?? 0,
    at: f ? [+f.x.toFixed(1), +f.z.toFixed(1)] : null, walking: !!m?.walker?.walking, near: m?.near?.id ?? null, pal: m?.palId ?? null, lead: m?.name === 'walk' && m.o?.lead ? { x: m.o.lead.x, z: m.o.lead.z, area: m.o.lead.area } : null,
    spots: m?.name === 'walk' ? (m.spots ?? []).filter((s) => !s.when || s.when()).map((s) => ({ id: s.id, x: s.x, z: s.z, r: s.r, goal: !!s.goal, label: clean(s.label), area: s.area ?? null })) : [],
    key: JSON.stringify([d.step, d.city, d.visited, Object.keys(d.flags).map((k) => k + d.flags[k]), Object.entries(d.trips).map(([k, t]) => [k, Object.keys(t.done), t.flags]), Object.keys(d.found), Object.keys(d.lessons), d.tally, d.lift]),
    gim: ['.bologna-pillar', '.torino-march', '.napoli-dark', '.bari-table', '.bari-card', '#gioco', '#titoli', '.napoli-lens', '.firenze-porco'].find((q) => document.querySelector(q)) ?? null,
  };
});
let shots = 0;
const snap = async (n) => { await p.screenshot({ path: `${OUT}/${String(shots++).padStart(3, '0')}_${n}.png` }).catch(() => undefined); };

/** 持ち物の数。街を出入りするたびに、増えつづけていないか */
const rows = [];
async function weigh(name) {
  await cdp.send('HeapProfiler.collectGarbage').catch(() => undefined);
  const { metrics } = await cdp.send('Performance.getMetrics'), g = (k) => metrics.find((m) => m.name === k)?.value ?? 0;
  const x = await p.evaluate(() => {
    const i = fc.gfx.renderer.info; let n = 0; fc.stage.scene.traverse(() => n++);
    const l = window.__long.splice(0);
    return { geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs.length, obj: n, dom: document.querySelectorAll('#app *').length, mb: +(/ (\d+)MB/.exec(document.querySelector('.fps')?.textContent ?? '')?.[1] ?? 0), songs: fc.audio.tracks.length, amb: fc.audio.ambient.size, actors: fc.stage.actors.map((a) => a.id).join(','), long: l };
  });
  const r = { name, heap: +(g('JSHeapUsedSize') / 1e6).toFixed(1), nodes: g('Nodes'), ears: g('JSEventListeners'), ...x };
  rows.push(r);
  const open = r.long.filter((l) => !l[4]).sort((a, c) => c[0] - a[0]);
  say(`［${name}］ heap ${r.heap}MB 絵 ${r.mb}MB 形 ${r.geo} 絵の数 ${r.tex} 描き方 ${r.prog} 物 ${r.obj} DOM ${r.dom}/${r.nodes} 聞き手 ${r.ears} 曲 ${r.songs}/${r.amb} 犬 ${r.actors}｜長い仕事 ${open.length}回 ${open.slice(0, 4).map((l) => `${l[0]}ms(${l.slice(1, 4).join(' ')}${l[5]})`).join(' ')}`);
  writeFileSync(`${OUT}/rows.json`, JSON.stringify(rows));
  writeFileSync(`${OUT}/save.json`, await p.evaluate(() => JSON.stringify(fc.save.data)));
}

// ---------------------------------------------------------------- 押す

const tap = async (x, y) => { await p.touchscreen.tap(x, y); if (CHAOS && rnd() < CHAOS) { await p.waitForTimeout(40 + rnd() * 90); await p.touchscreen.tap(x, y); } };
/** i 番目のボタンを、指で押す。ほかの物にかくれていれば、それも問題 */
async function press(i, why = '') {
  const r = await p.evaluate((i) => {
    const e = window.__b[i]; if (!e?.isConnected) return null;
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect(), x = q.x + q.width / 2, y = q.y + q.height / 2, top = document.elementFromPoint(x, y);
    return { x, y, ok: !!top && (e.contains(top) || top.contains(e)), top: top ? `${top.tagName}.${top.className}#${top.id}` : 'なし', t: e.textContent || e.ariaLabel };
  }, i);
  if (!r) return;
  if (!r.ok) { await p.waitForTimeout(400); hidden.set(r.t, (hidden.get(r.t) ?? 0) + 1); if (hidden.get(r.t) === 6) bad(`押せない所にボタン「${r.t}」 上に ${r.top} ${why}`); }
  await tap(r.x, r.y);
}
const did = new Set(), summer = new Set(), hidden = new Map(), chosen = new Map(), tried = new Set(), fails = new Map();
const LATER = /またあとで|^やめる|もどる|とじる|やめておく|まだいい|^あとで/;

async function choose(s) {
  const want = s.step === 'done' && s.city !== 'roma' ? [['match', /本気の一局|いどむ/], ['lift', /本気の.?リフティング/]].find(([x, re]) => !did.has(`${s.city}/${x}`) && s.choices.some((c) => re.test(c))) : null;
  if (want) { did.add(`${s.city}/${want[0]}`); const c = s.choices.findIndex((x) => want[1].test(x)); say(`  夏の選択「${s.choices[c]}」`); await p.locator('.choice').nth(c).tap({ timeout: 4000 }).catch(() => undefined); return; }
  const k = (c) => `${s.text}|${c}`, n = (c) => (chosen.get(k(c)) ?? 0) + (LATER.test(c) ? 1.5 : 0) + (/とばして|はやく街へ/.test(c) ? 1 : 0) - ((/一局/.test(s.goal) && /一局やろう|いどむ/.test(c)) || (/ボール|リフティング/.test(s.goal) && /リフティング/.test(c)) ? 0.6 : 0);
  let i = 0;
  s.choices.forEach((c, j) => { if (n(c) < n(s.choices[i])) i = j; });
  chosen.set(k(s.choices[i]), (chosen.get(k(s.choices[i])) ?? 0) + 1);
  say(`  選ぶ「${s.choices[i]}」 ← ${s.text.slice(0, 30)}`);
  await p.waitForTimeout(380);
  const r = await p.evaluate((i) => { const e = [...document.querySelectorAll('.choice')][i]?.getBoundingClientRect(); return e && [e.x + e.width / 2, e.y + e.height / 2]; }, i);
  if (r) await tap(...r);
}

// ---------------------------------------------------------------- 場面ごと

const sq = (n) => 'abcdefgh'[n & 7] + ((n >> 3) + 1);
async function move(uci) {
  const go = async (n) => { const q = await p.evaluate((n) => { const v = fc.mode?.table?.locate(n.charCodeAt(0) - 97 + (Number(n[1]) - 1) * 8); return v && [v.x, v.y]; }, n); if (q) await p.touchscreen.tap(...q); };
  await go(uci.slice(0, 2));
  await p.waitForFunction(() => fc.mode?.table?.sel !== null, null, { timeout: 4000 }).catch(() => undefined);
  await go(uci.slice(2, 4));
  if (uci.length === 5) { await p.waitForTimeout(450); await p.locator('.promo button', { hasText: { q: 'クイーン', r: 'ルーク', b: 'ビショップ', n: 'ナイト' }[uci[4]] }).tap({ timeout: 4000 }).catch(() => undefined); }
}
let nowAt = '';
async function lesson(s) {
  const i = s.b.findIndex((x) => /orange/.test(x.c) && !/lesson-/.test(x.id));
  if (i >= 0 && !(await p.evaluate(() => fc.mode?.table?.enabled))) { await p.waitForTimeout(350); return press(i); }
  const q = await p.evaluate(() => {
    const m = fc.mode, st = m?.state;
    if (m?.name !== 'lesson' || !m.table?.enabled || fc.stage.rig.moving || !st) return null;
    return { id: m.o.lessons[m.at].id, step: m.step, at: st.at, cheese: st.cheese, foes: st.foes, found: [...st.found], legal: st.game?.legalMoves().map((x) => [x.uci, x.captured ? 'capture' : x.piece === 'k' ? 'move' : 'block']) ?? [], mid: st.mid, left: st.left };
  });
  if (!q) return p.waitForTimeout(200);
  if (q.id !== nowAt) say(`  教室 ${(nowAt = q.id)}`);
  const step = [...LESSONS, ...PUZZLES.map(puzzleLesson)].find((l) => l.id === q.id).steps[q.step];
  const uci = step.kind === 'collect' ? sq(q.at) + sq(shortest(step, q.at, q.cheese, q.foes)[0]) : step.goal.type === 'escape' ? q.legal.find((x) => !q.found.includes(x[1]))[0] : q.mid ? mating(new Game(q.mid), q.left)[0] : step.hint;
  await move(uci);
  await p.waitForTimeout(350);
}

/** 一局。3手ほど本当に指してから、決着を呼ぶ。友だちには、はじめに1度負けて、もう一局 */
const bouts = new Map(), k0 = (q) => `${q.foe} ${q.ply}手め`;
async function match() {
  const q = await p.evaluate(() => {
    const m = fc.mode, s = m?.s;
    if (!s) return null;
    return { foe: s.saved.opponent, ply: s.game.ply, me: s.me, mine: s.phase === 'mine' && m.table?.enabled && !fc.stage.rig.moving, legal: s.game.legalMoves().map((x) => x.uci), phase: s.phase, ex: s.saved.options.level };
  });
  if (!q || q.phase === 'over') return p.waitForTimeout(300);
  if (!q.mine) return p.waitForTimeout(200);
  const k = `${q.foe}/${q.ex}`, n = bouts.get(k) ?? 0;
  const off = await p.evaluate(() => {
    const { table: { b3 }, s } = fc.mode, seen = Array(64).fill('.');
    if (b3.busy || fc.mode.pendingLand) return null;
    for (const m of b3.men) if (!m.dead) seen[Math.round(3.5 - m.z) * 8 + Math.round(m.x + 3.5)] = m.color + m.type;
    const a = seen.join(' '), b = s.game.board().map((x) => (x ? x.color + x.type : '.')).join(' ');
    return a === b ? null : `${a} / ${b}`;
  }).catch(() => null);
  if (off) bad(`見えている盤が、局面とちがう ${k0(q)} ${off}`);
  if (q.ply < 5) {
    const calm = q.legal.filter((m) => 'cdefgh'.includes(m[0]) && '23'.includes(m[1]) && '34'.includes(m[3])); // はじめの数手は、ポーンを進めるだけ
    await move((calm.length ? calm : q.legal)[Math.floor(rnd() * (calm.length || q.legal.length))]);
    return p.waitForTimeout(300);
  }
  const boss = !/^(tito|adriano)$|_/.test(q.foe), lose = boss && n === 0 && E.LOSE !== '0';
  bouts.set(k, n + 1);
  say(`  対局 ${k} ${n + 1}回め → ${lose ? '投了' : '勝ち'}`);
  if (lose) {
    await p.locator('#resign').tap({ timeout: 5000 });
    await p.waitForTimeout(400);
    await p.getByRole('button', { name: '投了する' }).tap({ timeout: 5000 });
  } else await p.evaluate((me) => { const { s } = fc.mode; s.game.status = () => ({ over: true, winner: me, reason: 'checkmate' }); s.finish(); }, q.me);
  await p.waitForTimeout(500);
}

const balls = new Map();
/** 届く時刻にたたく。相手の2点から始めて、1点を争う */
async function lift() {
  const k = await p.evaluate(() => { const m = fc.mode; if (!m?.match || m.ended) return null; if (!m.__on) { m.__on = 1; m.match.score.player = 2; } return m.o.level ?? 'x'; });
  if (!k) return p.waitForTimeout(300);
  await p.evaluate(async () => {
    const m = fc.mode, t0 = performance.now(), press = (t) => { const e = new PointerEvent('pointerdown', { bubbles: true, isPrimary: true }); Object.defineProperty(e, 'timeStamp', { value: t }); fc.gfx.canvas.dispatchEvent(e); }, wait = (ms) => new Promise((f) => setTimeout(f, ms));
    let last = -1;
    while (fc.mode === m && !m.ended && performance.now() - t0 < 20000) {
      if (m.match.state === 'serve' && m.match.server === 'player') (press(performance.now()), await wait(250));
      else if (m.match.state === 'rally' && m.match.flight?.to === 'player' && m.match.arrival !== last) {
        const at = m.anchor + (m.match.arrival + 0.03 - m.clock) * 1000, left = at - performance.now();
        if (left > 0) await wait(left);
        last = m.match.arrival;
        if (fc.mode === m && m.match.state === 'rally') press(at);
      }
      await wait(4);
    }
  });
  balls.set(k, (balls.get(k) ?? 0) + 1);
}

const poke = (q, o = {}) => p.evaluate(([q, o]) => document.querySelector(q)?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, ...o })), [q, o]);
/** 街だけのしかけ。true なら、いまはこれで手いっぱい */
async function gimmick(s) {
  if (s.gim === '.bologna-pillar') {
    const r = await p.locator('.bologna-pillar').boundingBox().catch(() => null);
    if (!r) return true;
    const x = r.x + r.width / 2;
    await p.mouse.move(x, r.y + r.height * 0.9); await p.mouse.down();
    for (const k of [0.3, 0.74, 0.46]) { await p.mouse.move(x, r.y + r.height * k, { steps: 5 }); await p.waitForTimeout(2600); }
    await p.mouse.up();
    return true;
  }
  if (s.gim === '.torino-march') { await p.evaluate(() => { const e = document.querySelector('.torino-march'); if (e && !e.dataset.seen) e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); }); await p.waitForTimeout(120); return true; }
  if (s.gim === '.napoli-dark') { await p.evaluate(() => { const e = document.querySelector('.napoli-dark'), b = Number(e?.dataset.bell ?? 0); if (e && Math.abs(b) > 0.12) e.dispatchEvent(new PointerEvent('pointerdown', { clientX: b > 0 ? innerWidth - 20 : 20, bubbles: true })); }); await p.waitForTimeout(250); return true; }
  if (s.gim === '#gioco' || s.gim === '#titoli') { await p.waitForTimeout(600); if (s.gim === '#gioco') await p.touchscreen.tap(W / 2, H * 0.8); else if (E.CREDITS === 'skip' || (titoli += 1) > 200) await p.locator('#titoli-skip').tap({ timeout: 3000 }).catch(() => undefined); return true; }
  return false;
}
let titoli = 0;

/** つぎに行く所。TOUR なら、その街で行ける物を、先に1つずつさわる */
function target(s) {
  const k = (q) => `${s.city}/${s.step}/${q.goal ? `${s.done}/${s.marks}/` : ''}${q.id}`, far = (q) => Math.hypot(q.x - s.at[0], q.z - s.at[1]);
  const side = s.spots.filter((q) => !q.goal && !tried.has(k(q)) && !/^(menu|station)$/.test(q.id)).sort((a, c) => far(a) - far(c));
  const goal = s.spots.filter((q) => q.goal && (fails.get(k(q)) ?? 0) < 4).sort((a, c) => /^do-/.test(c.id) - /^do-/.test(a.id) || far(a) - far(c));
  // もうひとつの夏: どの街でも、友だちと本気の一局と本気のリフティングをしてから、駅へ
  if (s.step === 'done' && s.city !== 'roma') {
    const pal = s.spots.find((q) => q.id === s.pal), rest = ['match', 'lift'].filter((x) => !did.has(`${s.city}/${x}`));
    if (rest.length && pal && (fails.get(`夏${s.city}`) ?? 0) < 12) return { ...pal, k: `夏${s.city}` };
    if (!rest.length) return { ...s.spots.find((q) => q.id === 'station'), k: `駅${s.city}${summer.size}` };
  }
  if (!goal.length && s.lead) {
    const inside = s.lead.area === 'navata' && s.area !== 'navata' && s.spots.find((q) => q.id === 'do-cena'), q = inside || { id: 'lead', label: '道しるべ', goal: true, ...s.lead };
    if ((fails.get(k(q)) ?? 0) < 4) return { ...q, k: k(q) };
  }
  const go = /駅/.test(s.goal) && s.spots.find((q) => q.id === 'station'), up = s.area === 'tetto' && s.spots.find((q) => q.id === 'finestrella'), t = (TOUR && side[0]) || up || (go && (fails.get(k(go)) ?? 0) < 4 && go) || goal[0] || side[0] || s.spots.find((q) => q.id === 'station');
  return t && { ...t, k: k(t) };
}
async function walk(s) {
  if (s.busy || s.veil) return p.waitForTimeout(150);
  const t = target(s);
  if (!t) { await p.waitForTimeout(500); return; }
  const act = s.b.findIndex((x) => x.id === 'action');
  if (s.near === t.id && act >= 0) {
    tried.add(t.k);
    fails.set(t.k, (fails.get(t.k) ?? 0) + 1);
    say(`  さわる ${t.goal ? '◎' : '・'}${t.id}「${s.b[act].t}」 ${s.goal}`);
    await press(act, t.id);
    return p.waitForTimeout(500);
  }
  if (s.walking) return p.waitForTimeout(120);
  const ok = await p.evaluate(([x, z, r, v]) => {
    const w = fc.mode.walker, n = fc.stage.nav.nearest(x, z);
    fc.timeScale = v;
    return w.goTo(x, z) || (n ? w.goTo(n.x, n.z) : false);
  }, [t.x, t.z, t.r, SPEED]);
  await p.waitForFunction(() => !fc.mode?.walker?.walking || fc.talk.open || !!document.querySelector('.veil.on'), null, { timeout: 60000 }).catch(() => bad(`60秒歩いても着かない ${t.id}`));
  await p.evaluate(() => (fc.timeScale = 1));
  await p.waitForTimeout(250);
  const near = await p.evaluate(() => fc.mode?.near?.id ?? null);
  if (t.id === 'lead') return void fails.set(t.k, (fails.get(t.k) ?? 0) + 1);
  if (near !== t.id) {
    const n = (fails.get(`x${t.k}`) ?? 0) + 1;
    fails.set(`x${t.k}`, n);
    if (n >= 3) { tried.add(t.k); fails.set(t.k, 9); if (t.goal || n === 3) say(`  ${t.goal ? '★' : ''}着けない ${t.k}「${t.label}」 (${t.x},${t.z}) いま ${await p.evaluate(() => fc.stage.frank.root.position.toArray().map((v) => +v.toFixed(1)).join(','))} near=${near} goTo=${ok}`); if (t.goal) problems.push(`${at()} 行き先に着けない ${t.k}`); }
  }
}

// ---------------------------------------------------------------- 乱す

const MESS = ['reload', 'crash', 'hide', 'menu', 'lose', 'offline', 'tap'];
async function mess(s) {
  const k = (E.MESS ?? MESS.join(',')).split(','), m = k[Math.floor(rnd() * k.length)];
  say(`  〜乱す ${m}（${s.mode} ${s.city}/${s.area} ${s.talk ? '会話' : ''}${s.veil ? '幕' : ''}${s.gim ?? ''}）`);
  if (m === 'reload') { await ctx.setOffline(false); await p.reload(); await ready(); }
  else if (m === 'crash') { const was = p; await Promise.race([cdp.send('Page.crash').catch(() => undefined), p.waitForTimeout(1500).catch(() => undefined)]); await page(); await was.close().catch(() => undefined); }
  else if (m === 'hide') { await p.evaluate(async (ms) => { let on = true; Object.defineProperty(document, 'hidden', { configurable: true, get: () => on }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (on ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); await new Promise((r) => setTimeout(r, ms)); on = false; document.dispatchEvent(new Event('visibilitychange')); }, 300 + rnd() * 2500); }
  else if (m === 'menu') { const e = p.locator('#menu, #match-menu, #lift-menu').first(); if (await e.count()) { await e.tap({ timeout: 1500 }).catch(() => undefined); await p.waitForTimeout(500); const c = p.locator('.sheet [aria-label="閉じる"]').first(); if (await c.count()) await c.tap({ timeout: 2500 }).catch(() => undefined); } }
  else if (m === 'lose') { await p.evaluate(async (ms) => { const g = fc.gfx.renderer.getContext().getExtension('WEBGL_lose_context'); g.loseContext(); await new Promise((r) => setTimeout(r, ms)); g.restoreContext(); }, 50 + rnd() * 900); await p.waitForTimeout(1500); }
  else if (m === 'offline') { expected++; await ctx.setOffline(true); setTimeout(() => void ctx.setOffline(false).then(() => setTimeout(() => expected--, 4000)).catch(() => undefined), 2500 + rnd() * 6000); }
  else for (let i = 0; i < 8; i++) { await p.touchscreen.tap(5 + rnd() * (W - 10), 5 + rnd() * (H - 10)); await p.waitForTimeout(30 + rnd() * 120); }
}

// ---------------------------------------------------------------- 遊ぶ

let key = '', keyAt = Date.now(), place = '', sig = '', sigAt = Date.now(), over = 0, ended = '';
const tapTalk = () => tap(W / 2, H * 0.86);
try {
  while ((Date.now() - T0) / 60000 < LIMIT) {
    const s = await look().catch(async () => { await p.waitForTimeout(300); return null; });
    if (!s) continue;
    const here = `${s.city}/${s.step}/${s.done}/${s.marks}`;
    if (here !== place && s.mode === 'walk' && !s.veil && !s.talk) { place = here; await weigh(here); await snap(here.replace(/\//g, '_')); }
    if (s.key !== key) { key = s.key; keyAt = Date.now(); }
    const now = JSON.stringify([s.mode, s.text, s.choices, s.b.map((x) => x.t), s.at, s.goal, s.gim]);
    if (now !== sig) { sig = now; sigAt = Date.now(); }
    if (Date.now() - sigAt > 75_000 || Date.now() - keyAt > 420_000) {
      bad(`進まない（${Date.now() - sigAt > 75_000 ? '画面が止まった' : '7分、何もすまない'}） ${JSON.stringify({ ...s, key: undefined, spots: s.spots.length, b: s.b.slice(0, 8) })}`);
      await snap('stuck');
      writeFileSync(`${OUT}/stuck_${shots}.json`, await p.evaluate(() => JSON.stringify(fc.save.data)));
      keyAt = sigAt = Date.now();
      if (++over > 4) { ended = '止まりすぎ'; break; }
      await p.reload(); await ready();
      continue;
    }
    if (E.UNTIL && (s.city === E.UNTIL || s.step === E.UNTIL) && s.mode === 'walk' && !s.talk) { ended = 'UNTIL'; break; }
    if (CHAOS && rnd() < CHAOS * 0.35) { await mess(s); continue; }
    if (s.lot) { await p.waitForTimeout(400); continue; }
    if (s.gim && !s.talk && !s.over && (await gimmick(s))) continue;
    if (s.step === 'done' && s.over) {
      const to = s.b.findIndex((x) => /へ行く$/.test(x.a) && !/ローマ/.test(x.a) && !summer.has(x.a));
      if (to >= 0) { summer.add(s.b[to].a); say(`  手帳の地図「${s.b[to].a}」`); await p.waitForTimeout(450); await press(to); await p.waitForTimeout(700); continue; }
      if (summer.size >= 7) { ended = 'もうひとつの夏の、七つの街まで'; break; }
    }
    const shut = s.over?.includes('sheet-back') ? s.b.findIndex((x) => x.t === '閉じる' || x.t === 'もどる') : -1;
    if (shut >= 0) { await p.waitForTimeout(420); await press(shut); await p.waitForTimeout(300); continue; }
    if (s.over) {
      // 札。だいだい色の大きなボタンを先に。窓が開いてすぐは、押せない
      await p.waitForTimeout(420);
      const n = (i) => (chosen.get(`札${s.b[i].t}`) ?? 0) + (/orange/.test(s.b[i].c) || s.b[i].id === 'result-next' ? 0 : 1) + (LATER.test(s.b[i].t) ? 2 : 0), l = s.b.map((_, i) => i).sort((a, c) => n(a) - n(c));
      const owes = await p.locator('#owes').count(), on = s.over.includes('result') && !owes ? s.b.findIndex((x) => /^(つぎへ|おわる|街にもどる|もどる|受けとる)$/.test(x.t) || /-(next|end)$/.test(x.id)) : -1;
      if (on >= 0) { say(`  札「${s.b[on].t}」`); await press(on); await p.waitForTimeout(500); continue; }
      if (!l.length) { await p.waitForTimeout(300); continue; }
      chosen.set(`札${s.b[l[0]].t}`, (chosen.get(`札${s.b[l[0]].t}`) ?? 0) + (s.over.includes('result') ? 0 : 0.34));
      say(`  札「${s.b[l[0]].t || s.b[l[0]].id}」（${s.over}）`);
      await press(l[0]);
      await p.waitForTimeout(400);
      continue;
    }
    if (s.choices.length) { await choose(s); await p.waitForTimeout(300); continue; }
    if (s.duel) { await p.waitForTimeout(500); await p.locator('#duel').tap({ timeout: 3000 }).catch(() => undefined); continue; }
    if (s.talk) { await tapTalk(); await p.waitForTimeout(90); continue; }
    if (s.mode === 'title') {
      const i = s.b.findIndex((x) => x.id === 'continue'), j = s.b.findIndex((x) => x.id === 'new-game');
      await p.waitForTimeout(400);
      if (i >= 0 || j >= 0) { say(`  題名「${s.b[i >= 0 ? i : j].t}」`); await press(i >= 0 ? i : j); }
      await p.waitForTimeout(600);
    } else if (s.mode === 'walk' && !s.gim && s.b.every((x) => x.hud)) await walk(s);
    else if (s.mode === 'lesson') await lesson(s);
    else if (s.mode === 'match') await match();
    else if (s.mode === 'lift') await lift();
    else {
      // 街のしかけの札や、語り。やめるボタンは、ほかに無いときだけ
      const l = s.b.map((x, i) => [x, i]).filter(([x]) => !x.hud && !/skip/.test(x.id + x.c)).sort((a, c) => (LATER.test(a[0].t) ? 1 : 0) - (LATER.test(c[0].t) ? 1 : 0) || (chosen.get(`し${a[0].t}`) ?? 0) - (chosen.get(`し${c[0].t}`) ?? 0));
      if (l.length) { chosen.set(`し${l[0][0].t}`, (chosen.get(`し${l[0][0].t}`) ?? 0) + 1); await p.waitForTimeout(350); await press(l[0][1]); }
      else await p.waitForTimeout(250);
    }
  }
} catch (e) {
  bad(`道具のほうの例外 ${e.stack}`);
}
const s = await look().catch(() => null);
await weigh(`おわり ${s?.city}/${s?.step}`).catch(() => undefined);
await snap('end');
say(`おわり（${ended || '時間'}） ${s?.city}/${s?.step} 問題 ${problems.length}件\n${[...new Set(problems)].join('\n')}`);
await b.close();
S.close();
