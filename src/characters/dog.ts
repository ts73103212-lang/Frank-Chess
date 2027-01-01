import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clamp, Spring } from '../core/math';

/** すわったままの猫。骨組みと動かし方は cat.ts */
/** 毛皮の犬。形と見た目の設定(looks.ts)が要る */
export type FurDogId = 'frank' | 'daniele' | 'luca' | 'fabio' | 'ale' | 'marco' | 'rino' | 'gianluigi' | 'andrea';
export type CatId = string;
/** 犬の名前か、ねこの名前（街のねこは coat.ts の台帳にある） */
export type DogId = string;

/** くり返しの姿勢 */
export type Pose = 'idle' | 'ready' | 'talk' | 'think' | 'wave' | 'sad' | 'sit_idle' | 'sit_think' | 'sit_happy' | 'sit_sad' | 'sit_bold';
/** 1回きりの動き */
export type Shot = 'cheer' | 'surprise' | 'kick_R' | 'kick_L' | 'miss' | 'special' | 'sit_move' | 'sit_surprise' | 'wave1';

export type Mood = 'normal' | 'smile' | 'grin' | 'joy' | 'surprise' | 'sad' | 'think' | 'bold' | 'proud' | 'worry' | 'sleepy';

export interface Gait {
  walk: { speed: number };
  run: { speed: number };
}

/** 影だけを描く層。実行時の影は犬とボールだけが落とす */
export const CASTER_LAYER = 1;

interface Playing {
  name: string;
  t: number;
  dur: number;
  w: number;
  speed: number;
  done?: () => void;
  at?: { t: number; f: () => void }[];
  hold: boolean;
}

/**
 * 犬1匹。仕草の再生・表情・視線の入口をここにまとめる。
 * 体の動かし方（止まると立ち、動くと4本足になる）と描き方は、furDog.ts の FurDog が受け持つ
 */
export abstract class Dog {
  /** 街の中での位置と向き。yaw=0 で南(+z)を向く */
  readonly root = new THREE.Group();
  readonly model: THREE.Object3D;
  readonly height: number;
  readonly gait: Gait;
  /** 動きの中でボールに触れる・駒を放す時刻(秒) */
  readonly contact: Record<string, number>;
  readonly sunVis = { value: 1 };
  yaw = 0;
  /** 進もうとしているか。壁につかえて動けない間も true。Walker が毎こま書く */
  going = false;
  mood: Mood = 'normal';
  /** 話している間、口を動かす */
  talking = false;
  /** 見ているもの。犬を入れると、その顔を追いつづける（立ち上がっても、おなかを見たままにならない） */
  lookAt: THREE.Vector3 | Dog | null = null;
  /** 視線だけを上書きする（-1..1） */
  gaze: [number, number] | null = null;
  lookWeight = 1;
  /** 足が地面についた瞬間。引数は 'L'|'R' と、走りの強さ 0..1 */
  onStep?: (side: 'L' | 'R', run: number) => void;

  protected mixer: THREE.AnimationMixer;
  protected actions = new Map<string, THREE.AnimationAction>();
  protected weights = new Map<string, number>();
  protected pose: Pose = 'idle';
  protected poseFade = 6;
  protected shot: Playing | null = null;
  protected bones: Record<string, THREE.Object3D> = {};
  protected meshes: THREE.Mesh[] = [];
  protected t = Math.random() * 10;
  /** 0 になるたびに、まばたきをする。2匹がそろわないように、始まりをずらす */
  protected blinkT = 1 + Math.random() * 3;
  protected blink = 0;
  protected ear: Record<'L' | 'R', { p: Spring; r: Spring }>;
  /** 置き直した直後のこま。ゆれや足の位置を引きつがない */
  protected fresh = true;
  private boneList: THREE.Object3D[] = [];
  private clean: { p: THREE.Vector3; q: THREE.Quaternion }[] = [];
  private shown = true;
  private outside = false;

  constructor(
    readonly id: DogId,
    gltf: GLTF,
    earStiff: number,
  ) {
    this.model = gltf.scene.children[0];
    const ex = this.model.userData as { height: number; gait: Gait; contact: Record<string, number> };
    this.height = ex.height;
    this.gait = ex.gait;
    this.contact = ex.contact;
    this.root.name = id;
    this.root.add(this.stand);
    this.stand.add(this.model);
    this.model.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        this.bones[o.name] = o;
        this.boneList.push(o);
        this.clean.push({ p: o.position.clone(), q: o.quaternion.clone() });
      }
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      this.meshes.push(m);
      m.frustumCulled = false;
      m.layers.enable(CASTER_LAYER);
    });
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const c of gltf.animations) {
      const a = this.mixer.clipAction(c);
      a.enabled = true;
      a.setEffectiveWeight(0);
      a.play();
      a.paused = true; // 時刻は自分で進める
      this.actions.set(c.name, a);
      this.weights.set(c.name, c.name === this.pose ? 1 : 0);
    }
    const mk = () => ({ p: new Spring(earStiff, 11), r: new Spring(earStiff, 11) });
    this.ear = { L: mk(), R: mk() };
  }

  /** 坂の上の足場。root の高さは、いつでも足もとの地面から測り、地面の高さと傾きはここに足す */
  private stand = new THREE.Group();
  /** 地面の高さ(m)と、体の前・左へ 1m 進んだときの登り(m)。4本足のときだけ、体を坂に合わせて傾ける */
  footing(y: number, ahead = 0, side = 0): void {
    const k = this.fours;
    this.stand.position.y = y;
    this.stand.rotation.set(-Math.atan(ahead) * k, 0, Math.atan(side) * k);
  }
  /** 足もとの地面の高さ(m)。平らな所では 0 */
  get ground(): number {
    return this.stand.position.y;
  }

  /** 目の玉のまん中と向き。めがねをかける所。頭の骨の中の座標 */
  eyeAt(_side: 'L' | 'R'): { head: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion } | null {
    return null;
  }

  /** 4本足になっている割合(0..1)。立っていれば 0 */
  get fours(): number {
    return 0;
  }

  duration(name: string): number {
    return this.actions.get(name)?.getClip().duration ?? 0;
  }

  /** 跳んで宙に浮いている間は true。足は床に残さず、体といっしょに動かす */
  air = false;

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
  /** 見ている点（世界座標）。何も見ていなければ null */
  protected sight(out: THREE.Vector3): THREE.Vector3 | null {
    const l = this.lookAt;
    return l && (l instanceof Dog ? l.headPosition(out) : out.copy(l));
  }
  bone(name: string): THREE.Object3D {
    return this.bones[name];
  }

  update(dt: number): void {
    this.t += dt;
    this.animate(dt, this.advance(dt));
    this.fresh = false;
  }

  protected abstract animate(dt: number, shotW: number): void;

  /** 描く前に、画面の上での大きさ(1m が何画素か)を知らせる。毛の細かさを合わせる */
  fit(_pxPerMeter: number): void {}
  /** 毛の細かさの上限。0 = 層を重ねない */
  setFur(_layers: number): void {}

  /** 1回きりの動きの時刻を進め、その重みを返す */
  private advance(dt: number): number {
    const s = this.shot;
    if (!s) return 0;
    const prev = s.t;
    s.t += dt * s.speed;
    for (const a of s.at ?? []) if (prev < a.t && s.t >= a.t) a.f();
    const fin = 0.1, fout = 0.16;
    const target = s.t < s.dur - fout * s.speed || s.hold ? 1 : Math.max(0, (s.dur - s.t) / (fout * s.speed));
    s.w = target < 1 ? target : Math.min(1, s.w + dt / fin);
    if (s.t >= s.dur && !s.hold) {
      const d = s.done;
      s.done = undefined;
      if (this.shot === s) this.shot = null;
      d?.();
    }
    return s.w;
  }

  /** それぞれの仕草の重みを、目標 want へ rate(1秒あたり)の速さで寄せる */
  protected blend(dt: number, want: (name: string) => number, rate: (name: string) => number): void {
    for (const [n, a] of this.actions) {
      let w = this.weights.get(n)!;
      if (this.shot && n === this.shot.name && n !== this.pose) w = this.shot.w;
      else {
        const r = rate(n);
        w += clamp(want(n) - w, -r * dt, r * dt);
      }
      this.weights.set(n, w);
      a.setEffectiveWeight(w);
      a.enabled = w > 0.0005;
    }
  }

  /** 仕草の時刻を決めて、骨へ書き込む。前のこまに後から足したゆれは、先に取り除く */
  protected sample(phase: (name: string) => number | null): void {
    for (const [n, a] of this.actions) {
      const d = a.getClip().duration, p = phase(n);
      if (p !== null) a.time = p * d;
      else if (this.shot && n === this.shot.name) a.time = Math.min(this.shot.t, d - 1e-3);
      // 終わった仕草は、消えていく間、最後の形のまま止めておく。時刻を変えると、手が一瞬で別の所へ飛ぶ
      else if (n === this.pose) a.time = this.t % d;
    }
    for (let i = 0; i < this.boneList.length; i++) {
      this.boneList[i].position.copy(this.clean[i].p);
      this.boneList[i].quaternion.copy(this.clean[i].q);
    }
    this.mixer.update(0);
    for (let i = 0; i < this.boneList.length; i++) {
      this.clean[i].p.copy(this.boneList[i].position);
      this.clean[i].q.copy(this.boneList[i].quaternion);
    }
  }

  /** まばたき。0=開いている 1=閉じている */
  protected stepBlink(dt: number): number {
    this.blinkT -= dt;
    if (this.blinkT < 0) {
      this.blink = 0.15;
      this.blinkT = Math.random() < 0.18 ? 0.25 : 2 + Math.random() * 3.4;
    }
    this.blink = Math.max(0, this.blink - dt);
    return this.blink > 0 ? Math.sin((this.blink / 0.15) * Math.PI) : 0;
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
      (m as Partial<THREE.SkinnedMesh>).skeleton?.dispose();
    }
    this.root.removeFromParent();
  }
}
