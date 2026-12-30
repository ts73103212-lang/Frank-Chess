import * as THREE from 'three';
import { secondLap, type MatchOptions, type SavedGame, type Tally } from '../core/save';
import { BASIC, type LessonDef } from '../data/lessons';
import { BROTHER_AT } from '../data/places';
import {
  AFTER, BEFORE_FIRST, LIFT_AFTER, LIFT_FIRST, LIFT_OPEN, MEET_NEW, MEET_RULES, MEET_SKILLED, OPENING, OPENING_TALK, RETURN_TO_MATCH, TICKET, CHATS,
} from '../data/rome';
import type { LiftLevel } from '../lifting/core';
import { LessonMode } from '../match/lesson';
import { MatchMode, seatDogs, seatedShot, type MatchEnd } from '../match/match';
import { ReviewMode } from '../match/review';
import { DRAW_TEXT, newGame } from '../match/session';
import { button, fresh, h, icon, leave, note, wait } from '../ui/dom';
import { confirmBox, keptNote, openClass, openFree, openLift, openNotebook, openSettings, sheet } from '../ui/menus';
import { phrase } from '../ui/phrase';
import { faceUrl } from '../ui/talk';
import { shot } from '../world/camera';
import { Walker } from '../world/walker';
import type { App, Mode } from './app';
import { BenchMode } from './bench';
import { LiftMode, type LiftEnd } from './lift';
import { TitleMode } from './title';
import { WalkMode } from './walk';

const NEW: MatchOptions = { level: 'easy', side: 'w', handicap: 'none', teacher: true, hints: true, undo: true, base: 0, inc: 0 };
const OPT: Record<'new' | 'rules' | 'skilled', MatchOptions> = {
  new: NEW,
  rules: { ...NEW, teacher: true },
  skilled: { ...NEW, level: 'normal', teacher: false },
};
/** 物語の一局が決着してから、その後の場面を見終わるまでの印。結果の画面で閉じても、続きの場面から始める */
const OUTCOME = ['win', 'loss', 'draw'] as const;
const REASON: Record<string, string> = { checkmate: 'チェックメイト', resign: '投了', timeout: '時間切れ' };
/** 兄の立ち位置。前半はぶどう棚の下、一局のあとは床の盤のそば */
const { pergola: UNDER_PERGOLA, board: BY_BOARD } = BROTHER_AT;

/** 遊び終えたあとに戻る所 */
type Place = 'walk' | 'title';
const upTo = (g: SavedGame): string => `ダニエレとの対局・${Math.floor(g.moves.length / 2) + 1}手目`;

/** 台本だけが動く場面 */
class SceneMode implements Mode {
  readonly name = 'scene';
  constructor(
    private f: (dt: number) => void,
    private off: () => void = () => undefined,
  ) {}
  update(dt: number): void {
    this.f(dt);
  }
  exit(): void {
    this.off();
  }
}

/** 章の進み方と、題名画面からの行き先 */
export class Story {
  private turning = false;
  constructor(private app: App) {
    app.toTitle = () => void this.go(() => this.title());
  }
  private get d() {
    return this.app.save.data;
  }

  /** 白い幕をはさんで場面を替える。二重に走らせない */
  private async go(f: () => Promise<void> | void, ms = 320): Promise<void> {
    if (this.turning) return;
    this.turning = true;
    await this.app.veil(true, ms);
    try {
      await f();
      await wait(60);
    } finally {
      this.turning = false;
    }
    await this.app.veil(false, ms);
  }

  // ---------------------------------------------------------------- 題名

  title(): void {
    const { app, d } = this;
    app.setMode(() =>
      new TitleMode(app, {
        onContinue: d.started || d.free ? () => this.resume() : null,
        where: this.where(),
        onNew: () => void this.newGame(),
        onFree: () => void this.free('title'),
        onLift: () => openLift(app, (lv) => void this.go(() => this.lift(lv, 'title'))),
        onClass: () => openClass(app, (l) => void this.go(() => this.klass(l))),
        onNotebook: () => openNotebook(app),
        onSettings: () => this.settings(),
      }),
    );
  }
  private settings(): void {
    openSettings(this.app, {
      onBench: () => void this.go(() => void this.app.setMode(() => new BenchMode(this.app, () => void this.go(() => this.title())))),
      onErase: () => {
        this.app.save.reset();
        void this.go(() => this.title());
      },
    });
  }
  /** 「つづきから」で戻るフリーバトル。物語が始まっていれば、中断したものへは戻さない（「対局」から続けられる） */
  private get unfinished(): SavedGame | null {
    return this.d.last === 'free' || !this.d.started ? this.d.free : null;
  }
  private where(): string {
    if (this.unfinished) return `フリーバトル ${upTo(this.unfinished)}`;
    if (this.d.game) return `ローマ ${upTo(this.d.game)}`;
    return `ローマ ${{ opening: 'はじまりの朝', meet: 'ぶどう棚の下へ', lesson: 'チェス入門', match: 'はじめての一局', after: '列車が出るまで', done: '列車が出るまで' }[this.d.step]}`;
  }

  private async newGame(): Promise<void> {
    // 物語の前にフリーバトルなどで遊んだ記録は、消さずに物語へ持っていく
    if (this.d.started) {
      const y = await confirmBox(this.app, { title: 'はじめから遊びますか？', text: `いまの物語の進みと戦績${this.d.free ? '、指しかけの対局' : ''}は消えます。\n設定は残ります。`, yes: 'はじめから', no: 'もどる', danger: true });
      if (!y) return;
      this.app.save.reset();
    }
    this.d.started = true;
    this.d.last = 'story';
    this.app.save.save();
    void this.opening();
  }

  /** 保存した場面の続きへ。対局の途中なら、同じ手番から */
  resume(): void {
    const { d } = this, free = this.unfinished;
    if (free) return void this.go(() => this.match(free, true));
    if (d.game) return void this.go(() => this.match(d.game!, true));
    if (d.flags.outcome) return void this.afterMatch(OUTCOME[d.flags.outcome - 1] ?? 'draw');
    if (d.step === 'opening') return void this.opening(); // 幕は opening が自分で引く
    void this.go(() => (d.step === 'lesson' ? this.lessons() : this.walk()));
  }

  // ---------------------------------------------------------------- 第0章

  private async opening(): Promise<void> {
    const { app } = this, { frank, daniele, rig, nav, rome } = app.stage;
    if (this.turning) return;
    this.turning = true;
    app.audio.bgm('talk_warm', 1.5);
    await app.veil(true, 500);
    const walker = new Walker(daniele, rome.colliders, nav);
    let going = false;
    app.setMode(() =>
      new SceneMode(
        (dt) => {
          if (going) walker.update(dt, 0, 0);
          frank.lookAt = daniele;
          if (!going) daniele.lookAt = frank;
        },
        () => {
          walker.halt();
          frank.lookAt = daniele.lookAt = null;
        },
      ),
    );
    frank.place(-5.7, -1.15, 1.35);
    daniele.place(-4.75, -1.0, -1.75);
    for (const x of [frank, daniele]) {
      x.stopShot();
      x.setPose('idle', 0);
      x.setVisible(true);
      x.mood = 'normal';
    }
    app.stage.ball.visible = false;
    rig.to(() => shot(-4.9, 2.4, 6.2, -4.6, 2.3, -2.2, 46), 0);
    // 強さを尋ねるのは1回だけ。後から設定や対局の条件で変えられる
    if (!this.d.exp) {
      app.talk.skipping = false;
      const pic = h('img', { class: 'ask-pic', src: './assets/portraits/frank_full.webp', alt: '白いポーンのペンダントをつけたフランク' });
      app.ui.append(pic);
      this.d.exp = await app.talk.choose({ who: null, text: '旅のまえに、ひとつだけ。\nチェスは、どのくらい\n知っていますか？' }, [
        { label: 'はじめて', sub: '駒の動かし方から、ゆっくり', value: 'new' as const },
        { label: 'ルールは知っている', sub: '説明なしで、すぐ一局', value: 'rules' as const },
        { label: '指し慣れている', sub: '手ごたえのある兄と', value: 'skilled' as const },
      ]);
      void leave(pic, 300);
      await app.talk.close();
      if (this.d.exp !== 'new') this.d.prefs.match.level = this.d.exp === 'skilled' ? 'normal' : 'easy';
      app.save.save();
    }
    const abort = { skip: false };
    const skip = button('スキップ', { class: 'chip nar-skip', icon: 'skip', onTap: () => (abort.skip = true) });
    app.ui.append(skip);
    await app.narrate(OPENING, abort);
    skip.remove();
    app.audio.jingle('chapter');
    rig.to(app.talkShot(frank.root.position, daniele.root.position), abort.skip ? 0 : 3.2);
    this.turning = false;
    await app.veil(false, 700);
    if (!abort.skip) await wait(1500);
    await app.converse(OPENING_TALK);
    going = true;
    daniele.setPose('idle');
    daniele.mood = 'smile';
    walker.goTo(UNDER_PERGOLA.x, UNDER_PERGOLA.z);
    this.d.step = 'meet';
    this.d.place = { x: -5.7, z: -1.15, yaw: 1.35 };
    app.save.save();
    await wait(1300);
    this.walk(true);
  }

  /** ローマの庭を歩く。進み具合で、兄の用事と目標が変わる */
  walk(tutorial = false): void {
    const { app, d } = this;
    const first = d.step === 'meet' || d.step === 'lesson' || d.step === 'match';
    const lifted = !!d.flags.lifted, ticket = !!d.flags.ticket;
    const goal = first ? 'ぶどう棚の兄に話しかけよう' : !lifted ? '列車が出るまで、兄とボールで遊ぼう' : ticket ? '遊んだら、東の駅へ' : '兄に勝って、切符をもらおう';
    app.setMode(() => new WalkMode(app, {
      goal,
      tutorial,
      brother: first ? UNDER_PERGOLA : BY_BOARD,
      onDaniele: first ? () => this.meet() : () => this.hub(),
      onStation: ticket ? () => this.station() : undefined,
      onMenu: () => this.pause(),
      onNotebook: () => openNotebook(app),
    }));
  }

  private pause(): void {
    const sh = sheet(this.app, 'メニュー');
    sh.body.append(keptNote(this.app, 'ここまでの記録は、自動で保存されています。'));
    sh.foot.append(
      button('もどる', { onTap: () => sh.close() }),
      button('設定', { class: 'paper', icon: 'gear', onTap: () => openSettings(this.app) }),
      button('タイトルへ', { class: 'paper', icon: 'back', onTap: () => { sh.close(); void this.go(() => this.title()); } }),
    );
  }

  private async meet(): Promise<void> {
    const { app, d } = this;
    if (d.game) {
      await app.converse(RETURN_TO_MATCH);
      return this.go(() => this.match(d.game!, true));
    }
    if (d.step === 'meet') await app.converse(d.exp === 'new' ? MEET_NEW : d.exp === 'rules' ? MEET_RULES : MEET_SKILLED);
    if (d.exp === 'new' && d.step !== 'match') {
      d.step = 'lesson';
      app.save.save();
      return this.go(() => this.lessons());
    }
    d.step = 'match';
    app.save.save();
    return this.go(() => this.match(this.firstGame(), false));
  }

  /** 入門。済んだところは飛ばして、続きから始める */
  private async lessons(): Promise<void> {
    const left = BASIC.filter((l) => !this.d.lessons[l.id]);
    if (!left.length) return this.afterLessons();
    void this.app.setMode(() => new LessonMode(this.app, { lessons: left, skipLabel: '入門をとばす', onDone: () => void this.go(() => this.afterLessons()) })).begin();
  }
  private afterLessons(): void {
    const { app } = this;
    this.d.step = 'match';
    app.save.save();
    // すわったまま、ひとこと交わしてから始める
    app.setMode(() => new SceneMode(() => undefined));
    seatDogs(app);
    app.stage.rig.to(seatedShot(), 0);
    void (async () => {
      await wait(500);
      await app.converse(BEFORE_FIRST);
      void this.match(this.firstGame(), false);
    })();
  }
  private firstGame(): SavedGame {
    const o = { ...OPT[this.d.exp ?? 'new'] };
    // 続けて負けていたら、兄がクイーンを置いて指す
    const t = this.d.tally.daniele;
    if (t && !this.d.flags.ticket && t.loss >= 2 && t.win === 0) o.handicap = 'queen';
    return newGame('daniele', 'story', o, (Math.random() * 1e9) | 0);
  }

  // ---------------------------------------------------------------- 対局

  /** from は、終わった後や中断した後に戻る所 */
  private async match(saved: SavedGame, resumed: boolean, from: Place = saved.mode === 'story' ? 'walk' : 'title'): Promise<void> {
    this.d.last = saved.mode;
    const m = this.app.setMode(() => new MatchMode(this.app, {
      saved,
      resumed,
      onOver: (r) => this.record(r, saved.mode === 'story'),
      onEnd: (r) => void this.result(saved, r, from),
      onQuit: () => {
        this.d.last = 'story';
        this.back(from);
      },
    }));
    void m.begin();
  }
  private back(to: Place): void {
    void this.go(() => (to === 'walk' ? this.walk() : this.title()));
  }

  /** 決着と同じ瞬間に戦績を書く。結果の画面が出る前に閉じても失われない */
  private record(r: MatchEnd, story: boolean): void {
    if (story) this.d.flags.outcome = OUTCOME.indexOf(r.result) + 1;
    this.d.last = 'story';
    const t: Tally = (this.d.tally.daniele ??= { win: 0, loss: 0, draw: 0 });
    t[r.result]++;
    if (r.result === 'win') {
      const n = Math.ceil(r.moves.length / 2);
      t.best = Math.min(t.best ?? 999, n);
    }
    this.app.save.save();
  }

  private async result(saved: SavedGame, r: MatchEnd, from: Place): Promise<void> {
    const { app } = this, story = saved.mode === 'story';
    const head = { win: 'フランクの勝ち！', loss: 'ダニエレの勝ち', draw: '引き分け' }[r.result];
    const why = REASON[r.reason] ?? DRAW_TEXT[r.reason as keyof typeof DRAW_TEXT];
    const n = Math.ceil(r.moves.length / 2);
    const choice = await new Promise<'next' | 'again' | 'review'>((resolve) => {
      const done = (v: 'next' | 'again' | 'review') => {
        void leave(card, 200);
        resolve(v);
      };
      const again = button('もう一局', { class: 'paper', onTap: () => done('again') });
      const review = r.moves.length > 5 && r.result !== 'win' ? button('分かれ道を見る', { class: r.result === 'loss' ? '' : 'paper', onTap: () => done('review') }) : null;
      const next = button(story ? 'つぎへ' : from === 'walk' ? '庭にもどる' : 'おわる', { class: 'orange', onTap: () => done('next'), id: 'result-next' });
      const card = h(
        'div',
        { class: 'result', data: fresh() },
        h(
          'div',
          { class: 'card' },
          h('div', { class: 'top' }, h('img', { src: faceUrl('frank', r.result === 'win' ? 'win' : r.result === 'loss' ? 'loss' : 'smile'), alt: '' }), h('div', null, h('h2', null, head), h('p', null, `${why}・${n}手`))),
          h('div', { class: 'btns' }, review, h('div', { class: 'two' }, again, next)),
        ),
      );
      app.ui.append(card);
    });
    if (choice === 'review') return void this.go(() => this.review(saved, r, from));
    if (choice === 'again') return void this.go(() => this.match(this.rematch(saved), false, from));
    return story ? this.afterMatch(r.result) : this.back(from);
  }
  private rematch(s: SavedGame): SavedGame {
    delete this.d.flags.outcome;
    if (s.mode === 'story') return this.firstGame();
    return newGame('daniele', 'free', s.options, (Math.random() * 1e9) | 0);
  }

  private async review(saved: SavedGame, r: MatchEnd, from: Place): Promise<void> {
    void this.app.setMode(() => new ReviewMode(this.app, r, () => void (saved.mode === 'story' ? this.afterMatch(r.result) : this.back(from)))).begin();
  }

  private async afterMatch(result: MatchEnd['result']): Promise<void> {
    const { app, d } = this;
    d.step = d.step === 'done' ? 'done' : 'after';
    const t = d.tally.daniele!, games = t.win + t.loss + t.draw;
    // 勝てば切符。初心者が行き止まらないよう、三局がんばっても渡す
    const give = !d.flags.ticket && (result === 'win' || games >= 3);
    app.save.save();
    await this.go(async () => {
      const { frank, daniele } = app.stage;
      app.setMode(() => new SceneMode(() => undefined));
      frank.setVisible(true);
      daniele.place(BY_BOARD.x, BY_BOARD.z, -1.3);
      frank.place(BY_BOARD.x - 1.05, BY_BOARD.z + 0.18, 1.45);
      for (const x of [frank, daniele]) {
        x.stopShot();
        x.setPose('idle', 0);
        x.mood = 'smile';
      }
      frank.lookAt = daniele;
      daniele.lookAt = frank;
      app.stage.rig.to(app.talkShot(frank.root.position, daniele.root.position), 0);
      app.audio.bgm('talk_warm');
    });
    await app.converse(AFTER[result], { close: !give });
    if (give) {
      await app.converse(TICKET.slice(0, 1), { close: true });
      app.jingle('ticket');
      await this.showTicket();
      // 切符は、受けとった瞬間に自分のものになる。その前に閉じたら、この場面をもう一度
      d.flags.ticket = 1;
      delete d.flags.outcome;
      app.save.save();
      await app.converse(TICKET.slice(1));
    } else if (!d.flags.lifted) await app.converse([{ who: 'daniele', face: 'smile', text: 'ずっと座ってたら、足がうずうずしてきたな。\nほら。ボール、持ってきたぞ。' }]);
    delete d.flags.outcome;
    d.place = { x: app.stage.frank.root.position.x, z: app.stage.frank.root.position.z, yaw: 1.45 };
    app.save.save();
    this.walk();
  }

  private async showTicket(): Promise<void> {
    await new Promise<void>((resolve) => {
      const el = h(
        'div',
        { class: 'endcard', data: fresh() },
        h('div', { class: 'tick big' }, h('div', null, h('small', null, 'ROMA → BARI'), h('b', null, 'ローマ発\nバーリ行き')), h('div', null, h('small', null, '1マスめ'), h('b', null, 'Do'))),
        button('受けとる', { class: 'orange', icon: 'ticket', onTap: () => void leave(el, 200).then(resolve) }),
      );
      this.app.ui.append(el);
    });
  }

  // ---------------------------------------------------------------- 庭での用事

  private async hub(): Promise<void> {
    const { app, d } = this;
    if (!d.flags.lifted) {
      await app.converse(LIFT_FIRST);
      return this.go(() => this.lift('normal', 'walk'));
    }
    const c = await app.talk.choose({ who: 'daniele', face: 'smile', text: 'どうした、フランク。' }, [
      { label: 'リフティングで勝負！', value: 'lift' as const },
      { label: 'もう一局やろう', value: 'match' as const },
      { label: 'おしゃべりする', value: 'chat' as const },
      { label: 'またあとで', value: 'bye' as const },
    ]);
    if (c === 'chat') {
      const n = d.flags.chat ?? 0;
      d.flags.chat = n + 1;
      return app.converse(CHATS[n % CHATS.length]);
    }
    await app.talk.close();
    if (c === 'lift') openLift(app, (lv) => void this.go(() => this.lift(lv, 'walk')));
    else if (c === 'match') {
      if (d.flags.ticket) void this.free('walk');
      else void this.go(() => this.match(this.firstGame(), false));
    }
  }

  private async lift(level: LiftLevel, from: Place): Promise<void> {
    this.app.setMode(() => new LiftMode(this.app, {
      level,
      tutorial: !this.d.flags.lifted,
      onEnd: (r) => void this.liftEnd(r, level, from),
      onQuit: () => void this.go(() => (from === 'walk' ? this.walk() : this.title())),
    }));
  }
  /** いつも遅め（早め）に押していたら、判定のほうを合わせられるようにする */
  private tune(offset: number): HTMLElement {
    const { app } = this, s = app.save.data.settings, late = offset > s.offset;
    const text = h('p', null, phrase(`いつも少し${late ? '遅' : '早'}めに押していました。`));
    const b = button('判定を合わせる', {
      class: 'paper', id: 'tune', onTap: () => {
        s.offset = offset;
        app.save.save();
        b.remove();
        text.textContent = phrase('合わせました。設定でいつでも直せます。');
      },
    });
    return h('div', { class: 'tune' }, text, b);
  }
  private async liftEnd(r: LiftEnd, level: LiftLevel, from: Place): Promise<void> {
    const { app, d } = this;
    const t = (d.lift.daniele ??= { win: 0, loss: 0, rally: 0, perfect: 0 });
    t[r.win ? 'win' : 'loss']++;
    t.rally = Math.max(t.rally, r.rally);
    t.perfect += r.perfect;
    // 二周目に一度でも遊ぶと、その相手の「本気」が開く
    const opened = !t.ex && secondLap(d);
    if (opened) t.ex = { win: 0, loss: 0 };
    if (level === 'ex' && t.ex) t.ex[r.win ? 'win' : 'loss']++;
    const first = !d.flags.lifted && from === 'walk';
    if (from === 'walk') d.flags.lifted = 1;
    app.save.save();
    const again = await new Promise<LiftLevel | null>((resolve) => {
      const done = (v: LiftLevel | null) => {
        void leave(card, 200);
        resolve(v);
      };
      const card = h(
        'div',
        { class: 'result', data: fresh() },
        h(
          'div',
          { class: 'card' },
          h('div', { class: 'top' }, h('img', { src: faceUrl('frank', r.win ? 'win' : 'loss'), alt: '' }), h('div', null, h('h2', null, r.win ? 'フランクの勝ち！' : 'ダニエレの勝ち'), h('p', null, `${level === 'ex' ? '本気・' : ''}${r.me} - ${r.foe}・${Math.round(r.sec)}秒`))),
          h('div', { class: 'nums' }, h('div', null, h('b', null, r.rally), '最長ラリー'), h('div', null, h('b', null, r.perfect), 'PERFECT'), h('div', null, h('b', null, r.specials), '得意技')),
          r.offset === null ? null : this.tune(r.offset),
          opened ? h('div', { class: 'opened', role: 'status' }, icon('ball'), h('p', null, phrase('ダニエレの「本気」が選べるようになりました。'))) : null,
          h('div', { class: 'two' }, opened ? button('本気に挑む', { class: 'paper', onTap: () => done('ex'), id: 'lift-ex' }) : button('もう一回', { class: 'paper', onTap: () => done(level) }), button(from === 'walk' ? '庭にもどる' : 'おわる', { class: 'orange', onTap: () => done(null), id: 'result-next' })),
        ),
      );
      app.ui.append(card);
    });
    if (again) {
      d.prefs.lift = again;
      return void this.go(() => this.lift(again, from));
    }
    if (from === 'title') return void this.go(() => this.title());
    if (first) await app.converse(LIFT_AFTER[r.win ? 'win' : 'loss']);
    if (opened) await app.converse(LIFT_OPEN);
    void this.go(() => {
      d.place = { x: -0.4, z: -0.4, yaw: 1.2 };
      this.walk();
    });
  }

  private async klass(l: LessonDef): Promise<void> {
    const m = this.app.setMode(() => new LessonMode(this.app, {
      lessons: [l],
      skipLabel: 'やめる',
      onDone: () => void this.go(() => this.title()).then(() => openClass(this.app, (n) => void this.go(() => this.klass(n)))),
    }));
    void m.begin();
  }

  private async free(from: Place): Promise<void> {
    const { app, d } = this;
    if (d.free) {
      const y = await confirmBox(app, { title: '指しかけの対局があります', text: upTo(d.free), yes: '続きをする', no: '新しくする' });
      if (y) return this.go(() => this.match(d.free!, true, from));
    }
    openFree(app, (o) => {
      void this.go(() => this.match(newGame('daniele', 'free', o, (Math.random() * 1e9) | 0), false, from));
    });
  }

  // ---------------------------------------------------------------- 駅（試作版の終わり）

  private async station(): Promise<void> {
    const { app, d } = this;
    d.step = 'done';
    app.save.save();
    app.audio.sfx('train_whistle');
    await wait(500);
    app.audio.jingle('chapter');
    await new Promise<void>((resolve) => {
      const close = () => void leave(el, 240).then(resolve);
      const el = h(
        'div',
        { class: 'endcard', data: fresh(), role: 'dialog', 'aria-label': '試作版はここまで' },
        h(
          'div',
          { class: 'card' },
          h('div', { class: 'tick' }, h('div', null, h('small', null, 'つぎの停車駅'), h('b', null, 'バーリ')), h('div', null, h('small', null, '2マスめ'), h('b', null, 'Re'))),
          h('h2', null, '試作版は、ここまで'),
          h('p', null, '線路の続きは、まだ工事中です。この庭の歩き心地と、対局、リフティングの手ざわりを確かめてから、列車が走ります。'),
          note('ローマの庭では、このまま何度でも遊べます。設定の「この端末の速さをはかる」の結果を教えてもらえると、次の街づくりの助けになります。'),
          button('庭にもどる', { class: 'orange', onTap: close }),
          button('タイトルへ', { class: 'paper', onTap: () => { close(); void this.go(() => this.title()); } }),
        ),
      );
      app.ui.append(el);
    });
  }

  /** 計測や試験から使う */
  readonly debug = { THREE, wait };
}
