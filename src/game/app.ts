import * as THREE from 'three';
import { GameAudio, type JingleName } from '../audio/audio';
import { EngineClient } from '../chess/engine/client';
import { calm, Gfx } from '../core/gfx';
import { angDiff, clamp, damp } from '../core/math';
import { furOf, SaveManager, type SavedGame, touchFirst } from '../core/save';
import { button, guardTaps, h, leave, setUiSound, wait } from '../ui/dom';
import { Hud } from '../ui/hud';
import { phrase } from '../ui/phrase';
import { preloadFaces, Talk, type Line } from '../ui/talk';
import { isFree } from '../world/collision';
import { CHECK_PAGE, EDITION } from './milestones';
import { shot, type ShotFn } from '../world/camera';
import { Props } from '../world/props';
import { Stage } from '../world/stage';
import { AssetScope } from '../core/assets';
import { pictureMB, reviveAll, rushing } from '../core/pictures';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { isCat } from '../characters/coat';
import { voiceOf } from '../audio/voice';
import type { Dog } from '../characters/dog';

/** 場面。歩く・指す・蹴る・題名のどれか一つだけが動く */
export interface Mode {
  readonly name: 'title' | 'walk' | 'match' | 'lesson' | 'lift' | 'scene';
  /** 犬の毛を「軽い」で描く場面か。会話の間は、どの場面でも軽くする */
  readonly plain?: boolean;
  update(dt: number): void;
  exit(): void;
  /** 画面を離れる直前。いまの状態を記録に書く */
  suspend?(): void;
  /** 幕が上がり始めるとき。時計で進む場面は、ここから始める */
  open?(): void;
}

export class App {
  readonly save = new SaveManager();
  readonly audio = new GameAudio();
  readonly gfx: Gfx;
  readonly stage: Stage;
  readonly ui = h('div', { class: 'layer', id: 'ui' });
  readonly talk: Talk;
  readonly hud: Hud;
  /** 街の仕掛け。stage の用意ができてから入る */
  props!: Props;
  mode: Mode | null = null;
  private veilEl = h('div', { class: 'veil' });
  private fpsEl = h('div', { class: CHECK_PAGE ? 'fps strip' : 'fps', hidden: true });
  private engine_: EngineClient | null = null;
  private last = 0;
  private hidden = false;
  private sinceFps = 0;
  /** 「場面をえらぶ」で飛んだ場面。場面チェックのページで、画面写真に写す */
  spot = '';
  /** 表示の合間で、いちばん長かったこま(ms)。ずっと重いのか、一度つまずいただけかを見分ける */
  private longest = 0;
  private frames = 0;
  private lost = false;
  /** 描画が切れた回数（端末の記憶が足りないとき） */
  losses = 0;
  private stuck = 0;
  /** 毛をいつもの細かさへ戻すまでの残り(秒)。続けて話すときに、ちらつかせない */
  private plainFor = 0;
  /** 犬に寄って話す間と、その前後のカメラの寄り引きの残り(秒)。この間は、会話用の軽い描き方にする */
  private closeFor = 0;
  paused = false;
  /** 開発・計測用の口 */
  timeScale = 1;

  constructor(readonly host: HTMLElement) {
    const s = this.save.data.settings;
    this.gfx = new Gfx(host, s.quality, touchFirst());
    this.stage = new Stage(this.gfx, s.quality === 'low');
    host.append(this.ui);
    this.hud = new Hud(this.ui);
    this.hud.show(false);
    this.talk = new Talk(this.ui);
    this.talk.speed = s.text;
    this.talk.onBlip = (w) => this.blip(w, { rate: 0.94 + Math.random() * 0.12 });
    this.talk.onSpeak = (w, on) => this.stage.actors.forEach((d) => (d.talking = on && w === d.id));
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
      this.losses++;
      this.persist();
      this.hud.toast('画面を描き直しています…', { sec: 6 });
      // 戻ってこない端末もある。保存はすんでいるので、開き直せば続きから遊べる。裏へ回している間は数えない
      let left = 17;
      const count = () => {
        if (!document.hidden) left--;
        if (left > 0) this.stuck = window.setTimeout(count, 500);
        else this.stranded();
      };
      window.clearTimeout(this.stuck);
      count();
    });
    this.gfx.canvas.addEventListener('webglcontextrestored', () => {
      window.clearTimeout(this.stuck);
      if (this.notice) {
        this.notice.remove();
        this.notice = null;
        this.paused = false;
      }
      // 絵を開き直してから描く。先に描くと、真っ黒な街が映る。くり返し切れるなら、絵を粗くして軽くする
      const n = this.losses;
      void reviveAll(n > 1).then(() => n === this.losses && (this.lost = false));
    });
    this.save.onStatus = (st) => {
      if (st === 'full') this.toast('端末の空きが足りず、保存できませんでした', { sec: 5 });
    };
    this.save.onLate = () => {
      this.swapped = true;
      this.halt('ほかの画面で、旅が進んでいます', 'こちらの画面は、前のままです。開き直すと、新しいほうのつづきから遊べます。');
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

  toast(text: string, o?: { gold?: boolean; sec?: number; byMap?: boolean; low?: number }): void {
    this.hud.root.hidden = false;
    this.hud.toast(text, o);
  }

  applySettings(): void {
    const s = this.save.data.settings;
    this.audio.setVolumes({ master: s.master, bgm: s.bgm, sfx: s.sfx });
    this.talk.speed = s.text;
    this.stage.rig.calm = s.calm;
    this.stage.fur = furOf(s);
    this.stage.gild(this.save.data.cosmetics.ball === 'gold');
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
    this.props = new Props(this);
    // 題名画面に要らないものは、題名を出してから読む。遅い回線で待たせないため
    void this.audio.preload('title');
    preloadFaces(['frank', 'daniele']);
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
    this.stage.world.roam(m.name === 'walk');
    // 盤に向かっている間は、裏で何も読まない。リフティングは、始まるときに自分で休ませる
    this.stage.world.rest((this.gfx.board = m.name === 'match' || m.name === 'lesson'));
    this.persist();
    return m;
  }

  private setHidden(on: boolean): void {
    this.hidden = on;
    this.audio.setHidden(on);
    if (on) return this.persist();
    this.last = performance.now();
    this.save.check();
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
    this.gfx.begin(raw, rushing() || this.veiled);
    const dt = clamp(raw / 1000, 0, 0.1) * this.timeScale;
    const c0 = performance.now();
    if (this.mode?.plain) this.plainFor = 0.4;
    else this.plainFor -= dt;
    this.closeFor -= dt;
    if (this.talk.open) this.closeUp(0.8);
    this.gfx.closeUp = this.closeFor > 0;
    this.stage.plain = this.plainFor > 0 || this.closeFor > 0;
    if (!this.paused) {
      this.mode?.update(dt);
      this.props.update(dt);
      this.stage.update(dt);
      this.stage.updateGlow(dt);
      this.save.data.playSec += dt;
    }
    const r = this.gfx.renderer;
    r.info.reset();
    this.stage.render(dt, this.gfx.resting || (this.shut && rushing()));
    this.hud.update(dt, this.stage.rig.cam, this.gfx.width, this.gfx.height);
    const cpu = performance.now() - c0;
    this.gfx.meter.add(raw, cpu, r.info.render.calls, r.info.render.triangles);
    if (!this.fpsEl.hidden) {
      this.frames++;
      this.sinceFps += raw;
      this.longest = Math.max(this.longest, raw);
      if (this.sinceFps > 500 && !this.gfx.resting) {
        const fps = `${((this.frames * 1000) / this.sinceFps).toFixed(0)}fps${this.gfx.capped ? '上限' : ''}`, rest = `x${this.gfx.scale.toFixed(2)} ${pictureMB().toFixed(0)}MB 最長${this.longest.toFixed(0)}ms${this.losses ? ` 切${this.losses}` : ''}`, { city, area } = this.stage.world;
        // 場面チェックのページでは、画面写真だけで、版と場面と場所が分かるように、描く量のかわりに出す
        const what = CHECK_PAGE ? `${EDITION.split('-').pop()} ${this.spot || this.mode?.name || ''} ${city}/${area}` : `${r.info.render.calls}draw ${(r.info.render.triangles / 1000).toFixed(0)}k`;
        this.fpsEl.textContent = `${fps} ${what} ${rest}`;
        this.frames = 0;
        this.sinceFps = this.longest = 0;
      }
    }
  };

  /** 描画が切れたまま戻らないとき。保存した所から開き直してもらう */
  private notice: HTMLElement | null = null;
  private stranded(): void {
    if (!this.swapped) this.notice = this.halt('画面を描けなくなりました', 'ここまでの旅は保存してあります。開き直すと、つづきから遊べます。');
  }
  /** ここでは先へ進めない。遊びを止めて、開き直してもらう */
  private halt(title: string, text: string): HTMLElement {
    this.paused = true;
    return this.ui.appendChild(h('div', { class: 'sheet-back mid', role: 'alertdialog', 'aria-modal': 'true' }, h('div', { class: 'dialog' }, h('h2', null, phrase(title)), h('p', null, phrase(text)), button('開き直す', { onTap: () => location.reload() }))));
  }

  /**
   * 新しい場面を幕の裏で描き始め、こまの間隔が落ちつくのを待つ。
   * 初めて映る物は、描く用意に時間がかかる。幕が上がってからだと、出だしがカクつく
   */
  async settle(max = 1500): Promise<void> {
    await this.stage.ready();
    const ms: number[] = [], end = performance.now() + max;
    let on = true;
    const watch = new Promise<void>((done) => {
      let was = performance.now();
      const tick = () => {
        const now = performance.now();
        ms.push(now - was);
        was = now;
        if (!on || calm(ms) || now > end) done();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    // 画面を閉じている間は、こまが進まない
    await Promise.race([watch, wait(max)]);
    on = false;
    this.gfx.fresh();
  }

  /** 幕が見えているか。上がりきるまで */
  veiled = false;
  /** 幕が下りきって、街がまったく見えないか */
  private shut = false;
  async veil(on: boolean, ms = 400, dark = false): Promise<void> {
    this.veilEl.classList.toggle('dark', dark);
    this.veilEl.style.setProperty('--ms', `${ms}ms`);
    void this.veilEl.offsetWidth;
    this.veilEl.classList.toggle('on', on);
    if (on) this.veiled = true;
    else this.shut = false;
    await wait(ms + 30);
    if (this.veilEl.classList.contains('on')) this.shut = on;
    else this.veiled = false;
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

  /** 2匹が向き合う会話の構図。窓に隠れないよう、犬は画面の上半分に置く。high は、背の高い相手やいすの上の相手の、頭の高さ */
  talkShot(a: THREE.Vector3, b: THREE.Vector3, high = 0.9): ShotFn {
    // 近寄れずに離れたままのときは、両方は入らないので、相手のほうへ寄せる
    const m = a.clone().lerp(b, 0.5 + Math.min(0.35, Math.max(0, a.distanceTo(b) - 1.9) * 0.45));
    const cs = this.stage.world.colliders, up = Math.max(0, high - 0.9), home = m.x < 8.2 && m.z > -13 && m.z < 13;
    const d0 = 5.3 + up * 1.6 + Math.max(0, a.distanceTo(b) - 1.6) * 0.8;
    const base = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2;
    let best = 0, bs = -1e9;
    for (let i = 0; i < 24; i++) {
      const g = (i / 24) * Math.PI * 2, ex = m.x + Math.sin(g) * d0, ez = m.z + Math.cos(g) * d0;
      let s = Math.cos(g) * 1.3 + Math.abs(Math.cos(g - base)) * 2;
      for (let k = 1; k <= 8; k++) if (!isFree(m.x + (Math.sin(g) * d0 * k) / 8, m.z + (Math.cos(g) * d0 * k) / 8, 0.12, cs)) s -= 0.32;
      if (home && ez > 7.5) s -= 0.5;
      if (home && ex < -7.6 && ez < 4) s -= 9;
      if (Math.cos(g) < 0) s -= 3; // 北から南は見せない（背景が無い）
      if (s > bs) {
        bs = s;
        best = g;
      }
    }
    const sx = Math.sin(best), sz = Math.cos(best);
    return (portrait) => {
      const d = portrait ? d0 : d0 - 0.7;
      return shot(m.x + sx * d, (portrait ? 1.5 : 1.3) + up * 0.4, m.z + sz * d, m.x, (portrait ? 0.36 : 0.42) + up * 0.45, m.z, portrait ? 39 : 33);
    };
  }

  /** これから犬に寄って話す。カメラが寄り始める前に、会話用の軽い描き方へ切りかえる */
  closeUp(sec = 2): void {
    this.closeFor = Math.max(this.closeFor, sec);
  }

  /** 会話の間、話し手どうしが見つめ合い、行ごとに表情を合わせる */
  async converse(lines: Line[], o: { close?: boolean } = {}): Promise<void> {
    await this.talk.run(lines.map((l) => ({ ...l, act: () => this.act(l) })));
    if (o.close !== false) await this.talk.close();
  }

  /** 台詞の表情を、舞台にいる3Dの犬やねこにも写す */
  act(l: Line): void {
    l.act?.();
    for (const d of this.stage.actors) {
      const f = l.face ?? 'smile', cat = isCat(d.id), up = !cat && d.root.position.y < 0.05;
      if (l.who !== d.id) {
        if (d.getPose() === 'talk') d.setPose('idle');
        // 聞いている側は、おだやかな顔にもどる
        if (l.who && d.root.visible) d.mood = d.id === 'frank' ? 'normal' : 'smile';
        continue;
      }
      d.mood = ({ smile: d.id === 'frank' ? 'joy' : 'smile', thinking: 'think', check: 'bold', 'in-check': 'surprise', win: 'grin', loss: 'sad' } as const)[f];
      if (cat) d.setPose(({ smile: 'sit_idle', thinking: 'sit_think', check: 'sit_bold', 'in-check': 'sit_idle', win: 'sit_happy', loss: 'sit_sad' } as const)[f]);
      if (up) d.setPose(f === 'thinking' ? 'think' : f === 'loss' ? 'sad' : 'talk');
      if (f === 'in-check') d.perk();
      if (up && f === 'win' && d.id === 'frank') d.play('cheer', { speed: 1.1 });
    }
  }

  /** 話し声と、ほえ声。録った声のない友だちは、高さを変えた声で */
  blip(who: string, o: { rate?: number; gain?: number } = {}): void {
    const v = voiceOf(who);
    this.audio.sfx(`blip_${v.as}`, { ...o, rate: v.rate * (o.rate ?? 1) });
  }
  woof(who: string, gain = 1): void {
    const v = voiceOf(who);
    if (isCat(who)) this.audio.sfx('meow', { gain, rate: v.rate });
    else this.audio.sfx(`woof_${v.as}`, { gain, rate: v.rate });
  }

  jingle(n: JingleName, delay?: number): number {
    return this.audio.jingle(n, { delay });
  }

  /** 2匹をなめらかに向き合わせる */
  face(a: Dog, b: Dog, sec = 0.35): Promise<void> {
    a.lookAt = b;
    return this.turn(a, Math.atan2(b.root.position.x - a.root.position.x, b.root.position.z - a.root.position.z), sec);
  }
  /** その向きへ、なめらかに回す */
  async turn(a: Dog, to: number, sec = 0.35): Promise<void> {
    const t0 = performance.now(), left = (): number => angDiff(a.yaw, to);
    // 真後ろからでも一瞬で回らないよう、回る速さに限度を置く。向き終わるまで、sec の倍までは待つ
    for (let last = t0; last - t0 < sec * 1000 || (Math.abs(left()) > 0.03 && last - t0 < sec * 2000); ) {
      await wait(16);
      const now = performance.now(), dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      a.yaw += clamp(left() * damp(14, dt), -9 * dt, 9 * dt);
    }
    a.yaw = to;
  }
}
