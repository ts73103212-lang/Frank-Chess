import type { Color, Move, Piece, PieceType, Square } from '../chess/types';
import { h } from '../ui/dom';
import type { BoardView, Marks } from './board3d';

const COL: Record<PieceType, number> = { k: 0, q: 1, r: 2, b: 3, n: 4, p: 5 };
/** 駒の絵。会話・取った駒・昇格の選択でも使う */
export const pieceIcon = (type: PieceType, color: Color, cls = ''): HTMLElement =>
  h('i', { class: `pc ${cls}`, style: { backgroundPosition: `${COL[type] * 20}% ${color === 'w' ? 0 : 100}%` } });

const CHEESE = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M4 25 33 8c3 4 4 8 4 13v11H4z" fill="#ffb52e"/><path d="M4 25h33v7H4z" fill="#f29a12"/><path d="M33 8c3 4 4 8 4 13v11h-3V20c0-4-1-8-4-10.300z" fill="#d4421f"/><circle cx="24" cy="18" r="2.600" fill="#d97a08"/><circle cx="16" cy="28.500" r="2" fill="#c96a04"/><circle cx="26" cy="28.500" r="1.600" fill="#c96a04"/></svg>';

export const PIECE_NAME: Record<PieceType, string> = { k: 'キング', q: 'クイーン', r: 'ルーク', b: 'ビショップ', n: 'ナイト', p: 'ポーン' };

/** 真上から見た盤。読みやすさ最優先で、マスは1辺44px以上を確保する */
export class Board2D implements BoardView {
  readonly root = h('div', { class: 'b2', role: 'img', 'aria-label': 'チェス盤' });
  private cells: HTMLElement[] = [];
  private layer = h('div', { class: 'pcs' });
  private svg: SVGSVGElement;
  private men = new Map<Square, HTMLElement>();
  private flip_ = false;
  private rect = { x: 0, y: 0, s: 40 };
  private sel: Square | null = null;

  constructor() {
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('viewBox', '0 0 8 8');
    for (let i = 0; i < 64; i++) this.root.append(h('div', { class: 'sq' }));
    this.root.append(this.layer, this.svg);
    this.relabel();
  }

  get flip(): boolean {
    return this.flip_;
  }
  set flip(v: boolean) {
    if (v === this.flip_) return;
    this.flip_ = v;
    this.relabel();
    for (const [sq, e] of this.men) this.put(e, sq);
  }

  private xy(sq: Square): [number, number] {
    const f = sq & 7, r = sq >> 3;
    return this.flip_ ? [7 - f, r] : [f, 7 - r];
  }

  private relabel(): void {
    const el = [...this.root.querySelectorAll<HTMLElement>('.sq')];
    this.cells = [];
    for (let sq = 0; sq < 64; sq++) {
      const [x, y] = this.xy(sq), e = el[y * 8 + x], f = sq & 7, r = sq >> 3;
      this.cells[sq] = e;
      e.className = `sq ${(f + r) % 2 === 0 ? 'd' : ''}`;
      e.replaceChildren(...(y === 7 ? [h('small', { class: 'f' }, 'abcdefgh'[f])] : []), ...(x === 0 ? [h('small', { class: 'r' }, r + 1)] : []));
    }
  }

  /** 画面の中での場所。size は盤の1辺(px) */
  layout(x: number, y: number, size: number): void {
    this.rect = { x, y, s: size / 8 };
    Object.assign(this.root.style, { left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px` });
  }

  private put(e: HTMLElement, sq: Square): void {
    const [x, y] = this.xy(sq);
    e.style.translate = `${x * 100}% ${y * 100}%`; // transform だと、持ち上げの拡大が位置にもかかってしまう
  }

  set(board: readonly (Piece | null)[]): void {
    this.layer.replaceChildren();
    this.men.clear();
    board.forEach((p, sq) => {
      if (!p) return;
      const e = pieceIcon(p.type, p.color);
      this.men.set(sq, e);
      this.put(e, sq);
      this.layer.append(e);
    });
  }

  private shift(from: Square, to: Square): HTMLElement | undefined {
    const e = this.men.get(from);
    if (!e) return undefined;
    e.style.transition = '';
    const old = this.men.get(to);
    if (old && old !== e) setTimeout(() => old.remove(), 150);
    this.men.delete(from);
    this.men.set(to, e);
    this.put(e, to);
    return e;
  }

  move(m: Move): number {
    if (m.enPassant && m.capturedSquare !== undefined) {
      const e = this.men.get(m.capturedSquare);
      this.men.delete(m.capturedSquare);
      if (e) setTimeout(() => e.remove(), 150);
    }
    const e = this.shift(m.from, m.to);
    if (m.promotion && e) setTimeout(() => (e.style.backgroundPosition = `${COL[m.promotion!] * 20}% ${m.color === 'w' ? 0 : 100}%`), 190);
    if (m.castle) {
      const r = m.color === 'w' ? 0 : 56;
      this.shift(r + (m.castle === 'K' ? 7 : 0), r + (m.castle === 'K' ? 5 : 3));
    }
    return 0.2;
  }
  hop(from: Square, to: Square): number {
    this.shift(from, to);
    return 0.2;
  }

  drag(sq: Square, x: number, y: number): void {
    const e = this.men.get(sq), s = this.rect.s;
    if (!e) return;
    e.style.transition = 'none';
    e.style.translate = `${x - this.rect.x - s / 2}px ${y - this.rect.y - s * 0.8}px`;
  }
  drop(sq: Square): void {
    const e = this.men.get(sq);
    if (!e) return;
    e.style.transition = '';
    this.put(e, sq);
  }
  treats(at: readonly Square[]): void {
    this.root.querySelectorAll('.cheese').forEach((e) => e.remove());
    for (const sq of at) {
      const e = h('i', { class: 'cheese', html: CHEESE });
      this.put(e, sq);
      this.layer.prepend(e);
    }
  }

  mark(m: Marks): void {
    const base = (sq: Square) => `sq ${((sq & 7) + (sq >> 3)) % 2 === 0 ? 'd' : ''}`;
    this.cells.forEach((e, sq) => (e.className = base(sq)));
    const on = (sq: Square | null | undefined, c: string) => {
      if (sq !== null && sq !== undefined && sq >= 0) this.cells[sq]?.classList.add(...c.split(' '));
    };
    m.last?.forEach((s) => on(s, 'last'));
    on(m.check, 'chk');
    on(m.sel, 'sel');
    m.dots?.forEach((s) => on(s, 'dot'));
    m.rings?.forEach((s) => on(s, 'ring'));
    m.no?.forEach((s) => on(s, this.men.has(s) ? 'no low' : 'no'));
    m.warn?.forEach((s) => on(s, 'warn'));
    m.hint?.forEach((s) => on(s, 'hint'));
    const sel = m.sel ?? null;
    if (sel !== this.sel) {
      if (this.sel !== null) this.men.get(this.sel)?.classList.remove('lift');
      this.sel = sel;
    }
    for (const e of this.men.values()) e.classList.remove('lift');
    if (sel !== null) this.men.get(sel)?.classList.add('lift');
    this.svg.replaceChildren();
    if (m.arrow) {
      const [ax, ay] = this.xy(m.arrow.from), [bx, by] = this.xy(m.arrow.to);
      const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, nx = -uy, ny = ux;
      const p = (t: number, s: number) => `${ax + 0.5 + ux * t + nx * s},${ay + 0.5 + uy * t + ny * s}`;
      const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      const e = l - 0.12, k = e - 0.46;
      poly.setAttribute('points', [p(0.28, 0.1), p(k, 0.1), p(k, 0.29), p(e, 0), p(k, -0.29), p(k, -0.1), p(0.28, -0.1)].join(' '));
      poly.setAttribute('fill', m.arrow.tone === 'warn' ? '#e02a14' : '#1373d8');
      poly.setAttribute('opacity', '0.8');
      this.svg.append(poly);
    }
  }

  screen(sq: Square): { x: number; y: number; size: number } {
    const [x, y] = this.xy(sq), s = this.rect.s;
    return { x: this.rect.x + (x + 0.5) * s, y: this.rect.y + (y + 0.5) * s, size: s };
  }
  screenTop(sq: Square): { x: number; y: number } {
    return this.screen(sq);
  }
  update(): void {
    /* 動きは CSS に任せる */
  }
  dispose(): void {
    this.root.remove();
  }
}
