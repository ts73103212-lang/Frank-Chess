import * as THREE from 'three';
import { clamp } from '../core/math';

/** 球の軌跡。1回の描画で済む帯 */
export class Trail {
  readonly mesh: THREE.Mesh;
  private n = 18;
  private pts: { p: THREE.Vector3; t: number }[] = [];
  private pos: Float32Array;
  private a: Float32Array;
  private mat: THREE.ShaderMaterial;
  color = new THREE.Color('#ffffff');
  /** 0 で見えない */
  strength = 0;
  life = 0.3;
  width = 0.13;
  /** 1 なら、色のかわりに七色の帯 */
  bow = 0;
  private t = 0;

  constructor() {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.n * 6);
    this.a = new Float32Array(this.n * 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('a', new THREE.BufferAttribute(this.a, 1).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < this.n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { c: { value: this.color }, bow: { value: 0 } },
      vertexShader: 'attribute float a; varying float k; varying float s; void main(){ k = a; s = float( gl_VertexID % 2 ); gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'uniform vec3 c; uniform float bow; varying float k; varying float s; void main(){ vec3 b = clamp( abs( mod( ( floor( s * 6.99 ) * 0.125 ) * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 ) * 0.85 + 0.1; gl_FragColor = vec4( mix( c, b, bow ) * k, k * 0.75 ); }',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }
  clear(): void {
    this.pts.length = 0;
    this.strength = 0;
  }
  update(dt: number, p: THREE.Vector3, eye: THREE.Vector3): void {
    this.t += dt;
    this.pts.unshift({ p: p.clone(), t: this.t });
    // 描画の速さに関わらず、同じ長さの尾になるよう時刻で切る
    while (this.pts.length > 2 && this.t - this.pts[this.pts.length - 1].t > this.life) this.pts.pop();
    const on = this.strength > 0.02 && this.pts.length > 2;
    this.mesh.visible = on;
    if (!on) return;
    this.mat.uniforms.bow.value = this.bow;
    const at = (age: number, out: THREE.Vector3): THREE.Vector3 => {
      const T = this.t - age;
      for (let i = 1; i < this.pts.length; i++)
        if (this.pts[i].t <= T) {
          const a = this.pts[i], b = this.pts[i - 1];
          return out.lerpVectors(a.p, b.p, clamp((T - a.t) / Math.max(1e-4, b.t - a.t), 0, 1));
        }
      return out.copy(this.pts[this.pts.length - 1].p);
    };
    const span = Math.min(this.life, this.t - this.pts[this.pts.length - 1].t);
    const c = new THREE.Vector3(), q = new THREE.Vector3(), d = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < this.n; i++) {
      const k = i / (this.n - 1);
      at(k * span, c);
      at(Math.min(span, k * span + 0.012), q);
      d.subVectors(c, q);
      v.subVectors(eye, c);
      d.cross(v).normalize().multiplyScalar(this.width * (1 - k * 0.85));
      if (!Number.isFinite(d.x)) d.set(0, 0, 0);
      this.pos.set([c.x + d.x, c.y + d.y, c.z + d.z, c.x - d.x, c.y - d.y, c.z - d.z], i * 6);
      this.a[i * 2] = this.a[i * 2 + 1] = this.strength * (1 - k) ** 1.6;
    }
    this.mesh.geometry.getAttribute('position').needsUpdate = true;
    this.mesh.geometry.getAttribute('a').needsUpdate = true;
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.mesh.removeFromParent();
  }
}

/** 蹴った瞬間の星と、勝ったときの紙ふぶき。1回の描画 */
export class Sparks {
  readonly points: THREE.Points;
  private n: number;
  private p: Float32Array;
  private c: Float32Array;
  private s: Float32Array;
  private live: { v: THREE.Vector3; t: number; life: number; g: number; size: number; drag: number }[] = [];
  private i = 0;
  private mat: THREE.ShaderMaterial;

  constructor(n = 90) {
    this.n = n;
    this.p = new Float32Array(n * 3);
    this.c = new Float32Array(n * 4);
    this.s = new Float32Array(n);
    for (let i = 0; i < n; i++) this.live.push({ v: new THREE.Vector3(), t: 9, life: 1, g: 0, size: 0, drag: 0 });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('c', new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('s', new THREE.BufferAttribute(this.s, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { px: { value: 1 } },
      vertexShader: 'attribute vec4 c; attribute float s; uniform float px; varying vec4 k; void main(){ k = c; vec4 v = viewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * v; gl_PointSize = s * px / max( - v.z, 0.5 ); }',
      fragmentShader: `varying vec4 k; void main(){ vec2 q = abs( gl_PointCoord - 0.5 ) * 2.0; float star = 1.0 - smoothstep( 0.72, 1.0, pow( q.x, 0.62 ) + pow( q.y, 0.62 ) ); float a = star * k.a; if ( a < 0.02 ) discard; gl_FragColor = vec4( k.rgb * a, a ); }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }
  burst(at: THREE.Vector3, n: number, colors: string[], o: { speed?: number; up?: number; life?: number; size?: number; gravity?: number; spread?: number } = {}): void {
    const col = colors.map((x) => new THREE.Color(x));
    for (let k = 0; k < n; k++) {
      const i = this.i++ % this.n, q = this.live[i], a = Math.random() * 6.283, sp = (o.speed ?? 2) * (0.5 + Math.random());
      q.v.set(Math.cos(a) * sp, (o.up ?? 1.2) + (Math.random() - 0.3) * sp, Math.sin(a) * sp * 0.6);
      q.t = 0;
      q.life = (o.life ?? 0.5) * (0.7 + Math.random() * 0.6);
      q.g = o.gravity ?? 5;
      q.size = (o.size ?? 0.17) * (0.6 + Math.random() * 0.8);
      q.drag = 1.6;
      const w = o.spread ?? 0;
      this.p.set([at.x + (Math.random() - 0.5) * w, at.y + (Math.random() - 0.5) * w * 0.4, at.z + (Math.random() - 0.5) * w], i * 3);
      const c = col[(Math.random() * col.length) | 0];
      this.c.set([c.r, c.g, c.b, 1], i * 4);
    }
  }
  /** 出ている分を消す */
  clear(): void {
    for (const q of this.live) q.t = q.life;
  }
  /** px: 画面の高さ(描画px) / (2*tan(画角/2)) */
  update(dt: number, px: number): void {
    this.mat.uniforms.px.value = px;
    let any = false;
    for (let i = 0; i < this.n; i++) {
      const q = this.live[i];
      if (q.t >= q.life) {
        this.s[i] = 0;
        continue;
      }
      any = true;
      q.t += dt;
      q.v.y -= q.g * dt;
      q.v.multiplyScalar(Math.exp(-q.drag * dt));
      this.p[i * 3] += q.v.x * dt;
      this.p[i * 3 + 1] = Math.max(0.03, this.p[i * 3 + 1] + q.v.y * dt);
      this.p[i * 3 + 2] += q.v.z * dt;
      const k = clamp(1 - q.t / q.life, 0, 1);
      this.c[i * 4 + 3] = Math.min(1, k * 2.4);
      this.s[i] = q.size * (0.55 + 0.45 * k);
    }
    this.points.visible = any;
    if (any) for (const n of ['position', 'c', 's']) this.points.geometry.getAttribute(n).needsUpdate = true;
  }
  dispose(): void {
    this.points.geometry.dispose();
    this.mat.dispose();
    this.points.removeFromParent();
  }
}

/**
 * タイミングの目印。足もとの輪(定位置)・近づく輪・球の真下の影を1枚の材質で描く。
 * 影が輪とぴったり重なった瞬間が、蹴りどき。
 */
export class TimingMark {
  readonly group = new THREE.Group();
  private ring: THREE.Mesh;
  private shade: THREE.Mesh;
  private room: THREE.Mesh;
  private rm: THREE.ShaderMaterial;
  private sm: THREE.ShaderMaterial;
  private om: THREE.ShaderMaterial;

  constructor() {
    const v = 'varying vec2 u; void main(){ u = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }';
    const o = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    this.rm = new THREE.ShaderMaterial({
      ...o,
      uniforms: { r: { value: 0.3 }, near: { value: 1 }, on: { value: 0 }, c: { value: new THREE.Color('#fffaf0') }, show: { value: 1 } },
      vertexShader: v,
      // r: 定位置の輪の半径(板の半分=1)。near: 近づく輪が定位置から離れている量
      fragmentShader: `uniform float r, near, on, show; uniform vec3 c; varying vec2 u;
        float line( float d, float w ) { float f = fwidth( d ) * 1.2; return 1.0 - smoothstep( w, w + f, abs( d ) ); }
        void main(){ float d = length( u );
          float a = line( d - r, 0.020 ) * 0.95 + ( 1.0 - smoothstep( r * 0.2, r, d ) ) * 0.10;
          float b = line( d - r - near * ( 0.95 - r ), 0.014 ) * show * ( 1.0 - near * 0.75 );
          float o = line( d - r, 0.050 ) * 0.45;
          vec3 k = mix( vec3( 0.10, 0.07, 0.16 ), c, clamp( a + b, 0.0, 1.0 ) );
          float al = clamp( max( a + b, o ), 0.0, 1.0 ) * on; if ( al < 0.01 ) discard; gl_FragColor = vec4( k, al ); }`,
    });
    this.sm = new THREE.ShaderMaterial({
      ...o,
      uniforms: { k: { value: 0 } },
      vertexShader: v,
      fragmentShader: 'uniform float k; varying vec2 u; void main(){ float d = length( u ); float a = ( 1.0 - smoothstep( 0.62, 1.0, d ) ) * k; if ( a < 0.01 ) discard; gl_FragColor = vec4( 0.07, 0.04, 0.13, a ); }',
    });
    // あいている側の目印。蹴る合図の輪とまちがえないように、切れ目のある太い線と、淡い光にする
    this.om = new THREE.ShaderMaterial({
      ...o,
      uniforms: { k: { value: 0 }, turn: { value: 0 } },
      vertexShader: v,
      fragmentShader: `uniform float k, turn; varying vec2 u;
        void main(){ float d = length( u ), f = fwidth( d ) * 1.2;
          float gap = smoothstep( -0.1, 0.1, sin( atan( u.y, u.x ) * 6.0 + turn ) );
          float line = ( 1.0 - smoothstep( 0.065, 0.065 + f, abs( d - 0.82 ) ) ) * gap, glow = ( 1.0 - smoothstep( 0.0, 0.8, d ) ) * 0.5;
          float edge = ( 1.0 - smoothstep( 0.12, 0.12 + f, abs( d - 0.82 ) ) ) * gap * 0.5;
          float a = max( max( line, glow ), edge ) * k; if ( a < 0.01 ) discard;
          gl_FragColor = vec4( mix( vec3( 0.03, 0.22, 0.27 ), vec3( 0.45, 0.98, 0.93 ), max( line, glow * 2.0 ) ), a ); }`,
    });
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2), this.rm);
    this.room = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05).rotateX(-Math.PI / 2), this.om);
    this.room.position.y = 0.011;
    this.room.visible = false;
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.sm);
    this.ring.position.y = 0.014;
    this.shade.position.y = 0.012;
    this.ring.renderOrder = 2;
    this.shade.renderOrder = 1;
    this.group.add(this.ring, this.shade, this.room);
  }
  /** near: 1=遠い 0=いま。on: 濃さ。show: 近づく輪を出すか */
  target(x: number, z: number, near: number, on: number, show: number, color: THREE.ColorRepresentation): void {
    this.ring.position.x = x;
    this.ring.position.z = z;
    const u = this.rm.uniforms;
    u.near.value = clamp(near, 0, 1);
    u.on.value = on;
    u.show.value = near > 1 || near < 0 ? 0 : show;
    (u.c.value as THREE.Color).set(color);
    this.ring.visible = on > 0.01;
  }
  /** 相手のいない側の目印。on: 濃さ、turn: 回り具合 */
  open(x: number, z: number, on: number, turn = 0): void {
    this.room.position.x = x;
    this.room.position.z = z;
    this.om.uniforms.k.value = on;
    this.om.uniforms.turn.value = turn;
    this.room.visible = on > 0.01;
  }
  /** 球の真下の影。高いほど大きく薄い */
  ball(x: number, z: number, h: number, r: number): void {
    this.shade.position.x = x;
    this.shade.position.z = z;
    const s = r * 2 * (1.25 + clamp(h, 0, 3.2) * 0.42);
    this.shade.scale.set(s, 1, s);
    this.sm.uniforms.k.value = 0.62 * Math.exp(-Math.max(0, h) * 0.42);
  }
  dispose(): void {
    for (const m of [this.ring, this.shade, this.room]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.group.removeFromParent();
  }
}
