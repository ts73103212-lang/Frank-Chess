// 兄の銀のモノクル。頭の骨に付ける小さな部品で、兄の形には触らない。兄自身の右の目（正面から見て左）にかける。
import * as THREE from 'three';
import type { Dog } from '../characters/dog';
import { damp } from '../core/math';
import { setEarnest } from '../ui/talk';

const R = 0.0405, WIRE = 0.0034;
/** 目の玉のまん中から、輪のまん中まで。前・横・上(m)。毛のいちばん出た所の、すぐ上にのせる */
const AT = { fwd: 0.052, side: -0.003, up: 0.002 };
/** 鎖の玉の数と間(m) */
const LINKS = 17, STEP = 0.0088;

export type MonocleState = 'on' | 'off' | 'pushed';

/** 銀の輪と、うすいガラスと、細い鎖 */
export class Monocle {
  /** 目にかける組。輪のまん中が原点で、手前（+z）が顔の外 */
  readonly group = new THREE.Group();
  private ring: THREE.Group;
  private chain: THREE.InstancedMesh;
  private glint: THREE.ShaderMaterial;
  private wearer: Dog | null = null;
  private push = 0;
  private hold = 0;
  private sway = 0;
  private swayV = 0;
  private yaw0 = 0;
  private t = 0;

  constructor() {
    const silver = new THREE.MeshPhongMaterial({ color: '#c9d0d8', specular: '#ffffff', shininess: 90, emissive: '#4a5058' });
    this.ring = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, WIRE, 8, 36), silver);
    const knob = new THREE.Mesh(new THREE.TorusGeometry(0.0052, 0.0016, 6, 12).translate(-R - 0.0062, 0, 0), silver);
    this.glint = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 } },
      vertexShader: 'varying vec2 u; void main() { u = position.xy / 0.0405; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      // 目の色をにごらせないよう、ガラスは、ふちの明るみと、ななめの光の帯だけ
      fragmentShader: /* glsl */ `varying vec2 u; uniform float uT;
        void main() {
          float r = length( u ), s = u.x * 0.8 + u.y * 0.62;
          float band = smoothstep( 0.10, 0.0, abs( s - 0.52 ) ) * 0.42 + smoothstep( 0.05, 0.0, abs( s - 0.76 ) ) * 0.30;
          float run = smoothstep( 0.20, 0.0, abs( s - uT ) ) * step( - 1.3, uT ) * 0.85;
          float a = clamp( band + run + smoothstep( 0.72, 1.0, r ) * 0.22 + 0.04, 0.0, 0.9 );
          gl_FragColor = vec4( vec3( 0.93, 0.97, 1.0 ) * a, a );
        }`,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const glass = new THREE.Mesh(new THREE.CircleGeometry(R, 32), this.glint);
    glass.renderOrder = 4;
    this.ring.add(rim, knob, glass);
    this.chain = new THREE.InstancedMesh(new THREE.TorusGeometry(0.0034, 0.0011, 5, 8), silver, LINKS);
    this.chain.frustumCulled = false;
    this.group.add(this.ring, this.chain);
    this.group.name = 'monocle';
    this.group.visible = false;
    this.hang(0);
  }

  /** 鎖。輪の外がわのつまみから、頬の毛にそって下がる */
  private hang(k: number): void {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1.35, 1), p = new THREE.Vector3(-R - 0.012, -0.003, 0.001);
    for (let i = 0; i < LINKS; i++) {
      const u = i / (LINKS - 1), a = 0.34 * (1 - u) + k * u;
      p.x -= Math.sin(a) * STEP * 0.55;
      p.y -= Math.cos(a) * STEP;
      p.z -= STEP * 0.12;
      this.chain.setMatrixAt(i, m.compose(p, q.setFromEuler(e.set(0, i % 2 ? 1.25 : 0.3, -a)), s));
    }
    this.chain.instanceMatrix.needsUpdate = true;
  }

  get on(): boolean {
    return !!this.wearer;
  }

  /** かける。null なら外して、しまう */
  wear(d: Dog | null): void {
    setEarnest(!!d);
    this.wearer = d;
    this.push = this.hold = 0;
    this.group.visible = !!d;
    this.group.removeFromParent();
    if (!d) return;
    const eye = d.eyeAt('R');
    if (!eye) return;
    // 目の玉の外向きを半分だけ取り入れて、正面から見ても輪が円く見えるようにする
    const q = new THREE.Quaternion().slerp(eye.q, 0.72);
    this.group.quaternion.copy(q);
    this.group.position.copy(eye.p).add(new THREE.Vector3(AT.side, AT.up, AT.fwd).applyQuaternion(q));
    this.group.scale.setScalar(1);
    this.yaw0 = d.yaw;
    eye.head.add(this.group);
  }
  /** 外して、盤のわきなど、置いた所に寝かせる。host の中の場所 */
  rest(host: THREE.Object3D, at: THREE.Vector3): void {
    setEarnest(false);
    this.wearer = null;
    this.group.removeFromParent();
    host.add(this.group);
    this.group.position.copy(at);
    this.group.rotation.set(-Math.PI / 2 + 0.05, 0, 0.7);
    this.group.visible = true;
    this.hang(0.2);
  }
  /** 指で、くいっと押し上げる */
  nudge(): void {
    this.hold = 0.5;
    this.flash();
  }
  /** ガラスを、光がひとすじ走る */
  flash(): void {
    this.t = -1.3;
  }

  update(dt: number): void {
    if (!this.group.visible) return;
    this.t = Math.min(3, this.t + dt * 3.4);
    this.glint.uniforms.uT.value = this.t > 1.6 ? -9 : this.t;
    const d = this.wearer;
    if (!d) return;
    this.hold -= dt;
    this.push += ((this.hold > 0 ? 1 : 0) - this.push) * damp(14, dt);
    this.ring.position.y = this.push * 0.007;
    // 鎖は、体の向きが変わったぶんだけ、おくれてゆれる
    const v = d.yaw - this.yaw0;
    this.yaw0 = d.yaw;
    this.swayV += (-this.sway * 60 - this.swayV * 5) * dt + Math.max(-0.3, Math.min(0.3, v)) * 2.5;
    this.sway += this.swayV * dt;
    if (Math.abs(this.sway) > 0.002) this.hang(Math.max(-0.5, Math.min(0.5, this.sway)));
  }
}
