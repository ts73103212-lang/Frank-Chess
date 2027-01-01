import * as THREE from 'three';
import { type AutoScale, type Memo, type Scene, Tuners } from './autoscale';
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

/** ちょうどよかった細かさの覚え書き。旅の記録とは別に、端末に置く。書けない端末では、開くたびに調べ直す */
const memo: Memo = {
  get: (k) => {
    try {
      const v = localStorage.getItem(k);
      return v === null ? null : Number(v) || 0;
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, String(v));
    } catch {
      /* 覚えなくても遊べる */
    }
  },
};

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
  private tuners: Tuners;
  private near = false;
  private seated = false;
  private dirty = false;
  onResize?: (w: number, h: number) => void;

  constructor(
    private host: HTMLElement,
    quality: Quality,
    touch = false,
  ) {
    this.quality = quality;
    this.tuners = new Tuners(memo, touch);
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

  /** こまの先頭で呼ぶ。大きさの変化と自動調整を、描く前にまとめて反映する。hold の間（幕の裏の読みこみ）は、遅くても細かさを変えない */
  begin(intervalMs: number, hold = false): void {
    if (this.quality !== 'auto') this.tuners.throttle.feed(intervalMs, !hold);
    else if (this.tuners.feed(this.scene, intervalMs, this.fps, hold)) this.resize();
    if (this.dirty) {
      this.dirty = false;
      this.resize();
    }
  }

  /** 端末が、こまを30fpsに抑えているか（iPhone の低電力モードなど） */
  get capped(): boolean {
    return this.tuners.throttle.on;
  }
  /** 抑えられているかを確かめている。このこまは、描かないこと */
  get resting(): boolean {
    return this.tuners.throttle.asking;
  }

  /** 自動調整の目標。街歩き・会話・対局は 45、リフティング中は 60 を狙う */
  get targetFps(): number {
    return this.fps;
  }
  set targetFps(v: number) {
    if (v === this.fps) return;
    this.fps = v;
    this.dirty = true;
  }
  /** 犬に寄って話しているか。会話は、街歩きとは別の細かさで描く */
  set closeUp(on: boolean) {
    if (on === this.near) return;
    this.near = on;
    this.auto.fresh();
    this.dirty = true;
  }
  /** 盤に向かっているか。対局も、街歩きとは別の細かさで描く */
  set board(on: boolean) {
    if (on === this.seated) return;
    this.seated = on;
    this.auto.fresh();
    this.dirty = true;
  }
  private get scene(): Scene {
    return this.fps > 45 ? 'lift' : this.near ? 'talk' : this.seated ? 'board' : 'walk';
  }
  private get auto(): AutoScale {
    return this.tuners.of(this.scene);
  }

  get portrait(): boolean {
    return this.height > this.width * 0.95;
  }

  /** 画質「自動」が、いま何割の細かさで描いているか */
  get fineness(): number {
    return this.quality === 'auto' ? this.auto.scale : 1;
  }

  /** 新しい場面が見え始めた。ここからの速さで、細かさを決める */
  fresh(): void {
    this.auto.renew();
  }

  setQuality(q: Quality): void {
    this.quality = q;
    this.tuners.clear();
    this.dirty = true;
  }

  private resize(): void {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    const s = Math.min(window.devicePixelRatio || 1, CAP[this.quality]) * this.fineness;
    const moved = w !== this.width || h !== this.height;
    if (!moved && Math.abs(s - this.scale) < 1e-3) return;
    this.width = w;
    this.height = h;
    this.scale = s;
    this.renderer.setPixelRatio(s);
    this.renderer.setSize(w, h);
    // 大きさを変えると画面が消える。描くのを休んでいる途中でも、このこまは描く
    this.tuners.throttle.drop();
    if (moved) this.onResize?.(w, h);
  }
}
