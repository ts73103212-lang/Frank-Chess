// 開発用: 街を決めたカメラから見る。?cam=g_center&w=390&h=844&alley=1&dogs=1
import * as THREE from 'three';
import { Rome } from '../src/world/rome';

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
const rome = new Rome(r.capabilities.getMaxAnisotropy(), false);
await rome.load();
if (cams.some((c) => c.startsWith('a_') || c === 'wide') || q.get('alley')) await rome.loadChunk('alley');
scene.background = rome.skyColor;
scene.add(rome.group);
r.setScissorTest(true);
cams.forEach((c, i) => {
  const [eye, at, fov] = CAMS[c];
  const cam = new THREE.PerspectiveCamera(fov, w / h, 0.1, 300);
  cam.position.set(eye[0], eye[1], eye[2]);
  cam.lookAt(at[0], at[1], at[2]);
  rome.update(at[0], eye[0]);
  r.setViewport(i * w, 0, w, h);
  r.setScissor(i * w, 0, w, h);
  r.render(scene, cam);
  console.info(c, 'calls', r.info.render.calls, 'tris', r.info.render.triangles);
});
document.title = 'ready';
