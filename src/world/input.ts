/** 指1本で歩く操作。どこでも押して動かせばスティック、短く触れればタップになる */
export interface MoveInput {
  /** 画面の右 +、奥 +。長さ 0..1 */
  x: number;
  y: number;
  active: boolean;
}

export const TAP_MS = 320;
export const TAP_PX = 12;
export const STICK_PX = 58;
/** 操作が戻ってから、この間(ms)に始まったタップは受けない。会話を送っていた指の余りで、歩き出したり話しかけたりしないため */
export const SETTLE_MS = 450;

export class WalkInput {
  readonly move: MoveInput = { x: 0, y: 0, active: false };
  private on = true;
  private since = performance.now();
  onTap?: (x: number, y: number) => void;
  onAction?: () => void;
  /** スティックの表示用: 起点と現在地。null なら隠す */
  onStick?: (s: { ox: number; oy: number; x: number; y: number } | null) => void;
  private id: number | null = null;
  private sx = 0;
  private sy = 0;
  private t0 = 0;
  private dragging = false;
  private keys = new Set<string>();
  private abort = new AbortController();

  constructor(el: HTMLElement) {
    const o = { signal: this.abort.signal };
    el.addEventListener('pointerdown', (e) => this.down(e), o);
    window.addEventListener('pointermove', (e) => this.moveTo(e), o);
    window.addEventListener('pointerup', (e) => this.up(e, true), o);
    window.addEventListener('pointercancel', (e) => this.up(e, false), o);
    window.addEventListener('keydown', (e) => this.key(e, true), o);
    window.addEventListener('keyup', (e) => this.key(e, false), o);
    window.addEventListener('blur', () => this.release(), o);
    el.addEventListener('contextmenu', (e) => e.preventDefault(), o);
  }

  get enabled(): boolean {
    return this.on;
  }
  set enabled(v: boolean) {
    if (v && !this.on) this.since = performance.now();
    this.on = v;
  }
  /** 操作が戻った直後。なぞって歩くのはすぐ効くが、タップはまだ受けない */
  get settling(): boolean {
    return performance.now() - this.since < SETTLE_MS;
  }

  private down(e: PointerEvent): void {
    if (!this.enabled || this.id !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    this.id = e.pointerId;
    this.sx = e.clientX;
    this.sy = e.clientY;
    this.t0 = e.timeStamp;
    this.dragging = false;
  }

  private moveTo(e: PointerEvent): void {
    if (e.pointerId !== this.id || !this.enabled) return;
    let dx = e.clientX - this.sx, dy = e.clientY - this.sy;
    let d = Math.hypot(dx, dy);
    if (!this.dragging) {
      if (d < TAP_PX) return;
      this.dragging = true;
    }
    if (d > STICK_PX * 1.35) {
      // 指が離れすぎたら起点を引き寄せ、切り返しをすぐ効かせる
      const k = 1 - (STICK_PX * 1.35) / d;
      this.sx += dx * k;
      this.sy += dy * k;
      dx = e.clientX - this.sx;
      dy = e.clientY - this.sy;
      d = Math.hypot(dx, dy);
    }
    const m = Math.min(1, d / STICK_PX);
    const s = d > 0 ? m / d : 0;
    const dead = m < 0.16 ? 0 : 1;
    this.move.x = dx * s * dead;
    this.move.y = -dy * s * dead;
    this.move.active = true;
    this.onStick?.({ ox: this.sx, oy: this.sy, x: this.sx + dx * s * STICK_PX, y: this.sy + dy * s * STICK_PX });
  }

  private up(e: PointerEvent, ok: boolean): void {
    if (e.pointerId !== this.id) return;
    const tap = ok && !this.dragging && e.timeStamp - this.t0 < TAP_MS && this.t0 - this.since >= SETTLE_MS;
    const { sx, sy } = this;
    this.release();
    if (tap && this.enabled) this.onTap?.(sx, sy);
  }

  /** 入力を手放す。場面の切り替わりで、押しっぱなしの指が残らないようにする */
  release(): void {
    this.id = null;
    this.dragging = false;
    this.keys.clear();
    this.move.x = this.move.y = 0;
    this.move.active = false;
    this.onStick?.(null);
  }

  private key(e: KeyboardEvent, on: boolean): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    const k = e.code;
    if (/^(Arrow(Up|Down|Left|Right)|Key[WASD]|Shift(Left|Right))$/.test(k)) {
      if (!this.enabled) return;
      if (on) this.keys.add(k);
      else this.keys.delete(k);
      if (k.startsWith('Arrow')) e.preventDefault();
      this.fromKeys();
    } else if (on && !e.repeat && (k === 'KeyE' || k === 'Space' || k === 'Enter') && this.enabled) {
      if (t && t.tagName === 'BUTTON') return;
      e.preventDefault();
      this.onAction?.();
    }
  }

  private fromKeys(): void {
    const h = (a: string, b: string) => (this.keys.has(a) || this.keys.has(b) ? 1 : 0);
    let x = h('ArrowRight', 'KeyD') - h('ArrowLeft', 'KeyA');
    let y = h('ArrowUp', 'KeyW') - h('ArrowDown', 'KeyS');
    const l = Math.hypot(x, y);
    const slow = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 0.45 : 1;
    if (l > 0) {
      x = (x / l) * slow;
      y = (y / l) * slow;
    }
    this.move.x = x;
    this.move.y = y;
    this.move.active = l > 0;
  }

  dispose(): void {
    this.abort.abort();
  }
}
