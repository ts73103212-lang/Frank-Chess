// 開発用: モデルを多方向から並べて確認する。?model=frank&views=front,q,side,back&anim=walk&t=0.2&size=512&zoom=head
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { makeEyeMaterial, makeFurMaterial, makeHardMaterial, dogLook } from '../src/characters/materials';

const q = new URLSearchParams(location.search);
const model = q.get('model') ?? 'frank';
const views = (q.get('views') ?? 'front,q,side,back').split(',');
const size = Number(q.get('size') ?? 512);
const zoom = q.get('zoom') ?? 'full';
const times = (q.get('t') ?? '0').split(',').map(Number);
// strip=1 なら 時刻を横、向きを縦に並べる
const strip = q.get('strip') === '1';
const cols = strip ? times.length : views.length;
const rows = strip ? views.length : times.length;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(size * cols, size * rows);
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#a9bccb');
const sun = new THREE.DirectionalLight('#ffe2b8', 2.7);
sun.position.set(-2.2, 3.2, 2.0);
scene.add(sun, new THREE.HemisphereLight('#dfeaff', '#c79a6a', 1.75));
const ground = new THREE.Mesh(new THREE.CircleGeometry(0.9, 40), new THREE.MeshBasicMaterial({ color: '#d9c4a6' }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const gltf = await new GLTFLoader().loadAsync(`/assets/models/${model}.glb`);
const root = gltf.scene;
scene.add(root);
const colors: Record<string, [string, string, string]> = {
  frank: ['#c26a1c', '#6b310c', '#de8c34'],
  daniele: ['#5cc0ee', '#17507f', '#343a58'],
};
const [iris, dark, lid] = colors[model] ?? colors.frank;
root.traverse((o) => {
  const m = o as THREE.Mesh;
  if (!m.isMesh) return;
  const mat = m.material as THREE.MeshStandardMaterial;
  m.frustumCulled = false;
  if (mat.name === 'fur') m.material = makeFurMaterial(mat.map);
  else if (mat.name === 'hard') m.material = makeHardMaterial();
  else if (mat.name === 'eye') {
    const e = makeEyeMaterial(iris, dark, lid, m.name.endsWith('L') ? 1 : -1);
    if (model === 'daniele') { e.uniforms.uUpper.value = 0.36; e.uniforms.uSlant.value = 0.22; }
    const g = (q.get('gaze') ?? '0,0').split(',').map(Number);
    e.uniforms.uGaze.value.set(g[0], g[1]);
    if (q.get('happy')) e.uniforms.uHappy.value = Number(q.get('happy'));
    m.material = e;
  }
});
if (q.get('jaw')) root.getObjectByName('jaw')!.rotation.x = Number(q.get('jaw'));
const mixer = new THREE.AnimationMixer(root);
const clip = gltf.animations.find((a) => a.name === q.get('anim'));
if (clip) {
  const a = mixer.clipAction(clip);
  a.setLoop(THREE.LoopRepeat, Infinity);
  a.play();
}

const H = model === 'daniele' ? 1.1 : 1;
const dirs: Record<string, [number, number]> = { front: [0, 6], q: [-35, 10], q2: [35, 10], side: [-90, 4], side2: [90, 4], back: [180, 12], top: [0, 70], low: [-20, -12], cam: [150, 22], camf: [-25, 22] };
const cam = new THREE.PerspectiveCamera(26, 1, 0.05, 50);
renderer.setScissorTest(true);
times.forEach((t, ti) => {
  mixer.setTime(t * (q.get('norm') && clip ? clip.duration : 1));
  root.updateMatrixWorld(true);
  views.forEach((v, vi) => {
    const r = strip ? vi : ti;
    const c = strip ? ti : vi;
    const [yaw, pitch] = dirs[v] ?? [0, 0];
    const target = zoom === 'head' ? new THREE.Vector3(0, 0.87 * H, 0.03) : new THREE.Vector3(0, 0.6 * H, 0);
    const dist = zoom === 'head' ? 1.45 * H : 3.1 * H;
    const y = (yaw * Math.PI) / 180, p = (pitch * Math.PI) / 180;
    cam.position.set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)).multiplyScalar(dist).add(target);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    dogLook.sunView.value.copy(sun.position).normalize().transformDirection(cam.matrixWorldInverse);
    const x = c * size, yy = (rows - 1 - r) * size;
    renderer.setViewport(x, yy, size, size);
    renderer.setScissor(x, yy, size, size);
    renderer.render(scene, cam);
  });
});
document.title = 'ready';
