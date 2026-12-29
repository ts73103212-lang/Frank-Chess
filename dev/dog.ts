// 開発用: 犬を決まった時刻まで動かして、写真に撮る。ふつうは tools/look/look.mjs から snap() を呼ぶ。
// 長さと速さは、どれも犬の身長を 1 とする。背の違う犬も、同じ大きさ・同じ足運びで並ぶ。
// 手で見るときは npm run dev を起こして /dev/dog.html?model=frank&act=walk&t=0.9&view=side&size=700&mood=grin&layers=24
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createDog } from '../src/characters/create';
import type { Dog, DogId, Mood, Pose, Shot as OneShot } from '../src/characters/dog';
import { dogLook } from '../src/characters/materials';

export interface Snap {
  /** stand | walk | trot | run | start | startrun | stop | stoprun | turn | 仕草の名前(idle, talk…) | 1回きりの動き(cheer, kick_R…) */
  act?: string;
  /** 動き始めてからの秒数。start は 0.5 秒で歩き始め、stop は 1 秒で止まる */
  t?: number;
  /** 足運びの位相 0..1。書くと、t を過ぎたあと、この瞬間まで進める（歩く・走るときだけ） */
  phase?: number;
  mood?: Mood;
  layers?: number;
  fluff?: number;
  /** 見る向き(度): 0=正面、-90=絵の中で右を向く、180=うしろ。名前(front, q, side…)でもよい */
  view?: string | [number, number];
  w?: number;
  h?: number;
  /** 画面の中心に来る点(足もとから)。書かなければ全身、head なら顔、ほかの名前ならその骨（ear2_R pendant tail1 など） */
  at?: [number, number, number] | string;
  dist?: number;
  fov?: number;
  /** 写る高さ。書くと、遠くから撮って、近いほど大きく写るゆがみを無くす（手本の絵と同じ写り方） */
  span?: number;
  bg?: string | null;
  /** 光の来る向き */
  light?: [number, number, number];
  look?: [number, number, number];
  /** 頭だけを、体の向きからさらに何度回すか。view と同じ符号で、見る人の方へ向く */
  head?: number;
  gaze?: [number, number];
  talking?: boolean;
  /** 曲がりながら動くときの、1秒に回る角度(rad) */
  curve?: number;
  /** 4本足のとき、カメラを犬の向きに合わせて回す */
  follow?: boolean;
}

const D = Math.PI / 180;
const VIEWS: Record<string, [number, number]> = { front: [0, 4], q: [-33, 5], q2: [33, 5], side: [-90, 4], side2: [90, 4], back: [180, 12], bq: [148, 14], top: [0, 70], low: [-20, -12], game: [-28, 17] };
const POSES = ['idle', 'ready', 'talk', 'think', 'wave', 'sad', 'sit_idle', 'sit_think', 'sit_happy', 'sit_sad', 'sit_bold'];
const speedAt = (a: string, t: number): number =>
  a === 'walk' ? 0.55 : a === 'trot' ? 1.15 : a === 'run' ? 2.6 : a === 'start' ? (t > 0.5 ? 1.29 : 0) : a === 'startrun' ? (t > 0.5 ? 2.6 : 0) : a === 'stop' ? (t < 1 ? 1.29 : 0) : a === 'stoprun' ? (t < 1 ? 2.6 : 0) : 0;

let seed = 5;
Math.random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const q = new URLSearchParams(location.search), id = (q.get('model') ?? 'frank') as DogId;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
document.body.append(renderer.domElement);
const scene = new THREE.Scene(), sun = new THREE.DirectionalLight('#ffe2b8', 2.7);
scene.add(sun, sun.target, new THREE.HemisphereLight('#dfeaff', '#c79a6a', 1.75));
const tile = document.createElement('canvas');
tile.width = tile.height = 128;
const g2 = tile.getContext('2d')!;
g2.fillStyle = '#d9c4a6';
g2.fillRect(0, 0, 128, 128);
g2.strokeStyle = '#b39a78';
g2.strokeRect(0, 0, 128, 128);
const map = new THREE.CanvasTexture(tile);
map.wrapS = map.wrapT = THREE.RepeatWrapping;
map.repeat.set(200, 200);
map.anisotropy = 8;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshBasicMaterial({ map }));
ground.rotation.x = -Math.PI / 2;
const seat = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.04, 0.36), new THREE.MeshLambertMaterial({ color: '#8a5a38' }));
seat.position.y = 0.105 - 0.02;
scene.add(ground, seat);
const cam = new THREE.PerspectiveCamera(24, 1, 0.05, 50);
const bytes = fetch(`/assets/models/${id}.glb`).then((r) => r.arrayBuffer());
const parse = async (): Promise<GLTF> => new GLTFLoader().parseAsync((await bytes).slice(0), '');

let dog: Dog | null = null, key = '', now = 0, v = 0, fired = false, worst = 0;
let last: THREE.Vector3[] = [];
const foot = ['foot_L', 'foot_R', 'hand_L', 'hand_R'], p1 = new THREE.Vector3();

/** 犬を s.t 秒まで動かす。前の写真と同じ動きの続きなら、最初からやり直さない */
async function drive(s: Snap): Promise<Dog> {
  const a = s.act ?? 'stand', t = s.t ?? 1, k = JSON.stringify([a, s.mood, s.fluff, s.look, s.head, s.gaze, s.talking, s.curve]), sit = a.startsWith('sit');
  const on = s.phase !== undefined;
  if (!dog || k !== key || (!on && t < now - 1e-6)) {
    dog?.dispose();
    dog?.root.removeFromParent();
    seed = 5;
    dog = createDog(id, await parse());
    scene.add(dog.root);
    dog.mood = s.mood ?? 'normal';
    if (s.fluff) (dog as unknown as { setFluff?(k: number): void }).setFluff?.(s.fluff);
    if (s.gaze) dog.gaze = s.gaze;
    dog.talking = !!s.talking;
    dog.place(0, 0, 0);
    (dog as unknown as { blinkT: number }).blinkT = 1e9; // まばたきの途中を撮らない
    if (POSES.includes(a)) dog.setPose(a as Pose, 0);
    else if (sit) dog.setPose('sit_idle', 0);
    v = speedAt(a, -1) * dog.height;
    now = v > 0 ? -2 : -1;
    fired = POSES.includes(a) || dog.duration(a) <= 0;
    key = k;
    worst = 0;
    last = foot.map(() => new THREE.Vector3(0, 9, 0));
  }
  const d = dog, H = d.height, at = new THREE.Vector3();
  const phase = (): number => (d as unknown as { step?: { phase: number } }).step?.phase ?? s.phase!;
  const near = (): boolean => (((s.phase! - phase()) % 1) + 1) % 1 < 0.015;
  for (let n = 0; now < t - 1e-6 || (on && !near() && n < 2000); n++) {
    // 瞬間を合わせるときは、細かく進める
    const dt = now < t - 1e-6 ? 1 / 60 : 1 / 240, want = speedAt(a, now) * H;
    v += (want - v) * (1 - Math.exp(-(want > v ? 9 : 13) * dt));
    if (want === 0 && v < 0.05) v = 0;
    if (a === 'turn') d.yaw += (now > 0 ? 3 : 0) * dt;
    if (s.curve) d.yaw += s.curve * dt;
    d.root.position.x += Math.sin(d.yaw) * v * dt;
    d.root.position.z += Math.cos(d.yaw) * v * dt;
    d.speed = v;
    if (!fired && now >= 0) {
      d.play(a as OneShot);
      fired = true;
    }
    if (s.look) d.lookAt = at.set(s.look[0] + d.root.position.x, s.look[1], s.look[2] + d.root.position.z);
    // 頭は、見たい向きの 0.95 倍だけ回る。遠くの点を、頭の高さで見させる
    if (s.head) d.lookAt = at.set(99 * Math.sin(d.yaw + (s.head * D) / 0.95), H, 99 * Math.cos(d.yaw + (s.head * D) / 0.95)).add(d.root.position);
    d.update(dt);
    d.root.updateMatrixWorld(true);
    // 接地しているはずの足が、床の上でどれだけ動いたか
    const st = (d as unknown as { step?: { feet: { down: boolean; pitch: number }[]; low: boolean } }).step;
    foot.forEach((b, i) => {
      if (!st) return;
      d.bone(b).getWorldPosition(p1);
      const on = st.feet[i].down && st.feet[i].pitch === 0;
      if (on && (i < 2 || st.low) && last[i].y < 8) worst = Math.max(worst, Math.hypot(p1.x - last[i].x, p1.z - last[i].z));
      if (on) last[i].copy(p1);
      else last[i].set(0, 9, 0);
    });
    now += dt;
  }
  return d;
}

/** 1枚撮る。url は PNG、slide は着いた足のずれ(mm)、face は顔のまん中が写った所(画素) */
async function snap(s: Snap): Promise<{ url: string; slide: number; face: [number, number] }> {
  const d = await drive(s), w = s.w ?? 480, h = s.h ?? w, head = s.at === 'head', p = d.root.position, H = d.height;
  d.setFur(s.layers ?? 24);
  d.fit(0);
  const [yaw, pitch] = Array.isArray(s.view) ? s.view : (VIEWS[s.view ?? 'q'] ?? [0, 0]);
  const target = head ? d.headPosition().add(new THREE.Vector3(0, 0.15 * H, 0.02 * H)) : typeof s.at === 'string' ? d.bone(s.at).getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(...(s.at ?? [0, 0.6, 0])).multiplyScalar(H).add(p);
  const y = yaw * D + (s.follow ? d.yaw : 0), e = pitch * D;
  const far = s.span ? 12 : (s.dist ?? (head ? 1.6 : 3.25));
  cam.fov = s.span ? (2 * Math.atan(s.span / 2 / far)) / D : (s.fov ?? 24);
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  cam.position.set(Math.sin(y) * Math.cos(e), Math.sin(e), Math.cos(y) * Math.cos(e)).multiplyScalar(far * H).add(target);
  cam.lookAt(target);
  cam.updateMatrixWorld();
  sun.position.set(...(s.light ?? [-2.2, 3.2, 2.0])).multiplyScalar(H);
  dogLook.sunView.value.copy(sun.position).normalize().transformDirection(cam.matrixWorldInverse);
  sun.position.add(p);
  sun.target.position.copy(p);
  ground.visible = !s.bg;
  ground.position.set(p.x, 0, p.z);
  map.offset.set(p.x * 10, -p.z * 10);
  seat.visible = (s.act ?? '').startsWith('sit') && !s.bg;
  scene.background = new THREE.Color(s.bg ?? '#a9bccb');
  renderer.setSize(w, h);
  renderer.render(scene, cam);
  // 顔のまん中は、左右の口角の間から少し上。前の版の犬には口角の骨が無いので、頭の骨から
  const lips = ['lip_L', 'lip_R'].map((n) => d.root.getObjectByName(n)?.getWorldPosition(new THREE.Vector3())), f = lips[0] && lips[1] ? lips[0].lerp(lips[1], 0.5) : d.headPosition();
  f.y += 0.055 * H;
  f.project(cam);
  return { url: renderer.domElement.toDataURL('image/png'), slide: +(worst * 1000).toFixed(3), face: [((f.x + 1) / 2) * w, ((1 - f.y) / 2) * h] };
}

declare global {
  interface Window {
    snap: typeof snap;
    dog: () => Dog | null;
  }
}
window.snap = snap;
window.dog = () => dog; // 値を調べるため
await bytes;
if (q.has('act') || q.has('view')) {
  const num = (k: string): number | undefined => (q.has(k) ? Number(q.get(k)) : undefined), at = q.get('at');
  await snap({ act: q.get('act') ?? 'stand', t: num('t'), mood: (q.get('mood') ?? 'normal') as Mood, layers: num('layers'), view: q.get('view') ?? 'q', w: num('size'), h: num('high'), at: at?.includes(',') ? (at.split(',').map(Number) as [number, number, number]) : (at ?? undefined), dist: num('dist'), fov: num('fov'), bg: q.get('bg') });
}
document.title = 'ready';
