// 街に置いてある仕掛け。兄の書き置きがはさまった盤、すわっているねこ、城の門と五つのしるし、かがり火、金の足あと。
// 街歩きや対局の場面が入れ替わっても、街といっしょに残る。場所を読みこむたびに組み立て、手放すたびに片づける。
import * as THREE from 'three';
import type { Dog } from '../characters/dog';
import { mating, stubborn } from '../chess/mate';
import { Game } from '../chess/rules';
import type { Piece } from '../chess/types';
import { clamp, easeInOut, smooth } from '../core/math';
import { PUZZLES, type PuzzleDef } from '../data/puzzles';
import { STOPS } from '../data/town';
import type { App } from '../game/app';
import { Board3D, SQ } from '../match/board3d';
import { boardAt } from '../match/table';
import { preloadFaces } from '../ui/talk';
import type { Collider } from './collision';
import { Fires } from './fire';
import { Hollows, Pads } from './gate';
import { Guide } from './guide';
import { RadioSet } from './radio';
import type { P2 } from './nav';
import { ROME_STRAYS, Strays, type StraySetting } from './strays';
import { type AreaName, doorway, type Venue, type VenueId } from './townmap';
import { DOG_RADIUS } from './walker';

/** 街に置いておく盤。庭のテーブルの盤は、兄がしまってある */
const BOARDS: readonly VenueId[] = ['cafe', 'arena', 'tito', 'bridge', 'gate', 'terrace'];
/** ローマのねこの席と、すわる高さ(m) */
export const CATS = { tito: { venue: 'tito', y: 0.5, r: 0 }, adriano: { venue: 'gate', y: 0, r: 0.42 } } as const;
export type CatName = keyof typeof CATS;

/** 街ごとの置き物。ローマの分は下の ROME、ほかの街の分は cities/journey.ts が街のファイルから作る */
export interface PropsSetting {
  /** 盤。done が true になったら、解いたあとの形にする */
  boards: readonly { venue: VenueId; puzzle: string | null; done: () => boolean }[];
  /** すわっているねこの、席・高さ・よけて通る太さ(m) */
  cats: Readonly<Record<string, { venue: VenueId; y: number; r: number }>>;
  fires: readonly { at: string; area: AreaName }[];
  strays: StraySetting | null;
  /** 夏のラジオ。ローマの分は、街の形にはじめから入っている */
  radio?: { area: AreaName; at: readonly [number, number]; yaw?: number; on?: number } | null;
}
const ROME = (app: App): PropsSetting => ({
  boards: BOARDS.map((venue) => {
    const i = STOPS.findIndex((s) => s.venue === venue);
    return { venue, puzzle: STOPS[i]?.puzzle ?? null, done: () => i >= 0 && app.props.has(i) };
  }),
  cats: CATS,
  fires: [{ at: 'fire1', area: 'castle' }, { at: 'fire2', area: 'castle' }, { at: 'fire3', area: 'terrace' }, { at: 'fire4', area: 'terrace' }],
  strays: ROME_STRAYS,
  // 旅を終えた朝から、庭にも赤いラジオが来ている
  radio: homecoming(app) ? DAWN_SET : null,
});
const homecoming = ({ save: { data: d } }: App): boolean => d.step === 'final' || !!d.flags.home;
/** 庭のラジオ。むかって左、石の手すりの前 */
const DAWN_SET = { area: 'garden' as AreaName, at: [-7.05, -4.2] as const, yaw: 0.5 };
/** いすの中心まで(m)。match/seat.ts と同じ */
const GAP = 1.06;
/** 城から庭まで、並んでいる順。i 番目と i+1 番目の境目が DOORS[i] */
const CHAIN: readonly AreaName[] = ['garden', 'alley', 'arena', 'river', 'castle'];
const DOORS: readonly P2[] = [{ x: 8.1, z: 2.6 }, { x: 26.3, z: -6.3 }, { x: 11.8, z: -21.2 }, { x: -12, z: -43.6 }];
/** 門が沈む深さ(m)と、かかる時間(秒) */
const SINK = 3.9, SINK_SEC = 3.6;

/** 問題を解いたあとの、詰みの形。街の盤に、そのまま残しておく */
export function solvedBoard(p: PuzzleDef): (Piece | null)[] {
  const g = new Game(p.fen);
  for (let n = p.in as number; n > 0; n--) {
    g.move(n === p.in ? p.hint : mating(g, n)[0]);
    if (n > 1) g.move(stubborn(g, n - 1)[0]);
  }
  return g.board();
}

interface Set {
  v: Venue;
  puzzle: PuzzleDef | null;
  done: () => boolean;
  open: boolean;
  solved: boolean;
  board: Board3D | null;
  note: THREE.Mesh | null;
  /** 床の盤の駒。フランクも、ボールも、よけて通る */
  men: Collider[];
}

/** 兄の書き置き。字は読めなくていい。だれの紙かが、肉球でわかればいい */
function notePaper(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 168;
  const g = c.getContext('2d', { willReadFrequently: true })!; // GPU の外に置く。描画が切れても絵が残る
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
  private hollows = new Hollows();
  private strays: Strays;
  private radio: RadioSet | null = null;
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
  awake: Record<string, boolean> = { adriano: false };
  private set: PropsSetting;

  constructor(private app: App, setting?: PropsSetting) {
    const { stage } = app;
    app.props = this;
    this.set = setting ?? ROME(app);
    this.group.name = 'props';
    this.strays = new Strays(stage, this.set.strays);
    this.cats = Object.fromEntries(Object.keys(this.set.cats).map((id) => [id, { open: false, box: [] }]));
    this.guide = new Guide(() => stage.nav, (x, z) => stage.world.ground(x, z));
    this.group.add(this.guide.mesh, this.fires.mesh, this.pads.group, this.hollows.group);
    this.tuneIn();
    stage.land.add(this.group);
    this.sets = this.set.boards.map((b) => ({ v: stage.venue(b.venue), puzzle: PUZZLES.find((p) => p.id === b.puzzle) ?? null, done: b.done, open: false, solved: false, board: null, note: null, men: [] }));
    this.read();
    stage.onTown = () => this.sync();
    stage.furnish = () => this.wake() || !!(this.jobs.length || this.making);
    this.sync();
    stage.nav.rebuild();
  }

  // ---------------------------------------------------------------- 記録に合わせる

  /** ラジオを置く。ローマの庭には、旅を終えてから */
  private tuneIn(): void {
    const r = this.set.radio, { world } = this.app.stage;
    this.radio?.dispose();
    this.radio = r ? new RadioSet(r.on) : null;
    if (!r || !this.radio) return;
    this.radio.group.position.set(r.at[0], world.ground(...r.at), r.at[1]);
    this.radio.group.rotation.y = r.yaw ?? 0;
    this.group.add(this.radio.group);
    if (world.isOpen(r.area)) this.radio.light(world.sunAt(...r.at));
  }
  /** 記録を読み直す。はじめから遊び直したときや、しるしが増えたときに呼ぶ */
  read(): void {
    const f = this.app.save.data.flags;
    this.marks = f.marks ?? 0;
    this.awake.adriano = !!f.adriano;
    if (!this.sinking) this.sunk = f.gate ? 1 : 0;
    if (this.app.stage.world.city === 'roma' && homecoming(this.app) !== !!this.radio) {
      this.set.radio = homecoming(this.app) ? DAWN_SET : null;
      this.tuneIn();
    }
    for (const s of this.sets) {
      const done = !!s.puzzle && s.done();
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
    const { world, nav } = this.app.stage, old = s.men;
    s.men = men;
    if (!s.open) return;
    this.drop(old);
    world.colliders.push(...men);
    nav.refresh(s.v.x, s.v.z, 5 * s.v.sq);
    this.guide.stale();
  }
  private drop(l: readonly Collider[]): void {
    const cs = this.app.stage.world.colliders;
    for (const c of l) {
      const i = cs.indexOf(c);
      if (i >= 0) cs.splice(i, 1);
    }
  }

  // ---------------------------------------------------------------- 場所の読みこみに合わせる

  private cats: Record<string, { open: boolean; box: Collider[] }> = {};

  /** 読みこんである場所の分だけを、置いておく。よける物が変わるので、道の地図を作り直す直前に呼ばれる */
  sync(): void {
    const { stage } = this.app, { world } = stage;
    for (const s of this.sets) {
      const open = world.isOpen(s.v.area);
      if (open === s.open) continue;
      s.open = open;
      if (open) {
        world.colliders.push(...s.men);
        const go = () => this.jobs.push(() => this.build(s));
        if (s.v.kind === 'floor') go(); // 広場の大きな盤は、遠くからでも見える
        else this.soon(go);
      } else {
        this.drop(s.men);
        s.board?.dispose();
        s.note?.removeFromParent();
        s.board = s.note = null;
      }
    }
    for (const id of Object.keys(this.set.cats)) {
      const c = this.cats[id], own = this.set.cats[id], v = stage.venue(own.venue), open = world.isOpen(v.area);
      if (open === c.open) continue;
      c.open = open;
      if (open) {
        if (own.r) c.box = [{ t: 'cyl', c: [v.x, v.z - GAP], r: own.r }];
        world.colliders.push(...c.box);
        this.soon(() => c.open && (preloadFaces([id]), this.call(id)));
      } else {
        this.drop(c.box);
        stage.dismiss(id);
      }
    }
    this.soon(() => this.strays.sync());
    if (this.radio && world.isOpen(this.set.radio!.area)) this.radio.light(world.sunAt(...this.set.radio!.at));
    const at = this.set.fires.filter((f) => world.hasPoint(f.at) && world.isOpen(f.area)).map((f) => world.point(f.at));
    this.fires.at(at);
    this.burning = at;
    if (world.isOpen('castle') && world.hasPoint('pad0')) {
      this.pads.place([0, 1, 2, 3, 4].map((i) => [world.point(`pad${i}`), ...world.size(`pad${i}`)]));
      if (!this.nearGate) this.pads.snap(this.count);
      this.nearGate = true;
    } else this.nearGate = false;
    this.guide.stale();
  }
  /** 街を歩くときにだけ要る支度。題名画面と、そこから呼ばれた先では、写らないので、歩き始めるまで待たせておく */
  private later: (() => void)[] = [];
  private soon(f: () => void): void {
    if (this.app.stage.world.ahead === 'here') this.later.push(f);
    else f();
  }
  /** 待たせておいた支度を始める。始めたら true */
  private wake(): boolean {
    if (!this.later.length || this.app.stage.world.ahead === 'here') return false;
    for (const f of this.later.splice(0)) f();
    return true;
  }
  /** ねこを呼ぶ。読めなければ、少しおいてもう一度 */
  private call(id: string): void {
    const { stage } = this.app, c = this.cats[id];
    void stage.bring(id).then((d) => (c.open ? this.seat(id, d) : stage.dismiss(id)), () => window.setTimeout(() => c.open && !stage.actor(id) && this.call(id), 5000));
  }
  /** 門のある場所が、読みこんであるか */
  private nearGate = false;
  /** 燃えている火の場所。音の大きさを決めるのに使う */
  burning: THREE.Vector3[] = [];

  /** ねこを席につかせる。対局の間は、席の側が姿勢を決める */
  seat(id: string, d: Dog | null = this.app.stage.actor(id)): void {
    const own = this.set.cats[id];
    if (!d || !own) return;
    const v = this.app.stage.venue(own.venue);
    d.stopShot();
    d.place(v.x, v.z - GAP, 0, own.y);
    d.setPose('sit_idle', 0);
    d.mood = 'normal';
    d.setVisible(true);
    d.lookAt = d.gaze = null;
    this.doze(id, d, Infinity);
  }
  /** ねこ全員を、席へもどす */
  seatAll(): void {
    for (const id of Object.keys(this.set.cats)) this.seat(id);
  }
  private doze(id: string, d: Dog, far: number): void {
    if ('asleep' in d) d.asleep = this.awake[id] === false || (id === 'adriano' && far > 9);
  }

  /** 盤を組む。駒を読めなければ、少しおいてもう一度 */
  private build(s: Set): void {
    const { app } = this, { stage } = app;
    this.making++;
    void app.pieces().then(async (men) => {
      if (!s.open || s.board) return;
      const floor = s.v.kind === 'floor', base = stage.world.ground(s.v.x, s.v.z), at = boardAt(s.v), k = floor ? s.v.sq : SQ;
      at.y += base;
      const b = new Board3D(men, at, { skin: floor ? 'piazza' : app.save.data.cosmetics.board, low: true, px: floor ? 1024 : 512, sun: stage.world.sun.clone(), sq: k, floor: floor ? stage.world.floorLight(s.v.area) : null, upright: true });
      b.set(this.pose(s));
      b.update(0);
      s.board = b;
      b.group.updateMatrixWorld(true);
      await stage.gfx.renderer.compileAsync(b.group, stage.rig.cam, stage.scene).catch(() => undefined);
      if (s.board !== b) return;
      b.group.visible = false;
      this.group.add(b.group);
      void stage.world.warm(b.group);
      if (!s.puzzle) return;
      // テーブルでは盤のすみにはさみ、床では手前のふちに置く
      const n = new THREE.Mesh(this.paper.geometry, this.paper.material);
      if (floor) n.position.set(s.v.x + 2.6 * k, base + 0.03, s.v.z + 4.95 * k);
      else n.position.set(s.v.x + 0.53, base + 0.588, s.v.z + 0.36);
      n.scale.setScalar(floor ? 0.62 : 0.24);
      n.rotation.y = floor ? 0.24 : -0.35;
      n.renderOrder = 1.2;
      s.note = n;
      this.group.add(n);
    }, () => window.setTimeout(() => s.open && !s.board && this.build(s), 5000)).finally(() => this.making--);
  }
  /** いま作っている盤の数 */
  private making = 0;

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
    const { world, frank } = this.app.stage, g = this.goal, p = frank.root.position;
    if (!g) return this.guide.to(null);
    if (world.city !== 'roma') return this.guide.to(this.leg(world.areaAt(p.x, p.z) ?? world.area, g));
    let i = CHAIN.indexOf(world.areaAt(p.x, p.z) ?? world.area);
    const j = CHAIN.indexOf(g.area);
    if (i >= 0 && j >= 0)
      for (; i !== j; i += Math.sign(j - i)) {
        const n = i + Math.sign(j - i);
        if (!world.isOpen(CHAIN[n])) return this.guide.to(DOORS[Math.min(i, n)]);
      }
    this.guide.to(g);
  }

  /** となりの場所をたどって、まだ読みこんでいない場所の手前の境目まで */
  private leg(from: AreaName, g: P2 & { area: AreaName }): P2 {
    const { world } = this.app.stage, { areas, zones } = world.town, came = new Map<AreaName, AreaName>([[from, from]]), q = [from];
    for (let a = q.shift(); a && a !== g.area; a = q.shift())
      for (const n of areas[a].near)
        if (!came.has(n) && doorway(zones, a, n)) {
          came.set(n, a);
          q.push(n);
        }
    const path = [g.area];
    while (came.has(path[0]) && path[0] !== from) path.unshift(came.get(path[0])!);
    const i = path.findIndex((a) => !world.isOpen(a));
    return i > 0 ? (doorway(zones, path[i - 1], path[i]) ?? g) : g;
  }

  /** 旅の終わり。友だちからもらった七つの駒を、門の前に用意する */
  async holdPieces(): Promise<void> {
    const { world } = this.app.stage, at = [0, 1, 2, 3, 4, 5, 6].map((i) => `sock${i}`);
    if (at.every((n) => world.hasPoint(n))) this.hollows.ready(await this.app.pieces(), at.map((n) => [world.point(n), world.size(n)[1]]));
  }
  /** i 番目のくぼみへ、駒をはめる */
  async putPiece(i: number): Promise<void> {
    await this.hollows.put(i);
    this.app.audio.sfx('stone', { gain: 0.3 + 0.04 * i });
    this.app.vibrate(10 + i * 2);
  }
  shinePieces(k: number): void {
    this.hollows.shine(k);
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

  /** その街だけの仕掛け（CityDef.parts）。盤やねこと同じ間だけ生きる */
  extra: { update(dt: number): void; dispose(): void } | null = null;

  update(dt: number): void {
    this.wake();
    this.extra?.update(dt);
    const { stage } = this.app, { world, frank, rig } = stage, p = frank.root.position;
    this.jobs.shift()?.();
    // 画面に入らない盤と、遠すぎて見えない盤は描かない
    this.view.setFromProjectionMatrix(this.viewM.multiplyMatrices(rig.cam.projectionMatrix, rig.cam.matrixWorldInverse));
    for (const s of this.sets) {
      if (!s.board) continue;
      const floor = s.v.kind === 'floor', at = s.board.group.position, far = at.distanceTo(rig.cam.position);
      this.ball.center.copy(at).setY(at.y - stage.level);
      this.ball.radius = floor ? 6.6 * s.v.sq : 0.95;
      const on = s.v.id !== this.using && far < (floor ? 60 : 20) && world.shown(s.v.area) && this.view.intersectsSphere(this.ball);
      s.board.group.visible = on;
      if (on) s.board.update(dt);
      if (s.note) s.note.visible = on && !s.solved && far < 24;
    }
    for (const id of Object.keys(this.set.cats)) {
      const d = stage.actor(id), own = this.set.cats[id];
      if (!d || stage.due(id) || own.venue === this.using) continue; // 席につく前に見せると、街のまん中に一瞬あらわれる
      const far = Math.hypot(d.root.position.x - p.x, d.root.position.z - p.z);
      d.setVisible(world.shown(stage.venue(own.venue).area));
      this.doze(id, d, far);
      if (!d.talking) d.lookAt = this.awake[id] !== false && far < 7 ? frank : null;
    }
    this.strays.update(dt);
    if (this.radio) {
      const { area, at } = this.set.radio!;
      this.radio.group.visible = world.shown(area);
      this.radio.update(dt, smooth(8, 1.5, Math.hypot(at[0] - p.x, at[1] - p.z)));
    }
    this.gate(dt);
    this.pads.update(dt, this.count, this.nearGate && world.shown('castle') && this.sunk < 0.999);
    this.hollows.update(dt);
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
    for (const o of this.app.stage.world.part('gate')) {
      const b = (o.userData.base ??= o.position.clone()) as THREE.Vector3;
      o.position.set(b.x + j, b.y + y, b.z);
      o.visible = this.sunk < 0.999;
    }
    this.pads.group.position.set(j, y, 0);
    this.hollows.group.position.copy(this.pads.group.position);
    this.hollows.group.visible = this.sunk < 0.999;
  }

  private bell(dt: number): void {
    if (this.swing < 0.004) return;
    this.bellT += dt;
    this.swing *= Math.exp(-0.55 * dt);
    for (const o of this.app.stage.world.part('bell')) o.rotation.x = Math.sin(this.bellT * 4.1) * 0.42 * this.swing;
  }

  dispose(): void {
    this.extra?.dispose();
    this.extra = null;
    this.app.stage.onTown = null;
    this.app.stage.furnish = null;
    this.jobs = [];
    this.later = [];
    for (const s of this.sets) {
      if (s.open) this.drop(s.men);
      s.open = false;
      s.board?.dispose();
    }
    for (const c of Object.values(this.cats)) {
      if (c.open) this.drop(c.box);
      c.open = false;
    }
    this.guide.dispose();
    this.fires.dispose();
    this.strays.dispose();
    this.radio?.dispose();
    this.hollows.dispose();
    this.pads.dispose();
    this.paper.geometry.dispose();
    (this.paper.material as THREE.MeshBasicMaterial).map?.dispose();
    (this.paper.material as THREE.Material).dispose();
    this.group.removeFromParent();
  }
}

/** 道しるべを隠すほど近いか。目的地に着いたら、足あとはもう要らない */
export const arrived = (a: P2, b: P2): boolean => Math.hypot(a.x - b.x, a.z - b.z) < DOG_RADIUS + 1.1;
