// 開発用: 犬を動かして、こま撮りで並べて見る。
// ?model=frank&act=start&t=0.5,0.6,0.7&views=side&layers=16&size=400&mood=grin&zoom=head&look=0,1,2&fluff=1.35
// 手本の絵と比べるとき: &at=x,y,z&dist=12&fov=5&bg=%23ffffff
// act: stand | walk | trot | run | start | stop | turn | 仕草の名前(idle,talk…) | 1回きりの動き(cheer,kick_R…)
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createDog } from '../src/characters/create';
import type { Dog, Mood, Pose, Shot } from '../src/characters/dog';
import { dogLook } from '../src/characters/materials';

let seed = 5;
Math.random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => Number(q.get(k) ?? d);
const list = (k: string, d: string) => (q.get(k) ?? d).split(',');
const views = list('views', 'front,q,side,bq'), size = num('size', 480), high = num('high', size), times = list('t', '1').map(Number), layerList = list('layers', '20').map(Number);
const acts = list('act', 'stand'), moods = list('mood', 'normal') as Mood[];
const zoom = q.get('zoom') ?? 'full';
// 横: 時刻 × 向き、縦: 仕草 × 表情 × 毛の細かさ
const cols = times.flatMap((t) => views.map((v) => ({ t, v }))), rows = acts.flatMap((a) => moods.flatMap((m) => layerList.map((l) => ({ a, m, l }))));
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(size * cols.length, high * rows.length);
document.body.append(renderer.domElement);
const D = Math.PI / 180;
const scene = new THREE.Scene();
scene.background = new THREE.Color(q.get('bg') ?? '#a9bccb');
const sun = new THREE.DirectionalLight('#ffe2b8', num('sun', 2.7));
sun.position.set(num('sx', -2.2), 3.2, num('sz', 2.0));
scene.add(sun, sun.target, new THREE.HemisphereLight('#dfeaff', '#c79a6a', num('sky', 1.75)));
const c2 = document.createElement('canvas');
c2.width = c2.height = 128;
const g2 = c2.getContext('2d')!;
g2.fillStyle = '#d9c4a6';
g2.fillRect(0, 0, 128, 128);
g2.strokeStyle = '#b39a78';
g2.strokeRect(0, 0, 128, 128);
const gt = new THREE.CanvasTexture(c2);
gt.wrapS = gt.wrapT = THREE.RepeatWrapping;
gt.repeat.set(200, 200);
gt.anisotropy = 8;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshBasicMaterial({ map: gt }));
ground.rotation.x = -Math.PI / 2;
ground.visible = !q.has('bg');
scene.add(ground);
const seat = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.04, 0.36), new THREE.MeshLambertMaterial({ color: '#8a5a38' }));
seat.position.y = 0.105 - 0.02;
seat.visible = false;
scene.add(seat);
const loader = new GLTFLoader(), id = (q.get('model') ?? 'frank') as 'frank' | 'daniele';
const load = async (): Promise<Dog> => {
  const d = createDog(id, await loader.loadAsync(`/assets/models/${id}.glb`));
  scene.add(d.root);
  return d;
};
const dirs: Record<string, [number, number]> = { front: [0, 4], q: [-33, 5], q2: [33, 5], side: [-90, 4], side2: [90, 4], back: [180, 12], bq: [148, 14], top: [0, 70], low: [-20, -12], game: [-28, 17] };
const cam = new THREE.PerspectiveCamera(num('fov', 24), size / high, 0.05, 50);
renderer.setScissorTest(true);
renderer.setClearColor('#a9bccb');
const POSES = ['idle', 'ready', 'talk', 'think', 'wave', 'sad', 'sit_idle', 'sit_think', 'sit_happy', 'sit_sad', 'sit_bold'];
const speedAt = (a: string, t: number): number =>
  a === 'walk' ? 0.55 : a === 'trot' ? 1.15 : a === 'run' ? 2.6 : a === 'start' ? (t > 0.5 ? 1.29 : 0) : a === 'startrun' ? (t > 0.5 ? 2.6 : 0) : a === 'stop' ? (t < 1 ? 1.29 : 0) : a === 'stoprun' ? (t < 1 ? 2.6 : 0) : 0;
const slide: string[] = [];
for (let r = 0; r < rows.length; r++) {
  const { a, m, l } = rows[r], dog = await load();
  dog.setFur(l);
  if (q.has('fluff')) (dog as unknown as { setFluff(k: number): void }).setFluff(num('fluff', 1));
  dog.mood = m;
  (window as unknown as { dog: Dog }).dog = dog; // 値を調べるため
  const look = q.get('look')?.split(',').map(Number), at = new THREE.Vector3();
  if (q.has('gaze')) dog.gaze = list('gaze', '').map(Number) as [number, number];
  dog.talking = q.has('talking');
  dog.place(0, 0, 0);
  if (POSES.includes(a)) dog.setPose(a as Pose, 0);
  seat.visible = a.startsWith('sit') && !q.has('noseat');
  if (a.startsWith('sit') && !POSES.includes(a)) dog.setPose('sit_idle', 0);
  let t = -1, v = speedAt(a, -1);
  if (v > 0) t = -2;
  const dt = 1 / 60, shot = !POSES.includes(a) && dog.duration(a === 'wave1' ? 'wave' : a) > 0;
  let done = !shot, worst = 0;
  const foot = ['foot_L', 'foot_R', 'hand_L', 'hand_R'].map((n) => dog.bone(n)), last = foot.map(() => new THREE.Vector3(0, 9, 0)), now = new THREE.Vector3();
  for (let c = 0; c < cols.length; c++) {
    while (t < cols[c].t - 1e-6) {
      const want = speedAt(a, t);
      v += (want - v) * (1 - Math.exp(-(want > v ? 9 : 13) * dt));
      if (want === 0 && v < 0.05) v = 0;
      if (a === 'turn') dog.yaw += (t > 0 ? 3 : 0) * dt;
      if (q.has('curve')) dog.yaw += num('curve', 0) * dt;
      dog.root.position.x += Math.sin(dog.yaw) * v * dt;
      dog.root.position.z += Math.cos(dog.yaw) * v * dt;
      dog.speed = v;
      if (!done && t >= 0) {
        dog.play(a as Shot);
        done = true;
      }
      if (look) dog.lookAt = at.set(look[0] + dog.root.position.x, look[1], look[2] + dog.root.position.z);
      dog.update(dt);
      dog.root.updateMatrixWorld(true);
      // 接地しているはずの足が、床の上でどれだけ動いたか
      foot.forEach((b, i) => {
        b.getWorldPosition(now);
        const s = (dog as unknown as { step?: { feet: { down: boolean; pitch: number }[]; low: boolean } }).step;
        if (s && s.feet[i].down && s.feet[i].pitch === 0 && (i < 2 || s.low) && last[i].y < 8) worst = Math.max(worst, Math.hypot(now.x - last[i].x, now.z - last[i].z));
        if (s && s.feet[i].down && s.feet[i].pitch === 0) last[i].copy(now);
        else last[i].set(0, 9, 0);
      });
      t += dt;
    }
    const [yaw, pitch] = dirs[cols[c].v] ?? cols[c].v.split('_').map(Number), head = zoom === 'head', o = (q.get('at') ?? '').split(',').map(Number);
    const p = dog.root.position, target = head ? dog.headPosition().add(new THREE.Vector3(0, 0.15, 0.02)) : new THREE.Vector3(0, zoom === 'low' ? 0.4 : 0.6, 0).add(p);
    if (o.length === 3) target.set(o[0], o[1], o[2]).add(p);
    const y = yaw * D + (q.has('spin') ? dog.yaw : 0), e = pitch * D;
    cam.position.set(Math.sin(y) * Math.cos(e), Math.sin(e), Math.cos(y) * Math.cos(e)).multiplyScalar(num('dist', head ? 1.6 : zoom === 'low' ? 2.6 : 3.25)).add(target);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    dogLook.sunView.value.copy(sun.position).normalize().transformDirection(cam.matrixWorldInverse);
    sun.position.set(num('sx', -2.2), 3.2, num('sz', 2.0)).add(p);
    sun.target.position.copy(p);
    const X = c * size, Y = (rows.length - 1 - r) * high;
    renderer.setViewport(X, Y, size, high);
    renderer.setScissor(X, Y, size, high);
    renderer.render(scene, cam);
    sun.position.sub(p);
  }
  slide.push(`${a} ${(worst * 1000).toFixed(3)}mm`);
  dog.dispose();
}
console.info('slide', slide.join(' / '));
document.title = 'ready';
