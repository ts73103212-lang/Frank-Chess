import * as THREE from 'three';
import { clamp, damp, lerp, smooth } from '../core/math';
import { BALL_R, FreeBall, OVER } from './ball';
import { Fish } from './fish';
import { makePigeons, setPigeon } from './pigeon';
import { floorSquare } from './world';
import { shared } from './shaders';
import type { Stage } from './stage';
import { inZones } from './townmap';

export interface ToyHooks {
  sfx: (name: string, o?: { gain?: number; rate?: number; pan?: number; index?: number; delay?: number }) => void;
  ambience: (name: string, level: number) => void;
  /** 仕掛けで何かが起きた */
  on: (what: 'scale' | 'goal' | 'orange' | 'nasone' | 'pigeons', at?: THREE.Vector3) => void;
}

/** ローマのほかの街の、生きものと音 */
export interface Life {
  /** ボールを置く所。無ければ、この街ではボールを出さない */
  ball?: readonly [number, number];
  /** はとの居場所 */
  flocks?: readonly [number, number][];
  /** 環境音。at を省くと、いつも同じ大きさ。light を書くと、その光の場所にいる間だけ */
  sounds?: readonly { name: string; level: number; at?: readonly [number, number]; near?: number; far?: number; light?: string }[];
  /** 足音。省略すると石 */
  step?: (x: number, z: number) => string;
}

/** 段ごとの色。ド(1段目)から高いド(8段目)へ、夕方から朝の色へ */
const RANK_COLOR = ['#e0503c', '#ee7f2a', '#f4b63f', '#8cc152', '#3aa979', '#3f9fd6', '#6a78d8', '#ffe9a8'].map((c) => new THREE.Color(c));

interface Pigeon {
  x: number;
  y: number;
  z: number;
  yaw: number;
  hx: number;
  hz: number;
  mode: 'ground' | 'fly' | 'away' | 'back';
  t: number;
  vx: number;
  vz: number;
  vy: number;
  peck: number;
  flap: number;
  next: number;
}

const _p = new THREE.Vector3();
/** はとの居場所。路地、泉の広場、コロッセオ前、川べり、城の前 */
const FLOCKS: readonly [number, number][] = [
  [21.6, -3.6], [22.4, -4.2], [22.9, -3.1], [21.9, -2.4], [29.2, -0.4], [29.9, 0.3], [16.2, 2.4], [16.9, 3.0],
  [27.4, -23.4], [28.1, -24.2], [28.6, -22.8], [26.9, -24.6], [38.2, -24.4], [39.0, -23.6], [13.6, -21.4],
  [3.4, -19.0], [2.6, -20.1], [4.2, -20.4], [-6.4, -18.6], [-7.2, -19.7],
  [-4.8, -46.2], [-3.9, -47.1], [-5.6, -47.6], [-18.4, -46.0], [-19.2, -46.8],
];
/** これより遠い群れは、動かさず描かない(m) */
const FLOCK_SEEN = 26;

/** 街の遊び。どれも本編には関わらず、歩くと勝手に反応する */
/**
 * 街に置いた音の大きさ。同じ名前の音が何か所にあっても、名前ごとに1つだけ、いちばん大きいものを返す（fire は、燃えている物の分）。
 * 同じこまで「鳴らす」と「止める」を続けて頼むと、音のファイルを毎こま開き直し、しかも鳴らない。岸の波や大聖堂の火で、画面までカクついた
 */
export function murmurs(sounds: Life['sounds'], light: string, x: number, z: number, fire: number, out = new Map<string, number>()): Map<string, number> {
  for (const n of out.keys()) out.set(n, 0);
  out.set('fire', fire);
  for (const s of sounds ?? []) {
    const v = s.light && s.light !== light ? 0 : s.level * (s.at ? smooth(s.far ?? 14, s.near ?? 2, Math.hypot(x - s.at[0], z - s.at[1])) : 1);
    out.set(s.name, Math.max(v, out.get(s.name) ?? 0));
  }
  return out;
}

export class Toys {
  readonly group = new THREE.Group();
  readonly ball: FreeBall;
  private lastSq = -1;
  /** 1段目から順に踏めた数 */
  private climb = 0;
  private oranges: { m: THREE.Mesh; v: THREE.Vector3; t: number }[] = [];
  private orangeGeo = new THREE.SphereGeometry(0.075, 14, 10);
  private orangeMat = new THREE.MeshLambertMaterial({ color: '#ff8a1c', emissive: '#5a2200' });
  private leafMat = new THREE.MeshLambertMaterial({ color: '#4f9a35', side: THREE.DoubleSide });
  private lastShake = -9;
  private water: THREE.Mesh;
  private jet: THREE.Points;
  private jetK = 0;
  private jetHold = 0;
  private bow: THREE.Mesh;
  private birds: Pigeon[] = [];
  private bodyI: THREE.InstancedMesh;
  private wingI: THREE.InstancedMesh;
  private fish: Fish;
  private t = 0;
  private goalLock = 0;
  /** いま頼んでいる環境音の大きさ */
  private loud = new Map<string, number>();
  goals = 0;
  enabled = true;
  /** 噴水の口の位置 */
  readonly spout = new THREE.Vector3(24.6, 0.655, -1.925);

  constructor(
    private stage: Stage,
    private hooks: ToyHooks,
    /** ローマのほかの街の分。ローマなら null */
    private life: Life | null = null,
  ) {
    const flocks = life ? (life.flocks ?? []) : FLOCKS;
    this.group.name = 'toys';
    this.ball = new FreeBall(stage.world.colliders, stage.world.zones);
    this.ball.onLost = (x, z) => this.throwBack(x, z);
    this.ball.onBounce = (s) => hooks.sfx('ball_bounce', { gain: clamp(s / 5, 0.12, 0.8), rate: 1.05 });
    this.ball.onWall = (x, z, s) => this.onWall(x, z, s);
    this.water = this.makeStream();
    this.jet = this.makeJet();
    this.bow = this.makeRainbow();
    const bird = makePigeons(Math.max(1, flocks.length));
    this.bodyI = bird.body;
    this.wingI = bird.wing;
    this.fish = new Fish((gain, pan) => hooks.sfx('splash', { gain, pan, rate: 0.94 + Math.random() * 0.12 }));
    this.group.add(this.bodyI, this.wingI);
    if (!life) this.group.add(this.water, this.jet, this.bow, this.fish.group);
    for (const [x, z] of flocks) this.birds.push({ x, y: 0, z, yaw: Math.random() * 6.28, hx: x, hz: z, mode: 'ground', t: Math.random() * 3, vx: 0, vy: 0, vz: 0, peck: 0, flap: 0, next: 1 + Math.random() * 3 });
  }

  // ---------------------------------------------------------------- 床の盤

  /** 足が着いた場所を伝える */
  step(x: number, z: number, run: number, loud = true): void {
    const sq = this.life ? null : floorSquare(x, z);
    if (!sq) {
      this.lastSq = -1;
      if (loud) this.hooks.sfx(this.life ? (this.life.step?.(x, z) ?? 'step_stone') : z > 5 ? 'step_grass' : 'step_stone', { gain: 0.65 + run * 0.35, rate: 0.95 + Math.random() * 0.1 });
      return;
    }
    const [f, r] = sq, id = r * 8 + f;
    if (loud) this.hooks.sfx('step_stone', { gain: 0.4 + run * 0.2 });
    if (id === this.lastSq) return;
    const prev = this.lastSq < 0 ? -1 : this.lastSq >> 3;
    this.lastSq = id;
    this.stage.glow(f, r, RANK_COLOR[r], 0.55);
    if (r === prev) return;
    this.hooks.sfx('floor_note', { index: r, gain: 0.9 });
    // ド→レ→…→高いド と、ひと段ずつ登りきると昇格のきらめき
    if (r === 0) this.climb = 1;
    else if (r === this.climb) this.climb++;
    else if (r < this.climb - 1 || r > this.climb) this.climb = 0;
    if (this.climb === 8) {
      this.climb = 0;
      this.hooks.sfx('floor_promote', { delay: 0.12 });
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (i === f || j === 7) this.stage.glow(i, j, RANK_COLOR[7], 0.9);
      this.hooks.on('scale', _p.set(x, 1, z).clone());
    }
  }

  // ---------------------------------------------------------------- ボール

  private onWall(x: number, z: number, s: number): void {
    this.hooks.sfx('ball_bounce', { gain: clamp(s / 6, 0.15, 0.9), rate: 0.85 });
    // チョークのゴール: 東の塀 z -2.35..-0.55, 高さ 1.2
    if (!this.life && x > 7.7 && x < 8.2 && z < -0.5 && z > -2.4 && this.ball.pos.y < 1.2 && s > 1.2 && this.goalLock <= 0) {
      this.goalLock = 2.5;
      this.goals++;
      this.hooks.sfx('cheer', { gain: 0.8 });
      this.hooks.on('goal', this.ball.pos.clone());
    }
  }

  /** 犬の体がボールに当たったら、進んでいる向きへ押し出す */
  touchBall(x: number, z: number, vx: number, vz: number, yaw: number): boolean {
    const b = this.ball, dx = b.pos.x - x, dz = b.pos.z - z, d = Math.hypot(dx, dz), R = 0.27 + BALL_R;
    if (!b.active || d > R || b.pos.y > 0.7) return false;
    const sp = Math.hypot(vx, vz), nx = d > 1e-4 ? dx / d : Math.sin(yaw), nz = d > 1e-4 ? dz / d : Math.cos(yaw);
    b.pos.x = x + nx * R;
    b.pos.z = z + nz * R;
    if (sp < 0.25) return false;
    // 当たった角度と体の向きの中間へ飛ばすと、思った方へ運びやすい
    const fx = lerp(nx, Math.sin(yaw), 0.62), fz = lerp(nz, Math.cos(yaw), 0.62), l = Math.hypot(fx, fz) || 1;
    const run = sp > 1.7;
    const k = run ? sp * 1.95 : sp * 1.35;
    b.kick((fx / l) * k, run ? 1.5 + Math.random() * 0.6 : 0.3, (fz / l) * k);
    this.hooks.sfx(run ? 'kick_great' : 'kick_good', { gain: run ? 0.75 : 0.35 });
    return run;
  }

  /** ボールを、はじめの場所へ戻す */
  resetBall(): void {
    this.ball.reset(...(this.life?.ball ?? ([1.9, 1.6] as const)));
  }
  /** 塀や川の向こうへ行ったボールは、だれかが投げ返してくれる */
  private throwBack(x: number, z: number): void {
    const p = this.ball.pos, dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz) || 1;
    p.set(x, 1.7, z);
    this.ball.kick((dx / l) * 1.7, 1.6, (dz / l) * 1.7);
    this.hooks.sfx('kick_good', { gain: 0.4 });
  }

  // ---------------------------------------------------------------- オレンジの木

  shakeTree(): void {
    const c = this.stage.world.point('orange_tree');
    shared.uShake.value.set(c.x, 3.1, c.z, 1);
    this.hooks.sfx('orange_rustle');
    if (this.t - this.lastShake < 0.9) return;
    this.lastShake = this.t;
    if (this.oranges.length > 5) this.removeOrange(0);
    const a = Math.PI * (0.05 + Math.random() * 0.75), r = 1.05 + Math.random() * 0.45;
    const m = new THREE.Mesh(this.orangeGeo, this.orangeMat);
    const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.045, 6), this.leafMat);
    leaf.scale.set(1.5, 0.7, 1);
    leaf.position.set(0.03, 0.08, 0);
    leaf.rotation.set(-1.1, 0.4, 0);
    m.add(leaf);
    m.position.set(c.x + Math.cos(a) * r, 2.35, c.z + Math.sin(a) * r);
    m.layers.enable(1);
    this.group.add(m);
    this.oranges.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 0.7, 0, (Math.random() - 0.2) * 0.7), t: 0 });
    this.hooks.on('orange', m.position.clone());
  }
  private removeOrange(i: number): void {
    const o = this.oranges.splice(i, 1)[0];
    o.m.traverse((x) => x !== o.m && (x as THREE.Mesh).geometry?.dispose());
    o.m.removeFromParent();
  }

  // ---------------------------------------------------------------- 水飲み場

  private makeStream(): THREE.Mesh {
    const s = this.spout;
    const c = new THREE.QuadraticBezierCurve3(s.clone(), new THREE.Vector3(s.x, s.y - 0.02, s.z + 0.05), new THREE.Vector3(s.x, 0.11, s.z + 0.075));
    const g = new THREE.TubeGeometry(c, 14, 0.017, 7);
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uK: { value: 1 } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; vec3 p = position; p += normal * 0.004 * sin( uv.x * 30.0 ); gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1.0 ); }',
      fragmentShader: `uniform float uTime, uK; varying vec2 u;
        void main(){ float n = 0.5 + 0.5 * sin( u.x * 26.0 - uTime * 34.0 + sin( u.y * 12.6 ) * 2.0 );
          float a = ( 0.42 + 0.35 * n ) * uK; if ( a < 0.02 ) discard; gl_FragColor = vec4( mix( vec3( 0.62, 0.80, 0.90 ), vec3( 1.0 ), n * 0.7 ), a ); }`,
      transparent: true,
      depthWrite: false,
    });
    return new THREE.Mesh(g, m);
  }

  private makeJet(): THREE.Points {
    const n = 90, seed = new Float32Array(n), pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) seed[i] = i / n;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uK: { value: 0 }, uO: { value: this.spout.clone().add(new THREE.Vector3(0, 0.1, -0.06)) }, uPx: { value: 1 } },
      vertexShader: `attribute float seed; uniform float uTime, uK, uPx; uniform vec3 uO; varying float a;
        void main(){ float h = fract( sin( seed * 91.7 ) * 4375.5 ), h2 = fract( sin( seed * 37.1 ) * 9137.3 );
          float t = fract( uTime * 1.15 + seed ) * 0.92;
          vec3 v = vec3( ( h - 0.5 ) * 0.34, 3.35 + ( h2 - 0.5 ) * 0.35, 1.05 + ( h2 - 0.5 ) * 0.3 );
          vec3 p = uO + v * t + vec3( 0.0, - 4.6 * t * t, 0.0 );
          a = uK * smoothstep( 0.92, 0.7, t ) * step( 0.0, p.y );
          vec4 mv = viewMatrix * vec4( p, 1.0 ); gl_Position = projectionMatrix * mv; gl_PointSize = uPx * ( 9.0 + 8.0 * h ) * 5.0 / max( - mv.z, 1.0 ); }`,
      fragmentShader: `varying float a; void main(){ float d = length( gl_PointCoord - 0.5 ) * 2.0; float k = smoothstep( 1.0, 0.35, d ) * a * 0.72; if ( k < 0.02 ) discard; gl_FragColor = vec4( mix( vec3( 0.75, 0.90, 1.0 ), vec3( 1.0 ), smoothstep( 0.6, 0.0, d ) ), k ); }`,
      transparent: true,
      depthWrite: false,
    });
    const o = new THREE.Points(g, m);
    o.frustumCulled = false;
    o.visible = false;
    o.renderOrder = 6;
    return o;
  }

  private makeRainbow(): THREE.Mesh {
    const g = new THREE.RingGeometry(0.72, 1.02, 40, 1, 0.12, Math.PI - 0.24);
    const m = new THREE.ShaderMaterial({
      uniforms: { uK: { value: 0 } },
      vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `uniform float uK; varying vec3 p;
        void main(){ float k = ( length( p.xy ) - 0.72 ) / 0.30; float ang = atan( p.y, p.x ) / 3.14159;
          vec3 c = clamp( abs( mod( ( 0.78 - k * 0.80 ) * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
          float a = smoothstep( 0.0, 0.25, k ) * smoothstep( 1.0, 0.75, k ) * smoothstep( 0.02, 0.25, ang ) * smoothstep( 0.98, 0.75, ang ) * uK * 0.5;
          gl_FragColor = vec4( mix( c, vec3( 1.0 ), 0.25 ), a ); }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const o = new THREE.Mesh(g, m);
    o.position.set(this.spout.x, 0.55, this.spout.z + 0.35);
    o.visible = false;
    o.renderOrder = 7;
    return o;
  }

  /** 口をふさぐと、上の穴から水がふき出す */
  sprayNasone(sec = 2.6): void {
    this.jetHold = sec;
    this.hooks.sfx('nasone_spray');
    this.hooks.on('nasone', this.spout.clone());
  }

  // ---------------------------------------------------------------- はと

  scare(x: number, z: number, radius = 2.2): void {
    let any = false;
    for (const b of this.birds) {
      if (b.mode !== 'ground') continue;
      const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz);
      if (d > radius) continue;
      any = true;
      const l = d || 1;
      b.mode = 'fly';
      b.t = -Math.random() * 0.25;
      b.vx = (dx / l) * 2.2 + (Math.random() - 0.5) * 2;
      b.vz = (dz / l) * 1.2 - 1.6 - Math.random();
      b.vy = 2.4 + Math.random() * 0.8;
      b.yaw = Math.atan2(b.vx, b.vz);
    }
    if (any) {
      this.hooks.sfx('pigeons');
      this.hooks.on('pigeons');
    }
  }

  private updateBirds(dt: number, fx: number, fz: number, fs: number): void {
    const near = fs > 1.6 ? 2.1 : 1.05;
    for (const b of this.birds) if (b.mode === 'ground' && Math.hypot(b.x - fx, b.z - fz) < near) this.scare(fx, fz, near + 1.3);
    let any = false, i = 0;
    for (const b of this.birds) {
      if (Math.hypot(b.hx - fx, b.hz - fz) > FLOCK_SEEN) continue;
      b.t += dt;
      let flap = 0, pitch = 0;
      if (b.mode === 'ground') {
        any = true;
        if (b.t > b.next) {
          b.t = 0;
          b.next = 0.8 + Math.random() * 2.6;
          const back = Math.hypot(b.x - b.hx, b.z - b.hz) > 0.9;
          b.yaw = back ? Math.atan2(b.hx - b.x, b.hz - b.z) : b.yaw + (Math.random() - 0.5) * 2.4;
          b.peck = Math.random() < 0.6 ? 1 : 0;
        }
        if (b.peck) pitch = Math.max(0, Math.sin(b.t * 11)) * smooth(1.3, 0.9, b.t) * 0.85;
        else if (b.t < 0.7) {
          b.x += Math.sin(b.yaw) * 0.42 * dt;
          b.z += Math.cos(b.yaw) * 0.42 * dt;
          pitch = Math.sin(b.t * 26) * 0.06;
        }
      } else if (b.mode === 'fly' || b.mode === 'back') {
        any = true;
        if (b.t < 0) flap = 0;
        else {
          b.flap += dt * 46;
          flap = 0.75 + Math.sin(b.flap) * 0.95;
          pitch = -0.35;
          if (b.mode === 'fly') {
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            b.z += b.vz * dt;
            b.vx *= 1 + 0.5 * dt;
            b.vz *= 1 + 0.6 * dt;
            if (b.y > 8) {
              b.mode = 'away';
              b.t = 0;
              b.next = 14 + Math.random() * 10;
            }
          } else {
            const e = damp(1.7, dt);
            b.x += (b.hx - b.x) * e;
            b.z += (b.hz - b.z) * e;
            b.y = Math.max(0, b.y - (0.5 + b.y * 1.1) * dt);
            b.yaw = Math.atan2(b.hx - b.x, b.hz - b.z);
            if (b.y <= 0.001) {
              b.mode = 'ground';
              b.t = 0;
              b.next = 1;
            }
          }
        }
      } else if (b.t > b.next && Math.hypot(b.hx - fx, b.hz - fz) > 4.5) {
        b.mode = 'back';
        b.t = 0;
        b.y = 5.5;
        b.x = b.hx + 4;
        b.z = b.hz - 5;
      }
      const hide = b.mode === 'away';
      setPigeon(this.bodyI, this.wingI, i++, b.x, b.y + this.stage.world.ground(b.x, b.z), b.z, b.yaw, pitch, flap, hide ? 0 : 1);
    }
    this.bodyI.count = i;
    this.wingI.count = i * 2;
    this.bodyI.visible = this.wingI.visible = any;
    if (any) this.bodyI.instanceMatrix.needsUpdate = this.wingI.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- 毎こま

  update(dt: number, fx: number, fz: number, fs: number): void {
    this.t += dt;
    this.goalLock -= dt;
    // 手放した場所に置いてきたボールは、そこを読み直すまで眠らせる
    const awake = this.enabled && inZones(this.stage.world.zones, this.ball.pos.x, this.ball.pos.z, -OVER - 0.2);
    if (this.enabled) this.stage.ball.visible = awake;
    if (awake) {
      this.ball.update(dt);
      const p = this.ball.pos;
      this.stage.ball.position.copy(p).setY(p.y + this.stage.rise(p.x, p.z));
      this.stage.ball.quaternion.copy(this.ball.rot);
      const s = Math.hypot(this.ball.vel.x, this.ball.vel.z);
      if (p.y < 0.4 && s > 0.3) this.step2(p.x, p.z);
      if (s > 1.5) this.scare(p.x, p.z, 1.1);
    }
    for (let i = this.oranges.length - 1; i >= 0; i--) {
      const o = this.oranges[i], p = o.m.position;
      o.t += dt;
      o.v.y -= 9 * dt;
      p.addScaledVector(o.v, dt);
      if (p.y < 0.075) {
        p.y = 0.075;
        if (o.v.y < -1) this.hooks.sfx('orange_drop', { gain: clamp(-o.v.y / 6, 0.2, 1) });
        o.v.y = o.v.y < -0.8 ? -o.v.y * 0.36 : 0;
        o.v.x *= 0.9;
        o.v.z *= 0.9;
      }
      if (p.y < 0.08) {
        const f = Math.exp(-1.6 * dt);
        o.v.x *= f;
        o.v.z *= f;
        const dx = p.x - fx, dz = p.z - fz, d = Math.hypot(dx, dz);
        if (d < 0.36 && d > 1e-3) {
          o.v.x = (dx / d) * (0.5 + fs);
          o.v.z = (dz / d) * (0.5 + fs);
        }
      }
      o.m.rotation.x += o.v.z * dt * 12;
      o.m.rotation.z -= o.v.x * dt * 12;
      if (o.t > 24) {
        const k = 1 - (o.t - 24) / 0.4;
        if (k <= 0) this.removeOrange(i);
        else o.m.scale.setScalar(k);
      }
    }
    this.jetHold -= dt;
    this.jetK += ((this.jetHold > 0 ? 1 : 0) - this.jetK) * damp(this.jetHold > 0 ? 12 : 7, dt);
    const on = this.jetK > 0.01;
    this.jet.visible = this.bow.visible = on;
    (this.water.material as THREE.ShaderMaterial).uniforms.uK.value = 1 - this.jetK;
    if (on) {
      const u = (this.jet.material as THREE.ShaderMaterial).uniforms;
      u.uK.value = this.jetK;
      u.uPx.value = this.stage.gfx.scale * (this.stage.gfx.height / 844);
      (this.bow.material as THREE.ShaderMaterial).uniforms.uK.value = smooth(0.5, 1, this.jetK);
    }
    if (this.life) {
      this.updateBirds(dt, fx, fz, fs);
      const fire = Math.max(0, ...this.fires.map((f) => smooth(6, 0.8, Math.hypot(fx - f.x, fz - f.z))));
      for (const [n, level] of murmurs(this.life.sounds, this.stage.world.light, fx, fz, fire, this.loud)) this.hooks.ambience(n, level);
      return;
    }
    // 庭にいる間は、塀の向こうの水もはとも見えない
    const garden = fx < 7 && fz > -13, dist = (x: number, z: number) => Math.hypot(fx - x, fz - z);
    this.water.visible = !garden && dist(this.spout.x, this.spout.z) < 20;
    if (garden) this.bodyI.visible = this.wingI.visible = false;
    else this.updateBirds(dt, fx, fz, fs);
    this.boat();
    this.fish.update(dt, fz < -16 && fz > -46 && fx < 9 && this.stage.world.shown('river'), fx, fz);
    const high = this.stage.world.light === 'sunset';
    this.hooks.ambience('nasone_loop', smooth(6.5, 0.8, dist(24.6, -2.0)));
    this.hooks.ambience('radio_murmur', smooth(8.5, 1.2, dist(12.54, -0.2)));
    this.hooks.ambience('birds_loop', high ? 0.15 : 0.55 + 0.45 * smooth(6, 1.5, dist(-5.35, -5.75)));
    this.hooks.ambience('amb_river', high || fz > -13 ? 0 : smooth(11, 1, Math.max(0, -26 - fz < 0 ? fz + 26 : -42 - fz)) * smooth(18, 9, fx));
    this.hooks.ambience('amb_square', high ? 0 : smooth(20, 6, dist(28, -25)));
    this.hooks.ambience('amb_wind', high ? 1 : 0.7 * smooth(9, 2, dist(-12, clamp(fz, -42, -26))));
    this.hooks.ambience('fire', Math.max(0, ...this.fires.map((f) => smooth(6, 0.8, dist(f.x, f.z)))));
  }

  /** 燃えている物の場所。火の音の大きさを決める */
  fires: THREE.Vector3[] = [];
  /** 川の小舟。もやい綱の届く分だけ、ゆっくり流れては戻る */
  private boat(): void {
    for (const o of this.stage.world.part('boat')) {
      const b = (o.userData.base ??= o.position.clone()) as THREE.Vector3, t = this.t;
      o.position.set(b.x + Math.sin(t * 0.11) * 1.4, b.y + Math.sin(t * 0.9) * 0.035, b.z + Math.sin(t * 0.17 + 1) * 0.35);
      o.rotation.set(Math.sin(t * 0.83) * 0.025, Math.sin(t * 0.13) * 0.1, Math.sin(t * 0.71 + 2) * 0.04);
    }
  }
  /** ボールが転がっても盤は鳴る */
  private ballSq = -1;
  private step2(x: number, z: number): void {
    const sq = this.life ? null : floorSquare(x, z), id = sq ? sq[1] * 8 + sq[0] : -1;
    if (id === this.ballSq) return;
    const pr = this.ballSq < 0 ? -1 : this.ballSq >> 3;
    this.ballSq = id;
    if (!sq) return;
    this.stage.glow(sq[0], sq[1], RANK_COLOR[sq[1]], 0.35);
    if (sq[1] !== pr) this.hooks.sfx('floor_note', { index: sq[1], gain: 0.4 });
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) (m.material as THREE.Material).dispose();
    });
    this.group.removeFromParent();
  }
}
