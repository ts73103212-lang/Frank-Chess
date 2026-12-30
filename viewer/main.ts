// キャラクターの見本ページ。ゲームと同じ庭・同じ光・同じ犬のクラスで、細かさと動きを見くらべる。
import * as THREE from 'three';
import '../src/styles/main.css';
import './viewer.css';
import { createDog } from '../src/characters/create';
import type { DogId, Mood, Pose, Shot } from '../src/characters/dog';
import type { FurDog } from '../src/characters/furDog';
import { LOOKS } from '../src/characters/looks';
import { dogLook } from '../src/characters/materials';
import { AssetScope } from '../src/core/assets';
import { Gfx } from '../src/core/gfx';
import { angDiff, clamp, damp, lerp, smooth } from '../src/core/math';
import { button, h } from '../src/ui/dom';
import { NavGrid } from '../src/world/nav';
import { Rome } from '../src/world/rome';
import { floorShared, shared } from '../src/world/shaders';
import { DropShadow } from '../src/world/shadow';
import { FUR } from '../src/world/stage';
import { DOG_RADIUS, Walker } from '../src/world/walker';
import { SAMPLES } from './dogs';

/** どの犬のページか。vite.config.ts が、環境変数 DOG から入れる */
declare const __DOG__: DogId;
const ME = SAMPLES[__DOG__];

const LEVELS = [
  { label: '軽い', layers: FUR.low, text: '毛は絵だけ。いちばん速い' },
  { label: 'ふつう', layers: FUR.mid, text: `毛の層を${FUR.mid}枚。重い端末向け` },
  { label: 'きれい', layers: FUR.high, text: `毛の層を${FUR.high}枚。ゲームの標準。重い端末では自動で減る` },
];
const LENGTHS = [
  { label: '短め', k: 0.55 },
  { label: 'ふつう', k: 1 },
  { label: 'ふわふわ', k: 1.35 },
];
interface Act {
  label: string;
  mood: Mood;
  pose?: Pose;
  /** 進む力 0..1（ゲームのスティックと同じ） */
  go?: number;
  shot?: Shot;
  /** 1回きりの動きを、何秒ごとに繰り返すか */
  every?: number;
  /** こちらを見る */
  meet?: boolean;
}
/** 立つだけの犬には、歩く・走るを出さない */
const ACTS: Act[] = ([
  { label: '立つ', mood: ME.moods.stand, meet: true },
  { label: '歩く', mood: ME.moods.walk, go: ME.walk ?? 0.52 },
  { label: '走る', mood: ME.moods.run, go: 1 },
  { label: '手をふる', mood: ME.moods.wave, pose: 'wave', meet: true },
  { label: 'よろこぶ', mood: 'joy', shot: 'cheer', every: 2 },
  { label: 'びっくり', mood: 'surprise', shot: 'surprise', every: 2.6 },
  { label: 'しょんぼり', mood: 'sad', pose: 'sad' },
  { label: '考える', mood: 'think', pose: 'think' },
] as Act[]).filter((a) => !a.go || !LOOKS[__DOG__].upright);
const SPOTS = [
  { label: '全身', zoom: 1, pitch: 0.08, yaw: 0.52 },
  { label: '顔', zoom: 1.95, pitch: 0.02, yaw: 0.42 },
  { label: 'うしろ', zoom: 1.12, pitch: 0.16, yaw: Math.PI - 0.5 },
];
/** 操作の板を右に置く画面。viewer.css の同じ条件とそろえる */
const SIDE = matchMedia('(min-width: 560px) and (min-aspect-ratio: 11/10)');
/** 走るときに回る輪。床の盤の上 */
const RING = { x: -1.0, z: -1.2, a: 2.3, b: 1.25 };
const HOME = { x: -0.92, z: -1.35, yaw: 0.16 };

async function start(): Promise<void> {
  const app = document.getElementById('app')!, bar = document.getElementById('boot-bar')!;
  const gfx = new Gfx(app, 'high'), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 1, 0.08, 260);
  const scope = new AssetScope('viewer'), part = [0, 0];
  const tick = (i: number, k: number) => {
    part[i] = Math.max(part[i], k);
    bar.style.width = `${Math.round((part[0] * 0.7 + part[1] * 0.3) * 100)}%`;
  };
  const rome = new Rome(gfx.renderer.capabilities.getMaxAnisotropy(), false, (d, t) => tick(0, d / Math.max(t, 12)));
  const [gltf] = await Promise.all([scope.model(`models/${__DOG__}.glb`).then((g) => (tick(1, 1), g)), rome.load()]);
  const dog = createDog(__DOG__, gltf) as FurDog, shadow = new DropShadow(true), size = dog.height;
  const sun = new THREE.DirectionalLight('#ffe2b8', 2.7);
  sun.position.copy(rome.sun).multiplyScalar(10);
  scene.background = rome.skyColor;
  scene.add(new THREE.HemisphereLight('#dfeaff', '#c79a6a', 1.75), sun, sun.target, rome.group, dog.root);
  const walker = new Walker(dog, rome.colliders, new NavGrid({ x0: -8, x1: 8, z0: -8, z1: 5 }, rome.colliders, DOG_RADIUS));
  dog.place(HOME.x, HOME.z, HOME.yaw);
  dog.setPose('idle', 0);

  // ---------------------------------------------------------------- 状態
  let level = 2, layers = LEVELS[level].layers, length = 1, act = ACTS[0], shotT = 0, face: number | null = null, art = false, busy = false, lastX = HOME.x, lastZ = HOME.z;
  /** yaw は、犬の正面を 0 とした視点の向き。走っている間は世界の向きのまま追う */
  const goal = { yaw: SPOTS[0].yaw, pitch: SPOTS[0].pitch, zoom: 1 }, view = { ...goal };
  const focus = new THREE.Vector3(HOME.x, 0.6 * size, HOME.z), at = new THREE.Vector3(), head = new THREE.Vector3(), eye = new THREE.Vector3(), glance = new THREE.Vector3();

  // ---------------------------------------------------------------- 画面
  const seg = (label: string, items: string[], now: number, on: (i: number) => void): HTMLElement => {
    const bs = items.map((t, i) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(i === now), on: { click: () => {
      bs.forEach((b, j) => b.setAttribute('aria-checked', String(i === j)));
      on(i);
    } } }, t));
    return h('div', { class: 'v-row' }, h('span', null, label), h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, bs));
  };
  const note = h('p', { class: 'v-note', role: 'status' });
  const say = (): void => note.replaceChildren(h('b', null, LEVELS[level].label), `：${LEVELS[level].text}`);
  const fps = h('span', { class: 'v-fps' }, '-- fps');
  const acts = ACTS.map((a) => h('button', { type: 'button', 'aria-pressed': String(a === act), on: { click: () => setAct(a) } }, a.label));
  const setAct = (a: Act): void => {
    const moving = !!act.go;
    act = a;
    acts.forEach((b, i) => b.setAttribute('aria-pressed', String(ACTS[i] === a)));
    dog.stopShot();
    dog.setPose(a.pose ?? 'idle');
    dog.mood = a.mood;
    shotT = 0.15;
    // 走ってきたあとは、こちらへ向き直る
    face = moving && !a.go ? view.yaw + (view.yaw > 0 ? -0.5 : 0.5) : null;
  };
  const looks = SPOTS.map((l) => button(l.label, { class: 'chip', onTap: () => {
    goal.zoom = l.zoom;
    goal.pitch = l.pitch;
    goal.yaw = view.yaw + angDiff(view.yaw, dog.yaw + l.yaw);
  } }));
  const picture = h('figure', { class: 'v-art', hidden: true }, ME.art && h('img', { src: `./assets/portraits/${__DOG__}_full.webp`, alt: ME.art.alt }), h('figcaption', null, '原画'));
  const bigBtn = button('大きく', { class: 'chip', onTap: () => {
    panel.hidden = !panel.hidden;
    bigBtn.setAttribute('aria-pressed', String(panel.hidden));
  } });
  bigBtn.setAttribute('aria-pressed', 'false');
  const artBtn = button('原画とならべる', { class: 'paper', onTap: () => {
    if (!ME.art) return;
    art = !art;
    picture.hidden = !art;
    artBtn.setAttribute('aria-pressed', String(art));
    if (!art) return;
    setAct(ACTS.find((a) => a.label === ME.art!.act)!);
    face = null;
    // 走っていった先では、植木の葉が手前に来ることがある。はじめの、見通しのよい場所に戻す
    if (Math.hypot(dog.root.position.x - HOME.x, dog.root.position.z - HOME.z) > 0.03) {
      walker.halt();
      dog.place(HOME.x, HOME.z, HOME.yaw);
      focus.set((lastX = HOME.x), 0.6 * size, (lastZ = HOME.z));
    }
    goal.zoom = 1;
    goal.pitch = 0.04;
    goal.yaw = view.yaw + angDiff(view.yaw, dog.yaw + ME.art.yaw);
  } });
  artBtn.setAttribute('aria-pressed', 'false');
  const measureBtn = button('速さをはかる', { class: 'paper', icon: 'gauge', onTap: () => void measure() });
  const look = h('div', { class: 'v-look', role: 'group', 'aria-label': '見る所' }, looks, bigBtn);
  const keys = h('div', { class: 'v-keys' },
    seg('細かさ', LEVELS.map((l) => l.label), level, (i) => {
      layers = LEVELS[(level = i)].layers;
      say();
    }),
    seg('毛の長さ', LENGTHS.map((l) => l.label), length, (i) => dog.setFluff(LENGTHS[(length = i)].k)),
    h('div', { class: 'v-acts', role: 'group', 'aria-label': '動き' }, acts),
    h('div', { class: 'v-tools' }, ME.art && artBtn, measureBtn),
  );
  const panel = h('div', { class: 'v-panel' }, keys, note);
  app.append(h('div', { class: 'layer' }, picture, h('div', { class: 'v-top' }, h('h1', null, `${ME.name}の見本`), look, fps), panel));
  say();
  dog.mood = act.mood;

  // ---------------------------------------------------------------- 指とキー
  const fingers = new Map<number, { x: number; y: number }>();
  let gap = 0;
  const spread = (): number => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const cv = gfx.canvas;
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) gap = spread();
  });
  cv.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    f.x = e.clientX;
    f.y = e.clientY;
    if (fingers.size === 1) turn(-dx * 0.0085, dy * 0.006);
    else if (fingers.size === 2) {
      const g = spread();
      if (gap > 10) zoom(g / gap);
      gap = g;
    }
  });
  for (const n of ['pointerup', 'pointercancel'] as const)
    cv.addEventListener(n, (e) => {
      fingers.delete(e.pointerId);
      // 3本から2本に減ったら、残った指の間隔から測り直す
      if (fingers.size === 2) gap = spread();
    });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('wheel', (e) => (e.preventDefault(), zoom(Math.exp(-e.deltaY * 0.0014))), { passive: false });
  const turn = (y: number, p: number): void => {
    goal.yaw += y;
    goal.pitch = clamp(goal.pitch + p, -0.12, 1.25);
  };
  const zoom = (k: number): void => void (goal.zoom = clamp(goal.zoom * k, 0.7, 4.6));
  window.addEventListener('keydown', (e) => {
    // ブラウザーの拡大や「戻る」のキーは、そのまま通す
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest?.('[role="radiogroup"]')) return;
    const k = { ArrowLeft: [0.2, 0], ArrowRight: [-0.2, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[e.key];
    if (k) turn(k[0], k[1]);
    else if (e.key === '+' || e.key === ';') zoom(1.15);
    else if (e.key === '-') zoom(1 / 1.15);
    else return;
    e.preventDefault();
  });

  // ---------------------------------------------------------------- 毎こま
  const pose = (dt: number): void => {
    const p = dog.root.position;
    if (act.go) {
      // 輪の少し先を目指して進む。歩き方は、ゲームの街歩きと同じ
      const a = Math.atan2((p.x - RING.x) / RING.a, (p.z - RING.z) / RING.b) + 0.45;
      const dx = RING.x + Math.sin(a) * RING.a - p.x, dz = RING.z + Math.cos(a) * RING.b - p.z, d = Math.hypot(dx, dz) || 1;
      walker.update(dt, (dx / d) * act.go, (dz / d) * act.go);
    } else {
      walker.update(dt, 0, 0);
      if (face !== null && walker.speed === 0 && dog.fours < 0.05) {
        const df = angDiff(dog.yaw, face);
        dog.yaw += clamp(df * 4, -2.6, 2.6) * dt;
        if (Math.abs(df) < 0.04) face = null;
      }
      if (act.shot && (shotT -= dt) <= 0) {
        dog.play(act.shot);
        shotT = act.every!;
      }
    }
    // 目を合わせる。うしろから見ているときは、振り向かない。原画とならべるときは、原画と同じほうを見上げる
    const to = Math.atan2(eye.x - p.x, eye.z - p.z);
    dog.lookAt = !act.meet || Math.abs(angDiff(dog.yaw, to)) > 1.5 ? null : art ? glance.set(p.x + Math.sin(to + 0.6) * 3, 1.6, p.z + Math.cos(to + 0.6) * 3) : eye;
    dog.lookWeight = 0.85;
    dog.update(dt);
    const v = rome.sunAt(p.x, p.z, 0.55);
    dog.sunVis.value += (0.12 + 0.88 * v - dog.sunVis.value) * damp(9, dt);
    floorShared.uBlob.value[0].set(p.x, p.z, 0.34 * size, 0.62 * Math.exp(-p.y * 3.2));
  };
  const aim = (dt: number): void => {
    const p = dog.root.position, W = gfx.width, H = gfx.height, wide = SIDE.matches, e = damp(9, dt);
    // 進む速さの分だけ先を追うと、走っても遅れない。4本足のときは、頭が前へ出る分も足す
    const lead = dt > 0 ? 1 / (7 * dt) : 0, nose = 0.1 * size * dog.fours;
    focus.x += (p.x + (p.x - lastX) * lead + Math.sin(dog.yaw) * nose - focus.x) * damp(7, dt);
    focus.z += (p.z + (p.z - lastZ) * lead + Math.cos(dog.yaw) * nose - focus.z) * damp(7, dt);
    focus.y += (lerp(0.6, 0.42, dog.fours) * size - focus.y) * damp(5, dt);
    if (dt > 0) [lastX, lastZ] = [p.x, p.z];
    view.yaw += (goal.yaw - view.yaw) * e;
    view.pitch += (goal.pitch - view.pitch) * e;
    view.zoom *= Math.exp(Math.log(goal.zoom / view.zoom) * e);
    // 操作の板をよけた、空いている所のまん中に犬を置く
    const r = panel.hidden ? null : panel.getBoundingClientRect(), side = r && wide ? W - r.left : 0, low = r && !wide ? H - r.top : 0, top = wide && H > 560 ? 0 : 56;
    let freeW = W - side;
    const freeH = Math.max(H - low - top, H * 0.3);
    let sx = side / 2;
    if (art) {
      const w = Math.round(freeW * (wide ? 0.4 : 0.46)), t = Math.round(look.getBoundingClientRect().bottom) + 10;
      Object.assign(picture.style, { left: '12px', top: `${t}px`, width: `${w}px`, height: `${Math.min(H - low - t - 10, w * 1.62)}px` });
      freeW -= w + 12;
      sx -= (w + 12) / 2;
    }
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), dist = size * Math.max(1.42 / freeH, (art ? 0.8 : 1) / freeW) * (H / (2 * tan * view.zoom));
    dog.headPosition(head).y += 0.1 * size;
    at.copy(focus).lerp(head, smooth(1.35, 2.4, view.zoom));
    eye.set(Math.sin(view.yaw) * Math.cos(view.pitch), Math.sin(view.pitch), Math.cos(view.yaw) * Math.cos(view.pitch)).multiplyScalar(dist).add(at);
    eye.y = Math.max(0.1, eye.y);
    cam.aspect = W / H;
    cam.setViewOffset(W, H, sx, (low - top) / 2, W, H);
    cam.position.copy(eye);
    cam.lookAt(at);
    cam.updateMatrixWorld();
    dog.setFur(layers);
    dog.fit((H * gfx.scale) / (2 * tan * dist));
  };
  const draw = (): void => {
    const p = dog.root.position, s = rome.sun;
    rome.update(p.x, cam.position.x);
    dogLook.sunView.value.copy(s).transformDirection(cam.matrixWorldInverse);
    shadow.render(gfx.renderer, scene, p.x - s.x * 0.7, p.z - s.z * 0.7, s);
    gfx.renderer.render(scene, cam);
  };

  let last = performance.now(), sum = 0, n = 0, time = 0;
  const step = (dt: number): void => {
    shared.uTime.value = (time += dt) % 3600;
    pose(dt);
    aim(dt);
  };
  const loop = (now: number): void => {
    requestAnimationFrame(loop);
    const raw = now - last;
    last = now;
    if (busy || document.hidden) return;
    gfx.begin(raw);
    step(clamp(raw / 1000, 0, 0.1));
    draw();
    if (raw < 1000) {
      sum += raw;
      n++;
    }
    if (sum > 700) {
      fps.textContent = `${Math.round((1000 * n) / sum)} fps`;
      sum = n = 0;
    }
  };

  /** 3段階それぞれで、いまの構図を1こま描き終えるまでの時間をはかる。描いた点を読み戻して、描画の完了を待つ */
  const measure = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    // はかっている間に切り替えると、どの細かさの数字か分からなくなる
    keys.inert = true;
    note.textContent = 'はかっています…';
    const gl = gfx.renderer.getContext(), px = new Uint8Array(4), out: string[] = [];
    const once = () => (draw(), gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px));
    for (const l of LEVELS) {
      layers = l.layers;
      await new Promise((r) => setTimeout(r, 60));
      aim(0);
      // 省電力から速さが上がりきるまでは、記録に入れない
      for (const t = performance.now(); performance.now() - t < 200; ) once();
      let c = 0;
      const t0 = performance.now();
      do once(), c++;
      while (c < 3 || (performance.now() - t0 < 600 && c < 120));
      out.push(`${l.label} ${((performance.now() - t0) / c).toFixed(1)}`);
    }
    layers = LEVELS[level].layers;
    note.replaceChildren(h('b', null, out.join('　')), h('br'), '1こまを描くミリ秒。16.7より短ければ60fps');
    note.scrollIntoView({ block: 'nearest' });
    keys.inert = false;
    last = performance.now();
    busy = false;
  };

  aim(1);
  pose(1 / 60);
  aim(1);
  draw();
  requestAnimationFrame(loop);
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) Object.assign(window, { viewer: { dog, walker, goal, view, gfx, cam, step, draw, home: HOME, pause: (v: boolean) => (busy = v) } });
  const boot = document.getElementById('boot')!;
  boot.classList.add('done');
  setTimeout(() => boot.remove(), 600);
}

start().catch((e: unknown) => {
  console.error(e);
  document.getElementById('boot-text')!.textContent = e instanceof Error && /webgl/i.test(e.message) ? 'この端末では3Dの描画を始められませんでした。' : '読み込みに失敗しました。通信のよい場所で、画面を開き直してください。';
});
