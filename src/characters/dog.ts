import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clamp, damp, lerp, Spring } from '../core/math';
import { makeEyeMaterial, makeFurMaterial, makeHardMaterial, type EyeUniforms } from './materials';

export type DogId = 'frank' | 'daniele';

/** くり返しの姿勢 */
export type Pose = 'idle' | 'ready' | 'talk' | 'think' | 'wave' | 'sad' | 'sit_idle' | 'sit_think' | 'sit_happy' | 'sit_sad' | 'sit_bold';
/** 1回きりの動き */
export type Shot = 'cheer' | 'surprise' | 'kick_R' | 'kick_L' | 'miss' | 'special' | 'sit_move' | 'sit_surprise' | 'wave1';

export type Mood = 'normal' | 'smile' | 'grin' | 'joy' | 'surprise' | 'sad' | 'think' | 'bold' | 'proud' | 'worry' | 'sleepy';

interface Face {
  upper: number;
  lower: number;
  slant: number;
  happy: number;
  pupil: number;
  jaw: number;
  /** 耳: -1=ぺたん 0=ふだん 1=ぴん */
  ear: number;
  gx: number;
  gy: number;
  /** 眉根の寄り。持ち前のきりっとした目つきを、どれだけ出すか */
  stern: number;
}

const FACES: Record<Mood, Face> = {
  normal: { upper: 0.1, lower: 0, slant: 0, happy: 0, pupil: 0.4, jaw: 0, ear: 0.1, gx: 0, gy: 0.04, stern: 0.55 },
  smile: { upper: 0.12, lower: 0.12, slant: 0, happy: 0, pupil: 0.42, jaw: 0.1, ear: 0.25, gx: 0, gy: 0.04, stern: 0.25 },
  grin: { upper: 0.06, lower: 0.14, slant: 0, happy: 0, pupil: 0.44, jaw: 0.4, ear: 0.5, gx: 0, gy: 0.06, stern: 0.2 },
  joy: { upper: 0.1, lower: 0.1, slant: 0, happy: 1, pupil: 0.42, jaw: 0.42, ear: 0.4, gx: 0, gy: 0, stern: 0.2 },
  surprise: { upper: -0.05, lower: 0, slant: 0, happy: 0, pupil: 0.3, jaw: 0.3, ear: 1, gx: 0, gy: 0.05, stern: 0.1 },
  sad: { upper: 0.26, lower: 0.04, slant: -0.42, happy: 0, pupil: 0.46, jaw: 0, ear: -0.9, gx: 0, gy: -0.14, stern: 0.2 },
  think: { upper: 0.2, lower: 0.06, slant: 0.05, happy: 0, pupil: 0.38, jaw: 0, ear: 0, gx: 0.2, gy: 0.22, stern: 0.45 },
  bold: { upper: 0.24, lower: 0.12, slant: 0.34, happy: 0, pupil: 0.36, jaw: 0.04, ear: 0.7, gx: 0, gy: 0.04, stern: 1 },
  proud: { upper: 0.34, lower: 0.12, slant: 0.1, happy: 0, pupil: 0.4, jaw: 0.08, ear: 0.4, gx: 0, gy: 0.04, stern: 0.8 },
  worry: { upper: 0.06, lower: 0.02, slant: -0.36, happy: 0, pupil: 0.36, jaw: 0.04, ear: -0.4, gx: 0, gy: 0.04, stern: 0.2 },
  sleepy: { upper: 0.62, lower: 0.1, slant: 0, happy: 0, pupil: 0.42, jaw: 0, ear: -0.2, gx: 0, gy: -0.1, stern: 0.4 },
};

interface Spec {
  iris: [string, string, string];
  upper: number;
  slant: number;
  earStiff: number;
}
const SPECS: Record<DogId, Spec> = {
  frank: { iris: ['#c26a1c', '#6b310c', '#de8c34'], upper: 0, slant: 0, earStiff: 150 },
  daniele: { iris: ['#5cc0ee', '#17507f', '#343a58'], upper: 0.24, slant: 0.2, earStiff: 230 },
};

export interface Gait {
  walk: { speed: number; cycle: number; duty: number };
  run: { speed: number; cycle: number; duty: number };
}

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m = new THREE.Matrix4(), _q2 = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);

/** 影だけを描く層。実行時の影は犬とボールだけが落とす */
export const CASTER_LAYER = 1;

export class Dog {
  /** 街の中での位置と向き。yaw=0 で南(+z)を向く */
  readonly root = new THREE.Group();
  readonly model: THREE.Object3D;
  readonly height: number;
  readonly gait: Gait;
  /** 動きの中でボールに触れる・駒を放す時刻(秒) */
  readonly contact: Record<string, number>;
  readonly sunVis = { value: 1 };
  yaw = 0;
  /** 進む速さ(m/s)。歩幅と足の運びはこの値から決まる */
  speed = 0;
  mood: Mood = 'normal';
  /** 話している間、口を動かす */
  talking = false;
  lookAt: THREE.Vector3 | null = null;
  /** 視線だけを上書きする（-1..1） */
  gaze: [number, number] | null = null;
  lookWeight = 1;
  /** 足が地面についた瞬間。引数は 'L'|'R' と、走りの強さ 0..1 */
  onStep?: (side: 'L' | 'R', run: number) => void;

  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private weights = new Map<string, number>();
  private pose: Pose = 'idle';
  private poseFade = 6;
  private shot: { name: string; t: number; dur: number; w: number; speed: number; done?: () => void; at?: { t: number; f: () => void }[]; hold: boolean } | null = null;
  private phase = 0;
  private bones: Record<string, THREE.Object3D> = {};
  private boneList: THREE.Object3D[] = [];
  private clean: THREE.Quaternion[] = [];
  private eyes: EyeUniforms[] = [];
  private face: Face = { ...FACES.normal };
  private blinkT = 1 + Math.random() * 3; // 2匹がそろってまばたきしないように
  private blink = 0;
  private t = Math.random() * 10;
  private look = { yaw: 0, pitch: 0 };
  private lean = new Spring(120, 16);
  private roll = new Spring(110, 15);
  private ear: Record<'L' | 'R', { p: Spring; r: Spring }>;
  private tailS = { x: new Spring(90, 9), y: new Spring(90, 8) };
  private pendant = { x: new Spring(70, 5), z: new Spring(70, 5) };
  private prevPos = new THREE.Vector3();
  private prevVel = new THREE.Vector3();
  private prevHeadY = 0;
  private prevYaw = 0;
  private fresh = true;
  private shown = true;
  private outside = false;
  private meshes: THREE.Mesh[] = [];
  /** 接地した足を留めている床の位置(x,z)と向き、動きの位置からのずれ */
  private plant = {
    L: { on: false, x: 0, z: 0, yaw: 0, ox: 0, oz: 0, oy: 0, rest: new THREE.Vector3() },
    R: { on: false, x: 0, z: 0, yaw: 0, ox: 0, oz: 0, oy: 0, rest: new THREE.Vector3() },
  };

  constructor(
    readonly id: DogId,
    gltf: GLTF,
  ) {
    this.model = gltf.scene.children[0];
    const ex = this.model.userData as { height: number; gait: Gait; contact: Record<string, number> };
    this.height = ex.height;
    this.gait = ex.gait;
    this.contact = ex.contact;
    this.root.name = id;
    this.root.add(this.model);
    const sp = SPECS[id];
    this.model.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        this.bones[o.name] = o;
        this.boneList.push(o);
        this.clean.push(o.quaternion.clone());
      }
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      this.meshes.push(m);
      m.frustumCulled = false;
      m.layers.enable(CASTER_LAYER);
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat.name === 'fur') {
        if (mat.map) mat.map.anisotropy = 4;
        m.material = makeFurMaterial(mat.map, this.sunVis);
      } else if (mat.name === 'hard') m.material = makeHardMaterial(this.sunVis);
      else if (mat.name === 'eye') {
        const e = makeEyeMaterial(...sp.iris, m.name.endsWith('L') ? 1 : -1);
        this.eyes.push(e.uniforms);
        m.material = e;
        m.layers.disable(CASTER_LAYER);
      }
      mat.dispose();
    });
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const c of gltf.animations) {
      const a = this.mixer.clipAction(c);
      a.enabled = true;
      a.setEffectiveWeight(0);
      a.play();
      a.paused = true; // 時刻は自分で進める
      this.actions.set(c.name, a);
      this.weights.set(c.name, 0);
    }
    const mk = () => ({ p: new Spring(sp.earStiff, 11), r: new Spring(sp.earStiff, 11) });
    this.ear = { L: mk(), R: mk() };
    for (const s of ['L', 'R'] as const) this.plant[s].rest.copy(this.bones[`foot_${s}`].position);
    this.setPose('idle', 0);
  }

  duration(name: string): number {
    return this.actions.get(name)?.getClip().duration ?? 0;
  }

  place(x: number, z: number, yaw = this.yaw, y = 0): void {
    this.root.position.set(x, y, z);
    this.yaw = yaw;
    this.root.rotation.y = yaw;
    this.root.updateMatrixWorld(true);
    this.fresh = true;
  }

  setPose(p: Pose, fade = 0.25): void {
    if (this.pose === p) return;
    this.pose = p;
    this.poseFade = fade > 0 ? 1 / fade : 1e6;
  }
  getPose(): Pose {
    return this.pose;
  }
  get busy(): boolean {
    return this.shot !== null;
  }

  /** 1回きりの動き。at に [秒, 処理] を渡すと、その瞬間に呼ぶ */
  play(name: Shot, o: { speed?: number; onDone?: () => void; at?: [number, () => void][]; hold?: boolean; from?: number } = {}): number {
    const clip = name === 'wave1' ? 'wave' : name;
    const dur = this.duration(clip);
    if (!dur) {
      o.onDone?.();
      return 0;
    }
    this.shot = { name: clip, t: o.from ?? 0, dur, w: o.from ? 0.75 : this.shot ? this.shot.w * 0.5 : 0, speed: o.speed ?? 1, done: o.onDone, at: o.at?.map(([t, f]) => ({ t, f })), hold: !!o.hold };
    return dur / (o.speed ?? 1);
  }
  stopShot(): void {
    this.shot = null;
  }
  /** 動きを途中の形で止めておく（蹴る前に足を引いて待つ、など）。時刻は毎こま外から渡す */
  hold(name: Shot, t: number): void {
    const clip = name === 'wave1' ? 'wave' : name;
    if (!this.shot || this.shot.name !== clip || this.shot.speed !== 0) this.shot = { name: clip, t, dur: this.duration(clip), w: 0, speed: 0, hold: true };
    this.shot.t = t;
  }

  /** ひらめき: 耳がぴんと立ち、少しだけ跳ねる */
  perk(): void {
    this.ear.L.r.v += 7;
    this.ear.R.r.v += 7;
    this.ear.L.p.v -= 5;
    this.ear.R.p.v -= 5;
  }

  /** 背や頭の位置。吹き出しや視線の目標に使う */
  headPosition(out = new THREE.Vector3()): THREE.Vector3 {
    return this.bones.head.getWorldPosition(out);
  }
  bone(name: string): THREE.Object3D {
    return this.bones[name];
  }

  update(dt: number): void {
    this.t += dt;
    const k = this.height / 1.0;
    // ---- 重みの計算
    const v = Math.abs(this.speed);
    const g = this.gait;
    const moving = v > 0.02;
    const run = moving ? clamp((v - g.walk.speed * 1.15) / (g.run.speed * 0.82 - g.walk.speed * 1.15), 0, 1) : 0;
    const amt = moving ? clamp(v / (g.walk.speed * 0.55), 0.3, 1) : 0;
    let shotW = 0;
    if (this.shot) {
      const s = this.shot;
      const prev = s.t;
      s.t += dt * s.speed;
      for (const a of s.at ?? []) if (prev < a.t && s.t >= a.t) a.f();
      const fin = 0.1, fout = 0.16;
      const target = s.t < s.dur - fout * s.speed || s.hold ? 1 : Math.max(0, (s.dur - s.t) / (fout * s.speed));
      s.w = target < 1 ? target : Math.min(1, s.w + dt / fin);
      shotW = s.w;
      if (s.t >= s.dur && !s.hold) {
        const d = s.done;
        s.done = undefined;
        if (this.shot === s) this.shot = null;
        d?.();
      }
    }
    const loco = moving ? amt : 0;
    const want = (n: string): number => {
      if (n === 'walk') return loco * (1 - run) * (1 - shotW);
      if (n === 'run') return loco * run * (1 - shotW);
      if (n === this.pose) return (1 - loco) * (1 - shotW);
      return 0;
    };
    for (const [n, a] of this.actions) {
      let w = this.weights.get(n)!;
      if (this.shot && n === this.shot.name && n !== this.pose) w = this.shot.w;
      else {
        const rate = n === 'walk' || n === 'run' ? 12 : this.shot ? 12 : this.poseFade;
        const tw = want(n);
        w += clamp(tw - w, -rate * dt, rate * dt);
      }
      this.weights.set(n, w);
      a.setEffectiveWeight(w);
      a.enabled = w > 0.0005;
    }
    // ---- 足の運び: 進んだ距離から位相を決めるので、足は滑らない
    if (moving) {
      const ww = this.weights.get('walk')!, wr = this.weights.get('run')!;
      const eff = Math.max(0.12, (ww * g.walk.cycle + wr * g.run.cycle) || g.walk.cycle * 0.4);
      const before = this.phase;
      this.phase = (this.phase + (Math.sign(this.speed) * v * dt) / eff + 1) % 1;
      if (this.onStep && loco > 0.3) {
        if (this.phase < before) this.onStep('L', run);
        else if (before < 0.5 && this.phase >= 0.5) this.onStep('R', run);
      }
    } else if (this.weights.get('walk')! < 0.01 && this.weights.get('run')! < 0.01) this.phase = 0;
    for (const [n, a] of this.actions) {
      const d = a.getClip().duration;
      if (n === 'walk' || n === 'run') a.time = this.phase * d;
      else if (this.shot && n === this.shot.name) a.time = Math.min(this.shot.t, d - 1e-3);
      else if (a.enabled) a.time = this.t % d;
    }
    // 前のこまの「ゆれ」を取り除いてから骨を動かす
    if (!this.fresh || this.clean.length) for (let i = 0; i < this.boneList.length; i++) this.boneList[i].quaternion.copy(this.clean[i]);
    for (const s of ['L', 'R'] as const) this.bones[`foot_${s}`].position.copy(this.plant[s].rest);
    this.mixer.update(0);
    for (let i = 0; i < this.boneList.length; i++) this.clean[i].copy(this.boneList[i].quaternion);
    for (const s of ['L', 'R'] as const) this.plant[s].rest.copy(this.bones[`foot_${s}`].position);
    const first = this.fresh;
    this.secondary(dt, k);
    this.plantFeet(dt, k, first);
    this.updateFace(dt);
  }

  private add(name: string, x: number, y: number, z: number): void {
    const b = this.bones[name];
    if (b) b.quaternion.multiply(_q.setFromEuler(_e.set(x, y, z)));
  }

  /** 首・耳・尻尾・ペンダント。動きの後からついてくる部分 */
  private secondary(dt: number, k: number): void {
    const r = this.root;
    r.rotation.y = this.yaw;
    if (this.fresh) {
      this.prevPos.copy(r.position);
      this.prevVel.set(0, 0, 0);
      this.prevYaw = this.yaw;
    }
    const h = Math.max(dt, 1e-3);
    _v.subVectors(r.position, this.prevPos).divideScalar(h);
    if (_v.length() > 12) _v.set(0, 0, 0);
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const vf = _v.x * s + _v.z * c, vfp = this.prevVel.x * s + this.prevVel.z * c;
    const acc = clamp((vf - vfp) / h, -18, 18);
    const yr = clamp((((this.yaw - this.prevYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) / h, -9, 9);
    this.prevPos.copy(r.position);
    this.prevVel.copy(_v);
    this.prevYaw = this.yaw;
    this.model.rotation.x = this.lean.step(clamp(acc * 0.012, -0.13, 0.13) + clamp(vf, 0, 3) * 0.022, dt);
    this.model.rotation.z = this.roll.step(clamp(-yr * vf * 0.022, -0.16, 0.16), dt);

    // 頭の向き
    let ty = 0, tp = 0;
    if (this.lookAt && this.lookWeight > 0) {
      const chest = this.bones.neck;
      _m.copy(r.matrixWorld).invert();
      _v2.copy(this.lookAt).applyMatrix4(_m);
      chest.getWorldPosition(_v).applyMatrix4(_m);
      _v2.sub(_v);
      const yaw = Math.atan2(_v2.x, _v2.z), d = Math.hypot(_v2.x, _v2.z);
      const behind = Math.abs(yaw) > 2.2 ? 0 : 1;
      ty = clamp(yaw, -0.95, 0.95) * this.lookWeight * behind;
      tp = clamp(-Math.atan2(_v2.y - 0.16 * k, d), -0.5, 0.5) * this.lookWeight * behind;
    }
    const e = damp(7, dt);
    this.look.yaw += (ty - this.look.yaw) * e;
    this.look.pitch += (tp - this.look.pitch) * e;
    this.add('neck', this.look.pitch * 0.35, this.look.yaw * 0.4, 0);
    this.add('head', this.look.pitch * 0.6, this.look.yaw * 0.55, -this.look.yaw * 0.08);

    const head = this.bones.head;
    head.getWorldPosition(_v);
    const hv = this.fresh ? 0 : clamp((_v.y - this.prevHeadY) / h, -3, 3);
    this.prevHeadY = _v.y;
    const earMood = this.face.ear;
    const flick = this.t % 5.3 < 0.12 ? 0.5 : 0;
    for (const side of ['L', 'R'] as const) {
      const sg = side === 'L' ? -1 : 1;
      const q = this.ear[side];
      const droop = earMood < 0 ? -earMood * 0.95 : -earMood * 0.1;
      const rr = q.r.step(droop + (side === 'R' ? flick * 0.25 : 0), dt, sg * yr * dt * 1.3);
      const pp = q.p.step(clamp(-vf * 0.13 - hv * 0.16, -0.6, 0.5) - (earMood < 0 ? earMood * 0.25 : 0), dt);
      this.add(`ear1_${side}`, pp * 0.55, 0, sg * rr * 0.6);
      this.add(`ear2_${side}`, pp * 0.75, 0, sg * rr * 0.75);
    }
    const wag = this.mood === 'grin' || this.mood === 'joy' || this.mood === 'smile' ? 0.42 : this.mood === 'sad' ? 0.03 : 0.16;
    const wf = this.mood === 'joy' || this.mood === 'grin' ? 15 : 8;
    const tx = this.tailS.x.step(-hv * 0.22 + (this.mood === 'sad' ? 0.45 : 0), dt), tyw = this.tailS.y.step(-yr * 0.09, dt);
    for (let i = 1; i <= 3; i++) this.add(`tail${i}`, tx * (0.3 + 0.2 * i), tyw * 0.6 + Math.sin(this.t * wf - i * 0.55) * wag * (0.4 + 0.2 * i), 0);
    this.add('pendant', this.pendant.x.step(clamp(acc * 0.03 + hv * 0.06, -0.5, 0.5) - this.model.rotation.x * 0.8, dt), 0, this.pendant.z.step(clamp(yr * 0.05, -0.4, 0.4), dt));
    this.fresh = false;
  }

  /**
   * 接地した足を、床のその場所に留める。まっすぐ歩くぶんには足の運びだけで滑らないが、
   * 走りながら曲がったり、その場で向き直ったりすると、体の回転につられて足が床を滑るため。
   */
  private plantFeet(dt: number, k: number, reset: boolean): void {
    const g = this.gait, ww = this.weights.get('walk')!, wr = this.weights.get('run')!;
    const duty = wr < 0.1 ? g.walk.duty : ww < 0.1 ? g.run.duty : Math.min(g.walk.duty, g.run.duty);
    const max = 0.09 * k, fade = Math.exp(-15 * dt);
    for (const s of ['L', 'R'] as const) {
      const q = this.plant[s], b = this.bones[`foot_${s}`], par = b.parent!;
      if (reset) {
        q.on = false;
        q.ox = q.oz = q.oy = 0;
      }
      const down = ww + wr > 0.55 && !this.shot && (this.phase + (s === 'R' ? 0.5 : 0)) % 1 < duty;
      if (!down) {
        q.on = false;
        if (Math.abs(q.ox) + Math.abs(q.oz) + Math.abs(q.oy) < 1e-4) {
          q.ox = q.oz = q.oy = 0;
          continue;
        }
        q.ox *= fade;
        q.oz *= fade;
        q.oy *= fade;
      }
      par.updateWorldMatrix(true, false);
      _v.copy(b.position).applyMatrix4(par.matrixWorld);
      if (down) {
        if (!q.on) {
          q.on = true;
          q.x = _v.x + q.ox;
          q.z = _v.z + q.oz;
          q.yaw = this.yaw + q.oy;
        }
        q.ox = q.x - _v.x;
        q.oz = q.z - _v.z;
        // 足が伸びきらないよう、離れすぎた分だけは引きずる
        const d = Math.hypot(q.ox, q.oz);
        if (d > max) {
          q.ox *= max / d;
          q.oz *= max / d;
          q.x = _v.x + q.ox;
          q.z = _v.z + q.oz;
        }
        q.oy = clamp(((q.yaw - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI, -0.75, 0.75);
      }
      _v.x += q.ox;
      _v.z += q.oz;
      b.position.copy(_v.applyMatrix4(_m.copy(par.matrixWorld).invert()));
      // 向きも床に合わせたまま: 親の座標で見た、縦軸まわりの回転
      par.getWorldQuaternion(_q);
      _q2.setFromAxisAngle(_up, q.oy).multiply(_q);
      b.quaternion.premultiply(_q.invert().multiply(_q2));
    }
  }

  private updateFace(dt: number): void {
    const f = this.face, m = FACES[this.mood], e = damp(13, dt), sp = SPECS[this.id];
    for (const key of ['lower', 'slant', 'happy', 'pupil', 'ear', 'upper', 'stern'] as const) f[key] += (m[key] - f[key]) * e;
    let gx = m.gx, gy = m.gy;
    if (this.gaze) [gx, gy] = this.gaze;
    else if (this.lookAt) {
      gx += clamp(this.look.yaw * 0.12, -0.16, 0.16);
      gy += clamp(-this.look.pitch * 0.18, -0.14, 0.14);
    }
    // ふだんは視線が少しだけさまよう
    gx += Math.sin(this.t * 0.7) * Math.sin(this.t * 0.31) * 0.05;
    f.gx += (gx - f.gx) * damp(16, dt);
    f.gy += (gy - f.gy) * damp(16, dt);
    this.blinkT -= dt;
    if (this.blinkT < 0) {
      this.blink = 0.15;
      this.blinkT = Math.random() < 0.18 ? 0.25 : 2 + Math.random() * 3.4;
    }
    this.blink = Math.max(0, this.blink - dt);
    const bl = this.blink > 0 ? Math.sin((this.blink / 0.15) * Math.PI) : 0;
    const talk = this.talking ? 0.12 + 0.3 * Math.abs(Math.sin(this.t * 13.5) * Math.sin(this.t * 7.3 + 0.6)) : 0;
    f.jaw += (Math.max(m.jaw * (this.talking ? 0.5 : 1), 0) + talk - f.jaw) * damp(this.talking ? 26 : 12, dt);
    this.add('jaw', f.jaw, 0, 0);
    if (this.bones.tongue) this.add('tongue', -f.jaw * 0.25, 0, 0);
    for (const u of this.eyes) {
      u.uGaze.value.set(f.gx, f.gy);
      u.uUpper.value = lerp(clamp(f.upper + sp.upper * (1 - f.happy), -0.1, 1), 1, bl);
      u.uLower.value = f.lower;
      u.uSlant.value = f.slant + sp.slant * f.stern;
      u.uHappy.value = f.happy;
      u.uPupil.value = f.pupil;
      const l = 0.8 + 0.2 * this.sunVis.value;
      u.uLight.value.setRGB(l, l, lerp(1, l, 0.6));
    }
  }

  setVisible(v: boolean): void {
    this.shown = v;
    this.root.visible = v && !this.outside;
  }
  /** 画面の外にいる間は、影の絵も含めて描かない。場面が決めた setVisible とは別に覚える */
  setOutside(v: boolean): void {
    this.outside = v;
    this.root.visible = this.shown && !v;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    for (const m of this.meshes) {
      m.geometry.dispose();
      const x = m.material as THREE.Material & { map?: THREE.Texture | null };
      x.map?.dispose();
      x.dispose();
    }
    this.root.removeFromParent();
  }
}
