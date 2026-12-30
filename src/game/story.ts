import * as THREE from 'three';
import { secondLap, type MatchOptions, type OpponentId, type SavedGame, type Tally } from '../core/save';
import { FOES } from '../data/foes';
import { BASIC } from '../data/lessons';
import { BROTHER_AT } from '../data/places';
import {
  AFTER, BALL, LIFT_AFTER, LIFT_FIRST, LIFT_OPEN, MEET_NEW, MORNING, OPENING, OPENING_TALK, RETURN_TO_MATCH, TICKET, CHATS,
} from '../data/rome';
import { STORY_GAMES } from '../data/storyGames';
import { LEAVE_CASTLE, LEAVE_HINT, LEAVE_NEW, LEAVE_RULES, LEAVE_SKILLED, NEXT_MORNING, STOPS, TERRACE_AGAIN, TERRACE_CHATS, TERRACE_MEET } from '../data/town';
import type { LiftLevel } from '../lifting/core';
import { LessonMode } from '../match/lesson';
import { MatchMode, type MatchEnd } from '../match/match';
import { ReviewMode } from '../match/review';
import { seatDogs, seatedShot } from '../match/seat';
import { DRAW_TEXT, newGame } from '../match/session';
import { button, fresh, h, icon, leave, note, wait } from '../ui/dom';
import { type ClassPick, confirmBox, keptNote, openClass, openFree, openLift, openNotebook, openSettings, sheet } from '../ui/menus';
import { phrase } from '../ui/phrase';
import { faceUrl, type Line } from '../ui/talk';
import { shot } from '../world/camera';
import { inZone, type AreaName } from '../world/townmap';
import { Walker } from '../world/walker';
import type { App } from './app';
import { BenchMode } from './bench';
import { LiftMode, type LiftEnd } from './lift';
import { SceneMode } from './scene';
import { TitleMode } from './title';
import { Town, type At, type Plan, type TownHost } from './town';
import { WalkMode } from './walk';

const NEW: MatchOptions = { level: 'easy', side: 'w', handicap: 'none', teacher: true, hints: true, undo: true, base: 0, inc: 0 };
const OPT: Record<'new' | 'rules' | 'skilled', MatchOptions> = {
  new: NEW,
  rules: { ...NEW, teacher: true },
  skilled: { ...NEW, level: 'normal', teacher: false },
};
/** 物語の一局が決着してから、その後の場面を見終わるまでの印。結果の画面で閉じても、続きの場面から始める。一の位が結果、十の位が相手 */
const OUTCOME = ['win', 'loss', 'draw'] as const;
const FOE_NO: readonly OpponentId[] = ['daniele', 'tito', 'adriano'];
const REASON: Record<string, string> = { checkmate: 'チェックメイト', resign: '投了', timeout: '時間切れ' };
/** 兄の立ち位置。前半はぶどう棚の下、一局のあとは床の盤のそば */
const { pergola: UNDER_PERGOLA, board: BY_BOARD } = BROTHER_AT;
/** 庭から、川のむこうの城をながめる構図 */
const TO_CASTLE = () => (portrait: boolean) => (portrait ? shot(-1.2, 2.0, 2.4, -6.4, 4.6, -24, 40) : shot(-1.2, 2.0, 2.4, -6.4, 4.0, -24, 34));
const NO_LOAD = '読みこめませんでした。電波のよい所で、もう一度ためしてください。';

/** 遊び終えたあとに戻る所 */
type Place = 'walk' | 'title';
const upTo = (g: SavedGame): string => `${FOES[g.opponent].name}との対局・${Math.floor(g.moves.length / 2) + 1}手目`;

/** 章の進み方と、題名画面からの行き先 */
export class Story implements TownHost {
  private turning = false;
  private town: Town;
  constructor(private app: App) {
    app.toTitle = () => void this.go(() => this.title());
    this.town = new Town(app, this);
  }
  private get d() {
    return this.app.save.data;
  }

  /**
   * 白い幕をはさんで場面を替える。二重に走らせない。
   * 街角の読みこみに失敗したら、前の場面のまま幕を上げて知らせる
   */
  async go(f: () => Promise<void> | void, ms = 320): Promise<boolean> {
    // 台詞を早送りしていると、前の幕が上がりきる前に次が来ることがある
    for (let i = 0; this.turning && i < 40; i++) await wait(25);
    if (this.turning) return false;
    this.turning = true;
    await this.app.veil(true, ms);
    // 語りが出ている間は、待たせているうちに入らない
    const slow = h('div', { class: 'nar slow', role: 'status' }, h('p', null, '街を用意しています…'));
    const look = () => (this.app.ui.querySelector('.nar:not(.slow)') ? void (t = setTimeout(look, 900)) : this.app.ui.append(slow));
    let t = setTimeout(look, 1500);
    let ok = true;
    try {
      await f();
      await wait(60);
    } catch (e) {
      ok = false;
      console.warn(e);
      this.app.toast(NO_LOAD, { sec: 5 });
    } finally {
      clearTimeout(t);
      slow.remove();
      this.turning = false;
    }
    await this.app.veil(false, ms);
    return ok;
  }

  // ---------------------------------------------------------------- 題名

  async title(): Promise<void> {
    const { app, d } = this;
    await app.stage.travel('garden');
    app.props.read();
    app.setMode(() =>
      new TitleMode(app, {
        onContinue: d.started || d.free ? () => this.resume() : null,
        where: this.where(),
        onNew: () => void this.newGame(),
        onFree: () => void this.free('title'),
        onLift: () => openLift(app, (lv) => void this.go(() => this.lift(lv, 'title'))),
        onClass: () => openClass(app, (p) => void this.go(() => this.klass(p))),
        onNotebook: () => openNotebook(app),
        onSettings: () => this.settings(),
      }),
    );
  }
  private settings(): void {
    openSettings(this.app, {
      onBench: () => void this.go(async () => {
        await this.app.stage.travel('garden');
        this.app.setMode(() => new BenchMode(this.app, () => void this.go(() => this.title())));
      }),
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
    const { step, flags } = this.d;
    if (step === 'town') return `ローマ 金の足あと ${this.app.props.count} / ${STOPS.length}`;
    return `ローマ ${{ opening: 'はじまりの朝', meet: 'ぶどう棚の下へ', lesson: 'チェス入門', match: flags.gate ? '城の上の一局' : 'はじめての一局', after: '列車が出るまで', done: '列車が出るまで' }[step]}`;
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
    this.app.props.read();
    void this.opening();
  }

  /** 保存した場面の続きへ。対局の途中なら、同じ手番から */
  resume(): void {
    const { d } = this, free = this.unfinished;
    if (free) return void this.go(() => this.match(free, true));
    if (d.game) return void this.go(() => this.match(d.game!, true));
    if (d.flags.outcome) return void this.afterMatch(FOE_NO[Math.floor(d.flags.outcome / 10)] ?? 'daniele', OUTCOME[(d.flags.outcome % 10) - 1] ?? 'draw');
    if (d.step === 'opening') return void this.opening(); // 幕は opening が自分で引く
    void this.go(() => (d.step === 'lesson' ? this.lessons() : this.walk()));
  }

  // ---------------------------------------------------------------- 第0章

  private async opening(): Promise<void> {
    const { app } = this, { frank, daniele, rig, rome } = app.stage;
    if (this.turning) return;
    this.turning = true;
    app.audio.bgm('talk_warm', 1.5);
    await app.veil(true, 500);
    try {
      await app.stage.travel('garden');
    } catch {
      this.turning = false;
      app.toast(NO_LOAD, { sec: 5 });
      return app.veil(false, 300).then(() => undefined);
    }
    const walker = new Walker(daniele, rome.colliders, app.stage.nav);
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
    await this.walk(true);
  }

  /** 記録にある場所が、どの街角か。まだ用意されていない所なら、庭から */
  private areaOf(p: { x: number; z: number } | null): AreaName | null {
    const { rome } = this.app.stage, a = p && rome.town.zones.find((q) => inZone(q, p.x, p.z))?.area;
    return a && rome.exists(a) ? a : null;
  }

  /** ローマを歩く。進み具合で、兄の居場所と用事が変わる */
  async walk(tutorial = false): Promise<void> {
    const { app, d } = this, area = this.areaOf(d.place);
    if (!area) d.place = null;
    const at = d.place ? { ...d.place } : undefined;
    await app.stage.travel(area ?? 'garden');
    app.setMode(() => new WalkMode(app, { ...this.plan(), at, tutorial, onMenu: () => this.pause(), onNotebook: () => openNotebook(app) }));
  }

  /** いまの行き先と、そこでの用事 */
  plan(): Plan {
    const { d, town, app } = this, { rome } = app.stage, up = rome.area === 'terrace', ticket = !!d.flags.ticket;
    // 兄がまだ庭にいる間。街が広がる前の記録で、指しかけの局があるときも
    const home = d.step === 'meet' || d.step === 'lesson' || (d.step === 'match' && !d.flags.gate);
    const climb = d.step === 'match' && !home;
    const goal = home ? 'ぶどう棚の兄に話しかけよう'
      : town.seeking ? town.goal
      : climb ? (up ? '兄に話しかけよう' : '門をくぐって、城の上へ')
      : !d.flags.lifted ? '列車が出るまで、兄とボールで遊ぼう'
      : ticket ? '遊んだら、東の駅へ' : '兄に勝って、切符をもらおう';
    return {
      goal,
      lead: up || home ? null : town.seeking ? town.lead : climb ? town.gateway : null,
      errands: town.errands(),
      brother: up ? this.lookout : home ? UNDER_PERGOLA : d.step === 'town' || climb ? null : BY_BOARD,
      onDaniele: up ? () => this.summit() : home ? () => this.meet() : () => this.hub(),
      onStation: ticket ? () => this.station() : undefined,
    };
  }
  /** 城の上で、兄が街をながめている所 */
  private get lookout(): At {
    const { rome } = this.app.stage, p = rome.hasPoint('lookout') ? rome.point('lookout') : new THREE.Vector3(-1.2, 0, -205.2);
    return { x: p.x, z: p.z, yaw: 0.25 };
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
      return void (await this.go(() => this.match(d.game!, true)));
    }
    if (d.exp !== 'new') return this.sendOff(d.exp === 'rules' ? LEAVE_RULES : LEAVE_SKILLED);
    if (d.step === 'meet') await app.converse(MEET_NEW);
    d.step = 'lesson';
    app.save.save();
    await this.go(() => this.lessons());
  }

  /** 入門。済んだところは飛ばして、続きから始める */
  private async lessons(): Promise<void> {
    await this.app.stage.travel('garden');
    const left = BASIC.filter((l) => !this.d.lessons[l.id]);
    if (!left.length) return this.afterLessons();
    void this.app.setMode(() => new LessonMode(this.app, { lessons: left, skipLabel: '入門をとばす', onDone: () => void this.go(() => this.afterLessons()) })).begin();
  }
  private afterLessons(): void {
    const { app } = this, v = app.stage.venue('garden');
    // すわったまま、これからの話をする
    app.setMode(() => new SceneMode());
    seatDogs(app, v, FOES.daniele);
    app.stage.rig.to(seatedShot(v), 0);
    void wait(500).then(() => this.sendOff(LEAVE_NEW));
  }

  /** 兄が、城の上で待つと言いのこして、先に出る。ここから、街のしるし集めが始まる */
  private async sendOff(lines: Line[]): Promise<void> {
    const { app, d } = this, { rig } = app.stage, seated = app.mode instanceof SceneMode, v = app.stage.venue('garden');
    const back = seated ? seatedShot(v) : app.talkShot(app.stage.frank.root.position, app.stage.daniele.root.position);
    const far = LEAVE_CASTLE.map((l, i) => (i === 0 ? { ...l, act: () => rig.to(TO_CASTLE(), 1.5) } : i === 1 ? { ...l, act: () => rig.to(back, 0.9) } : l));
    await app.converse([...lines, ...far, ...(d.exp === 'new' ? [] : [LEAVE_HINT])]);
    d.step = 'town';
    app.save.save();
    await this.go(async () => {
      if (seated) d.place = { x: 3.9, z: -2.0, yaw: 1.4 };
      await this.walk();
    });
  }

  /**
   * 物語の一局。ねこの盤は、はじめから駒が少ない（指し慣れている子には、ふつうの盤）。
   * 続けて負けていたら、もっとやさしい局面から。用意のない相手は、クイーンを置いて指す
   */
  storyGame(foe: OpponentId): SavedGame {
    const { d } = this, o = { ...OPT[d.exp ?? 'new'] }, t = d.tally[foe], own = o.level === 'easy' ? STORY_GAMES[foe] : undefined;
    const kind = !!t && t.loss >= 2 && t.win === 0, fen = kind ? own?.easierFen : own?.startFen;
    if (kind && !fen) o.handicap = 'queen';
    const g = newGame(foe, 'story', o, (Math.random() * 1e9) | 0);
    if (fen) g.startFen = fen;
    g.venue = foe === 'daniele' && d.flags.gate && !d.flags.ticket ? 'terrace' : FOES[foe].venue;
    return g;
  }

  // ---------------------------------------------------------------- 対局

  /** from は、終わった後や中断した後に戻る所 */
  async match(saved: SavedGame, resumed: boolean, from: Place = saved.mode === 'story' ? 'walk' : 'title'): Promise<void> {
    const { stage } = this.app;
    await stage.travel(stage.venue(saved.venue ?? 'garden').area);
    await stage.bring(saved.opponent);
    this.d.last = saved.mode;
    const m = this.app.setMode(() => new MatchMode(this.app, {
      saved,
      resumed,
      onOver: (r) => this.record(r, saved),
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
  private record(r: MatchEnd, g: SavedGame): void {
    if (g.mode === 'story') this.d.flags.outcome = OUTCOME.indexOf(r.result) + 1 + 10 * FOE_NO.indexOf(g.opponent);
    this.d.last = 'story';
    const t: Tally = (this.d.tally[g.opponent] ??= { win: 0, loss: 0, draw: 0 });
    t[r.result]++;
    if (r.result === 'win') {
      const n = Math.ceil(r.moves.length / 2);
      t.best = Math.min(t.best ?? 999, n);
    }
    this.app.save.save();
  }

  private async result(saved: SavedGame, r: MatchEnd, from: Place): Promise<void> {
    const { app } = this, story = saved.mode === 'story';
    const head = { win: 'フランクの勝ち！', loss: `${FOES[saved.opponent].name}の勝ち`, draw: '引き分け' }[r.result];
    const why = REASON[r.reason] ?? DRAW_TEXT[r.reason as keyof typeof DRAW_TEXT];
    const n = Math.ceil(r.moves.length / 2);
    const choice = await new Promise<'next' | 'again' | 'review'>((resolve) => {
      const done = (v: 'next' | 'again' | 'review') => {
        void leave(card, 200);
        resolve(v);
      };
      const again = button('もう一局', { class: 'paper', onTap: () => done('again') });
      const review = r.moves.length > 5 && r.result !== 'win' ? button('分かれ道を見る', { class: r.result === 'loss' ? '' : 'paper', onTap: () => done('review') }) : null;
      const next = button(story ? 'つぎへ' : from === 'walk' ? '街にもどる' : 'おわる', { class: 'orange', onTap: () => done('next'), id: 'result-next' });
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
    return story ? this.afterMatch(saved.opponent, r.result) : this.back(from);
  }
  private rematch(s: SavedGame): SavedGame {
    delete this.d.flags.outcome;
    if (s.mode === 'story') return this.storyGame(s.opponent);
    return { ...newGame(s.opponent, 'free', s.options, (Math.random() * 1e9) | 0), venue: s.venue };
  }

  private async review(saved: SavedGame, r: MatchEnd, from: Place): Promise<void> {
    const where = { venue: saved.venue ?? 'garden', brother: saved.opponent === 'daniele' };
    void this.app.setMode(() => new ReviewMode(this.app, r, () => void (saved.mode === 'story' ? this.afterMatch(saved.opponent, r.result) : this.back(from)), where)).begin();
  }

  /** 物語の一局のあと。勝てば先へ進む。初心者が行き止まらないよう、三局がんばっても進める */
  private async afterMatch(foe: OpponentId, result: MatchEnd['result']): Promise<void> {
    if (foe !== 'daniele') return this.town.afterCat(foe, result);
    const { app, d } = this, t = d.tally.daniele ?? { win: 0, loss: 0, draw: 0 }, up = !!d.flags.gate && !d.flags.ticket;
    const give = !d.flags.ticket && (result === 'win' || t.win > 0 || t.win + t.loss + t.draw >= 3);
    if (!up) d.step = d.step === 'done' ? 'done' : 'after';
    app.save.save();
    const spot = up ? this.lookout : BY_BOARD;
    await this.go(() => this.pair(up ? 'terrace' : 'garden', spot));
    await app.converse(AFTER[result], { close: !give });
    if (give) {
      await app.converse(TICKET.slice(0, 1), { close: true });
      app.jingle('ticket');
      await this.showTicket();
      // 切符は、受けとった瞬間に自分のものになる。その前に閉じたら、この場面をもう一度
      d.flags.ticket = 1;
      delete d.flags.outcome;
      if (up) d.step = 'after';
      d.place = { x: BY_BOARD.x - 1.05, z: BY_BOARD.z + 0.18, yaw: 1.45 };
      app.save.save();
      await app.converse(up ? TICKET.slice(1) : [...TICKET.slice(1), BALL]);
      if (up) return this.morning();
    } else if (!up && !d.flags.lifted) await app.converse([{ who: 'daniele', face: 'smile', text: 'ずっと座ってたら、足がうずうずしてきたな。\nほら。ボール、持ってきたぞ。' }]);
    delete d.flags.outcome;
    const p = app.stage.frank.root.position;
    d.place = { x: p.x, z: p.z, yaw: 1.45 };
    app.save.save();
    await this.walk();
  }
  /** 城の上で切符をもらった、つぎの朝 */
  private async morning(): Promise<void> {
    const { app, d } = this;
    await this.go(async () => {
      app.setMode(() => new SceneMode());
      const told = app.narrate(NEXT_MORNING, { skip: false });
      await this.pair('garden', BY_BOARD).finally(() => told);
    });
    await app.converse(MORNING);
    d.place = { x: BY_BOARD.x - 1.05, z: BY_BOARD.z + 0.18, yaw: 1.45 };
    app.save.save();
    await this.walk();
  }
  /** 2匹が向かい合って立つ */
  private async pair(area: AreaName, b: { x: number; z: number }): Promise<void> {
    const { app } = this, { stage } = app, { frank, daniele } = stage;
    await stage.travel(area);
    app.setMode(() => new SceneMode(undefined, () => (frank.lookAt = daniele.lookAt = null)));
    daniele.place(b.x, b.z, -1.3);
    frank.place(b.x - 1.05, b.z + 0.18, 1.45);
    for (const x of [frank, daniele]) {
      x.stopShot();
      x.setPose('idle', 0);
      x.mood = 'smile';
      x.setVisible(true);
    }
    frank.lookAt = daniele;
    daniele.lookAt = frank;
    stage.ball.visible = false;
    stage.rig.to(app.talkShot(frank.root.position, daniele.root.position), 0);
    app.audio.bgm(area === 'terrace' ? 'terrace' : 'talk_warm');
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
      return void (await this.go(() => this.lift('normal', 'walk')));
    }
    const c = await app.talk.choose({ who: 'daniele', face: 'smile', text: 'どうした、フランク。' }, [
      { label: 'リフティングで勝負！', value: 'lift' as const },
      { label: 'もう一局やろう', value: 'match' as const },
      { label: 'おしゃべりする', value: 'chat' as const },
      { label: 'またあとで', value: 'bye' as const },
    ]);
    if (c === 'chat') return this.chat('chat', CHATS);
    await app.talk.close();
    if (c === 'lift') openLift(app, (lv) => void this.go(() => this.lift(lv, 'walk')));
    else if (c === 'match') await this.again();
  }
  /** 城の上の兄。切符をもらうまでは、相手として待っている */
  private async summit(): Promise<void> {
    const { app, d } = this;
    if (d.game?.opponent === 'daniele') {
      await app.converse(RETURN_TO_MATCH);
      return void (await this.go(() => this.match(d.game!, true)));
    }
    if (!d.flags.ticket) {
      await app.converse(d.flags.met ? TERRACE_AGAIN : TERRACE_MEET);
      d.flags.met = 1;
      return void (await this.go(() => this.match(this.storyGame('daniele'), false)));
    }
    const c = await app.talk.choose({ who: 'daniele', face: 'smile', text: 'いい風だな、フランク。' }, [
      { label: 'もう一局やろう', value: 'match' as const },
      { label: 'おしゃべりする', value: 'chat' as const },
      { label: 'またあとで', value: 'bye' as const },
    ]);
    if (c === 'chat') return this.chat('chat_top', TERRACE_CHATS);
    await app.talk.close();
    if (c === 'match') await this.again();
  }
  private again(): Promise<void> {
    return this.d.flags.ticket ? this.free('walk') : this.go(() => this.match(this.storyGame('daniele'), false)).then(() => undefined);
  }
  private chat(key: string, l: Line[][]): Promise<void> {
    const n = this.d.flags[key] ?? 0;
    this.d.flags[key] = n + 1;
    return this.app.converse(l[n % l.length]);
  }

  private async lift(level: LiftLevel, from: Place): Promise<void> {
    await this.app.stage.travel('garden');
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
      return this.walk();
    });
  }

  private async klass(p: ClassPick): Promise<void> {
    await this.app.stage.travel('garden');
    const m = this.app.setMode(() => new LessonMode(this.app, {
      ...p,
      skipLabel: 'やめる',
      onDone: () => void this.go(() => this.title()).then(() => openClass(this.app, (n) => void this.go(() => this.klass(n)), p.tab)),
    }));
    void m.begin();
  }

  private async free(from: Place): Promise<void> {
    const { app, d } = this;
    if (d.free) {
      const y = await confirmBox(app, { title: '指しかけの対局があります', text: upTo(d.free), yes: '続きをする', no: '新しくする' });
      if (y) return void (await this.go(() => this.match(d.free!, true, from)));
    }
    openFree(app, (o, foe) => {
      const g = newGame(foe, 'free', o, (Math.random() * 1e9) | 0);
      // 城の上で誘ったら、そのまま夕焼けの中で指す
      g.venue = foe === 'daniele' && from === 'walk' && app.stage.rome.area === 'terrace' ? 'terrace' : FOES[foe].venue;
      void this.go(() => this.match(g, false, from));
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
          h('p', null, '線路の続きは、まだ工事中です。この街の歩き心地と、対局、リフティングの手ざわりを確かめてから、列車が走ります。'),
          note('ローマの街では、このまま何度でも遊べます。設定の「この端末の速さをはかる」の結果を教えてもらえると、次の街づくりの助けになります。'),
          button('街にもどる', { class: 'orange', onTap: close }),
          button('タイトルへ', { class: 'paper', onTap: () => { close(); void this.go(() => this.title()); } }),
        ),
      );
      app.ui.append(el);
    });
  }

  /** 計測や試験から使う */
  readonly debug = { THREE, wait };
}
