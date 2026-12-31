// 夏のラジオ。どの街でも、窓辺か店先で鳴っている、同じ赤いラジオ。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CONTACT } from '../characters/alleyCats';
import { lerp } from '../core/math';
import { fuse, paint } from './paint';

/** 「聞く」が出る距離(m) */
export const RADIO_R = 1.8;
/** 丸いすの高さと、そこに乗せたラジオのてっぺん（取っ手）まで(m) */
export const STOOL = 0.47, TALL = 0.36;

const box = (w: number, h: number, d: number, r: number, x: number, y: number, z: number, top: string, low = top) => paint(new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z), top, low);
/** 手前を向いた丸い板 */
const disc = (r: number, d: number, x: number, y: number, z: number, color: string, n = 20) => paint(new THREE.CylinderGeometry(r, r, d, n).rotateX(Math.PI / 2).translate(x, y, z), color);
const ring = (r: number, t: number, x: number, y: number, z: number, color: string) => paint(new THREE.TorusGeometry(r, t, 5, 22).translate(x, y, z), color);

/** ラジオだけ。底のまん中が原点で、手前（+z）を向く */
function set(): THREE.BufferGeometry[] {
  const sx = -0.088, dx = 0.108, front = 0.082, pole = 0.28, lean = 0.6;
  // 音の出る丸い窓に、横の桟を渡す
  const bars = [-0.045, -0.0225, 0, 0.0225, 0.045].map((y) => paint(new THREE.BoxGeometry(2 * Math.sqrt(0.074 ** 2 - y ** 2), 0.0085, 0.008).translate(sx, 0.146 + y, front + 0.008), '#f0dcae'));
  return [
    box(0.43, 0.262, 0.15, 0.045, 0, 0.147, 0, '#e2452f', '#8f2016'),
    box(0.376, 0.208, 0.02, 0.0095, 0, 0.147, 0.072, '#fff3d6', '#dcc79c'),
    disc(0.077, 0.01, sx, 0.146, front, '#4a2c20'),
    ...bars,
    ring(0.079, 0.0065, sx, 0.146, front + 0.003, '#d59a3c'),
    disc(0.05, 0.01, dx, 0.18, front, '#fffaf0'),
    ring(0.051, 0.0055, dx, 0.18, front + 0.003, '#d59a3c'),
    paint(new THREE.BoxGeometry(0.0065, 0.043, 0.005).translate(0, 0.016, 0).rotateZ(-0.7).translate(dx, 0.18, front + 0.008), '#d8352a'),
    ...[-0.034, 0.034].map((x) => disc(0.0165, 0.026, dx + x, 0.09, front + 0.006, '#4a2c20', 12)),
    ...[-0.15, 0.15].map((x) => box(0.05, 0.022, 0.11, 0.008, x, 0.011, 0, '#4a2c20')),
    paint(new THREE.TorusGeometry(0.135, 0.0115, 6, 16, Math.PI).scale(1, 0.5, 1).translate(0, 0.274, -0.01), '#a5693a', '#6d3f22'),
    paint(new THREE.CylinderGeometry(0.003, 0.0055, pole, 5).translate(0, pole / 2, 0).rotateZ(-lean).translate(0.165, 0.268, -0.045), '#e3e7ea', '#9aa2aa'),
    paint(new THREE.SphereGeometry(0.0125, 8, 6).translate(0.165 + pole * Math.sin(lean), 0.268 + pole * Math.cos(lean), -0.045), '#e3e7ea', '#9aa2aa'),
  ];
}
function stool(): THREE.BufferGeometry[] {
  const legs = [0.5, 2.6, 4.7].map((a) => {
    const lean = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), -0.17);
    return paint(new THREE.CylinderGeometry(0.015, 0.02, STOOL, 7).translate(0, -STOOL / 2, 0).applyMatrix4(lean).translate(Math.sin(a) * 0.11, STOOL - 0.012, Math.cos(a) * 0.11), '#a9713f', '#6f4526');
  });
  return [paint(new THREE.CylinderGeometry(0.205, 0.195, 0.038, 24).translate(0, STOOL - 0.019, 0), '#c98f55', '#7d4f2b'), ...legs];
}

/** 街に置く1台。影の1枚と合わせて、2回で描く */
export class RadioSet {
  readonly group = new THREE.Group();
  private body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  private shade: THREE.Mesh | null = null;
  private t = 0;

  /** on は、のせる台の高さ。無ければ、丸いすといっしょに置く */
  constructor(on?: number) {
    const up = on ?? STOOL;
    this.body = new THREE.Mesh(fuse([...set().map((g) => g.translate(0, up, 0)), ...(on === undefined ? stool() : [])]), new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.group.add(this.body);
    if (on === undefined) {
      this.shade = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.8).rotateX(-Math.PI / 2).translate(0, 0.008, 0), new THREE.ShaderMaterial(CONTACT));
      this.group.add(this.shade);
    }
  }
  /** 日なた 1 … 日かげ 0 */
  light(sun: number): void {
    this.body.material.color.setScalar(lerp(0.58, 1, sun));
  }
  /** 声に合わせて、小さく身をふるわせる。loud は、近さ 0..1 */
  update(dt: number, loud: number): void {
    this.t += dt;
    const k = loud * (0.35 + 0.65 * Math.max(0, Math.sin(this.t * 0.9)));
    this.body.scale.set(1 - 0.006 * k * Math.sin(this.t * 23), 1 + 0.012 * k * Math.sin(this.t * 23), 1);
    this.body.rotation.z = 0.007 * k * Math.sin(this.t * 14.5);
  }
  dispose(): void {
    this.group.removeFromParent();
    for (const m of [this.body, this.shade]) {
      m?.geometry.dispose();
      (m?.material as THREE.Material | undefined)?.dispose();
    }
  }
}
