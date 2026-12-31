import { type CatBase, dye, dyed, type Mob, mobOf, modelOf } from './coat';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clamp, damp, lerp, smooth, Spring } from '../core/math';
import { CASTER_LAYER, Dog, type CatId, type Mood, type Pose, type Shot } from './dog';
import { growFur, type Fur } from './fur';
import type { FurTint } from './looks';
import { dogLook, makeHardMaterial } from './materials';

/**
 * すわったままの猫（ティトとアドリアーノ）。犬と同じ窓口（Dog）で使える。
 * 歩かないので、動きの録画は持たず、姿勢・手・しっぽ・耳を毎こま計算して決める。
 */

const D = Math.PI / 180, TAU = Math.PI * 2, { sin, cos, abs, max, min } = Math;
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);
const _v = V(), _w = V(), _u = V(), _k = V(), _o = V(), _t = V(), _q = Q(), _r = Q(), _s = Q(), _e = new THREE.Euler(), _m = new THREE.Matrix4();
/** 向き(y)→前後(x)→左右(z) の順に回す(rad) */
const turn = (q: THREE.Quaternion, y: number, z: number, x: number): THREE.Quaternion => q.setFromEuler(_e.set(x, y, z, 'YXZ'));

interface Extras {
  fur: { max: number; per: number; tuft: number };
  eye: { p: number[]; q: number[]; r: number; open: number; low: number; wide: number };
  /** 前足を下ろしたときの 肩・ひじ・手首 */
  arm: Record<'L' | 'R', number[][]>;
  /** 皮を張る姿勢で、前足を持ち上げてある向き */
  lift: Record<'L' | 'R', number[]>;
}

/** 顔。角度は度、まゆの高さは眼球の半径を 1 とする */
interface Face {
  /** 上まぶた・下まぶたの縁の仰角と、傾き（+で目尻が上がる） */
  up: number;
  down: number;
  slant: number;
  /** 1 で、にっこり閉じた目（⌒） */
  happy: number;
  /** 瞳の幅と高さ（虹彩に対する割合）。幅が小さいほど、縦に細い瞳になる */
  pw: number;
  ph: number;
  gx: number;
  gy: number;
  /** まゆ: 高さ、傾き(+で怒り)、曲がり、左右の差（+で本人の左目を丸く開く） */
  by: number;
  bt: number;
  bc: number;
  odd: number;
  /** 口の開き(度)、口角（+で上がる）、口角の左右の差、口をすぼめる、舌、牙（本人の左、右） */
  jaw: number;
  /** ほほの持ち上がり。目の下側を、毛の生えたほほがおおう */
  cheek: number;
  smile: number;
  smirk: number;
  round: number;
  tongue: number;
  fangL: number;
  fangR: number;
  /** 耳: 前後（+で前）、外へ倒す、開きを外へ回す(度)。lr は左右の差（本人の左だけに足す外への倒れ） */
  ep: number;
  eo: number;
  et: number;
  lr: number;
  /** ひげ: 上げ下げと、前へ出す(度) */
  wu: number;
  wf: number;
}

/** 体の形。角度は度、長さは体の高さを 1 とする。どれも、ふつうにすわった形からのずれ */
interface Body {
  /** 前へ倒す（腰と背）、胸を張る(+で反らす)、左右へ傾ける、ひねる */
  lean: number;
  arch: number;
  roll: number;
  turn: number;
  /** 腰の上下と前後、背の伸び */
  up: number;
  fwd: number;
  long: number;
  /** 首を前へ出す、うなずく、首をかしげる、顔の向き */
  neck: number;
  nod: number;
  tilt: number;
  face: number;
  /** 手先（本人の左 l、右 r）: 床からのずれ、つま先の上げ下げ(+で上げる)、内へ向ける */
  lx: number;
  ly: number;
  lz: number;
  lp: number;
  lw: number;
  rx: number;
  ry: number;
  rz: number;
  rp: number;
  rw: number;
  /** しっぽ: 持ち上げ(度)、ゆれの大きさ(度)、ゆれの速さ(1秒に何回)、先だけの動き(度) */
  tail: number;
  wag: number;
  pace: number;
  tip: number;
}
const REST: Body = { lean: 0, arch: 0, roll: 0, turn: 0, up: 0, fwd: 0, long: 0, neck: 0, nod: 0, tilt: 0, face: 0, lx: 0, ly: 0, lz: 0, lp: 0, lw: 0, rx: 0, ry: 0, rz: 0, rp: 0, rw: 0, tail: 0, wag: 5, pace: 0.35, tip: 10 };
const KEYS = Object.keys(REST) as (keyof Body)[];

const F = (o: Partial<Face>): Face => ({ up: 38, down: -40, slant: 8, happy: 0, pw: 0.48, ph: 0.72, gx: 0, gy: 0.02, by: 0, bt: 0, bc: 0.16, odd: 0, jaw: 0, cheek: 0, smile: 0.35, smirk: 0, round: 0, tongue: 0, fangL: 0, fangR: 0, ep: 0, eo: 0, et: 0, lr: 0, wu: 0, wf: 0, ...o });
const FACES: Record<Mood, Partial<Face>> = {
  normal: {},
  smile: { up: 40, down: -34, by: 0.10, jaw: 2, cheek: 0.45, smile: 0.9, wu: 5 },
  grin: { up: 32, down: -30, slant: 12, bt: 6, jaw: 9, cheek: 0.7, smile: 1, smirk: 0.5, fangL: 1, wu: 8, wf: 8 },
  joy: { happy: 1, by: 0.24, jaw: 19, cheek: 1, smile: 1, tongue: 0.7, fangL: 0.8, fangR: 0.8, eo: 10, wu: 10 },
  surprise: { up: 60, down: -54, slant: 0, pw: 0.80, ph: 0.82, by: 0.34, bt: -8, jaw: 14, smile: -0.4, round: 0.8, ep: -26, eo: 22, wu: 2, wf: 14 },
  sad: { up: 36, down: -42, slant: -18, pw: 0.72, ph: 0.80, gy: -0.26, by: 0.12, bt: -24, bc: 0.02, smile: -1, ep: -14, eo: 46, et: 20, wu: -16 },
  think: { up: 28, down: -34, slant: 6, pw: 0.34, ph: 0.72, gx: 0.2, gy: -0.16, bt: 6, odd: 0.8, smile: -0.1, smirk: 0.3, lr: 22, wu: -3 },
  bold: { up: 24, down: -28, slant: 18, pw: 0.24, ph: 0.76, by: -0.16, bt: 22, bc: 0.04, jaw: 6, cheek: 0.4, smile: 1, smirk: 0.6, fangL: 1, fangR: 0.4, ep: 10, eo: -4, wf: 16, wu: 4 },
  proud: { up: 16, down: -32, slant: 8, pw: 0.40, ph: 0.70, by: 0.12, cheek: 0.5, smile: 0.95, smirk: 0.4, ep: 2, eo: 6, wu: 8, gy: -0.06 },
  worry: { up: 46, down: -44, slant: -10, pw: 0.66, ph: 0.78, by: 0.14, bt: -20, bc: 0.06, jaw: 3, smile: -0.6, ep: -10, eo: 30, et: 14, wu: -8 },
  sleepy: { up: 4, down: -28, slant: 2, pw: 0.42, gy: -0.10, by: -0.05, smile: 0.2, eo: 10, wu: -6 },
};

interface Look {
  /** 虹彩: 瞳のまわり・まんなか・縁・下側の光 */
  iris: [string, string, string, string];
  face: Partial<Record<Mood | 'all', Partial<Face>>>;
  tint: FurTint;
  earStiff: number;
  /** 動きの速さと大きさ（ティトを 1 とする） */
  tempo: number;
  size: number;
  /** しっぽ: 立てている（raised）か、床に巻いているか */
  raised: boolean;
  /** 席のまんなかから、どれだけ前にすわるか(m) */
  seat: number;
  /** 駒に触れるときの手首の位置(m)。足もとから見て */
  tap: [number, number, number];
  /** そのとき、もう片方の手をつく机のふち(m)。床に残すなら null */
  prop: [number, number, number] | null;
}

const TITO: Look = {
  iris: ['#d8c545', '#5f9e35', '#0f3a18', '#cbea62'],
  earStiff: 190,
  tempo: 1,
  size: 1,
  raised: true,
  seat: 0.10,
  tap: [0.02, 0.205, 0.54],
  prop: [0.07, 0.130, 0.41],
  face: {
    normal: { up: 39, down: -38, slant: 5, odd: 0.35, smirk: 0.6, smile: 0.55 },
  },
  tint: {
    root: [[0.62, 0.42, 0.28], [0.92, 0.82, 0.72]],
    brow: { tint: [0.56, 0.25, 0.10], paint: null, amount: 0.92, at: [0.02, 1.38, 6], size: [0.70, 0.19, 0.30, -0.6] },
    ear: [0.66, 0.24, 0.05],
    line: [0.020, 0.009, 0.006],
    lineWide: 1,
    socket: [0, 0, 0, 0],
    glow: [1, 1, 1],
    mouth: [0.85, 0.72, 0.58],
    rim: [0.35, 0.65],
  },
};
const LOOKS: Record<CatBase, Look> = {
  tito: TITO,
  adriano: {
    iris: ['#ffd76a', '#dd9420', '#6e3a08', '#ffe08a'],
    earStiff: 260,
    tempo: 0.55,
    size: 0.55,
    raised: false,
    seat: 0,
    tap: [0.03, 0.70, 0.80],
    prop: null,
    face: {
      all: { up: 14, down: -30, slant: 2, pw: 0.42, ph: 0.68, by: 0, bt: 4, bc: 0.24, smile: 0.1 },
      smile: { up: 18, down: -24, smile: 0.8, jaw: 0, by: 0.10, cheek: 0.5 },
      grin: { up: 16, down: -20, jaw: 7, smile: 0.9, smirk: 0.2, fangL: 0.7, fangR: 0.7, cheek: 0.6 },
      joy: { happy: 1, jaw: 14, smile: 1, by: 0.2, cheek: 1 },
      surprise: { up: 52, down: -46, pw: 0.74, ph: 0.8, by: 0.40, bt: -6, jaw: 11, smile: -0.3 },
      sad: { up: 20, down: -36, slant: -14, by: 0.06, bt: -20, smile: -0.9 },
      think: { up: 12, down: -28, pw: 0.26, bt: 8, odd: 0.7, smile: -0.2 },
      bold: { up: 30, down: -28, slant: 12, pw: 0.20, bt: 18, jaw: 3, smile: 0.5, by: -0.10 },
      proud: { up: 9, down: -26, by: 0.08, smile: 0.6 },
      worry: { up: 34, down: -38, slant: -8, by: 0.16, bt: -16, smile: -0.5 },
      sleepy: { up: 2, down: -24, by: -0.04 },
    },
    tint: {
      ...TITO.tint,
      root: [[0.56, 0.54, 0.60], [0.86, 0.82, 0.83]],
      brow: { tint: [1, 1, 1], paint: [0.70, 0.78, 0.92], amount: 0.94, at: [0.10, 1.24, -3], size: [1.32, 0.44, 0.34, -0.9] },
      ear: [0.22, 0.25, 0.32],
      line: [0.012, 0.013, 0.018],
      glow: [1.12, 1.14, 1.30],
      rim: [0.05, 0.45],
    },
  },
};

const EYE_VERT = /* glsl */ `
attribute float _side;
uniform mat3 uQ[2]; uniform vec3 uC[2]; uniform vec2 uGaze[2]; uniform vec3 uSun; uniform float uR, uView;
varying vec3 vD, vE, vG; varying vec2 vL; varying float vS;
void main() {
  int i = int( _side + 0.5 );
  vS = _side;
  vD = normal;
  mat4 inv = inverse( modelViewMatrix );
  vec3 eye = transpose( uQ[ i ] ) * ( ( inv * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz - uC[ i ] );
  vE = eye - normal * uR;
  eye = normalize( eye );
  vec3 g = normalize( vec3( uGaze[ i ], 1.0 ) );
  vG = normalize( mix( g, normalize( vec3( eye.x, mix( g.y, eye.y, 0.3 ), max( eye.z, 0.0 ) + 0.001 ) ), uView * smoothstep( -0.45, 0.25, eye.z ) ) );
  vL = ( transpose( uQ[ i ] ) * ( inv * vec4( uSun, 0.0 ) ).xyz ).xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;
const EYE_FRAG = /* glsl */ `
uniform vec2 uPupil, uLid[2]; uniform float uSize, uRim;
uniform vec3 uNear, uIris, uDark, uGlow, uLight;
varying vec3 vD, vE, vG; varying vec2 vL; varying float vS;
float aa( float d, float w ) { return 1.0 - smoothstep( -w, w, d ); }
void main() {
  vec3 d = normalize( vD ), e = normalize( vE ), g = normalize( vG );
  vec3 rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), g ) ), up = cross( g, rt );
  vec2 s = vec2( dot( d, rt ), dot( d, up ) ) / uSize, ev = vec2( dot( e, rt ), dot( e, up ) );
  float front = step( 0.0, dot( d, g ) ), rs = length( s ), px = max( fwidth( rs ), 0.004 ) * 1.1;
  // 白目はほとんど見えない。目頭と目尻にだけ、うすくのぞく
  vec3 c = mix( vec3( 0.42, 0.33, 0.28 ), vec3( 0.86, 0.84, 0.76 ), smoothstep( uRim - 0.10, uRim + 0.25, d.z ) );
  c *= 1.0 - 0.45 * ( 1.0 - smoothstep( 0.98, 1.25, rs ) );
  // 虹彩: 角膜の奥にあるので、見る向きで少しずれる。瞳のまわりは金、外は深い色。光の入った反対側の底が、あかるく透ける
  vec2 q = s - ev * ( 0.26 * ( 1.0 - smoothstep( 0.6, 1.0, rs ) ) );
  float r = length( q ), an = atan( q.y, q.x );
  float ray = sin( an * 41.0 + sin( an * 13.0 ) * 1.7 ) * 0.5 + sin( an * 67.0 + 1.3 + r * 3.0 ) * 0.35;
  vec2 l2 = normalize( vec2( vL.x, max( vL.y, 0.35 ) * 1.25 ) + vec2( 0.0001 ) );
  vec3 ir = mix( uNear, uIris, smoothstep( 0.34, 0.78, r + ray * 0.07 ) );
  ir = mix( ir, uDark, smoothstep( 0.66, 1.0, r + ray * 0.04 ) * 0.92 );
  ir *= 1.0 + 0.16 * ray;
  ir *= mix( 1.05, 0.34, smoothstep( -0.35, 0.80, q.y ) );
  ir = mix( ir, uGlow, smoothstep( 0.20, 0.85, dot( q, - normalize( vec2( l2.x * 0.7, l2.y ) ) ) ) * ( 1.0 - smoothstep( 0.74, 0.98, r ) ) * ( 0.80 + 0.2 * ray ) );
  c = mix( c, ir, aa( rs - 1.0, px ) * front );
  // 瞳: 左右2つの弧で囲む。細いときは両端のとがった縦長、開くと丸
  float R = ( uPupil.x * uPupil.x + uPupil.y * uPupil.y ) / ( 2.0 * uPupil.x );
  float f = mix( length( vec2( abs( q.x ) + R - uPupil.x, q.y ) ) - R, ( length( q / uPupil ) - 1.0 ) * uPupil.x, smoothstep( 0.32, 0.50, uPupil.x ) );
  c = mix( c, vec3( 0.010, 0.008, 0.008 ), aa( f, max( fwidth( f ), 0.012 ) * 1.2 ) * front );
  // まぶたの落ち影
  vec2 ld = vS > 0.5 ? uLid[ 1 ] : uLid[ 0 ];
  float cr = cos( -ld.y ), sr = sin( -ld.y );
  float el = atan( d.x * sr + d.y * cr, max( d.z, 1e-3 ) );
  c *= mix( vec3( 1.0 ), vec3( 0.42, 0.36, 0.36 ), smoothstep( ld.x - 0.40, ld.x - 0.02, el ) * 0.85 );
  c *= uLight;
  // うるおい: 空の明るさが、上のほうにうっすら映る
  c += vec3( 0.10, 0.15, 0.20 ) * smoothstep( -0.15, 0.95, dot( s, l2 ) ) * ( 1.0 - smoothstep( 0.80, 1.05, rs ) ) * front;
  // 瞳の光: 太陽の側に大きくひとつ、反対側に小さくひとつ
  // 目を細めても光が消えないよう、上まぶたの下に収める
  vec2 h = s - ev * 0.10, k1 = h - vec2( l2.x * 0.44, min( l2.y * 0.44, ( sin( ld.x ) - g.y ) / uSize - 0.27 ) ), k2 = h - l2 * vec2( -0.60, 0.50 );
  c = mix( c, vec3( 1.0 ), aa( length( k1 ) - 0.185, px * 0.8 + 0.05 ) * 0.96 );
  c = mix( c, vec3( 1.0 ), aa( length( k2 ) - 0.080, px * 0.8 + 0.04 ) * 0.62 );
  gl_FragColor = vec4( c, 1.0 );
  #include <colorspace_fragment>
}`;

/** 前足1本 */
interface Arm {
  a: THREE.Object3D;
  b: THREE.Object3D;
  end: THREE.Object3D;
  side: 1 | -1;
  /** 下ろした形での、肩→ひじ、ひじ→手首と、床に着いた手首の位置 */
  d1: THREE.Vector3;
  d2: THREE.Vector3;
  l1: number;
  l2: number;
  rest: THREE.Vector3;
  /** 皮を張る姿勢 → 下ろした形 */
  down: THREE.Quaternion;
}

/** 1回きりの動きの長さ(秒) */
const LONG: Partial<Record<string, number>> = { sit_move: 1.05, sit_surprise: 1.1, surprise: 1.1, cheer: 1.25, wave: 1.7 };

/** 街のねこの、毛の染め分け。まゆの色や耳の内側も、毛に合わせる */
function recolor(t: FurTint, m: Mob): FurTint {
  const gray = (c: [number, number, number]): [number, number, number] => {
    const y = 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2];
    return [y, y, y];
  };
  const ear = dye(m, 0.55, 0.45, 0.38).map((v) => v ** 2.2 * 1.2 + 0.03) as [number, number, number];
  return { ...t, root: [gray(t.root[0]), gray(t.root[1])], ear, brow: { ...t.brow, tint: gray(t.brow.tint), paint: t.brow.paint && (dye(m, 0.95, 0.95, 0.95).map((v) => v ** 2.2) as [number, number, number]) } };
}

export class Cat extends Dog {
  readonly fur: Fur;
  private taste: Look;
  private faces: Record<Mood, Face>;
  private face: Face;
  private body: Body = { ...REST };
  private goal: Body = { ...REST };
  private act: Body = { ...REST };
  private arms: Arm[];
  private eye: THREE.ShaderMaterial;
  private eyeQ = [Q(), Q()];
  private aimQ = [Q(), Q()];
  private eyeP = [V(), V()];
  private eyeR: number;
  private rest: Record<string, THREE.Vector3> = {};
  private at = { chest: { p: V(), q: Q() }, neck: { p: V(), q: Q() }, head: { p: V(), q: Q() } };
  private look = { yaw: 0, pitch: 0 };
  private tail: THREE.Object3D[] = [];
  private tailX: Spring[] = [];
  private tailZ: Spring[] = [];
  private whisk = { L: new Spring(300, 9), R: new Spring(300, 9) };
  private puff = 0;
  private limit = -1;
  private px = 0;
  private flick = { t: 2, tail: 1.5, ear: 1, side: 1 as 1 | -1 };
  /** ふとした仕草（かしげる・手でとんとん） */
  private whim = { name: '', t: 0, next: 3 };
  private slow = 0;
  private blinkAt = 0;
  /** 眠っている度合い。0=起きている 1=石像 */
  private sleep = 0;
  private wake = 9;
  /** 目を閉じ、石像のように止まる。false にすると、ゆっくり目を開けて息を吸う */
  asleep = false;

  constructor(id: CatId, gltf: GLTF) {
    const own = LOOKS[modelOf(id) as CatBase], mob = mobOf(id);
    super(id, gltf, own.earStiff);
    this.model.position.z = own.seat;
    const x = this.model.userData as Extras, B = this.bones, sp = (this.taste = mob ? { ...own, tint: recolor(own.tint, mob) } : own);
    this.faces = Object.fromEntries((Object.keys(FACES) as Mood[]).map((m) => [m, F({ ...FACES[m], ...sp.face.all, ...sp.face[m] })])) as Record<Mood, Face>;
    this.face = { ...this.faces.normal };
    const mesh = (n: string) => this.meshes.find((m) => m.name === n)!;
    const skin = mesh('body') as THREE.SkinnedMesh, sm = skin.material as THREE.MeshStandardMaterial;
    if (sm.map && mob) {
      const was = sm.map, im = was.image as ImageBitmap, t = new THREE.CanvasTexture(dyed(mob, im, im.width, im.height));
      Object.assign(t, { flipY: was.flipY, colorSpace: was.colorSpace, wrapS: was.wrapS, wrapT: was.wrapT, channel: was.channel });
      sm.map = t;
      was.dispose();
    }
    if (sm.map) sm.map.anisotropy = 4;
    const home = (b: THREE.Object3D): THREE.Vector3 => {
      const p = V();
      for (let o: THREE.Object3D | null = b; o && o !== this.model; o = o.parent) p.add(o.position);
      return p;
    };
    this.eyeR = x.eye.r;
    const head = home(B.head), p = V().fromArray(x.eye.p), q = Q().fromArray(x.eye.q);
    this.fur = growFur(skin, {
      map: sm.map, tufts: sm.aoMap!, tuft: x.fur.tuft, sunVis: this.sunVis, max: x.fur.max, per: x.fur.per,
      ear: { base: home(B.ear1_L), fold: home(B.ear2_L) }, mouth: home(B.lip_L),
      eye: { p: p.clone().add(head), q, r: x.eye.r, open: x.eye.open, low: x.eye.low, wide: x.eye.wide },
      lids: (['lidU_L', 'lidD_L', 'lidU_R', 'lidD_R'] as const).map((n) => skin.skeleton.bones.indexOf(B[n] as THREE.Bone)) as [number, number, number, number],
      chin: head.y - 0.03 * this.height, tint: sp.tint,
    });
    sm.dispose();
    const hard = mesh('accessory');
    (hard.material as THREE.Material).dispose();
    hard.material = makeHardMaterial(this.sunVis);
    // ---- 目玉: 左右をひとつのメッシュで描く
    [1, -1].forEach((s, i) => {
      this.eyeP[i].set(p.x * s, p.y, p.z);
      this.eyeQ[i].set(q.x, q.y * s, q.z * s, q.w);
      this.aimQ[i].slerp(this.eyeQ[i], 0.86).invert();        // 目玉は少し外を向いている。視線は、内へ戻した向きを正面とする
    });
    const col = (c: string) => ({ value: new THREE.Color(c) }), m3 = (a: THREE.Quaternion) => new THREE.Matrix3().setFromMatrix4(_m.makeRotationFromQuaternion(a));
    this.eye = new THREE.ShaderMaterial({
      vertexShader: EYE_VERT, fragmentShader: EYE_FRAG,
      uniforms: {
        uQ: { value: this.eyeQ.map(m3) }, uC: { value: this.eyeP }, uGaze: { value: [new THREE.Vector2(), new THREE.Vector2()] }, uSun: dogLook.sunView, uR: { value: x.eye.r }, uView: { value: 0 },
        uPupil: { value: new THREE.Vector2(0.5, 0.7) }, uLid: { value: [new THREE.Vector2(0.7, 0), new THREE.Vector2(0.7, 0)] }, uSize: { value: sin((x.eye.open + x.eye.wide) * D) * 1.02 }, uRim: { value: cos(x.eye.open * D) },
        uNear: col(sp.iris[0]), uIris: col(sp.iris[1]), uDark: col(sp.iris[2]), uGlow: col(sp.iris[3]), uLight: { value: new THREE.Color(1, 1, 1) },
      },
    });
    const eyes = mesh('eyes');
    (eyes.material as THREE.Material).dispose();
    eyes.material = this.eye;
    eyes.layers.disable(CASTER_LAYER);
    // ---- 前足
    this.arms = (['L', 'R'] as const).map((n, i) => {
      const [s, e, w] = x.arm[n].map((v) => V().fromArray(v)), d1 = e.clone().sub(s), d2 = w.clone().sub(e);
      return { a: B[`arm1_${n}`], b: B[`arm2_${n}`], end: B[`hand_${n}`], side: i ? -1 : 1, d1, d2, l1: d1.length(), l2: d2.length(), rest: w, down: Q().fromArray(x.lift[n]).invert() };
    });
    for (let i = 1; B[`tail${i}`]; i++) {
      this.tail.push(B[`tail${i}`]);
      this.tailX.push(new Spring(70 - i * 4, 7));
      this.tailZ.push(new Spring(70 - i * 4, 7));
    }
    for (const n of ['hips', 'spine', 'chest', 'neck', 'tongue', 'lip_L', 'lip_R', 'lipj_L', 'lipj_R', 'pad_L', 'pad_R', 'brow_L', 'brow_R', 'cheek_L', 'cheek_R', 'whisk_L', 'whisk_R', 'tail1']) this.rest[n] = B[n].position.clone();
    this.setFur(16);
  }

  override duration(name: string): number {
    return LONG[name] ?? 0;
  }
  override hold(name: Shot, t: number): void {
    if (this.duration(name === 'wave1' ? 'wave' : name)) super.hold(name, t);
  }
  override setFur(n: number): void {
    if (n === this.limit) return;
    this.limit = n;
    this.applyFur();
  }
  override fit(px: number): void {
    if (abs(px - this.px) < 2) return;
    this.px = px;
    this.applyFur();
  }
  /** 毛の長さ。1 が作ったときの長さ */
  setFluff(k: number): void {
    this.fur.setLength(k);
  }
  private applyFur(): void {
    const need = this.px > 0 ? Math.ceil((0.035 * this.height * this.px + 3) / 4) * 4 : 99, n = min(this.limit, max(4, need));
    if (n !== this.fur.layers) this.fur.setLayers(n);
  }

  protected animate(dt: number, shotW: number): void {
    this.root.rotation.y = this.yaw;
    this.sample(() => null);
    const was = this.sleep;
    this.sleep += clamp((this.asleep ? 1 : 0) - this.sleep, -dt / 1.9, dt / 1.2);
    if (this.fresh) this.sleep = this.asleep ? 1 : 0;
    if (was > 0.98 && !this.asleep) this.wake = 0;
    this.wake += dt;
    this.whims(dt);
    this.posture(dt, shotW);
    this.torso();
    this.aim(dt);
    this.limbs();
    this.trail(dt);
    this.updateFace(dt);
    this.stone();
  }

  /** 眠っている間は、毛の青みを少し消して、石のように見せる */
  private stone(): void {
    const s = this.sleep;
    for (const m of [this.fur.mesh, this.fur.shells]) (m.material as THREE.MeshLambertMaterial).color.setRGB(1 + 0.10 * s, 1 + 0.01 * s, 1 - 0.15 * s);
  }

  // ---------------------------------------------------------------- 体の形

  /** くり返しの姿勢。o へ書く */
  private poseBody(p: Pose, o: Body): void {
    Object.assign(o, REST);
    const t = this.t * this.taste.tempo, k = this.taste.size, u = TAU * t;
    o.nod = 1.2 * k * sin(u * 0.31 - 0.6);
    o.tilt = 1.6 * k * sin(u * 0.17);
    o.roll = 0.8 * k * sin(u * 0.23);
    o.wag = 5 * k;
    switch (p) {
      case 'talk': {
        // 片手をひょいと上げて、言葉に合わせて動かす
        const a = 0.5 + 0.5 * sin(u * 0.55), b = sin(u * 1.1 + 0.4);
        o.lean = 3 + 1.5 * sin(u * 0.55);
        o.nod += 3 * sin(u * 1.1);
        o.tilt += 5 * sin(u * 0.55 + 0.5);
        o.lx = 0.02 + 0.03 * a;
        o.ly = 0.20 + 0.05 * b;
        o.lz = 0.09 + 0.03 * a;
        o.lp = 38 + 16 * b;
        o.lw = 10;
        o.wag = 9 * k;
        o.pace = 0.6;
        break;
      }
      case 'think':
      case 'sit_think':
        o.lean = 9;
        o.neck = 14;
        o.nod += 6;
        o.tilt += 7;
        o.wag = 2 * k;
        o.tip = 22;
        o.pace = 0.8;
        break;
      case 'sit_happy':
        o.arch = 4;
        o.up = 0.008 * abs(sin(u * 1.3));
        o.nod -= 4;
        o.tilt += 6 * sin(u * 1.3);
        o.wag = 13 * k;
        o.pace = 1.1;
        break;
      case 'sad':
      case 'sit_sad':
        o.lean = 7;
        o.arch = -8;
        o.neck = 16;
        o.nod += 12;
        o.up = -0.006;
        o.tail = -16;
        o.wag = 1.5;
        o.tip = 3;
        break;
      case 'ready':
      case 'sit_bold':
        o.arch = 9;
        o.long = 0.012;
        o.neck = -5;
        o.nod += 3;
        o.tilt += 4;
        o.wag = 9 * k;
        o.tip = 18;
        o.pace = 0.7;
        break;
      case 'wave':
        this.beckon(o, t * 1.18);
        break;
      default:
        break;
    }
  }

  /** 招き猫のように、右手を上げておいでおいでをする。t: 手を1回ふるのを 1 とする */
  private beckon(o: Body, t: number): void {
    const b = 0.5 - 0.5 * cos(TAU * t);
    o.rx = -0.085;
    o.ry = 0.545 - 0.02 * b;
    o.rz = 0.045 + 0.02 * b;
    o.rp = 96 - 58 * b;
    o.rw = -6;
    o.roll = 3;
    o.tilt = -5 + 3 * b;
    o.wag = 10 * this.taste.size;
    o.pace = 0.9;
  }

  /** 1回きりの動き。t は始まってからの秒数。o へ、体の形を書く */
  private shotBody(name: string, t: number, o: Body): void {
    this.poseBody(this.pose.startsWith('sit') ? 'sit_idle' : 'idle', o);
    if (name === 'sit_move') {
      // 肩をすぼめて手を引く → 机のふちに片手をついて体を伸ばし、もう片手で駒をちょんと押す → もどる
      const { tap, prop, raised } = this.taste, h = this.height, c = this.contact.sit_move, s = raised ? 1 : 0.55, [L, R] = this.arms;
      const wind = smooth(0, 0.10, t) * (1 - smooth(0.10, 0.24, t)), push = smooth(c - 0.09, c, t) * (1 - smooth(c + 0.12, c + 0.26, t));
      const rise = smooth(0.05, c - 0.14, t) * (1 - smooth(c + 0.34, 1.02, t)), out = smooth(0.15, c - 0.03, t) * (1 - smooth(c + 0.16, 0.88, t));      // 手は先に持ち上げて、机のふちにぶつけない
      o.lean = -5 * wind + 44 * s * out;
      o.arch = -4 * wind + 6 * out;
      o.up = -0.02 * wind + 0.075 * s * out;
      o.fwd = 0.12 * s * out;
      o.long = 0.06 * s * out;
      o.turn = 8 * out;
      o.neck = -16 * out;
      o.nod = 4 * wind - 10 * out;
      o.tilt = 8 * out;
      o.rx = ((-tap[0] - R.rest.x) / h) * out;
      o.ry = 0.10 * wind + ((tap[1] - R.rest.y) / h + 0.09 * (1 - push)) * rise;
      o.rz = -0.03 * wind + ((tap[2] - R.rest.z) / h) * out + 0.03 * push;
      o.rp = 26 * wind + 30 * rise * (1 - 1.5 * push);
      if (prop) {
        const k = smooth(0.06, c - 0.16, t) * (1 - smooth(c + 0.24, 0.94, t)), up = sin(Math.PI * k);
        o.lx = ((prop[0] - L.rest.x) / h) * k;
        o.ly = ((prop[1] - L.rest.y) / h) * smooth(0, 0.7, k) + 0.07 * up;
        o.lz = ((prop[2] - L.rest.z) / h) * k;
        o.lp = 24 * up;
      }
      o.wag = 5 * this.taste.size;
      o.tip = 24 * this.taste.size;
    } else if (name === 'sit_surprise' || name === 'surprise') {
      // 体じゅうの毛を逆立てて、その場で跳び上がる
      const j = t < 0.40 ? sin((Math.PI * t) / 0.40) : 0, k = smooth(0, 0.07, t) * (1 - smooth(0.70, 1.1, t)), s = this.taste.raised ? 1 : 0.35;
      o.up = 0.12 * j * s;
      o.lean = -11 * k;
      o.arch = 8 * k;
      o.neck = -8 * k;
      o.nod = -4 * k;
      o.lx = 0.05 * k;
      o.rx = -0.05 * k;
      o.ly = 0.12 * j * s + 0.02 * k;
      o.ry = 0.12 * j * s + 0.02 * k;
      o.lz = o.rz = 0.03 * k;
      o.lp = o.rp = 30 * j;
      o.tail = 34 * k;
      o.wag = 2;
      o.tip = 0;
    } else if (name === 'cheer') {
      // 後ろ足で立ち上がり、両手を上げる
      const k = smooth(0.06, 0.28, t) * (1 - smooth(0.86, 1.2, t)), w = smooth(0, 0.10, t) * (1 - smooth(0.10, 0.22, t)), b = sin(TAU * t * 3.2) * k, s = this.taste.raised ? 1 : 0.5;
      o.up = -0.02 * w + (0.045 + 0.018 * b) * k * s;
      o.lean = 8 * w - 13 * k * s;
      o.arch = 8 * k;
      o.long = 0.02 * k;
      o.nod = -7 * k;
      o.tilt = 6 * b;
      o.lx = this.taste.raised ? 0.10 * k : 0;
      o.rx = -0.10 * k * s - 0.03 * (1 - s) * k;
      o.ly = this.taste.raised ? (0.50 + 0.03 * b) * k : 0;
      o.ry = (0.50 - 0.03 * b) * k * max(s, 0.8);
      o.rz = 0.05 * k;
      o.lz = this.taste.raised ? o.rz : 0;
      o.lp = this.taste.raised ? 95 * k : 0;
      o.rp = 95 * k * max(s, 0.8);
      o.tail = 14 * k;
      o.wag = 16 * this.taste.size;
      o.pace = 1.6;
    } else if (name === 'wave') this.beckon(o, clamp((t - 0.22) / 0.58, 0, 2));
  }

  /** ふとした仕草: 首をかしげる・手でとんとん・耳をぴくり。ひまなときだけ */
  private whims(dt: number): void {
    const w = this.whim, free = !this.shot && (this.pose === 'idle' || this.pose === 'sit_idle') && !this.asleep;
    if (w.name) {
      w.t += dt;
      if (w.t > (w.name === 'pat' ? 1.1 : 1.7) || !free) w.name = '';
    } else if (free && (w.next -= dt) < 0) {
      w.name = Math.random() < 0.5 * this.taste.size ? 'pat' : 'tilt';
      w.t = 0;
      w.next = (2.6 + 4 * Math.random()) / this.taste.tempo;
      this.flick.side = Math.random() < 0.5 ? 1 : -1;
    }
  }

  private posture(dt: number, shotW: number): void {
    const g = this.goal, b = this.body, s = this.shot, w = this.whim;
    this.poseBody(this.pose, g);
    if (w.name === 'tilt') g.tilt += 13 * this.flick.side * smooth(0, 0.25, w.t) * (1 - smooth(1.1, 1.7, w.t));
    if (w.name === 'pat') {
      const k = smooth(0, 0.15, w.t) * (1 - smooth(0.85, 1.1, w.t));
      g.ly += k * (0.030 + 0.030 * cos(TAU * w.t * 2.8));
      g.lz += 0.03 * k;
      g.lp += k * (8 + 16 * cos(TAU * w.t * 2.8));
      g.nod += 3 * k;
    }
    const e = this.fresh ? 1 : damp(min(this.poseFade * 2.2, 1e3), dt);
    for (const k of KEYS) b[k] += (g[k] - b[k]) * e;
    const a = this.act;
    if (s && shotW > 0) {
      this.shotBody(s.name, s.t, a);
      for (const k of KEYS) a[k] = lerp(b[k], a[k], shotW);
    } else Object.assign(a, b);
    // 眠っている間は、石像の形で止まる
    if (this.sleep > 0) for (const k of KEYS) a[k] *= 1 - this.sleep;
    // 目がさめたら、ひとつ大きく息を吸って、胸を起こす
    const yawn = this.wake < 3.4 ? smooth(0.5, 1.5, this.wake) * (1 - smooth(1.9, 3.4, this.wake)) : 0;
    a.arch += 5 * yawn;
    a.long += 0.012 * yawn;
    a.nod -= 3 * yawn;
    const puff = s && (s.name === 'surprise' || s.name === 'sit_surprise') ? shotW * smooth(0.02, 0.09, s.t) * (1 - smooth(0.75, 1.1, s.t)) : 0;
    if (puff !== this.puff) {
      this.fur.setLength(1 + 0.55 * (this.puff = puff));
      this.fur.uniforms.uComb.value = 1 - 0.68 * puff;
    }
  }

  /** 胴: 腰から胸まで */
  private torso(): void {
    const B = this.bones, a = this.act, h = this.height, k = 1 - this.sleep, R = this.rest;
    const br = sin(this.t * TAU * 0.33 * lerp(1, this.taste.tempo, 0.7)) * k + (this.wake < 3.4 ? 2.2 * sin(Math.PI * smooth(0.5, 3.4, this.wake)) : 0);
    B.hips.position.copy(R.hips).add(_v.set(0, a.up, a.fwd).multiplyScalar(h));
    turn(B.hips.quaternion, a.turn * 0.3 * D, a.roll * 0.4 * D, a.lean * 0.42 * D);
    turn(B.spine.quaternion, a.turn * 0.3 * D, a.roll * 0.3 * D, (a.lean * 0.36 - a.arch * 0.3) * D);
    turn(B.chest.quaternion, a.turn * 0.4 * D, a.roll * 0.3 * D, (a.lean * 0.22 - a.arch * 0.7) * D);
    B.chest.position.copy(R.chest).add(_v.set(0, a.long * 0.5 + 0.0016 * br, 0.0014 * br).multiplyScalar(h));
    B.neck.position.copy(R.neck).add(_v.set(0, a.long * 0.5, 0).multiplyScalar(h));
    // 息づかい: おなかだけをふくらませる
    B.spine.scale.set(1 + 0.014 * br, 1, 1 + 0.018 * br);
    B.chest.scale.set(1 / B.spine.scale.x, 1, 1 / B.spine.scale.z);
  }

  /** root から見た、骨の位置と向き */
  private frame(b: THREE.Object3D, out: { p: THREE.Vector3; q: THREE.Quaternion }): void {
    out.p.set(0, 0, 0);
    out.q.identity();
    for (let o: THREE.Object3D | null = b; o && o !== this.model; o = o.parent) {
      out.p.applyQuaternion(o.quaternion).add(o.position);
      out.q.premultiply(o.quaternion);
    }
  }

  /** 首と頭を、見たいものへ向ける */
  private aim(dt: number): void {
    const A = this.at, B = this.bones, h = this.height, a = this.act;
    this.frame(B.chest, A.chest);
    let ty = 0, tp = 0;
    if (this.lookAt && this.lookWeight > 0 && this.sleep < 0.5) {
      this.toCat(this.sight(_v)!).sub(_w.copy(B.neck.position).applyQuaternion(A.chest.q).add(A.chest.p));
      const yaw = Math.atan2(_v.x, _v.z), d = Math.hypot(_v.x, _v.z), on = abs(yaw) > 2.4 ? 0 : this.lookWeight;
      ty = clamp(yaw, -1.05, 1.05) * on;
      tp = clamp(-Math.atan2(_v.y - 0.22 * h, d), -0.6, 0.6) * on;
    }
    const e = this.fresh ? 1 : damp(7 * lerp(1, this.taste.tempo, 0.8), dt);
    this.look.yaw += (ty - this.look.yaw) * e;
    this.look.pitch += (tp - this.look.pitch) * e;
    const { yaw, pitch } = this.look;
    // 頭の向きは、体の傾きによらず、床に対して決める。体が前へ倒れても、顔は前を見つづける
    turn(_s, a.turn * D * 0.5 + yaw * 0.40, a.tilt * 0.25 * D, a.neck * D + a.lean * 0.45 * D + pitch * 0.35);
    A.neck.q.copy(_s);
    B.neck.quaternion.copy(_q.copy(A.chest.q).invert()).multiply(A.neck.q);
    A.neck.p.copy(B.neck.position).applyQuaternion(A.chest.q).add(A.chest.p);
    turn(_s, a.face * D + yaw, a.tilt * D, (a.nod + a.neck * 0.5) * D + pitch);
    A.head.q.copy(_s);
    B.head.quaternion.copy(_q.copy(A.neck.q).invert()).multiply(A.head.q);
    A.head.p.copy(B.head.position).applyQuaternion(A.neck.q).add(A.neck.p);
  }

  /** 世界の点を、猫の座標へ（その場で書きかえる） */
  private toCat(p: THREE.Vector3): THREE.Vector3 {
    const r = this.root.position, s = sin(this.yaw), c = cos(this.yaw), x = p.x - r.x, z = p.z - r.z;
    return p.set(x * c - z * s, p.y - r.y - this.ground, x * s + z * c - this.taste.seat);
  }

  /** 手先を決めた所へ置き、ひじの曲がりを解く。何もしていない手は、床から動かない */
  private limbs(): void {
    const a = this.act, h = this.height, C = this.at.chest;
    this.arms.forEach((L, i) => {
      const l = i === 0;
      _t.set(l ? a.lx : a.rx, l ? a.ly : a.ry, l ? a.lz : a.rz).multiplyScalar(h).add(L.rest);
      const up = clamp((_t.y - L.rest.y) / (0.35 * h), 0, 1);
      _o.copy(L.a.position).applyQuaternion(C.q).add(C.p);
      // 手が届く所まで
      const full = L.l1 + L.l2;
      _u.subVectors(_t, _o);
      const far = max(_u.length(), 1e-6), d = min(far, full * 1.10);
      _u.divideScalar(far);
      if (d < far) _t.copy(_o).addScaledVector(_u, d);
      if (d >= full * 0.9995) _k.copy(_o).addScaledVector(_u, (d * L.l1) / full);
      else {
        const e = max(d, abs(L.l1 - L.l2) + 1e-4), x = clamp((L.l1 * L.l1 + e * e - L.l2 * L.l2) / (2 * L.l1 * e), -1, 1);
        _v.set(L.side * lerp(0.15, 0.8, up), -0.9 * up, lerp(-1, -0.15, up));       // 床の手はひじが後ろ、上げた手はひじが下
        _v.addScaledVector(_u, -_v.dot(_u)).normalize();
        _k.copy(_o).addScaledVector(_u, L.l1 * x).addScaledVector(_v, L.l1 * Math.sqrt(1 - x * x));
      }
      // 下ろした形から、いちばん小さく回して合わせる
      _v.subVectors(_k, _o);
      _q.setFromUnitVectors(_w.copy(L.d1).normalize(), _u.copy(_v).normalize()).multiply(L.down);
      L.a.quaternion.copy(_r.copy(C.q).invert()).multiply(_q);
      L.b.position.copy(_v).applyQuaternion(_r.copy(_q).invert());
      _s.setFromUnitVectors(_w.copy(L.d2).normalize(), _u.subVectors(_t, _k).normalize()).multiply(L.down);
      L.b.quaternion.copy(_r).multiply(_s);
      L.end.position.subVectors(_t, _k).applyQuaternion(_r.copy(_s).invert());
      turn(_q, (l ? a.lw : -a.rw) * D * -L.side, 0, -(l ? a.lp : a.rp) * D).multiply(L.down);
      L.end.quaternion.copy(_r).multiply(_q);
    });
  }

  /** しっぽ・耳・ひげ。動きの後からついてくる部分 */
  private trail(dt: number): void {
    const B = this.bones, a = this.act, k = 1 - this.sleep, f = this.flick, T = this.t * TAU, raised = this.taste.raised, n = this.tail.length;
    // しっぽ: 付け根から先へ伝わる波。ときどき先だけをぴっと振る
    if ((f.tail -= dt) < 0) {
      f.tail = (0.8 + 2.6 * Math.random()) / this.taste.tempo;
      for (let i = n - 3; i < n; i++) this.tailZ[i].v += (Math.random() < 0.5 ? 1 : -1) * a.tip * (raised ? 0.35 : 0.16) * k * (i - n + 4);
    }
    this.tail.forEach((b, i) => {
      const u = i / (n - 1), grow = i < 2 ? 0.15 : 0.35 + 0.65 * u, ph = T * a.pace - u * 3.6;
      const wz = a.wag * grow * sin(ph) + a.tip * 0.35 * u * u * sin(T * a.pace * 1.7 - 1), wx = a.wag * 0.55 * grow * cos(ph * 0.63 + 1);
      const z = this.tailZ[i].step(wz * D * k, dt), x = this.tailX[i].step(wx * D * k, dt);
      if (raised) turn(b.quaternion, 0, z - (i === 2 || i === 3 ? a.tail * 0.4 * D : 0), x);
      else turn(b.quaternion, z * 0.8, 0, i > n - 3 ? -abs(x) - a.tail * 0.2 * D : 0);
    });
    // 付け根は、腰が前へ倒れても、すわっている所に残る
    const R = this.rest;
    _q.copy(B.hips.quaternion).invert();
    B.tail1.quaternion.premultiply(_q);
    B.tail1.position.copy(R.hips).add(R.tail1).add(_v.set(0, max(a.up, 0) * 0.6, a.fwd * 0.6).multiplyScalar(this.height)).sub(B.hips.position).applyQuaternion(_q);
    // 耳: 気分の向き＋ときどきのぴくり
    const m = this.face;
    if ((f.ear -= dt) < 0) {
      f.ear = (1.2 + 3.5 * Math.random()) / this.taste.tempo;
      const e = this.ear[Math.random() < 0.5 ? 'L' : 'R'];
      e.r.v += (4 + 5 * Math.random()) * k * lerp(0.6, 1, this.taste.size);
      e.p.v -= 3 * k;
    }
    for (const s of ['L', 'R'] as const) {
      const g = s === 'L' ? 1 : -1, e = this.ear[s], out = (m.eo + (s === 'L' ? m.lr : 0)) * k;
      const r = e.r.step(out * D, dt), p = e.p.step(m.ep * D * k, dt);
      turn(B[`ear1_${s}`].quaternion, g * m.et * k * D + g * r * 0.55, -g * r * 0.75, p * 0.8);
      turn(B[`ear2_${s}`].quaternion, 0, -g * r * 0.25, p * 0.35);
      // ひげ
      const w = this.whisk[s], x = w.step(m.wu * k + (this.talking ? 4 * sin(this.t * 21) : 0) + 1.5 * sin(this.t * 2.3 + g), dt, a.nod * 0.02);
      turn(B[`whisk_${s}`].quaternion, -g * (m.wf + 14 * m.cheek) * k * D, g * x * D, 0);
    }
    this.fur.uniforms.uSway.value.set(0, -0.10, 0);
  }

  private updateFace(dt: number): void {
    const f = this.face, B = this.bones, h = this.height, wide = this.shot && (this.shot.name === 'surprise' || this.shot.name === 'sit_surprise') && this.shot.t < 0.85;
    const m = this.faces[wide ? 'surprise' : this.mood], e = this.fresh ? 1 : damp(13 * lerp(1, this.taste.tempo, 0.5), dt);
    for (const n of Object.keys(f) as (keyof Face)[]) if (n !== 'jaw' && n !== 'gx' && n !== 'gy') f[n] += (m[n] - f[n]) * e;
    const talk = this.talking ? 3 + 10 * abs(sin(this.t * 13.5) * sin(this.t * 7.3 + 0.6)) : 0;
    f.jaw += (m.jaw * (this.talking ? 0.45 : 1) + talk - f.jaw) * (this.fresh ? 1 : damp(this.talking ? 26 : 12, dt));
    const open = clamp(f.jaw / 7, 0, 1);
    B.jaw.quaternion.setFromAxisAngle(X, f.jaw * D);
    // 舌は、口を開けたときだけ持ち上がる
    B.tongue.position.copy(this.rest.tongue).add(_v.set(0, -0.006 * (1 - open) + 0.008 * f.tongue * open, -0.025 * (1 - open) + 0.022 * f.tongue * open).multiplyScalar(h));
    B.tongue.quaternion.setFromAxisAngle(X, (-6 * open + 4 * f.tongue) * D);
    B.tongue2.quaternion.setFromAxisAngle(X, (-8 * open + 34 * f.tongue * open) * D);
    const bite = smooth(1.5, 6, f.jaw);
    B.fang_L.scale.setScalar(max(0.001, max(f.fangL, 0.85 * bite)));
    B.fang_R.scale.setScalar(max(0.001, max(f.fangR, 0.85 * bite)));
    B.teethD.scale.setScalar(max(0.001, bite));
    // 口角と、ひげの付け根のふくらみ
    for (const s of ['L', 'R'] as const) {
      const g = s === 'L' ? 1 : -1, up = f.smile * (1 + g * 0.5 * f.smirk) + 0, r = f.round, shut = 0.05 * sin(f.jaw * D);
      _v.set(g * (0.010 * max(up, 0) - 0.030 * r), (up > 0 ? 0.020 : 0.016) * up, 0.016 * r - 0.006 * abs(up)).multiplyScalar(h);
      B[`lip_${s}`].position.copy(this.rest[`lip_${s}`]).add(_v);
      B[`whisk_${s}`].position.copy(this.rest[`whisk_${s}`]).addScaledVector(_v, 0.7);         // ひげの根もとも、くちびると一緒に上がる
      B[`lipj_${s}`].position.copy(this.rest[`lipj_${s}`]).add(_v.setY(_v.y + shut * (1 - r) * h));
      B[`pad_${s}`].position.copy(this.rest[`pad_${s}`]).add(_v.set(g * 0.002, 0.004, 0.002).multiplyScalar(h * (max(up, 0) + (s === 'L' ? f.fangL : f.fangR) * 0.9)));
      B[`cheek_${s}`].position.copy(this.rest[`cheek_${s}`]).add(_u.set(-g * 0.03, 0.96, 0.62).multiplyScalar(this.eyeR * f.cheek));
      B[`brow_${s}`].position.copy(this.rest[`brow_${s}`]).add(_v.set(0, 0.016 * f.by * 2, 0).multiplyScalar(h));
    }

    // ---- 視線
    let gx = m.gx, gy = m.gy;
    if (this.gaze) [gx, gy] = this.gaze;
    gx += sin(this.t * 0.7) * sin(this.t * 0.31) * 0.05;
    const H = this.at.head, U = this.fur.uniforms, u = this.eye.uniforms, near = this.lookAt && !this.gaze && this.lookWeight > 0;
    if (near) this.toCat(this.sight(_o)!).sub(H.p).applyQuaternion(_q.copy(H.q).invert());
    const ge = this.fresh ? 1 : damp(16 * lerp(1, this.taste.tempo, 0.6), dt), bl = this.lidShut(dt), sl = this.sleep, brow = this.taste.tint.brow.at;
    u.uView.value += ((near || this.gaze ? 0.12 : 0.30) - u.uView.value) * ge;
    u.uPupil.value.set(f.pw, f.ph);
    const l = 0.8 + 0.2 * this.sunVis.value;
    u.uLight.value.setRGB(l, l, lerp(1, l, 0.6));
    for (const i of [0, 1] as const) {
      const g = i ? -1 : 1, z = u.uGaze.value[i] as THREE.Vector2;
      if (near) _v.copy(_o).sub(this.eyeP[i]).setX(_o.x - this.eyeP[i].x * 0.4);
      else _v.set(gx, gy, 1);
      _v.applyQuaternion(this.aimQ[i]);
      const n = max(_v.z, 0.25 * _v.length());
      z.x += (clamp(_v.x / n, -0.44, 0.44) - z.x) * ge;
      z.y += (clamp(_v.y / n, -0.32, 0.32) - z.y) * ge;
      // まぶた。視線に少しついて動く。にっこり閉じる高さは、まぶたの柄を塗った高さ（tools/cats/coat.py の HAPPY）
      const follow = z.y * 24, odd = f.odd * g, hp = f.happy, slant = (f.slant - odd * 4) * (1 - hp), low = f.slant * 0.55 * (1 - hp);
      let a = lerp(f.up + odd * 7 + follow * (1 - hp), 28, hp), b = lerp(f.down + follow * 0.6, 27, hp);
      a = lerp(a, -21, max(bl * (1 - hp), sl));
      b = lerp(b, -22, max(bl * (1 - hp), sl));
      this.lid(i, B[i ? 'lidU_R' : 'lidU_L'], a, slant);
      this.lid(i, B[i ? 'lidD_R' : 'lidD_L'], b, low);
      (u.uLid.value[i] as THREE.Vector2).set(a * D, slant * D * g);
      (i ? U.uLidR : U.uLidL).value.set(a, slant, b, low).multiplyScalar(D);
      U.uShut.value.setComponent(i, 1 - smooth(5, 42, a - b));
      (i ? U.uBrowR : U.uBrowL).value.set(brow[0], brow[1] + (f.by + odd * 0.16) * (1 - sl), (f.bt + brow[2] - odd * 8) * D, f.bc);
    }
  }

  /** まばたき 0..1。猫は、ときどきゆっくり目を細める */
  private lidShut(dt: number): number {
    if ((this.blinkT -= dt) < 0) {
      this.slow = Math.random() < (this.taste.raised ? 0.16 : 0.6) && this.mood !== 'surprise' ? 1.1 : 0.17;
      this.blinkAt = 0;
      this.blinkT = this.slow + 1.8 + Math.random() * 3.6;
    }
    this.blinkAt += dt;
    const u = this.blinkAt / this.slow;
    return this.slow > 0 && u < 1 ? (this.slow > 0.5 ? smooth(0, 0.35, u) * (1 - smooth(0.6, 1, u)) : sin(u * Math.PI)) : 0;
  }

  private lid(i: 0 | 1, b: THREE.Object3D, a: number, slant: number): void {
    const q = this.eyeQ[i];
    _r.setFromEuler(_e.set(-a * D, 0, slant * D * (i ? -1 : 1), 'ZXY'));
    b.quaternion.copy(q).multiply(_r).multiply(_s.copy(q).invert());
  }

  override dispose(): void {
    this.fur.dispose();
    this.eye.dispose();
    super.dispose();
  }
}
