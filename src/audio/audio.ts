import { ASSET_BASE } from '../core/assets';
import { clamp } from '../core/math';

interface BgmDef {
  src: string;
  loopLength: number;
  gain: number;
}
interface JingleDef {
  src: string;
  gain: number;
  duration: number;
}
interface SfxDef {
  src: string[];
  gain: number;
  loop?: boolean;
  loopLength?: number;
}
interface Manifest {
  bgm: Record<string, BgmDef>;
  jingle: Record<string, JingleDef>;
  sfx: Record<string, SfxDef>;
}

export type BgmName = 'title' | 'rome_walk' | 'match_calm' | 'match_tense' | 'lifting' | 'talk_warm';
export type JingleName = 'win' | 'lose' | 'draw' | 'lesson_clear' | 'ticket' | 'chapter' | 'lift_win' | 'lift_lose';

export interface SfxOptions {
  gain?: number;
  rate?: number;
  /** -1 左 … +1 右 */
  pan?: number;
  /** 何番目の音を使うか。省略時は直前と違うものを選ぶ */
  index?: number;
  delay?: number;
}

interface Track {
  name: string;
  gain: GainNode;
  next: number;
  loop: number;
  timer: number;
  buffer: AudioBuffer;
  stopped: boolean;
}

/**
 * 音の管理。どの音も用意できていなければ黙って何もしない（音が無くても遊べる）。
 * 曲は尾を引いたまま次のくり返しに重ねるので、継ぎ目で音が切れない。
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private bgmBus!: GainNode;
  private duck!: GainNode;
  private sfxBus!: GainNode;
  private man: Manifest | null = null;
  private raw = new Map<string, Promise<ArrayBuffer>>();
  private sfxBuf = new Map<string, AudioBuffer[]>();
  private bgmBuf = new Map<string, Promise<AudioBuffer>>();
  private tracks: Track[] = [];
  private ambient = new Map<string, { gain: GainNode; want: number; track: Track | null; starting: boolean }>();
  private last = new Map<string, number>();
  private wantBgm: { names: string[]; fade: number } | null = null;
  private tension = 0;
  private vol = { master: 1, bgm: 0.8, sfx: 1 };
  private hidden = false;
  private ready: Promise<void> | null = null;

  private inited: Promise<void> | null = null;

  /** 目録だけ先に読む。音源は preload で取り寄せ、最初の操作のあとに展開する */
  init(): Promise<void> {
    return (this.inited ??= (async () => {
      try {
        this.man = (await (await fetch(`${ASSET_BASE}audio/manifest.json`)).json()) as Manifest;
      } catch {
        this.man = null;
      }
      // 目録より先に最初のタップが来ていたら、待たせていた曲をここで始める
      if (this.ctx) this.startWanted();
    })());
  }
  /** 効果音と、はじめに流す曲を取り寄せておく */
  async preload(...names: BgmName[]): Promise<void> {
    await this.init();
    for (const s of Object.values(this.man?.sfx ?? {})) for (const f of s.src) void this.fetch(f).catch(() => undefined);
    this.prefetch(...names);
  }

  private fetch(src: string): Promise<ArrayBuffer> {
    let p = this.raw.get(src);
    if (!p) {
      p = fetch(`${ASSET_BASE}audio/${src}`).then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.arrayBuffer();
      });
      p.catch(() => this.raw.delete(src));
      this.raw.set(src, p);
    }
    return p;
  }

  /** 端末の決まりで、音は最初のタップの中でしか始められない */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state !== 'running' && !this.hidden) void this.ctx.resume().catch(() => undefined);
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      const c = new AC({ latencyHint: 'interactive' });
      this.ctx = c;
      this.master = c.createGain();
      const lim = c.createDynamicsCompressor();
      lim.threshold.value = -9;
      lim.ratio.value = 6;
      lim.attack.value = 0.004;
      lim.release.value = 0.18;
      this.master.connect(lim).connect(c.destination);
      this.bgmBus = c.createGain();
      this.duck = c.createGain();
      this.sfxBus = c.createGain();
      this.bgmBus.connect(this.duck).connect(this.master);
      this.sfxBus.connect(this.master);
      this.applyVolumes(0);
      void c.resume().catch(() => undefined);
      this.ready = this.decodeAll();
      this.startWanted();
    } catch {
      this.ctx = null;
    }
  }

  private async decodeAll(): Promise<void> {
    await this.init();
    if (!this.man || !this.ctx) return;
    const c = this.ctx;
    for (const [name, d] of Object.entries(this.man.sfx)) {
      const out: AudioBuffer[] = [];
      for (const f of d.src) {
        try {
          out.push(await c.decodeAudioData(await this.fetch(f)));
          this.raw.delete(f); // 展開後の元データは手放す
        } catch {
          /* 1つ読めなくても続ける */
        }
      }
      this.sfxBuf.set(name, out);
    }
  }

  setVolumes(v: Partial<{ master: number; bgm: number; sfx: number }>): void {
    Object.assign(this.vol, v);
    this.applyVolumes(0.06);
  }
  private applyVolumes(t: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const set = (g: GainNode, x: number) => (t ? g.gain.setTargetAtTime(x, now, t) : (g.gain.value = x));
    set(this.master, this.vol.master ** 1.6);
    set(this.bgmBus, this.vol.bgm ** 1.6);
    set(this.sfxBus, this.vol.sfx ** 1.6);
  }

  // ---------------------------------------------------------------- 曲

  bgm(name: BgmName | null, fade = 1.2): void {
    this.setBgm(name ? [name] : [], fade);
  }
  /** 対局用: 同じ長さの2曲を重ね、緊張の度合いで混ぜる */
  matchBgm(fade = 1.2): void {
    this.tension = 0;
    this.setBgm(['match_calm', 'match_tense'], fade);
  }
  setTension(k: number): void {
    this.tension = clamp(k, 0, 1);
    if (!this.ctx) return;
    for (const t of this.tracks) if (!t.stopped) t.gain.gain.setTargetAtTime(this.levelOf(t.name), this.ctx.currentTime, 1.1);
  }

  private setBgm(names: string[], fade: number): void {
    // まだ鳴らせないうちは、最後に頼まれた曲を覚えておく
    if (!this.ctx || !this.man) {
      this.wantBgm = { names, fade };
      return;
    }
    this.startBgm(names, fade);
  }
  private startWanted(): void {
    const w = this.wantBgm;
    if (!w || !this.ctx || !this.man) return;
    this.wantBgm = null;
    this.startBgm(w.names, w.fade);
  }

  private levelOf(name: string): number {
    const g = this.man?.bgm[name]?.gain ?? 0.5;
    if (name === 'match_calm') return g * Math.cos((this.tension * Math.PI) / 2);
    if (name === 'match_tense') return g * Math.sin((this.tension * Math.PI) / 2);
    return g;
  }

  private startBgm(names: string[], fade: number): void {
    const c = this.ctx;
    if (!c || !this.man) return;
    const live = this.tracks.filter((t) => !t.stopped).map((t) => t.name);
    if (names.length === live.length && names.every((n) => live.includes(n))) return;
    this.bgmToken++;
    const token = this.bgmToken;
    for (const t of this.tracks) this.stopTrack(t, fade);
    if (!names.length) return;
    void Promise.all(names.map((n) => this.bgmBuffer(n)))
      .then((bufs) => {
        if (token !== this.bgmToken) return;
        const at = c.currentTime + 0.08;
        names.forEach((n, i) => {
          const g = c.createGain();
          g.gain.setValueAtTime(0, at);
          g.gain.linearRampToValueAtTime(this.levelOf(n), at + Math.max(0.05, fade * 0.7));
          g.connect(this.bgmBus);
          this.runTrack({ name: n, gain: g, next: at, loop: this.man!.bgm[n].loopLength, timer: 0, buffer: bufs[i], stopped: false });
        });
        // 使わなくなった曲の展開データを手放す（1曲で20MBを超えるため）
        for (const k of [...this.bgmBuf.keys()]) if (!names.includes(k)) this.bgmBuf.delete(k);
      })
      .catch(() => undefined);
  }
  private bgmToken = 0;

  private bgmBuffer(name: string): Promise<AudioBuffer> {
    let p = this.bgmBuf.get(name);
    if (!p) {
      const d = this.man!.bgm[name];
      p = this.fetch(d.src).then((b) => this.ctx!.decodeAudioData(b.slice(0)));
      p.catch(() => this.bgmBuf.delete(name));
      this.bgmBuf.set(name, p);
    }
    return p;
  }
  /** 次に使う曲を先に取り寄せておく */
  prefetch(...names: BgmName[]): void {
    for (const n of names) {
      const d = this.man?.bgm[n];
      if (d) void this.fetch(d.src).catch(() => undefined);
    }
  }

  private runTrack(t: Track): void {
    this.tracks.push(t);
    const tick = () => {
      if (t.stopped || !this.ctx) return;
      while (t.next < this.ctx.currentTime + 1.5) {
        const s = this.ctx.createBufferSource();
        s.buffer = t.buffer;
        s.connect(t.gain);
        s.start(Math.max(t.next, this.ctx.currentTime));
        t.next += t.loop;
      }
      t.timer = window.setTimeout(tick, 400);
    };
    tick();
  }
  private stopTrack(t: Track, fade: number): void {
    if (t.stopped || !this.ctx) return;
    t.stopped = true;
    clearTimeout(t.timer);
    const now = this.ctx.currentTime;
    t.gain.gain.cancelScheduledValues(now);
    t.gain.gain.setTargetAtTime(0, now, Math.max(0.02, fade / 3));
    window.setTimeout(() => {
      t.gain.disconnect();
      this.tracks = this.tracks.filter((x) => x !== t);
    }, fade * 1000 + 400);
  }

  /** 短い節目の曲。鳴っている間は背景の曲を下げる */
  jingle(name: JingleName, o: { duck?: number; delay?: number } = {}): number {
    const d = this.man?.jingle[name];
    if (!this.ctx || !d) return 0;
    const c = this.ctx;
    void this.fetch(d.src)
      .then((b) => c.decodeAudioData(b.slice(0)))
      .then((buf) => {
        const g = c.createGain();
        g.gain.value = d.gain;
        g.connect(this.sfxBus);
        const s = c.createBufferSource();
        s.buffer = buf;
        s.connect(g);
        const at = c.currentTime + (o.delay ?? 0.02);
        s.start(at);
        s.onended = () => g.disconnect();
        const k = o.duck ?? 0.18;
        this.duck.gain.cancelScheduledValues(at);
        this.duck.gain.setTargetAtTime(k, at, 0.08);
        this.duck.gain.setTargetAtTime(1, at + d.duration * 0.82, 0.5);
      })
      .catch(() => undefined);
    return d.duration;
  }

  // ---------------------------------------------------------------- 効果音

  sfx(name: string, o: SfxOptions = {}): void {
    const c = this.ctx, d = this.man?.sfx[name], b = this.sfxBuf.get(name);
    if (!c || !d || !b?.length || c.state !== 'running') return;
    let i = o.index ?? Math.floor(Math.random() * b.length);
    if (o.index === undefined && b.length > 1 && i === this.last.get(name)) i = (i + 1) % b.length;
    i = clamp(i, 0, b.length - 1);
    this.last.set(name, i);
    const s = c.createBufferSource();
    s.buffer = b[i];
    s.playbackRate.value = o.rate ?? 1;
    const g = c.createGain();
    g.gain.value = d.gain * (o.gain ?? 1);
    s.connect(g);
    let out: AudioNode = g;
    if (o.pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = clamp(o.pan, -1, 1);
      g.connect(p);
      out = p;
    }
    out.connect(this.sfxBus);
    s.onended = () => {
      g.disconnect();
      if (out !== g) out.disconnect();
    };
    s.start(c.currentTime + (o.delay ?? 0));
  }

  /** 環境音の大きさ 0..1。0 なら止める */
  ambience(name: string, level: number): void {
    const c = this.ctx, d = this.man?.sfx[name];
    if (!c || !d) return;
    let a = this.ambient.get(name);
    if (!a) {
      if (level <= 0.001) return;
      const g = c.createGain();
      g.gain.value = 0;
      g.connect(this.sfxBus);
      a = { gain: g, want: -1, track: null, starting: false };
      this.ambient.set(name, a);
    }
    if (!a.track && level > 0.001 && this.sfxBuf.get(name)?.[0]) {
      const g = c.createGain();
      g.connect(a.gain);
      const t: Track = { name, gain: g, next: c.currentTime + 0.05, loop: d.loopLength ?? this.sfxBuf.get(name)![0].duration, timer: 0, buffer: this.sfxBuf.get(name)![0], stopped: false };
      a.track = t;
      this.runTrack2(t);
    }
    if (Math.abs(a.want - level) > 0.004) {
      a.want = level;
      a.gain.gain.setTargetAtTime(d.gain * level, c.currentTime, 0.18);
    }
    if (level <= 0.001 && a.track) {
      a.track.stopped = true;
      clearTimeout(a.track.timer);
      const t = a.track;
      a.track = null;
      window.setTimeout(() => t.gain.disconnect(), 900);
    }
  }
  /** runTrack と同じくり返し。曲の一覧には入れない */
  private runTrack2(t: Track): void {
    this.runTrack(t);
    this.tracks = this.tracks.filter((x) => x !== t);
  }
  silenceAmbience(): void {
    for (const n of this.ambient.keys()) this.ambience(n, 0);
  }

  setHidden(h: boolean): void {
    this.hidden = h;
    if (!this.ctx) return;
    if (h) void this.ctx.suspend().catch(() => undefined);
    else void this.ctx.resume().catch(() => undefined);
  }

  get running(): boolean {
    return this.ctx?.state === 'running';
  }
  whenReady(): Promise<void> {
    return this.ready ?? Promise.resolve();
  }
}
