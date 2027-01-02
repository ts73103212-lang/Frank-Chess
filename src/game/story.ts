import * as THREE from 'three';
import { askToKeep, inEarnest, secondLap, storyLevel, tired, type MatchOptions, type OpponentId, type Run, type SavedGame, type Tally } from '../core/save';
import { CITY, cityName, nextStop, ROUTE } from '../cities';
import { Journey, type JourneyHost, propsOf } from '../cities/journey';
import { CITIES } from '../data/cities';
import { AGAIN_TOP, ANSWER_GOAL, LAST, LAST_AGAIN, MEET_TOP, RESUME_TOP, SILVER } from '../data/finale';
import { FOES } from '../data/foes';
import { FRIENDS } from '../data/friends';
import { BASIC } from '../data/lessons';
import { BROTHER_AT, ROME_PLACES } from '../data/places';
import {
  LIFT_AFTER, LIFT_FIRST, LIFT_OPEN, MEET_NEW, MORNING, OPENING, OPENING_TALK, TICKET, CHATS,
} from '../data/rome';
import { type Odds, STORY_GAMES } from '../data/storyGames';
import { BROTHER, HOW_BALL } from '../data/summer';
import {
  BALL_REST, BALL_WARM, BROTHER_GLAD, BROTHER_WAITS, FINAL_GOAL, HOMEWARD, KNOWS_RULES, KNOWS_WELL, LEAVE, LEAVE_HINT, LESSON_END, LEVEL_LATER, NEXT_MORNING, SEE_OFF, STOPS,
  TERRACE_CHATS,
} from '../data/town';
import { TARGET, type LiftLevel } from '../lifting/core';
import { rouse, summon } from '../match/duel';
import { LessonMode } from '../match/lesson';
import { MatchMode, type MatchEnd } from '../match/match';
import { ReviewMode } from '../match/review';
import { seatDogs, seatedShot } from '../match/seat';
import { DRAW_TEXT, newGame } from '../match/session';
import { button, fresh, h, icon, leave, note, wait } from '../ui/dom';
import { duelCard } from '../ui/duel';
import { roundsOf } from '../ui/gauge';
import { lotCard } from '../ui/lot';
import { temperOf } from '../data/temper';
import { encore, lineup, type RunLength } from './run';
import { type ClassPick, confirmBox, entriesOf, fromIcon, homeNote, keptNote, openCheck, openClass, openFree, openHome, openLift, openNotebook, openSettings, type PlayTab, sheet, tellBox } from '../ui/menus';
import { flyFor } from '../ui/offline';
import { phrase } from '../ui/phrase';
import { faceUrl, type Line, preloadFaces } from '../ui/talk';
import { after, trail } from '../ui/trail';
import { shot, type ShotFn } from '../world/camera';
import { type CatName, Props } from '../world/props';
import { inZone, type AreaName } from '../world/townmap';
import { Walker } from '../world/walker';
import type { App } from './app';
import { BenchMode } from './bench';
import { FAR, Finale, FIRST } from './finale';
import { GatherMode } from './gather';
import { LiftMode, type LiftEnd, type LiftStart } from './lift';
import { litOf, newStar, type Seat } from '../data/stars';
import { gained } from '../ui/stars';
import { CupDay } from './cupday';
import { chapters, CHECKING, type Milestone } from './milestones';
import { SceneMode } from './scene';
import { TitleMode } from './title';
import { TO_GATE, Town, type At, type Plan, type TownHost } from './town';
import { WalkMode } from './walk';

const NEW: MatchOptions = { level: 'easy', side: 'w', handicap: 'none', teacher: true, hints: true, undo: true, base: 0, inc: 0 };
const OPT: Record<'new' | 'rules' | 'skilled', MatchOptions> = {
  new: NEW,
  rules: NEW,
  skilled: { ...NEW, teacher: false },
};
/** 本気の一局では、だれも助けてくれない */
const ALONE = { teacher: false, hints: false, undo: false } as const;
/** 物語の一局が決着してから、その後の場面を見終わるまでの印。結果の画面で閉じても、続きの場面から始める。一の位が結果、十の位が相手 */
const OUTCOME = ['win', 'loss', 'draw'] as const;
const FOE_NO: readonly OpponentId[] = ['daniele', 'tito', 'adriano'];
const REASON: Record<string, string> = { checkmate: 'チェックメイト', resign: '投了', timeout: '時間切れ' };
/** 兄の立ち位置。はじめはぶどう棚の下、つぎに庭の床の盤のそば、フランクが街を歩く間は城の門の前 */
const { pergola: UNDER_PERGOLA, board: BY_BOARD, gate: BY_GATE } = BROTHER_AT;
/** 返事を待っている兄 */
const BESIDE_TREE: At = { ...FIRST.daniele, yaw: -0.6 };
/** 庭で兄と話すときに、フランクが立つ所 */
const BESIDE: At = { x: BY_BOARD.x - 1.05, z: BY_BOARD.z + 0.18, yaw: 1.45 };
/** 庭から、川のむこうの城をながめる構図 */
const TO_CASTLE = () => (portrait: boolean) => (portrait ? shot(0.1, 2.0, 2.4, -3.5, 3.1, -24, 40) : shot(0.1, 2.0, 2.4, -3.5, 3.6, -24, 34));
/** 駅ごとに1音ずつ。八つそろうと、ド から高い ド まで */
const NOTE_OF = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si', 'Do'];
const NO_LOAD = '読みこめませんでした。電波のよい所で、もう一度ためしてください。';

/** 遊び終えたあとに戻る所 */
type Place = 'walk' | 'title';
/** その一局を指す街 */
const homeOf = (g: SavedGame): string => FOES[g.opponent].city ?? 'roma';
const upTo = (g: SavedGame): string => `${FOES[g.opponent].name}との対局・${Math.floor(g.moves.length / 2) + 1}手目`;

/** 章の進み方と、題名画面からの行き先 */
export class Story implements TownHost, JourneyHost {
  private turning = false;
  private town: Town;
  /** ローマのほかの街 */
  readonly trip: Journey;
  /** 旅を終えたあとの、朝と一局 */
  readonly finale: Finale;
  /** リフティングの大会 */
  readonly cup: CupDay;
  constructor(private app: App) {
    app.toTitle = () => void this.must(() => this.title());
    this.town = new Town(app, this);
    this.trip = new Journey(app, this);
    this.finale = new Finale(app);
    this.cup = new CupDay(app, this);
    // 街を替える瞬間に、前の街の場面と置き物を片づけ、新しい街の置き物を用意する
    app.stage.onCity = {
      leave: () => {
        app.setMode(() => new SceneMode());
        app.props.dispose();
      },
      arrive: () => {
        const c = CITY.get(app.stage.world.city);
        app.props = new Props(app, c && propsOf(app, c));
        app.props.extra = c?.parts?.(new Journey(app, this, c.id)) ?? null;
      },
    };
  }
  private get abroad(): boolean {
    return this.d.city !== 'roma';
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
    // 語りや、街ごとの待ち時間の絵（塔の階だん・ゴンドラ・路面電車）が幕の上に出ている間は、待たせているうちに入らない
    const shown = () => !this.app.ui.querySelector('.nar:not(.slow), .duel') && !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.classList.contains('veil');
    const from = performance.now();
    let slow: HTMLElement | null = null, since = 0, home = '';
    // 別の街へ向かうときは、すぐに足あとを出す。街の中なら、長くかかったときだけ
    const look = () => {
      const { bound } = this.app.stage.world;
      if ((!bound && performance.now() - from < 1000) || !shown()) return void (t = setTimeout(look, 120));
      const c = CITIES.find((x) => x.id === (bound ?? this.d.city))!;
      home = `wait_${c.id}`;
      slow = trail(this.app.ui, c, this.d.flags[home] ?? 0, this.d.settings.calm);
      since = performance.now();
    };
    let t = setTimeout(look, 60);
    let ok = true, gone = false;
    const was = this.app.mode;
    try {
      await f();
      await this.app.settle();
    } catch (e) {
      ok = false;
      console.warn(e);
      // 街を替える途中なら、前の場面はもう片づいていて、もどる所が無い。もとの場所を歩けるように戻してあれば（town.pass）、そのまま遊べる
      gone = !this.app.stage.world.alive || (this.app.mode !== was && this.app.mode?.name !== 'walk');
      if (!gone) this.app.toast(NO_LOAD, { sec: 5 });
    } finally {
      clearTimeout(t);
      this.turning = false;
    }
    if (slow) {
      this.d.flags[home] = after(this.d.flags[home] ?? 0, performance.now() - since);
      void leave(slow, 260);
    }
    this.app.mode?.open?.();
    await this.app.veil(false, ms);
    if (!gone) return ok;
    await this.offline();
    return this.go(f, ms);
  }
  private offline(): Promise<void> {
    return tellBox(this.app, { title: '読みこめませんでした', text: '電波のよい所で、もう一度ためしてください。', yes: 'もう一度' });
  }

  /** 先へ進むしかない場面替え。読みこめなければ、押してもらってから、もう一度 */
  async must(f: () => Promise<void> | void): Promise<void> {
    while (!(await this.go(f)) && !this.turning) await this.offline();
  }

  // ---------------------------------------------------------------- 題名

  /** who は、いま遊んできた相手。街のある友だちなら、その街の、リフティングをする所で並んで立つ。ねこと指したあとは、いつもの庭へ */
  async title(who = 'daniele', peek = false): Promise<void> {
    const { app } = this, city = who in FRIENDS ? FOES[who]?.city : undefined, at = city ? CITY.get(city)?.lift : undefined;
    await app.stage.go(at ? city! : 'roma', at?.area ?? 'garden', 'here');
    if (at) await app.stage.bring(who);
    if (app.save.peeking && !peek) {
      app.setMode(() => new SceneMode()); // 前の場面の居場所を、本人の記録に書かせない
      app.save.unpeek();
      app.spot = '';
    }
    const { d } = this;
    app.applySettings();
    this.finale.dress();
    app.props.read();
    const m = app.setMode(() => {
      this.farewell(at && who);
      return new TitleMode(app, {
        guest: at && { id: who, x: at.x, z: at.z },
        onContinue: d.started || d.free ? () => this.resume() : null,
        where: this.where(),
        onNew: () => void this.newGame(),
        onFree: () => void this.free('title'),
        onLift: () => void this.toLift(at ? who : 'daniele'),
        onClass: () => openClass(app, (p) => void this.go(() => this.klass(p))),
        onNotebook: () => openNotebook(app),
        onSettings: () => this.settings(),
        onHome: this.check || fromIcon() ? undefined : () => openHome(app),
        onFly: this.check ? undefined : flyFor(app),
        onCheck: this.check,
      });
    });
    // この街から「つづきから」始まるなら、となりの場所も、画面が出てから、そっと読み始める
    if (!this.unfinished && d.city === app.stage.world.city) void wait(900).then(() => app.mode === m && app.stage.world.look('near'));
  }
  /** 題名の「リフティング」。前からの記録で、もう8匹に勝っていれば、先に招待状が届く */
  private async toLift(foe: string): Promise<void> {
    if (await this.cup.invite()) return this.cup.enter();
    openLift(this.app, foe, (lv, who) => void this.go(() => this.lift(lv, 'title', who)), 'met', this.cup.open ? () => void this.cup.enter() : undefined);
  }
  /** 街のまだ無い友だちとは、ローマの庭で遊ぶ。街が替わらないので、遊び終えたら、ここで帰ってもらう */
  private farewell(keep?: string): void {
    for (const id of Object.keys(FRIENDS)) if (id !== keep) this.app.stage.dismiss(id);
  }
  // ---------------------------------------------------------------- 節目へ飛ぶ（確認用）

  private check = CHECKING ? () => openCheck(this.app, import.meta.env.VITE_START === 'cup' ? chapters().filter((c) => c.list.some((m) => m.act === 'cup')) : chapters(), (m) => void this.jump(m)) : undefined;
  /** 本人の記録には触らず、その場面の直前から始める */
  private async jump(m: Milestone): Promise<void> {
    const { app } = this;
    if (this.turning) return;
    await app.veil(true, 320);
    app.setMode(() => new SceneMode());
    app.save.peek(m.data);
    app.spot = m.id;
    app.props.read();
    if (m.act === 'duel') return void (await this.must(() => this.match(this.storyGame('daniele'), false)));
    if (m.act === 'gather') return void (await this.must(async () => (await app.stage.go('roma', 'garden'), void app.setMode(() => new GatherMode(app, () => void this.go(() => this.title()))))));
    if (m.act === 'finale') {
      await this.must(() => this.trip.walk());
      return this.trip.city.finale!(this.trip);
    }
    if (m.act === 'sendoff') {
      await this.must(() => this.pair('garden', BY_BOARD));
      return this.sendOff();
    }
    if (m.lift?.eighth) return void (await this.must(() => this.lift('ex', 'title', m.lift!.eighth, m.lift)));
    if (m.act === 'cup') return this.cup.enter(m.lift);
    if (m.act === 'crown') return this.cup.crown();
    if (m.act === 'invite') {
      await this.must(() => this.title('daniele', true));
      return (await this.cup.invite()) ? this.cup.enter() : this.must(() => this.title());
    }
    if (m.act === 'lift') return void (await this.must(() => this.walk()), openLift(app, 'luca', (lv, foe) => void this.go(() => this.lift(lv, 'walk', foe)), 'all'));
    this.resume();
  }

  private settings(): void {
    openSettings(this.app, {
      onBench: () => void this.go(async () => {
        await this.app.stage.go('roma', 'garden');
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
    const at = `${secondLap(this.d) ? 'もうひとつの夏・' : ''}${cityName(this.d.game ? homeOf(this.d.game) : this.d.city)}`;
    if (this.d.game) return `${at} ${upTo(this.d.game)}`;
    if (this.abroad && this.trip.next) return `${at} 金の足あと ${this.trip.count.join(' / ')}`;
    if (secondLap(this.d)) return at;
    if (this.abroad) return `${at} 列車が出るまで`;
    const { step } = this.d;
    if (step === 'town') return `ローマ 金の足あと ${this.app.props.count} / ${STOPS.length}`;
    return `ローマ ${{ opening: 'はじまりの朝', meet: 'ぶどう棚の下へ', lesson: 'チェス入門', ball: '兄とボールで', after: '列車が出るまで', final: '閉じた門の前へ', done: '列車が出るまで' }[step]}`;
  }

  private async newGame(): Promise<void> {
    // 物語の前にフリーバトルなどで遊んだ記録は、消さずに物語へ持っていく
    if (this.d.started) {
      const y = await confirmBox(this.app, { title: 'はじめから遊びますか？', text: `いまの物語の進みと戦績${this.d.free ? '、指しかけの対局' : ''}は消えます。\n設定は残ります。`, yes: 'はじめから', no: 'もどる', danger: true });
      if (!y) return;
      this.app.save.reset();
    }
    askToKeep();
    this.d.started = true;
    this.d.last = 'story';
    this.app.save.save();
    this.app.props.read();
    void this.opening();
  }

  /** 幕が上がったら、その街のあいさつ。上がりきる前に「駅へ」を押して、もう列車に乗っていたら、しない（着いたときに、列車の側がする） */
  private async hello(city: string): Promise<void> {
    if (this.abroad && this.d.city === city) await this.trip.greet();
  }

  /** 保存した場面の続きへ。対局の途中なら、同じ手番から */
  resume(): void {
    const { d } = this, free = this.unfinished, city = d.city;
    askToKeep();
    if (free) return void this.go(() => this.match(free, true));
    if (d.game) return void this.go(() => this.match(d.game!, true));
    if (this.abroad) {
      const o = this.trip.trip.outcome;
      return void (o ? this.trip.afterMatch(o.foe, o.result) : this.go(() => this.trip.walk()).then((ok) => (ok ? this.hello(city) : undefined)));
    }
    if (d.flags.outcome > 0) return void this.afterMatch(FOE_NO[Math.floor(d.flags.outcome / 10)] ?? 'daniele', OUTCOME[(d.flags.outcome % 10) - 1] ?? 'draw');
    if (d.step === 'opening') return void this.opening(); // 幕は opening が自分で引く
    if (d.step === 'final' && !d.flags.home && !d.flags.gate) return void this.dawn();
    void this.go(() => (d.step === 'lesson' ? this.lessons() : this.walk()));
  }

  // ---------------------------------------------------------------- 第0章

  private async opening(): Promise<void> {
    const { app } = this, { frank, daniele, rig, world } = app.stage;
    if (this.turning) return;
    this.turning = true;
    app.audio.bgm('talk_warm', 1.5);
    await app.veil(true, 500);
    try {
      await app.stage.go('roma', 'garden');
    } catch {
      this.turning = false;
      app.toast(NO_LOAD, { sec: 5 });
      return app.veil(false, 300).then(() => undefined);
    }
    const walker = new Walker(daniele, world.colliders, app.stage.nav);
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
    frank.place(FIRST.frank.x, FIRST.frank.z, FIRST.frank.yaw);
    daniele.place(FIRST.daniele.x, FIRST.daniele.z, FIRST.daniele.yaw);
    for (const x of [frank, daniele]) {
      x.stopShot();
      x.setPose('idle', 0);
      x.setVisible(true);
      x.mood = 'normal';
    }
    app.stage.ball.visible = false;
    rig.to(FAR, 0);
    // 強さを尋ねるのは1回だけ。後から「設定」で変えられることも、ここで知らせる
    if (!this.d.exp) {
      app.talk.skipping = false;
      const pic = h('img', { class: 'ask-pic', src: './assets/portraits/frank_full.webp', alt: '白いポーンのペンダントをつけたフランク' });
      app.ui.append(pic);
      this.d.exp = await app.talk.choose({ who: null, text: '旅のまえに、ひとつだけ。\nチェスは、どのくらい\n知っていますか？' }, [
        { label: 'はじめて・久しぶり', sub: '駒の動かし方から、ゆっくり', value: 'new' as const },
        { label: 'ルールは知っている', sub: '説明なしで、物語を楽しむ', value: 'rules' as const },
        { label: 'チェスは得意', sub: '歯ごたえのあるチェスも楽しむ', value: 'skilled' as const },
      ]);
      this.d.prefs.story = this.d.prefs.match.level = this.d.exp === 'skilled' ? 'normal' : 'easy';
      app.save.save();
      await app.converse(LEVEL_LATER);
      void leave(pic, 300);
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
    // 記録の数字は丸めてあるので、ふちにいると、わずかに外へ出ている
    const { world } = this.app.stage, l = world.town.zones, a = p && (l.find((q) => inZone(q, p.x, p.z)) ?? l.find((q) => inZone(q, p.x, p.z, -0.05)))?.area;
    return a && world.exists(a) ? a : null;
  }

  /** ローマを歩く。進み具合で、兄の居場所と用事が変わる */
  async walk(tutorial = false): Promise<void> {
    if (this.abroad) return this.trip.walk();
    const { app, d } = this;
    await app.stage.go('roma', (t) => (d.place && t.zones.find((q) => inZone(q, d.place!.x, d.place!.z, -0.05))?.area) || 'garden');
    const area = this.areaOf(d.place);
    if (!area) d.place = null;
    const at = d.place ? { ...d.place } : undefined;
    await app.stage.travel(area ?? 'garden');
    if (at) app.stage.frank.place(at.x, at.z, at.yaw);
    this.finale.dress();
    await app.stage.gather();
    const m = app.setMode(() => {
      this.farewell();
      return new WalkMode(app, { ...this.plan(), at, tutorial, hushed: this.finale.hushed, onMenu: () => this.menu(), onNotebook: () => this.notebook() });
    });
    if (this.finale.hushed) summon(app);
    // さいごの一局のあと、はじめて歩くときに、一度だけ
    if (d.step !== 'done' || !d.settings.map || d.flags['tip.top'] || !this.town.jumps().length) return;
    void wait(2200).then(() => {
      if (app.mode !== m) return;
      d.flags['tip.top'] = 1;
      app.toast('右上の地図から、\n城の上へ すぐに行けます。', { sec: 5, byMap: true });
    });
  }
  notebook(): void {
    openNotebook(this.app, 'trip', (to) => void this.fly(to));
  }
  openLift(foe: string): void {
    openLift(this.app, foe, (lv, who) => void this.go(() => this.lift(lv, 'walk', who)));
  }
  /** 手帳の地図から、行ったことのある街へ */
  private async fly(to: string): Promise<void> {
    if (to === this.d.city) return;
    this.app.persist();
    this.d.city = to;
    this.app.audio.sfx('train_whistle', { gain: 0.6 });
    await this.must(() => this.walk());
    await this.hello(to);
  }

  /** いまの行き先と、そこでの用事 */
  plan(): Plan {
    const { d, town, app } = this, { step, flags } = d, up = app.stage.world.area === 'terrace', ticket = !!flags.ticket;
    const study = step === 'meet' || step === 'lesson', ball = step === 'ball', walk = step === 'town', final = step === 'final', asked = final && !flags.sworn && !flags.gate;
    // もうひとつの夏。まだ会いに行っていない友だちがいる間は、駅へ案内する
    const miss = secondLap(d) && ROUTE.some((c) => c !== 'roma' && !flags[`sum_${CITY.get(c)!.friend}`]);
    const goal = study ? 'ぶどう棚の兄に話しかけよう'
      : ball ? '兄とボールで遊ぼう'
      : asked ? ANSWER_GOAL
      : final ? (up ? '兄に話しかけよう' : flags.gate ? '門をくぐって、城の上へ' : FINAL_GOAL)
      : town.seeking ? town.goal : miss ? '友だちに会いに、駅へ' : '遊んだら、東の駅へ';
    return {
      goal,
      lead: up || study || ball || asked ? null : final ? town.gateway : town.seeking ? town.lead : step === 'after' || miss ? { ...ROME_PLACES.station, area: 'alley' } : null,
      errands: town.errands(),
      brother: up ? this.lookout : study ? UNDER_PERGOLA : walk ? BY_GATE : asked ? BESIDE_TREE : final ? null : BY_BOARD,
      onDaniele: up ? () => this.summit() : asked ? () => this.answer() : study ? () => this.meet() : ball ? () => this.ball([], BALL_WARM) : walk ? () => this.atGate() : () => this.hub(),
      onStation: ticket ? () => this.station() : undefined,
      jumps: town.jumps(),
    };
  }
  /** 城の上で、兄が街をながめている所 */
  private get lookout(): At {
    const { world } = this.app.stage, p = world.hasPoint('lookout') ? world.point('lookout') : new THREE.Vector3(-1.2, 0, -205.2);
    return { x: p.x, z: p.z, yaw: 0.25 };
  }

  menu(): void {
    const sh = sheet(this.app, 'メニュー');
    sh.body.append(keptNote(this.app, 'ここまでの記録は、自動で保存されています。'), homeNote());
    const { check } = this;
    sh.foot.append(
      button('もどる', { onTap: () => sh.close() }),
      check ? button('場面をえらぶ（確認用）', { class: 'paper', icon: 'skip', onTap: () => (sh.close(), check()) }) : '',
      button('設定', { class: 'paper', icon: 'gear', onTap: () => openSettings(this.app) }),
      button('タイトルへ', { class: 'paper', icon: 'back', onTap: () => { sh.close(); void this.go(() => this.title()); } }),
    );
  }

  private async meet(): Promise<void> {
    const { app, d } = this;
    if (d.exp !== 'new') return this.ball(d.exp === 'rules' ? KNOWS_RULES : KNOWS_WELL, BALL_WARM);
    if (d.step === 'meet') await app.converse(MEET_NEW);
    d.step = 'lesson';
    app.save.save();
    await this.go(() => this.lessons());
  }

  /** 入門。済んだところは飛ばして、続きから始める */
  private async lessons(): Promise<void> {
    await this.app.stage.go('roma', 'garden');
    const left = BASIC.filter((l) => !this.d.lessons[l.id]);
    if (!left.length) return this.afterLessons();
    await this.app.pieces();
    void this.app.setMode(() => new LessonMode(this.app, { lessons: left, skipLabel: '入門をとばす', onDone: () => void this.go(() => this.afterLessons()) })).begin();
  }
  private afterLessons(): void {
    const { app } = this, v = app.stage.venue('garden');
    // すわったまま、つぎの話をする
    app.setMode(() => new SceneMode());
    seatDogs(app, v, FOES.daniele);
    app.stage.rig.to(seatedShot(v), 0);
    void wait(500).then(() => this.ball(LESSON_END, BALL_REST, seatedShot(v)));
  }

  /** 勉強のあとの、ひと遊び。とばして、街へ出てもよい */
  private async ball(lines: Line[], ask: Line, back?: ShotFn): Promise<void> {
    const { app, d } = this;
    d.step = 'ball';
    d.place = { ...BESIDE };
    app.save.save();
    await app.converse(lines, { close: false });
    const play = await app.talk.choose(ask, [
      { label: 'リフティングで勝負！', sub: `先に${TARGET}点で勝ち。画面をたたくだけ`, value: true },
      { label: 'はやく街へ行きたい！', sub: 'ボールは、あとでも遊べます', value: false },
    ]);
    if (!play) return this.sendOff(back);
    await this.kickOff();
  }
  /** はじめてなら、けり方を聞いてから */
  private async kickOff(): Promise<void> {
    if (!this.d.flags.lifted) await this.app.converse(LIFT_FIRST);
    else await this.app.talk.close();
    await this.go(() => this.lift('normal', 'walk'));
  }

  /** 兄が、城の門の前で待つと言いのこして、先に出る。ここから、街のしるし集めが始まる */
  private async sendOff(back?: ShotFn): Promise<void> {
    const { app, d } = this, { rig, frank, daniele } = app.stage, near = back ?? app.talkShot(frank.root.position, daniele.root.position);
    const far = LEAVE.map((l, i) => (i === 0 ? { ...l, act: () => rig.to(TO_CASTLE(), 1.5) } : i === 1 ? { ...l, act: () => rig.to(near, 0.9) } : l));
    await app.converse([...far, ...(d.exp === 'new' ? [] : [LEAVE_HINT])]);
    const p = frank.root.position;
    d.step = 'town';
    // すわっていたら、いすのわきから
    await this.go(() => {
      d.place = back ? { x: 3.9, z: -2.0, yaw: 1.4 } : { x: p.x, z: p.z, yaw: frank.yaw };
      return this.walk();
    });
    app.save.save();
  }

  /** 城の門の前で待っている兄。五つそろっていれば、切符をくれる */
  private async atGate(): Promise<void> {
    const { app, d } = this, { rig, frank, daniele } = app.stage, n = app.props.count;
    if (n < STOPS.length) return app.converse(BROTHER_WAITS(n, n === STOPS.length - 1 && !app.props.has(n)));
    const back = app.talkShot(frank.root.position, daniele.root.position);
    await app.converse(BROTHER_GLAD.map((l, i) => (i === 3 ? { ...l, act: () => rig.to(TO_GATE, 1.2) } : i === 4 ? { ...l, act: () => rig.to(back, 1) } : l)));
    app.jingle('ticket');
    await this.showTicket();
    // 切符は、受けとった瞬間に自分のものになる。その前に閉じたら、もう一度ここから
    d.flags.ticket = 1;
    d.step = 'after';
    app.save.save();
    await app.converse(TICKET);
    await this.home(HOMEWARD);
    await app.converse(SEE_OFF);
    await this.walk();
  }
  /** 語りの間に、2匹で庭へもどる */
  private async home(lines: string[]): Promise<void> {
    await this.must(async () => {
      this.app.setMode(() => new SceneMode());
      const told = this.app.narrate(lines, { skip: false });
      await this.pair('garden', BY_BOARD).finally(() => told);
    });
    this.d.place = { ...BESIDE };
    this.app.save.save();
  }

  /** 物語の指しかけは1局だけ。ほかの相手との盤が残っていれば、消してよいかを先にたずねる */
  async clear(foe: OpponentId): Promise<boolean> {
    const { app, d } = this;
    if (!d.game || d.game.opponent === foe) return true;
    await app.talk.close();
    return confirmBox(app, { title: '指しかけの対局があります', text: `${upTo(d.game)}\n新しく始めると、この一局は消えます。`, yes: '新しく始める', no: 'やめておく' });
  }

  /**
   * 物語の一局。ねこたちとは、盤を選んで指せる。駒の少ない盤で続けて負けていたら、もっとやさしい局面から。
   * 盤を選ばない相手とは、続けて負けたらクイーンを置いてもらう。本気の兄だけは、手を抜かない
   */
  storyGame(foe: OpponentId, odds?: Odds): SavedGame {
    const { d } = this, o = { ...OPT[d.exp ?? 'new'], level: storyLevel(d) }, own = STORY_GAMES[foe], lost = (d.flags[`tries_${foe}`] ?? 0) >= 2 && !d.flags[`beat_${foe}`];
    odds ??= own.startFen ? 'few' : 'none';
    if (odds !== 'few') o.handicap = odds;
    const g = newGame(foe, 'story', o, (Math.random() * 1e9) | 0), fen = odds === 'few' ? (lost && own.easierFen) || own.startFen : undefined;
    if (fen) g.startFen = fen;
    g.venue = foe === 'daniele' ? 'terrace' : FOES[foe].venue;
    return g;
  }
  /** もうひとつの夏の、本気の一局。盤は、ふつうの初期配置だけ。一度始めると、タイトルの「対局」でも選べる（save.ts の earnestOpen） */
  earnestGame(foe: OpponentId): SavedGame {
    this.d.flags[`ex_${foe}`] ??= 1;
    return { ...newGame(foe, 'story', { ...NEW, ...ALONE, level: 'ex' }, (Math.random() * 1e9) | 0), venue: FOES[foe].venue };
  }

  // ---------------------------------------------------------------- 対局

  /** from は、終わった後や中断した後に戻る所 */
  async match(saved: SavedGame, resumed: boolean, from: Place = saved.mode === 'story' ? 'walk' : 'title'): Promise<void> {
    const { app } = this, { stage } = app, foe = FOES[saved.opponent], home = homeOf(saved), city = CITY.get(home), venue = saved.venue ?? foe.venue, duel = saved.opponent === 'daniele' && inEarnest(saved);
    // 指しかけのまま、手帳の地図で別の街へ行っていることがある。決着のあとの話は、相手のいる街で続く
    if (saved.mode === 'story') this.d.city = home;
    app.engine.warm();
    if (duel) rouse(app);
    if (city?.audio) void app.audio.town(home);
    // ランダム連戦は、くじから。街の友だちとの一局は、「〈街〉の勝負」の幕から。ねことの一局、指しかけの続き、ローマの兄とは、すぐ始める
    const run = saved.run && !resumed ? this.d.run : null;
    const card = run ? lotCard(app.ui, run, foe.id, entriesOf(app).map((e) => e.id), temperOf(foe.id, inEarnest(saved)), app.save.data.settings.calm, () => void app.audio.jingle('duel', { duck: 0.12 })) : city?.friend === foe.id && !resumed ? duelCard(app.ui, foe, cityName(home), CITIES.find((c) => c.id === home)?.latin ?? '', app.save.data.settings.calm, inEarnest(saved) ? '本気の一局' : city.duel) : null;
    if (card && !run) app.audio.jingle('duel', { duck: 0.12 });
    let raise!: () => void;
    try {
      // 場所は最後に。先に移ると、相手を待つ間に、まだ歩いている場面が元の場所を選びなおし、移った先が片づけられることがある
      const ahead = from === 'title' ? 'here' : 'near';
      if (stage.world.city !== home) await stage.go(home, (t) => t.venues[venue].area, ahead);
      else stage.world.look(ahead);
      await stage.bring(saved.opponent);
      await app.pieces(); // 駒が読めなければ、場面を替える前に知らせる
      await stage.travel(stage.venue(venue).area);
      this.d.last = saved.mode;
      if (duel) {
        Object.assign(saved.options, ALONE);
        this.finale.dress(true);
        if (!resumed) this.d.flags.notes = 0;
      }
      const m = app.setMode(() => new MatchMode(app, {
        saved,
        resumed,
        hush: saved.mode === 'story' && this.abroad && this.trip.ends(saved.opponent),
        duel,
        curtain: card ? new Promise((r) => (raise = r)) : undefined,
        onOver: (r) => this.record(r, saved),
        onEnd: (r) => void this.result(saved, r, from),
        onQuit: () => {
          this.d.last = 'story';
          this.back(from, saved.opponent);
        },
      }));
      void m.begin();
      // 盤と相手の用意は、幕の裏で済ませる
      if (card) await Promise.all([card.shown, app.settle()]);
    } finally {
      await card?.close();
    }
    if (card) raise();
  }
  private back(to: Place, who?: string): void {
    void this.must(() => (to === 'walk' ? this.walk() : this.title(who)));
  }

  /** 決着と同じ瞬間に戦績を書く。結果の画面が出る前に閉じても失われない */
  private record(r: MatchEnd, g: SavedGame): void {
    if (g.mode === 'story') {
      const { flags } = this.d, n = `tries_${g.opponent}`;
      if (this.abroad) this.trip.trip.outcome = { foe: g.opponent, result: r.result, ...(inEarnest(g) && { ex: true }) };
      else flags.outcome = OUTCOME.indexOf(r.result) + 1 + 10 * FOE_NO.indexOf(g.opponent);
      flags[n] = (flags[n] ?? 0) + 1;
      if (r.result === 'win') flags[`beat_${g.opponent}`] = 1;
      // 引き分けも数える。勝つまで進めない相手と、いつまでも向かい合わずにすむように
      if (r.result !== 'win' && !inEarnest(g)) flags[`lost_${g.opponent}`] = (flags[`lost_${g.opponent}`] ?? 0) + 1;
    }
    if (g.run) this.score(r.result);
    this.d.last = 'story';
    const was = litOf(this.d, g.opponent), t: Tally = (this.d.tally[g.opponent] ??= { win: 0, loss: 0, draw: 0 });
    t[r.result]++;
    if (inEarnest(g)) (t.ex ??= { win: 0, loss: 0, draw: 0 })[r.result]++;
    this.got = newStar(this.d, g.opponent, was);
    if (r.result === 'win') {
      const n = Math.ceil(r.moves.length / 2);
      t.best = Math.min(t.best ?? 999, n);
    }
    this.app.save.save();
  }

  /** さっきの一局で、はじめて灯った星 */
  private got: Seat | null = null;

  private async result(saved: SavedGame, r: MatchEnd, from: Place): Promise<void> {
    if (saved.mode === 'story' && r.result === 'win' && this.abroad && this.trip.ends(saved.opponent)) return this.trip.triumph();
    if (saved.run && this.d.run) return this.standing(saved, r);
    const { app } = this, story = saved.mode === 'story';
    // 城の上で勝ったら、札も音楽も出さない。倒れたキングの前から、そのまま話へ
    if (story && saved.opponent === 'daniele' && r.result === 'win') return this.afterMatch('daniele', 'win');
    const head = { win: 'フランクの勝ち！', loss: `${FOES[saved.opponent].name}の勝ち`, draw: '引き分け' }[r.result];
    const why = REASON[r.reason] ?? DRAW_TEXT[r.reason as keyof typeof DRAW_TEXT];
    const n = Math.ceil(r.moves.length / 2), { flags } = this.d, own = `ex_${saved.opponent}`, opened = flags[own] === 1;
    if (opened) flags[own] = 2;
    // 街の友だちに3回負けたら、つぎの一局は、クイーン落ちにするかを選べる。本気の一局では、選べない
    const odds = saved.options.handicap === 'queen' ? 'none' : 'queen';
    const easier = story && !inEarnest(saved) && r.result !== 'win' && tired(this.d, saved.opponent) && CITY.get(FOES[saved.opponent].city ?? '')?.friend === saved.opponent;
    // はじめての旅では、街の友だちに勝つまで、つぎへは進めない
    const owes = story && this.abroad && r.result !== 'win' && this.trip.owes(saved.opponent);
    const choice = await new Promise<'next' | 'again' | 'other' | 'review'>((resolve) => {
      const done = (v: 'next' | 'again' | 'other' | 'review') => {
        void leave(card, 200);
        resolve(v);
      };
      // 物語で勝ったら、まず話の続きへ。ここで指し直すと、しるしを受けとる場面がなくなる
      const again = story && r.result === 'win' ? null : button('もう一局', { class: owes ? 'orange' : 'paper', onTap: () => done('again') });
      const review = r.moves.length > 5 && r.result !== 'win' ? button('分かれ道を見る', { class: r.result === 'loss' ? '' : 'paper', onTap: () => done('review') }) : null;
      const other = easier ? button(odds === 'queen' ? 'クイーン落ちで、もう一局' : 'ふつうの盤で、もう一局', { class: 'paper', onTap: () => done('other') }) : null;
      const next = button(owes || (!story && from === 'walk') ? '街にもどる' : story ? 'つぎへ' : 'おわる', { class: owes ? 'paper' : 'orange', onTap: () => done('next'), id: 'result-next' });
      const card = h(
        'div',
        { class: 'result', data: fresh() },
        h(
          'div',
          { class: 'card' },
          h('div', { class: 'top' }, h('img', { src: faceUrl('frank', r.result === 'win' ? 'win' : r.result === 'loss' ? 'loss' : 'smile'), alt: '' }), h('div', null, h('h2', null, head), h('p', null, `${why}・${n}手`))),
          this.got ? gained(this.d, saved.opponent, this.got) : null,
          opened ? h('div', { class: 'opened', role: 'status' }, icon('pawn'), h('p', null, phrase(`タイトルの「対局」でも、${FOES[saved.opponent].name}の「本気」が選べるようになりました。`))) : null,
          owes ? h('p', { class: 'odds', id: 'owes' }, phrase(`${FOES[saved.opponent].name}に勝つと、旅の先へ進めます。何度でも指せます。`)) : null,
          easier && odds === 'queen' ? h('p', { class: 'odds' }, phrase(`${FOES[saved.opponent].name}が、クイーンなしでも指してくれます。`)) : null,
          h('div', { class: 'btns' }, review, other, again ? h('div', { class: 'two' }, owes ? [next, again] : [again, next]) : next),
        ),
      );
      app.ui.append(card);
    });
    if (r.result === 'win' && saved.opponent === 'daniele' && inEarnest(saved)) await this.silver();
    if (choice === 'review') return void this.go(() => this.review(saved, r, from));
    if (choice === 'again' || choice === 'other') return void this.go(() => this.match(this.rematch(saved, choice === 'other' ? odds : undefined), false, from));
    return story ? this.afterMatch(saved.opponent, r.result) : this.back(from, saved.opponent);
  }

  // ---------------------------------------------------------------- ランダム連戦

  /** くじを作って、1局めへ。n が null なら、とちゅうの連戦の続き */
  private series(n: RunLength | null, options: MatchOptions, side: Run['side']): void {
    const { app, d } = this;
    if (n) {
      const foes = lineup(entriesOf(app, options.level === 'ex'), n);
      if (!foes.length) return;
      d.run = { foes, marks: [], side, options };
      if (d.free?.run) d.free = null;
      app.save.save();
    }
    if (d.free?.run) return void this.must(() => this.match(d.free!, true));
    this.round();
  }
  /** つぎの相手を迎える。さいごの一局の前に、全勝していたら、くじを引き直す */
  private round(): void {
    const { app, d } = this, { run } = d;
    if (!run || run.marks.length >= run.foes.length) return this.back('title');
    const i = run.marks.length;
    if (!run.ex && run.options.level !== 'ex') {
      const star = encore(entriesOf(app), run.foes, run.marks);
      if (star) {
        run.foes[i] = star;
        run.ex = true;
      }
    }
    const foe = run.foes[i], level = run.ex && i === run.foes.length - 1 ? 'ex' : run.options.level, side = run.side === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : run.side;
    const g: SavedGame = { ...newGame(foe, 'free', { ...run.options, level, side }, (Math.random() * 1e9) | 0), run: true };
    g.venue = foe === 'daniele' && inEarnest(g) ? 'terrace' : FOES[foe].venue;
    app.save.save();
    void this.must(() => this.match(g, false));
  }
  /** 星を1つつける。さいごの一局なら、成績も。決着と同じ瞬間に書く */
  private score(r: MatchEnd['result']): void {
    const { run, runs } = this.d;
    if (!run || run.marks.length >= run.foes.length) return;
    run.marks.push(r);
    if (run.marks.length < run.foes.length) return;
    const wins = run.marks.filter((m) => m === 'win').length, t = (runs[run.foes.length] ??= { played: 0, best: 0, full: 0 });
    t.played++;
    t.best = Math.max(t.best, wins);
    if (wins === run.foes.length) t.full++;
  }
  /** 連戦のとちゅうと、おわりの札 */
  private async standing(saved: SavedGame, r: MatchEnd): Promise<void> {
    const { app, d } = this, run = d.run!, n = run.foes.length, over = run.marks.length >= n, count = (m: MatchEnd['result']) => run.marks.filter((x) => x === m).length, wins = count('win');
    const one = { win: 'フランクの勝ち！', loss: `${FOES[saved.opponent].name}の勝ち`, draw: '引き分け' }[r.result], all = wins === n ? '全勝！' : wins * 2 > n ? '勝ちこし！' : wins ? 'いい連戦だった！' : 'つぎは、きっと！';
    const mood = over ? (wins === n ? 'win' : wins * 2 > n ? 'smile' : wins ? 'smile' : 'thinking') : r.result === 'win' ? 'win' : r.result === 'loss' ? 'loss' : 'smile';
    if (over && wins === n) app.jingle('chapter');
    const choice = await new Promise<'next' | 'stop' | 'again' | 'review'>((resolve) => {
      const on = (v: 'next' | 'stop' | 'again' | 'review') => () => {
        void leave(card, 200);
        resolve(v);
      };
      const card = h('div', { class: 'result', data: fresh() }, h('div', { class: 'card' },
        h('div', { class: 'top' }, h('img', { src: faceUrl('frank', mood), alt: '' }), h('div', null, h('h2', null, over ? all : one), h('p', null, over ? `${n}局で ${wins}勝${count('loss')}敗${count('draw') ? `${count('draw')}分け` : ''}` : `${REASON[r.reason] ?? DRAW_TEXT[r.reason as keyof typeof DRAW_TEXT]}・${Math.ceil(r.moves.length / 2)}手`))),
        roundsOf(run),
        h('div', { class: 'btns' },
          r.moves.length > 5 && r.result !== 'win' ? button('分かれ道を見る', { class: 'paper', onTap: on('review') }) : null,
          h('div', { class: 'two' }, over ? [button('もう一度', { class: 'paper', onTap: on('again') }), button('おわる', { class: 'orange', onTap: on('stop'), id: 'run-end' })] : [button('ひと休み', { class: 'paper', onTap: on('stop') }), button(run.marks.length === n - 1 ? '最後の相手へ' : 'つぎの相手へ', { class: 'orange', onTap: on('next'), id: 'run-next' })]))));
      app.ui.append(card);
    });
    if (r.result === 'win' && saved.opponent === 'daniele' && inEarnest(saved)) await this.silver();
    if (over) {
      d.run = null;
      app.save.save();
    }
    if (choice === 'review') return void this.go(() => this.review(saved, r, 'title'));
    if (choice === 'again') return this.series(n as RunLength, run.options, run.side);
    if (choice === 'next') return this.round();
    if (!over) app.toast('「対局」の「ランダム連戦」から、続きを指せます。', { sec: 4 });
    this.back('title', saved.opponent);
  }

  private rematch(s: SavedGame, odds?: 'queen' | 'none'): SavedGame {
    // 物語のもう一局は、選びなおさなければ同じ盤で。フリーバトルなら、物語のまだ見ていない結果には触らない
    if (s.mode === 'story') {
      delete this.d.flags.outcome;
      if (this.abroad) this.trip.trip.outcome = null;
      if (s.options.level === 'ex') return this.earnestGame(s.opponent);
    }
    if (s.mode === 'story') return this.storyGame(s.opponent, odds ?? (s.options.handicap !== 'none' ? s.options.handicap : s.startFen ? 'few' : 'none'));
    return { ...newGame(s.opponent, 'free', s.options, (Math.random() * 1e9) | 0), venue: s.venue };
  }

  private async review(saved: SavedGame, r: MatchEnd, from: Place): Promise<void> {
    const where = { venue: saved.venue ?? 'garden', brother: saved.opponent === 'daniele', earnest: saved.opponent === 'daniele' && inEarnest(saved) };
    void this.app.setMode(() => new ReviewMode(this.app, r, () => void (saved.mode === 'story' ? this.afterMatch(saved.opponent, r.result) : saved.run && this.d.run ? this.round() : this.back(from, saved.opponent)), where)).begin();
  }

  /** 物語の一局のあと。兄との物語の一局は、旅の終わりの一度だけ。勝っても負けても、つぎの朝が来る */
  private async afterMatch(foe: OpponentId, result: MatchEnd['result']): Promise<void> {
    if (this.abroad) return this.trip.afterMatch(foe, result);
    if (foe !== 'daniele') return this.town.afterCat(foe as CatName, result);
    const { app, d } = this;
    const first = d.step === 'final', again = result === 'win' && !!d.flags.beat_ex;
    await this.must(() => this.pair('terrace', this.lookout));
    app.audio.bgm(null, 0.1);
    app.audio.ambience('amb_wind', 0.8);
    await app.converse(again ? LAST_AGAIN : LAST[result]);
    if (result === 'win') await this.silver();
    app.audio.ambience('amb_wind', 0);
    if (!first) {
      // 旅のあとの、何度めかの一局。兄は、またここで待っている
      delete d.flags.outcome;
      const p = app.stage.frank.root.position;
      d.place = { x: p.x, z: p.z, yaw: app.stage.frank.yaw };
      app.save.save();
      return void (await this.go(() => this.walk()));
    }
    await this.home(NEXT_MORNING);
    d.step = 'done';
    d.flags.summer = 1;
    delete d.flags.outcome;
    app.save.save();
    await app.converse(MORNING);
    await this.walk();
    app.jingle('chapter');
    app.hud.place('もうひとつの夏', "Un'altra estate");
  }
  /** 本気の兄に、はじめて勝ったごほうび。見た目だけ */
  private async silver(): Promise<void> {
    const { app, d } = this;
    if (d.flags.beat_ex) return;
    d.flags.beat_ex = 1;
    d.cosmetics.board = 'silver';
    app.save.save();
    await tellBox(app, { ...SILVER, yes: 'うれしい！' });
  }
  /** 2匹が向かい合って立つ */
  private async pair(area: AreaName, b: { x: number; z: number }): Promise<void> {
    const { app } = this, { stage } = app, { frank, daniele } = stage;
    await stage.go('roma', area); // ほかの街から帰ってきたときは、街ごと入れ替える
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
    const c = await app.talk.choose({ who: 'daniele', face: 'smile', text: 'どうした、フランク。' }, [
      { label: 'リフティングで勝負！', value: 'lift' as const },
      { label: '一局やろう', value: 'match' as const },
      { label: 'おしゃべりする', value: 'chat' as const },
      { label: 'またあとで', value: 'bye' as const },
    ]);
    const lap = secondLap(d);
    if (c === 'chat') return lap ? this.chat('chat_sum', BROTHER.chats) : this.chat('chat', CHATS);
    if (c === 'lift' && !d.flags.lifted) return this.kickOff();
    const ex = lap && c === 'lift' && (await app.talk.choose(BROTHER.ball, HOW_BALL));
    await app.talk.close();
    if (ex) return this.earnestLift('daniele');
    if (c === 'lift' && ex !== null) this.openLift('daniele');
    else if (c === 'match') await this.free('walk');
  }
  /** 城の上の兄。本気の一局がすむまでは、相手として待っている */
  private async summit(): Promise<void> {
    const { app, d } = this;
    summon(app);
    if (d.game?.opponent === 'daniele') {
      await this.finale.greet(RESUME_TOP);
      return void (await this.go(() => this.match(d.game!, true)));
    }
    const duel = async () => {
      if (!(await this.clear('daniele'))) return;
      await this.finale.greet(d.flags.met ? AGAIN_TOP : MEET_TOP);
      d.flags.met = 1;
      await this.go(() => this.match(this.storyGame('daniele'), false));
    };
    if (d.step === 'final') return duel();
    const c = await app.talk.choose({ who: 'daniele', face: 'smile', text: 'いい風だな、フランク。' }, [
      { label: '本気の一局', value: 'duel' as const },
      { label: 'いつもの一局', value: 'match' as const },
      { label: 'おしゃべりする', value: 'chat' as const },
      { label: 'またあとで', value: 'bye' as const },
    ]);
    if (c === 'chat') return this.chat('chat_top', TERRACE_CHATS);
    await app.talk.close();
    if (c === 'duel') return duel();
    if (c === 'match') await this.free('walk');
  }
  private chat(key: string, l: Line[][]): Promise<void> {
    const n = this.d.flags[key] ?? 0;
    this.d.flags[key] = n + 1;
    return this.app.converse(l[n % l.length]);
  }

  async lift(level: LiftLevel, from: Place, foe = 'daniele', start?: LiftStart): Promise<void> {
    const { stage } = this.app, home = FOES[foe]?.city ?? 'roma', field = CITY.get(home)?.lift;
    this.app.audio.prime('lifting');
    preloadFaces([foe]);
    await stage.go(home, field?.area ?? 'garden', from === 'title' ? 'here' : 'near');
    await stage.bring(foe);
    this.app.setMode(() => new LiftMode(this.app, {
      level,
      rival: foe,
      field,
      start,
      tutorial: !this.d.flags.lifted,
      onEnd: (r) => void this.liftEnd(r, level, from, foe),
      onQuit: () => this.back(from, foe),
    }));
  }
  async earnestLift(foe: string): Promise<void> {
    this.d.prefs.lift = 'ex';
    await this.go(() => this.lift('ex', 'walk', foe));
  }
  /** いつも遅め（早め）に押していたら、判定のほうを合わせられるようにする */
  tune(offset: number): HTMLElement {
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
  private async liftEnd(r: LiftEnd, level: LiftLevel, from: Place, foe: string): Promise<void> {
    const { app, d } = this, { name } = FRIENDS[foe], ex = level === 'ex', lap = secondLap(d);
    const was = litOf(d, foe), t = (d.lift[foe] ??= { win: 0, loss: 0, rally: 0, perfect: 0 });
    t[r.win ? 'win' : 'loss']++;
    t.rally = Math.max(t.rally, r.rally);
    t.perfect += r.perfect;
    // 二周目に一度でも遊ぶと、その相手の「本気」が、いつでも選べるようになる
    const opened = !t.ex && lap;
    if (opened) t.ex = { win: 0, loss: 0 };
    if (ex && t.ex) t.ex[r.win ? 'win' : 'loss']++;
    const first = !d.flags.lifted && from === 'walk', got = newStar(d, foe, was);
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
          h('div', { class: 'top' }, h('img', { src: faceUrl('frank', r.win ? 'win' : 'loss'), alt: '' }), h('div', null, h('h2', null, r.win ? 'フランクの勝ち！' : `${name}の勝ち`), h('p', null, `${ex ? '本気・' : ''}${r.me} - ${r.foe}・${Math.round(r.sec)}秒`))),
          h('div', { class: 'nums' }, h('div', null, h('b', null, r.rally), '最長ラリー'), h('div', null, h('b', null, r.perfect), 'PERFECT'), h('div', null, h('b', null, r.specials), '得意技')),
          got ? gained(d, foe, got) : null,
          r.offset === null ? null : this.tune(r.offset),
          opened ? h('div', { class: 'opened', role: 'status' }, icon('ball'), h('p', null, phrase(`${ex ? 'タイトルの「リフティング」でも、' : ''}${name}の「本気」が選べるようになりました。`))) : null,
          h('div', { class: 'two' }, opened && !ex ? button('本気に挑む', { class: 'paper', onTap: () => done('ex'), id: 'lift-ex' }) : button('もう一回', { class: 'paper', onTap: () => done(level) }), button(from === 'walk' ? (this.abroad ? '街にもどる' : '庭にもどる') : 'おわる', { class: 'orange', onTap: () => done(null), id: 'result-next' })),
        ),
      );
      app.ui.append(card);
    });
    if (again) {
      d.prefs.lift = again;
      return void this.go(() => this.lift(again, from, foe));
    }
    // 8匹めに勝った、そのあとで
    if (await this.cup.invite()) return this.cup.enter();
    if (from === 'title') return this.back('title', foe);
    if (this.abroad) return void (await this.must(() => this.walk()), await this.trip.afterLift(r.win));
    if (first) await app.converse(LIFT_AFTER[r.win ? 'win' : 'loss']);
    if (opened && !ex) await app.converse(LIFT_OPEN);
    // はじめに遊んだあとは、そのまま、これからの話へ
    if (d.step === 'ball') {
      await this.go(() => this.pair('garden', BY_BOARD));
      return this.sendOff();
    }
    void this.go(() => {
      d.place = { x: -0.4, z: -0.4, yaw: 1.2 };
      return this.walk();
    });
  }

  private async klass(p: ClassPick): Promise<void> {
    await this.app.stage.go('roma', 'garden', 'here');
    await this.app.pieces();
    const m = this.app.setMode(() => new LessonMode(this.app, {
      ...p,
      skipLabel: 'やめる',
      onDone: () => void this.go(() => this.title()).then(() => (p.lessons[0].group === 'puzzle' ? this.play('title', 'puzzle') : openClass(this.app, (n) => void this.go(() => this.klass(n))))),
    }));
    void m.begin();
  }

  async free(from: Place): Promise<void> {
    const { app, d } = this;
    if (d.free) {
      const y = await confirmBox(app, { title: '指しかけの対局があります', text: upTo(d.free), yes: '続きをする', no: '新しくする' });
      if (y) return void (await this.go(() => this.match(d.free!, true, from)));
    }
    this.play(from);
  }
  /** 対局の画面。題名からなら、街で解いた詰めチェスも選べる */
  private play(from: Place, tab: PlayTab = 'foe'): void {
    const { app } = this;
    const title = from === 'title', start = (o: MatchOptions, foe: OpponentId) => {
      const g = newGame(foe, 'free', o, (Math.random() * 1e9) | 0);
      // 城の上で誘ったら、そのまま夕焼けの中で指す。本気の兄は、いつも城の上
      g.venue = foe === 'daniele' && (inEarnest(g) || (from === 'walk' && app.stage.world.area === 'terrace')) ? 'terrace' : FOES[foe].venue;
      void this.must(() => this.match(g, false, from));
    };
    openFree(app, {
      start,
      solve: title ? (p) => void this.go(() => this.klass(p)) : undefined,
      series: title ? (n, o, side) => this.series(n, o, side) : undefined,
      tab,
      who: !title && this.abroad ? this.trip.city.friend : 'daniele',
    });
  }

  // ---------------------------------------------------------------- 駅

  /** 列車で、つぎの街へ。はじめての街なら、着くまでの間に語りが流れる（とばせる） */
  async ride(to: string): Promise<void> {
    const { app, d } = this, c = CITY.get(to), first = !d.visited.includes(to);
    app.persist();
    app.audio.sfx('train_whistle');
    let told: Promise<unknown> | null = null;
    const abort = { skip: false }, skip = button('スキップ', { class: 'chip nar-skip', icon: 'skip', onTap: () => (abort.skip = true) });
    d.city = to;
    if (first) d.visited.push(to); // 語りの途中で閉じても、来た街として残る
    await this.must(async () => {
      if (first && !told) {
        app.ui.append(skip);
        told = app.narrate(['列車が、ゆっくり動きだした。\n窓のむこうで、街が小さくなっていく。', ...(c?.opening ?? [])], abort);
      }
      await this.walk();
      await told;
      skip.remove();
    });
    skip.remove();
    app.save.save();
    await this.hello(to);
  }

  /** 旅のおわりのあと。翌朝のローマの庭へ帰る */
  async epilogue(lines: string[]): Promise<void> {
    const { app, d } = this, t = d.trips[d.city];
    if (t) t.flags.ticket = 1;
    if (this.abroad) d.flags[`piece_${this.trip.city.friend}`] = 1;
    d.city = 'roma';
    d.step = 'final';
    delete d.flags.outcome;
    d.place = null;
    app.save.save();
    await this.dawn(lines);
  }
  /** 終わったはずの朝。申し込みに答えるまで見ていなければ、続きからは、いつもここから */
  private async dawn(lines: readonly string[] = []): Promise<void> {
    const { d, finale } = this;
    await this.must(() => finale.raise(lines));
    const yes = await finale.dawn();
    d.place = { ...FIRST.frank };
    if (yes) await finale.accept();
    await this.go(() => this.walk());
  }
  /** 「またあとで」のあと、庭の兄に話しかけた */
  private async answer(): Promise<void> {
    if (!(await this.finale.ask())) return;
    const { frank } = this.app.stage;
    this.d.place = { x: frank.root.position.x, z: frank.root.position.z, yaw: frank.yaw };
    await this.finale.accept();
    await this.go(() => this.walk());
  }

  /** つぎの街へ。その街が入っていない版（1つの街だけの見本）では、ここまでの札 */
  async station(): Promise<void> {
    const { app, d } = this, to = nextStop(d.city);
    if (this.arriving || this.turning) return;
    // 旅を終えたあとと、線路の終わりの街では、行き先を手帳の地図で選ぶ
    if (!to || secondLap(d)) return this.notebook();
    if (CITY.has(to.id)) return this.ride(to.id);
    this.arriving = true;
    if (d.step === 'after') d.step = 'done';
    app.save.save();
    app.audio.sfx('train_whistle');
    await wait(500);
    app.audio.jingle('chapter');
    await new Promise<void>((resolve) => {
      const close = () => void leave(el, 240).then(resolve);
      const el = h(
        'div',
        { class: 'endcard', data: fresh(), role: 'dialog', 'aria-label': '見本はここまで' },
        h(
          'div',
          { class: 'card' },
          h('div', { class: 'tick' }, h('div', null, h('small', null, 'つぎの停車駅'), h('b', null, to?.name ?? '')), h('div', null, h('small', null, `${to?.no}マスめ`), h('b', null, NOTE_OF[(to?.no ?? 1) - 1]))),
          h('h2', null, '見本は、ここまで'),
          h('p', null, 'この見本に入っているのは、この街だけです。旅の続きは、本編の「フランクチェス」で。'),
          note('この街では、このまま何度でも遊べます。'),
          button('街にもどる', { class: 'orange', onTap: close }),
          button('タイトルへ', { class: 'paper', onTap: () => { close(); void this.go(() => this.title()); } }),
        ),
      );
      app.ui.append(el);
    });
    this.arriving = false;
  }
  private arriving = false;

  /** 計測や試験から使う */
  readonly debug = { THREE, wait };
}
