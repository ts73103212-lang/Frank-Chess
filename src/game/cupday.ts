// リフティングの大会の流れ。招待状 → 組み合わせ表 → 試合 → 結果 → … → 世界一。決まりは cup.ts、画面は ui/cup.ts。
// 1試合ごとに保存する。試合のとちゅうで閉じたり、やめたりしたら、その試合のはじめから（負けにはしない）。
import { CITY } from '../cities';
import { FRIENDS } from '../data/friends';
import { sweptLift } from '../data/stars';
import { cupCard, crownCard, inviteCard } from '../ui/cup';
import { button, fresh, h, leave } from '../ui/dom';
import { phrase } from '../ui/phrase';
import { faceUrl, preloadFaces } from '../ui/talk';
import type { App } from './app';
import { beaten, captainOf, champion, closeCup, CUP_NAME, drawCup, lentBy, ME, nextMatch, ROUNDS, rulesOf, settle } from './cup';
import { Gallery } from './gallery';
import { LiftMode, type LiftEnd, type LiftStart } from './lift';
import { SceneMode } from './scene';

/** 大会が、物語（story.ts）から借りる物 */
export interface CupHost {
  must(f: () => Promise<void> | void): Promise<void>;
  title(who?: string): Promise<void>;
  tune(offset: number): HTMLElement;
}
type Match = NonNullable<ReturnType<typeof nextMatch>>;
/** 試合の曲。1戦に1曲（tools/audio/fcaudio/cities/cup.py） */
const song = (m: Match): string => `cup_${m.round + 1}`;

export class CupDay {
  constructor(
    private app: App,
    private host: CupHost,
  ) {}
  private get d() {
    return this.app.save.data;
  }
  /** 招待状を受けとったか */
  get open(): boolean {
    return !!this.d.flags.cup;
  }

  /** 8匹ぜんぶに、本気のリフティングで勝っていれば、一度だけ招待状が届く。すぐ出場するなら true */
  async invite(): Promise<boolean> {
    const { app, d } = this;
    if (this.open || !sweptLift(d)) return false;
    preloadFaces(Object.keys(FRIENDS));
    const yes = await inviteCard(app.ui, d.settings.calm, (n) => (n === 'dove' ? app.audio.sfx('pigeons') : app.audio.jingle('ticket')));
    d.flags.cup = 1;
    app.save.save();
    return yes;
  }

  /** 組み合わせ表から、つぎの試合へ。会場と相手は、表を見ている間に用意する */
  async enter(start?: LiftStart): Promise<void> {
    const { app, d } = this, c = (d.cup ??= drawCup()), m = nextMatch(c)!;
    app.save.save();
    preloadFaces([c.first, ...c.seats]);
    const card = cupCard(app.ui, c, d.settings.calm), news = c.scores.length > 0;
    app.audio.sfx(news ? 'radio_goal' : 'ui_open');
    await this.host.must(async () => {
      app.setMode(() => new SceneMode());
      const ready = this.prepare(m);
      ready.catch(() => undefined); // しくじりは、「試合へ」を押したあとで知らせる
      if ((await card.choice) === 'quit') {
        await ready.catch(() => undefined);
        await this.host.title(m.foe);
      } else {
        // 勝った相手が貸してくれた技から、1つえらぶ。その間に、会場へ移る
        if (beaten(c).length) {
          const by = await card.pick(beaten(c), lentBy(c));
          if (by) c.trick = by;
          else delete c.trick;
          app.save.save();
        }
        await ready;
        await this.kickOff(m, start);
      }
      await app.settle();
      await card.close();
    });
  }
  private async prepare(m: Match): Promise<void> {
    const { stage, audio } = this.app, city = CITY.get(m.ground);
    if (city?.audio) void audio.town(m.ground);
    void audio.town('cup');
    audio.prime(song(m));
    await stage.go(m.ground, city?.lift.area ?? 'garden', 'here');
    for (const id of Object.keys(FRIENDS)) if (id !== m.foe) stage.dismiss(id);
    await stage.bring(m.foe);
  }
  private async kickOff(m: Match, start?: LiftStart): Promise<void> {
    const r = ROUNDS[m.round], c = this.d.cup!, captain = captainOf(c), friends = beaten(c), cats = await Gallery.cats(), log = import.meta.env.VITE_START === 'cup' ? new (await import('./cuplog')).CupLog(this.app, m, lentBy(c)) : null;
    this.app.setMode(() => new LiftMode(this.app, {
      level: 'ex',
      rival: m.foe,
      field: CITY.get(m.ground)?.lift,
      rules: rulesOf(m.round, m.foe),
      start,
      lent: lentBy(c),
      // 80回からの声援は、団長のほかの子から
      gallery: { bgm: song(m), cheers: [...friends.filter((x) => x !== captain), ...friends.filter((x) => x === captain)], captain, cats },
      words: { open: [r.name, `${r.target}点先取。相手は${FRIENDS[m.foe].name}`], quit: 'この試合は、はじめからになります。大会は、つぎに開いたときに続けられます。' },
      watch: log ?? undefined,
      onEnd: (x) => {
        void log?.keep(x);
        void this.ended(x, m);
      },
      onQuit: () => void this.host.must(() => this.host.title(m.foe)),
    }));
  }

  private async ended(r: LiftEnd, m: Match): Promise<void> {
    const { app, d } = this, c = d.cup!, retry = !r.win && !c.again;
    c.best = Math.max(c.best, r.rally);
    d.cups.rally = Math.max(d.cups.rally, r.rally);
    // 「もう一本」は、選ぶ前に閉じても、使ったことになる
    if (retry) c.again = true;
    else settle(c, r.win, [r.me, r.foe]);
    app.save.save();
    const last = r.win && m.round === ROUNDS.length - 1;
    const again = last ? false : await this.result(r, m, retry);
    if (again) return this.host.must(() => this.kickOff(m));
    if (retry) {
      settle(c, false, [r.me, r.foe]);
      app.save.save();
    }
    if (champion(c)) return this.crown(m.foe);
    return this.enter();
  }

  /** 試合の結果の札。負けても、1回の大会に1度だけ「もう一本」。選べば true */
  private result(r: LiftEnd, m: Match, retry: boolean): Promise<boolean> {
    const { app } = this, { name } = FRIENDS[m.foe], n = (v: number, s: string) => h('div', null, h('b', null, v), s);
    return new Promise((resolve) => {
      const done = (v: boolean) => {
        void leave(card, 200);
        resolve(v);
      };
      const card = h('div', { class: 'result', data: fresh() }, h('div', { class: 'card' },
        h('div', { class: 'top' }, h('img', { src: faceUrl(ME, r.win ? 'win' : 'loss'), alt: '' }), h('div', null, h('h2', null, r.win ? `${ROUNDS[m.round].name}、突破！` : `${name}の勝ち`), h('p', null, `${CUP_NAME}・${r.me} - ${r.foe}`))),
        h('div', { class: 'nums' }, n(r.rally, '最長ラリー'), n(r.perfect, 'PERFECT'), n(r.specials, '得意技')),
        r.offset === null ? null : this.host.tune(r.offset),
        retry ? h('p', { class: 'odds' }, phrase('この大会で1度だけ、同じ試合をやり直せます。')) : null,
        retry ? h('div', { class: 'two' }, button('ここまでにする', { class: 'paper', id: 'cup-give', onTap: () => done(false) }), button('もう一本！', { class: 'orange', icon: 'ball', id: 'cup-retry', onTap: () => done(true) }))
          : button(r.win ? '組み合わせを見る' : '世界一は、だれに？', { class: 'orange', id: 'result-next', onTap: () => done(false) })));
      app.ui.append(card);
    });
  }

  /** 大会のおわり。歴代に書きのこし、はじめての優勝なら、金のボール */
  async crown(foe = ME): Promise<void> {
    const { app, d } = this, c = d.cup!, me = champion(c) === ME;
    closeCup(d);
    const gift = me && d.cups.won === 1;
    if (gift) {
      d.cosmetics.ball = 'gold';
      app.applySettings();
    }
    app.save.save();
    app.audio.jingle(me ? 'gate' : 'chapter');
    if ((await crownCard(app.ui, c, d, gift)) === 'again') return this.enter();
    await this.host.must(() => this.host.title(foe));
  }
}
