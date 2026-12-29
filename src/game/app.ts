import * as THREE from 'three';
import { GameAudio, type JingleName } from '../audio/audio';
import { EngineClient } from '../chess/engine/client';
import { Gfx } from '../core/gfx';
import { angDiff, clamp, damp } from '../core/math';
import { SaveManager, type SavedGame } from '../core/save';
import { guardTaps, h, leave, setUiSound, wait } from '../ui/dom';
import { Hud } from '../ui/hud';
import { phrase } from '../ui/phrase';
import { preloadFaces, Talk, type Line } from '../ui/talk';
import { isFree } from '../world/collision';
import { shot, type ShotFn } from '../world/camera';
import { Stage } from '../world/stage';
import { AssetScope } from '../core/assets';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Dog } from '../characters/dog';

/** 場面。歩く・指す・蹴る・題名のどれか一つだけが動く */
export interface Mode {
  readonly name: 'title' | 'walk' | 'match' | 'lesson' | 'lift' | 'scene';
  update(dt: number): void;
  exit(): void;
  /** 画面を離れる直前。いまの状態を記録に書く */
  suspend?(): void;
}

export class App {
  readonly save = new SaveManager();
  readonly audio = new GameAudio();
  readonly gfx: Gfx;
  readonly stage: Stage;
  readonly ui = h('div', { class: 'layer', id: 'ui' });
  readonly talk: Talk;
  readonly hud: Hud;
  mode: Mode | null = null;
  private veilEl = h('div', { class: 'veil' });
  private fpsEl = h('div', { class: 'fps', hidden: true });
  private engine_: EngineClient | null = null;
  private last = 0;
  private hidden = false;
  private sinceFps = 0;
  private frames = 0;
  private lost = false;
  paused = false;
  /** 開発・計測用の口 */
  timeScale = 1;

  constructor(readonly host: HTMLElement) {
    const s = this.save.data.settings;
    this.gfx = new Gfx(host, s.quality);
    this.stage = new Stage(this.gfx, s.quality === 'low');
    host.append(this.ui);
    this.hud = new Hud(this.ui);
    this.hud.show(false);
    this.talk = new Talk(this.ui);
    this.talk.speed = s.text;
    this.talk.onBlip = (w) => this.audio.sfx(`blip_${w}`, { rate: 0.94 + Math.random() * 0.12 });
    this.talk.onSpeak = (w, on) => {
      if (!this.stage.frank) return;
      this.stage.frank.talking = on && w === 'frank';
      this.stage.daniele.talking = on && w === 'daniele';
    };
    this.ui.append(this.veilEl, this.fpsEl);
    setUiSound((n) => this.audio.sfx(n));
    guardTaps();
    // 端末によって、音を始めてよい合図が違う（iPhone は指を離したとき）。どれで来ても始められるようにする
    const unlock = () => this.audio.unlock();
    for (const e of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const) window.addEventListener(e, unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => this.setHidden(document.hidden));
    window.addEventListener('pagehide', () => this.persist());
    window.addEventListener('keydown', (e) => {
      if (!this.talk.open || e.repeat) return;
      if (['Enter', 'Space', 'KeyE'].includes(e.code) && (e.target as HTMLElement).tagName !== 'BUTTON') {
        e.preventDefault();
        this.talk.advance();
      }
    });
    this.gfx.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      this.persist();
      this.hud.toast('画面を描き直しています…', { sec: 6 });
    });
    this.gfx.canvas.addEventListener('webglcontextrestored', () => (this.lost = false));
    this.save.onStatus = (st) => {
      if (st === 'full') this.toast('端末の空きが足りず、保存できませんでした', { sec: 5 });
    };
    this.applySettings();
  }

  get engine(): EngineClient {
    return (this.engine_ ??= new EngineClient());
  }

  private common = new AssetScope('match');
  /** 駒の形。初めて盤を開くときに読み、以後は使い回す */
  pieces(): Promise<GLTF> {
    return this.common.model('models/pieces.glb');
  }

  toast(text: string, o?: { gold?: boolean; sec?: number }): void {
    this.hud.root.hidden = false;
    this.hud.toast(text, o);
  }

  applySettings(): void {
    const s = this.save.data.settings;
    this.audio.setVolumes({ master: s.master, bgm: s.bgm, sfx: s.sfx });
    this.talk.speed = s.text;
    this.stage.rig.calm = s.calm;
    this.fpsEl.hidden = !s.fps;
    if (this.gfx.quality !== s.quality) this.gfx.setQuality(s.quality);
  }

  vibrate(ms: number | number[]): void {
    if (!this.save.data.settings.haptics) return;
    try {
      navigator.vibrate?.(ms);
    } catch {
      /* 使えない端末では何もしない */
    }
  }

  async load(onProgress: (k: number) => void): Promise<void> {
    void this.audio.init();
    await this.stage.load(onProgress);
    // 題名画面に要らないものは、題名を出してから読む。遅い回線で待たせないため
    void this.audio.preload('title');
    preloadFaces(['frank', 'daniele']);
    // 路地は後から静かに読み込む
    window.setTimeout(() => void this.stage.rome.loadChunk('alley').then(() => this.warm()).catch(() => undefined), 900);
    this.warm();
    requestAnimationFrame((t) => {
      this.last = t;
      this.loop(t);
    });
  }

  /** 材質の準備と絵の転送を先に済ませ、歩き始めの引っかかりを減らす */
  private warm(): void {
    this.gfx.renderer.compile(this.stage.scene, this.stage.rig.cam);
  }

  /**
   * 場面を替える。前の場面を片づけてから、次の場面を組み立てる。
   * （先に組み立てると、前の片づけが次の場面の配置を壊してしまう）
   */
  setMode<T extends Mode>(make: () => T): T {
    if (!this.swapped) this.mode?.suspend?.();
    this.mode?.exit();
    this.mode = null;
    this.swapped = false;
    this.gfx.targetFps = 45; // リフティングだけは、自分で 60 に上げる
    const m = make();
    this.mode = m;
    this.persist();
    return m;
  }

  private setHidden(on: boolean): void {
    this.hidden = on;
    this.audio.setHidden(on);
    if (on) this.persist();
    else this.last = performance.now();
  }

  /** いまの状態をすべて書く。遊んでいる途中の自動保存は soon で、少し後にまとめて書く */
  persist(soon = false): void {
    if (!this.swapped) this.mode?.suspend?.();
    if (soon) this.save.soon();
    else this.save.save();
  }

  /** 記録が別のものに入れ替わった。前の場面の続きを、新しい記録へ書き込ませない */
  private swapped = false;
  /** 読み直さずに題名画面へ戻る道。物語の側が入れる */
  toTitle: () => void = () => undefined;
  /** 引き継ぎコードを読み込んだ後に呼ぶ */
  reopen(): void {
    this.swapped = true;
    if (this.save.status === 'ok') return location.reload();
    // 記録を残せない画面で読み直すと、いま入れた記録まで消えてしまう
    for (const el of this.ui.querySelectorAll('.sheet-back')) el.remove();
    this.toTitle();
  }

  setGame(mode: SavedGame['mode'], g: SavedGame | null): void {
    if (this.swapped) return;
    this.save.data[mode === 'free' ? 'free' : 'game'] = g;
    this.save.save();
  }

  private loop = (now: number): void => {
    requestAnimationFrame(this.loop);
    const raw = now - this.last;
    this.last = now;
    if (this.hidden || this.lost) return;
    this.gfx.begin(raw);
    const dt = clamp(raw / 1000, 0, 0.1) * this.timeScale;
    const c0 = performance.now();
    if (!this.paused) {
      this.mode?.update(dt);
      this.stage.update(dt);
      this.stage.updateGlow(dt);
      this.save.data.playSec += dt;
    }
    const r = this.gfx.renderer;
    r.info.reset();
    this.stage.render(dt);
    this.hud.update(dt, this.stage.rig.cam, this.gfx.width, this.gfx.height);
    const cpu = performance.now() - c0;
    this.gfx.meter.add(raw, cpu, r.info.render.calls, r.info.render.triangles);
    if (!this.fpsEl.hidden) {
      this.frames++;
      this.sinceFps += raw;
      if (this.sinceFps > 500) {
        this.fpsEl.textContent = `${((this.frames * 1000) / this.sinceFps).toFixed(0)}fps ${r.info.render.calls}draw ${(r.info.render.triangles / 1000).toFixed(0)}k x${this.gfx.scale.toFixed(2)}`;
        this.frames = 0;
        this.sinceFps = 0;
      }
    }
  };

  async veil(on: boolean, ms = 400, dark = false): Promise<void> {
    this.veilEl.classList.toggle('dark', dark);
    this.veilEl.style.setProperty('--ms', `${ms}ms`);
    void this.veilEl.offsetWidth;
    this.veilEl.classList.toggle('on', on);
    await wait(ms + 30);
  }

  /** 白い幕の上の語り。押すと次へ */
  async narrate(lines: string[], abort: { skip: boolean }): Promise<void> {
    for (const t of lines) {
      if (abort.skip) return;
      const p = h('p', null, phrase(t));
      const el = h('div', { class: 'nar' }, p);
      this.ui.append(el);
      await Promise.race([
        wait(Math.min(4200, 1500 + t.length * 75)),
        new Promise<void>((r) => {
          const f = () => {
            this.veilEl.removeEventListener('click', f);
            r();
          };
          this.veilEl.addEventListener('click', f);
        }),
        (async () => {
          while (!abort.skip && el.isConnected) await wait(60);
        })(),
      ]);
      await leave(el, 220);
    }
  }

  /** 2匹が向き合う会話の構図。窓に隠れないよう、犬は画面の上半分に置く */
  talkShot(a: THREE.Vector3, b: THREE.Vector3): ShotFn {
    const m = a.clone().add(b).multiplyScalar(0.5);
    const cs = this.stage.rome.colliders;
    const d0 = 5.3;
    const base = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2;
    let best = 0, bs = -1e9;
    for (let i = 0; i < 24; i++) {
      const g = (i / 24) * Math.PI * 2, ex = m.x + Math.sin(g) * d0, ez = m.z + Math.cos(g) * d0;
      let s = Math.cos(g) * 1.3 + Math.abs(Math.cos(g - base)) * 2;
      for (let k = 1; k <= 8; k++) if (!isFree(m.x + (Math.sin(g) * d0 * k) / 8, m.z + (Math.cos(g) * d0 * k) / 8, 0.12, cs)) s -= 0.32;
      if (ez > 7.5) s -= 0.5;
      if (ex < -7.6 && ez < 4) s -= 9;
      if (Math.cos(g) < 0) s -= 3; // 北から南は見せない（背景が無い）
      if (s > bs) {
        bs = s;
        best = g;
      }
    }
    const sx = Math.sin(best), sz = Math.cos(best);
    return (portrait) => {
      const d = portrait ? d0 : 4.6;
      return shot(m.x + sx * d, portrait ? 1.5 : 1.3, m.z + sz * d, m.x, portrait ? 0.36 : 0.42, m.z, portrait ? 39 : 33);
    };
  }

  /** 会話の間、話し手どうしが見つめ合い、行ごとに表情を合わせる */
  async converse(lines: Line[], o: { close?: boolean } = {}): Promise<void> {
    await this.talk.run(lines.map((l) => ({ ...l, act: () => this.act(l) })));
    if (o.close !== false) await this.talk.close();
  }

  /** 台詞の表情を3Dの犬にも写す */
  act(l: Line): void {
    l.act?.();
    const { frank, daniele } = this.stage;
    const set = (d: Dog, on: boolean) => {
      if (!on) {
        if (d.getPose() === 'talk') d.setPose('idle');
        return;
      }
      const f = l.face ?? 'smile';
      d.mood = ({ smile: d.id === 'frank' ? 'joy' : 'smile', thinking: 'think', check: 'bold', 'in-check': 'surprise', win: 'grin', loss: 'sad' } as const)[f];
      if (d.root.position.y < 0.05) d.setPose(f === 'thinking' ? 'think' : f === 'loss' ? 'sad' : 'talk');
      if (f === 'in-check') d.perk();
      if (f === 'win' && d.id === 'frank' && d.root.position.y < 0.05) d.play('cheer', { speed: 1.1 });
    };
    set(frank, l.who === 'frank');
    set(daniele, l.who === 'daniele');
    if (l.who === 'frank') daniele.mood = 'smile';
    if (l.who === 'daniele') frank.mood = 'normal';
  }

  jingle(n: JingleName, delay?: number): number {
    return this.audio.jingle(n, { delay });
  }

  /** 2匹をなめらかに向き合わせる */
  async face(a: Dog, b: Dog, sec = 0.35): Promise<void> {
    const ya = Math.atan2(b.root.position.x - a.root.position.x, b.root.position.z - a.root.position.z);
    const t0 = performance.now(), left = (): number => angDiff(a.yaw, ya);
    a.lookAt = b;
    // 真後ろからでも一瞬で回らないよう、回る速さに限度を置く。向き終わるまで、sec の倍までは待つ
    for (let last = t0; last - t0 < sec * 1000 || (Math.abs(left()) > 0.03 && last - t0 < sec * 2000); ) {
      await wait(16);
      const now = performance.now(), dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      a.yaw += clamp(left() * damp(14, dt), -9 * dt, 9 * dt);
    }
    a.yaw = ya;
  }
}
