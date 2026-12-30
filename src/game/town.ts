// 広いローマでの用事。兄の書き置きの盤、ねことの対局、城の門、上のテラス、ぬけ道。
// どこまで進んだかは記録（step と flags）だけで決まるので、いつ閉じても続きから始められる。
import * as THREE from 'three';
import type { OpponentId, SavedGame, StoryStep } from '../core/save';
import { ROME_PLACES } from '../data/places';
import { PUZZLES, puzzleLesson } from '../data/puzzles';
import { INSPECT } from '../data/rome';
import {
  ADRIANO_CHATS, ADRIANO_DARE, ADRIANO_LATER, ADRIANO_NEED, ADRIANO_STATUE, ADRIANO_WAKE, CAT_AFTER, CAT_BOARD, CAT_HELLO, CAT_KEPT, CLIMB, GATE_AFTER, GATE_GOAL, GATE_LOOK, GATE_OPEN,
  PAW_TOAST, STOPS, TERRACE_FIRST, TITO_CHATS, TITO_WAIT, type StopId,
} from '../data/town';
import { LessonMode } from '../match/lesson';
import type { MatchEnd } from '../match/match';
import { wait } from '../ui/dom';
import type { Line } from '../ui/talk';
import { shot } from '../world/camera';
import type { P2 } from '../world/nav';
import { CATS, type CatName } from '../world/props';
import type { AreaName } from '../world/townmap';
import type { App } from './app';
import { SceneMode } from './scene';
import { WalkMode, type Errand, type WalkOptions } from './walk';

export type At = P2 & { yaw: number };
export type Plan = Pick<WalkOptions, 'goal' | 'lead' | 'errands' | 'brother' | 'onDaniele' | 'onStation'>;

/** 物語の側に頼むこと */
export interface TownHost {
  /** 白い幕をはさんで場面を替える。ほかの幕が上がるまで待つ。替えられたら true */
  go(f: () => Promise<void> | void): Promise<boolean>;
  walk(): Promise<void>;
  plan(): Plan;
  match(g: SavedGame, resumed: boolean): Promise<void>;
  storyGame(foe: OpponentId): SavedGame;
}

/** しるしの番号 */
const AT = Object.fromEntries(STOPS.map((s, i) => [s.id, i])) as Record<StopId, number>;
/** 門をおりた所と、ぬけ道の両はしに立つ所 */
const GATE_FRONT: At = { x: -10.3, z: -50.2, yaw: 0.3 };
const PASSAGE: Record<'garden' | 'castle', At> = { garden: { x: -6.7, z: -1.3, yaw: 1.5 }, castle: { x: -21.2, z: -47.9, yaw: 1.5 } };
/** 街の中の話が始まっているか。兄が城へ向かうまでは、盤もねこも、ただの景色 */
const begun = (s: StoryStep): boolean => s !== 'opening' && s !== 'meet' && s !== 'lesson';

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

  /** しるしを集めているところか。街が広がる前に最後まで遊んだ記録でも、門が開くまでは集められる */
  get seeking(): boolean {
    return this.d.step === 'town' || (this.d.step === 'done' && !this.d.flags.gate);
  }
  /** 次にねらうしるし。五つそろったら、門番のところ */
  private get next(): number {
    const i = STOPS.findIndex((_, k) => !this.app.props.has(k));
    return i < 0 ? AT.gate : i;
  }
  get goal(): string {
    return this.app.props.count === STOPS.length ? GATE_GOAL : STOPS[this.next].goal;
  }
  get lead(): P2 & { area: AreaName } {
    return this.stand(this.next);
  }
  /** 城の上へ行く入り口 */
  readonly gateway = { x: -12, z: -51.4, area: 'castle' as AreaName };

  /** 用事の立ち位置。机の盤はそのそば、床の盤は手前のふち */
  private stand(i: number): P2 & { area: AreaName } {
    const v = this.app.stage.venue(STOPS[i].venue);
    return { x: v.x, z: v.kind === 'floor' ? v.z + 4.6 * v.sq : v.z, area: v.area };
  }

  errands(): Errand[] {
    const { app, d } = this, { stage, props } = app, { rome } = stage;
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
      { id: 'gate-up', ...this.gateway, r: 1.5, h: 2, label: 'のぼる', icon: 'paw', goal: d.step === 'match', when: () => !!d.flags.gate, run: () => this.climb() },
      { id: 'gate-look', ...this.gateway, r: 1.7, h: 2, label: '見上げる', icon: 'eye', quiet: true, when: () => !d.flags.gate, run: () => this.walking.speak(GATE_LOOK(props.count)) },
    );
    if (rome.hasPoint('stairs')) {
      const p = rome.point('stairs');
      list.push({ id: 'stairs', area: 'terrace', x: p.x, z: p.z, r: 1.3, h: 1.4, label: 'おりる', icon: 'paw', run: () => this.pass('castle', GATE_FRONT).then(() => undefined) });
    }
    if (rome.hasPoint('shortcut')) {
      const p = rome.point('shortcut'), at = { id: 'passetto', area: 'castle' as AreaName, x: p.x, z: p.z, r: 1.3, h: 1.7, quiet: true };
      const slip = (to: 'garden' | 'castle') => () => {
        app.audio.sfx('stone', { gain: 0.45 });
        return this.pass(to, PASSAGE[to]).then(() => undefined);
      };
      // 兄との一局がすむと、かんぬきが外れる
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
      await this.host.go(() => {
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
    const play = () => this.host.go(() => this.host.match(this.host.storyGame(id), false)).then(() => undefined);
    const board = d.exp === 'skilled' || d.tally[id] ? [] : CAT_BOARD[id];
    return this.walking.engage(stage.actor(id), async () => {
      if (d.game?.opponent === id) {
        const y = await app.talk.choose(CAT_KEPT[id], [{ label: '続きをする', value: true }, { label: 'またあとで', value: false }]);
        await app.talk.close();
        if (y) await this.host.go(() => this.host.match(d.game!, true));
        return;
      }
      if (id === 'tito') {
        if (!props.has(AT.arena) && !d.flags.tito) return app.converse(TITO_WAIT);
        if (!d.flags.tito) {
          await app.converse([...s.before, ...board]);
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
      if (id === 'adriano' && !d.flags.gate) {
        const rest = props.count - (props.has(i) ? 1 : 0);
        if (props.count === STOPS.length) return this.openGate();
        if (!props.has(i)) {
          if (rest === STOPS.length - 1) {
            if (!d.flags.seen_gate) {
              await app.converse([...s.before, ...board]);
              d.flags.seen_gate = 1;
              return play();
            }
          } else {
            await app.converse(ADRIANO_NEED(rest), { close: false });
            if (d.exp === 'new') return app.converse(ADRIANO_LATER);
            const y = await app.talk.choose(ADRIANO_DARE, [{ label: '勝負をいどむ', value: true }, { label: '足あとを集めてくる', value: false }]);
            if (!y) return app.talk.close();
            await app.converse(board);
            return play();
          }
        }
      }
      const c = await app.talk.choose(CAT_HELLO[id], [{ label: '一局やろう', value: 'match' as const }, { label: 'おしゃべりする', value: 'chat' as const }, { label: 'またあとで', value: 'bye' as const }]);
      if (c === 'chat') {
        const l = id === 'tito' ? TITO_CHATS : ADRIANO_CHATS, n = d.flags[`chat_${id}`] ?? 0;
        d.flags[`chat_${id}`] = n + 1;
        return app.converse(l[n % l.length]);
      }
      await app.talk.close();
      if (c === 'match') await play();
    }, this.beside(id) ?? undefined);
  }

  /** ねことの物語の一局が決着したあと。勝てばしるし。三局がんばっても、しるし */
  async afterCat(id: CatName, result: MatchEnd['result']): Promise<void> {
    const { app, d } = this, i = AT[id === 'tito' ? 'tito' : 'gate'], had = app.props.has(i), t = d.tally[id] ?? { win: 0, loss: 0, draw: 0 };
    const got = !had && (result === 'win' || t.win > 0 || t.win + t.loss + t.draw >= 3);
    await this.host.go(async () => {
      await app.stage.travel(app.stage.venue(CATS[id].venue).area);
      d.place = this.beside(id) ?? d.place;
      await this.host.walk();
      this.walking.hold();
    });
    await this.walking.engage(app.stage.actor(id), async () => {
      const say = CAT_AFTER[id];
      if (result === 'win') await app.converse(had && id === 'tito' ? say.win.slice(0, 2) : say.win, { close: !got });
      else await app.converse(got ? say.give : say[result], { close: !got });
      // 決着の印と、もらったしるしは、同時に書く。途中で閉じても、二重にも、なくなりもしない
      delete d.flags.outcome;
      if (!got) return void app.save.save();
      const dare = id === 'adriano' && result === 'win';
      this.mark(...(dare ? STOPS.map((_, k) => k) : [i]));
      app.jingle('paw');
      await wait(350);
      await app.converse(STOPS[i].after);
      if (id === 'adriano' && !d.flags.gate && app.props.count === STOPS.length) await this.openGate();
    });
    this.onward(got && !d.flags.gate);
  }

  // ---------------------------------------------------------------- 門と、その上

  private async openGate(): Promise<void> {
    const { app, d } = this, { stage, props } = app, back = app.talkShot(stage.frank.root.position, stage.actor('adriano')?.root.position ?? stage.frank.root.position, 1.25);
    await app.converse(GATE_OPEN);
    stage.rig.to((portrait) => shot(-11.4, 2.1, portrait ? -42.6 : -44.2, -12, 2.2, -51.2, portrait ? 46 : 38), 1.3);
    await wait(1500);
    app.jingle('gate');
    await props.openGate();
    d.flags.gate = 1;
    if (d.step === 'town') d.step = 'match';
    app.save.save();
    props.read();
    await wait(700);
    stage.rig.to(back, 1);
    await app.converse(GATE_AFTER);
  }

  private async climb(): Promise<void> {
    const { app, d } = this, { rome } = app.stage, first = !d.flags.top, p = rome.hasPoint('arrive') ? rome.point('arrive') : new THREE.Vector3(0.6, 0, -195.6);
    if (!(await this.pass('terrace', { x: p.x, z: p.z, yaw: Math.PI }, first ? CLIMB : [])) || !first) return;
    d.flags.top = 1;
    app.save.save();
    await this.walking.speak(TERRACE_FIRST);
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
