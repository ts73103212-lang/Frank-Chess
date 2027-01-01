import { ASSET_BASE } from '../core/assets';
import { clamp } from '../core/math';

interface BgmDef {
  src: string;
  loopLength: number;
  gain: number;
  bpm?: number;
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

/** 曲の名前。街だけの曲は、その街の audio/<街>.json が足す */
export type BgmName = string;
export type JingleName = 'win' | 'lose' | 'draw' | 'lesson_clear' | 'ticket' | 'chapter' | 'lift_win' | 'lift_lose' | 'paw' | 'gate' | 'duel';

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
  /** いま鳴っている（または、つぎに鳴る）音源 */
  playing: Set<AudioBufferSourceNode>;
}

/** 環境音。近づいてから展開し、離れてしばらくしたら手放す（10秒で4MBほどになるため） */
interface Ambient {
  gain: GainNode;
  want: number;
  track: Track | null;
  loading: boolean;
  /** 聞こえなくなってから、手放すまでの時計 */
  idle: number;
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
  /** 曲だけを引く（quiet） */
  private soft!: GainNode;
  private sfxBus!: GainNode;
  private man: Manifest | null = null;
  private raw = new Map<string, Promise<ArrayBuffer>>();
  private sfxBuf = new Map<string, AudioBuffer[]>();
  private bgmBuf = new Map<string, Promise<AudioBuffer>>();
  private tracks: Track[] = [];
  private ambient = new Map<string, Ambient>();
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
      for (let n = 0; n < 3 && !this.man; n++) {
        if (n) await new Promise((r) => setTimeout(r, 300 * n * n));
        this.man = await fetch(`${ASSET_BASE}audio/manifest.json`).then((r) => r.json() as Promise<Manifest>).catch(() => null);
      }
      // 読めなければ、つぎに音がいるとき（タップ、街の入口）に、もう一度取りに行く
      if (!this.man) this.inited = null;
      // 目録より先に最初のタップが来ていたら、待たせていた曲をここで始める
      else if (this.ctx) {
        this.startWanted();
        this.ready = this.decodeAll();
      }
    })());
  }
  private towns = new Map<string, Promise<void>>();
  /** 街だけの曲と効果音を足す。audio/<街>.json は、目録(manifest.json)と同じ形 */
  town(id: string): Promise<void> {
    let p = this.towns.get(id);
    if (!p) this.towns.set(id, (p = this.addTown(id)));
    return p;
  }
  private async addTown(id: string): Promise<void> {
    await this.init();
    try {
      if (!this.man) throw new Error('目録が無い');
      const m = (await (await fetch(`${ASSET_BASE}audio/${id}.json`)).json()) as Partial<Manifest>;
      Object.assign(this.man.bgm, m.bgm);
      Object.assign(this.man.sfx, m.sfx);
      Object.assign(this.man.jingle, m.jingle);
      // もう音を出し始めていれば、足した分もここで使える形にする
      if (this.ctx && this.ready) this.ready = this.ready.then(() => this.decode(m.sfx ?? {}));
    } catch {
      this.towns.delete(id);
    }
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
      void this.init();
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
      this.soft = c.createGain();
      this.bgmBus.connect(this.duck).connect(this.soft).connect(this.master);
      this.sfxBus.connect(this.master);
      this.applyVolumes(0);
      void c.resume().catch(() => undefined);
      if (this.man) this.ready = this.decodeAll();
      else void this.init();
      this.startWanted();
    } catch {
      this.ctx = null;
    }
  }

  private all: Promise<void> | null = null;
  private decodeAll(): Promise<void> {
    return (this.all ??= this.decode(this.man!.sfx));
  }
  private async decode(sfx: Manifest['sfx']): Promise<void> {
    const c = this.ctx;
    if (!c) return;
    for (const [name, d] of Object.entries(sfx)) {
      if (d.loop) continue; // 環境音は、使う所に来てから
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
  /** 対局用。緊張の度合いで変わる曲。名前を渡さなければ、いつもの対局の曲 */
  matchBgm(name: BgmName = 'match_calm', fade = 1.2): void {
    this.tension = 0;
    this.setBgm([name], fade);
  }
  /**
   * いっしょに鳴らす層。match_calm と match_tense は、緊張で入れ替わる。
   * <曲>_hot のある曲は、もとの曲を鳴らしたまま、緊張するほど _hot を重ねる（長さ・小節・和音は、もとの曲と同じ）
   */
  private layers(names: readonly string[]): string[] {
    return names.flatMap((n) => (n === 'match_calm' ? [n, 'match_tense'] : this.man?.bgm[`${n}_hot`] ? [n, `${n}_hot`] : [n]));
  }
  setTension(k: number): void {
    this.tension = clamp(k, 0, 1);
    if (!this.ctx) return;
    for (const t of this.tracks) if (!t.stopped) t.gain.gain.setTargetAtTime(this.levelOf(t.name), this.ctx.currentTime, 1.1);
  }

  /** 曲だけを k 倍の大きさにする（1 でもとどおり）。sec は、うつる速さ。効果音はそのまま */
  quiet(k: number, sec = 0.5): void {
    if (this.ctx) this.soft.gain.setTargetAtTime(k, this.ctx.currentTime, sec);
  }

  /** 重ねる曲。長さも小節も同じ曲をいっしょに始めて、下から n 段だけ聞かせる（はじめは 0 段 = 何も聞こえない） */
  stems(names: readonly BgmName[]): void {
    this.stack = [...names];
    this.depth_ = 0;
    this.setBgm(this.stack, 0.4);
  }
  /**
   * 下から何段めまで聞かせるか。上がるときは、つぎの小節の頭から入る。下がるときは、ゆっくり遠のく。
   * はじめて聞かせるときは、曲も頭から始める（それまでは、聞こえないまま流れている）
   */
  depth(n: number): void {
    const was = this.depth_, c = this.ctx, t = this.stemTime;
    if (n === was) return;
    this.depth_ = n;
    if (!c) return;
    const now = c.currentTime, bar = 240 / (this.man?.bgm[this.stack[0]]?.bpm ?? 120), wait = t === null ? 0 : (((-t % bar) + bar) % bar);
    for (const k of this.tracks.filter((x) => !x.stopped && this.stack.includes(x.name))) {
      const v = this.levelOf(k.name);
      if (!was && t !== null) {
        this.stopTrack(k, 0);
        this.runTrack({ ...k, gain: this.gainAt(v), next: now + wait, stopped: false, playing: new Set() });
        continue;
      }
      k.gain.gain.cancelScheduledValues(now);
      k.gain.gain.setTargetAtTime(v, n > was ? now + Math.max(0, wait - 0.1) : now, n > was ? 0.25 : 1.6);
    }
  }
  private gainAt(v: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.value = v;
    g.connect(this.bgmBus);
    return g;
  }
  private stack: string[] = [];
  private depth_ = 0;
  private began: number | null = null;
  /** 重ねる曲が始まってからの秒。まだ鳴っていなければ null。効果音を、曲の拍に合わせるのに使う */
  get stemTime(): number | null {
    return this.ctx && this.began !== null ? this.ctx.currentTime - this.began : null;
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
    const g = this.man?.bgm[name]?.gain ?? 0.5, floor = this.stack.indexOf(name);
    if (floor >= 0) return floor < this.depth_ ? g : 0;
    if (name === 'match_calm') return g * Math.cos((this.tension * Math.PI) / 2);
    if (name === 'match_tense' || name.endsWith('_hot')) return g * Math.sin((this.tension * Math.PI) / 2);
    return g;
  }

  private startBgm(names: string[], fade: number): void {
    const c = this.ctx;
    if (!c || !this.man) return;
    const live = this.tracks.filter((t) => !t.stopped).map((t) => t.name), want = this.layers(names);
    if (want.length === live.length && want.every((n) => live.includes(n))) return;
    this.bgmToken++;
    this.began = null;
    const token = this.bgmToken;
    for (const t of this.tracks) this.stopTrack(t, fade);
    if (!names.length) return;
    // 街の目録がまだ届いていなければ、届いてから
    void Promise.all(this.towns.values())
      .then(async () => {
        const all = this.layers(names), bufs = await Promise.all(all.map((n) => this.bgmBuffer(n)));
        if (token !== this.bgmToken) return;
        const at = c.currentTime + 0.08;
        all.forEach((n, i) => {
          const g = c.createGain();
          g.gain.setValueAtTime(0, at);
          g.gain.linearRampToValueAtTime(this.levelOf(n), at + Math.max(0.05, fade * 0.7));
          g.connect(this.bgmBus);
          this.runTrack({ name: n, gain: g, next: at, loop: this.man!.bgm[n].loopLength, timer: 0, buffer: bufs[i], stopped: false, playing: new Set() });
        });
        if (all.every((n) => this.stack.includes(n))) this.began = at;
        // 使わなくなった曲の展開データを手放す（1曲で20MBを超えるため）
        for (const k of [...this.bgmBuf.keys()]) if (!all.includes(k)) this.bgmBuf.delete(k);
      })
      .catch(() => undefined);
  }
  private bgmToken = 0;

  private bgmBuffer(name: string): Promise<AudioBuffer> {
    let p = this.bgmBuf.get(name);
    if (!p) {
      const d = this.man!.bgm[name];
      if (!d) return Promise.reject(new Error(`曲 ${name} が無い`));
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

  /** すぐ使う曲を、先に開いておく。幕の裏で済ませ、始まったあとに重ねない */
  prime(...names: BgmName[]): void {
    if (this.ctx && this.man) void Promise.all(this.towns.values()).then(() => this.layers(names).forEach((n) => void this.bgmBuffer(n).catch(() => undefined)));
    else this.prefetch(...names);
  }

  private runTrack(t: Track): void {
    this.tracks.push(t);
    const tick = () => {
      if (t.stopped || !this.ctx) return;
      while (t.next < this.ctx.currentTime + 1.5) {
        const s = this.ctx.createBufferSource();
        s.buffer = t.buffer;
        s.connect(t.gain);
        t.playing.add(s);
        s.onended = () => {
          t.playing.delete(s);
          s.disconnect();
          s.buffer = null;
          if (t.stopped && !t.playing.size) t.gain.disconnect();
        };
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
    this.hush(t, fade + 0.35);
    window.setTimeout(() => (this.tracks = this.tracks.filter((x) => x !== t)), fade * 1000 + 400);
  }
  /**
   * 鳴っている音源を止める。つなぎを外すのは、止まったあと（onended）。
   * 先に外すと、Safari では音源が終わったことにならず、開いた曲（1本 25〜37MB）が残りつづける
   */
  private hush(t: Track, sec: number): void {
    for (const s of t.playing) s.stop(this.ctx!.currentTime + sec);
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

  /** 環境音の大きさ 0..1。毎こま呼んでよい。0 なら、少したってから止める */
  ambience(name: string, level: number): void {
    const c = this.ctx, d = this.man?.sfx[name];
    if (!c || !d) return;
    const on = level > 0.004;
    let a = this.ambient.get(name);
    if (!a) {
      if (!on) return;
      const g = c.createGain();
      g.gain.value = 0;
      g.connect(this.sfxBus);
      a = { gain: g, want: 0, track: null, loading: false, idle: 0 };
      this.ambient.set(name, a);
    }
    const want = on ? level : 0;
    if (Math.abs(a.want - want) > 0.004 || (!on && a.want)) {
      a.want = want;
      a.gain.gain.setTargetAtTime(d.gain * want, c.currentTime, 0.18);
    }
    if (on) {
      clearTimeout(a.idle);
      a.idle = 0;
      if (!a.track && !a.loading) void this.startAmbient(c, name, d, a);
    } else if (a.track && !a.idle) a.idle = window.setTimeout(() => this.stopAmbient(a), 3000);
  }
  private async startAmbient(c: AudioContext, name: string, d: SfxDef, a: Ambient): Promise<void> {
    a.loading = true;
    try {
      const buffer = await c.decodeAudioData((await this.fetch(d.src[0])).slice(0));
      a.loading = false;
      if (!a.want) return; // 展開している間に離れた
      const g = c.createGain();
      g.connect(a.gain);
      a.track = { name, gain: g, next: c.currentTime + 0.05, loop: d.loopLength ?? buffer.duration, timer: 0, buffer, stopped: false, playing: new Set() };
      this.runTrack2(a.track);
    } catch {
      window.setTimeout(() => (a.loading = false), 10_000); // 読めなければ、しばらく黙っておく
    }
  }
  private stopAmbient(a: Ambient): void {
    const t = a.track;
    a.idle = 0;
    a.track = null;
    if (!t) return;
    t.stopped = true;
    clearTimeout(t.timer);
    this.hush(t, 0);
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
