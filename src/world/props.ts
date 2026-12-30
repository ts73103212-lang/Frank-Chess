// 街に置いてある仕掛け。兄の書き置きがはさまった盤、すわっているねこ、城の門と五つのしるし、かがり火、金の足あと。
// 街歩きや対局の場面が入れ替わっても、街といっしょに残る。場所を読みこむたびに組み立て、手放すたびに片づける。
import * as THREE from 'three';
import type { Dog } from '../characters/dog';
import { Game } from '../chess/rules';
import type { Piece } from '../chess/types';
import { clamp, damp, easeInOut, smooth } from '../core/math';
import { PUZZLES, type PuzzleDef } from '../data/puzzles';
import { STOPS } from '../data/town';
import type { App } from '../game/app';
import { Board3D, SQ } from '../match/board3d';
import { boardAt } from '../match/table';
import { preloadFaces } from '../ui/talk';
import type { Collider } from './collision';
import { Fires } from './fire';
import { Guide } from './guide';
import type { P2 } from './nav';
import { shared } from './shaders';
import type { AreaName, Venue, VenueId } from './townmap';
import { DOG_RADIUS } from './walker';

/** 街に置いておく盤。庭のテーブルの盤は、兄がしまってある */
const BOARDS: readonly VenueId[] = ['cafe', 'arena', 'tito', 'bridge', 'gate', 'terrace'];
/** ねこの席と、すわる高さ(m) */
export const CATS = { tito: { venue: 'tito', y: 0.5, r: 0 }, adriano: { venue: 'gate', y: 0, r: 0.42 } } as const;
export type CatName = keyof typeof CATS;
/** いすの中心まで(m)。match/seat.ts と同じ */
const GAP = 1.06;
/** 城から庭まで、並んでいる順。i 番目と i+1 番目の境目が DOORS[i] */
const CHAIN: readonly AreaName[] = ['garden', 'alley', 'arena', 'river', 'castle'];
const DOORS: readonly P2[] = [{ x: 8.1, z: 1.6 }, { x: 26.3, z: -6.3 }, { x: 11.8, z: -21.2 }, { x: -12, z: -43.6 }];
/** 門が沈む深さ(m)と、かかる時間(秒) */
const SINK = 3.9, SINK_SEC = 3.6;

/** 問題を解いたあとの、詰みの形。街の盤に、そのまま残しておく */
export function solvedBoard(p: PuzzleDef): (Piece | null)[] {
  const g = new Game(p.fen);
  g.move(p.hint);
  if (p.in === 2) {
    g.move(g.legalMoves()[0].uci);
    const m = g.legalMoves().find((x) => x.mate);
    if (m) g.move(m.uci);
  }
  return g.board();
}

interface Set {
  v: Venue;
  puzzle: PuzzleDef | null;
  /** STOPS の番号。しるしが付いたら、解いたあとの形にする */
  stop: number;
  open: boolean;
  solved: boolean;
  board: Board3D | null;
  note: THREE.Mesh | null;
  /** 床の盤の駒。フランクも、ボールも、よけて通る */
  men: Collider[];
}

/** 光る形。門の石の丸みに、ぴったりかぶせる */
const GLOW = {
  vertex: 'attribute float k; varying float a; varying vec3 n; varying vec3 e; void main(){ a = k; vec4 w = modelMatrix * instanceMatrix * vec4( position, 1.0 ); n = normal; e = normalize( cameraPosition - w.xyz ); gl_Position = projectionMatrix * viewMatrix * w; }',
  fragment: /* glsl */ `
    uniform float uTime; varying float a; varying vec3 n; varying vec3 e;
    void main() {
      float rim = 1.0 - clamp( dot( normalize( n ), e ), 0.0, 1.0 ), p = 0.90 + 0.10 * sin( uTime * 2.2 );
      vec3 c = mix( vec3( 1.0, 0.93, 0.62 ), vec3( 1.0, 0.62, 0.10 ), smoothstep( 0.25, 0.95, rim ) ) * p;
      gl_FragColor = vec4( c * a, a * 0.96 );
    }`,
  halo: /* glsl */ `
    varying vec2 u; varying float a;
    void main() { float d = length( u ); float k = exp( - 4.2 * d * d ) * smoothstep( 1.0, 0.7, d ) * a * 0.55; if ( k < 0.004 ) discard; gl_FragColor = vec4( vec3( 1.0, 0.66, 0.20 ) * k, k * 0.35 ); }`,
};
const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

/** 門の五つのしるし。集めた数だけ、下の大きな肉球から順に光る */
class Pads {
  readonly group = new THREE.Group();
  private dome: THREE.InstancedMesh;
  private halo: THREE.InstancedMesh;
  private k = new THREE.InstancedBufferAttribute(new Float32Array(5), 1);
  private lit = [0, 0, 0, 0, 0];

  constructor() {
    const g = new THREE.SphereGeometry(1, 22, 10, 0, Math.PI), h = new THREE.PlaneGeometry(2, 2);
    g.setAttribute('k', this.k);
    h.setAttribute('k', this.k);
    this.dome = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: { uTime: shared.uTime }, vertexShader: GLOW.vertex, fragmentShader: GLOW.fragment, ...PREMUL }), 5);
    this.halo = new THREE.InstancedMesh(h, new THREE.ShaderMaterial({ vertexShader: 'attribute float k; varying vec2 u; varying float a; void main(){ u = position.xy; a = k; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }', fragmentShader: GLOW.halo, ...PREMUL }), 5);
    for (const m of [this.dome, this.halo]) {
      m.frustumCulled = false;
      this.group.add(m);
    }
    this.dome.renderOrder = 3;
    this.halo.renderOrder = 3.5;
    this.group.visible = false;
  }
  /** at は [中心, 横の半分, 縦の半分] */
  place(at: readonly [THREE.Vector3, number, number][]): void {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    at.forEach(([c, a, b], i) => {
      this.dome.setMatrixAt(i, m.compose(c, q, s.set(a * 1.015, b * 1.015, 0.076)));
      this.halo.setMatrixAt(i, m.compose(c.clone().setZ(c.z + 0.1), q, s.set(a * 2.1 + 0.12, b * 2.1 + 0.12, 1)));
    });
    this.dome.instanceMatrix.needsUpdate = this.halo.instanceMatrix.needsUpdate = true;
  }
  /** すぐに、その数だけ光らせる（読みこみ直後） */
  snap(n: number): void {
    this.lit = this.lit.map((_, i) => (i < n ? 1 : 0));
  }
  update(dt: number, n: number, on: boolean): void {
    let any = false;
    for (let i = 0; i < 5; i++) {
      this.lit[i] += ((i < n ? 1 : 0) - this.lit[i]) * damp(3.2, dt);
      this.k.setX(i, this.lit[i]);
      any ||= this.lit[i] > 0.01;
    }
    this.group.visible = any && on;
    if (this.group.visible) this.k.needsUpdate = true;
  }
  dispose(): void {
    this.group.removeFromParent();
    for (const m of [this.dome, this.halo]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
  }
}

/** 兄の書き置き。字は読めなくていい。だれの紙かが、肉球でわかればいい */
function notePaper(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 168;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff8e4';
  g.fillRect(0, 0, 128, 168);
  g.fillStyle = '#efe2c0';
  g.fillRect(0, 0, 128, 5);
  g.strokeStyle = '#313a68';
  g.lineWidth = 5;
  g.lineCap = 'round';
  [[34, 98], [56, 104], [78, 88], [100, 62]].forEach(([y, w], j) => {
    g.beginPath();
    for (let x = 16; x <= w; x += 6) g.lineTo(x, y + Math.sin(x * 0.55 + j * 2) * 3.4);
    g.stroke();
  });
  g.fillStyle = '#313a68';
  for (const [x, y, a, b] of [[96, 142, 13, 11], [80, 126, 5, 7], [91, 119, 5, 7], [103, 119, 5, 7], [113, 127, 5, 7]]) {
    g.beginPath();
    g.ellipse(x, y, a, b, 0, 0, 7);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(0.76, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t }));
}

export class Props {
  readonly group = new THREE.Group();
  readonly guide: Guide;
  private sets: Set[];
  private fires = new Fires();
  private pads = new Pads();
  private paper = notePaper();
  /** 1こまに1つずつ片づける、重い支度 */
  private jobs: (() => void)[] = [];
  /** 対局などで使っている盤。景色の盤は、その間だけしまう */
  private using: VenueId | null = null;
  private marks = 0;
  /** 門の沈みぐあい 0..1 と、動いている間の時計 */
  private sunk = 0;
  private sinking: { t: number; done: () => void } | null = null;
  /** 鐘の揺れ */
  private swing = 0;
  private goal: (P2 & { area: AreaName }) | null = null;
  private view = new THREE.Frustum();
  private viewM = new THREE.Matrix4();
  private ball = new THREE.Sphere();
  /** 起きているねこ。会うまでのアドリアーノは、石像のふりをして眠る */
  awake: Record<CatName, boolean> = { tito: true, adriano: false };

  constructor(private app: App) {
    const { stage } = app;
    this.group.name = 'props';
    this.guide = new Guide(() => stage.nav);
    this.group.add(this.guide.mesh, this.fires.mesh, this.pads.group);
    stage.scene.add(this.group);
    this.sets = BOARDS.map((id) => {
      const stop = STOPS.findIndex((s) => s.venue === id), puzzle = PUZZLES.find((p) => p.id === STOPS[stop]?.puzzle) ?? null;
      return { v: stage.venue(id), puzzle, stop, open: false, solved: false, board: null, note: null, men: [] };
    });
    this.read();
    stage.onTown = () => this.sync();
    this.sync();
    stage.nav.rebuild();
  }

  // ---------------------------------------------------------------- 記録に合わせる

  /** 記録を読み直す。はじめから遊び直したときや、しるしが増えたときに呼ぶ */
  read(): void {
    const f = this.app.save.data.flags;
    this.marks = f.marks ?? 0;
    this.awake.adriano = !!f.adriano;
    if (!this.sinking) this.sunk = f.gate ? 1 : 0;
    for (const s of this.sets) {
      const done = s.stop >= 0 && !!s.puzzle && !!(this.marks & (1 << s.stop));
      if (done === s.solved && (s.men.length || s.v.kind !== 'floor')) continue;
      s.solved = done;
      if (s.v.kind === 'floor') this.fence(s, this.menOf(s));
      s.board?.set(this.pose(s));
    }
  }
  get count(): number {
    let n = 0;
    for (let m = this.marks; m; m >>= 1) n += m & 1;
    return n;
  }
  has(stop: number): boolean {
    return !!(this.marks & (1 << stop));
  }

  private pose(s: Set): (Piece | null)[] {
    return !s.puzzle ? new Game().board() : s.solved ? solvedBoard(s.puzzle) : new Game(s.puzzle.fen).board();
  }
  private menOf(s: Set): Collider[] {
    const { x, z, sq } = s.v;
    return this.pose(s).flatMap((p, i) => (p ? [{ t: 'cyl' as const, c: [x + ((i & 7) - 3.5) * sq, z + (3.5 - (i >> 3)) * sq] as [number, number], r: 0.3 * sq }] : []));
  }
  /** 床の駒を置きかえて、道の地図も直す */
  private fence(s: Set, men: Collider[]): void {
    const { rome, nav } = this.app.stage, old = s.men;
    s.men = men;
    if (!s.open) return;
    this.drop(old);
    rome.colliders.push(...men);
    nav.refresh(s.v.x, s.v.z, 5 * s.v.sq);
    this.guide.stale();
  }
  private drop(l: readonly Collider[]): void {
    const cs = this.app.stage.rome.colliders;
    for (const c of l) {
      const i = cs.indexOf(c);
      if (i >= 0) cs.splice(i, 1);
    }
  }

  // ---------------------------------------------------------------- 場所の読みこみに合わせる

  private cats: Record<CatName, { open: boolean; box: Collider[] }> = { tito: { open: false, box: [] }, adriano: { open: false, box: [] } };

  /** 読みこんである場所の分だけを、置いておく。よける物が変わるので、道の地図を作り直す直前に呼ばれる */
  sync(): void {
    const { stage } = this.app, { rome } = stage;
    for (const s of this.sets) {
      const open = rome.isOpen(s.v.area);
      if (open === s.open) continue;
      s.open = open;
      if (open) {
        rome.colliders.push(...s.men);
        this.jobs.push(() => this.build(s));
      } else {
        this.drop(s.men);
        s.board?.dispose();
        s.note?.removeFromParent();
        s.board = s.note = null;
      }
    }
    for (const id of Object.keys(CATS) as CatName[]) {
      const c = this.cats[id], v = stage.venue(CATS[id].venue), open = rome.isOpen(v.area);
      if (open === c.open) continue;
      c.open = open;
      if (open) {
        if (CATS[id].r) c.box = [{ t: 'cyl', c: [v.x, v.z - GAP], r: CATS[id].r }];
        rome.colliders.push(...c.box);
        preloadFaces([id]);
        void stage.bring(id).then((d) => (c.open ? this.seat(id, d) : stage.dismiss(id)), () => undefined);
      } else {
        this.drop(c.box);
        stage.dismiss(id);
      }
    }
    const at = (['fire1', 'fire2', 'fire3', 'fire4'] as const).filter((n) => rome.hasPoint(n) && rome.isOpen(n < 'fire3' ? 'castle' : 'terrace')).map((n) => rome.point(n));
    this.fires.at(at);
    this.burning = at;
    if (rome.isOpen('castle') && rome.hasPoint('pad0')) {
      this.pads.place([0, 1, 2, 3, 4].map((i) => [rome.point(`pad${i}`), ...rome.size(`pad${i}`)]));
      if (!this.gateOpen) this.pads.snap(this.count);
      this.gateOpen = true;
    } else this.gateOpen = false;
    this.guide.stale();
  }
  private gateOpen = false;
  /** 燃えている火の場所。音の大きさを決めるのに使う */
  burning: THREE.Vector3[] = [];

  /** ねこを席につかせる。対局の間は、席の側が姿勢を決める */
  seat(id: CatName, d: Dog | null = this.app.stage.actor(id)): void {
    if (!d) return;
    const v = this.app.stage.venue(CATS[id].venue);
    d.stopShot();
    d.place(v.x, v.z - GAP, 0, CATS[id].y);
    d.setPose('sit_idle', 0);
    d.mood = 'normal';
    d.setVisible(true);
    d.lookAt = d.gaze = null;
    this.doze(id, d, Infinity);
  }
  private doze(id: CatName, d: Dog, far: number): void {
    if ('asleep' in d) d.asleep = !this.awake[id] || (id === 'adriano' && far > 9);
  }

  private build(s: Set): void {
    const { app } = this, { stage } = app;
    void app.pieces().then(async (men) => {
      if (!s.open || s.board) return;
      const floor = s.v.kind === 'floor', at = boardAt(s.v), k = floor ? s.v.sq : SQ;
      const b = new Board3D(men, at, { skin: floor ? 'piazza' : app.save.data.cosmetics.board, low: true, px: floor ? 1024 : 512, sun: stage.rome.sun.clone(), sq: k, floor: floor ? stage.rome.floorLight(s.v.area) : null, upright: true });
      b.set(this.pose(s));
      b.update(0);
      s.board = b;
      b.group.updateMatrixWorld(true);
      await stage.gfx.renderer.compileAsync(b.group, stage.rig.cam, stage.scene).catch(() => undefined);
      if (s.board !== b) return;
      b.group.visible = false;
      this.group.add(b.group);
      if (!s.puzzle) return;
      // テーブルでは盤のすみにはさみ、床では手前のふちに置く
      const n = new THREE.Mesh(this.paper.geometry, this.paper.material);
      if (floor) n.position.set(s.v.x + 2.6 * k, 0.03, s.v.z + 4.95 * k);
      else n.position.set(s.v.x + 0.53, 0.588, s.v.z + 0.36);
      n.scale.setScalar(floor ? 0.62 : 0.24);
      n.rotation.y = floor ? 0.24 : -0.35;
      n.renderOrder = 1.2;
      s.note = n;
      this.group.add(n);
    });
  }

  // ---------------------------------------------------------------- 場面から使う

  /** 盤を対局などで使う・使い終える */
  use(v: VenueId | null): void {
    this.using = v;
  }

  /** 金の足あとの行き先。まだ読みこんでいない場所なら、その手前の境目まで */
  lead(to: (P2 & { area: AreaName }) | null): void {
    this.goal = to;
    this.aim();
  }
  private aim(): void {
    const { rome, frank } = this.app.stage, g = this.goal, p = frank.root.position;
    if (!g) return this.guide.to(null);
    let i = CHAIN.indexOf(rome.areaAt(p.x, p.z) ?? rome.area);
    const j = CHAIN.indexOf(g.area);
    if (i >= 0 && j >= 0)
      for (; i !== j; i += Math.sign(j - i)) {
        const n = i + Math.sign(j - i);
        if (!rome.isOpen(CHAIN[n])) return this.guide.to(DOORS[Math.min(i, n)]);
      }
    this.guide.to(g);
  }

  /** 門が、地面の中へ沈む。終わるまで待てる。石の音は、節目の曲 gate の中に入っている */
  openGate(): Promise<void> {
    return new Promise((done) => (this.sinking = { t: 0, done }));
  }
  /** 鐘をつく */
  ring(): void {
    this.swing = 1;
    this.app.audio.sfx('bell');
  }

  // ---------------------------------------------------------------- 毎こま

  private aimT = 0;
  private bellT = 0;

  update(dt: number): void {
    const { stage } = this.app, { rome, frank, rig } = stage, p = frank.root.position;
    this.jobs.shift()?.();
    // 画面に入らない盤と、遠すぎて見えない盤は描かない
    this.view.setFromProjectionMatrix(this.viewM.multiplyMatrices(rig.cam.projectionMatrix, rig.cam.matrixWorldInverse));
    for (const s of this.sets) {
      if (!s.board) continue;
      const floor = s.v.kind === 'floor', at = s.board.group.position, far = at.distanceTo(rig.cam.position);
      this.ball.center.copy(at);
      this.ball.radius = floor ? 6.6 * s.v.sq : 0.95;
      const on = s.v.id !== this.using && far < (floor ? 60 : 20) && rome.shown(s.v.area) && this.view.intersectsSphere(this.ball);
      s.board.group.visible = on;
      if (on) s.board.update(dt);
      if (s.note) s.note.visible = on && !s.solved && far < 24;
    }
    for (const id of Object.keys(CATS) as CatName[]) {
      const d = stage.actor(id);
      if (!d || CATS[id].venue === this.using) continue;
      const far = Math.hypot(d.root.position.x - p.x, d.root.position.z - p.z);
      d.setVisible(rome.shown(stage.venue(CATS[id].venue).area));
      this.doze(id, d, far);
      if (!d.talking) d.lookAt = this.awake[id] && far < 7 ? frank : null;
    }
    this.gate(dt);
    this.pads.update(dt, this.count, this.gateOpen && rome.shown('castle') && this.sunk < 0.999);
    this.bell(dt);
    this.aimT -= dt;
    if (this.aimT <= 0) {
      this.aimT = 0.5;
      this.aim();
    }
    this.guide.update(dt, p);
  }

  private gate(dt: number): void {
    const s = this.sinking;
    if (s) {
      s.t += dt;
      this.sunk = easeInOut(clamp(s.t / SINK_SEC, 0, 1));
      this.app.stage.rig.shake(0.006 * smooth(0, 0.3, s.t) * smooth(SINK_SEC, SINK_SEC - 0.5, s.t));
      if (s.t >= SINK_SEC) {
        this.sinking = null;
        s.done();
      }
    }
    const y = -SINK * this.sunk, j = s ? Math.sin(s.t * 61) * 0.006 : 0;
    for (const o of this.app.stage.rome.part('gate')) {
      const b = (o.userData.base ??= o.position.clone()) as THREE.Vector3;
      o.position.set(b.x + j, b.y + y, b.z);
      o.visible = this.sunk < 0.999;
    }
    this.pads.group.position.set(j, y, 0);
  }

  private bell(dt: number): void {
    if (this.swing < 0.004) return;
    this.bellT += dt;
    this.swing *= Math.exp(-0.55 * dt);
    for (const o of this.app.stage.rome.part('bell')) o.rotation.x = Math.sin(this.bellT * 4.1) * 0.42 * this.swing;
  }

  dispose(): void {
    this.sets.forEach((s) => s.board?.dispose());
    this.guide.dispose();
    this.fires.dispose();
    this.pads.dispose();
    this.paper.geometry.dispose();
    (this.paper.material as THREE.MeshBasicMaterial).map?.dispose();
    (this.paper.material as THREE.Material).dispose();
    this.group.removeFromParent();
  }
}

/** 道しるべを隠すほど近いか。目的地に着いたら、足あとはもう要らない */
export const arrived = (a: P2, b: P2): boolean => Math.hypot(a.x - b.x, a.z - b.z) < DOG_RADIUS + 1.1;
