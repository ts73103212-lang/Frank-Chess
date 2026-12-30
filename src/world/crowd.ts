import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/math';
import { makePigeons, setPigeon } from './pigeon';

interface Bird {
  /** 座る場所 */
  x: number;
  z: number;
  /** 飛んでくる元 */
  fx: number;
  fz: number;
  mode: 'away' | 'in' | 'sit' | 'out';
  t: number;
  yaw: number;
  want: number;
  hop: number;
  look: number;
}

const _look = new THREE.Vector3();

/** リフティングの観客。ラリーが続くほど、鳩が一羽ずつ見に来る */
export class Crowd {
  readonly group = new THREE.Group();
  private birds: Bird[] = [];
  private body: THREE.InstancedMesh;
  private wing: THREE.InstancedMesh;
  private t = 0;
  /** 舞い降りたとき・飛び立つとき */
  onFlap?: (n: number) => void;

  constructor(seats: [number, number][]) {
    const m = makePigeons(seats.length);
    this.body = m.body;
    this.wing = m.wing;
    this.group.add(m.body, m.wing);
    seats.forEach(([x, z], i) => this.birds.push({ x, z, fx: x + (i % 2 ? 5 : -5), fz: z - 3 + (i % 3), mode: 'away', t: 0, yaw: Math.random() * 6, want: 0, hop: 0, look: Math.random() }));
  }
  get count(): number {
    return this.birds.filter((b) => b.mode === 'in' || b.mode === 'sit').length;
  }
  /** n 羽になるまで呼ぶ（減らすときは飛び立つ） */
  gather(n: number, now = false): void {
    let c = this.count, called = 0;
    for (const b of this.birds) {
      if (c >= n) break;
      if (b.mode !== 'away') continue;
      b.mode = now ? 'sit' : 'in';
      b.t = -called * 0.16;
      c++;
      called++;
    }
    if (called && !now) this.onFlap?.(called);
  }
  scatter(): void {
    for (const b of this.birds) if (b.mode === 'sit') Object.assign(b, { mode: 'out', t: -Math.random() * 0.2 });
    this.onFlap?.(4);
  }
  /** 喜んで跳ねる */
  cheer(k: number): void {
    for (const b of this.birds) if (b.mode === 'sit' && Math.random() < k) b.hop = 0.0001 + Math.random() * 0.01;
  }
  update(dt: number, ball: THREE.Vector3): void {
    this.t += dt;
    this.birds.forEach((b, i) => {
      let x = b.x, y = 0, z = b.z, yaw = b.yaw, pitch = 0, flap = 0, scale = 1;
      if (b.mode === 'away') scale = 0;
      else if (b.mode === 'in' || b.mode === 'out') {
        b.t += dt;
        const T = 1.05, k = clamp(b.t / T, 0, 1), e = b.mode === 'in' ? 1 - (1 - k) ** 2 : k * k;
        const u = b.mode === 'in' ? 1 - e : e;
        x = lerp(b.x, b.fx, u);
        z = lerp(b.z, b.fz, u);
        y = u * 3.4 + Math.sin(u * Math.PI) * 0.5;
        const s = b.mode === 'in' ? 1 : -1;
        yaw = Math.atan2((b.x - b.fx) * s, (b.z - b.fz) * s);
        pitch = b.mode === 'in' ? -0.35 * (1 - u) : -0.5;
        flap = 0.35 + Math.sin(this.t * 34 + i) * 0.85;
        if (b.t < 0) scale = b.mode === 'in' ? 0 : 1;
        if (b.t >= T) {
          b.mode = b.mode === 'in' ? 'sit' : 'away';
          b.yaw = yaw;
        }
      } else {
        // はとは、少しずつ、かくかくと首を向ける
        b.look -= dt;
        if (b.look < 0) {
          b.look = 0.12 + Math.random() * 0.4;
          _look.copy(ball);
          b.want = Math.atan2(_look.x - b.x, _look.z - b.z) + (Math.random() - 0.5) * 0.5;
        }
        const d = ((b.want - b.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        b.yaw += d * damp(16, dt);
        yaw = b.yaw;
        pitch = -0.12 + Math.sin(this.t * 2.3 + i * 1.9) * 0.05;
        if (b.hop > 0) {
          b.hop += dt;
          const k = b.hop / 0.42;
          if (k >= 1) b.hop = 0;
          else {
            y = Math.sin(k * Math.PI) * 0.22;
            flap = 0.5 + Math.sin(this.t * 40 + i) * 0.7;
          }
        }
      }
      setPigeon(this.body, this.wing, i, x, y, z, yaw, pitch, flap, scale);
    });
    this.body.instanceMatrix.needsUpdate = this.wing.instanceMatrix.needsUpdate = true;
  }
  dispose(): void {
    this.body.geometry.dispose();
    this.wing.geometry.dispose();
    (this.body.material as THREE.Material).dispose();
    this.body.dispose();
    this.wing.dispose();
    this.group.removeFromParent();
  }
}
