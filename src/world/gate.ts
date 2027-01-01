// サンタンジェロ城の、閉じた門。まん中の肉球は、集めた足あとの数だけ光る。まわりの七つのくぼみには、旅の終わりに駒がはまる。
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clamp, damp } from '../core/math';
import { shared } from './shaders';

/** 光る形。門の石の丸みに、ぴったりかぶせる */
const GLOW = {
  vertex: 'attribute float k; varying float a; varying vec3 n; varying vec3 e; void main(){ a = k; vec4 w = modelMatrix * instanceMatrix * vec4( position, 1.0 ); n = normal; e = normalize( cameraPosition - w.xyz ); gl_Position = projectionMatrix * viewMatrix * w; }',
  fragment: /* glsl */ `
    uniform float uTime; varying float a; varying vec3 n; varying vec3 e;
    void main() {
      float rim = 1.0 - clamp( dot( normalize( n ), e ), 0.0, 1.0 ), p = 0.90 + 0.10 * sin( uTime * 2.2 );
      vec3 c = mix( vec3( 1.0, 0.93, 0.62 ), vec3( 1.0, 0.62, 0.10 ), smoothstep( 0.25, 0.95, rim ) ) * p;
      gl_FragColor = vec4( c * a, a * 0.96 );
    }`,
  halo: /* glsl */ `
    varying vec2 u; varying float a;
    void main() { float d = length( u ); float k = exp( - 4.2 * d * d ) * smoothstep( 1.0, 0.7, d ) * a * 0.55; if ( k < 0.004 ) discard; gl_FragColor = vec4( vec3( 1.0, 0.66, 0.20 ) * k, k * 0.35 ); }`,
};
const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

/** 門の五つの肉球。集めた数だけ、下の大きな肉球から順に光る */
export class Pads {
  readonly group = new THREE.Group();
  private dome: THREE.InstancedMesh;
  private halo: THREE.InstancedMesh;
  private k = new THREE.InstancedBufferAttribute(new Float32Array(5), 1);
  private lit = [0, 0, 0, 0, 0];

  constructor() {
    const g = new THREE.SphereGeometry(1, 22, 10, 0, Math.PI), h = new THREE.PlaneGeometry(2, 2);
    g.setAttribute('k', this.k);
    h.setAttribute('k', this.k);
    this.dome = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: { uTime: shared.uTime }, vertexShader: GLOW.vertex, fragmentShader: GLOW.fragment, ...PREMUL }), 5);
    this.halo = new THREE.InstancedMesh(h, new THREE.ShaderMaterial({ vertexShader: 'attribute float k; varying vec2 u; varying float a; void main(){ u = position.xy; a = k; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }', fragmentShader: GLOW.halo, ...PREMUL }), 5);
    for (const m of [this.dome, this.halo]) {
      m.frustumCulled = false;
      this.group.add(m);
    }
    this.dome.renderOrder = 3;
    this.halo.renderOrder = 3.5;
    this.group.visible = false;
  }
  /** at は [中心, 横の半分, 縦の半分] */
  place(at: readonly [THREE.Vector3, number, number][]): void {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    at.forEach(([c, a, b], i) => {
      this.dome.setMatrixAt(i, m.compose(c, q, s.set(a * 1.015, b * 1.015, 0.055)));
      this.halo.setMatrixAt(i, m.compose(c.clone().setZ(c.z + 0.1), q, s.set(a * 2.1 + 0.12, b * 2.1 + 0.12, 1)));
    });
    this.dome.instanceMatrix.needsUpdate = this.halo.instanceMatrix.needsUpdate = true;
  }
  /** すぐに、その数だけ光らせる（読みこみ直後） */
  snap(n: number): void {
    this.lit = this.lit.map((_, i) => (i < n ? 1 : 0));
  }
  update(dt: number, n: number, on: boolean): void {
    let any = false;
    for (let i = 0; i < 5; i++) {
      this.lit[i] += ((i < n ? 1 : 0) - this.lit[i]) * damp(3.2, dt);
      this.k.setX(i, this.lit[i]);
      any ||= this.lit[i] > 0.01;
    }
    this.group.visible = any && on;
    if (this.group.visible) this.k.needsUpdate = true;
  }
  dispose(): void {
    this.group.removeFromParent();
    for (const m of [this.dome, this.halo]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
  }
}

/** くぼみに入る駒と、その色。友だちに会う順（tools/world/areas/castle.py の SOCKETS と同じ並び） */
export const PIECES: readonly [string, string][] = [['r', '#c8342b'], ['r', '#c9ced6'], ['n', '#7a4fb0'], ['b', '#8e1f3a'], ['p', '#3f8f4f'], ['k', '#2f5fae'], ['q', '#e3b23c']];
/** 1つはめるのにかかる時間(秒) */
const SET = 0.42;

/** 駒のナイトの鼻先（+z）を、くぼみと同じ左へ向ける */
const NOSE = -Math.PI / 2;

/** 七つのくぼみに、駒をはめる。1つずつ、フランクの手で */
export class Hollows {
  readonly group = new THREE.Group();
  private men: { m: THREE.Mesh; z: number }[] = [];
  private going: { i: number; t: number; done: () => void } | null = null;

  /** 駒を手もとに用意する。at は [くぼみの中心, 高さの半分] */
  ready(pieces: GLTF, at: readonly [THREE.Vector3, number][]): void {
    this.clear();
    PIECES.forEach(([type, color], i) => {
      const src = pieces.scene.getObjectByName(type) as THREE.Mesh, [c, half] = at[i];
      src.geometry.computeBoundingBox();
      const b = src.geometry.boundingBox!, k = (half * 1.9) / (b.max.y - b.min.y);
      const m = new THREE.Mesh(src.geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.25, emissive: color, emissiveIntensity: 0.22 }));
      // ナイトは、くぼみと同じ横顔を見せる。押しつぶすのは、いつも奥ゆき
      const side = type === 'n';
      m.scale.set(side ? k * 0.5 : k, k, side ? k : k * 0.5);
      m.rotation.y = side ? NOSE : 0;
      m.position.set(c.x, c.y - half * 0.95 - b.min.y * k, c.z);
      m.visible = false;
      this.group.add(m);
      this.men.push({ m, z: c.z });
    });
  }
  /** i 番目の駒を、くぼみへ押しこむ。はまったら終わる */
  put(i: number): Promise<void> {
    if (!this.men[i]) return Promise.resolve();
    return new Promise((done) => (this.going = { i, t: 0, done }));
  }
  update(dt: number): void {
    const g = this.going;
    if (!g) return;
    g.t += dt;
    const { m, z } = this.men[g.i], k = clamp(g.t / SET, 0, 1);
    m.visible = true;
    m.position.z = z + 0.7 * (1 - k * k);
    if (k < 1) return;
    this.going = null;
    g.done();
  }
  /** 八つの音がそろったとき、駒がいっせいに明るくなる。k は 0..1 */
  shine(k: number): void {
    for (const { m } of this.men) (m.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.22 + 0.9 * k;
  }
  private clear(): void {
    this.going?.done();
    this.going = null;
    for (const { m } of this.men) {
      m.removeFromParent();
      (m.material as THREE.Material).dispose();
    }
    this.men = [];
  }
  dispose(): void {
    this.clear();
    this.group.removeFromParent();
  }
}
