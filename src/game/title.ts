import * as THREE from 'three';
import { clamp } from '../core/math';
import { button, h, icon, leave, type IconName } from '../ui/dom';
import { NOT_KEPT } from '../ui/menus';
import { phrase } from '../ui/phrase';
import { shot, type ShotFn } from '../world/camera';
import type { App, Mode } from './app';

export interface TitleActions {
  onContinue: (() => void) | null;
  /** つづきからの下に出す、いまの場所 */
  where?: string;
  onNew: () => void;
  onFree: () => void;
  onLift: () => void;
  onClass: () => void;
  onNotebook: () => void;
  onSettings: () => void;
  /** 節目へ飛ぶ、確認用のボタン。無ければ出さない */
  onCheck?: () => void;
}

/** 題名画面。朝の庭で、2匹がこちらを見ている */
export class TitleMode implements Mode {
  readonly name = 'title';
  private ui: HTMLElement;
  private t = 0;
  private next = 3.5;
  private eye = new THREE.Vector3();
  /** 足もとを置く高さ。画面の上端が 0、下端が 1 */
  private feet = 0.72;
  private size = [0, 0];

  constructor(
    private app: App,
    a: TitleActions,
  ) {
    const { frank, daniele, rig, ball } = app.stage;
    frank.stopShot();
    daniele.stopShot();
    frank.place(-0.92, -1.35, 0.16);
    daniele.place(0.42, -1.62, -0.2);
    for (const d of [frank, daniele]) {
      d.setPose('idle', 0);
      d.setVisible(true);
      d.lookWeight = 1;
    }
    frank.mood = 'grin';
    daniele.mood = 'smile';
    ball.visible = true;
    ball.scale.setScalar(1);
    ball.position.set(-0.28, 0.155, -0.82);
    ball.quaternion.setFromEuler(new THREE.Euler(0.5, 0.7, 0.2));
    app.stage.shadowFocus = new THREE.Vector3(-0.2, 0, -1.4);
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
      h('div', { class: 'logo-box' }, h('h1', { class: 'logo' }, h('span', null, 'フランク'), h('br'), h('span', { class: 'c' }, 'チェス')), h('p', { class: 'logo-sub' }, 'あの夏のイタリア')),
      h(
        'div',
        { class: 'title-menu' },
        a.onContinue ? button([h('b', null, 'つづきから'), a.where ? h('small', null, a.where) : null], { class: 'orange go', onTap: a.onContinue, id: 'continue' }) : null,
        button('はじめから', { class: a.onContinue ? 'paper' : 'orange', onTap: a.onNew, id: 'new-game' }),
        h('div', { class: 'sub' }, tile('対局', 'pawn', a.onFree), tile('リフティング', 'ball', a.onLift), tile('教室', 'school', a.onClass), tile('手帳', 'book', a.onNotebook), tile('設定', 'gear', a.onSettings)),
        app.save.status === 'ok' ? null : h('p', { class: 'title-foot warn', role: 'status' }, phrase(NOT_KEPT)),
        h('div', { class: 'title-foot pick' }, h('span', null, 'ローマ編・試作版'), a.onCheck ? button('場面をえらぶ（確認用）', { class: 'chip', icon: 'skip', onTap: a.onCheck, id: 'check' }) : null),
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
    const s = Math.sin(t * 0.11), c = Math.cos(t * 0.09);
    if (portrait) {
      // 2匹が横幅に入るところまで下がり、足もとが feet の高さに来るように上下を向く
      const d = Math.max(5.5, 2.6 / aspect), ey = 1.32, half = Math.tan((45 * Math.PI) / 360);
      const tilt = Math.atan(ey / d) - Math.atan((this.feet - 0.5) * 2 * half);
      return shot(-0.25 + s * 0.35, ey + c * 0.06, d - 1.6, -0.25 + s * 0.05, ey - d * Math.tan(tilt), -1.6, 45);
    }
    // 横に長いほど左へ振り、左に置いたメニューが犬に重ならないようにする
    const x = clamp((aspect - 1.3) * 0.6, 0, 0.42);
    return shot(-1.25 - x * 0.7 + s * 0.3, 1.25 + c * 0.05, 2.9, -1.0 - x + s * 0.05, 0.92, -1.6, 37);
  };

  update(dt: number): void {
    this.t += dt;
    this.fit();
    const { frank, daniele, rig } = this.app.stage;
    const e = this.eye.copy(rig.cam.position);
    frank.lookAt = Math.sin(this.t * 0.45) > -0.35 ? e : daniele;
    daniele.lookAt = Math.sin(this.t * 0.4 + 2) > -0.2 ? e : frank;
    this.next -= dt;
    if (this.next < 0 && !frank.busy && !daniele.busy) {
      this.next = 5 + Math.random() * 5;
      const who = Math.random() < 0.6 ? frank : daniele;
      if (who === frank) {
        frank.perk();
        frank.play(Math.random() < 0.5 ? 'wave1' : 'cheer');
      } else daniele.play('wave1');
    }
  }

  exit(): void {
    void leave(this.ui, 260);
    this.app.audio.silenceAmbience();
    this.app.stage.shadowFocus = null;
    this.app.stage.frank.lookAt = this.app.stage.daniele.lookAt = null;
  }
}
