// 広いローマでの用事。兄の書き置きの盤、ねことの対局、城の門、上のテラス、ぬけ道。
// どこまで進んだかは記録（step と flags）だけで決まるので、いつ閉じても続きから始められる。
import * as THREE from 'three';
import type { OpponentId, SavedGame, StoryStep } from '../core/save';
import { BROTHER_AT, ROME_PLACES } from '../data/places';
import { ADRIANO_HUSH, GATE_START, TITO_HUSH } from '../data/finale';
import { PUZZLES, puzzleLesson } from '../data/puzzles';
import { INSPECT } from '../data/rome';
import type { Odds } from '../data/storyGames';
import {
  ADRIANO_AGAIN, ADRIANO_CHATS, ADRIANO_DARE, ADRIANO_LATER, ADRIANO_NEED, ADRIANO_STATUE, ADRIANO_WAKE, CAT_AFTER, CAT_BOARD, CAT_HELLO, CAT_KEPT, CAT_ODDS, CLIMB, GATE_AFTER, GATE_GOAL, GATE_LIT, GATE_LOOK,
  ODDS, PAW_TOAST, STOPS, TERRACE_FIRST, TITO_CHATS, TITO_WAIT, type StopId,
} from '../data/town';
import { LessonMode } from '../match/lesson';
import type { MatchEnd } from '../match/match';
import { wait } from '../ui/dom';
import type { Line } from '../ui/talk';
import type { Jump } from '../ui/streetmap';
import { shot, type ShotFn } from '../world/camera';
import type { P2 } from '../world/nav';
import { CATS, type CatName } from '../world/props';
import type { AreaName } from '../world/townmap';
import type { App } from './app';
import { setKeys } from './keys';
import { SceneMode } from './scene';
import { WalkMode, type Errand, type WalkOptions } from './walk';

export type At = P2 & { yaw: number };
export type Plan = Pick<WalkOptions, 'goal' | 'lead' | 'errands' | 'brother' | 'onDaniele' | 'onStation' | 'jumps'>;

/** 物語の側に頼むこと */
export interface TownHost {
  /** 白い幕をはさんで場面を替える。ほかの幕が上がるまで待つ。替えられたら true */
  go(f: () => Promise<void> | void): Promise<boolean>;
  /** 同じ。読みこめなければ、押してもらってから、もう一度 */
  must(f: () => Promise<void> | void): Promise<void>;
  walk(): Promise<void>;
  plan(): Plan;
  match(g: SavedGame, resumed: boolean): Promise<void>;
  storyGame(foe: OpponentId, odds?: Odds): SavedGame;
  /** ほかの相手との指しかけがあれば、消してよいかをたずねる。始めてよければ true */
  clear(foe: OpponentId): Promise<boolean>;
}

/** しるしの番号 */
const AT = Object.fromEntries(STOPS.map((s, i) => [s.id, i])) as Record<StopId, number>;
/** 城の門を、正面から見上げる構図 */
// 右ななめ前から見る。まん前だと、盤のむこうに座る門番のねこが、くぼみに重なる
export const TO_GATE: ShotFn = (portrait) => (portrait ? shot(-8.9, 2.7, -43.0, -11.85, 1.95, -51.2, 45) : shot(-9.3, 2.5, -44.4, -12, 2.1, -51.2, 38));
/** 門をおりた所と、ぬけ道の両はしに立つ所 */
const GATE_FRONT: At = { x: -10.3, z: -50.2, yaw: 0.3 };
/** 城の上の、兄の話しかけられる所 */
const NEAR_HIM: At = { x: -0.6, z: -203.7, yaw: 3.5 };
const PASSAGE: Record<'garden' | 'castle', At> = { garden: { x: -6.7, z: -1.3, yaw: 1.5 }, castle: { x: -21.2, z: -47.9, yaw: 1.5 } };
/** 街の中の話が始まっているか。兄が城へ向かうまでは、盤もねこも、ただの景色 */
const begun = (s: StoryStep): boolean => s !== 'opening' && s !== 'meet' && s !== 'lesson' && s !== 'ball';

export class Town {
  constructor(
    private app: App,
    private host: TownHost,
  ) {}
  private get d() {
    return this.app.save.data;
  }
  private get walking(): WalkMode {
    return this.app.mode as WalkMode;
  }

  /** しるしを集めているところか。街が広がる前に最後まで遊んだ記録でも、五つそろうまでは集められる */
  get seeking(): boolean {
    return this.d.step === 'town' || (this.d.step === 'done' && this.app.props.count < STOPS.length);
  }
  /** 次にねらうしるし。五つそろったら -1 */
  private get next(): number {
    return STOPS.findIndex((_, k) => !this.app.props.has(k));
  }
  get goal(): string {
    return this.next < 0 ? GATE_GOAL : STOPS[this.next].goal;
  }
  get lead(): P2 & { area: AreaName } {
    return this.next < 0 ? { x: BROTHER_AT.gate.x, z: BROTHER_AT.gate.z, area: 'castle' } : this.stand(this.next);
  }
  /** 城の上へ行く入り口 */
  readonly gateway = { x: -12, z: -51.4, area: 'castle' as AreaName };

  /** 用事の立ち位置。机の盤はそのそば、床の盤は手前のふち */
  private stand(i: number): P2 & { area: AreaName } {
    const v = this.app.stage.venue(STOPS[i].venue);
    return { x: v.x, z: v.kind === 'floor' ? v.z + 4.6 * v.sq : v.z, area: v.area };
  }

  errands(): Errand[] {
    const { app, d } = this, { stage, props } = app, { world } = stage;
    if (!begun(d.step)) return [];
    const next = this.seeking ? this.next : -1;
    const list = STOPS.map((s, i): Errand => {
      const v = stage.venue(s.venue), at = { id: `stop-${s.id}`, ...this.stand(i), goal: i === next, face: v };
      if (s.foe) {
        const stone = s.foe === 'adriano' && !d.flags.adriano, big = s.foe === 'adriano';
        return { ...at, r: big ? 2.25 : 2.1, h: 1.5, label: stone ? '見る' : '話す', icon: stone ? 'eye' : 'talk', top: new THREE.Vector3(v.x, big ? 1.85 : 1.6, v.z - 1.06), run: () => this.cat(s.foe as CatName) };
      }
      const done = props.has(i), floor = v.kind === 'floor';
      return { ...at, r: floor ? 3.4 * v.sq + 0.5 : 1.85, h: 1.3, label: done ? 'もう一度解く' : '考える', icon: 'pawn', quiet: done, top: new THREE.Vector3(v.x, floor ? 1.9 : 1.25, v.z), run: () => this.note(i) };
    });
    list.push(
      { id: 'gate-up', ...this.gateway, r: 1.5, h: 2, label: 'のぼる', icon: 'paw', goal: d.step === 'final', when: () => !!d.flags.gate, run: () => this.climb() },
      { id: 'gate-set', ...this.gateway, r: 1.7, h: 2, label: '駒をはめる', icon: 'pawn', goal: true, when: () => d.step === 'final' && !d.flags.gate, run: () => this.openGate() },
      { id: 'gate-look', ...this.gateway, r: 1.7, h: 2.8, label: '見上げる', icon: 'eye', when: () => d.step !== 'final' && !d.flags.gate, run: () => this.walking.speak(GATE_LOOK(props.count)) },
    );
    if (world.hasPoint('stairs')) {
      const p = world.point('stairs');
      list.push({ id: 'stairs', area: 'terrace', x: p.x, z: p.z, r: 1.3, h: 1.4, label: 'おりる', icon: 'paw', run: () => this.pass('castle', GATE_FRONT).then(() => undefined) });
    }
    if (world.hasPoint('shortcut')) {
      const p = world.point('shortcut'), at = { id: 'passetto', area: 'castle' as AreaName, x: p.x, z: p.z, r: 1.3, h: 1.7, quiet: true };
      const slip = (to: 'garden' | 'castle') => () => {
        app.audio.sfx('stone', { gain: 0.45 });
        return this.pass(to, PASSAGE[to]).then(() => undefined);
      };
      // 兄と通ったあとは、かんぬきが外れている
      if (d.flags.ticket) {
        list.push({ ...at, label: '庭へもどる', icon: 'paw', run: slip('garden') });
        list.push({ id: 'house', area: 'garden', ...ROME_PLACES.house, label: 'お城へ', icon: 'paw', quiet: true, run: slip('castle') });
      } else
        list.push({
          ...at, label: '調べる', icon: 'search', run: async () => {
            const m = this.walking;
            await m.speak(INSPECT.passetto);
            m.found('passetto');
          },
        });
    }
    return list;
  }

  // ---------------------------------------------------------------- しるし

  private mark(...l: number[]): void {
    for (const i of l) this.d.flags.marks = (this.d.flags.marks ?? 0) | (1 << i);
    this.app.save.save();
    this.app.props.read();
  }
  /** 用事がすんだ。歩きながら次の行き先へ */
  private onward(got: boolean): void {
    this.walking.renew(this.host.plan());
    if (got) this.app.toast(PAW_TOAST(this.app.props.count), { gold: true, sec: 3.2 });
  }

  // ---------------------------------------------------------------- 兄の書き置き

  private note(i: number): Promise<void> {
    const { app, d } = this, s = STOPS[i], p = PUZZLES.find((x) => x.id === s.puzzle)!, key = `seen_${s.id}`, had = app.props.has(i);
    return this.walking.engage(null, async () => {
      if (!had && !d.flags[key]) {
        await app.converse(s.before);
        d.flags[key] = 1;
      }
      await this.host.go(async () => {
        await app.pieces();
        void app.setMode(() => new LessonMode(app, {
          lessons: [puzzleLesson(p)],
          note: s.venue,
          skipLabel: had ? 'やめる' : 'あとで',
          onDone: (ok) => void this.solved(i, ok && !had),
        })).begin();
      });
    });
  }
  private async solved(i: number, got: boolean): Promise<void> {
    const { app } = this, s = STOPS[i];
    if (got) this.mark(i);
    await this.host.go(async () => {
      await this.host.walk();
      if (got) this.walking.hold();
    });
    if (!got) return;
    app.jingle('paw');
    await this.walking.speak(i === AT.arena ? this.onTito(s.after) : s.after);
    this.onward(true);
  }
  /** ティトがしゃべる間だけ、柱の上を映す */
  private onTito(l: Line[]): Line[] {
    const { stage } = this.app, v = stage.venue('tito'), up = () => (portrait: boolean) => shot(v.x + 0.7, 1.5, v.z + (portrait ? 2.7 : 2.3), v.x, 0.95, v.z - 1, portrait ? 42 : 36);
    let on = false;
    return l.map((x) => ({
      ...x,
      act: () => {
        const want = x.who === 'tito';
        if (want !== on) stage.rig.to(want ? up() : stage.follow.fn, want ? 0.9 : 0.8);
        on = want;
      },
    }));
  }

  // ---------------------------------------------------------------- ねこ

  /** ねこと話すときに立つ所。机のわきの、近いほう。ふさがっていれば、いまいる所から */
  private beside(id: CatName): At | null {
    const { stage } = this.app, v = stage.venue(CATS[id].venue), p = stage.frank.root.position, k = id === 'adriano' ? 1.45 : 1.25, z = v.z - 0.74;
    const free = [v.x - k, v.x + k].filter((x) => {
      const n = stage.nav.nearest(x, z);
      return n && Math.hypot(n.x - x, n.z - z) < 0.25;
    });
    if (!free.length) return null;
    const x = free.sort((a, b) => Math.hypot(a - p.x, z - p.z) - Math.hypot(b - p.x, z - p.z))[0];
    return { x, z, yaw: Math.atan2(v.x - x, v.z - 1.06 - z) };
  }

  private cat(id: CatName): Promise<void> {
    const { app, d } = this, { props, stage } = app, i = AT[id === 'tito' ? 'tito' : 'gate'], s = STOPS[i];
    const play = async () => {
      if (!(await this.host.clear(id))) return app.talk.close();
      // 慣れている子には、ふつうの盤から順に
      const l: Odds[] = d.exp === 'skilled' ? ['none', 'rook', 'queen', 'few'] : ['few', 'queen', 'rook', 'none'];
      const odds = await app.talk.choose(CAT_ODDS[id], l.map((k) => ({ ...ODDS[k], value: k })));
      if (odds === 'few' && !d.flags[`few_${id}`]) {
        await app.converse(CAT_BOARD[id]);
        d.flags[`few_${id}`] = 1;
      } else await app.talk.close();
      await this.host.go(() => this.host.match(this.host.storyGame(id, odds), false));
    };
    return this.walking.engage(stage.actor(id), async () => {
      if (d.game?.opponent === id) {
        const y = await app.talk.choose(CAT_KEPT[id], [{ label: '続きをする', value: true }, { label: 'またあとで', value: false }]);
        await app.talk.close();
        if (y) await this.host.go(() => this.host.match(d.game!, true));
        return;
      }
      // 旅を終えた朝の町では、ねこたちも、勝負の話をしない
      if (d.step === 'final' && (id === 'tito' || !d.flags.gate)) return app.converse(id === 'tito' ? TITO_HUSH : ADRIANO_HUSH);
      if (id === 'tito') {
        if (!props.has(AT.arena) && !d.flags.tito) return app.converse(TITO_WAIT);
        if (!d.flags.tito) {
          await app.converse(s.before, { close: false });
          d.flags.tito = 1;
          app.save.save();
          return play();
        }
      } else if (!d.flags.adriano) {
        await app.converse([ADRIANO_STATUE], { close: false });
        d.flags.adriano = 1;
        app.save.save();
        props.read(); // 目をあける
        app.audio.sfx('meow', { index: 2 }); // 年寄りの、低い声
        await app.converse(ADRIANO_WAKE, { close: false });
      }
      if (id === 'adriano' && !props.has(i)) {
        if (props.count === STOPS.length - 1) {
          if (!d.flags.seen_gate) {
            await app.converse(s.before, { close: false });
            d.flags.seen_gate = 1;
            return play();
          }
        } else {
          await app.converse(ADRIANO_NEED(props.count), { close: false });
          if (d.exp === 'new') return app.converse(ADRIANO_LATER);
          const y = await app.talk.choose(ADRIANO_DARE, [{ label: '勝負をいどむ', value: true }, { label: '足あとを集めてくる', value: false }]);
          return y ? play() : app.talk.close();
        }
      }
      const c = await app.talk.choose(CAT_HELLO[id], [{ label: '一局やろう', value: 'match' as const }, { label: 'おしゃべりする', value: 'chat' as const }, { label: 'またあとで', value: 'bye' as const }]);
      if (c === 'chat') {
        const l = id === 'tito' ? TITO_CHATS : d.flags.gate ? [ADRIANO_CHATS[0], ADRIANO_AGAIN] : ADRIANO_CHATS, n = d.flags[`chat_${id}`] ?? 0;
        d.flags[`chat_${id}`] = n + 1;
        return app.converse(l[n % l.length]);
      }
      if (c === 'match') return play();
      await app.talk.close();
    }, this.beside(id) ?? undefined);
  }

  /** ねことの物語の一局が決着したあと。勝てばしるし。三局がんばっても、しるし。門番に勝てば、足りない分もまとめてもらえる */
  async afterCat(id: CatName, result: MatchEnd['result']): Promise<void> {
    const { app, d } = this, { props } = app, i = AT[id === 'tito' ? 'tito' : 'gate'], had = props.has(i), { flags } = d;
    const all = id === 'adriano' && result === 'win', got = (all && props.count < STOPS.length) || (!had && (result === 'win' || !!flags[`beat_${id}`] || (flags[`tries_${id}`] ?? 0) >= 3));
    await this.host.must(async () => {
      await app.stage.go('roma', (t) => t.venues[CATS[id].venue].area);
      d.place = this.beside(id) ?? d.place;
      await this.host.walk();
      this.walking.hold();
    });
    await this.walking.engage(app.stage.actor(id), async () => {
      const say = CAT_AFTER[id];
      if (result === 'win') await app.converse(!got && id === 'tito' ? say.win.slice(0, 2) : say.win, { close: !got });
      else await app.converse(got ? say.give : say[result], { close: !got });
      // 決着の印と、もらったしるしは、同時に書く。途中で閉じても、二重にも、なくなりもしない
      delete d.flags.outcome;
      if (!got) return void app.save.save();
      this.mark(...(all ? STOPS.map((_, k) => k) : [i]));
      app.jingle('paw');
      await wait(350);
      await app.converse(STOPS[i].after);
      if (id === 'adriano' && props.count === STOPS.length) await this.gateLit();
    });
    this.onward(got);
  }

  // ---------------------------------------------------------------- 門と、その上

  /** 肉球が五つとも光る。それでも、門は開かない */
  private async gateLit(): Promise<void> {
    const { app } = this, { rig, frank } = app.stage, back = app.talkShot(frank.root.position, app.stage.actor('adriano')?.root.position ?? frank.root.position, 1.25);
    rig.to(TO_GATE, 1.3);
    await wait(1500);
    await app.converse(GATE_LIT);
    rig.to(back, 1);
  }

  /** 旅の終わり。七つの駒をはめると、門が地面へ沈む */
  private openGate(): Promise<void> {
    const { app, d } = this, { props } = app;
    return this.walking.engage(null, async () => {
      app.stage.rig.to(TO_GATE, 1.3);
      await app.converse(GATE_START);
      await setKeys(app);
      app.jingle('gate');
      await props.openGate();
      d.flags.gate = 1;
      app.save.save();
      props.read();
      await app.converse(GATE_AFTER);
      this.walking.renew(this.host.plan());
    });
  }

  private async climb(): Promise<void> {
    const { app, d } = this, { world } = app.stage, first = !d.flags.top, p = world.hasPoint('arrive') ? world.point('arrive') : new THREE.Vector3(0.6, 0, -195.6);
    if (!(await this.pass('terrace', { x: p.x, z: p.z, yaw: Math.PI }, first ? CLIMB : [])) || !first) return;
    d.flags.top = 1;
    app.save.save();
    await this.walking.speak(TERRACE_FIRST);
  }

  /** 兄とのさいごの一局を一度でも始めたら、大きな地図から、城の上へすぐに行ける */
  jumps(): Jump[] {
    return this.d.flags.met ? [{ id: 'top', who: 'daniele', label: '城の上へ', x: -12, z: -65, run: () => void this.pass('terrace', NEAR_HIM) }] : [];
  }

  /** 幕をはさんで、離れた場所へ移る。読みこめなければ、もとの場所に立っている */
  async pass(area: AreaName, at: At, lines: string[] = []): Promise<boolean> {
    const { app, d } = this;
    let ok = false;
    const ran = await this.host.go(async () => {
      app.setMode(() => new SceneMode()); // いまの場所は、ここで記録に残る
      const told = app.narrate(lines, { skip: false });
      try {
        await app.stage.travel(area);
        d.place = { ...at };
        ok = true;
      } finally {
        await told;
        await this.host.walk();
      }
    });
    return ran && ok;
  }
}
