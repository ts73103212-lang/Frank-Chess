import * as THREE from 'three';
import { damp } from '../core/math';
import type { NavGrid, P2 } from './nav';
import { shared } from './shaders';

/** 足あとの間隔(m)と、道の中心からの左右の開き(m) */
const STEP = 0.62, WIDE = 0.12;
/** この長さだけ先まで光らせる(m)。短くなったら、続きを足す */
const AHEAD = 9, MORE = 6.5;
/** 道からこれだけ離れたら、いまいる所から引き直す(m) */
const STRAY = 2.4;
const MAX = 40;

/** 肉球の形。p は横が左右対称にたたんだ座標（一辺がおよそ1）。内側が負になる距離 */
const PAW = /* glsl */ `
  float oval( vec2 p, vec2 c, vec2 r, float a ) { p -= c; float s = sin( a ), o = cos( a ); p = vec2( o * p.x - s * p.y, s * p.x + o * p.y ) / r; return ( length( p ) - 1.0 ) * min( r.x, r.y ); }
  float paw( vec2 p ) {
    p.x = abs( p.x );
    float d = min( oval( p, vec2( 0.085, -0.225 ), vec2( 0.135, 0.12 ), 0.35 ), oval( p, vec2( 0.0, -0.13 ), vec2( 0.165, 0.145 ), 0.0 ) );
    return min( d, min( oval( p, vec2( 0.105, 0.265 ), vec2( 0.078, 0.115 ), 0.12 ), oval( p, vec2( 0.295, 0.085 ), vec2( 0.074, 0.110 ), 0.42 ) ) );
  }`;

export interface Print {
  x: number;
  z: number;
  yaw: number;
  /** 見えている割合。生まれるときと消えるときに、なめらかに変わる */
  k: number;
  on: boolean;
  /** 道のはじめから数えた番号。光の波が、この順に走る */
  no: number;
}

/** 折れ線を、同じ間隔の点にする。角は、となりとならして丸める */
export function footsteps(path: readonly P2[], step = STEP, wide = WIDE, no = 0): Omit<Print, 'k' | 'on'>[] {
  const p: P2[] = [];
  let left = step;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], d = Math.hypot(b.x - a.x, b.z - a.z);
    let at = left;
    for (; at <= d; at += step) p.push({ x: a.x + ((b.x - a.x) * at) / d, z: a.z + ((b.z - a.z) * at) / d });
    left = at - d;
  }
  const q = p.map((c, i) => {
    const a = p[i - 1] ?? c, b = p[i + 1] ?? c;
    return { x: (a.x + c.x * 2 + b.x) / 4, z: (a.z + c.z * 2 + b.z) / 4 };
  });
  return q.map((c, i) => {
    const a = q[i - 1] ?? path[0], b = q[i + 1] ?? c, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, s = (no + i) % 2 ? wide : -wide;
    return { x: c.x - (dz / l) * s, z: c.z + (dx / l) * s, yaw: Math.atan2(dx, dz), no: no + i };
  });
}

/**
 * 金色の足あと。けさ兄が歩いた道が、少し先まで床に光る。
 * 一度ついた足あとは動かない。フランクが通ると消え、その分だけ先が足される。
 */
export class Guide {
  readonly mesh: THREE.InstancedMesh;
  prints: Print[] = [];
  private field: Float32Array | null = null;
  private grid: NavGrid | null = null;
  private goal: P2 | null = null;
  private dirty = false;
  private wait = 0;
  private kAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2);
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(
    private nav: () => NavGrid,
    private ground: (x: number, z: number) => number = () => 0,
  ) {
    const g = new THREE.PlaneGeometry(0.3, 0.33).rotateX(-Math.PI / 2);
    g.setAttribute('kn', this.kAttr);
    this.mesh = new THREE.InstancedMesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uTime: shared.uTime },
        vertexShader: 'attribute vec2 kn; varying vec2 u; varying vec2 k; void main(){ u = uv - 0.5; k = kn; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }',
        // 大きな肉球ひとつと、指が4つ。ふちを少し濃くして、明るい石の上でも読めるようにする
        fragmentShader: /* glsl */ `
          uniform float uTime; varying vec2 u; varying vec2 k; ${PAW}
          void main() {
            float d = paw( u );
            float aa = max( fwidth( d ), 0.004 ), body = 1.0 - smoothstep( - aa, aa, d ), rim = 1.0 - smoothstep( 0.0, 0.045 + aa, d );
            float wave = 0.5 + 0.5 * sin( uTime * 2.6 - k.y * 0.75 );
            vec3 c = mix( vec3( 1.0, 0.60, 0.06 ), vec3( 1.0, 0.90, 0.46 ), 0.25 + 0.75 * pow( wave, 3.0 ) );
            c = mix( vec3( 0.52, 0.26, 0.03 ), c, body );
            float a = max( body * ( 0.80 + 0.20 * wave ), rim * 0.42 ) * k.x;
            if ( a < 0.01 ) discard;
            gl_FragColor = vec4( c, a );
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      MAX,
    );
    this.mesh.name = 'guide';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1.5;
    this.mesh.count = 0;
  }

  /** 行き先。null なら、足あとは消えていく */
  to(goal: P2 | null): void {
    if (goal?.x === this.goal?.x && goal?.z === this.goal?.z) return;
    this.goal = goal;
    this.dirty = true;
  }
  /** 歩ける範囲や物が変わった。次のこまで、道を引き直す */
  stale(): void {
    this.dirty = true;
  }

  private lay(from: P2, len: number, no: number): void {
    if (!this.field || !this.grid) return;
    const t = this.grid.trail(this.field, from, len);
    // 行き先の少し手前で終える。足もとまで光ると、調べる物が見づらい
    const list = t.length ? footsteps([from, ...t], STEP, WIDE, no) : [];
    for (const p of list) if (this.prints.length < MAX && this.goal && Math.hypot(p.x - this.goal.x, p.z - this.goal.z) > 1.0) this.prints.push({ ...p, k: 0, on: true });
  }

  update(dt: number, at: P2): void {
    if (this.dirty) {
      this.dirty = false;
      this.grid = this.nav();
      this.field = this.goal && this.grid.field(this.goal);
      this.wait = 0;
      this.prints.forEach((p) => (p.on = false));
    }
    this.wait -= dt;
    if (this.wait <= 0 && this.field) {
      this.wait = 0.25;
      const live = this.prints.filter((p) => p.on);
      let near = -1, nd = Infinity;
      live.forEach((p, i) => {
        const d = Math.hypot(p.x - at.x, p.z - at.z);
        if (d < nd) [nd, near] = [d, i];
      });
      if (!live.length || nd > STRAY) {
        live.forEach((p) => (p.on = false));
        this.lay(at, AHEAD, 0);
      } else {
        if (nd < 0.9) live.slice(0, near + 1).forEach((p) => (p.on = false));
        const last = live[live.length - 1], left = live.length - near;
        if (left * STEP < MORE) this.lay(last, AHEAD - left * STEP, last.no + 1);
      }
    }
    const e = damp(5, dt);
    for (const p of this.prints) p.k += ((p.on ? 1 : 0) - p.k) * e;
    this.prints = this.prints.filter((p) => p.on || p.k > 0.02);
    this.draw();
  }

  private draw(): void {
    const n = Math.min(MAX, this.prints.length), s = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const p = this.prints[i], z = 0.75 + 0.25 * p.k;
      // 絵の上（指の側）を、進む向きへ
      this.mesh.setMatrixAt(i, this.m.compose(v.set(p.x, 0.021 + this.ground(p.x, p.z), p.z), this.q.setFromAxisAngle(this.up, p.yaw + Math.PI), s.set(z, 1, z)));
      this.kAttr.setXY(i, p.k, p.no);
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (!n) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.kAttr.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
