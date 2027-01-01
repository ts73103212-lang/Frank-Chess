import * as THREE from 'three';
import { clamp } from '../core/math';

const COLORS = ['#e2574c', '#f4b63f', '#2f9a6b', '#3f7fd0', '#fff6e0'];

/** ひもに付いた三角の旗。2本で1回の描画。ひらくときは、左から順に垂れてくる */
export class Bunting {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;

  constructor(x: number, z: number) {
    const pos: number[] = [], col: number[] = [], rig: number[] = [], c = new THREE.Color(), N = 15;
    const put = (p: number[], hang: number, k: number) => {
      pos.push(...p);
      col.push(c.r, c.g, c.b);
      rig.push(hang, k);
    };
    for (const [row, x0, x1, y, dz] of [[0, -5.4, 5.4, 3.95, 0], [1, -4.6, 6.2, 4.3, -0.35]] as const) {
      const at = (k: number): [number, number, number] => [x0 + (x1 - x0) * k, y - Math.sin(k * Math.PI) * 0.55, dz];
      for (let i = 0; i < N; i++) {
        const a = at(i / N), b = at((i + 1) / N), m = (i + 0.5) / N, w = 0.16;
        c.set('#efe3c8');
        // ひも
        put(a, 0, m), put(b, 0, m), put([b[0], b[1] + 0.022, b[2]], 0, m), put(a, 0, m), put([b[0], b[1] + 0.022, b[2]], 0, m), put([a[0], a[1] + 0.022, a[2]], 0, m);
        c.set(COLORS[(i + row * 2) % COLORS.length]);
        const q = at(m);
        put([q[0] - w, q[1], q[2]], 0, m), put([q[0], q[1] - 0.42, q[2]], 1, m), put([q[0] + w, q[1], q[2]], 0, m);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('rig', new THREE.Float32BufferAttribute(rig, 2));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { on: { value: 0 }, t: { value: 0 } },
      side: THREE.DoubleSide,
      vertexShader: `attribute vec3 color; attribute vec2 rig; uniform float on, t; varying vec3 c;
        void main(){ float k = smoothstep( 0.0, 1.0, clamp( on * 2.0 - rig.y, 0.0, 1.0 ) );
          vec3 p = position; float w = sin( t * 2.6 + rig.y * 17.0 ) * 0.5 + sin( t * 4.1 + rig.y * 31.0 ) * 0.25;
          p.y += rig.x * 0.42 * ( 1.0 - k ); p.z += rig.x * w * 0.12 * k; p.x += rig.x * w * 0.05 * k; p.y += ( 1.0 - smoothstep( 0.0, 0.25, on ) ) * 1.6;
          c = color * ( 0.92 + 0.10 * rig.x * w ); gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1.0 ); }`,
      fragmentShader: `varying vec3 c; void main(){ gl_FragColor = vec4( c, 1.0 );
        #include <colorspace_fragment>
      }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.position.set(x, 0, z);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  update(dt: number, on: number): void {
    this.mesh.visible = on > 0.001;
    this.mat.uniforms.on.value = on;
    this.mat.uniforms.t.value = (this.mat.uniforms.t.value + dt) % 1000;
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.mesh.removeFromParent();
  }
}

/** ふりつづける紙ふぶき。1回の描画で、動きは全部、描く側で計算する。球と影が動く所（まん中から左右 1.6m）では、高い所だけでふって、球の後ろへ来る前に消える */
export class Confetti {
  readonly points: THREE.Points;
  private mat: THREE.ShaderMaterial;

  constructor(n: number, x: number, z: number) {
    const pos = new Float32Array(n * 3), rnd = new Float32Array(n * 4), col = new Float32Array(n * 3), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const back = i % 3 !== 0, side = i % 2 ? 1 : -1;
      pos.set(back ? [(Math.random() - 0.5) * (i % 3 === 1 ? 5.4 : 9), 0, -1.6 - Math.random() * 1.6] : [side * (2.3 + Math.random() * 1.8), 0, -1.6 + Math.random() * 2.4], i * 3);
      rnd.set([Math.random(), 0.75 + Math.random() * 0.6, Math.random() * 6.28, 0.7 + Math.random() * 0.6], i * 4);
      c.set(COLORS[i % COLORS.length]);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 4));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { on: { value: 0 }, t: { value: 0 }, px: { value: 1 }, gold: { value: 0 } },
      vertexShader: `attribute vec4 rnd; attribute vec3 color; uniform float on, t, px, gold; varying vec3 c; varying float turn;
        void main(){ float k = fract( rnd.x + t * 0.16 * rnd.y ); vec3 p = position;
          p.y = 5.2 * ( 1.0 - k ); p.x += sin( t * 1.3 * rnd.y + rnd.z ) * 0.28; turn = t * 3.2 * rnd.y + rnd.z;
          c = mix( color, mix( vec3( 1.0, 0.56, 0.05 ), vec3( 1.0, 0.83, 0.36 ), rnd.x ), gold );
          vec4 v = modelViewMatrix * vec4( p, 1.0 ); gl_Position = projectionMatrix * v;
          float low = mix( 1.0, smoothstep( 1.8, 2.3, p.y ), 1.0 - smoothstep( 1.5, 1.8, abs( p.x ) ) ), fade = low * smoothstep( 0.0, 0.06, k ) * smoothstep( 1.0, 0.95, k ) * step( rnd.x, on + 0.001 ) * smoothstep( 0.0, 0.3, on );
          gl_PointSize = 0.13 * rnd.w * fade * px / max( - v.z, 0.5 ); }`,
      // 四角い紙が、くるくる回って細くなる
      fragmentShader: `varying vec3 c; varying float turn; void main(){ vec2 q = gl_PointCoord - 0.5; float a = turn * 0.37, s = sin( a ), o = cos( a );
          q = vec2( q.x * o - q.y * s, q.x * s + q.y * o ); if ( abs( q.x ) > 0.33 * ( 0.25 + 0.75 * abs( cos( turn ) ) ) || abs( q.y ) > 0.24 ) discard;
          gl_FragColor = vec4( c * ( 0.82 + 0.18 * cos( turn ) ), 1.0 );
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.position.set(x, 0, z);
    this.points.frustumCulled = false;
    this.points.visible = false;
  }
  update(dt: number, on: number, px: number, gold: boolean): void {
    this.points.visible = on > 0.001;
    const u = this.mat.uniforms;
    u.on.value = on;
    u.px.value = px;
    u.t.value = (u.t.value + dt) % 1000;
    u.gold.value = clamp(u.gold.value + (gold ? dt * 2 : -dt * 2), 0, 1);
  }
  dispose(): void {
    this.points.geometry.dispose();
    this.mat.dispose();
    this.points.removeFromParent();
  }
}
