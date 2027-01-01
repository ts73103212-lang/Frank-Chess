import * as THREE from 'three';
import type { Game } from '../chess/rules';
import type { Move, Piece, Square } from '../chess/types';
import type { App } from '../game/app';
import { uiSound } from '../ui/dom';
import type { ShotFn } from '../world/camera';
import type { Venue } from '../world/townmap';
import { Board2D } from './board2d';
import { Board3D, SQ, type BoardView, type Marks } from './board3d';
import { gap, pickPiece, pickTarget, type Spot } from './pick';
import { barredMoves, WHAT_IS_NO, whyNot, type Barred } from './why';

export interface Target {
  to: Square;
  capture: boolean;
}
/** 盤の持ち主（対局・教室・ふり返り）が答える、いま動かせるもの */
export interface TableRules {
  /** 押せる駒。動けない駒も含める（押したら理由を伝えるため） */
  mine(): Square[];
  targets(from: Square): Target[];
  onMove(from: Square, to: Square): void;
  /** 動けない駒を押した */
  onStuck?(sq: Square): void;
  /** どちらのマスか決めきれない押し方だった */
  onUnsure?(): void;
  /** no は、✕の印が出ているか */
  onSelect?(sq: Square | null, no: boolean): void;
  /** 行けるはずなのに行けないマスに✕を出し、押したらわけを話す局面。ヒントのない一局では、渡さない */
  why?(): Game | null;
}

/** 盤の面の中心。石のテーブルの上か、床に組んだ大きな盤 */
export const boardAt = (v: Venue): THREE.Vector3 => new THREE.Vector3(v.x, v.kind === 'table' ? 0.578 + 0.3 * SQ : 0.005, v.z);
/** 頭の上につかえる物の高さ(m)。庭のテーブルには、ぶどう棚がある */
const roofOf = (v: Venue): number => (v.id === 'garden' ? 2.5 : Infinity);
const DEG = Math.PI / 180;

/**
 * 画面に合わせて、手前の辺が横幅いっぱい・下の道具に隠れない位置になるカメラを解く。
 * face は、盤の向こうの、縦の画面でかならず見せたい点（相手の目）。上から room px より下に来るまで引く
 */
export function boardShot(o: { at: THREE.Vector3; sq: number; roof: number; flat: boolean; bottom: number; top: number; right: number; h: number; face?: { at: THREE.Vector3; room: number } }): ShotFn {
  const C = o.at;
  let key = '', eye = new THREE.Vector3(), at = new THREE.Vector3(), fov = 50;
  return (portrait, aspect) => {
    const k = `${aspect.toFixed(3)}|${o.h}|${o.bottom}|${o.right}|${o.flat}`;
    if (k !== key) {
      key = k;
      fov = portrait ? 62 : 46;
      const T = Math.tan((fov * DEG) / 2);
      // 手前の辺の、画面での高さ(-1..1)
      const near = -(1 - (2 * o.bottom) / o.h);
      const pitch = (o.flat ? 38 : portrait ? 64 : 58) * DEG;
      const half = 4.24 * o.sq; // 8マスと、ふちを少し
      const inBoard = 4.3 * o.sq;
      // 横は、右の道具の欄を除いた範囲(-1..1)に収める
      const lo = -0.985, hi = 0.985 - (2 * o.right) / (o.h * aspect);
      let D = 17.5 * o.sq, tilt = pitch, dx = 0;
      for (let i = 0; i < 40; i++) {
        const ey = D * Math.sin(pitch), ez = D * Math.cos(pitch);
        // 手前の辺を見下ろす角度から、軸の向きを決める
        const a = Math.atan2(ey, ez - inBoard);
        tilt = a - Math.atan(-near * T);
        const depth = (ez - inBoard) * Math.cos(tilt) + ey * Math.sin(tilt);
        const wide = (2 * half) / (depth * T * aspect); // 横の占める割合
        dx = (-(lo + hi) / 2) * depth * T * aspect;
        const far = Math.atan2(ey, ez + inBoard), top = Math.tan(tilt - far) / T, room = 1 - (2 * o.top) / o.h;
        let fit = Math.max(wide / (hi - lo), (top - near) / (room - near));
        if (portrait && o.face) {
          const f = o.face.at, high = Math.tan(tilt - Math.atan2(ey + C.y - f.y, ez + C.z - f.z)) / T;
          fit = Math.max(fit, (high - near) / (1 - (2 * o.face.room) / o.h - near));
        }
        D *= 1 + (fit - 1) * 0.7;
      }
      const ey = Math.min(D * Math.sin(pitch), o.roof - C.y), ez = D * Math.cos(pitch), l = 17.5 * o.sq;
      eye = new THREE.Vector3(C.x + dx, C.y + ey, C.z + ez);
      at = new THREE.Vector3(C.x + dx, C.y + ey - Math.sin(tilt) * l, C.z + ez - Math.cos(tilt) * l);
    }
    return { eye, at, fov };
  };
}

/**
 * 盤と駒と指の操作。3Dの盤と真上の盤を同時に持ち、見せ方だけを切り替える。
 * 何が合法かは知らず、持ち主に尋ねる。
 */
export class Table {
  readonly b3: Board3D;
  readonly b2 = new Board2D();
  private marks: Marks = {};
  sel: Square | null = null;
  /** ✕を押したとき、キングをねらっている駒を指す矢印 */
  private why: Marks['arrow'] = null;
  enabled = false;
  rules: TableRules | null = null;
  private view_: '3d' | '2d' = '3d';
  private down: { id: number; x: number; y: number; from: Square | null; was: Square | null; no: Square | null; drag: boolean } | null = null;
  private off: (() => void)[] = [];
  /** 画面の上下と右で、道具に使う幅(px)。横長の画面では右の欄に道具をまとめる */
  inset = { top: 60, bottom: 150, right: 0 };

  static async create(app: App, venue: Venue = app.stage.venue('garden')): Promise<Table> {
    return new Table(app, venue, await app.pieces());
  }

  private constructor(
    private app: App,
    readonly venue: Venue,
    pieces: Awaited<ReturnType<App['pieces']>>,
  ) {
    const s = app.save.data, floor = venue.kind === 'floor';
    this.b3 = new Board3D(pieces, boardAt(venue), {
      skin: floor ? 'piazza' : s.cosmetics.board, low: s.settings.quality === 'low', sun: app.stage.world.sun, sq: floor ? venue.sq : SQ, floor: floor ? app.stage.world.floorLight(venue.area) : null,
    });
    this.b3.camera = app.stage.rig.cam;
    app.stage.scene.add(this.b3.group);
    // 街の景色として置いてある盤と、重ねて描かない
    app.props.use(venue.id);
    this.b3.group.updateMatrixWorld(true);
    app.ui.prepend(this.b2.root);
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement, n: K, f: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(n, f as EventListener);
      this.off.push(() => el.removeEventListener(n, f as EventListener));
    };
    for (const el of [app.gfx.canvas, this.b2.root]) {
      on(el, 'pointerdown', (e) => this.onDown(e, el));
      on(el, 'pointermove', (e) => this.onDrag(e));
      on(el, 'pointerup', (e) => this.onUp(e));
      on(el, 'pointercancel', () => this.cancelDrag());
    }
    this.view = s.settings.view;
    this.layout();
  }

  get v(): BoardView {
    return this.view_ === '3d' ? this.b3 : this.b2;
  }
  get view(): '3d' | '2d' {
    return this.view_;
  }
  set view(v: '3d' | '2d') {
    this.view_ = v;
    this.b2.root.hidden = v !== '2d';
    this.b3.group.visible = v === '3d';
    this.layout();
  }
  get flip(): boolean {
    return this.b2.flip;
  }
  set flip(f: boolean) {
    this.b2.flip = f;
    this.b3.flip = f;
  }

  layout(): void {
    const { width: w, height: h } = this.app.gfx, portrait = this.app.gfx.portrait;
    this.b3.view = { w, h };
    const room = h - this.inset.top - this.inset.bottom, wide = w - this.inset.right;
    const size = Math.floor(Math.min(wide - (portrait ? 22 : 36), room - 12) / 8) * 8;
    this.b2.layout(Math.round(Math.max(portrait ? 11 : 18, (wide - size) / 2)), Math.round(portrait ? h - this.inset.bottom - size - 10 : (h - size) / 2), size);
  }
  /** face を渡すと、背の低い縦の画面では、その点が見えるまで引く */
  shot(face?: { at: THREE.Vector3; room: number }): ShotFn {
    const portrait = this.app.gfx.portrait, v = this.venue;
    return boardShot({ at: boardAt(v), sq: v.kind === 'floor' ? v.sq : SQ, roof: roofOf(v), flat: false, bottom: portrait ? this.inset.bottom + 6 : 26, top: portrait ? 60 : 30, right: this.inset.right, h: this.app.gfx.height, face });
  }

  set(board: readonly (Piece | null)[]): void {
    this.sel = this.why = null;
    this.b3.set(board);
    this.b2.set(board);
    this.apply();
  }
  move(m: Move): number {
    this.sel = this.why = null;
    const a = this.b3.move(m), b = this.b2.move(m);
    this.apply();
    return this.view_ === '3d' ? a : b;
  }
  hop(from: Square, to: Square, eat: boolean): number {
    this.sel = this.why = null;
    const a = this.b3.hop(from, to, eat), b = this.b2.hop(from, to);
    this.apply();
    return this.view_ === '3d' ? a : b;
  }
  treats(at: readonly Square[]): void {
    this.b3.treats(at);
    this.b2.treats(at);
  }

  /** 下地の印。選択と合法手は Table が重ねる */
  mark(m: Marks): void {
    this.marks = m;
    this.apply();
  }
  private barred(from: Square | null): Barred[] {
    const g = from !== null ? this.rules?.why?.() : null;
    return g ? barredMoves(g, from!) : [];
  }
  /** ✕のマスを押した。どの駒にキングを取られるのかを、矢印とひとことで */
  private explain(from: Square, to: Square): void {
    const g = this.rules?.why?.(), b = this.barred(from).find((x) => x.to === to);
    if (!g || !b) return;
    const { text, arrow } = whyNot(g, from, b);
    this.why = arrow;
    this.apply();
    uiSound('illegal');
    this.tell(text, 3.4);
  }
  private tell(text: string, sec: number): void {
    const low = Math.max(...[...this.app.ui.querySelectorAll('.mt-top, .coach')].map((e) => e.getBoundingClientRect().bottom), 0);
    this.app.toast(text, { sec, low });
  }
  private apply(): void {
    const t = this.sel !== null && this.rules ? this.rules.targets(this.sel) : [];
    const m: Marks = this.sel === null ? this.marks : { ...this.marks, sel: this.sel, dots: t.filter((x) => !x.capture).map((x) => x.to), rings: t.filter((x) => x.capture).map((x) => x.to), no: this.barred(this.sel).filter((x) => x.mark).map((x) => x.to), arrow: this.why };
    this.b3.mark(m);
    this.b2.mark(m);
  }
  select(sq: Square | null): void {
    if (this.sel === sq) return;
    this.sel = sq;
    this.why = null;
    this.apply();
    const no = this.barred(sq).some((b) => b.mark), f = this.app.save.data.flags;
    this.rules?.onSelect?.(sq, no);
    if (no && (f['tip.no'] ?? 0) < 2) {
      f['tip.no'] = (f['tip.no'] ?? 0) + 1;
      this.tell(WHAT_IS_NO, 4.5);
    }
  }

  private spot(sq: Square, top: boolean): Spot {
    const c = this.v.screen(sq), t = top ? this.v.screenTop(sq) : c;
    return { sq, x: c.x, y: c.y, size: c.size, tx: t.x, ty: t.y };
  }
  /** 盤の奥の縁（駒の頭も含む）の、画面での高さ。吹き出しを盤に重ねないために使う */
  farEdge(): number {
    const far = [0, 1, 2, 3, 4, 5, 6, 7].map((f) => (this.flip ? f : 56 + f));
    return Math.min(...far.map((q) => Math.min(this.v.screenTop(q).y, this.v.screen(q).y - this.v.screen(q).size * 0.6)));
  }
  /** テスト用: マスの中心の画面位置 */
  locate(sq: Square): { x: number; y: number; size: number } {
    return this.v.screen(sq);
  }

  // ---------------------------------------------------------------- 指

  private pos(e: PointerEvent): [number, number] {
    const r = this.app.gfx.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  private onDown(e: PointerEvent, el: HTMLElement): void {
    if (!e.isPrimary || this.down || !this.enabled || !this.rules || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const [x, y] = this.pos(e);
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* 取り込めない環境でも、押し方の判定はできる */
    }
    const was = this.sel;
    // 選んだ後は、動ける先を最優先に見る。重なった自分の駒を選び直してしまわない
    const t = was !== null ? this.target(x, y) : null;
    const mine = typeof t === 'number' ? null : this.piece(x, y), no = typeof t === 'number' ? null : this.noEntry(x, y, mine);
    const from = no === null ? mine : null;
    this.down = { id: e.pointerId, x, y, from, was, no, drag: false };
    if (from !== null && from !== was) {
      const open = this.rules.targets(from).length > 0, shut = open ? [] : this.barred(from).filter((b) => b.mark);
      if (open || shut.length) {
        this.select(from);
        uiSound('piece_lift');
        // 動くとキングが取られるので、1歩も動けない駒。押しただけで、わけを話す
        if (!open && this.rules.why!()!.pieceAt(from)!.type !== 'k') this.explain(from, shut[0].to);
      } else {
        this.select(null);
        this.rules.onStuck?.(from);
        this.down.from = null;
      }
    }
  }
  private piece(x: number, y: number): Square | null {
    return this.rules ? pickPiece(x, y, this.rules.mine().map((s) => this.spot(s, true))) : null;
  }
  private target(x: number, y: number): Square | 'unsure' | null {
    if (this.sel === null || !this.rules) return null;
    return pickTarget(x, y, this.rules.targets(this.sel).map((t) => this.spot(t.to, t.capture)));
  }
  /** 押した所が✕のマスなら、そのマス。手前の自分の駒の頭が重なっていれば、近いほうをとる */
  private noEntry(x: number, y: number, mine: Square | null): Square | null {
    if (this.sel === null) return null;
    const l = this.barred(this.sel).map((b) => this.spot(b.to, true)), sq = pickTarget(x, y, l);
    if (typeof sq !== 'number') return null;
    const d = gap(x, y, l.find((s) => s.sq === sq)!);
    return mine === null || (mine === this.sel ? d < 0.5 : d < gap(x, y, this.spot(mine, true))) ? sq : null;
  }
  private onDrag(e: PointerEvent): void {
    const d = this.down;
    if (!d || e.pointerId !== d.id) return;
    const [x, y] = this.pos(e);
    if (!d.drag && d.from !== null && this.sel === d.from && Math.hypot(x - d.x, y - d.y) > 14) d.drag = true;
    if (d.drag) this.v.drag(d.from!, x, y);
  }
  private onUp(e: PointerEvent): void {
    const d = this.down;
    if (!d || e.pointerId !== d.id) return;
    this.down = null;
    if (!this.enabled || !this.rules) return void (d.drag && this.v.drop(d.from!));
    const [x, y] = this.pos(e);
    if (d.drag) {
      const t = this.target(x, y);
      if (typeof t === 'number') {
        this.go(d.from!, t);
        return;
      }
      this.v.drop(d.from!);
      const no = this.noEntry(x, y, null);
      if (no !== null) this.explain(d.from!, no);
      return;
    }
    // 押してから指が大きくずれたら、迷って離したとみなして何もしない
    if (Math.hypot(x - d.x, y - d.y) > 26) return;
    if (d.from !== null) {
      if (d.from === d.was) this.select(null); // 同じ駒をもう一度押すと、選ぶのをやめる
      return;
    }
    if (d.was === null) return;
    if (d.no !== null) return this.explain(d.was, d.no);
    const t = this.target(d.x, d.y);
    if (typeof t === 'number') this.go(this.sel!, t);
    else if (t === 'unsure') this.rules.onUnsure?.();
    else this.select(null);
  }
  private go(from: Square, to: Square): void {
    this.rules!.onMove(from, to);
  }
  private cancelDrag(): void {
    const d = this.down;
    this.down = null;
    if (d?.drag) this.v.drop(d.from!);
  }

  update(dt: number): void {
    this.b3.update(dt);
  }
  dispose(): void {
    this.app.props.use(null);
    this.off.forEach((f) => f());
    this.b3.dispose();
    this.b2.dispose();
  }
}
