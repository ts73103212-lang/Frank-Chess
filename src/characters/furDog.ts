import { lipUniforms, type LipUniforms } from './mouth';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { angDiff, clamp, damp, lerp, smooth, Spring } from '../core/math';
import { CASTER_LAYER, Dog, type FurDogId, type Mood } from './dog';
import { makeEyeball, type EyeballUniforms } from './eyes';
import { growFur, type Fur } from './fur';
import { FL, FR, HL, HR, Stepper, type FootIx, type Rest, type UprightFoot } from './gait';
import { facesOf, LOOKS, type Face, type Look } from './looks';
import { makeHardMaterial } from './materials';

interface Joint {
  p: [number, number, number];
  q: [number, number, number, number];
}
interface Extras {
  fur: { max: number; per: number; tuft: number };
  eye: { r: number; open: number; low: number; rim?: [number, number, number, number]; arch?: [number, number, number, number] };
  /** root は、脚・前足の付け根の位置（腰・胸の骨から見て） */
  quad: { body: Record<Part, Joint>; hind: Joint & { root: [number, number, number] }; fore: Joint & { root: [number, number, number] }; pendant: [number, number, number] };
}
const PARTS = ['hips', 'spine', 'belly', 'chest', 'neck', 'head'] as const;
type Part = (typeof PARTS)[number];

const _h = new THREE.Vector3();
/** 犬の座標（root の中、正面が +z）での位置と向き */
class Frame {
  readonly p = new THREE.Vector3();
  readonly q = new THREE.Quaternion();
  /** 親 a の上の骨 b */
  on(a: Frame, b: { position: THREE.Vector3; quaternion: THREE.Quaternion }): this {
    _h.copy(b.position).applyQuaternion(a.q).add(a.p); // a と this が同じでもよいように、先に求める
    this.q.multiplyQuaternions(a.q, b.quaternion);
    this.p.copy(_h);
    return this;
  }
}

/** 2本の骨でできた手足 */
interface Limb {
  a: THREE.Object3D;
  b: THREE.Object3D;
  end: THREE.Object3D;
  /** 付け根の位置。立ち姿と、4本足のとき */
  root: THREE.Vector3;
  low: THREE.Vector3;
  /** 作図の姿勢での、付け根→中の関節→先 */
  d1: THREE.Vector3;
  d2: THREE.Vector3;
  l1: number;
  l2: number;
  side: 1 | -1;
}

const D = Math.PI / 180, TAU = Math.PI * 2;
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const _q = Q(), _r = Q(), _s = Q(), _i = Q(), _e = new THREE.Euler(), _v = V(), _w = V(), _u = V(), _k = V(), _o = V(), _t = V(), _pole = V(), _s2 = Q(), _f = new Frame(), _g = new Frame();
/** 向き(y)→左右の傾き(z)→前後(x) の順に効く回転 */
const turn = (out: THREE.Quaternion, y: number, z: number, x: number): THREE.Quaternion =>
  out.setFromAxisAngle(Y, y).multiply(_i.setFromAxisAngle(Z, z)).multiply(_i.setFromAxisAngle(X, x));

/**
 * 本番の造形の犬。止まると立ち、動くと4本足になる。
 *
 * 1こまの流れ: 仕草(GLB の動き) → 立つ⇔4本足をつなぐ → 首と頭を見たい方へ → 足先を床に置き、ひざ・ひじを解く
 *            → 耳・ペンダントのゆれ → 顔 → 毛のなびき
 */
export class FurDog extends Dog {
  readonly step: Stepper;
  readonly fur: Fur;
  private x: Extras;
  private hard: THREE.Mesh;
  private lips?: LipUniforms;
  private eyes: { s: 1 | -1; u: EyeballUniforms; size: number; p: THREE.Vector3; q: THREE.Quaternion; qi: THREE.Quaternion; aim: THREE.Quaternion; up: THREE.Object3D; down: THREE.Object3D }[] = [];
  private taste: Look;
  private faces: Record<Mood, Face>;
  private face: Face;
  private look = { yaw: 0, pitch: 0 };
  private at = { root: new Frame(), hips: new Frame(), spine: new Frame(), chest: new Frame(), neck: new Frame(), head: new Frame() };
  private quad: Record<Part, { p: THREE.Vector3; q: THREE.Quaternion; pitch: number }>;
  private foreQ = Q();
  private ankle: number;
  private wristY: number;
  private legs: [Limb, Limb];
  private arms: [Limb, Limb];
  private up: [UprightFoot, UprightFoot] = [{ x: 0, z: 0, yaw: 0, free: false }, { x: 0, z: 0, yaw: 0, free: false }];
  private clipFoot = [{ y: 0, q: Q() }, { y: 0, q: Q() }];
  private wrist = [V(), V()];
  private pend = { rest: V(), quad: V(), x: new Spring(70, 5), z: new Spring(70, 5) };
  private lipRest: { b: THREE.Object3D; p: THREE.Vector3; s: number; low: number }[] = [];
  private tongueRest = [V(), V()];
  private sway = { x: new Spring(90, 9), y: new Spring(120, 10), z: new Spring(90, 9) };
  private lean = new Spring(120, 15);
  private vel = V();
  private pos = V();
  private headY = 0;
  private limit = -1;
  private px = 0;

  constructor(id: FurDogId, gltf: GLTF) {
    super(id, gltf, LOOKS[id].earStiff);
    const x = (this.x = this.model.userData as Extras), B = this.bones, sp = (this.taste = LOOKS[id]), k = this.height;
    this.faces = facesOf(sp);
    this.face = { ...this.faces.normal };
    // ---- 材質
    const mesh = (n: string) => this.meshes.find((m) => m.name === n)!;
    const skin = mesh('body') as THREE.SkinnedMesh, sm = skin.material as THREE.MeshStandardMaterial;
    if (sm.map) sm.map.anisotropy = 4;
    // 作図の姿勢ではどの骨も回っていないので、骨の位置は足し算だけで求まる
    const home = (b: THREE.Object3D): THREE.Vector3 => {
      const p = V();
      for (let o: THREE.Object3D | null = b; o && o !== this.model; o = o.parent) p.add(o.position);
      return p;
    };
    const left = mesh('eye_L');
    if (sp.lips) this.lips = lipUniforms(home(B.lip_L), sp.lips, k);
    this.fur = growFur(skin, {
      map: sm.map, tufts: sm.aoMap!, tuft: x.fur.tuft, sunVis: this.sunVis, max: x.fur.max, per: x.fur.per,
      ear: { base: home(B.ear1_L), fold: home(B.ear2_L) },
      mouth: home(B.lip_L),
      eye: { p: home(left), q: left.quaternion, r: x.eye.r, open: x.eye.open, low: x.eye.low, rim: x.eye.rim, arch: x.eye.arch },
      lids: (['lidU_L', 'lidD_L', 'lidU_R', 'lidD_R'] as const).map((n) => skin.skeleton.bones.indexOf(B[n] as THREE.Bone)) as [number, number, number, number],
      chin: home(B.neck).y - 0.04 * k,
      tint: sp.fur, lips: this.lips,
    });
    sm.dispose();
    this.hard = mesh('accessory');
    (this.hard.material as THREE.Material).dispose();
    this.hard.material = makeHardMaterial(this.sunVis, this.hard.geometry, this.lips);
    for (const [n, s] of [['L', 1], ['R', -1]] as const) {
      const m = mesh(`eye_${n}`), e = makeEyeball(...sp.iris, x.eye.open, sp.irisSize);
      (m.material as THREE.Material).dispose();
      m.material = e;
      m.layers.disable(CASTER_LAYER);
      // 目玉は少し外を向いている。視線は、7割ほど内へ戻した向きを正面とする
      this.eyes.push({ s, u: e.uniforms, size: e.uniforms.uSize.value, p: m.position.clone(), q: m.quaternion.clone(), qi: m.quaternion.clone().invert(), aim: Q().slerp(m.quaternion, 0.66).invert(), up: B[`lidU_${n}`], down: B[`lidD_${n}`] });
      for (const b of ['lip', 'lipj']) this.lipRest.push({ b: B[`${b}_${n}`], p: B[`${b}_${n}`].position.clone(), s, low: b === 'lipj' ? 1 : 0 });
    }
    this.tongueRest[0].copy(B.tongue.position);
    this.tongueRest[1].copy(B.tongue2.position);
    // ---- 骨の長さ
    const limb = (a: string, b: string, c: string, side: 1 | -1, low: [number, number, number]): Limb => {
      const pa = home(B[a]), pb = home(B[b]), pc = home(B[c]), d1 = pb.clone().sub(pa), d2 = pc.clone().sub(pb);
      return { a: B[a], b: B[b], end: B[c], root: B[a].position.clone(), low: V().fromArray(low).setX(low[0] * side), d1, d2, l1: d1.length(), l2: d2.length(), side };
    };
    this.legs = [limb('leg1_L', 'leg2_L', 'foot_L', 1, x.quad.hind.root), limb('leg1_R', 'leg2_R', 'foot_R', -1, x.quad.hind.root)];
    this.arms = [limb('arm1_L', 'arm2_L', 'hand_L', 1, x.quad.fore.root), limb('arm1_R', 'arm2_R', 'hand_R', -1, x.quad.fore.root)];
    // ---- 4本足の姿勢
    const q = x.quad;
    let pitch = 0;
    this.quad = {} as FurDog['quad'];
    for (const n of PARTS) {
      const j = q.body[n], a = 2 * Math.atan2(j.q[0], j.q[3]);
      if (n !== 'belly') pitch += a;
      this.quad[n] = { p: V().fromArray(j.p), q: Q().fromArray(j.q), pitch };
    }
    this.foreQ.fromArray(q.fore.q);
    this.ankle = home(B.foot_L).y;
    this.wristY = q.fore.p[1];
    this.pend.rest.copy(B.pendant.position);
    // 足を置く基準の位置と、付け根の真下からそこへ届く距離
    const c = new Frame();
    const rest = (L: Limb, [x, y, z]: number[], [land, hold]: readonly [number, number]): Rest => {
      const j = V().copy(L.low).applyQuaternion(c.q).add(c.p), reach = (m: number): number => Math.sqrt(Math.max(((L.l1 + L.l2) * m) ** 2 - (j.y - y) ** 2, 0));
      return { x, z, under: { x: j.x, z: j.z, land: reach(land), hold: reach(hold) } };
    };
    c.on(c, { position: this.quad.hips.p, quaternion: this.quad.hips.q });
    const hind = rest(this.legs[0], q.hind.p, sp.stride.hind);
    for (const n of ['spine', 'chest'] as const) c.on(c, { position: this.quad[n].p, quaternion: this.quad[n].q });
    this.step = new Stepper({ hind, fore: rest(this.arms[0], q.fore.p, sp.stride.fore), scale: k, cycle: sp.stride.cycle, high: sp.stride.high, reach: (sp.stride.reach ?? 0) * k });
    // 駒の下がる位置を、胸の骨から見た位置に直しておく
    this.pend.quad.fromArray(q.pendant).sub(c.p).applyQuaternion(c.q.clone().invert());
    this.step.onLand = (i: FootIx) => {
      // 4本足では前足だけを数える。後ろ足まで数えると、足音がせわしない
      if (this.step.low ? i >= FL : true) this.onStep?.(i % 2 ? 'R' : 'L', this.step.low ? this.step.mix[2] : 0);
    };
    this.setFur(16);
  }

  override setFur(n: number): void {
    if (n === this.limit) return;
    this.limit = n;
    this.applyFur();
  }
  override fit(px: number): void {
    if (Math.abs(px - this.px) < 2) return;
    this.px = px;
    this.applyFur();
  }
  /** 毛の長さ。1 が作ったときの長さ */
  setFluff(k: number): void {
    this.fur.setLength(k);
  }
  /** 画面で小さく見える間は、層を減らしても見た目が変わらない。いちばん長い毛の所で、層の間が画面の1.5画素になる枚数で足りる */
  private applyFur(): void {
    const need = this.px > 0 ? Math.ceil(((this.taste.furDeep ?? 0.03) * this.height * this.px + 3) / 4) * 4 : 99;
    const n = Math.min(this.limit, Math.max(4, need));
    if (n !== this.fur.layers) this.fur.setLayers(n);
  }

  override eyeAt(side: 'L' | 'R') {
    const e = this.eyes.find((x) => x.s === (side === 'L' ? 1 : -1));
    return e ? { head: this.bones.head, p: e.p.clone(), q: e.q.clone() } : null;
  }
  override get fours(): number {
    return this.step.q;
  }

  /** 立ったまま動く場面か（いす・ボールの構え・その場の仕草） */
  private get stay(): boolean {
    if (this.taste.upright) return true;
    return this.pose.startsWith('sit') || this.pose === 'ready' || (this.shot !== null && this.step.v < 0.35);
  }

  protected animate(dt: number, shotW: number): void {
    const r = this.root, B = this.bones, k = this.height, st = this.step, A = this.at;
    r.rotation.y = this.yaw;
    this.blend(
      dt,
      (n) => (n === this.pose ? 1 - shotW : 0),
      () => (this.shot ? 12 : this.poseFade),
    );
    this.sample(() => null);

    // ---- 動く速さ（位置の変化から）
    if (this.fresh) {
      this.pos.copy(r.position);
      this.vel.set(0, 0, 0);
      st.reset();
    }
    const h = Math.max(dt, 1e-3), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    _v.subVectors(r.position, this.pos).divideScalar(h);
    if (_v.length() > 12) _v.set(0, 0, 0);
    this.pos.copy(r.position);
    const vf = _v.x * sy + _v.z * cy, acc = clamp((vf - (this.vel.x * sy + this.vel.z * cy)) / h, -18, 18);
    this.vel.copy(_v);

    // ---- 仕草の中の足先を読み取り、4本の足を進める
    A.root.p.copy(B.root.position);
    A.root.q.copy(B.root.quaternion);
    for (const i of [HL, HR] as const) {
      const f = _f.on(A.root, this.legs[i].end), u = this.up[i], c = this.clipFoot[i];
      _w.copy(Z).applyQuaternion(f.q);
      u.x = f.p.x;
      u.z = f.p.z;
      u.yaw = Math.atan2(_w.x, _w.z);
      c.y = f.p.y - this.ankle;
      u.free = this.air || c.y > 0.006 * k;
      c.q.setFromAxisAngle(Y, -u.yaw).multiply(f.q);
    }
    st.update({ dt, root: { x: r.position.x, z: r.position.z, yaw: this.yaw }, stay: this.stay, going: this.going, up: this.up, hand: this.wrist });
    const w = st.q * st.q * (3 - 2 * st.q);

    this.body(dt, w, acc);
    this.aim(dt, w);
    this.limbs(w);
    this.trail(dt, w, acc);
    this.updateFace(dt, w);
  }

  /** 胴: 立ち姿と4本足をつなぐ。4本足の間は、足の運びに合わせて弾ませる */
  private body(dt: number, w: number, acc: number): void {
    const st = this.step, B = this.bones, A = this.at, k = this.height, ph = st.phase * TAU, [a, b, c] = st.mix;
    const m = clamp(st.v / 0.5, 0, 1) * w, cos = Math.cos;
    const roll = this.lean.step(clamp(-st.spin * st.v * 0.03, -0.2, 0.2) * w, dt);
    // 上下: 歩きは小さく、速歩は足が入れかわるたびに、駆け足は宙に浮くたびに上がる
    const bob = k * m * (-0.004 * a * cos(2 * ph - 0.9) - 0.013 * b * cos(2 * ph - Math.PI) + 0.026 * c * cos(2 * (ph - 0.9 * TAU)));
    const pitch = m * D * (1.4 * b * cos(2 * ph) - 9 * c * cos(ph - 0.36 * TAU));
    const flex = m * D * 13 * c * cos(ph - 0.92 * TAU);           // 背を丸めて後ろ足を前へ、伸ばして後ろへ
    const swing = m * D * (6 * a + 5 * b);                          // 腰と肩を逆にひねる
    const rock = m * D * (4 * a * cos(ph - 0.3 * TAU) + 2 * b * cos(ph - 0.25 * TAU));
    const wag = this.wag * (1 - 0.35 * w) * (1 - 0.6 * (this.taste.tailWag ?? 0));
    if (w > 0) {
      A.root.q.slerp(_q.identity(), w);
      A.root.p.multiplyScalar(1 - w);
      B.root.quaternion.copy(A.root.q);
      B.root.position.copy(A.root.p);
    }
    // 立ち上がるときは、少し伸び上がってから落ち着く
    const hop = !st.low && st.q > 0 ? Math.sin(Math.PI * st.q) * 0.02 * k : 0;
    let par: THREE.Quaternion = _r.identity();
    for (const n of PARTS) {
      const o = B[n], t = this.quad[n];
      if (w > 0) {
        if (n === 'belly') o.quaternion.slerp(t.q, w);
        else {
          const y = n === 'hips' ? -swing * cos(ph) : n === 'chest' ? swing * 0.8 * cos(ph) : 0;
          const x = t.pitch + (n === 'hips' ? pitch - flex : n === 'spine' ? pitch : n === 'chest' ? pitch + flex : pitch * 0.3);
          const z = n === 'hips' ? roll + rock : n === 'spine' ? roll : n === 'chest' ? roll - rock : roll * 0.4;
          turn(_s, y, z, x);
          o.quaternion.slerp(_q.copy(par).invert().multiply(_s), w);
          par = _r.copy(_s);
        }
        o.position.lerp(t.p, w);
        if (n === 'hips') o.position.y += bob + clamp(-acc * 0.0006, -0.008, 0.008) * k;
      }
      if (n === 'hips') {
        o.position.y += hop;
        // しっぽの代わりに、おしりを振る
        o.quaternion.premultiply(_q.setFromAxisAngle(Y, wag));
        o.position.x += wag * 0.10 * k;
      } else if (n === 'spine') o.quaternion.premultiply(_q.setFromAxisAngle(_w.copy(Y).applyQuaternion(_i.copy(B.hips.quaternion).invert()), -wag));
    }
    const puff = Math.sin(this.t * (2 + 6 * st.mix[2] * w)) * (0.0022 + 0.002 * w) * k;
    B.belly.position.addScaledVector(Z, puff);
  }

  /** 首と頭を、見たいものへ向ける。4本足でも、頭は水平を保つ */
  private aim(dt: number, w: number): void {
    const A = this.at, B = this.bones, k = this.height;
    A.hips.on(A.root, B.hips);
    A.spine.on(A.hips, B.spine);
    A.chest.on(A.spine, B.chest);
    A.neck.on(A.chest, B.neck);
    A.head.on(A.neck, B.head);
    let ty = 0, tp = 0;
    if (this.lookAt && this.lookWeight > 0) {
      this.toDog(this.sight(_v)!).sub(A.neck.p);
      const yaw = Math.atan2(_v.x, _v.z), d = Math.hypot(_v.x, _v.z), on = Math.abs(yaw) > 2.2 ? 0 : this.lookWeight;
      ty = clamp(yaw, -0.95, 0.95) * on;
      tp = clamp(-Math.atan2(_v.y - 0.2 * k, d), -0.55, 0.5) * on;
    }
    // 走っている間は、曲がる先へ顔を向ける
    ty += clamp(this.step.spin * 0.1, -0.35, 0.35) * w;
    const e = damp(7, dt);
    this.look.yaw += (ty - this.look.yaw) * e;
    this.look.pitch += (tp - this.look.pitch) * e;
    const { yaw, pitch } = this.look;
    // どちらも体の軸ではなく、床に対する向きで回す
    turn(_s, yaw * 0.4, 0, pitch * 0.35);
    A.neck.q.premultiply(_s);
    B.neck.quaternion.copy(_q.copy(A.chest.q).invert()).multiply(A.neck.q);
    const nod = Math.sin(2 * this.step.phase * TAU - 0.6) * 0.035 * w * clamp(this.step.v, 0, 1) * (1 - this.step.mix[2]);
    turn(_s, yaw * 0.95, -yaw * 0.08, pitch * 0.95 + nod);
    A.head.q.premultiply(_s);
    B.head.quaternion.copy(_q.copy(A.neck.q).invert()).multiply(A.head.q);
    A.head.p.copy(B.head.position).applyQuaternion(A.neck.q).add(A.neck.p);
  }

  /** 世界の点を、犬の座標へ（その場で書きかえる） */
  private toDog(p: THREE.Vector3): THREE.Vector3 {
    const r = this.root.position, s = Math.sin(this.yaw), c = Math.cos(this.yaw), x = p.x - r.x, z = p.z - r.z;
    return p.set(x * c - z * s, p.y - r.y - this.ground, x * s + z * c);
  }

  /** 足先を決めた所へ置き、ひざとひじの曲がりを解く */
  private limbs(w: number): void {
    const st = this.step, A = this.at, k = this.height, r = this.root;
    for (const L of [...this.legs, ...this.arms]) L.a.position.lerpVectors(L.root, L.low, w);
    for (const i of [HL, HR] as const) {
      const L = this.legs[i], f = st.feet[i], c = this.clipFoot[i];
      this.toDog(_t.set(f.x, r.position.y, f.z));
      _t.y = this.ankle + f.y * k + Math.max(0, c.y) * (1 - w);
      // かかとが上がるときは、足の指を軸に回す
      _g.q.setFromAxisAngle(Y, angDiff(this.yaw, f.yaw));
      this.heel(_t, _g.q, f.pitch, 0.092 * k);
      _g.q.multiply(_q.setFromAxisAngle(X, f.pitch)).multiply(_q.copy(c.q).slerp(_i.identity(), w));
      _o.copy(L.a.position).applyQuaternion(A.hips.q).add(A.hips.p);
      this.solve(L, A.hips.q, _o, _t, _pole.set(0.06 * L.side, 0.15, 1));
      // 足先だけは root の直下の骨なので、root から見た位置と向きに直す
      _q.copy(A.root.q).invert();
      L.end.position.copy(_t).sub(A.root.p).applyQuaternion(_q);
      L.end.quaternion.copy(_q).multiply(_g.q);
    }
    const arm = st.arm * st.arm * (3 - 2 * st.arm);
    for (const i of [FL, FR] as const) {
      const j = (i - 2) as 0 | 1, L = this.arms[j], f = st.feet[i];
      const el = _f.on(_g.on(A.chest, L.a), L.b);
      _o.copy(_g.p);
      _k.copy(el.p);
      const hand = _g.on(el, L.end);
      if (arm > 0) {
        this.toDog(_t.set(f.x, r.position.y, f.z));
        _t.y = this.wristY + f.y * k;
        const turnIn = arm * w;
        _q.setFromAxisAngle(Y, angDiff(this.yaw, f.yaw));
        this.heel(_t, _q, f.pitch, 0.05 * k);
        _s.copy(_q).multiply(_i.setFromAxisAngle(X, f.pitch));
        if (j === 1) _s.multiply(_i.set(this.foreQ.x, -this.foreQ.y, -this.foreQ.z, this.foreQ.w));
        else _s.multiply(this.foreQ);
        _pole.copy(_k).sub(_v.copy(_o).add(hand.p).multiplyScalar(0.5)).normalize().lerp(_v.set(0.12 * L.side, 0.05, -1), turnIn);
        hand.q.slerp(_s, turnIn);
        hand.p.lerp(_t, arm);
        this.solve(L, A.chest.q, _o, hand.p, _pole);
        // solve の後の _s は、ひじから先の向き
        _q.copy(_s2).invert();
        L.end.position.copy(hand.p).sub(_k).applyQuaternion(_q);
        L.end.quaternion.copy(_q).multiply(hand.q);
      }
      // 次に手をつくときの始点（世界の座標）
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw), W = this.wrist[j];
      W.set(hand.p.x * c + hand.p.z * s + r.position.x, (hand.p.y - this.wristY) / k, -hand.p.x * s + hand.p.z * c + r.position.z);
    }
  }

  /** 足首 p を、つま先(前へ toe)を軸にかかとを上げた位置へずらす。つま先を上げるとき(pitch が負)は、かかとを軸にする */
  private heel(p: THREE.Vector3, q: THREE.Quaternion, pitch: number, toe: number): void {
    if (Math.abs(pitch) < 1e-4) return;
    if (pitch < 0) toe = 0;
    const y = -this.ankle * 0.8, s = Math.sin(pitch), c = Math.cos(pitch);
    p.add(_w.set(0, y - (y * c - toe * s), toe - (y * s + toe * c)).applyQuaternion(q));
  }

  /**
   * 付け根 o から先 t まで、2本の骨を pole の向きへ曲げてつなぐ。par は付け根の親の向き。
   * 中の関節の位置を _k に、先の骨の向きを _s2 に残す。届かない分は骨を伸ばすが、歩幅の限り（looks.ts の stretch）まで。
   * それでも届かなければ、先 t のほうを引き寄せる（t を書きかえる）。
   */
  private solve(L: Limb, par: THREE.Quaternion, o: THREE.Vector3, t: THREE.Vector3, pole: THREE.Vector3): void {
    const { l1, l2 } = L;
    _u.subVectors(t, o);
    const full = l1 + l2, far = Math.max(_u.length(), 1e-6), d = Math.min(far, full * this.taste.stride.stretch);
    _u.divideScalar(far);
    if (d < far) t.copy(o).addScaledVector(_u, d);
    if (d >= full * 0.9995) _k.copy(o).addScaledVector(_u, (d * l1) / full);
    else {
      const e = Math.max(d, Math.abs(l1 - l2) + 1e-4), x = clamp((l1 * l1 + e * e - l2 * l2) / (2 * l1 * e), -1, 1);
      _v.copy(pole).addScaledVector(_u, -pole.dot(_u)).normalize();
      _k.copy(o).addScaledVector(_u, l1 * x).addScaledVector(_v, l1 * Math.sqrt(1 - x * x));
    }
    // 付け根の骨: もとの向きから、いちばん小さく回して合わせる
    _w.copy(L.d1).applyQuaternion(par).normalize();
    _v.subVectors(_k, o);
    _q.setFromUnitVectors(_w, _u.copy(_v).normalize()).multiply(par);
    L.a.quaternion.copy(_i.copy(par).invert()).multiply(_q);
    L.b.position.copy(_v).applyQuaternion(_i.copy(_q).invert());
    _w.copy(L.d2).applyQuaternion(_q).normalize();
    _s2.setFromUnitVectors(_w, _u.subVectors(t, _k).normalize()).multiply(_q);
    L.b.quaternion.copy(_i).multiply(_s2);
  }

  private get wag(): number {
    const m = this.mood, a = m === 'joy' ? 0.10 : m === 'grin' ? 0.075 : m === 'smile' ? 0.035 : 0;
    return a * Math.sin(this.t * (m === 'smile' ? 9 : 15)) * (this.pose === 'idle' || this.pose === 'wave' || this.step.low ? 1 : 0.3);
  }

  /** 耳・しっぽ・ペンダント・毛先。動きの後からついてくる部分 */
  private trail(dt: number, w: number, acc: number): void {
    const A = this.at, B = this.bones, st = this.step, h = Math.max(dt, 1e-3), sad = this.mood === 'sad';
    const y = A.head.p.y + this.root.position.y, hv = this.fresh ? 0 : clamp((y - this.headY) / h, -3, 3), yr = clamp(st.spin, -9, 9), vf = st.forward;
    this.headY = y;
    const mood = this.face.ear, flick = this.t % 5.3 < 0.12 ? 0.5 : 0;
    for (const n of ['L', 'R'] as const) {
      const g = n === 'L' ? -1 : 1, q = this.ear[n], [low, tip] = this.taste.earDrop ?? [0.6, 0.75];
      const droop = (mood < 0 ? -mood * 0.95 : -mood * 0.1) + (n === 'L' ? this.face.outL : this.face.outR), fold = n === 'L' ? this.face.foldL : this.face.foldR;
      const rr = q.r.step(droop + (n === 'R' ? flick * 0.25 : 0), dt, g * yr * dt * 1.3);
      const pp = q.p.step(clamp(-vf * 0.12 - hv * 0.2, -0.55, 0.55) - (mood < 0 ? mood * 0.25 : 0), dt);
      if (this.taste.earHang) {
        // 垂れ耳: ぴんと立てる気分では先が外へ持ち上がり、しょんぼりでは頭に沿う。前後は、立ち耳と逆に遅れる。頭の中へは入れない
        const s = this.taste.earHang, lift = Math.max((mood > 0 ? mood * 0.12 : mood * 0.04) - rr * 0.35 + (droop + Math.max(0, hv) * 0.12) * 0.4, -0.05) * s, swing = -pp * 0.7 * s;
        this.add(`ear1_${n}`, swing * 0.6, 0, -g * lift * 0.7);
        this.add(`ear2_${n}`, swing, 0, -g * lift * 0.6);
        continue;
      }
      if (this.taste.earFold) {
        // 折れ耳: 根もとは立ち耳と同じに動き、下を向いた先は逆に遅れる。折り目は、内側の上から外側の下へ斜めに走る
        const s = this.taste.earFold, open = (Math.max(0, mood) * 0.28 - fold * 0.25) * s;
        this.add(`ear1_${n}`, pp * 0.5 + fold * 0.2, 0, g * rr * 0.6);
        this.add(`ear2_${n}`, -0.91 * open - pp * 0.5 * s, -g * 0.41 * open, -g * rr * 0.3 * s);
        continue;
      }
      this.add(`ear1_${n}`, pp * 0.5 + fold * 0.25, 0, g * (rr * low + fold * 0.10));
      this.add(`ear2_${n}`, pp * 0.8 + fold * 2.1, 0, g * rr * tip);
    }
    this.add('tail1', sad ? 0.4 : 0, Math.sin(this.t * 15) * (this.wag !== 0 ? 0.3 : 0.05), 0);
    // 長いしっぽ: 根もとの振りが、先へ行くほど遅れて伝わる
    if (this.taste.tailWag) this.sweep(this.taste.tailWag, sad, dt);
    // 駒はいつも真下へ垂れる。胸がうしろへ傾いたときだけ、胸に沿う
    const P = this.pend, c = A.chest.q;
    _v.copy(X).applyQuaternion(c);
    const yaw = Math.atan2(-_v.z, _v.x);
    _v.copy(Y).applyQuaternion(c).applyQuaternion(_q.setFromAxisAngle(Y, -yaw));
    const back = Math.min(0, Math.atan2(_v.z, _v.y));
    turn(_s, yaw, P.z.step(clamp(yr * 0.05, -0.4, 0.4), dt), back * 0.9 + P.x.step(clamp(acc * 0.028 + hv * 0.07, -0.55, 0.55), dt));
    B.pendant.quaternion.copy(_q.copy(c).invert()).multiply(_s);
    B.pendant.position.lerpVectors(P.rest, P.quad, w);
    // 4本足のときの形の補正（胴の丸み・首の後ろ・革ひもの通り道）
    for (const m of [this.hard, this.fur.mesh]) if (m.morphTargetInfluences) m.morphTargetInfluences[0] = w;
    // 毛先は重さで下がり、風で後ろへ流れる
    const S = this.sway, u = this.fur.uniforms.uSway.value;
    u.set(S.x.step(clamp(yr * 0.05, -0.3, 0.3), dt), S.y.step(-0.10 - 0.16 * w - clamp(hv * 0.16, -0.25, 0.25), dt), S.z.step(clamp(-vf * 0.13, -0.4, 0.2), dt));
  }

  /** 座っている度合い 0..1。長いしっぽを、いすの背をよけて横へ回す */
  private seat = 0;
  private sweep(k: number, sad: boolean, dt: number): void {
    this.seat += ((this.pose.startsWith('sit') ? 1 : 0) - this.seat) * damp(6, dt);
    const m = this.mood, big = m === 'joy' ? 0.34 : m === 'grin' ? 0.27 : m === 'smile' ? 0.17 : sad ? 0.02 : 0.07, f = m === 'joy' || m === 'grin' ? 11 : 6;
    for (let i = 1; this.bones[`tail${i}`]; i++) this.add(`tail${i}`, (i > 1 && sad ? -0.16 * k : 0) + this.seat * (this.taste.tailLift ?? 0) * (i === 1 ? 1 : -0.16), big * k * (1 - 0.6 * this.seat) * (i === 1 ? 1 : 0.55) * Math.sin(this.t * f - i * 0.55) + this.seat * (i === 1 ? 1.15 : 0.22), 0);
  }

  private add(name: string, x: number, y: number, z: number): void {
    this.bones[name].quaternion.multiply(_q.setFromEuler(_e.set(x, y, z)));
  }

  private updateFace(dt: number, w: number): void {
    const f = this.face, m = this.faces[this.mood], B = this.bones, k = this.height, st = this.step, e = damp(13, dt);
    for (const n of Object.keys(f) as (keyof Face)[]) if (n !== 'jaw' && n !== 'gx' && n !== 'gy') f[n] += (m[n] - f[n]) * e;
    // 走っている間は、口を開けて舌を出す（出さない犬もいる）
    const pant = w * st.mix[2] * this.taste.pant, brow = this.taste.fur.brow.at;
    const talk = this.talking ? 4 + 11 * Math.abs(Math.sin(this.t * 13.5) * Math.sin(this.t * 7.3 + 0.6)) : 0;
    const jaw = Math.max(m.jaw * (this.talking ? 0.45 : 1), Math.min(0, m.jaw) * (1 - pant) + 13 * pant) + talk + pant * 1.5 * Math.sin(this.t * 17);
    f.jaw += (jaw - f.jaw) * damp(this.talking ? 26 : 12, dt);
    const open = clamp(f.jaw / 7, 0, 1), out = Math.max(f.tongue * (this.talking ? 0.2 : 1), pant) * open;
    // にやり笑い: あごを本人の右へかたむけて、左の口を閉じる
    const tilt = 0.24 * f.smirk * clamp(f.jaw / 3.5, 0, 1);
    this.add('jaw', f.jaw * D, 0, tilt);
    if (this.taste.purse) B.jaw.scale.x = 1 - this.taste.purse * clamp(f.round, 0, 1.2);
    // 舌: 口を開けると下くちびるへ乗り、先が垂れる
    B.tongue.position.copy(this.tongueRest[0]).add(_v.set(0, 0.007 * open, -0.016 + 0.002 * open + 0.036 * out).multiplyScalar(k));
    B.tongue2.scale.setScalar(1).setZ(lerp(lerp(0.22, 0.5, open), 1, out));
    this.add('tongue', (-3 * open + 2 * out) * D, 0, 0);
    this.add('tongue2', (6 * open + 46 * out) * D, 0, 0);
    // 舌の奥の山は、舌を出しているときと、口が細く開いているときは、上あごまで届かせる。大きく開けて舌をしまうときは下げて、口の中を見せる
    this.add('tongueB', f.jaw * (1 - lerp(lerp(1, 0.25, smooth(6, 14, f.jaw)), 1, smooth(0.1, 0.6, out))) * D, 0, 0);
    // 歯は、口を閉じている間は歯ぐきの中へしまう
    const teeth = Math.max(0.001, smooth(0.15, 0.6, f.jaw / 5));
    B.teethU.scale.setScalar(Math.max(0.001, teeth * (1 - smooth(0.2, 0.7, f.round))));   // 口をすぼめると口角が内へ寄るので、上の歯は引っこめる
    B.teethD.scale.setScalar(Math.max(0.001, teeth * (1 - (f.purse > 0 ? smooth(0.1, 0.4, f.purse) : smooth(1.15, 1.35, f.round)))));   // うんとすぼめた口では、下の歯も見せない
    // 口角: 笑うと上がる。口を開けても口角の下くちびるは上について行き、端が細くとじる
    const shut = 0.15 * Math.sin(f.jaw * D);
    for (const l of this.lipRest) {
      const smile = l.s > 0 ? f.smile * (1 - f.smirk) : f.smile;
      l.b.position.copy(l.p).add(_v.set(l.s * ((smile > 0 ? 0.007 : 0.020) * smile - 0.050 * f.round), (smile > 0 ? 0.013 : 0.036) * smile + l.low * (shut * (1 - f.round) - l.p.x / k * Math.sin(tilt)), 0.040 * f.round - (smile > 0 ? 0.006 : 0.012) * smile).multiplyScalar(k));
    }

    // ---- 視線
    let gx = m.gx, gy = m.gy;
    if (this.gaze) [gx, gy] = this.gaze;
    gx += Math.sin(this.t * 0.7) * Math.sin(this.t * 0.31) * 0.04; // ふだんは少しだけさまよう
    const bl = this.stepBlink(dt), H = this.at.head;
    const near = this.lookAt && !this.gaze && this.lookWeight > 0;
    if (near) this.toDog(this.sight(_o)!).sub(H.p).applyQuaternion(_q.copy(H.q).invert());
    const ge = damp(16, dt);
    this.eyes.forEach((y, i) => {
      if (near) _v.copy(_o).addScaledVector(y.p, -1).setX(_o.x - y.p.x * 0.4);
      else _v.set(gx, gy, 1);
      _v.applyQuaternion(y.aim);
      const z = Math.max(_v.z, 0.25 * _v.length()), tx = clamp(_v.x / z, -0.42, 0.42), ty = clamp(_v.y / z, -0.3, 0.3);
      const g = y.u.uGaze.value;
      g.x += (tx - g.x) * ge;
      g.y += (ty - g.y) * ge;
      y.u.uView.value += ((near || this.gaze ? 0.12 : 0.30) - y.u.uView.value) * ge;
      // ---- まぶた。視線に少しついて動く。にっこり閉じる高さは、まぶたの柄を塗った高さ（tools/dogs/paint.py の HAPPY）に合わせてある
      const follow = g.y * 26, odd = f.odd * y.s, slant = f.slant - odd * 6, low = clamp(slant * 0.3, -3, 3) + (this.taste.lidLow ?? 0);
      let a = lerp(f.up + odd * 9 + follow * (1 - f.happy), 28, f.happy), b = lerp(f.down + follow * 0.6, 27, f.happy);
      a = lerp(a, -23, bl * (1 - f.happy));
      b = lerp(b, -24, bl * (1 - f.happy));
      if (i && f.wink > 0) { a = lerp(a, -14, f.wink); b = lerp(b, -15, f.wink); }
      this.lid(y, y.up, a, slant * (1 - f.happy));
      this.lid(y, y.down, b, low * (1 - f.happy));
      y.u.uLid.value.set(a * D, slant * D * y.s);
      const U = this.fur.uniforms;
      (i ? U.uLidR : U.uLidL).value.set(a, slant * (1 - f.happy), b, low * (1 - f.happy)).multiplyScalar(D);
      U.uShut.value.setComponent(i, 1 - smooth(5, 45, a - b));
      y.u.uPupil.value = f.pupil;
      y.u.uSize.value = y.size * f.iris;
      const l = 0.8 + 0.2 * this.sunVis.value;
      y.u.uLight.value.setRGB(l, l, lerp(1, l, 0.6));
      // ---- まゆ
      const er = (this.x.eye.r / k) * 1000; // 眼球の半径(mm)
      (i ? U.uBrowR : U.uBrowL).value.set(brow[0], brow[1] + (f.by + odd * 8) / er, (f.bt + brow[2] - odd * 11) * D, f.bc / er);
    });
    this.fur.uniforms.uFold.value.set(f.foldL, f.foldR);
    this.fur.uniforms.uPout.value.w = smooth(0.7, 1.2, -f.smile) * (this.taste.pout ?? 1);
    this.lips?.uLipMove.value.set(f.bend * k, f.purse, f.teeth);
  }

  private lid(y: { q: THREE.Quaternion; qi: THREE.Quaternion; s: 1 | -1 }, b: THREE.Object3D, a: number, slant: number): void {
    _r.setFromEuler(_e.set(-a * D, 0, slant * D * y.s, 'ZXY'));
    b.quaternion.copy(y.q).multiply(_r).multiply(y.qi);
  }

  override dispose(): void {
    this.fur.dispose();
    super.dispose();
  }
}
