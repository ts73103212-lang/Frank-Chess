import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clamp, damp, lerp, Spring } from '../core/math';
import { CASTER_LAYER, Dog, type DogId, type Mood } from './dog';
import { makeEyeMaterial, makeFurMaterial, makeHardMaterial, type EyeUniforms } from './materials';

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

interface OldGait {
  walk: { speed: number; cycle: number; duty: number };
  run: { speed: number; cycle: number; duty: number };
}

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m = new THREE.Matrix4(), _q2 = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);

/** 試作の造形。2本足で歩き、毛は絵だけで描く。造形を作り直した犬から FurDog へ移し、最後の1匹が移ったらこのファイルごと消す */
export class OldDog extends Dog {
  declare readonly gait: OldGait;
  private phase = 0;
  private eyes: EyeUniforms[] = [];
  private face: Face = { ...FACES.normal };
  private look = { yaw: 0, pitch: 0 };
  private lean = new Spring(120, 16);
  private roll = new Spring(110, 15);
  private tailS = { x: new Spring(90, 9), y: new Spring(90, 8) };
  private pendant = { x: new Spring(70, 5), z: new Spring(70, 5) };
  private prevPos = new THREE.Vector3();
  private prevVel = new THREE.Vector3();
  private prevHeadY = 0;
  private prevYaw = 0;
  /** 接地した足を留めている床の位置(x,z)と向き、動きの位置からのずれ */
  private plant = {
    L: { on: false, x: 0, z: 0, yaw: 0, ox: 0, oz: 0, oy: 0 },
    R: { on: false, x: 0, z: 0, yaw: 0, ox: 0, oz: 0, oy: 0 },
  };

  constructor(id: DogId, gltf: GLTF) {
    super(id, gltf, SPECS[id].earStiff);
    const sp = SPECS[id];
    for (const m of this.meshes) {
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
    }
  }

  protected animate(dt: number, shotW: number): void {
    const k = this.height / 1.0;
    // ---- 重みの計算
    const v = Math.abs(this.speed);
    const g = this.gait;
    const moving = v > 0.02;
    const run = moving ? clamp((v - g.walk.speed * 1.15) / (g.run.speed * 0.82 - g.walk.speed * 1.15), 0, 1) : 0;
    const loco = moving ? clamp(v / (g.walk.speed * 0.55), 0.3, 1) : 0;
    this.blend(
      dt,
      (n) => (n === 'walk' ? loco * (1 - run) * (1 - shotW) : n === 'run' ? loco * run * (1 - shotW) : n === this.pose ? (1 - loco) * (1 - shotW) : 0),
      (n) => (n === 'walk' || n === 'run' || this.shot ? 12 : this.poseFade),
    );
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
    this.sample((n) => (n === 'walk' || n === 'run' ? this.phase : null));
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
      this.sight(_v2)!.applyMatrix4(_m);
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
    const bl = this.stepBlink(dt);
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
}
