// 犬を見くらべる道具。ゲームと同じ描き方で写真を撮り、名前つきで1枚にまとめる。
// 開発用のサーバーとブラウザーは、この道具が自分で起こして、終わったら止める。
import { cpSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer as createHttp } from 'node:http';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { LOOKS } from '../../src/characters/looks.ts';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const HELP = `使い方: node tools/look/look.mjs <すること> <犬> [...]        できた絵は .cache/look/<犬>/ （git には入らない）

手本と合わせる
  refs <犬> --stand <絵> <並び> --walk <絵> <並び>
                 手本の絵を1匹ずつに切り分け、どの向き・縮尺・歩きの瞬間の絵かを、輪郭の重なりから割り出す。
                 絵の背景は白（無地）。並びは左から順に side,q,front,back（右を向いた絵）。左を向いた絵は side2,q2
                 その犬の新しいモデルができていれば、それを当てて広く探す。まだ無ければ、フランクの形を仮に当てる
  fit <犬> [w_side …]  向き・縮尺・瞬間を、いまの値の近くだけで割り出し直す。形が少し変わったときに。目で決めた面を残すときは、直す面の名前を書く
  face <犬> [s_q …] [--wide 0.46]
                 手本と3Dの頭だけを、同じ向きで大きく並べる（face.jpg）。目・まゆ・口・頬の毛を詰めるときに。--wide は写す広さ（身長の割合）
  turn <犬> [s_q …]  手本と、向きを少しずつ変えた3Dを並べる。割り出した向きが怪しいとき、目で選んで refs.json の yaw を直す
  compare <犬> [s_side …] [--mood normal]
                 同じ向き・同じ瞬間で、手本 | 3D | 輪郭を重ねた絵 | 色のちがい を並べる（cmp_<名前>.jpg）。ずれと色の数字も出す。
                 2面以上なら、輪郭と顔の大写しをまとめた cmp_all.jpg も。ふだんはこの1枚で足りる
動きと顔
  walk <犬> [walk|trot|run]    足運びの1周を10こま。手本があれば先頭に置く
  moods <犬>                   11の気分の顔を、ななめと正面から。表情の絵(portraits/)があれば、同じ場面の気分と1枚ずつ並べる
  change <犬>                  立つ→歩く、歩く→止まる、走る→止まる の途中。足のすべりも測る
  acts <犬>                    仕草と、1回きりの動き
  close <犬>                   顔・耳・ペンダント・手足・背中の大写し
  shot <犬> '<JSON>' …        好きな1枚。中身は dev/dog.ts の Snap  例 '{"act":"walk","phase":0.4,"view":[-60,5],"at":"head"}'
仕上げの確かめ
  same <犬>      決定済みの犬の見た目が、本人が決めた版から1画素も変わっていないか。共通の道具や src/characters を直したら回す。--base <版> で、ほかの版とくらべる
  page <犬>      見本ページを組み立て、置き場所と同じ制限をかけて、電話の大きさで開く
  game           ゲームの中の場面（題名・立つ・歩く・走る・会話・リフティング・対局）を、電話の大きさで撮り、描く量を数える

どれにも付けられるもの: --layers 24（毛の層） --out <名前>`;

const argv = process.argv.slice(2), opts = {}, args = [];
for (let i = 0; i < argv.length; i++) {
  if (!argv[i].startsWith('--')) args.push(argv[i]);
  else {
    const k = argv[i].slice(2), n = k === 'stand' || k === 'walk' ? 2 : 1;
    opts[k] = n === 2 ? [argv[++i], argv[++i]] : argv[++i];
  }
}
const [cmd, dog = 'frank', ...rest] = args;
const DIR = join(ROOT, '.cache/look', cmd === 'game' ? 'game' : dog), REF = join(DIR, 'ref'), LAYERS = Number(opts.layers ?? 24);
/** 本人が見た目を決めた版。same は、ここと見くらべる。次の犬が決まったら足す */
const DECIDED = { frank: 'a57f0e4', daniele: 'cfa7cdb', luca: '01e745a', fabio: '01e745a', ale: '01e745a', marco: 'ac709db', rino: 'bf998f2', gianluigi: '5c5f56e', andrea: '0bc0ac8' };
/** 立つだけの犬。4本足の写真は撮らない */
const STANDS = !!LOOKS[dog]?.upright;
const NAMES = { side: '横', q: 'ななめ', front: '前', back: 'うしろ', side2: '横(左向き)', q2: 'ななめ(左向き)' };
const say = (...x) => console.log(...x);
const save = (name, url) => {
  mkdirSync(DIR, { recursive: true });
  const ext = url.startsWith('data:image/png') ? 'png' : 'jpg', f = join(DIR, `${opts.out ?? name}.${ext}`);
  writeFileSync(f, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
  say('→', relative(ROOT, f));
};
const dataUrl = (f) => `data:image/${extname(f).slice(1).replace('jpg', 'jpeg')};base64,${readFileSync(f).toString('base64')}`;
const refs = () => {
  const f = join(REF, 'refs.json');
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
};

/** どのモデルを撮っているか。組み立てに失敗すると、前のモデルのまま撮れてしまうので、時刻を出す */
function aged() {
  const glb = statSync(join(ROOT, `public/assets/models/${dog}.glb`)).mtime, py = join(ROOT, `tools/dogs/${dog}.py`), sheet = existsSync(py) ? statSync(py).mtime : 0;
  say(`モデル: ${dog}.glb ${glb.toLocaleTimeString('ja-JP')} の組み立て${sheet - glb > 30_000 ? `  ← 設計書 ${dog}.py のほうが新しい。数字を変えたのなら、組み立て直す（注釈だけなら、このままでよい）` : ''}`);
}

/** 写真を撮る部屋。snap() と、絵を調べる px の関数を、ページの中で使えるようにする */
async function studio(id, root = ROOT) {
  if (!existsSync(join(ROOT, `public/assets/models/${id}.glb`))) throw new Error(`モデルが無い: public/assets/models/${id}.glb（先に python tools/dogs/build.py ${id} --draft）`);
  const server = await createServer({
    root, configFile: join(ROOT, 'vite.config.ts'), cacheDir: join(ROOT, root === ROOT ? '.cache/vite' : '.cache/vite-before'), logLevel: 'error', clearScreen: false,
    server: { host: '127.0.0.1', port: 5190, hmr: false, watch: null, fs: { strict: false } },
    optimizeDeps: { include: ['three', 'three/examples/jsm/loaders/GLTFLoader.js'], entries: ['dev/dog.html'] },
  });
  await server.listen();
  const browsers = [];
  const open = async () => {
    const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    browsers.push(browser);
    page.on('pageerror', (e) => say('[ページの例外]', e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/dev/dog.html?model=${id}`);
    await page.waitForFunction(() => document.title === 'ready', null, { timeout: 120_000 });
    await page.evaluate(async () => {
      window.px = await import('/tools/look/pixels.js');
      window.shoot = async (list) => {
        const out = [];
        for (const s of list) out.push(await snap(s));
        return out;
      };
    });
    return page;
  };
  const page = await open();
  let second;
  /** 同時に撮るための、もう1つの部屋 */
  const twin = () => (second ??= open());
  return {
    page,
    twin,
    /** cells: [{label, snap}|{label, url}] を1枚に。枚数が多いときは、2つの部屋で半分ずつ撮る */
    sheet: async (cells, cols, high) => {
      const todo = cells.filter((c) => !c.url), half = todo.length > 8 ? Math.ceil(todo.length / 2) : todo.length;
      const shoot = async (p, list) => list.length && (await (await p).evaluate((l) => window.shoot(l), list.map((c) => c.snap))).forEach((r, i) => (list[i].url = r.url));
      await Promise.all([shoot(page, todo.slice(0, half)), half < todo.length && shoot(twin(), todo.slice(half))]);
      return page.evaluate(async ([cells, cols, high]) => ({ url: await px.sheet(cells, cols, high) }), [cells.map(({ label, url }) => ({ label, url })), cols, high]);
    },
    close: async () => {
      await Promise.all(browsers.map((b) => b.close()));
      await server.close();
    },
  };
}

// ---------------------------------------------------------------- 手本と合わせる

/** 割り出すときの写真。1身長 = 170画素、床は下から 40画素 */
const FIT = { w: 320, h: 300, px: 170, floor: 40 };
/** 向きを探す範囲。横から見た輪郭は、真横より前寄りと後ろ寄りで同じ形になるので、前寄りだけを探す */
const RANGE = { side: [-90, -50], q: [-65, -20], front: [-20, 20], back: [160, 200], side2: [50, 90], q2: [20, 65] };
const step = (a, b, n) => Array.from({ length: Math.round((b - a) / n) + 1 }, (_, i) => a + i * n);

/**
 * 手本のそれぞれの、向き・見下ろす角度・縮尺・床・中心を、輪郭がいちばん重なるように探す。coat: モデルの模様も手がかりにする。
 * 歩いている絵は、どれも同じ瞬間を別の向きから描いたものとして、重なりの合計がいちばん大きい瞬間を選ぶ
 */
async function fitAll(s, list, wide, coat, only = Object.keys(list)) {
  const pages = [s.page, await s.twin()];     // 立ち姿と歩く姿は、別々の部屋で同時に調べる
  const all = only.map((name) => [name, list[name]]).map(([name, r]) => ({ name, r, page: pages[r.act === 'walk' ? 1 : 0], url: dataUrl(join(REF, `${name}.png`)), best: { score: -9, tag: { yaw: r.yaw, pitch: r.pitch ?? 2, phase: r.phase, head: r.head ?? 0 } } }));
  /** 写真を撮って重ね、よく重なる順に返す。tags: [{yaw, pitch, phase}] */
  const look = async (v, tags, keep = true) => {
    tags.sort((a, b) => (a.phase ?? 0) - (b.phase ?? 0));     // 歩きは、瞬間の順に撮ると速い
    const got = await v.page.evaluate(async ([url, tags, F, act, mood, coat]) => {
      const pics = [];
      for (const t of tags) pics.push({ tag: t, url: (await snap({ act, t: 1, phase: t.phase, head: t.head, mood, layers: 4, view: [t.yaw, t.pitch], w: F.w, h: F.h, at: [0, (F.h / 2 - F.floor) / F.px, 0], span: F.h / F.px, bg: '#00ff00' })).url });
      return px.fit(url, pics, F.px, F.floor, coat);
    }, [v.url, tags, FIT, v.r.act, opts.mood ?? 'normal', coat]);
    if (keep && got[0].score > v.best.score) v.best = got[0];
    return got;
  };
  const turn = (v, ds) => {
    const [lo, hi] = RANGE[v.r.view];
    return look(v, ds.map((d) => ({ ...v.best.tag, yaw: Math.min(hi, Math.max(lo, v.best.tag.yaw + d)) })));
  };
  const stand = all.filter((v) => v.r.act !== 'walk'), walk = all.filter((v) => v.r.act === 'walk');
  /** 瞬間を1つに決める。それぞれの絵の、瞬間ごとのいちばん良い重なりを足す */
  const agree = async (phases, yaws) => {
    const sum = new Map(phases.map((p) => [p, 0])), top = [];
    for (const v of walk) {
      const got = await look(v, phases.flatMap((phase) => yaws(v).map((yaw) => ({ ...v.best.tag, yaw, phase }))), false), of = new Map();
      for (const g of got) if (!of.has(g.tag.phase)) of.set(g.tag.phase, g);
      top.push(of);
      for (const [p, g] of of) sum.set(p, sum.get(p) + g.score);
    }
    const [phase] = [...sum].sort((a, b) => b[1] - a[1])[0];
    walk.forEach((v, i) => (v.best = top[i].get(phase)));
  };
  const spread = (v) => step(...RANGE[v.r.view], (RANGE[v.r.view][1] - RANGE[v.r.view][0]) / 5);
  const place = async () => {
    if (!walk.length) return;
    const p0 = walk[0].r.phase;
    await agree(wide ? step(0, 0.875, 0.125) : [-0.1, -0.05, 0, 0.05, 0.1].map((d) => (p0 + d + 1) % 1), wide ? spread : (v) => [-6, 0, 6].map((d) => v.best.tag.yaw + d));
    const p = walk[0].best.tag.phase;
    await agree((wide ? [-0.06, -0.03, 0, 0.03, 0.06] : [-0.02, 0, 0.02]).map((d) => (p + d + 1) % 1), (v) => [-3, 0, 3].map((d) => v.best.tag.yaw + d));
  };
  const settle = async (v) => {
    // 手本の頭は、体よりも見る人の方を向いていることが多い。体の向きと、頭だけの向きを、いっしょに探す
    const [lo, hi] = RANGE[v.r.view], side = v.r.view === 'front' || v.r.view === 'back' ? 0 : Math.sign(lo + hi);
    const both = (ys, hs) => {
      const { yaw, head } = v.best.tag;
      return look(v, hs.flatMap((h) => ys.map((y) => ({ ...v.best.tag, head: side ? side * Math.min(40, Math.max(0, side * head + h)) : head + h, yaw: Math.min(hi, Math.max(lo, yaw + y)) }))));
    };
    await both(side ? [-12, -6, 0, 6] : [0], side ? (wide ? [0, 10, 20, 30] : [-8, 0, 8]) : [-8, 0, 8]);
    await both([-3, 0, 3], [-5, 0, 5]);
    await look(v, [0, 4, 7].map((pitch) => ({ ...v.best.tag, pitch })));
    await both([-1, 0, 1], [-2, 0, 2]);
    const { tag, ...b } = v.best, { r } = v;
    Object.assign(r, { yaw: Math.round(tag.yaw), pitch: tag.pitch, head: Math.round(tag.head), ...(r.act === 'walk' ? { phase: +tag.phase.toFixed(2) } : {}), px: +b.px.toFixed(1), floor: +b.floor.toFixed(1), x: +b.x.toFixed(1), iou: +b.iou.toFixed(3) });
    v.text = `${v.name.padEnd(8)} ${NAMES[r.view]}: 向き ${r.yaw}°（頭だけさらに ${r.head}°） 見下ろし ${r.pitch}°${r.phase === undefined ? '' : ` 歩きの瞬間 ${r.phase}`}  1身長=${r.px}画素  輪郭の重なり ${(100 * r.iou).toFixed(1)}%`;
  };
  await Promise.all([
    (async () => {
      for (const v of stand) {
        await (wide ? look(v, spread(v).map((yaw) => ({ ...v.best.tag, yaw, pitch: 2 }))) : turn(v, [-6, 0, 6]));
        await settle(v);
      }
    })(),
    place().then(async () => {
      for (const v of walk) await settle(v);
    }),
  ]);
  for (const v of all) say(v.text);
  writeFileSync(join(REF, 'refs.json'), JSON.stringify(list, null, 1));
  say('→', relative(ROOT, join(REF, 'refs.json')), '（合っていなければ、数字を手で直してよい）');
  const low = all.filter((v) => v.r.iou < 0.8).map((v) => v.name);
  if (low.length) say(`重なりが 80% に届かない: ${low.join(' ')}。refs.jpg で、並びの名前が絵と合っているか、赤い線が犬の形をなぞっているかを確かめる。合っていれば、体つきがまだちがうだけ（できあがったフランクは 84〜92%）`);
}

/** 打たれた面の名前が、手本にあるか */
const known = (list) => {
  const bad = rest.filter((n) => !list[n]);
  if (bad.length) throw new Error(`その名前の手本は無い: ${bad}（あるのは ${Object.keys(list).join(' ')}）`);
};

const DO = {
  async refs() {
    if (!opts.stand && !opts.walk) throw new Error('--stand か --walk で、手本の絵と並びを渡す。例: --stand tachi.png q,side,back --walk aruki.png side,q,front');
    mkdirSync(REF, { recursive: true });
    const own = existsSync(join(ROOT, `public/assets/models/${dog}.glb`)) && readFileSync(join(ROOT, `public/assets/models/${dog}.glb`)).includes('"v":2');
    if (!own) say(`${dog} の新しいモデルがまだ無いので、フランクの形を仮に当てて割り出す。モデルができたら、同じ refs をもう一度`);
    const s = await studio(own ? dog : 'frank'), list = refs() ?? {}, cells = [];
    for (const [key, act] of [['stand', 'stand'], ['walk', 'walk']]) {
      if (!opts[key]) continue;
      const [file, order] = opts[key], views = order.split(','), bad = views.filter((v) => !RANGE[v]);
      if (bad.length) throw new Error(`並びに使えない名前: ${bad}（使えるのは ${Object.keys(RANGE).join(' ')}）`);
      const parts = await s.page.evaluate(async ([u, n]) => {
        const out = await px.split(u, n);
        for (const p of out) p.line = await px.lined(p.url);
        return out;
      }, [dataUrl(resolve(file)), views.length]);
      parts.forEach((p, i) => {
        const name = `${key[0]}_${views[i]}`;
        writeFileSync(join(REF, `${name}.png`), Buffer.from(p.url.slice(p.url.indexOf(',') + 1), 'base64'));
        list[name] = { act, view: views[i], w: p.w, h: p.h };
        cells.push({ url: p.line, label: `${name} ${act === 'walk' ? '歩く' : '立つ'}・${NAMES[views[i]]}` });
      });
    }
    save('refs', (await s.sheet(cells, 3, 520)).url);
    await fitAll(s, list, true, own);
    await s.close();
  },

  async fit() {
    const list = refs();
    if (!list) throw new Error('手本がまだ無い。先に refs');
    known(list);
    const s = await studio(dog);
    await fitAll(s, list, false, true, rest.length ? rest : undefined);
    await s.close();
  },

  async compare() {
    const list = refs();
    if (!list) throw new Error('手本がまだ無い。先に refs');
    known(list);
    const s = await studio(dog), only = rest.length ? rest : Object.keys(list), overs = [], faces = [];
    aged();
    const shoot = (page, name) => {
      // 手本の枠の外へ出た耳や足も写るように、まわりに余白を足す
      const m = Math.round(0.06 * list[name].px), r = { ...list[name], w: list[name].w + 2 * m, h: list[name].h + 2 * m, x: list[name].x + m, floor: list[name].floor + m }, a = (r.yaw * Math.PI) / 180, sx = (r.w / 2 - r.x) / r.px, sy = (r.floor - r.h / 2) / r.px;     // 画面の中心に来る点: 横は体の中心から、縦は床から
      const cam = { act: r.act, t: 1, phase: r.phase, head: r.head, mood: opts.mood ?? 'normal', layers: LAYERS, view: [r.yaw, r.pitch], w: r.w, h: r.h, span: r.h / r.px, at: [Math.cos(a) * sx, sy, -Math.sin(a) * sx], light: [Math.sin(a - 0.6) * 2.4, 3.2, Math.cos(a - 0.6) * 2.4] };
      return page.evaluate(async ([ref, m, cam, r]) => {
        const url = await px.crop(ref, [-m, -m, r.w, r.h]), { url: shot, face } = await snap({ ...cam, bg: '#fdfdfd' }), green = (await snap({ ...cam, bg: '#00ff00' })).url;
        const c = await px.compare(url, shot, green, r), n = 0.54 * r.px, at = [face[0] - n / 2, face[1] - n / 2, n, n];
        const all = [{ url, label: '手本' }, { url: shot, label: '3D' }, { url: c.over, label: '赤線=手本の輪郭' }, { url: c.heat, label: '赤=色のちがい' }];
        return { ...c, sheet: await px.sheet(all, 4, Math.min(900, r.h)), near: [await px.crop(url, at), await px.crop(shot, at)] };
      }, [dataUrl(join(REF, `${name}.png`)), m, cam, r]);
    };
    // 立ち姿と歩く姿を、2つの部屋で同時に撮る
    const got = {}, groups = ['stand', 'walk'].map((act) => only.filter((n) => list[n].act === act)).filter((g) => g.length);
    await Promise.all(groups.map(async (g, i) => {
      const page = i ? await s.twin() : s.page;
      for (const name of g) got[name] = await shoot(page, name);
    }));
    const cm = (v) => (v > 0 ? '+' : '') + (v * 100).toFixed(1), near = (x) => (x >= 0 ? '+' : '') + x.toFixed(2);
    for (const name of only) {
      const r = list[name], c = got[name], iou = (100 * c.iou).toFixed(1);
      overs.push({ url: c.over, label: `${name} ${iou}%` });
      if (r.view !== 'back') faces.push({ url: c.near[0], label: `${name} 手本` }, { url: c.near[1], label: '3D' });
      say(`\n■ ${name}（${r.act === 'walk' ? '歩く' : '立つ'}・${NAMES[r.view]}） 輪郭の重なり ${iou}%  いちばん上の高さ 手本 ${c.top[0].toFixed(3)} / 3D ${c.top[1].toFixed(3)}  明るさの差 ${c.light.toFixed(1)}`);
      const off = c.rows.filter((q) => q[1] === null || Math.max(Math.abs(q[1]), Math.abs(q[2])) > 0.012);
      say(off.length ? `  輪郭のずれ（高さ: 左端 右端。身長の%、+は絵の右へ出ている）  ${off.map((q) => `${q[0].toFixed(2)}: ${q[1] === null ? q[2] : `${cm(q[1])} ${cm(q[2])}`}`).join(' | ')}` : '  輪郭のずれは、どの高さでも 1.2% 以内');
      say(`  主な色 手本: ${c.ref.map(([h, n]) => `${h} ${Math.round(n * 100)}%`).join('  ')}`);
      say(`  　　　 3D  : ${c.model.map(([h, n]) => `${h} ${Math.round(n * 100)}%`).join('  ')}`);
      say(`  色がちがう広さ ${(100 * c.many).toFixed(1)}%（模様の境目が少しずれただけの所は数えない）`);
      if (c.spots.length) say(`  その大きい所（高さ,横 手本→3D 差）  ${c.spots.map((q) => `${q[0].toFixed(2)},${near(q[1])} ${q[2]}→${q[3]} ${q[4].toFixed(0)}`).join(' | ')}`);
      save(`cmp_${name}`, c.sheet);
    }
    if (only.length > 1) {
      // まとめの1枚: 上の段に輪郭の重なり、下の段に顔の大写し（手本と3Dを1組ずつ、3組まで）
      const first = ['s_q', 's_side', 'w_front'].filter((n) => only.includes(n)), pick = faces.filter((c, i) => !first.length || first.some((n) => faces[i - (i % 2)].label.startsWith(`${n} `)));
      const rows = [await s.sheet(overs, overs.length, 430), ...(pick.length ? [await s.sheet(pick, pick.length, 300)] : [])];
      say('\nまとめ（6面の輪郭と、顔の大写し）');
      save('cmp_all', await s.page.evaluate(([u, w]) => px.stack(u, w), [rows.map((r) => r.url), 1840]));
    }
    await s.close();
  },

  async face() {
    const list = refs();
    if (!list) throw new Error('手本がまだ無い。先に refs');
    known(list);
    const s = await studio(dog), K = 2.4, only = rest.length ? rest : ['s_q', 's_side', 'w_front', 's_front'].filter((n) => list[n]);
    aged();
    const shoot = async (page, name) => {
      const r = list[name], a = (r.yaw * Math.PI) / 180, sx = (r.w / 2 - r.x) / r.px, sy = (r.floor - r.h / 2) / r.px;
      const cam = { act: r.act, t: 1, phase: r.phase, head: r.head, mood: opts.mood ?? 'normal', layers: LAYERS, view: [r.yaw, r.pitch], w: Math.round(r.w * K), h: Math.round(r.h * K), span: r.h / r.px, at: [Math.cos(a) * sx, sy, -Math.sin(a) * sx], light: [Math.sin(a - 0.6) * 2.4, 3.2, Math.cos(a - 0.6) * 2.4], bg: '#fdfdfd' };
      return page.evaluate(async ([ref, cam, K, n]) => {
        const { url, face } = await snap(cam), c = [face[0] - n * K / 2, face[1] - n * K / 2, n * K, n * K];
        return [await px.crop(ref, c.map((v) => v / K)), await px.crop(url, c)];
      }, [dataUrl(join(REF, `${name}.png`)), cam, K, Number(opts.wide ?? 0.46) * r.px]);
    };
    const got = {}, pages = [s.page, only.length > 1 ? s.twin() : s.page];
    await Promise.all([0, 1].map(async (i) => { for (const n of only.filter((_, j) => j % 2 === i)) got[n] = await shoot(await pages[i], n); }));
    save('face', (await s.sheet(only.flatMap((n) => [{ url: got[n][0], label: `${n} 手本` }, { url: got[n][1], label: '3D' }]), only.length > 1 ? 4 : 2, only.length > 1 ? 480 : 800)).url);
    await s.close();
  },

  async turn() {
    const list = refs(), only = rest.length ? rest : Object.keys(list ?? {});
    if (!list) throw new Error('手本がまだ無い。先に refs');
    const s = await studio(dog);
    for (const name of only) {
      const r = list[name], one = (yaw) => ({ label: `${yaw}°${yaw === r.yaw ? '（いまの値）' : ''}`, snap: { act: r.act, t: 1, phase: r.phase, head: r.head, mood: opts.mood ?? 'normal', layers: LAYERS, view: [yaw, r.pitch], w: r.w, h: r.h, span: r.h / r.px, at: [0, (r.floor - r.h / 2) / r.px, 0], bg: '#fdfdfd' } });
      save(`turn_${name}`, (await s.sheet([{ url: dataUrl(join(REF, `${name}.png`)), label: '手本' }, ...[-14, -7, 0, 7, 14].map((d) => one(r.yaw + d))], r.w > r.h ? 3 : 6, 520)).url);
    }
    await s.close();
  },

  // ---------------------------------------------------------------- 動きと顔

  async walk() {
    if (STANDS) return say('立つだけの犬なので、歩く写真は無い');
    const act = rest[0] ?? 'walk', s = await studio(dog), list = refs() ?? {}, r = list.w_side ?? list.w_q;
    const base = { act, t: 1, mood: opts.mood ?? 'normal', layers: LAYERS, view: r ? [r.yaw, r.pitch] : [-75, 3], w: 480, h: 380, span: 1.02, at: [0, 0.47, 0.02], bg: '#fdfdfd' };
    const cells = step(0, 0.9, 0.1).map((p) => ({ label: `瞬間 ${p.toFixed(1)}`, snap: { ...base, phase: +p.toFixed(1) } }));
    if (act === 'walk' && r) for (const [n, q] of Object.entries(list)) if (q.act === 'walk') cells.unshift({ label: `手本 ${n}（瞬間 ${q.phase}）`, url: dataUrl(join(REF, `${n}.png`)) });
    save(`walk_${act}`, (await s.sheet(cells, 4, 380)).url);
    await s.close();
  },

  async moods() {
    const s = await studio(dog), all = ['normal', 'smile', 'grin', 'joy', 'surprise', 'sad', 'think', 'bold', 'proud', 'worry', 'sleepy'];
    const face = (mood, view) => ({ act: 'stand', t: 1, mood, layers: LAYERS, view, w: 460, h: 430, span: 0.62, at: [0, 0.86, 0.02], bg: '#cfdfe8' });
    // 表情の絵と、会話でその絵が出るときの気分（src/game/app.ts の act）。ゲームにまだ無い犬は、手本の kao/ の絵で
    const pair = Object.entries({ smile: 'joy', thinking: 'think', check: 'bold', 'in-check': 'surprise', win: 'grin', loss: 'sad' }).flatMap(([f, m]) => [join(ROOT, `public/assets/portraits/${dog}_${f}.webp`), join(DIR, `kao/${f}.png`)].filter((p) => existsSync(p)).slice(0, 1).map((p) => [f, m, p]));
    if (pair.length) save('moods_pair', (await s.sheet(pair.flatMap(([f, m, p]) => [{ label: `絵 ${f}`, url: dataUrl(p) }, { label: `3D ${m}`, snap: face(m, [-28, 4]) }]), 4, 430)).url);
    for (const [n, view] of [['q', [-30, 4]], ['front', [0, 4]]]) save(`moods_${n}`, (await s.sheet(all.map((m) => ({ label: m, snap: face(m, view) })), 4, 430)).url);
    if (!STANDS) save('moods_walk', (await s.sheet(['normal', 'smile', 'grin'].flatMap((m) => ['walk', 'run'].map((act) => ({ label: `${act === 'walk' ? '歩く' : '走る'}・${m}`, snap: { act, t: 1, phase: 0.4, mood: m, layers: LAYERS, view: [-40, 4], w: 520, h: 430, span: 1.1, at: [0, 0.47, 0.05], bg: '#cfdfe8' } }))), 3, 430)).url);
    await s.close();
  },

  async change() {
    if (STANDS) return say('立つだけの犬なので、立つ⇔歩くの写真は無い。足のすべりは tests/unit/dogs.test.ts が見る');
    const s = await studio(dog), base = { mood: opts.mood ?? 'normal', layers: LAYERS, view: [-75, 5], w: 380, h: 380, span: 1.35, at: [0, 0.55, 0] };
    const rows = { start: ['立つ→歩く', [0.5, 0.56, 0.62, 0.7, 0.8, 1]], stop: ['歩く→止まる', [1, 1.08, 1.16, 1.26, 1.4, 1.7]], stoprun: ['走る→止まる', [1, 1.08, 1.16, 1.26, 1.4, 1.7]] };
    const cells = Object.entries(rows).flatMap(([act, [name, ts]]) => ts.map((t) => ({ label: `${name} ${t.toFixed(2)}秒`, snap: { ...base, act, t } })));
    save('change', (await s.sheet(cells, 6, 340)).url);
    for (const [act, name] of [['walk', '歩く'], ['trot', '速歩'], ['run', '走る'], ['start', '歩き出す'], ['stop', '止まる'], ['turn', 'その場で回る']]) {
      const { slide } = await s.page.evaluate((a) => snap({ act: a, t: 4, layers: 0, w: 64, h: 64 }), act);
      say(`  着いた足のすべり ${name}: ${slide.toFixed(1)} mm${slide > 1 ? '  ← 1mm を超えている' : ''}`);
    }
    await s.close();
  },

  async acts() {
    const s = await studio(dog), T = { idle: 1, talk: 1, think: 1.2, wave: 0.9, sad: 1.2, ready: 1, cheer: 0.45, surprise: 0.35, kick_R: 0.3, kick_L: 0.3, miss: 0.6, special: 0.5, sit_idle: 1, sit_think: 1, sit_happy: 1, sit_sad: 1, sit_bold: 1, sit_move: 0.6, sit_surprise: 0.4 };
    const mood = { think: 'think', sad: 'sad', cheer: 'joy', surprise: 'surprise', miss: 'worry', sit_think: 'think', sit_happy: 'joy', sit_sad: 'sad', sit_bold: 'bold', sit_surprise: 'surprise', special: 'bold' };
    const cells = Object.entries(T).map(([act, t]) => ({ label: act, snap: { act, t, mood: mood[act] ?? opts.mood ?? 'normal', layers: LAYERS, view: [-30, 6], w: 380, h: 440, span: 1.6, at: [0, 0.66, 0] } }));
    save('acts', (await s.sheet(cells, 7, 400)).url);
    await s.close();
  },

  async close() {
    const s = await studio(dog), m = opts.mood ?? 'normal';
    const c = (label, act, view, at, span, more = {}) => ({ label, snap: { act, t: 1, ...(act === 'walk' ? { phase: 0.4 } : {}), mood: m, layers: LAYERS, view, at, span, w: 620, h: 560, bg: '#cfdfe8', ...more } });
    save('close_stand', (await s.sheet([
      c('顔・ななめ', 'stand', [-30, 4], [0, 0.90, 0.05], 0.50), c('顔・正面', 'stand', [0, 4], [0, 0.90, 0.05], 0.50), c('顔・真横（本人の左）', 'stand', [90, 2], [0, 0.90, 0.08], 0.50),
      c('耳・本人の右', 'stand', [-20, 6], 'ear2_R', 0.30), c('耳・本人の左', 'stand', [20, 6], 'ear2_L', 0.30), c('胸とペンダント', 'stand', [-14, 6], [0, 0.58, 0.18], 0.34),
      c('手', 'stand', [-30, 6], [-0.17, 0.40, 0.08], 0.30), c('足もと', 'stand', [-25, 12], [0, 0.10, 0.05], 0.36), c('背中と尻', 'stand', [165, 8], [0, 0.42, -0.05], 0.80),
    ], 3, 520)).url);
    if (!STANDS) save('close_walk', (await s.sheet([
      c('顔・ななめ', 'walk', [-35, 4], [0, 0.72, 0.35], 0.50), c('顔・正面', 'walk', [0, 4], [0, 0.72, 0.35], 0.50), c('首と胸', 'walk', [-60, 4], [0, 0.42, 0.28], 0.45),
      c('前足', 'walk', [-40, 8], [0, 0.12, 0.25], 0.36), c('おなか（低く横から）', 'walk', [-88, -6], [0, 0.22, 0], 0.55), c('後ろ足と尻', 'walk', [150, 10], [0, 0.26, -0.25], 0.62),
      c('背中（上から）', 'walk', [-140, 50], [0, 0.40, 0], 1.0), c('うしろ', 'walk', [180, 6], [0, 0.35, 0], 0.9), c('下から', 'walk', [-30, -25], [0, 0.30, 0.1], 0.9),
    ], 3, 520)).url);
    await s.close();
  },

  async shot() {
    if (!rest.length) throw new Error("撮りたいものを JSON で書く。例: '{\"act\":\"stand\",\"view\":\"q\",\"mood\":\"smile\"}'");
    const s = await studio(dog), cells = rest.map((j) => ({ label: opts.label ?? '', snap: { layers: LAYERS, w: 640, h: 640, ...JSON.parse(j) } }));
    save('shot', (await s.sheet(cells, Math.min(3, cells.length), cells.length > 1 ? 560 : Math.max(...cells.map((c) => c.snap.h)))).url);
    await s.close();
  },

  // ---------------------------------------------------------------- 仕上げの確かめ

  async same() {
    const base = opts.base ?? DECIDED[dog] ?? 'HEAD', old = join(ROOT, '.cache/look/before'), tar = join(ROOT, '.cache/look/before.tar');
    rmSync(old, { recursive: true, force: true });
    mkdirSync(old, { recursive: true });
    for (const [c, a] of [['git', ['archive', '-o', tar, base, 'src', `public/assets/models/${dog}.glb`]], ['tar', ['-xf', tar, '-C', old]]]) if (spawnSync(c, a, { cwd: ROOT, stdio: 'inherit' }).status) throw new Error(`前の版を取り出せない: ${base}（浅い写しなら、先に git fetch --unshallow）`);
    rmSync(tar);
    for (const d of ['dev', 'tools/look']) cpSync(join(ROOT, d), join(old, d), { recursive: true });      // 撮り方は、いまのものにそろえる
    const [a, b] = await Promise.all([studio(dog), studio(dog, old)]), head = { at: 'head', w: 360, h: 360, layers: 12 }, body = { w: 360, h: 420, layers: 8 };
    const list = [
      ...['normal', 'grin', 'joy', 'surprise', 'sad', 'think', 'bold', 'proud', 'worry', 'sleepy'].map((mood, i) => ({ act: 'stand', mood, view: i % 2 ? 'q' : 'front', ...head })),
      { act: 'stand', view: 'q', ...head, layers: 24 }, { act: 'stand', view: 'back', ...body }, { act: 'walk', phase: 0.2, view: 'side', ...body }, { act: 'walk', phase: 0.7, view: 'q', ...body }, { act: 'run', phase: 0.3, mood: 'smile', view: 'q', ...body },
      { act: 'run', phase: 0.8, view: 'front', ...body }, { act: 'start', t: 0.62, view: 'q', ...body }, { act: 'stop', t: 1.2, view: 'side', ...body }, { act: 'talk', t: 1, talking: true, view: 'q', ...body },
      { act: 'sit_think', t: 1, mood: 'think', view: 'q', ...body }, { act: 'cheer', t: 0.45, mood: 'joy', view: 'q', ...body }, { act: 'special', t: 0.5, view: 'q', ...body, layers: 0 },
    ];
    const [x, y] = await Promise.all([a, b].map((s) => s.page.evaluate(async (l) => (await shoot(l)).map((r) => r.url), list)));
    let bad = 0;
    for (let i = 0; i < list.length; i++) {
      if (x[i] === y[i]) continue;
      const d = await a.page.evaluate(([p, q]) => px.diff(p, q), [x[i], y[i]]);
      if (!d.any) continue;
      bad++;
      say(`  ちがう: ${JSON.stringify(list[i])}  ${d.any} 画素（目に見える差は ${d.seen} 画素、いちばん大きい差 ${d.max}/255）`);
      save(`same_${i}`, (await a.sheet([{ url: y[i], label: `前（${base}）` }, { url: x[i], label: 'いま' }], 2, 420)).url);
    }
    say(bad ? `${list.length} 場面のうち ${bad} 場面で見た目が変わった` : `${list.length} 場面とも、${base} と1画素も変わらない`);
    await Promise.all([a.close(), b.close()]);
    if (bad) process.exitCode = 1;
  },

  async page() {
    const r = spawnSync('npx', ['vite', 'build', '--config', 'viewer/vite.config.ts', '--mode', 'artifact', '--logLevel', 'warn'], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, DOG: dog } });
    if (r.status) throw new Error('見本ページの組み立てに失敗した');
    const dir = join(ROOT, 'dist-viewer'), files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
    say(`dist-viewer/ ${files.length} 個, ${(files.reduce((n, f) => n + statSync(join(f.parentPath, f.name)).size, 0) / 1e6).toFixed(1)} MB`);
    const host = await serve(dir), browser = await chromium.launch(GPU), shots = [];
    for (const [w, h] of [[390, 844], [844, 390]]) {
      const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'ja-JP' }), p = await c.newPage(), bad = listen(p);
      await p.goto(`${host.url}/?debug`);
      await p.waitForFunction(() => !document.getElementById('boot') && typeof viewer !== 'undefined', null, { timeout: 90_000 });
      // 描くのが遅い試験機でも待たずに済むように、時計を止めて、進めたい秒数だけ進めてから1こま描く
      await p.evaluate(() => viewer.pause(true));
      const pic = async (button, sec) => {
        if (button) await p.getByRole('button', { name: button, exact: true }).tap();
        await p.evaluate((n) => {
          for (let i = 0; i < n * 30; i++) viewer.step(1 / 30);
          viewer.draw();
        }, sec);
        shots.push({ tall: h > w, label: `${w}x${h} ${button ?? 'はじめ'}`, url: `data:image/png;base64,${(await p.screenshot()).toString('base64')}` });
      };
      await pic(null, 1);
      for (const [button, sec] of h > w ? [['顔', 1.5], ['うしろ', 1.5], ['全身', 1.5], ['歩く', 3], ['走る', 3], ['手をふる', 1], ['よろこぶ', 0.6], ['原画とならべる', 4]] : [['走る', 3]])
        if (['手をふる', 'よろこぶ'].includes(button) ? STANDS : await p.getByRole('button', { name: button, exact: true }).count()) await pic(button, sec);
      const small = await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight; }).map((b) => b.textContent));
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      say(`${w}x${h}  画面のエラー: ${bad.join(' / ') || 'なし'}  横はみ出し: ${wide}px  44px より小さい・画面の外のボタン: ${small.join('・') || 'なし'}`);
      await c.close();
    }
    save('page', await compose(browser, shots.filter((c) => c.tall), 7, 844));
    save('page_wide', await compose(browser, shots.filter((c) => !c.tall), 2, 460));
    await browser.close();
    host.close();
  },

  async game() {
    const server = await createServer({ root: ROOT, configFile: join(ROOT, 'vite.config.ts'), cacheDir: join(ROOT, '.cache/vite-game'), logLevel: 'error', clearScreen: false, server: { host: '127.0.0.1', port: 5195, hmr: false, watch: null } });
    await server.listen();
    const base = `http://127.0.0.1:${server.httpServer.address().port}/?debug`, browser = await chromium.launch(GPU);
    const scene = async (names, run) => {
      const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'ja-JP' }), p = await c.newPage(), bad = listen(p), out = [];
      const boot = () => p.waitForFunction(() => !document.getElementById('boot') && typeof fc !== 'undefined', null, { timeout: 120_000 });
      const pic = async (label) => {
        // 自動で軽くするのを止めて、本来の細かさで撮り、描く量を数える
        const [calls, body, fur] = await p.evaluate(async () => {
          fc.stage.fur = 'high';
          if (fc.gfx.quality !== 'high') fc.gfx.setQuality('high');
          for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
          const { calls, triangles } = fc.gfx.renderer.info.render, st = fc.stage;
          const dogs = [st.frank, st.daniele].filter((d) => d.root.visible && d.fur.shells.visible).map((d) => [d.fur.layers, (d.fur.layers * d.fur.shells.geometry.index.count) / 3]);
          return [calls, triangles - dogs.reduce((n, x) => n + x[1], 0), dogs];
        });
        say(`${label}: ${calls}回・${(body / 1e4).toFixed(1)}万三角形、毛 ${fur.map(([n, t]) => `${n}枚・${(t / 1e4).toFixed(1)}万`).join(' + ')}`);
        out.push({ label, url: `data:image/png;base64,${(await p.screenshot()).toString('base64')}` });
      };
      await p.goto(base);
      await boot();
      try {
        await run(p, boot, pic);
      } catch (e) {
        say(`[${names}] 途中で止まった: ${e.message.split('\n')[0]}`);
        await pic(`${names} ここで止まった`);
      }
      if (bad.length) say(`[${names}] 画面のエラー: ${bad.join(' / ')}`);
      await c.close();
      return out;
    };
    const walk = async (p, boot) => {
      await p.evaluate(() => {
        Object.assign(fc.save.data, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1, lifted: 1 }, place: { x: 1.6, z: -1.2, yaw: 2.2 }, game: null });
        fc.save.data.settings.quality = 'high';
        fc.save.data.settings.fur = 'high';
        fc.save.save();
        fc.persist = () => undefined;
        fc.mode = null;
      });
      await p.reload();
      await boot();
      await p.locator('#continue').tap();
      await p.waitForFunction(() => fc.mode?.name === 'walk', null, { timeout: 60_000 });
      await p.waitForTimeout(1800);
    };
    const two = async (...jobs) => [(await jobs[0]()), (await jobs[1]())];
    const [[title, lift], [stroll, match]] = await Promise.all([two(
      () => scene('題名', async (p, _, pic) => { await p.waitForTimeout(1500); await pic('題名'); }),
      () => scene('リフティング', async (p, _, pic) => {
        await p.locator('.tile', { hasText: 'リフティング' }).tap();
        await p.waitForTimeout(500);
        await p.locator('.sheet .btn.orange').tap();
        await p.waitForFunction(() => fc.mode?.name === 'lift', null, { timeout: 60_000 });
        await p.waitForTimeout(3000);
        await pic('リフティング');
      }),
    ), two(
      () => scene('街歩き', async (p, boot, pic) => {
        await walk(p, boot);
        await pic('立つ');
        await p.evaluate(() => fc.mode.walker.goTo(-3.5, -3));
        await p.waitForTimeout(1400);
        await pic('走る');
        await p.evaluate(() => { fc.mode.walker.halt(); const d = fc.stage.daniele.root.position; fc.stage.frank.place(d.x + 0.9, d.z + 0.5, -2); });
        await p.waitForTimeout(900);
        await p.locator('#action').tap();
        await p.waitForTimeout(3000);
        await pic('会話');
      }),
      () => scene('対局', async (p, _, pic) => {
        await p.locator('.tile', { hasText: '対局' }).tap();
        await p.waitForTimeout(700);
        await p.locator('.sheet .btn.orange').first().tap();
        await p.waitForFunction(() => fc.mode?.table, null, { timeout: 60_000 });
        await p.waitForTimeout(3500);
        await pic('対局');
      }),
    )]);
    const all = [...title, ...stroll, ...lift, ...match];
    save('game', await compose(browser, all, 6, 844));
    await browser.close();
    await server.close();
  },
};

const GPU = { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
/** 撮った画面を1枚に並べる */
async function compose(browser, cells, cols, high) {
  const p = await browser.newPage();
  await p.addScriptTag({ type: 'module', content: `${readFileSync(join(ROOT, 'tools/look/pixels.js'), 'utf8')}\nwindow.sheet = sheet;` });
  await p.waitForFunction(() => window.sheet);
  return p.evaluate(([cells, cols, high]) => window.sheet(cells, cols, high), [cells, cols, high]);
}
const listen = (p) => {
  const bad = [];
  p.on('pageerror', (e) => bad.push(`例外 ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && bad.push(m.text()));
  p.on('requestfailed', (r) => bad.push(`読めない ${r.url()}`));
  return bad;
};
/** 見本ページの置き場所と同じ制限（CSP）を付けて配る。外のサーバーや data: のプログラムに頼っていると、ここで分かる */
function serve(dir) {
  const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain' };
  const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:";
  return new Promise((ok) => {
    const srv = createHttp((q, a) => {
      const u = decodeURIComponent(q.url.split('?')[0]), f = join(dir, u.endsWith('/') ? `${u}index.html` : u);
      if (!f.startsWith(dir) || !existsSync(f)) return a.writeHead(404).end();
      a.writeHead(200, { 'content-type': TYPE[extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store', 'content-security-policy': CSP });
      createReadStream(f).pipe(a);
    });
    srv.listen(0, '127.0.0.1', () => ok({ url: `http://localhost:${srv.address().port}`, close: () => srv.close() }));
  });
}

if (!DO[cmd]) {
  say(HELP);
  process.exit(cmd && cmd !== 'help' ? 1 : 0);
}
await DO[cmd]().then(() => process.exit(process.exitCode ?? 0), (e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
