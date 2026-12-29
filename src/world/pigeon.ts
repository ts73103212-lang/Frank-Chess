import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp, smooth } from '../core/math';

/** 広場のはと。胴と翼の2回の描画で、何羽でも出せる */
export function makePigeons(n: number): { body: THREE.InstancedMesh; wing: THREE.InstancedMesh } {
  const paint = (g: THREE.BufferGeometry, top: string, low = top): THREE.BufferGeometry => {
    const n = g.getAttribute('position').count, c = new Float32Array(n * 3), a = new THREE.Color(top), b = new THREE.Color(low), nm = g.getAttribute('normal');
    for (let i = 0; i < n; i++) {
      const k = smooth(-0.6, 0.5, nm.getY(i));
      c.set([lerp(b.r, a.r, k), lerp(b.g, a.g, k), lerp(b.b, a.b, k)], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.deleteAttribute('uv');
    return g;
  };
  const body = paint(new THREE.SphereGeometry(1, 10, 8).scale(0.068, 0.07, 0.125).rotateX(-0.25).translate(0, 0.115, 0), '#8d96a8', '#c9ccd4');
  const neck = paint(new THREE.SphereGeometry(1, 8, 6).scale(0.042, 0.06, 0.045).translate(0, 0.185, 0.085), '#5f7d7a', '#7b6a92');
  const head = paint(new THREE.SphereGeometry(0.041, 8, 6).translate(0, 0.238, 0.106), '#6f7a92');
  const beak = paint(new THREE.ConeGeometry(0.013, 0.036, 5).rotateX(Math.PI / 2).translate(0, 0.232, 0.158), '#e8c9a0');
  const tail = paint(new THREE.BoxGeometry(0.066, 0.014, 0.12).rotateX(0.18).translate(0, 0.118, -0.155), '#5d6678', '#444c5e');
  const legs = [-0.026, 0.026].map((x) => paint(new THREE.CylinderGeometry(0.0065, 0.0065, 0.07, 4).translate(x, 0.035, 0.012), '#e0705c'));
  const bg = mergeGeometries([body, neck, head, beak, tail, ...legs].map((g) => (g.index ? g.toNonIndexed() : g)))!;
  const wg = paint(new THREE.SphereGeometry(1, 8, 6).scale(0.012, 0.05, 0.115).translate(0, -0.028, -0.02), '#9aa3b5', '#5f687c');
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const B = new THREE.InstancedMesh(bg, mat, n), W = new THREE.InstancedMesh(wg, mat, n * 2);
  B.frustumCulled = W.frustumCulled = false;
  B.layers.enable(1);
  return { body: B, wing: W };
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _w = new THREE.Matrix4(), _r = new THREE.Matrix4();

export function setPigeon(body: THREE.InstancedMesh, wing: THREE.InstancedMesh, i: number, x: number, y: number, z: number, yaw: number, pitch: number, flap: number, scale: number): void {
  _p.set(x, y, z);
  _q.setFromEuler(_e.set(pitch, yaw, 0, 'YXZ'));
  _s.setScalar(scale);
  body.setMatrixAt(i, _m.compose(_p, _q, _s));
  for (const sg of [-1, 1]) {
    _w.makeTranslation(sg * 0.062, 0.152, -0.01).multiply(_r.makeRotationZ(sg * (flap * 1.35 + 0.1)));
    wing.setMatrixAt(i * 2 + (sg + 1) / 2, _m.compose(_p, _q, _s).multiply(_w));
  }
}
