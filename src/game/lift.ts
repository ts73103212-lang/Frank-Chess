import * as THREE from 'three';
import { CASTER_LAYER, type Dog } from '../characters/dog';
import { clamp, damp, lerp, smooth } from '../core/math';
import { ballPose, HOME, LiftMatch, REACH, STREAK, suggestOffset, WINDOW, type Flight, type Grade, type LiftEvent, type LiftLevel, type LiftOptions, type Side, type Spot } from '../lifting/core';
import { button, h, leave, note } from '../ui/dom';
import { confirmBox, openSettings, sheet } from '../ui/menus';
import { phrase } from '../ui/phrase';
import { faceUrl } from '../ui/talk';
import { voiceOf } from '../audio/voice';
import { CAPTAINS, CHEERS } from '../data/cup';
import { type Friend, FRIENDS, TRICK_TIPS } from '../data/friends';
import type { AreaName } from '../world/townmap';
import { BALL_R } from '../world/ball';
import { shot, type ShotFn } from '../world/camera';
import { Crowd } from '../world/crowd';
import { Sparks, TimingMark, Trail } from '../world/fx';
import { floorSquare } from '../world/world';
import type { App, Mode } from './app';
import { Gallery, type GalleryOptions } from './gallery';

export interface LiftEnd {
  win: boolean;
  me: number;
  foe: number;
  rally: number;
  perfect: number;
  specials: number;
  sec: number;
  /** 判定の補正のおすすめ値(ミリ秒)。直すほどでなければ null */
  offset: number | null;
}
/** とちゅうから始める（確認用の「場面をえらぶ」） */
export interface LiftStart {
  /** 何回めのラリーから */
  from?: number;
  /** 点 [フランク, 相手] */
  score?: [number, number];
  /** 大会ではなく、この友だちとの本気の1対1 */
  eighth?: string;
}
export interface LiftOptionsUi {
  level: LiftLevel;
  /** 相手と場所。省略すると、ローマの庭で兄と。相手は、先に stage.bring で呼んでおく */
  rival?: string;
  field?: LiftField;
  tutorial?: boolean;
  /** 決まりの一部を変える: 先取の点・相手の回数・速さ。省くと、いつもの1対1 */
  rules?: Partial<Pick<LiftOptions, 'target' | 'keep' | 'power' | 'from' | 'steady' | 'drill'>>;
  /** 始まりの大きな文字と、終わりの大きな文字。省くと、いつもの言葉 */
  words?: { open?: [string, string | null]; over?: string; quit?: string };
  start?: LiftStart;
  /** 得意技を貸してくれた子。省くと、フランクの回転 */
  lent?: string | null;
  /** 大会の観客と曲。省くと、いつもの鳩と曲 */
  gallery?: GalleryOptions;
  /** 球が弟へ飛んできたとき・指が触れたとき・点が入ったときに、知らせる（速さテスト・大会の見本） */
  watch?: { ball(b: { at: number; dur: number; wide: number; rally: number; special: boolean }): void; tap(t: number): void; point?(rally: number, mine: boolean): void };
  onEnd: (r: LiftEnd) => void;
  onQuit: () => void;
  /** 計測用: 自動で蹴る。ずれ(秒)を返す */
  auto?: () => number;
}

/** 絵が目に届くまでのおよその遅れ(秒)。端末ごとの差は設定の「リフティングの判定」で合わせる */
const LAG = 0.03;

/**
 * リフティングをする所。どの街でも、床の高さは 0、カメラは南から北を見る。
 * まん中から左右 3.2m・奥 3m・手前 7m に、背の高い物を置かない（手前はカメラの通り道）。
 */
export interface LiftField {
  area: AreaName;
  x: number;
  z: number;
  /** 見物の鳩がとまる所。まん中からのずれ(m)。省略すると、ローマの庭と同じ並び */
  seats?: [number, number][];
  /** 転がった球が止まる範囲。まん中からの [左, 右, 奥, 手前] (m) */
  room?: [number, number, number, number];
  /** 球が地面ではねる音 */
  bounce?: string;
  /** 毎こま呼ばれる。波や光など、その場所だけのしかけに */
  tick?: (dt: number, ball: THREE.Vector3) => void;
}
/** ローマの庭。床の盤のまん中 */
export const GARDEN_FIELD: LiftField = { area: 'garden', x: -1, z: -0.95 };
/** 2匹の立ち位置（まん中からのずれ）。フランクが手前の左 */
const STAND: Record<Side, { x: number; z: number; yaw: number; foot: 'R' | 'L' }> = {
  player: { x: -1.02, z: 0.4, yaw: 1.56, foot: 'R' },
  rival: { x: 1.02, z: -0.4, yaw: -1.08, foot: 'L' },
};
const LANE = new THREE.Vector3(STAND.rival.x - STAND.player.x, 0, STAND.rival.z - STAND.player.z).normalize();
/** 盤の手前(カメラ側)へ向く横の軸 */
const SIDE = new THREE.Vector3(-LANE.z, 0, LANE.x);

const LOOK: Record<Grade, { text: string; color: string; trail: string; sfx: string; sub?: string }> = {
  perfect: { text: 'PERFECT!', color: '#f08a00', trail: '#ffe08a', sfx: 'kick_perfect' },
  great: { text: 'GREAT', color: '#1f8fd6', trail: '#9fdcff', sfx: 'kick_great' },
  good: { text: 'GOOD', color: '#2f9a57', trail: '#c9f2c4', sfx: 'kick_good' },
  bad: { text: 'BAD', color: '#7b6f95', trail: '#cfc6df', sfx: 'kick_bad' },
};
/** 見物の鳩がとまる所（まん中からのずれ）。球の影や輪が動く範囲を、奥と手前と両わきから囲む */
const SEATS: [number, number][] = [[-0.55, -1.9], [1.45, 2.2], [-1.5, 2.25], [0.6, -1.8], [0.9, 2.5], [-1.55, -2.0], [1.6, -2.05], [-0.75, 2.55], [2.35, 1.7], [-2.4, 1.45], [0, -2.3], [0.05, 2.75], [1.95, 2.55], [-2.3, -0.75]];

const _a = new THREE.Vector3(), _q = new THREE.Quaternion();

/** 球が転がって止まる範囲 */
const ROOM = [-1.75, 1.75, -1.6, 1.5] as const;
/** ふだんの足の速さ(m/秒)と、小また1歩の時間(秒)。間に合わないときは、もっと急ぐ */
const PACE = 2.1, STEP = 0.2;
/** 「あいている側」の案内を出すのは、これだけうまく蹴れるまで */
const LEARNED = 4;

/** 定位置からのずれと、いま向かっている所 */
interface Feet extends Spot {
  go: { from: Spot; to: Spot; at: number; dur: number; n: number } | null;
  hopT: number;
  hopA: number;
  swung: boolean;
}
const feet = (): Feet => ({ x: 0, z: 0, go: null, hopT: 9, hopA: 0, swung: false });

/** リフティング対決。決まりは lifting/core.ts、ここは見た目と音と指だけ */
export class LiftMode implements Mode {
  readonly name = 'lift';
  readonly plain = true;
  readonly match: LiftMatch;
  private ui = h('div', { class: 'layer lf' });
  private num: Record<Side, HTMLElement>;
  private face: Record<Side, HTMLImageElement>;
  private dots: Record<Side, HTMLElement>;
  private rallyEl = h('span');
  private hint = h('div', { class: 'lf-hint', hidden: true });
  private hintKey = '';
  private big: HTMLElement | null = null;
  /** 試合の時計(秒)。描画のこま数ではなく、端末の時計から進める */
  clock = 0;
  /** まだ幕の裏にいるか。その間は、時計を止めて下ごしらえをする */
  behind = true;
  private born = performance.now();
  private anchor = performance.now();
  private started = 0;
  private ended = false;
  private halted = false;
  private pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private spin = new THREE.Vector3(0, 0, 0);
  /** 飛んでいる球の出発点と到着点 */
  private from = new THREE.Vector3();
  private dest = new THREE.Vector3();
  private cur: Flight | null = null;
  /** 地面に落ちたあとの転がり */
  private loose = true;
  private toss: { t: number; from: THREE.Vector3; to: THREE.Vector3; dur: number } | null = null;
  private act: Record<Side, Feet> = { player: feet(), rival: feet() };
  private mark = new TimingMark();
  private trail = new Trail();
  private sparks = new Sparks(110);
  private crowd: Crowd;
  private show: Gallery | null = null;
  private readonly rival: string;
  private readonly pal: Friend;
  private readonly field: LiftField;
  /** まん中と、2匹の定位置 */
  private readonly C = new THREE.Vector3();
  private readonly SPOT: typeof STAND;
  private focus = new THREE.Vector3();
  private gaze: Record<Side, THREE.Vector3> = { player: new THREE.Vector3(), rival: new THREE.Vector3() };
  private taught = 0;
  /** 落ちる場所のゆれに合わせて、カメラを引く量 0..1 */
  private wide = 0;
  private roomy = 0;
  /** 「落ちる場所がゆれる」と知らせる残り時間 */
  private swayTip = 0;
  private told = false;
  private roused = false;
  /** 得意技を貸してくれた子（大会）。いなければ、フランクの回転 */
  private lent: Friend | null;
  /** 応援団長が、もう言ったひと声 */
  private led = new Set<string>();
  private deltas: number[] = [];
  private bounceQuiet = 0;

  constructor(
    private app: App,
    private o: LiftOptionsUi,
  ) {
    const { stage } = app, off = app.save.data.settings.offset / 1000;
    this.rival = o.rival ?? 'daniele';
    this.pal = FRIENDS[this.rival];
    this.field = o.field ?? GARDEN_FIELD;
    const C = this.C.set(this.field.x, 0, this.field.z), at = (s: Side) => ({ ...STAND[s], x: C.x + STAND[s].x, z: C.z + STAND[s].z });
    this.SPOT = { player: at('player'), rival: at('rival') };
    this.crowd = new Crowd((this.field.seats ?? SEATS).map(([x, z]) => [C.x + x, C.z + z]));
    this.lent = o.lent ? FRIENDS[o.lent] : null;
    this.match = new LiftMatch({ level: o.level, rivalSpecial: this.pal.trick, playerSpecial: this.lent?.trick, keep: this.pal.keep, seed: (Math.random() * 1e9) | 0, first: 'player', lag: Math.max(0, LAG + off), from: o.start?.from, ...o.rules });
    if (o.start?.score) [this.match.score.player, this.match.score.rival] = o.start.score;
    this.rallyEl.textContent = o.rules?.drill ? `のこり ${o.rules.drill}球` : `${this.match.target}点先取`;
    this.app.gfx.targetFps = 60;
    this.app.gfx.meter.reset();
    const mk = (s: Side, who: string, label: string) => {
      const img = h('img', { src: faceUrl(who, 'smile'), alt: label }), b = h('b', { 'aria-label': `${label}の得点` }, '0');
      const sp = h('div', { class: 'lf-sp', 'aria-hidden': 'true' }, ...Array.from({ length: STREAK }, () => h('i')));
      return { img, b, sp, el: h('div', { class: `lf-side ${s === 'rival' ? 'r' : ''}` }, img, h('div', null, b, sp)) };
    };
    const a = mk('player', 'frank', 'フランク'), b = mk('rival', this.rival, this.pal.name);
    this.num = { player: a.b, rival: b.b };
    this.face = { player: a.img, rival: b.img };
    this.dots = { player: a.sp, rival: b.sp };
    this.ui.append(
      h('div', { class: 'lf-top' }, a.el, h('div', { class: 'lf-mid', role: 'status' }, this.rallyEl), b.el),
      this.hint,
      button(null, { class: 'paper round lf-pause', icon: 'menu', aria: '一時停止', onTap: () => this.pause(), id: 'lift-menu' }),
    );
    this.num.player.textContent = String(this.match.score.player);
    this.num.rival.textContent = String(this.match.score.rival);
    app.ui.prepend(this.ui);

    if (this.rival !== 'daniele') app.stage.daniele.setVisible(false);
    for (const s of ['player', 'rival'] as const) {
      const d = this.dog(s), p = this.SPOT[s];
      d.stopShot();
      d.place(p.x, p.z, p.yaw);
      d.setPose('ready', 0);
      d.setVisible(true);
      d.mood = s === 'player' ? 'smile' : 'smile';
      d.lookAt = this.gaze[s];
      d.lookWeight = 1;
    }
    stage.ball.visible = true;
    stage.ball.scale.setScalar(1);
    // 太陽の影は横へ流れて紛らわしいので、球の影は真下の1つだけにする
    stage.ball.layers.disable(CASTER_LAYER);
    stage.shadowFocus = C;
    stage.scene.add(this.mark.group, this.trail.mesh, this.sparks.points, this.crowd.group);
    this.contact('player', _a);
    this.pos.set(_a.x + 0.05, BALL_R, _a.z);
    this.focus.copy(C);
    this.crowd.gather(2, true);
    this.crowd.onFlap = (n) => app.audio.sfx('pigeons', { gain: Math.min(0.5, 0.12 * n + 0.1), rate: 1.1 });
    stage.rig.to(this.view, 0);
    app.hud.setButtons([]);
    app.hud.setGoal(null);
    app.hud.clearPins();
    app.hud.show(true);
    if (o.gallery) this.show = new Gallery(app, C, o.gallery, (who) => this.shout(who, CHEERS[who]));
    else app.audio.bgm('lifting', 0.6);
    window.addEventListener('pointerdown', this.onDown);
    window.addEventListener('keydown', this.onKey);
    this.sparks.burst(this.pos, 8, ['#ffffff']);
  }

  /** 幕が上がり始める。ここから時計を進める */
  open(): void {
    if (!this.behind) return;
    this.behind = false;
    this.trail.clear();
    this.sparks.clear();
    this.show?.hide();
    this.anchor = performance.now();
    // 試合の間は、となりの場所の先読みを休む
    this.app.stage.world.rest(true);
    this.app.gfx.meter.reset();
    if (this.o.words?.open) this.setBig(...this.o.words.open, 2300);
    else if (this.o.level === 'ex') this.setBig(`本気の${this.pal.name}`, '縮む輪は出ない。影と高さで読もう', 2300);
    else this.setBig(`${this.match.target}点先取`, '画面のどこかを、ワンタップで蹴る', 1900);
    this.app.audio.sfx('whistle_start', { delay: 0.5 });
  }
  /** 幕の裏の下ごしらえ。試合のとちゅうで初めて出る物（輪・尾・火花）も、一度描いておく。初めて描くこまは、用意に時間がかかるため */
  private rehearse(dt: number): void {
    const { C } = this, now = performance.now();
    this.anchor = now;
    this.moveBall(dt);
    this.moveDogs(dt);
    this.mark.target(C.x, C.z, 0.5, 1, 1, '#ffffff');
    this.mark.open(C.x, C.z, 1);
    this.trail.strength = 1;
    this.effects(dt, _a.copy(this.pos).setY(1 + Math.sin(now / 60) * 0.4));
    if (now - this.born > 2500) this.open(); // 幕を上げる係がいない使い方
  }
  private effects(dt: number, at: THREE.Vector3): void {
    const { stage, gfx } = this.app;
    this.trail.update(dt, at, stage.rig.cam.position);
    const px = (gfx.height * gfx.scale) / (2 * Math.tan((stage.rig.cam.fov * Math.PI) / 360));
    this.sparks.update(dt, px);
    this.crowd.update(dt, this.pos);
    this.show?.update(dt, this.pos, px);
    this.field.tick?.(dt, this.pos);
  }

  private dog(s: Side): Dog {
    return s === 'player' ? this.app.stage.frank : (this.app.stage.actor(this.rival) ?? this.app.stage.daniele);
  }

  /** 蹴る足が球に触れる位置(球の中心)。at は、立っている所の定位置からのずれ */
  private contact(s: Side, out: THREE.Vector3, at: Spot = HOME): THREE.Vector3 {
    const p = this.SPOT[s], k = this.dog(s).height, lx = (p.foot === 'R' ? -0.112 : 0.112) * k, lz = 0.3 * k;
    const c = Math.cos(p.yaw), n = Math.sin(p.yaw);
    return out.set(p.x + at.x + lx * c + lz * n, 0.47 * k, p.z + at.z - lx * n + lz * c);
  }

  private view: ShotFn = (portrait, aspect) => {
    const { C } = this, f = this.focus, tilt = clamp((this.pos.y - 1.6) * 0.12, 0, 0.3), w = this.wide;
    // ゆれが大きいほど引いて、少し上から見る。奥と手前の差が、画面の上下に出る
    if (portrait) {
      const fov = 50 + 3 * w, d = clamp((1.44 + 0.48 * w) / (Math.tan((fov * Math.PI) / 360) * aspect), 4.6, 7.6 + w);
      return shot(C.x + 0.3 + (f.x - C.x) * 0.1, 1.95 + 1.05 * w, C.z + d, C.x + (f.x - C.x) * 0.1, 1.62 - 0.2 * w + tilt, C.z, fov);
    }
    return shot(C.x + 0.5 + (f.x - C.x) * 0.12, 1.75 + 0.95 * w, C.z + 6.1 + 0.3 * w, C.x + (f.x - C.x) * 0.12, 1.52 - 0.12 * w + tilt, C.z, 38);
  };

  // ---------------------------------------------------------------- 指

  private onDown = (e: PointerEvent): void => {
    if ((e.target as Element).closest?.('button, a, input, .sheet-back, .result')) return;
    this.tapAt(e.timeStamp);
  };
  private onKey = (e: KeyboardEvent): void => {
    if (e.repeat || !['Space', 'Enter'].includes(e.code) || (e.target as Element).closest?.('.sheet-back, button')) return;
    e.preventDefault();
    this.tapAt(e.timeStamp);
  };
  /** 押した瞬間の時刻(performance.now と同じ基準)で判定する */
  private tapAt(stamp: number): void {
    if (this.behind || this.halted || this.ended || this.o.auto) return;
    const now = performance.now(), at = Math.abs(now - stamp) < 700 ? stamp : now;
    if (this.clock < 0.9) return; // 始まりの合図の間は受け付けない
    const t = this.clock + ((at - this.anchor) / 1000) * this.app.timeScale - LAG - this.app.save.data.settings.offset / 1000;
    this.o.watch?.tap(t);
    this.handle(this.match.tap(t));
  }

  // ---------------------------------------------------------------- 毎こま

  update(dt: number): void {
    const now = performance.now();
    let gap = (now - this.anchor) / 1000;
    // 処理が長く止まったあとに、いきなり失点させない
    if (gap > 0.3) gap = 0.034;
    this.anchor = now;
    if (this.halted) return;
    if (this.behind) return this.rehearse(dt);
    this.clock += gap * this.app.timeScale;
    if (!this.ended) {
      if (this.o.auto) this.autoPlay();
      this.handle(this.match.advance(this.clock));
    }
    this.swing('rival');
    this.swing('player');
    this.moveBall(dt);
    this.moveDogs(dt);
    // 球を目で追う。ただし、画面の奥へは顔を向けない（顔が見えなくなるので）
    for (const s of ['player', 'rival'] as const) {
      const at = this.dog(s).root.position, g = this.gaze[s].copy(this.pos);
      g.z = Math.max(g.z, at.z - 0.1 * Math.abs(g.x - at.x));
    }
    this.cues(dt);
    this.effects(dt, this.pos);
    this.focus.lerp(this.pos, damp(2.2, dt));
    this.zoom(dt);
    this.bounceQuiet -= dt;
  }

  private autoNext: number | null = null;
  private autoPlay(): void {
    const m = this.match;
    if (m.state === 'serve' && m.server === 'player') {
      if (this.clock > 1.2) this.handle(m.tap(this.clock));
      return;
    }
    if (m.state !== 'rally' || m.flight?.to !== 'player') {
      this.autoNext = null;
      return;
    }
    this.autoNext ??= m.arrival + this.o.auto!();
    if (this.clock >= this.autoNext) {
      this.autoNext = null;
      this.handle(m.tap(this.clock));
    }
  }

  /** 球が来る前に足を引き、蹴る瞬間に合わせて振りはじめる */
  private swing(s: Side): void {
    const m = this.match, d = this.dog(s), a = this.act[s], clip = `kick_${this.SPOT[s].foot}` as const, hit = d.contact[clip] ?? 0.2;
    if (s === 'rival') {
      const serve = m.rivalServeAt, n = serve !== null ? { at: serve, hit: true, special: false } : m.state === 'rally' && m.flight?.to === 'rival' ? m.rivalNext : null;
      if (!n || a.swung) return;
      const name = !n.hit ? 'miss' : n.special ? 'special' : clip, lead = !n.hit ? 0.12 : n.special ? (d.contact.special ?? 0.6) : hit;
      if (this.clock < n.at - lead) return;
      a.swung = true;
      d.play(name, { from: Math.max(0.001, this.clock - (n.at - lead)) });
      if (n.special) {
        d.mood = 'bold';
        this.app.audio.sfx('special_daniele', { pan: 0.4, rate: this.rival === 'daniele' ? 1 : voiceOf(this.rival).rate });
        // 頭や体で受ける技は、球のほうへ跳ぶ
        if (this.pal.trick === 'header' || this.pal.trick === 'rescue') Object.assign(a, { hopT: 0, hopA: this.pal.trick === 'header' ? 0.2 : 0.12 });
      }
      return;
    }
    const f = m.flight;
    if (m.state !== 'rally' || f?.to !== 'player') return;
    const left = m.arrival - this.clock, set = m.armed.player && this.lent?.trick !== 'rescue' && this.lent?.trick !== 'header';
    if (left < 0.3 && !a.swung) d.hold(set ? 'special' : clip, set ? smooth(0.3, 0.02, left) * 0.09 + 0.001 : smooth(0.3, 0.02, left) * 0.085 + 0.001);
  }

  /** 定位置から to だけずれた所へ、小またに跳んで動く。wait 秒後に動きだし、そこから within 秒のうちに着く */
  private run(s: Side, to: Spot, within: number, wait = 0): void {
    const a = this.act[s], far = Math.hypot(to.x - a.x, to.z - a.z);
    if (far < 0.015) return void (a.go = null);
    const dur = Math.min(Math.max(far / PACE, 0.16), Math.max(within, 0.12));
    a.go = { from: { x: a.x, z: a.z }, to, at: this.clock + wait, dur, n: Math.max(1, Math.round(dur / STEP)) };
  }

  private moveDogs(dt: number): void {
    for (const s of ['player', 'rival'] as const) {
      const a = this.act[s], d = this.dog(s), p = this.SPOT[s], g = a.go;
      let y = 0;
      if (g) {
        // 進むのは宙にいる間だけ。踏み切りと着地では止まるので、足がすべらない
        const u = clamp((this.clock - g.at) / g.dur, 0, 1), i = Math.min(g.n - 1, Math.floor(u * g.n)), up = clamp((u * g.n - i - 0.1) / 0.78, 0, 1), k = (i + up) / g.n;
        a.x = lerp(g.from.x, g.to.x, k);
        a.z = lerp(g.from.z, g.to.z, k);
        y = Math.sin(up * Math.PI) * (0.03 + (0.11 * Math.hypot(g.to.x - g.from.x, g.to.z - g.from.z)) / g.n);
        if (u >= 1) a.go = null;
      }
      a.hopT += dt;
      if (a.hopT < 0.42) y += Math.sin(clamp((a.hopT + 0.07) / 0.49, 0, 1) * Math.PI) * a.hopA;
      d.air = y > 0.002;
      d.root.position.set(p.x + a.x, y, p.z + a.z);
    }
  }

  private moveBall(dt: number): void {
    const m = this.match, f = m.flight, was = _a.copy(this.pos), st = this.app.stage;
    if (f && m.state === 'rally') {
      if (f !== this.cur) this.launch(f);
      if (!this.loose) {
        const b = ballPose(f, this.clock);
        this.pos.lerpVectors(this.from, this.dest, b.k).addScaledVector(SIDE, b.bend);
        this.pos.y += b.arc;
        if (dt > 1e-4) this.vel.subVectors(this.pos, was).divideScalar(dt);
        if (this.pos.y < BALL_R) {
          // 蹴りそこねた球は、地面ではねる
          this.pos.y = BALL_R;
          this.loose = true;
          this.vel.set(clamp(this.vel.x, -2.4, 2.4), clamp(-this.vel.y * 0.55, 1.6, 3.4), clamp(this.vel.z, -1.6, 1.6));
          this.app.audio.sfx(this.field.bounce ?? 'ball_bounce', { gain: 0.6 });
        }
      } else this.roll(dt);
    } else {
      this.cur = null;
      if (this.toss) {
        const q = this.toss;
        q.t += dt;
        const k = clamp(q.t / q.dur, 0, 1);
        this.pos.lerpVectors(q.from, q.to, k);
        this.pos.y = lerp(q.from.y, q.to.y, k) + Math.sin(k * Math.PI) * 0.75;
        if (k >= 1) this.toss = null;
      } else if (m.state === 'serve') {
        // 始める側の足もとで静かに待つ
        this.contact(m.server, _a);
        this.pos.set(_a.x, BALL_R, _a.z);
        this.vel.set(0, 0, 0);
      } else this.roll(dt);
    }
    // 回転
    const w = this.spin.length();
    if (w > 0.1) st.ball.quaternion.premultiply(_q.setFromAxisAngle(_a.copy(this.spin).divideScalar(w), w * dt));
    if (this.loose) this.spin.multiplyScalar(Math.exp(-1.6 * dt));
    st.ball.position.copy(this.pos);
    this.mark.ball(this.pos.x, this.pos.z, this.pos.y - BALL_R, BALL_R);
    const sq = this.field === GARDEN_FIELD ? floorSquare(this.pos.x, this.pos.z) : null;
    if (sq && f && m.state === 'rally' && this.trail.strength > 0) st.glow(sq[0], sq[1], this.trail.color, 0.3 + this.trail.strength * 0.35);
  }

  private launch(f: Flight): void {
    this.cur = f;
    if (f.to === 'player') this.o.watch?.ball({ at: f.t0 + f.dur, dur: f.dur, wide: WINDOW.bad * this.match.tight, rally: this.match.rally, special: !!f.special });
    this.loose = false;
    this.toss = null;
    this.from.copy(this.pos);
    this.contact(f.to, this.dest, f.spot);
    // 受ける側は、足を引くまでに着く。遠いときは、ぎりぎりまで走る。取りこぼすときは、あと少し届かない
    const a = this.act[f.to], next = f.to === 'rival' ? this.match.rivalNext : null;
    // ヘディングは、頭の高さで待つ
    if (next?.special ? this.pal.trick === 'header' : f.to === 'player' && this.match.armed.player && this.lent?.trick === 'header') this.dest.y = this.dog(f.to).height * 0.95 + 0.12;
    const far = Math.hypot(f.spot.x - a.x, f.spot.z - a.z);
    const short = next && !next.hit && f.run > 0.35 ? 0.62 : 1, to = { x: lerp(a.x, f.spot.x, short), z: lerp(a.z, f.spot.z, short) };
    this.run(f.to, to, Math.min(f.dur, next ? next.at - f.t0 : f.dur) - 0.07 - lerp(0.3, 0.12, clamp(far, 0, 1)), 0.07);
    a.swung = false;
    // 蹴った側は、足を下ろしてから、待つ所へ戻る
    this.run(f.from, this.match.stand[f.from], 0.3, 0.28);
    const dir = f.from === 'player' ? 1 : -1;
    if (f.special === 'spin') this.spin.set(0, 34, 0);
    else this.spin.set(SIDE.x, 0, SIDE.z).multiplyScalar(-dir * (f.grade === 'perfect' ? 15 : f.grade === 'bad' ? 4 : 8));
  }

  private roll(dt: number): void {
    const v = this.vel, p = this.pos;
    v.y -= 9.8 * dt;
    p.addScaledVector(v, dt);
    if (p.y < BALL_R) {
      p.y = BALL_R;
      if (v.y < -0.7) {
        if (this.bounceQuiet <= 0) this.app.audio.sfx(this.field.bounce ?? 'ball_bounce', { gain: clamp(-v.y / 6, 0.08, 0.6) });
        this.bounceQuiet = 0.08;
        v.y *= -0.52;
      } else v.y = 0;
      const e = Math.exp(-1.5 * dt);
      v.x *= e;
      v.z *= e;
    }
    const { C } = this, [x0, x1, z0, z1] = this.field.room ?? ROOM;
    p.x = clamp(p.x, C.x + x0, C.x + x1);
    p.z = clamp(p.z, C.z + z0, C.z + z1);
  }

  /** ゆれ幅に合わせて、少しずつカメラを引く。画面の外へ出そうなときは、急いで引く */
  private zoom(dt: number): void {
    const m = this.match, f = m.state === 'rally' ? this.cur : null;
    let need = 0;
    for (const s of ['player', 'rival'] as const)
      for (const q of f?.to === s ? [this.act[s], f.spot] : [this.act[s]]) need = Math.max(need, clamp((s === 'player' ? -q.x : q.x) * 2 + Math.max(0, q.z) * 0.4, 0, 1));
    const want = Math.max(f ? m.sway : 0, need);
    this.wide += (want - this.wide) * damp(need > this.wide ? 6 : 1.4, dt);
  }

  /** 足もとの輪。球の到着までの時間を、近づく輪で見せる */
  private cues(dt: number): void {
    const m = this.match, f = m.flight, mine = m.state === 'rally' && f?.to === 'player' && !this.ended;
    const serve = m.state === 'serve' && m.server === 'player' && this.clock > 0.9 && !this.toss;
    if (mine) {
      const left = m.arrival - this.clock, near = left / Math.min(0.85, f.dur * 0.8);
      const hot = Math.abs(left) < 0.075;
      this.mark.target(this.dest.x, this.dest.z, near, Math.min(1, (this.clock - f.t0) / 0.12), this.o.level === 'ex' ? 0 : 1, hot ? '#ffcf4a' : '#fffaf0');
    } else if (serve) {
      this.contact('player', _a);
      this.mark.target(_a.x, _a.z, 0, 0.8, 0, '#ffcf4a');
    } else this.mark.target(0, 0, 0, 0, 0, '#fff');
    // 相手のいない側。輪と同じく、本気の勝負では自分の目で読む
    const { way, room } = m.open, free = mine && this.o.level !== 'ex' && way !== 0 && room > 0.35;
    this.roomy += ((free ? 0.8 : 0) - this.roomy) * damp(free ? 9 : 14, dt);
    if (free) this.mark.open(this.SPOT.rival.x - 0.46, this.SPOT.rival.z + way * REACH.z * 0.75, this.roomy, this.clock * 5);
    else this.mark.open(0, 0, 0);
    if (this.swayTip > 0) this.swayTip -= dt;
    const seen = this.app.save.data.flags.liftOpen ?? 0;
    // 案内
    if (serve) this.setHint('go', 'タップで、キックオフ！');
    else if (mine && m.armed.player) this.setHint('sp', this.lent?.trick === 'rescue' ? '落としても、一度だけ拾える！' : '次のひと蹴りが、得意技になる！');
    else if (m.state === 'rally' && f?.special && f.to === 'player') this.setHint('trick', TRICK_TIPS[f.special]);
    else if (this.o.tutorial && this.taught < 3 && m.state !== 'over') this.setHint('ring', '影が輪に重なったら、タップ！');
    else if (this.swayTip > 0 && m.state === 'rally') this.setHint('sway', 'ここからは、落ちる場所がゆれるよ！');
    else if (free && seen < LEARNED) this.setHint(way < 0 ? 'back' : 'front', way < 0 ? '奥があいてる！ すこし早めに' : '手前があいてる！ すこし遅めに');
    else this.setHint('', '');
    this.trail.strength *= Math.exp(-0.9 * dt);
    if (m.state !== 'rally') this.trail.strength = 0;
  }
  private setHint(key: string, text: string): void {
    if (this.hintKey === key) return;
    this.hintKey = key;
    this.hint.hidden = !text;
    this.hint.textContent = text;
    this.hint.classList.toggle('go', key === 'go' || key === 'sp');
  }

  // ---------------------------------------------------------------- 出来事

  private handle(ev: LiftEvent[]): void {
    for (const e of ev) this.on(e);
  }
  private on(e: LiftEvent): void {
    const { audio, stage } = this.app, m = this.match, calm = this.app.save.data.settings.calm;
    switch (e.type) {
      case 'serve': {
        if (!this.started) this.started = e.t;
        this.clearBig();
        const d = this.dog(e.side), clip = `kick_${this.SPOT[e.side].foot}` as const;
        if (e.side === 'player') d.play(clip, { from: 0.13 });
        this.act.player.swung = false;
        audio.sfx('kick_good', { pan: e.side === 'player' ? -0.3 : 0.3 });
        this.trail.color.set('#fff3cf');
        this.trail.strength = 0.35;
        this.count(0);
        break;
      }
      case 'kick': {
        const L = LOOK[e.grade], me = e.side === 'player', d = this.dog(e.side), a = this.act[e.side];
        if (me) {
          a.swung = true;
          const head = e.special === 'header', clip = head ? 'cheer' : e.special ? 'special' : (`kick_${this.SPOT.player.foot}` as const);
          // 球が高いうちに押したら、跳んで届かせる
          a.hopA = head ? 0.2 : clamp(this.pos.y - 0.62, 0, 0.45);
          a.hopT = a.hopA > 0.03 ? 0 : 9;
          d.play(clip, { from: head ? 0.12 : e.special ? 0.4 : 0.145 });
          if (e.special !== 'rescue') this.deltas.push(e.delta); // 拾った球は、押した時刻ではない
          this.app.vibrate(e.grade === 'perfect' ? 22 : 10);
          const early = e.delta < 0, sways = m.sway > 0.12;
          this.pop(L.text, e.special ? null : e.open ? (early ? '奥へ、逆をついた！' : '手前へ、逆をついた！') : sways && e.grade !== 'bad' ? (early ? 'はやめ・奥へ' : 'おそめ・手前へ') : e.grade === 'perfect' ? null : early ? 'はやい' : 'おそい', L.color);
          if (e.open) {
            const f = this.app.save.data.flags;
            f.liftOpen = Math.min(LEARNED, (f.liftOpen ?? 0) + 1);
          }
          if (e.grade !== 'bad') this.taught++;
          d.mood = e.grade === 'perfect' ? 'grin' : e.grade === 'bad' ? 'worry' : 'smile';
        } else d.mood = e.grade === 'perfect' ? 'proud' : 'smile';
        audio.sfx(L.sfx, { pan: me ? -0.3 : 0.3, gain: me ? 1 : 0.7, rate: me ? 1 : 0.94 });
        this.trail.color.set(L.trail);
        this.trail.strength = { perfect: 1, great: 0.6, good: 0.35, bad: 0.25 }[e.grade];
        this.trail.life = e.grade === 'perfect' ? 0.34 : 0.24;
        this.trail.bow = 0;
        this.trail.width = 0.13;
        if (e.grade === 'perfect') {
          this.sparks.burst(this.pos, calm ? 6 : 14, ['#ffd45e', '#fff6d8', '#ff9d2e'], { speed: 2.1, size: 0.2 });
          stage.rig.shake(0.014);
          this.crowd.cheer(0.5);
        } else if (e.grade === 'great') this.sparks.burst(this.pos, 6, ['#bfe8ff', '#ffffff'], { speed: 1.5, size: 0.14 });
        if (e.special) this.special(e.side);
        this.count(e.rally);
        this.refreshDots();
        if (!this.told && m.sway > 0 && this.o.level !== 'ex' && (this.app.save.data.flags.liftOpen ?? 0) < LEARNED) {
          this.told = true;
          this.swayTip = 2.6;
        }
        // ラリーが続くほど、見物の鳩と歓声が増える
        if (this.show) {
          this.show.rally(e.rally, me);
          if (e.rally === 6) this.lead('start');
        } else {
          audio.ambience('crowd_loop_small', clamp((e.rally - 2) / 6, 0, 0.9));
          audio.ambience('crowd_loop_big', clamp((e.rally - 8) / 8, 0, 1));
          if (e.rally % 10 === 0) audio.sfx('cheer', { gain: 0.8 });
        }
        this.crowd.gather(this.show?.birds ?? 2 + Math.floor(e.rally * 0.9));
        if (e.rally % 10 === 0) this.crowd.cheer(1);
        break;
      }
      case 'armed':
        audio.sfx('special_ready', { pan: e.side === 'player' ? -0.2 : 0.3, gain: e.side === 'player' ? 1 : 0.7 });
        this.refreshDots();
        if (e.side === 'player') {
          this.dog('player').perk();
          this.face.player.src = faceUrl('frank', 'check');
        } else {
          this.face.rival.src = faceUrl(this.rival, 'check');
          this.say(this.pal.armed);
        }
        break;
      case 'whiff':
        audio.sfx('kick_whiff', { pan: -0.3 });
        this.act.player.swung = false;
        this.dog('player').play(`kick_${this.SPOT.player.foot}`, { from: 0.1, speed: 1.25 });
        this.pop('からぶり', 'まだ早い', '#7b6f95');
        break;
      case 'miss': {
        const me = e.side === 'player', d = this.dog(e.side);
        if (me) {
          d.play('miss');
          this.pop('MISS', null, '#d33d2c');
        }
        d.mood = 'sad';
        if (!this.loose) {
          this.loose = true;
          this.vel.set(clamp(this.vel.x, -2, 2), clamp(this.vel.y, -4, 2), clamp(this.vel.z, -1.2, 1.2));
        }
        audio.ambience('crowd_loop_small', 0);
        audio.ambience('crowd_loop_big', 0);
        this.show?.drop();
        break;
      }
      case 'point': {
        const me = e.side === 'player';
        this.o.watch?.point?.(e.rally, me);
        this.num.player.textContent = String(e.player);
        this.num.rival.textContent = String(e.rival);
        const n = this.num[e.side];
        n.classList.remove('hit');
        void n.offsetWidth;
        n.classList.add('hit');
        this.face.player.src = faceUrl('frank', me ? 'win' : 'loss');
        this.face.rival.src = faceUrl(this.rival, me ? 'loss' : 'win');
        audio.sfx('point', { delay: 0.12 });
        audio.sfx(me ? 'cheer' : 'aww', { gain: 0.7, delay: 0.1 });
        this.refreshDots();
        const w = this.dog(e.side);
        w.mood = 'joy';
        w.play(e.side === 'player' ? 'cheer' : 'wave1');
        this.crowd.cheer(me ? 1 : 0.3);
        const last = Math.max(e.player, e.rival);
        if (this.o.level === 'ex' && me && !this.roused && e.player - e.rival >= 2 && last < m.target) {
          // 負けているほど、取りこぼさなくなる（core.ts の TENSION）。その合図
          this.roused = true;
          setTimeout(() => !this.gone && this.say(this.pal.roused), 1500);
        }
        if (!me && last < m.target) this.lead('down', 300);
        if (last < m.target && !this.o.rules?.drill) this.setBig(me ? 'フランクに 1点！' : `${this.pal.name}に 1点`, last === m.target - 1 ? 'あと1点で決着' : `ラリー ${e.rally}`, 1250);
        break;
      }
      case 'ready': {
        this.contact(e.side, _a);
        this.toss = { t: 0, from: this.pos.clone(), to: new THREE.Vector3(_a.x, BALL_R, _a.z), dur: 0.5 };
        this.run('player', HOME, 0.5);
        this.run('rival', HOME, 0.5);
        this.act.player.swung = this.act.rival.swung = false;
        for (const s of ['player', 'rival'] as const) this.dog(s).mood = s === 'player' ? 'smile' : 'smile';
        this.face.player.src = faceUrl('frank', 'smile');
        this.face.rival.src = faceUrl(this.rival, 'smile');
        if (this.o.rules?.drill) this.count(0);
        else if (m.score.player === m.target - 1 && e.side === 'rival') this.lead('last');
        if (!this.o.rules?.drill) this.rallyEl.textContent = m.score.player === m.target - 1 || m.score.rival === m.target - 1 ? 'マッチポイント' : `${m.target}点先取`;
        break;
      }
      case 'over':
        this.finish(e.winner === 'player', e.t);
        break;
    }
  }

  private special(s: Side): void {
    const me = s === 'player', by = me ? this.lent : this.pal, c = by ? [...by.glow] : ['#ff9a1f', '#ffe08a', '#ffffff'];
    if (me) this.app.audio.sfx('special_frank', { pan: -0.2 });
    this.trail.color.set(c[0]);
    this.trail.strength = 1.25;
    this.trail.life = 0.55;
    if (by?.trick === 'rainbow') Object.assign(this.trail, { bow: 1, width: 0.3, life: 1.1, strength: 1 });
    this.sparks.burst(this.pos, 22, c, { speed: 2.6, size: 0.22, life: 0.7 });
    this.setBig(by ? by.call : 'くるくるボール！', null, 900);
    this.app.stage.rig.shake(0.02);
    this.face[s].src = faceUrl(me ? 'frank' : this.rival, 'smile');
  }

  private finish(win: boolean, t: number): void {
    this.ended = true;
    const { audio } = this.app, m = this.match, f = this.dog('player'), d = this.dog('rival');
    audio.bgm(null, 0.5);
    this.setHint('', '');
    if (this.o.words?.over) this.setBig(this.o.words.over, null, 2600);
    else this.setBig(win ? 'フランクの\n勝ち！' : `${this.pal.name}の\n勝ち`, `${m.score.player} - ${m.score.rival}`, 2600);
    setTimeout(() => {
      audio.jingle(win ? 'lift_win' : 'lift_lose');
      if (win) this.sparks.burst(_a.copy(this.C).setY(2.6), 60, ['#ee7f1a', '#f4b63f', '#1d9b63', '#ffffff', '#d33d2c'], { speed: 1.6, up: 1.8, gravity: 2.2, life: 1.8, size: 0.16, spread: 2.2 });
      f.mood = win ? 'joy' : 'sad';
      d.mood = win ? 'smile' : 'grin';
      f.setPose(win ? 'idle' : 'sad');
      if (win) f.play('cheer');
      else d.play('wave1');
      this.crowd.cheer(1);
    }, 420);
    const st = m.stats, offset = this.o.auto ? null : suggestOffset(this.deltas, this.app.save.data.settings.offset);
    setTimeout(() => {
      if (this.gone) return;
      this.o.onEnd({ win, me: m.score.player, foe: m.score.rival, rally: st.bestRally, perfect: st.perfect, specials: st.specials, sec: t - this.started, offset });
    }, 2700);
  }

  // ---------------------------------------------------------------- 表示

  private count(rally: number): void {
    const { drill } = this.o.rules ?? {};
    if (drill) this.num.player.textContent = String(this.match.taken - this.match.score.rival);
    this.rallyEl.textContent = drill ? `のこり ${drill - this.match.taken}球` : `ラリー ${rally}`;
  }

  private refreshDots(): void {
    for (const s of ['player', 'rival'] as const) {
      const n = this.match.armed[s] ? STREAK : this.match.streak[s];
      this.dots[s].classList.toggle('full', this.match.armed[s]);
      [...this.dots[s].children].forEach((x, i) => x.classList.toggle('on', i < n));
    }
  }
  private pop(text: string, sub: string | null, color: string): void {
    const { stage, gfx } = this.app;
    // フランクの頭の上。顔にも、飛んでいく球にも重ねない
    const v = _a.copy(stage.frank.root.position).setY(1.27).project(stage.rig.cam);
    const x = clamp(((v.x + 1) / 2) * gfx.width, 88, gfx.width - 88), y = ((1 - v.y) / 2) * gfx.height;
    this.ui.querySelectorAll('.lf-grade').forEach((e) => e.remove());
    const el = h('div', { class: 'lf-grade', style: { transform: `translate(${x}px, ${y}px)` } }, h('b', { style: { '--c': color } }, text, sub ? h('small', null, sub) : null));
    this.ui.append(el);
    setTimeout(() => el.remove(), 800);
  }
  private setBig(text: string, sub: string | null, ms: number): void {
    this.clearBig();
    const el = h('div', { class: 'lf-big' }, phrase(text), sub ? h('small', null, sub) : null);
    this.big = el;
    this.ui.append(el);
    setTimeout(() => void leave(el, 200), ms);
  }
  private clearBig(): void {
    if (this.big) void leave(this.big, 120);
    this.big = null;
  }
  private say(text: string): void {
    const d = this.dog('rival');
    this.app.hud.bubble(text, () => d.headPosition().add(new THREE.Vector3(0, 0.45, 0)), 1.5);
  }

  /** 応援団長のひと声。1試合に、はじめ・はじめて点をとられたとき・あと1点で、1度ずつ */
  private lead(when: 'start' | 'down' | 'last', wait = 0): void {
    const who = this.o.gallery?.captain, c = who ? CAPTAINS[who] : null;
    if (!who || !c || this.led.has(when)) return;
    this.led.add(when);
    setTimeout(() => !this.gone && !this.ended && this.shout(who, c[when], 1500), wait);
  }

  /** 大会で負けた友だちの声援。案内と同じ、影の動かない下のほうに、顔とひとこと */
  private shout(who: string, say: string, ms = 1900): void {
    const el = h('div', { class: 'lf-hint lf-call', role: 'status' }, h('img', { src: faceUrl(who, 'smile'), alt: FRIENDS[who].name }), h('span', null, phrase(say)));
    this.app.audio.sfx('blip_frank', { gain: 0.7, rate: voiceOf(who).rate });
    this.ui.append(el);
    setTimeout(() => void leave(el, 200), ms);
  }

  // ---------------------------------------------------------------- 中断

  private pause(): void {
    if (this.halted || this.ended) return;
    this.halted = true;
    this.app.paused = true;
    let next: 'on' | 'quit' = 'on';
    const sh = sheet(this.app, 'ひと休み', {
      onClose: () => {
        this.app.paused = false;
        this.halted = false;
        this.anchor = performance.now();
        if (next === 'quit') this.o.onQuit();
      },
    });
    sh.body.append(note(`いま ${this.match.score.player} - ${this.match.score.rival}。落とした側の相手に1点、先に${this.match.target}点で勝ちです。`));
    sh.foot.append(
      button('つづける', { class: 'orange', icon: 'play', onTap: () => sh.close() }),
      button('設定', { class: 'paper', icon: 'gear', onTap: () => openSettings(this.app) }),
      button('やめる', {
        class: 'paper',
        icon: 'back',
        onTap: () =>
          void confirmBox(this.app, { title: '勝負をやめますか？', text: this.o.words?.quit ?? 'この試合の得点は残りません。', yes: 'やめる', no: 'つづける', danger: true }).then((y) => {
            if (!y) return;
            next = 'quit';
            sh.close();
          }),
      }),
    );
  }
  suspend(): void {
    if (document.hidden && !this.o.auto) this.pause();
  }

  private gone = false;
  exit(): void {
    this.gone = true;
    window.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('keydown', this.onKey);
    const { stage, audio, hud } = this.app;
    stage.world.rest(false);
    audio.silenceAmbience();
    stage.ball.layers.enable(CASTER_LAYER);
    stage.shadowFocus = null;
    for (const d of [stage.frank, this.dog('rival')]) {
      d.stopShot();
      d.lookAt = null;
      d.air = false;
      d.root.position.y = 0;
      d.setPose('idle', 0);
    }
    this.mark.dispose();
    this.trail.dispose();
    this.sparks.dispose();
    this.crowd.dispose();
    this.show?.dispose();
    hud.show(false);
    void leave(this.ui, 0);
  }
}
