import * as THREE from 'three';
import { AutoScale } from './autoscale';
import { probe } from './pictures';

export type Quality = 'auto' | 'high' | 'mid' | 'low';

export interface FrameReport {
  frames: number;
  seconds: number;
  fpsAvg: number;
  /** 遅いほうから1%のこまの平均 fps */
  fps1Low: number;
  /** 33.4ms(30fps)を超えたこまの割合 */
  over33: number;
  /** 17.5ms(60fps)を超えたこまの割合 */
  over17: number;
  cpuAvg: number;
  cpuMax: number;
  calls: number;
  tris: number;
  width: number;
  height: number;
  scale: number;
  /** 画質「自動」が、はかり終わりに何割の細かさで描いていたか */
  fineness: number;
}

/** こま間隔の記録。計測の開始・終了と、画面の負荷調整に使う */
export class FrameMeter {
  private dt: number[] = [];
  private cpu: number[] = [];
  private calls = 0;
  private tris = 0;
  reset(): void {
    this.dt = [];
    this.cpu = [];
    this.calls = this.tris = 0;
  }
  add(intervalMs: number, cpuMs: number, calls: number, tris: number): void {
    // タブが隠れていた間などの大きな空白は計測に入れない
    if (intervalMs > 1000) return;
    this.dt.push(intervalMs);
    this.cpu.push(cpuMs);
    this.calls = Math.max(this.calls, calls);
    this.tris = Math.max(this.tris, tris);
    if (this.dt.length > 20000) {
      this.dt.splice(0, 10000);
      this.cpu.splice(0, 10000);
    }
  }
  report(g: Gfx): FrameReport {
    const n = this.dt.length || 1;
    const sum = this.dt.reduce((a, b) => a + b, 0) || 1;
    const sorted = [...this.dt].sort((a, b) => b - a);
    const k = Math.max(1, Math.round(n / 100));
    const worst = sorted.slice(0, k).reduce((a, b) => a + b, 0) / k || 1;
    return {
      frames: n,
      seconds: sum / 1000,
      fpsAvg: (1000 * n) / sum,
      fps1Low: 1000 / worst,
      over33: this.dt.filter((x) => x > 33.4 + 1).length / n,
      over17: this.dt.filter((x) => x > 17.5 + 1).length / n,
      cpuAvg: this.cpu.reduce((a, b) => a + b, 0) / n,
      cpuMax: Math.max(0, ...this.cpu.slice(-6000)),
      calls: this.calls,
      tris: this.tris,
      width: g.renderer.domElement.width,
      height: g.renderer.domElement.height,
      scale: g.scale,
      fineness: g.fineness,
    };
  }
}

/** 60fps を狙う場面で、この端末にちょうどよかった段。次に開いたとき、出だしから使う。旅の記録とは別に、端末に置く */
const FINE = 'frank-chess-fine60';
function recall(): number {
  try {
    return Number(localStorage.getItem(FINE)) || 0;
  } catch {
    return 0;
  }
}
function remember(level: number): void {
  try {
    if (level) localStorage.setItem(FINE, String(level));
    else localStorage.removeItem(FINE);
  } catch {
    /* 書けない端末では、開くたびに調べ直す */
  }
}

/**
 * 幕を上げてよいか。初めて映る物は、描く用意に時間がかかり、はじめの数こまだけ遅くなる。
 * ms は、場面を替えてからのこまの間隔。続けて3こま、いちばん速いこまと同じくらいで描けたら、落ちついたとみなす
 */
export function calm(ms: readonly number[]): boolean {
  if (ms.length < 4) return false;
  const best = Math.min(...ms.slice(1));
  return ms.slice(-3).every((x) => x <= Math.max(24, best * 1.4));
}

const CAP: Record<Quality, number> = { auto: 2, high: 2, mid: 1.5, low: 1 };

export class Gfx {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  readonly meter = new FrameMeter();
  width = 1;
  height = 1;
  /** 画面1pxあたりの描画px */
  scale = 1;
  quality: Quality;
  private fps = 45;
  /** 目標ごとの調整係。リフティングと街歩きでは、ちょうどよい細かさが違うので、別々に覚えておく */
  private autos = new Map<number, AutoScale>();
  private dirty = false;
  onResize?: (w: number, h: number) => void;

  constructor(
    private host: HTMLElement,
    quality: Quality,
  ) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.info.autoReset = false;
    probe(this.renderer);
    this.renderer.setClearColor('#5e9be9', 1);
    this.canvas = this.renderer.domElement;
    this.canvas.id = 'stage';
    host.prepend(this.canvas);
    this.resize();
    // 描画先の大きさを変えると画面が消えるので、必ず次のこまを描く直前に変える
    const ro = new ResizeObserver(() => (this.dirty = true));
    ro.observe(host);
    window.addEventListener('orientationchange', () => setTimeout(() => (this.dirty = true), 250));
  }

  /** こまの先頭で呼ぶ。大きさの変化と自動調整を、描く前にまとめて反映する */
  begin(intervalMs: number): void {
    this.adapt(intervalMs);
    if (this.dirty) {
      this.dirty = false;
      this.resize();
    }
  }

  /** 自動調整の目標。街歩きや対局は 45、リフティング中は 60 を狙う */
  get targetFps(): number {
    return this.fps;
  }
  set targetFps(v: number) {
    if (v === this.fps) return;
    this.fps = v;
    this.dirty = true;
  }
  private get auto(): AutoScale {
    let a = this.autos.get(this.fps);
    if (!a) this.autos.set(this.fps, (a = new AutoScale(this.fps > 45 ? Math.max(this.autos.get(45)?.level ?? 0, recall()) : 0)));
    return a;
  }

  get portrait(): boolean {
    return this.height > this.width * 0.95;
  }

  /** 画質「自動」が、いま何割の細かさで描いているか */
  get fineness(): number {
    return this.quality === 'auto' ? this.auto.scale : 1;
  }

  /** 場面が見え始めた。ここからの速さで、細かさを決める */
  fresh(): void {
    this.auto.fresh();
  }

  setQuality(q: Quality): void {
    this.quality = q;
    this.autos.clear();
    remember(0);
    this.dirty = true;
  }

  private resize(): void {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    const s = Math.min(window.devicePixelRatio || 1, CAP[this.quality]) * this.auto.scale;
    const moved = w !== this.width || h !== this.height;
    if (!moved && Math.abs(s - this.scale) < 1e-3) return;
    this.width = w;
    this.height = h;
    this.scale = s;
    this.renderer.setPixelRatio(s);
    this.renderer.setSize(w, h);
    if (moved) this.onResize?.(w, h);
  }

  /** 画質「自動」: 重ければ内部解像度を下げ、しばらく余裕が続けば戻す */
  private adapt(intervalMs: number): void {
    if (this.quality !== 'auto' || !this.auto.feed(intervalMs, this.fps)) return;
    this.resize();
    if (this.fps > 45) remember(this.auto.level);
  }
}
