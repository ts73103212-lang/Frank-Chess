// 開発用: 街を決めたカメラから見る。?cam=g_center&w=390&h=844
// 街歩きのカメラは walk:<歩ける範囲の名前>:<東>:<北> と書く（町割り plan.py と同じ座標）。例: ?cam=walk:square:26:20.5
import * as THREE from 'three';
import { FollowCamera } from '../src/world/camera';
import { World } from '../src/world/world';

const q = new URLSearchParams(location.search);
const CAMS: Record<string, [number[], number[], number]> = {
  g_center: [[-1, 3.3, 7.6], [-1, 1.1, -1], 54],
  g_west: [[-2.2, 3.3, 5.6], [-6.4, 1.6, -2.4], 54],
  g_tree: [[-2.6, 3.2, 1.8], [-4.6, 1.7, -6.2], 54],
  g_east: [[2.4, 3.3, 4.6], [6, 1.3, -3.4], 54],
  g_gate: [[3.2, 3.2, 7.2], [7.2, 1.2, 0.6], 54],
  match: [[5.4, 2.3, -2.05], [5.4, 0.72, -4.95], 50],
  lift: [[-3.4, 2.3, 3.6], [0.4, 1, -4.4], 54],
  wide: [[0, 6.5, 13], [0, 1.2, -3], 44],
  a_bar: [[11.4, 3.2, 8.6], [11.4, 1.4, 0], 54],
  a_rose: [[17.4, 3.2, 8.6], [17.6, 1.6, 0], 54],
  a_piazza: [[25, 3.2, 4.2], [25, 1.3, -4.4], 54],
  a_station: [[26.5, 3.2, 8.2], [30.2, 1.4, 1], 54],
  a_wide: [[20, 7, 17], [20, 1.5, -1], 44],
};
const cams = (q.get('cam') ?? 'g_center').split(',');
const w = Number(q.get('w') ?? 390), h = Number(q.get('h') ?? 844);
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(w * cams.length, h);
document.body.append(r.domElement);
const scene = new THREE.Scene();
const world = new World(r, false);
const frame = () => new Promise((ok) => requestAnimationFrame(ok)), p = new THREE.Vector3(), eye = new THREE.Vector3(), at = new THREE.Vector3();
await world.load();
scene.background = world.skyColor;
scene.add(world.group);
r.setScissorTest(true);
for (const [i, c] of cams.entries()) {
  let fov = 54;
  if (c.startsWith('walk:')) {
    const [, zone, x, y] = c.split(':'), area = world.town.zones.find((z) => z.id === zone)!.area;
    p.set(Number(x), 0, -Number(y));
    let done = false;
    void world.enter(area).then(() => (done = true));
    for (let t = 0; !done || (t < 900 && world.town.areas[area].near.some((n) => world.exists(n) && !world.isOpen(n))); t++) {
      world.update(p, eye);
      await frame();
    }
    const f = new FollowCamera(world.zones);
    f.snap(p);
    const s = f.fn(w < h, w / h, 0);
    [eye.copy(s.eye), at.copy(s.at), (fov = s.fov)];
  } else {
    const [e, a, v] = CAMS[c];
    if (c.startsWith('a_') || c === 'wide') await Promise.race([world.open('alley'), (async () => { while (!world.isOpen('alley')) (world.update(p, eye), await frame()); })()]);
    [eye.fromArray(e), at.fromArray(a), p.set(a[0], 0, a[2]), (fov = v)];
  }
  const cam = new THREE.PerspectiveCamera(fov, w / h, 0.1, 300);
  cam.position.copy(eye);
  cam.lookAt(at);
  world.update(p, eye);
  r.setViewport(i * w, 0, w, h);
  r.setScissor(i * w, 0, w, h);
  r.render(scene, cam);
  console.info(c, 'calls', r.info.render.calls, 'tris', r.info.render.triangles);
}
document.title = 'ready';
