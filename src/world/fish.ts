import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, lerp, smooth } from '../core/math';
import { shared } from './shaders';

/** 川の水面の高さ(m)。tools/world/areas/river.py の水と同じ */
const WATER = -2.6;
/** はねている長さ(秒)と、高さ・進む距離(m) */
const AIR = 0.95, HIGH = 1.05, LONG = 1.5;
/** 波の輪が消えるまで(秒) */
const RING = 1.7;

/** ときどき水面ではねる、テヴェレ川の魚。はねている間だけ描く */
export class Fish {
  readonly group = new THREE.Group();
  private body: THREE.Mesh;
  private rings: { m: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; t: number }[] = [];
  private next = 3;
  private t = -1;
  private at = new THREE.Vector3();
  private yaw = 0;

  constructor(private splash: (gain: number, pan: number) => void) {
    const paint = (g: THREE.BufferGeometry, top: string, low: string): THREE.BufferGeometry => {
      const n = g.getAttribute('position').count, c = new Float32Array(n * 3), a = new THREE.Color(top), b = new THREE.Color(low), nm = g.getAttribute('normal');
      for (let i = 0; i < n; i++) {
        const k = smooth(-0.35, 0.55, nm.getY(i));
        c.set([lerp(b.r, a.r, k), lerp(b.g, a.g, k), lerp(b.b, a.b, k)], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      g.deleteAttribute('uv');
      return g.index ? g.toNonIndexed() : g;
    };
    const fish = mergeGeometries([
      paint(new THREE.SphereGeometry(1, 10, 8).scale(0.055, 0.085, 0.24), '#8fa9b8', '#ffffff'),
      paint(new THREE.ConeGeometry(0.1, 0.15, 5).scale(0.18, 1, 1).rotateX(Math.PI / 2).translate(0, 0, -0.27), '#7d95a4', '#c9d6da'),
      paint(new THREE.ConeGeometry(0.06, 0.09, 4).scale(0.16, 1, 1).translate(0, 0.1, -0.01), '#7d95a4', '#c9d6da'),
    ])!;
    this.body = new THREE.Mesh(fish, new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.body.scale.setScalar(1.5); // 遠くからでも、魚だとわかる大きさ
    this.body.visible = false;
    this.group.add(this.body);
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
        uniforms: { uK: { value: 0 }, uTint: shared.uTint },
        vertexShader: 'varying vec2 u; void main(){ u = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
        fragmentShader: /* glsl */ `
          uniform float uK; uniform vec3 uTint; varying vec2 u;
          void main() {
            float d = length( u ), a = 0.0;
            for ( int i = 0; i < 3; i ++ ) { float r = uK * ( 1.0 - 0.27 * float( i ) ); a += smoothstep( 0.055, 0.0, abs( d - r ) ) * ( 1.0 - 0.28 * float( i ) ); }
            a = max( a, smoothstep( 0.30, 0.05, d ) * smoothstep( 0.22, 0.0, uK ) );
            a *= ( 1.0 - uK ) * 0.75 * smoothstep( 1.0, 0.86, d );
            if ( a < 0.01 ) discard;
            gl_FragColor = vec4( vec3( 0.93, 0.97, 0.95 ) * uTint, a );
          }`,
        transparent: true,
        depthWrite: false,
      }));
      m.visible = false;
      m.renderOrder = 2.2;
      this.group.add(m);
      this.rings.push({ m, t: -1 });
    }
  }

  private ripple(x: number, z: number, size: number): void {
    const r = this.rings.find((q) => q.t < 0) ?? this.rings[0];
    r.t = 0;
    r.m.position.set(x, WATER + 0.02, z);
    r.m.scale.setScalar(size);
    r.m.visible = true;
  }

  /** near は、川が見える所にいるか。x, z はフランクの場所 */
  update(dt: number, near: boolean, x: number, z: number): void {
    for (const r of this.rings) {
      if (r.t < 0) continue;
      r.t += dt / RING;
      r.m.material.uniforms.uK.value = Math.sqrt(clamp(r.t, 0, 1));
      if (r.t >= 1) {
        r.t = -1;
        r.m.visible = false;
      }
    }
    if (this.t < 0) {
      this.body.visible = false;
      if (!near) return;
      this.next -= dt;
      if (this.next > 0) return;
      this.next = 5 + Math.random() * 7;
      // 橋の下は見えないので、橋の外側の水面から。岸からは、手前の水が石の縁に隠れるので、沖で
      const side = x < -12 ? -1 : 1, far = x < -5 && x > -19;
      this.at.set(clamp(far ? -12 + side * (7 + Math.random() * 6) : x + (Math.random() - 0.5) * 9, -30, 9), WATER, z > -23 ? -31.5 - Math.random() * 6 : clamp(z - 6 - Math.random() * 8, -39, -27.5));
      this.yaw = Math.random() < 0.5 ? 1.35 : -1.35;
      this.t = 0;
      this.ripple(this.at.x, this.at.z, 0.9);
      this.sound(x, z, 0.45);
      return;
    }
    this.t += dt / AIR;
    const k = Math.min(this.t, 1), sx = Math.sin(this.yaw) * LONG, sz = Math.cos(this.yaw) * LONG, b = this.body;
    b.visible = this.t < 1;
    b.position.set(this.at.x + sx * k, WATER - 0.1 + 4 * HIGH * k * (1 - k), this.at.z + sz * k);
    b.rotation.set(-Math.atan2(4 * HIGH * (1 - 2 * k), LONG), this.yaw, Math.sin(this.t * 26) * 0.18, 'YXZ');
    if (this.t >= 1) {
      this.t = -1;
      this.ripple(this.at.x + sx, this.at.z + sz, 1.5);
      this.sound(x, z, 1);
    }
  }
  private sound(x: number, z: number, gain: number): void {
    const dx = this.at.x - x, d = Math.hypot(dx, this.at.z - z);
    this.splash(gain * smooth(24, 5, d), clamp(dx / 9, -0.8, 0.8));
  }
}
