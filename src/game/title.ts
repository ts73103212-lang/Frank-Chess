import * as THREE from 'three';
import type { Dog, DogId } from '../characters/dog';
import { clamp } from '../core/math';
import { crowned } from '../core/save';
import { button, h, icon, leave, type IconName } from '../ui/dom';
import { NOT_KEPT } from '../ui/menus';
import { flyLabel } from '../ui/offline';
import { phrase } from '../ui/phrase';
import { STAR } from '../ui/stars';
import { shot, type ShotFn } from '../world/camera';
import type { App, Mode } from './app';
import { CHECK_PAGE, EDITION } from './milestones';

/** フランクと並ぶ友だちと、2匹のまん中 */
export interface TitleGuest {
  id: DogId;
  x: number;
  z: number;
}
/** 朝の庭で、兄と並ぶときの、2匹のまん中 */
const HOME = { x: -0.25, z: -1.6 };
/** 旅のおわりまで見た人の、題名の上の四つ星。四つ目は、ひと息おいてともる */
const stars = (calm: boolean): HTMLElement => h('div', { class: `stelle${calm ? ' calm' : ''}`, 'aria-hidden': 'true', html: STAR.repeat(4) });

export interface TitleActions {
  /** 兄のほかの友だちと並ぶとき。先に stage.bring で呼んでおく */
  guest?: TitleGuest | null;
  onContinue: (() => void) | null;
  /** つづきからの下に出す、いまの場所 */
  where?: string;
  onNew: () => void;
  onFree: () => void;
  onLift: () => void;
  onClass: () => void;
  onNotebook: () => void;
  onSettings: () => void;
  /** ホーム画面にアイコンを置く手順。無ければ出さない */
  onHome?: () => void;
  /** 電波が無くても遊べるように、保存する画面。できない置き場所では出さない */
  onFly?: () => void;
  /** 節目へ飛ぶ、確認用のボタン。無ければ出さない */
  onCheck?: () => void;
}

/** 「大会の見本」のページでは、リフティングに関わる物だけを出す（街や対局のファイルは、送っていない） */
const CUP = import.meta.env.VITE_START === 'cup';

/** 題名画面。朝の庭で、兄弟がこちらを見ている。友だちと遊んだすぐあとは、その子の街で、その子と */
export class TitleMode implements Mode {
  readonly name = 'title';
  private ui: HTMLElement;
  private t = 0;
  private next = 3.5;
  private eye = new THREE.Vector3();
  /** 足もとを置く高さ。画面の上端が 0、下端が 1 */
  private feet = 0.72;
  private size = [0, 0];
  /** フランクのとなりに立つ子と、2匹のまん中 */
  private pal: Dog;
  private mid: { x: number; z: number };

  constructor(
    private app: App,
    a: TitleActions,
  ) {
    const { stage } = app, { frank, daniele, rig, ball } = stage, { x, z } = (this.mid = a.guest ?? HOME);
    const pal = (this.pal = (a.guest && stage.actor(a.guest.id)) || daniele);
    daniele.setVisible(pal === daniele);
    frank.stopShot();
    pal.stopShot();
    frank.place(x - 0.67, z + 0.25, 0.16);
    pal.place(x + 0.67, z - 0.02, -0.2);
    for (const d of [frank, pal]) {
      d.setPose('idle', 0);
      d.setVisible(true);
      d.lookWeight = 1;
    }
    frank.mood = 'grin';
    pal.mood = 'smile';
    ball.visible = true;
    ball.scale.setScalar(1);
    ball.position.set(x - 0.03, 0.155, z + 0.78);
    ball.quaternion.setFromEuler(new THREE.Euler(0.5, 0.7, 0.2));
    stage.shadowFocus = new THREE.Vector3(x + 0.05, 0, z + 0.2);
    rig.to(this.shot, 0);
    const tile = (label: string, ic: IconName, run: () => void) => {
      const b = h('button', { class: 'tile', type: 'button' }, icon(ic), h('span', null, label));
      let last = 0;
      b.addEventListener('click', () => {
        if (performance.now() - last < 300) return;
        last = performance.now();
        run();
      });
      return b;
    };
    this.ui = h(
      'div',
      { class: 'title' },
      h('div', { class: 'logo-box' }, crowned(app.save.data) ? stars(app.save.data.settings.calm) : null, h('h1', { class: 'logo' }, h('span', null, 'フランク'), h('br'), h('span', { class: 'c' }, 'チェス')), h('p', { class: 'logo-sub' }, 'あの夏のイタリア')),
      h(
        'div',
        { class: 'title-menu' },
        CUP ? null : a.onContinue ? button([h('b', null, 'つづきから'), a.where ? h('small', null, a.where) : null], { class: 'orange go', onTap: a.onContinue, id: 'continue' }) : null,
        CUP ? null : button('はじめから', { class: a.onContinue ? 'paper' : 'orange', onTap: a.onNew, id: 'new-game' }),
        h('div', { class: 'sub', style: CUP ? { gridTemplateColumns: 'repeat(3, 1fr)' } : {} }, CUP ? null : tile('対局', 'pawn', a.onFree), tile('リフティング', 'ball', a.onLift), CUP ? null : tile('教室', 'school', a.onClass), tile('手帳', 'book', a.onNotebook), tile('設定', 'gear', a.onSettings)),
        app.save.status === 'ok' ? null : h('p', { class: 'title-foot warn', role: 'status' }, phrase(NOT_KEPT)),
        a.onCheck ? h('div', { class: 'title-foot pick' }, button('場面をえらぶ（確認用）', { class: 'chip', icon: 'skip', onTap: a.onCheck, id: 'check' })) : null,
        a.onHome || a.onFly
          ? h('div', { class: 'title-foot pick' }, a.onHome ? button('ホーム画面に追加', { class: 'chip', icon: 'home', onTap: a.onHome, id: 'to-home' }) : null, a.onFly ? button(flyLabel(), { class: 'chip', onTap: a.onFly, id: 'fly' }) : null)
          : null,
        CHECK_PAGE ? h('p', { class: 'title-foot', id: 'edition' }, `場面チェック用　版 ${EDITION}`) : null,
      ),
    );
    app.ui.prepend(this.ui);
    app.audio.bgm('title');
    app.audio.ambience('birds_loop', 0.7);
  }

  /** 縦長の画面で、題名の文字とボタンの間に2匹を立たせる。ボタンの数や画面の高さで空きが変わるので、実物を測る */
  private fit(): void {
    const { width, height } = this.app.gfx;
    if (width === this.size[0] && height === this.size[1]) return;
    this.size = [width, height];
    const at = (css: string) => this.ui.querySelector(css)!.getBoundingClientRect(), H = Math.max(1, height);
    const menu = at('.title-menu').top / H, logo = at('.logo-box').bottom / H;
    // 0.3 は、足もとから耳の先まで。前に置いた球も見せたいが、せまければ顔を優先する
    this.feet = clamp(Math.max(menu - 0.055, logo + 0.3), 0.3, menu - 0.01);
  }
  /** ゆっくりと近づき、わずかに横へ流れる */
  private shot: ShotFn = (portrait, aspect, t) => {
    const s = Math.sin(t * 0.11), c = Math.cos(t * 0.09), { x: X, z: Z } = this.mid;
    if (portrait) {
      // 2匹が横幅に入るところまで下がり、足もとが feet の高さに来るように上下を向く。兄より背の高い子となら、そのぶん引く
      const d = Math.max(5.5, 2.6 / aspect) * Math.max(1, this.pal.height / 1.1), ey = 1.32, half = Math.tan((45 * Math.PI) / 360);
      const tilt = Math.atan(ey / d) - Math.atan((this.feet - 0.5) * 2 * half);
      return shot(X + s * 0.35, ey + c * 0.06, Z + d, X + s * 0.05, ey - d * Math.tan(tilt), Z, 45);
    }
    // 横に長いほど左へ振り、左に置いたメニューが犬に重ならないようにする
    const x = clamp((aspect - 1.3) * 0.6, 0, 0.42);
    return shot(X - 1 - x * 0.7 + s * 0.3, 1.25 + c * 0.05, Z + 4.5, X - 0.75 - x + s * 0.05, 0.92, Z, 37);
  };

  update(dt: number): void {
    this.t += dt;
    this.fit();
    const { pal } = this, { frank, rig } = this.app.stage;
    const e = this.eye.copy(rig.cam.position);
    frank.lookAt = Math.sin(this.t * 0.45) > -0.35 ? e : pal;
    pal.lookAt = Math.sin(this.t * 0.4 + 2) > -0.2 ? e : frank;
    this.next -= dt;
    if (this.next < 0 && !frank.busy && !pal.busy) {
      this.next = 5 + Math.random() * 5;
      if (Math.random() < 0.6) {
        frank.perk();
        frank.play(Math.random() < 0.5 ? 'wave1' : 'cheer');
      } else pal.play('wave1');
    }
  }

  exit(): void {
    void leave(this.ui, 260);
    this.app.audio.silenceAmbience();
    this.app.stage.shadowFocus = null;
    this.app.stage.frank.lookAt = this.pal.lookAt = null;
  }
}
