// 「100回の速さテスト」。大会の速さと判定の幅を決めるために、本人が自分の端末でためすページ。
// VITE_START=speed のときだけ組み立てに入る。試合の画面は本物（LiftMode）で、相手だけが、一度も落とさない専用の相手。
import './speed.css';
import type { LiftOptions } from '../lifting/core';
import { about, type Came, chances, measure, type Skill } from '../lifting/skill';
import { button, fresh, h, leave, uiSound } from '../ui/dom';
import { segRow } from '../ui/menus';
import { phrase } from '../ui/phrase';
import { shot } from '../world/camera';
import type { App } from './app';
import { GARDEN_FIELD, LiftMode, type LiftEnd } from './lift';
import { SceneMode } from './scene';

type Kind = 'rally' | 'now' | 'fast';
const BALLS = 40, KEY = 'frank-chess-speed';
/** 1回ぶんの記録。名前や端末の種類は集めない */
interface Note {
  at: number;
  kind: Kind;
  /** 球がとどく時間(秒)。つなげてみるときは、回ごとに変わるので 0 */
  dur: number;
  rally: number;
  balls: number;
  hit: number;
  sd: number;
  mean: number;
  fps: number;
  slow: number;
  capped: boolean;
  offset: number;
  w: number;
  h: number;
  /** 球ごとの、何回めか・判定の幅・ずれ（ミリ秒。null は押さなかった球） */
  each: [number, number, number | null][];
}
interface Db {
  doc(path: string): { set(v: unknown): Promise<unknown> };
}

const LABEL: Record<Kind, string> = { rally: '1 つなげる', now: '2 100回め', fast: '3 もっと速い' };

export class SpeedTest {
  private fast = 0.45;
  private past: Note[] = [];
  private db: Promise<Db | null>;
  constructor(private app: App) {
    const c = (window as unknown as { claude?: { use(n: string): Promise<Db | null> } }).claude;
    this.db = c ? c.use('db').catch(() => null) : Promise.resolve(null);
    try {
      this.past = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Note[];
    } catch {
      /* 前の記録が無くても遊べる */
    }
  }

  private async go(f: () => void, first = false): Promise<void> {
    if (!first) await this.app.veil(true, 260);
    f();
    await this.app.settle();
    this.app.mode?.open?.();
    await this.app.veil(false, 260);
  }

  async home(first = false): Promise<void> {
    const { app } = this, { stage } = app, low = h('p', { class: 'low', role: 'status' });
    const tell = (): void => {
      const on = app.gfx.capped;
      if (low.classList.contains('bad') === on && low.textContent) return;
      low.classList.toggle('bad', on);
      low.replaceChildren(phrase(on ? 'いま、画面の速さが半分に抑えられています。低電力モードを切ってください。' : 'はじめる前に、iPhone の「低電力モード」を切ってください。'));
    };
    const go = (n: string, kind: Kind, name: string, text: string) =>
      h('button', { type: 'button', class: 'sp-go', id: `go-${kind}`, on: { click: () => (uiSound('ui_ok'), void this.run(kind)) } }, h('i', null, n), h('span', null, h('b', null, name), h('small', null, text)));
    const card = h('div', { class: 'sp-card' },
      h('h1', null, '100回の速さテスト'),
      h('p', null, phrase('相手は、ぜったいに落としません。画面のどこでも、球が来たらタップ。')),
      low,
      go('1', 'rally', 'つなげてみる', '落とすまで。何回つづく？'),
      go('2', 'now', `100回めの速さを ${BALLS}球`, '約1分。落としても、つぎが来る'),
      go('3', 'fast', `もっと速い ${BALLS}球`, '大会を、どこまで速くできる？'),
      segRow<number>('3の速さ（球がとどく秒）', [[0.5, '0.50'], [0.45, '0.45'], [0.4, '0.40']], this.fast, (v) => (this.fast = v)),
      this.past.length ? h('ul', { class: 'sp-past' }, this.past.slice(-4).reverse().map((n) => h('li', null, this.line(n)))) : null);
    const ui = h('div', { class: 'layer sp-home', data: fresh() }, card);
    await this.go(() => {
      app.setMode(() => new SceneMode(tell, () => void leave(ui, 120)));
      const { x, z } = GARDEN_FIELD;
      stage.frank.place(x - 0.55, z, 0.25);
      stage.daniele.place(x + 0.55, z - 0.2, -0.2);
      for (const d of [stage.frank, stage.daniele]) {
        d.setVisible(true);
        d.setPose('idle', 0);
        d.mood = 'smile';
      }
      stage.ball.visible = false;
      stage.shadowFocus = null;
      stage.rig.to((portrait) => (portrait ? shot(x, 1.2, z + 7.5, x, -0.75, z, 50) : shot(x - 1, 1.2, z + 5, x - 1, 0.7, z, 40)), 0);
      tell();
      app.ui.prepend(ui);
    }, first);
  }

  private async run(kind: Kind): Promise<void> {
    const { app } = this, balls: Came[] = [], taps: number[] = [], dur = kind === 'now' ? 0.56 : this.fast;
    // どれも、決勝の相手と同じ「本気」の決まり。③だけ、球の速さの限りを上げる
    const rules: Partial<LiftOptions> = kind === 'rally' ? { keep: 95, steady: true, target: 1 } : { keep: 95, steady: true, drill: BALLS, from: 100, power: kind === 'fast' ? { least: dur, haste: [0.0125, 0.5, 10] } : {} };
    await this.go(() => {
      app.stage.ball.visible = true;
      app.setMode(() => new LiftMode(app, {
        level: 'ex',
        rules,
        words: { open: kind === 'rally' ? ['落とすまで', '影と高さで読もう'] : [`${BALLS}球`, 'はじめから、全速力'], over: 'おわり！' },
        watch: { ball: (b) => balls.push(b), tap: (t) => taps.push(t) },
        onQuit: () => void this.home(),
        onEnd: (r) => this.done(kind, kind === 'rally' ? 0 : dur, r, measure(balls, taps), balls),
      }));
    });
  }

  private done(kind: Kind, dur: number, r: LiftEnd, s: Skill, balls: Came[]): void {
    const { app } = this, f = app.gfx.meter.report(app.gfx), hit = kind === 'rally' ? balls.length - 1 : balls.length - r.foe, { settings } = app.save.data;
    const n: Note = {
      at: Date.now(), kind, dur, rally: kind === 'rally' ? r.rally : 0, balls: balls.length, hit, sd: Math.round(s.sd), mean: Math.round(s.mean), fps: Math.round(f.fpsAvg), slow: +f.over33.toFixed(3), capped: app.gfx.capped || (f.fpsAvg > 26 && f.fpsAvg < 33), offset: settings.offset,
      w: innerWidth, h: innerHeight, each: balls.map((b, i) => [b.rally, Math.round(b.wide * 1000), s.off[i]]),
    };
    this.keep(n);
    const p = chances(n.sd), side = Math.abs(n.mean) < 12 ? 'くせは、ほとんどありません。' : `いつも、少し${n.mean > 0 ? '遅' : '早'}めです（${Math.abs(n.mean)}ミリ秒）。`, share = hit / balls.length;
    const say = s.n < 8 ? 'タップの数が少ないので、腕前は、まだ分かりません。もう一度どうぞ。'
      : kind === 'fast' ? `${side}この速さは、${share >= 0.9 ? '余裕があります。' : share >= 0.75 ? 'がんばれば続けられそうです。' : '続けるのは、むずかしそうです。'}`
      : `${side}この腕前なら、100回まで届く見こみは${about(p.reach)}、決勝に勝てる見こみは${about(p.final)}。`;
    const close = (next: () => unknown) => () => (void leave(card, 180), void next());
    const copied = button('結果を写す', { class: 'paper', id: 'copy', onTap: () => void (navigator.clipboard?.writeText(this.past.map((x) => this.line(x)).join('\n')) ?? Promise.reject(new Error())).then(() => (copied.textContent = '写しました'), () => (copied.textContent = '写せませんでした')) });
    const cell = (v: string | number, t: string) => h('div', null, h('b', null, v), t);
    const tune = r.offset === null || n.capped ? null : h('div', { class: 'tune' }, h('p', null, phrase('判定のほうを、くせに合わせられます。')), button('合わせる', { class: 'paper', id: 'tune', onTap: () => {
      settings.offset = r.offset!;
      app.save.save();
      tune!.replaceChildren(h('p', null, phrase('合わせました。もう一度どうぞ。')));
    } }));
    const card = h('div', { class: 'result', data: fresh() }, h('div', { class: 'card' },
      h('h2', null, kind === 'rally' ? `${n.rally}回 つづきました` : `${n.balls}球のうち、${hit}球`),
      h('div', { class: 'nums' }, kind === 'rally' ? cell(n.rally, 'ラリー') : cell(`${Math.round(share * 100)}%`, '返せた割合'), cell(s.n < 2 ? '—' : `±${n.sd}`, 'ずれ(ミリ秒)'), cell(n.fps, '画面(fps)')),
      h('p', { class: 'say' }, phrase(say)),
      n.capped ? h('p', { class: 'low bad' }, phrase('画面の速さが、半分に抑えられていました。低電力モードを切ってから、もう一度どうぞ。')) : null,
      tune,
      h('div', { class: 'two' }, copied, button('もう一度', { class: 'paper', id: 'again', onTap: close(() => this.run(kind)) })),
      button('ほかのテストへ', { class: 'orange wide', id: 'result-next', onTap: close(() => this.home()) })));
    app.ui.append(card);
  }

  private line(n: Note): string {
    return `${LABEL[n.kind]}${n.dur ? ` ${n.dur.toFixed(2)}秒 ${n.hit}/${n.balls}球` : ` ${n.rally}回`}　ずれ±${n.sd}　くせ${n.mean > 0 ? '+' : ''}${n.mean}　${n.fps}fps${n.capped ? '（抑えられ）' : ''}`;
  }
  private keep(n: Note): void {
    this.past.push(n);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.past.slice(-30)));
    } catch {
      /* 残せない画面でも、結果は見られる */
    }
    void this.db.then((db) => db?.doc(`runs/r${n.at}`).set(n)).catch(() => undefined);
  }
}
