// ローマのほかの街の進み方。街のファイル（types.ts の CityDef）に書いた用事を、順に案内し、記録し、切符と列車につなぐ。
// どこまで進んだかは trips の記録だけで決まるので、いつ閉じても続きから始められる。
import * as THREE from 'three';
import type { OpponentId, SavedGame, Trip } from '../core/save';
import { newTrip, secondLap, tired } from '../core/save';
import { FOES } from '../data/foes';
import { FRIENDS } from '../data/friends';
import { PUZZLES, puzzleLesson } from '../data/puzzles';
import type { Odds } from '../data/storyGames';
import { HOW_BALL, HOW_DUEL, SUMMER, type Summer } from '../data/summer';
import { ODDS } from '../data/town';
import type { App } from '../game/app';
import { SceneMode } from '../game/scene';
import { WalkMode, type Errand, type WalkOptions } from '../game/walk';
import { TARGET, type LiftLevel } from '../lifting/core';
import { LessonMode } from '../match/lesson';
import type { MatchEnd } from '../match/match';
import { fresh, h, button, leave, wait } from '../ui/dom';
import { type Line, NAMES, preloadFaces } from '../ui/talk';
import { shot } from '../world/camera';
import { inZone, islands, type AreaName, type TownMap } from '../world/townmap';
import type { P2 } from '../world/nav';
import type { PropsSetting } from '../world/props';
import { CITY, cityName, nextStop } from './index';
import type { CityCat, CityDef, Task, Where } from './types';

/** 歩きはじめてから、友だちとの一局の曲を取り寄せるまで(ミリ秒)。となりの場所の読みこみと、重ねない */
const SONG = 5000;
type At = P2 & { yaw: number };
type Got<K extends Task['kind']> = Extract<Task, { kind: K }>;

/** 物語の側に頼むこと */
export interface JourneyHost {
  go(f: () => Promise<void> | void): Promise<boolean>;
  must(f: () => Promise<void> | void): Promise<void>;
  match(g: SavedGame, resumed: boolean): Promise<void>;
  storyGame(foe: OpponentId, odds?: Odds): SavedGame;
  /** もうひとつの夏の、本気の一局 */
  earnestGame(foe: OpponentId): SavedGame;
  clear(foe: OpponentId): Promise<boolean>;
  lift(level: LiftLevel, from: 'walk' | 'title', foe: string): Promise<void>;
  /** もうひとつの夏の、本気のリフティング */
  earnestLift(foe: string): Promise<void>;
  openLift(foe: string): void;
  free(from: 'walk'): Promise<void>;
  /** 列車で、つぎの街へ。旅を終えたあとは、行き先を手帳の地図で選ぶ。その街が入っていない見本では、ここまでの札 */
  station(): Promise<void>;
  menu(): void;
  notebook(): void;
  /** 旅の終わり。翌朝のローマへ帰り、城の門が開く */
  epilogue(lines: string[]): Promise<void>;
}

/** 記録にある場所が、どの街角か */
const areaIn = (t: TownMap, p: P2 | null): AreaName | null => (p && (t.zones.find((q) => inZone(q, p.x, p.z)) ?? t.zones.find((q) => inZone(q, p.x, p.z, -0.05)))?.area) || null;

/** その用事の前に、すませておく用事ぜんぶ。needs を、もとまでたどる */
export function needed(tasks: readonly Task[], t: Task): Task[] {
  const got = new Set<string>(), walk = (x: Task): void => (x.needs ?? []).forEach((n) => {
    const p = tasks.find((q) => q.id === n);
    if (p && !got.has(n)) (got.add(n), walk(p));
  });
  walk(t);
  return tasks.filter((x) => got.has(x.id));
}
/** のこりの用事を、フランクのことばで。詰めチェスとねこを数え、どちらも無ければ、つぎの行き先を言う */
export function leftWords(left: readonly Task[]): string {
  const n = (k: Task['kind']) => left.filter((t) => t.kind === k).length, p = n('puzzle'), c = n('cat');
  const l = [p && `詰めチェスが${p}つ`, c && (c > 1 ? `ねことの一局が${c}回` : 'ねことの一局')].filter(Boolean);
  return l.length ? `のこりは、${l.join('と、\n')}だね。` : `さきに、\n「${left[0].goal}」だね。`;
}

/** 街の置き物。盤とねこと火 */
export function propsOf(app: App, c: CityDef): PropsSetting {
  const boards = new Map<string, PropsSetting['boards'][number]>();
  for (const t of c.tasks)
    if (t.kind === 'puzzle') boards.set(t.venue, { venue: t.venue, puzzle: t.puzzle, done: () => !!app.save.data.trips[c.id]?.done[t.id] });
  for (const f of c.foes) if (!boards.has(f.venue)) boards.set(f.venue, { venue: f.venue, puzzle: null, done: () => false });
  return {
    boards: [...boards.values()],
    cats: Object.fromEntries(c.cats.map((k) => [k.id, { venue: k.venue, y: FOES[k.id].seatY, r: FOES[k.id].seatY > 0 ? 0 : 0.42 }])),
    fires: c.life?.fires ?? [],
    strays: c.life?.strays ?? null,
    radio: c.radio,
  };
}

export class Journey {
  /** at は、街のしかけ（CityDef.parts）のためのもの。題名画面から友だちを呼ぶと、物語がいる街ではない街が舞台になる */
  constructor(
    readonly app: App,
    readonly host: JourneyHost,
    private readonly at?: string,
  ) {}
  get d() {
    return this.app.save.data;
  }
  private get id(): string {
    return this.at ?? this.d.city;
  }
  /** 物語がいる街。しかけにとっては、そのしかけがある街 */
  get city(): CityDef {
    return CITY.get(this.id)!;
  }
  get trip(): Trip {
    return (this.d.trips[this.id] ??= newTrip());
  }
  /** 街歩きの場面。用事の中で、しかけから使う */
  get walking(): WalkMode {
    return this.app.mode as WalkMode;
  }
  get friend(): string {
    return NAMES[this.city.friend];
  }
  has(id: string): boolean {
    return !!this.trip.done[id];
  }
  private ready(t: Task): boolean {
    return (t.needs ?? []).every((n) => this.has(n));
  }
  /** つぎの用事。ぜんぶすんだら null */
  get next(): Task | null {
    return this.city.tasks.find((t) => !this.has(t.id) && this.ready(t)) ?? null;
  }
  get count(): [number, number] {
    const l = this.city.tasks;
    return [l.filter((t) => this.has(t.id)).length, l.length];
  }

  // ---------------------------------------------------------------- 歩く

  /** 点の名前か [x, z] を、場所に */
  spot(at: Where): P2 | null {
    const { world } = this.app.stage;
    if (typeof at !== 'string') return { x: at[0], z: at[1] };
    const p = world.hasPoint(at) ? world.point(at) : null;
    return p && { x: p.x, z: p.z };
  }
  private get stand() {
    const l = this.city.stand;
    return [...l].reverse().find((s) => !s.after || this.has(s.after)) ?? l[0];
  }

  /** to は、立つ所。呼ばれた時に決めておく。読んでいる間に、自動の記録が trip.place を前の場所へ書きもどすことがある */
  async walk(to = this.trip.place): Promise<void> {
    const { app, city } = this, { stage } = app;
    if (city.audio) void app.audio.town(city.id);
    await stage.go(city.id, (t) => areaIn(t, to) ?? city.arrive.area);
    const p = to && areaIn(stage.world.town, to) ? to : city.arrive;
    // 幕の裏で、先に立たせる。前の場所に立ったままだと、まわりの用意も自動の記録も、前の場所のつもりで進む
    stage.frank.place(p.x, p.z, p.yaw);
    await stage.gather(city.friend);
    preloadFaces([city.friend]);
    app.setMode(() => new WalkMode(app, { ...this.plan(), at: { x: p.x, z: p.z, yaw: p.yaw }, city, touch: (q) => q.run?.(this) ?? true, onMenu: () => this.host.menu(), onNotebook: () => this.host.notebook() }));
    // 友だちとの一局の曲は1MBほどある。電波が弱くても幕といっしょに鳴るように、街に着いて落ちついたころ、先に取り寄せておく（開くのは、始まる時）
    const song = FOES[city.friend].bgm;
    if (city.audio && song) window.setTimeout(() => void app.audio.town(city.id).then(() => app.audio.prefetch(song, `${song}_hot`)), SONG);
  }

  /** 幕をはさんで移る。歩いてつながっていない場所（建物の中、塔の上）の、出入りに */
  moveTo(p: At): Promise<void> {
    return this.host.must(() => this.walk({ x: p.x, z: p.z, yaw: p.yaw }));
  }

  private plan(): Pick<WalkOptions, 'goal' | 'lead' | 'errands' | 'brother' | 'who' | 'onDaniele'> {
    const { city, next, leaving } = this, s = this.stand;
    const own = next && this.isFriend(next), to = leaving ? this.target(city.station) : !next || own ? s : this.target(next), lead = this.back ? this.toward(to) : to;
    return {
      goal: next ? next.goal : leaving ? (this.back ? '駅から、つぎの街へ' : '駅へ行こう') : `${this.friend}に話しかけよう`,
      lead,
      errands: this.errands(),
      who: city.friend,
      brother: s,
      onDaniele: () => this.talk(),
    };
  }
  private renew(): void {
    this.walking.renew(this.plan());
  }
  /** もうひとつの夏。旅を終えたあとに、また会いに来たときの、友だちのことば */
  private get back(): Summer | null {
    return (!this.next && !!this.trip.flags.ticket && secondLap(this.d) && SUMMER[this.city.friend]) || null;
  }

  /** あとは、駅へ行くだけか。もうひとつの夏では、友だちと一度話してから */
  private get leaving(): boolean {
    return !this.next && !!this.trip.flags.ticket && (!this.back || !!this.d.flags[`sum_${this.city.friend}`]);
  }

  /** もうひとつの夏の案内。歩いてつながっていない所へは、まず、そこへ入る口か、いまいる所の出口まで */
  private toward(to: WalkOptions['lead']): WalkOptions['lead'] {
    const { world, frank } = this.app.stage, { x, z } = frank.root.position, here = world.areaAt(x, z) ?? world.area;
    const on = islands(world.town.zones).find((i) => i.areas.has(here))?.areas;
    if (!to || !on || on.has(to.area)) return to;
    const way = this.city.tasks.filter((t): t is Got<'play'> => t.kind === 'play' && on.has(t.area)).pop() ?? this.city.places.find((p) => p.icon === 'next' && on.has(p.area));
    const p = way && this.spot(way.at);
    return p ? { ...p, area: way.area } : to;
  }

  /** 友だちとの一局が始められるまでに、のこっている用事。物語の一局がすんでいれば、空 */
  private get before(): Task[] {
    const { tasks } = this.city, duel = tasks.find((t) => t.kind === 'match');
    return duel && !this.has(duel.id) ? needed(tasks, duel).filter((t) => !this.has(t.id)) : [];
  }
  private isFriend(t: Task): boolean {
    return t.kind === 'match' || t.kind === 'lift' || (t.kind === 'talk' && !t.at);
  }
  /** 用事の立ち位置。机の盤はそのそば、床の盤は手前のふち */
  private target(t: Task | CityDef['station']): (P2 & { area: AreaName }) | null {
    const { stage } = this.app;
    const at = (w: Where, area: AreaName) => {
      const p = this.spot(w);
      return p && { ...p, area };
    };
    if (!('kind' in t)) return at(t.at, t.area);
    if (t.kind === 'play') return at(t.at, t.area);
    if (t.kind === 'talk') return t.at ? at(t.at.at, t.at.area) : this.stand;
    if (t.kind === 'puzzle' || t.kind === 'cat') {
      const v = stage.venue(t.kind === 'puzzle' ? t.venue : this.city.cats.find((c) => c.id === t.cat)!.venue);
      return { x: v.x, z: v.kind === 'floor' ? v.z + 4.6 * v.sq : v.z, area: v.area };
    }
    return this.stand;
  }

  private errands(): Errand[] {
    const { app, city, next } = this, { stage } = app, list: Errand[] = [];
    for (const t of city.tasks) {
      const done = this.has(t.id), at = this.target(t);
      if (this.isFriend(t) || !at || !(done || this.ready(t))) continue;
      const base = { id: `do-${t.id}`, ...at, goal: t === next };
      if (t.kind === 'puzzle') {
        const v = stage.venue(t.venue), floor = v.kind === 'floor', c = done && this.idleCat(t.venue);
        list.push({ ...base, r: floor ? 3.4 * v.sq + 0.5 : 1.85, h: 1.3, label: c ? '話す' : done ? 'もう一度解く' : '考える', icon: c ? 'talk' : 'pawn', quiet: done, face: v, top: new THREE.Vector3(v.x, floor ? 1.9 : 1.25, v.z), run: () => (c ? this.cat(c, undefined, t) : this.puzzle(t)) });
      } else if (t.kind === 'cat') {
        const c = city.cats.find((x) => x.id === t.cat)!;
        list.push({ ...base, ...this.catMark(c), run: () => this.cat(c, t) });
      } else if (t.kind === 'talk' && t.at && !done) list.push({ ...base, r: t.at.r, h: t.at.h, label: t.at.label, icon: t.at.icon, run: () => this.walking.engage(null, () => app.converse(t.lines)).then(() => this.finish(t)) });
      else if (t.kind === 'play') list.push({ ...base, r: t.r, h: t.h, label: t.label, icon: t.icon, quiet: done, run: async () => {
        const got = await t.run(this);
        if (got && !this.has(t.id)) await this.finish(t, got === true ? undefined : got);
        else if (got && got !== true) await this.moveTo(got);
      } });
    }
    for (const c of city.cats) if (this.idleCat(c.venue) === c && !city.tasks.some((t) => t.kind === 'puzzle' && t.venue === c.venue)) {
      const v = stage.venue(c.venue);
      list.push({ id: `cat-${c.id}`, x: v.x, z: v.z, area: v.area, goal: false, quiet: true, ...this.catMark(c), run: () => this.cat(c) });
    }
    const s = city.station, p = this.target(s);
    if (p) list.push({ id: 'station', ...p, r: s.r, h: s.h, label: '駅へ', icon: 'ticket', goal: this.leaving, run: () => this.station() });
    return list;
  }

  /** その盤の前にいる、用事の無いねこ */
  private idleCat(venue: string): CityCat | undefined {
    const { cats, tasks } = this.city;
    return cats.find((c) => c.venue === venue && !tasks.some((t) => t.kind === 'cat' && t.cat === c.id));
  }
  private catMark(c: CityCat): Pick<Errand, 'r' | 'h' | 'label' | 'icon' | 'face' | 'top'> {
    const v = this.app.stage.venue(c.venue), high = FOES[c.id].seatY;
    return { r: high ? 2.1 : 2.25, h: 1.5, label: '話す', icon: 'talk', face: v, top: new THREE.Vector3(v.x, 1.35 + high * 0.5, v.z - 1.06) };
  }

  // ---------------------------------------------------------------- 用事

  /** 用事がすんだ。友だちの立つ所が変わるときは、白い幕をはさんで移ってもらう */
  async finish(t: Task, to?: At): Promise<void> {
    const { app } = this, was = this.stand;
    this.trip.done[t.id] = Date.now();
    this.trip.outcome = null;
    app.save.save();
    app.props.read();
    app.jingle('paw');
    const [n, all] = this.count;
    if (to) await this.moveTo(to);
    else if (this.stand !== was) await this.host.must(() => this.walk());
    else if (app.mode?.name === 'walk') this.renew();
    app.toast(`金の足あと　${n} / ${all}`, { gold: true, sec: 3.2 });
  }

  private async puzzle(t: Got<'puzzle'>): Promise<void> {
    const { app, trip } = this, had = this.has(t.id), key = `seen_${t.id}`, near = this.idleCat(t.venue);
    if (near) this.d.flags[near.id] = 1;
    return this.walking.engage(null, async () => {
      if (!had && !trip.flags[key]) {
        await app.converse(t.before);
        trip.flags[key] = 1;
      }
      await this.lesson(t);
    });
  }
  private async lesson(t: Got<'puzzle'>): Promise<void> {
    const { app } = this, had = this.has(t.id);
    await this.host.go(async () => {
      await app.pieces();
      void app.setMode(() => new LessonMode(app, {
        lessons: [puzzleLesson(PUZZLES.find((p) => p.id === t.puzzle)!)],
        note: t.venue,
        skipLabel: had ? 'やめる' : 'あとで',
        onDone: (ok) => void this.solved(t, ok && !had),
      })).begin();
    });
  }
  private async solved(t: Got<'puzzle'>, got: boolean): Promise<void> {
    await this.host.must(async () => {
      await this.walk();
      if (got) this.walking.hold();
    });
    if (!got) return;
    await this.walking.speak(t.after);
    await this.finish(t);
  }

  /** ねこと話すときに立つ所。机のわきの、近いほう。ふさがっていれば、いまいる所から */
  private beside(id: string): At | null {
    const { stage } = this.app, v = stage.venue(FOES[id].venue), p = stage.frank.root.position, k = FOES[id].seatY ? 1.25 : 1.45, z = v.z - 0.74;
    const free = [v.x - k, v.x + k].filter((x) => {
      const n = stage.nav.nearest(x, z);
      return n && Math.hypot(n.x - x, n.z - z) < 0.25;
    });
    if (!free.length) return null;
    const x = free.sort((a, b) => Math.hypot(a - p.x, z - p.z) - Math.hypot(b - p.x, z - p.z))[0];
    return { x, z, yaw: Math.atan2(v.x - x, v.z - 1.06 - z) };
  }

  /** 盤を選んで、物語の一局へ */
  private async play(foe: string, ask?: Line, l: Odds[] = this.d.exp === 'skilled' ? ['none', 'rook', 'queen'] : ['queen', 'rook', 'none']): Promise<void> {
    const { app } = this;
    if (!(await this.host.clear(foe))) return app.talk.close();
    let odds: Odds | undefined;
    if (ask) {
      odds = await app.talk.choose(ask, l.map((k) => ({ ...ODDS[k], value: k })));
    }
    await app.talk.close();
    await this.host.go(() => this.host.match(this.host.storyGame(foe, odds), false));
  }
  /** 指しかけのまま席を立っていたら、続きから。続けたら true */
  private async kept(foe: string): Promise<boolean> {
    const { app, d } = this;
    if (d.game?.opponent !== foe) return false;
    const y = await app.talk.choose({ who: foe, face: 'smile', text: '盤は、さっきのままだよ。\n続きをやる？' }, [{ label: '続きをする', value: true }, { label: 'またあとで', value: false }]);
    await app.talk.close();
    if (y) await this.host.go(() => this.host.match(d.game!, true));
    return true;
  }

  /** ねこと話す。t は一局の用事、board はその子の前の、解いたことのある盤 */
  private cat(c: CityCat, t?: Got<'cat'>, board?: Got<'puzzle'>): Promise<void> {
    const { app, trip } = this, ask: Line = { who: c.id, face: 'smile', text: 'どの盤でやる？' };
    preloadFaces([c.id]);
    return this.walking.engage(app.stage.actor(c.id), async () => {
      this.d.flags[c.id] = 1;
      if (await this.kept(c.id)) return;
      if (t && !this.has(t.id) && !trip.flags[`seen_${t.id}`]) {
        await app.converse(t.before, { close: false });
        trip.flags[`seen_${t.id}`] = 1;
        app.save.save();
        return this.play(c.id, ask);
      }
      const v = await app.talk.choose(c.hello, [...(board ? [{ label: 'もう一度解く', value: 'board' as const }] : []), { label: '一局やろう', value: 'match' as const }, { label: 'おしゃべりする', value: 'chat' as const }, { label: 'またあとで', value: 'bye' as const }]);
      if (v === 'match') return this.play(c.id, ask);
      if (v === 'chat') return this.chat(`chat_${c.id}`, c.chats);
      await app.talk.close();
      if (v === 'board') return this.lesson(board!);
    }, this.beside(c.id) ?? undefined);
  }
  private chat(key: string, l: Line[][]): Promise<void> {
    const n = this.d.flags[key] ?? 0;
    this.d.flags[key] = n + 1;
    return this.app.converse(l[n % l.length]);
  }

  /** 友だちに話しかけた。用事があれば始め、なければ、遊びか世間話 */
  private async talk(): Promise<void> {
    const { app, city, trip } = this, me = city.friend;
    this.d.flags[me] = 1;
    if (await this.kept(me)) return;
    const own = city.tasks.filter((x) => !this.has(x.id) && this.ready(x) && this.isFriend(x)), ball = own.find((x) => x.kind === 'lift'), game = own.find((x) => x.kind === 'match');
    let t: Task | undefined = own[0];
    // どちらも始められる街では、順番を自分で選んでもらう
    if (ball && game && t !== own.find((x) => x.kind === 'talk')) {
      const v = await app.talk.choose(city.pick ?? { who: me, face: 'smile', text: 'どっちで勝負する？' }, [{ label: 'まず、一局', value: 'match' as const }, { label: 'まず、リフティング', value: 'lift' as const }, { label: 'またあとで', value: null }]);
      if (!v) return app.talk.close();
      t = v === 'lift' ? ball : game;
    }
    if (t?.kind === 'talk') {
      await app.converse(t.lines);
      return void setTimeout(() => void this.finish(t)); // 話の場面を閉じてから
    }
    if (t?.kind === 'match') {
      const key = `seen_${t.id}`;
      if (!trip.flags[key]) await (t.run ? t.run(this) : app.converse(t.before, { close: false }));
      trip.flags[key] = 1;
      return this.play(me, tired(this.d, me) ? t.offer : undefined, ['queen', 'none']);
    }
    if (t?.kind === 'lift') return this.kickOff(t);
    if (!this.next && !trip.flags.ticket) return this.farewell();
    if (this.back) return this.summer(this.back);
    const c = await app.talk.choose(city.idle ?? { who: me, face: 'smile', text: 'フランク！ どうしたの？' }, [
      { label: 'リフティングで勝負！', value: 'lift' as const }, { label: '一局やろう', value: 'match' as const }, { label: 'おしゃべりする', value: 'chat' as const }, { label: 'またあとで', value: 'bye' as const },
    ]);
    if (c === 'chat') return this.chat(`chat_${me}`, city.chats);
    const left = this.before;
    if (c === 'match' && left.length) return app.converse([...(city.early ?? [{ who: me, face: 'smile', text: '一局は、町の盤とねこに\n勝ってからにしよう。' }]), { who: 'frank', face: 'thinking', text: leftWords(left) }]);
    await app.talk.close();
    if (c === 'lift') this.host.openLift(me);
    else if (c === 'match') await this.host.free('walk');
  }

  /** 旅のあとの友だち。どれだけ強くなったかを、盤とボールで見せてくれる */
  private async summer(s: Summer): Promise<void> {
    const { app, d } = this, me = this.city.friend, key = `sum_${me}`;
    this.face(s);
    if (!d.flags[key]) {
      await app.converse(s.hello, { close: false });
      d.flags[key] = 1;
      app.save.save();
      setTimeout(() => app.mode?.name === 'walk' && this.renew()); // 案内を、つぎの街へ
    }
    const v = await app.talk.choose(s.idle, [
      { label: '本気の一局', value: 'match' as const }, { label: '本気の\u200bリフティング', value: 'lift' as const }, { label: 'おしゃべりする', value: 'chat' as const }, { label: 'またあとで', value: 'bye' as const },
    ]);
    if (v === 'chat') return this.chat(`chat_sum_${me}`, s.chats);
    if (v === 'bye') return app.talk.close();
    const game = v === 'match', go = await (game ? app.talk.choose(s.duel, HOW_DUEL) : app.talk.choose(s.ball, HOW_BALL));
    if (go && game && !(await this.host.clear(me))) return app.talk.close();
    await app.talk.close();
    if (go === null) return;
    if (!go) return game ? this.host.free('walk') : this.host.openLift(me);
    if (!game) return this.host.earnestLift(me);
    await this.host.go(() => this.host.match(this.host.earnestGame(me), false));
  }

  /** すわったままの子は、いつもの横からの構図だと、柱や机にかくれる。フランクの肩ごしに、正面から */
  private face(s: Summer): void {
    if (!s.seated) return;
    const { stage } = this.app, a = stage.frank.root.position, b = stage.actor(this.city.friend)!.root.position;
    const l = Math.hypot(b.x - a.x, b.z - a.z), x = (b.x - a.x) / l, z = (b.z - a.z) / l, k = b.x < a.x ? -1 : 1;
    const from = (back: number, side: number, y: number, low: number, fov: number) => shot(a.x - x * back - z * k * side, y, a.z - z * back + x * k * side, a.x + x * l * 0.46, low, a.z + z * l * 0.46, fov);
    stage.rig.to((tall) => (tall ? from(2.5, 1.25, 1.6, 0.4, 52) : from(2.2, 1.5, 1.45, 0.7, 38)), 0.8);
  }

  private async kickOff(t: Got<'lift'>): Promise<void> {
    const { app, trip } = this, key = `seen_${t.id}`;
    if (!trip.flags[key]) await app.converse(t.before, { close: false });
    trip.flags[key] = 1;
    const go = await app.talk.choose(t.ask, [
      { label: 'リフティングで勝負！', sub: `先に${TARGET}点で勝ち。画面をたたくだけ`, value: true },
      { label: 'とばして先へ', sub: 'ボールは、あとでも遊べます', value: false },
    ]);
    if (go) {
      await app.talk.close();
      return void (await this.host.go(() => this.host.lift('normal', 'walk', this.city.friend)));
    }
    await app.converse(t.after.skip);
    setTimeout(() => void this.finish(t));
  }
  /** リフティングのあと。物語の側が、街歩きにもどしてから呼ぶ */
  async afterLift(win: boolean): Promise<void> {
    const t = this.city.tasks.find((x): x is Got<'lift'> => x.kind === 'lift' && !this.has(x.id) && this.ready(x));
    if (!t) return;
    await this.walking.speak(t.after[win ? 'win' : 'loss'], true);
    await this.finish(t);
  }

  /** この街の友だちとの一局に勝ったら、そのまま旅の終わりの場面へ移るか */
  ends(foe: string): boolean {
    const { city } = this, t = city.tasks.find((x) => x.kind === 'match');
    return !!city.finale && foe === city.friend && !!t && !this.has(t.id) && city.tasks.every((x) => x === t || this.has(x.id));
  }
  /** この街の友だちに、まだ勝っていないか。勝つまで、つぎへは進めない */
  owes(foe: string): boolean {
    const t = this.city.tasks.find((x) => x.kind === 'match');
    return foe === this.city.friend && !!t && !this.has(t.id);
  }
  /** 勝った。街歩きにはもどらず、盤の前にすわったまま、旅の終わりの場面へ */
  async triumph(): Promise<void> {
    const { app, city, trip } = this;
    trip.done[city.tasks.find((x) => x.kind === 'match')!.id] = Date.now();
    trip.outcome = null;
    app.save.save();
    await city.finale!(this, true);
  }

  /** 物語の一局のあと。ねことは、勝つか、三局がんばれば、つぎへ進める。友だちとは、勝つまで */
  async afterMatch(foe: string, result: MatchEnd['result']): Promise<void> {
    const { app, city, d, trip } = this, cat = city.cats.some((c) => c.id === foe), summer = trip.outcome?.ex && SUMMER[foe];
    const t = city.tasks.find((x): x is Got<'cat'> | Got<'match'> => (x.kind === 'cat' ? x.cat === foe : x.kind === 'match' && foe === city.friend));
    await this.host.must(async () => {
      await this.walk();
      this.walking.hold();
    });
    const had = !t || this.has(t.id), got = !had && (result === 'win' || !!d.flags[`beat_${foe}`] || (cat && (d.flags[`tries_${foe}`] ?? 0) >= 3));
    await this.walking.engage(app.stage.actor(foe), async () => {
      if (summer) {
        this.face(summer);
        await app.converse(summer.after[result]);
      } else if (t) await app.converse(result !== 'win' && got && t.kind === 'cat' ? t.after.give : t.after[result]);
    }, cat ? (this.beside(foe) ?? undefined) : undefined);
    trip.outcome = null;
    app.save.save();
    if (!got) return;
    await this.finish(t!);
    // 旅のさいごの街は、勝った流れのまま、花火とエンドロールへ
    if (city.finale && !this.next) await city.finale(this);
  }

  // ---------------------------------------------------------------- 着く・発つ

  /** 街に着いた。はじめてなら、語りとあいさつから。幕の裏で場面ができたあとに呼ぶ */
  async greet(): Promise<void> {
    const { trip, city, app } = this;
    if (trip.flags.met) return;
    app.jingle('chapter');
    this.walking.hold(); // あいさつが始まるまでに、用事の会話を始めさせない
    await wait(900);
    await this.walking.speak(city.hello, true);
    trip.flags.met = 1;
    this.d.flags[city.friend] = 1;
    app.save.save();
    this.renew();
  }

  /** 小さな駒と切符をもらう */
  private async farewell(): Promise<void> {
    const { app, city, trip } = this, f = FRIENDS[city.friend], to = nextStop(city.id);
    if (city.finale) return city.finale(this);
    await app.converse(city.farewell.before);
    app.jingle('ticket');
    await new Promise<void>((done) => {
      const el = h('div', { class: 'endcard', data: fresh() },
        h('div', { class: 'tick big trip' }, h('div', null, h('small', null, `${this.friend}から`), h('b', null, `小さな\n${f.piece ?? '駒'}`)), h('div', null, h('small', null, '切符'), h('b', null, `${cityName(city.id)}発\n${to?.name ?? ''}行き`))),
        button('受けとる', { class: 'orange', icon: 'ticket', onTap: () => void leave(el, 200).then(done) }));
      app.ui.append(el);
    });
    // 受けとった瞬間に自分のものになる。その前に閉じたら、もう一度ここから
    trip.flags.ticket = 1;
    this.d.flags[`piece_${city.friend}`] = 1;
    app.save.save();
    await app.converse(city.farewell.after);
    setTimeout(() => app.mode?.name === 'walk' && this.renew());
  }

  private async station(): Promise<void> {
    if (!this.trip.flags.ticket) return this.walking.speak([{ who: 'frank', face: 'thinking', text: '駅だ。\nでも、切符がまだないや。' }]);
    return this.host.station();
  }

  /** しかけの中から、白い場面だけの時間を作る */
  scene(update?: (dt: number) => void, done?: () => void): SceneMode {
    return this.app.setMode(() => new SceneMode(update, done));
  }
}
