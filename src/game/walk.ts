import * as THREE from 'three';
import { isCat } from '../characters/coat';
import type { Dog, DogId } from '../characters/dog';
import type { CityDef, CityPlace, Radio, Where } from '../cities/types';
import { setPlace, type Trip } from '../core/save';
import type { BgmName } from '../audio/audio';
import { angDiff, clamp, smooth } from '../core/math';
import { BROTHER_R, ROME_PLACES, TOWN_PLACES, type Place } from '../data/places';
import { CHATS, FINDS, INSPECT } from '../data/rome';
import { ROME_SKETCH } from '../data/romeMap';
import { AREA_BGM, AREA_NAMES } from '../data/town';
import { type IconName, wait } from '../ui/dom';
import { openStreets } from '../ui/menus';
import { type Jump, plainMarks, type Sketch, StreetMap } from '../ui/streetmap';
import type { Line } from '../ui/talk';
import { WalkInput } from '../world/input';
import type { NavGrid, P2 } from '../world/nav';
import { RADIO_R, STOOL, TALL } from '../world/radio';
import type { AreaName } from '../world/townmap';
import { Toys } from '../world/toys';
import { DASH, Walker } from '../world/walker';
import type { App, Mode } from './app';

interface Spot extends Place {
  id: string;
  label: string;
  icon: IconName;
  run: () => Promise<void> | void;
  when?: () => boolean;
  /** 近づくまで印を出さない */
  quiet?: boolean;
  /** 物語の次の行き先。遠くからでも、大きな印が見える */
  goal?: boolean;
  /** 印を出す所。高さは、その場の地面から。無ければ、x と z の真上 */
  top?: THREE.Vector3;
  /** 立ったあとに向く先。無ければ、x と z */
  face?: P2;
}

/** 物語の側から足す用事。盤、ねこ、門、ぬけ道など */
export interface Errand extends Spot {
  area: AreaName;
}

export interface WalkOptions {
  at?: { x: number; z: number; yaw: number };
  goal?: string | null;
  /** 兄に話しかけたとき。無ければ世間話 */
  onDaniele?: () => Promise<void> | void;
  /** 旅を終えた朝の、静かなローマ。曲も、人のざわめきも無い */
  hushed?: boolean;
  onStation?: () => Promise<void> | void;
  onMenu: () => void;
  onNotebook: () => void;
  /** ローマのほかの街 */
  city?: CityDef;
  /** brother にいる犬。省略すると兄。兄でなければ、先に stage.bring で呼んでおく */
  who?: DogId;
  /** 街の物にさわったとき、話のかわりにすること */
  touch?: (p: CityPlace) => Promise<boolean> | boolean;
  /** 兄（友だち）の立ち位置。近くにいないときは null */
  brother: { x: number; z: number; yaw: number } | null;
  errands?: Errand[];
  /** 金の足あとで案内する行き先 */
  lead?: (P2 & { area: AreaName }) | null;
  /** 大きな地図から、すぐに行ける所 */
  jumps?: Jump[];
  /** 操作の案内を出す */
  tutorial?: boolean;
}

const _v = new THREE.Vector3(), _ray = new THREE.Raycaster(), _pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), _n = new THREE.Vector2();

/** 街歩き。歩く・さわる・話すだけに絞り、戦いも時間制限も置かない */
export class WalkMode implements Mode {
  readonly name = 'walk';
  readonly input: WalkInput;
  readonly walker: Walker;
  readonly toys: Toys;
  busy = false;
  private spots: Spot[];
  private near: Spot | null = null;
  private ring: THREE.Mesh;
  private ringT = 9;
  private saveT = 0;
  private idleT = 0;
  private moved = 0;
  private greeted = false;
  private look: THREE.Vector3 = new THREE.Vector3();
  private lastHit = 0;
  private nav: NavGrid;
  /** 兄か、その街の友だち */
  private pal: Dog;
  /** いまいる場所と、名前の札を最後に出した時刻 */
  private area: AreaName | null = null;
  private named = -99;
  /** 兄は歩いて通り抜けられない。いなければ null */
  private brotherBox: { t: 'cyl'; c: [number, number]; r: number } | null = null;

  constructor(
    private app: App,
    private o: WalkOptions,
  ) {
    const { stage, save } = app;
    const { frank } = stage, daniele = (this.pal = (o.who && stage.actor(o.who)) || stage.daniele);
    this.input = new WalkInput(app.gfx.canvas);
    this.nav = stage.nav;
    this.walker = new Walker(frank, stage.world.colliders, this.nav);
    this.walker.dash = DASH;
    this.toys = new Toys(stage, {
      sfx: (n, p) => app.audio.sfx(n, p),
      ambience: (n, l) => app.audio.ambience(n, o.hushed && (n === 'radio_murmur' || n === 'amb_square') ? 0 : l),
      on: (w, at) => this.onToy(w, at),
    }, o.city ? { ...o.city.life, sounds: [...(o.city.life?.sounds ?? []), { name: 'radio_murmur', level: 0.6, at: o.city.radio.at, near: 2, far: 13 }] } : null);
    this.toys.goals = save.data.goals;
    stage.land.add(this.toys.group);
    frank.onStep = (_s, run) => this.toys.step(frank.root.position.x, frank.root.position.z, run);
    const p = o.at ?? save.data.place ?? { x: -5.6, z: -1.2, yaw: 0.6 };
    const free = this.nav.nearest(p.x, p.z) ?? { x: 0, z: 1 }, same = Math.hypot(free.x - p.x, free.z - p.z) < 0.3;
    frank.place(same ? p.x : free.x, same ? p.z : free.z, p.yaw);
    frank.setPose('idle', 0);
    frank.mood = 'normal';
    frank.setVisible(true);
    const b = o.brother;
    stage.daniele.setVisible(false);
    daniele.setVisible(!!b);
    if (b) {
      daniele.stopShot();
      daniele.place(b.x, b.z, b.yaw);
      daniele.setPose('idle', 0);
      daniele.mood = 'normal';
      this.brotherBox = { t: 'cyl', c: [b.x, b.z], r: BROTHER_R };
      stage.world.colliders.push(this.brotherBox);
      this.nav.refresh(b.x, b.z, BROTHER_R);
    }
    app.props.seatAll();
    // ボールは街を転がして歩ける。城のてっぺんからは、落とすと困る
    stage.ball.visible = o.city ? !!o.city.life?.ball : stage.world.area !== 'terrace';
    this.toys.enabled = stage.ball.visible || !o.city;
    stage.ball.scale.setScalar(1);
    this.toys.resetBall();
    stage.shadowFocus = null;
    stage.follow.snap(frank.root.position);
    stage.rig.to(stage.follow.fn, 0);
    this.input.onTap = (x, y) => this.tap(x, y);
    this.input.onAction = () => this.near && void this.use(this.near);
    this.input.onStick = (s) => app.hud.setStick(s);
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.17, 0.24, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#fff6dc', transparent: true, depthWrite: false }),
    );
    this.ring.position.y = 0.02;
    this.ring.visible = false;
    this.ring.renderOrder = 3;
    stage.land.add(this.ring);
    this.spots = this.makeSpots();
    app.hud.show(true);
    app.hud.setButtons([
      { icon: 'book', aria: '旅の手帳', onTap: () => this.free(() => o.onNotebook()) },
      { icon: 'menu', aria: 'メニュー', onTap: () => this.free(() => o.onMenu()) },
    ]);
    app.hud.setGoal(o.goal ?? null);
    app.props.lead(o.lead ?? null);
    this.drawMap();
    this.enter(stage.world.area, true);
    if (o.tutorial) this.tutorial();
  }

  /** 新しい場所へ入った。曲を替え、名前の札を出す */
  private enter(a: AreaName, first = false): void {
    const was = this.area, t = this.app.stage.time;
    this.area = a;
    const { city } = this.o;
    if (city) {
      const own = city.areas[a], key = `at_${city.id}_${a}`, { flags } = this.app.save.data;
      this.app.audio.bgm(own ? own.bgm : 'rome_walk');
      if (own && (first ? !flags[key] : was !== null && t - this.named > 20)) {
        this.named = t;
        flags[key] = 1;
        this.app.hud.place(...own.name);
      }
      return;
    }
    this.app.audio.bgm(this.o.hushed ? null : ((AREA_BGM[a] ?? 'rome_walk') as BgmName));
    // 境目を行ったり来たりしても、札はくり返さない。庭と路地は、はじめから知っている街
    if (first ? a !== 'garden' && !this.app.save.data.flags[`at_${a}`] : was !== null && a !== 'garden' && a !== 'alley' && t - this.named > 20) {
      this.named = t;
      this.app.save.data.flags[`at_${a}`] = 1;
      this.app.hud.place(...AREA_NAMES[a]);
    }
  }

  /** 会話中などは何もしない。そうでなければ操作を手放してから実行 */
  private free(f: () => void): void {
    if (this.busy) return;
    this.input.release();
    this.walker.halt();
    f();
  }

  private tutorial(): void {
    const touch = matchMedia('(pointer: coarse)').matches;
    this.app.toast(touch ? '画面を指でなぞると歩けます。\n行きたい場所を軽くたたいてもOK' : 'WASD か矢印キー、またはクリックで歩けます', { sec: 5.5 });
  }

  // ---------------------------------------------------------------- 調べる場所

  private makeSpots(): Spot[] {
    const app = this.app, { world } = app.stage, at = ROME_PLACES, b = this.o.brother;
    const say = (id: string, find?: string) => async () => {
      await this.speak(INSPECT[id]);
      if (find) this.found(find);
    };
    const list: Spot[] = [
      ...(b ? [{ id: this.palId, x: b.x, z: b.z, r: this.o.onDaniele ? 1.95 : 1.45, h: 1.42, label: '話す', icon: 'talk', goal: !!this.o.onDaniele, when: () => this.brotherSeen, run: () => this.talkBrother() } satisfies Spot] : []),
      ...(this.o.errands ?? []).map((e): Spot => ({ ...e, when: () => world.isOpen(e.area) && (e.when?.() ?? true) })),
    ];
    if (this.o.city) {
      for (const t of this.o.city.places) {
        const p = this.spotAt(t.at);
        if (!p) continue;
        list.push({ id: t.id, x: p.x, z: p.z, r: t.r, h: t.h, label: t.label, icon: t.icon, quiet: t.quiet, when: () => world.isOpen(t.area), run: async () => {
          if (t.run && !(await this.o.touch?.(t))) return;
          if (t.say.length) await this.speak(t.say);
          if (t.find) this.found(t.find);
        } });
      }
      // 聞くまでは、近づくと印が出る。聞いたあとは、すぐそばでだけ
      const { radio } = this.o.city, [x, z] = radio.at, heard = () => !!this.trip?.flags.radio;
      list.push({ id: 'radio', x, z, r: RADIO_R, h: (radio.on ?? STOOL) + TALL + 0.22, label: '聞く', icon: 'radio', get quiet() { return heard(); }, when: () => world.isOpen(radio.area), run: () => this.listen(radio) });
      return list;
    }
    list.push(
      { id: 'tree', ...at.tree, label: 'ゆする', icon: 'hand', quiet: true, run: () => this.shake() },
      { id: 'bowls', ...at.bowls, label: 'のぞく', icon: 'search', quiet: true, run: say('bowls') },
      { id: 'house', ...at.house, label: '見る', icon: 'search', quiet: true, run: say('house') },
      { id: 'dome', ...at.dome, label: 'ながめる', icon: 'eye', run: say('dome', 'dome') },
      { id: 'menu', ...at.menu, label: '読む', icon: 'search', run: say('menu', 'maritozzo') },
      { id: 'table', ...at.table, label: 'のぞく', icon: 'search', run: say('table', 'suppli') },
      { id: 'radio', ...at.radio, label: '聞く', icon: 'search', quiet: true, run: say('radio') },
      { id: 'poster', ...at.poster, label: '読む', icon: 'search', quiet: true, run: say('poster') },
      { id: 'nasone', ...at.nasone, label: 'さわる', icon: 'hand', run: () => this.nasone() },
      { id: 'arena', ...at.arena, label: 'ながめる', icon: 'eye', run: say('arena', 'arena') },
      { id: 'pine', ...at.pine, label: '見上げる', icon: 'eye', quiet: true, run: say('pine') },
      { id: 'station', ...at.station, label: '駅へ', icon: 'ticket', run: () => (this.o.onStation ? this.o.onStation() : say('station0')()) },
    );
    for (const t of TOWN_PLACES) {
      if (typeof t.at === 'string' && !world.hasPoint(t.at)) continue;
      const p = typeof t.at === 'string' ? world.point(t.at) : new THREE.Vector3(t.at[0], 0, t.at[1]);
      const run = t.id === 'bell' ? () => this.bell() : t.id.startsWith('cat') && t.find === 'gatti' ? () => this.pet(p) : say(t.id, t.find);
      list.push({ id: t.id, x: p.x, z: p.z, r: t.r, h: t.h, label: t.label, icon: t.icon, quiet: t.quiet, run, when: () => world.isOpen(t.area) });
    }
    // 同じ名前なら、物語の用事を先に。ぬけ道が開いたあとは、庭の戸がその入り口になる
    return list.filter((s, i) => list.findIndex((q) => q.id === s.id) === i);
  }

  /** 点の名前か [x, z] を、場所に。まだ読みこんでいない点なら null */
  private spotAt(at: Where): THREE.Vector3 | null {
    const { world } = this.app.stage;
    return typeof at !== 'string' ? new THREE.Vector3(at[0], 0, at[1]) : world.hasPoint(at) ? world.point(at) : null;
  }
  private get palId(): string {
    return this.o.who ?? 'daniele';
  }

  /** 兄の立っている場所が、もう描かれているか。城の門の前にいる間は、城がまだ読みこまれていないことがある */
  private get brotherSeen(): boolean {
    const { world } = this.app.stage, b = this.o.brother, a = b && world.areaAt(b.x, b.z);
    return !!a && world.shown(a);
  }

  /** 物語が進んだ。歩いたまま、行き先と用事を差し替える */
  renew(o: Pick<WalkOptions, 'goal' | 'lead' | 'errands'>): void {
    Object.assign(this.o, o);
    this.app.hud.clearPins();
    this.spots = this.makeSpots();
    this.near = null;
    this.app.hud.setGoal(this.o.goal ?? null);
    this.app.props.lead(this.o.lead ?? null);
    this.map?.lead(this.o.lead ?? null);
  }

  // ---------------------------------------------------------------- 街の地図

  private map: StreetMap | null = null;
  private mapT = 0;
  private drawMap(): void {
    const { app, o } = this, { zones } = app.stage.world.town;
    if (!app.save.data.settings.map) return;
    const sketch = o.city ? (o.city.map ?? { marks: plainMarks(zones, (a) => o.city!.areas[a]?.name[0]) }) : ROME_SKETCH;
    this.map = new StreetMap(zones, sketch);
    this.map.lead(o.lead ?? null);
    app.hud.setMap(this.map, () => this.free(() => openStreets(app, o.city?.id ?? 'roma', this.bigMap(sketch), this.o.jumps)));
    this.showMap();
  }
  private bigMap(sketch: Sketch): StreetMap {
    const { stage } = this.app, m = new StreetMap(stage.world.town.zones, sketch, true), p = stage.frank.root.position;
    m.here(p.x, p.z, stage.frank.yaw);
    m.lead(this.o.lead ?? null);
    return m;
  }
  private showMap(): void {
    if (!this.map) return;
    const { frank, world } = this.app.stage, p = frank.root.position;
    this.app.hud.showMap(!this.busy && this.map.areas.has(world.area));
    this.map.here(p.x, p.z, frank.yaw);
  }

  private pets = 0;
  /** 眠っているねこをなでる。はじめてのときだけ、手帳に書く。しつこいと怒られる */
  private async pet(at: THREE.Vector3): Promise<void> {
    const f = this.app.stage.frank, seen = !!this.app.save.data.found.gatti, cross = seen && ++this.pets % 4 === 0;
    f.lookAt = this.look.copy(at).setY(at.y - this.app.stage.level);
    f.mood = cross ? 'surprise' : 'smile';
    this.app.audio.sfx(cross ? 'hiss' : 'purr');
    this.app.vibrate(cross ? 40 : [14, 40, 14, 40, 14]);
    if (seen) {
      this.idleT = -1.6;
      if (cross) f.perk();
      this.app.hud.bubble(cross ? 'シャーッ！' : 'ごろごろ……', () => at.clone().setY(at.y - this.app.stage.level + 0.55), cross ? 1.5 : 2.4);
      return;
    }
    await this.speak(INSPECT.gatti);
    this.found('gatti');
  }

  private async bell(): Promise<void> {
    this.app.props.ring();
    this.app.vibrate(24);
    this.app.stage.frank.perk();
    if (this.app.save.data.found.campana) return;
    this.busy = true;
    await new Promise((r) => setTimeout(r, 1300));
    this.busy = false;
    if (this.app.mode !== this) return;
    await this.speak(INSPECT.bell);
    this.found('campana');
  }

  /** 歩くのをやめて、会話や用事に入る */
  hold(): void {
    this.busy = true;
    this.input.release();
    this.input.enabled = false;
    this.walker.halt();
    this.app.hud.clearAction();
    this.near = null;
  }
  /** 会話。終わるまで歩きを止め、構図を寄せる */
  async speak(lines: Line[], cam = false): Promise<void> {
    this.hold();
    this.app.hud.show(false);
    this.app.closeUp();
    // 2匹が離れているときは、間の何もない所を映さず、歩くカメラのままにする
    const a = this.app.stage.frank.root.position, b = this.pal.root.position;
    if (cam && Math.hypot(a.x - b.x, a.z - b.z) < 2.6) this.app.stage.rig.to(this.app.talkShot(a, b, this.tall(this.pal)), 0.8);
    await this.app.converse(lines);
    this.release();
  }
  /** だれかと向き合って、用事をする。at があれば、先にそこまで歩いていく。場面が替わらなければ、歩きにもどる */
  async engage(who: Dog | null, run: () => Promise<void> | void, at?: P2): Promise<void> {
    const { app } = this, { frank, rig } = app.stage, daniele = this.pal;
    this.hold();
    if (who) {
      const high = this.tall(who), near = !at || Math.hypot(at.x - frank.root.position.x, at.z - frank.root.position.z) < 0.25;
      if (at && !near && this.walker.goTo(at.x, at.z)) {
        rig.to(app.talkShot(new THREE.Vector3(at.x, 0, at.z), who.root.position, high), 1.1);
        frank.lookAt = who;
        // 机を回りこむ長い道もある。待ちくたびれない長さで切り上げる
        for (const t0 = performance.now(); this.walker.walking && performance.now() - t0 < 4500; await wait(30)) app.closeUp();
        this.walker.halt();
      }
      app.closeUp();
      // ねこは席を立たない。フランクのほうが、向きなおる
      await Promise.all([app.face(frank, who), who === daniele ? app.face(daniele, frank) : null]);
      rig.to(app.talkShot(frank.root.position, who.root.position, high), 0.8);
    }
    app.hud.show(false);
    await run();
    if (app.mode === this) this.release();
  }
  /** 会話の構図に渡す、頭の高さ。フランクと兄は、いつもの構図で */
  private tall(d: Dog): number | undefined {
    return d === this.app.stage.daniele ? undefined : d === this.pal ? Math.max(0.9, d.height * 0.93) : d.headPosition().y + 0.15;
  }
  release(): void {
    for (const d of this.app.stage.actors) {
      d.setPose(isCat(d.id) ? 'sit_idle' : 'idle');
      d.mood = 'normal';
    }
    this.app.stage.rig.to(this.app.stage.follow.fn, 0.7);
    this.app.hud.show(true);
    this.input.enabled = true;
    this.busy = false;
  }

  private async use(s: Spot): Promise<void> {
    if (this.busy || this.app.veiled) return;
    this.walker.halt();
    const p = this.app.stage.frank.root.position, to = s.face ?? s;
    this.walker.turnTo(Math.atan2(to.x - p.x, to.z - p.z));
    this.app.audio.sfx('ui_open', { gain: 0.7 });
    await s.run();
  }

  private talkBrother(): Promise<void> {
    return this.engage(this.pal, async () => {
      if (this.o.onDaniele) return this.o.onDaniele();
      const n = this.app.save.data.flags.chat ?? 0;
      this.app.save.data.flags.chat = n + 1;
      await this.app.converse(CHATS[n % CHATS.length]);
      this.app.save.save();
    });
  }

  /** いまの街の記録。ローマでは無い */
  private get trip(): Trip | undefined {
    return this.app.save.data.trips[this.app.save.data.city];
  }
  /** 夏のラジオ。声の切れはしを聞いて、フランクがひとこと。はじめてなら、手帳に書く */
  private async listen(r: Radio): Promise<void> {
    const { app, trip } = this, { stage, audio, save } = app, { frank, rig } = stage, at = frank.root.position;
    // ひとことは、ラジオとカメラの間を向いて言う。顔が見えて、ラジオにも話しかけているように見える
    const turn = () => {
      const eye = Math.atan2(rig.cam.position.x - at.x, rig.cam.position.z - at.z), set = Math.atan2(r.at[0] - at.x, r.at[1] - at.z);
      void app.turn(frank, eye + clamp(angDiff(eye, set), -0.6, 0.6), 0.3);
    };
    await this.engage(null, async () => {
      rig.to(app.talkShot(at, _v.set(r.at[0], 0, r.at[1])), 0.8);
      frank.perk();
      await app.converse([...r.voice.map(([text, crowd]): Line => ({ who: 'radio', text, act: () => crowd && audio.sfx(`radio_${crowd}`) })), { ...r.frank, act: turn }]);
    });
    if (!trip || trip.flags.radio) return;
    trip.flags.radio = 1;
    save.save();
    audio.sfx('stamp');
    app.toast('手帳に「夏のラジオ」を書いた', { gold: true, sec: 3 });
  }

  private shake(): void {
    const f = this.app.stage.frank;
    f.play('kick_R', { speed: 1.1, at: [[f.contact.kick_R ?? 0.2, () => this.toys.shakeTree()]] });
    this.app.vibrate(12);
  }

  private async nasone(): Promise<void> {
    const f = this.app.stage.frank;
    const first = !this.app.save.data.found.nasone;
    if (first) await this.speak(INSPECT.nasone);
    f.lookAt = this.toys.spout;
    this.toys.sprayNasone(3.2);
    f.play('surprise');
    f.mood = 'surprise';
    this.app.vibrate(20);
    if (first) {
      this.busy = true;
      await new Promise((r) => setTimeout(r, 1400));
      this.busy = false;
      await this.speak(INSPECT.nasone2);
      this.found('nasone');
    }
  }

  // ---------------------------------------------------------------- 手帳

  found(id: string): void {
    const d = this.app.save.data;
    if (d.found[id]) return;
    d.found[id] = Date.now();
    this.app.save.save();
    const f = (this.o.city?.finds ?? FINDS).find((x) => x.id === id);
    if (!f) return;
    this.app.audio.sfx('stamp');
    this.app.toast(`手帳に「${f.name}」を書いた`, { gold: true, sec: 3 });
  }

  private onToy(w: 'scale' | 'goal' | 'orange' | 'nasone' | 'pigeons', at?: THREE.Vector3): void {
    const { stage, hud, save } = this.app;
    const f = stage.frank;
    if (w === 'scale') {
      f.play('cheer');
      f.mood = 'joy';
      hud.bubble('ド！', () => f.headPosition().add(new THREE.Vector3(0, 0.42, 0)), 1.6, true);
      this.found('scale');
    } else if (w === 'goal') {
      save.data.goals = this.toys.goals;
      save.soon();
      hud.bubble(this.toys.goals % 10 === 0 ? `${this.toys.goals}点目！` : 'ゴール！', () => at!.clone().setY(1.5), 1.6, true);
      if (!this.busy && this.walker.speed < 0.3) f.play('cheer');
      f.mood = 'joy';
      if (this.o.brother && this.pal.root.position.distanceTo(at!) < 9) {
        this.pal.play('wave1');
        this.pal.mood = 'smile';
      }
      this.app.vibrate([20, 40, 20]);
      this.found('goal');
    } else if (w === 'orange') this.found('orange');
    else if (w === 'pigeons') {
      f.perk();
      f.mood = 'surprise';
      this.idleT = -1.2;
    }
  }

  // ---------------------------------------------------------------- 入力

  private tap(x: number, y: number): void {
    if (this.busy) return;
    const { gfx, stage } = this.app;
    const cam = stage.rig.cam;
    const rect = gfx.canvas.getBoundingClientRect();
    const px = x - rect.left, py = y - rect.top;
    const scr = (v: THREE.Vector3): [number, number, number] => {
      v.project(cam);
      return [((v.x + 1) / 2) * gfx.width, ((1 - v.y) / 2) * gfx.height, v.z];
    };
    // 物や兄を直接たたいたら、そこまで歩いて調べる
    let hit: Spot | null = null, hd = 46;
    const f = stage.frank.root.position;
    for (const s of this.spots) {
      if ((s.when && !s.when()) || Math.hypot(s.x - f.x, s.z - f.z) > 24) continue;
      const bx = s.top?.x ?? s.x, bz = s.top?.z ?? s.z, up = stage.rise(bx, bz), tall = s.top?.y ?? s.h;
      const a = scr(_v.set(bx, up + tall * 0.95, bz)), b = scr(_v.set(bx, up + (s.id === this.palId ? 0.1 : s.h * 0.35), bz));
      if (a[2] > 1) continue;
      const t = clamp(((px - a[0]) * (b[0] - a[0]) + (py - a[1]) * (b[1] - a[1])) / Math.max(1, (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2), 0, 1);
      const d = Math.hypot(px - a[0] - (b[0] - a[0]) * t, py - a[1] - (b[1] - a[1]) * t);
      if (d < hd) {
        hd = d;
        hit = s;
      }
    }
    const me = scr(_v.set(f.x, 0.55, f.z));
    if (!hit && Math.hypot(px - me[0], py - me[1]) < 40) {
      // 自分をなでる
      stage.frank.perk();
      stage.frank.mood = 'joy';
      stage.frank.play('wave1');
      this.app.audio.sfx('woof_frank');
      this.idleT = -1.5;
      return;
    }
    if (hit) {
      const s = hit;
      const d = Math.hypot(s.x - f.x, s.z - f.z);
      if (d < s.r) {
        void this.use(s);
        return;
      }
      if (this.walker.approach(s, () => void this.use(s))) this.mark(this.walker.target!);
      return;
    }
    _n.set((px / gfx.width) * 2 - 1, 1 - (py / gfx.height) * 2);
    _ray.setFromCamera(_n, cam);
    // 坂の上をたたいたときは、当たった所の高さで、もう一度さがす
    let g: THREE.Vector3 | null = null;
    for (let i = 0, y = 0; i < 4; i++, y = g ? stage.rise(g.x, g.z) : 0) {
      _pl.constant = -y;
      g = _ray.ray.intersectPlane(_pl, _v);
    }
    if (!g || g.distanceTo(cam.position) > 34) return;
    if (this.walker.goTo(g.x, g.z)) this.mark(this.walker.target!);
  }
  private mark(p: { x: number; z: number }): void {
    this.ring.position.set(p.x, 0.02 + this.app.stage.world.ground(p.x, p.z), p.z);
    this.ringT = 0;
    this.app.audio.sfx('ui_toggle', { gain: 0.35 });
  }

  // ---------------------------------------------------------------- 毎こま

  update(dt: number): void {
    const { stage, hud } = this.app;
    const { frank, follow } = stage, daniele = this.pal;
    const p = frank.root.position, yaw = follow.heading, m = this.input.move;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const dx = this.busy ? 0 : c * m.x - s * m.y, dz = this.busy ? 0 : -s * m.x - c * m.y;
    this.walker.update(dt, dx, dz);
    // 足音は2歩ごとではなく接地のたびに鳴る。盤の上の音は体の位置で判定する
    const sp = Math.hypot(this.walker.vx, this.walker.vz);
    if (sp > 0.1) this.toys.step(p.x, p.z, 0, false);
    const strong = this.toys.touchBall(p.x, p.z, this.walker.vx, this.walker.vz, frank.yaw);
    if (strong && stage.time - this.lastHit > 0.4) {
      this.lastHit = stage.time;
      this.app.vibrate(10);
    }
    this.toys.fires = this.app.props.burning;
    this.toys.update(dt, p.x, p.z, sp);
    if (stage.world.area !== this.area) this.enter(stage.world.area);
    if (!this.busy) follow.update(dt, p, this.walker.vx, this.walker.vz);
    this.moved += sp * dt;
    // 地図の印は、毎こま動かすまでもない
    if ((this.mapT += dt) > 0.12) {
      this.mapT = 0;
      this.showMap();
    }

    // 近くにある調べられる物。会話の窓と同じ所にボタンが出るので、窓が消えた直後は出さない。
    // 幕が上がりきるまでも出さない。上がったところで、対局や遊びのあとの会話が始まることがある
    let near: Spot | null = null, nd = 1e9;
    if (!this.busy && !this.input.settling && !this.app.veiled)
      for (const q of this.spots) {
        if (q.when && !q.when()) continue;
        const d = Math.hypot(q.x - p.x, q.z - p.z), k = d - (q.goal ? 0.9 : q.id === this.palId ? 0.5 : 0); // めあてが先。門の前では、兄のとなりにねこもいる
        if (d < q.r && k < nd) {
          nd = k;
          near = q;
        }
      }
    if (near !== this.near) {
      this.near = near;
      if (near) {
        const n = near;
        hud.setAction(n.id, n.label, n.icon, () => void this.use(n));
      } else hud.clearAction();
    }
    for (const q of this.spots) {
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      const show = !this.busy && (!q.when || q.when()) && (q.goal ? d < 14 : q.id !== this.palId && !q.quiet && d < 7 && d > q.r * 0.6);
      hud.pin(q.id, show ? (q.top ? _v.copy(q.top).setY(stage.rise(q.top.x, q.top.z) + q.top.y) : _v.set(q.x, stage.rise(q.x, q.z) + q.h, q.z)) : null, q.icon, !q.goal);
    }

    // 目線: 近くの気になるものを見る
    this.idleT += dt;
    if (!this.busy) {
      const b = this.toys.ball.pos, bd = stage.ball.visible ? Math.hypot(b.x - p.x, b.z - p.z) : 99;
      const dd = this.o.brother ? Math.hypot(daniele.root.position.x - p.x, daniele.root.position.z - p.z) : 99;
      if (near && near.id !== this.palId) frank.lookAt = near.top ? this.look.copy(near.top).setY(stage.rise(near.top.x, near.top.z) + near.top.y * 0.7) : this.look.set(near.x, stage.rise(near.x, near.z) + near.h * 0.6, near.z);
      else if (dd < 3.2) frank.lookAt = daniele;
      else if (bd < 2.6) frank.lookAt = this.look.copy(stage.ball.position);
      else frank.lookAt = null;
      frank.lookWeight = sp > 0.5 ? 0.45 : 1;
      if (this.idleT > 0) frank.mood = sp > 0.7 ? 'grin' : sp > 0.2 ? 'smile' : 'normal';
      const see = dd < 6.5;
      // 遠い街角からは見えない兄に、手間をかけない
      if (this.o.brother) daniele.setVisible(dd < 45 && this.brotherSeen);
      daniele.lookAt = see ? frank : null;
      if (dd < 4.2 && !this.greeted && this.moved > 0.5) {
        this.greeted = true;
        daniele.play('wave1');
        daniele.mood = 'smile';
        if (this.o.onDaniele) hud.bubble('フランク！', () => daniele.headPosition().add(new THREE.Vector3(0, 0.42, 0)), 1.8);
        this.app.woof(this.palId, 0.6);
      }
      // 兄も、見られている間は少しだけ体を向ける
      if (see && !daniele.busy) {
        const ty = Math.atan2(p.x - daniele.root.position.x, p.z - daniele.root.position.z);
        let df = ty - daniele.yaw;
        df = ((df + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        if (Math.abs(df) > 0.75) this.turnT = 0.5;
        if (this.turnT > 0) {
          this.turnT -= dt;
          daniele.yaw += clamp(df * 5, -3, 3) * dt;
        }
      }
    }

    this.ringT += dt;
    this.ring.visible = this.ringT < 0.7 || this.walker.walking;
    if (this.ring.visible) {
      const k = smooth(0, 0.3, this.ringT);
      this.ring.scale.setScalar(1.5 - 0.5 * k + (this.walker.walking ? Math.sin(this.ringT * 7) * 0.06 : 0));
      (this.ring.material as THREE.MeshBasicMaterial).opacity = this.walker.walking ? 0.85 : 0.85 * smooth(0.7, 0.35, this.ringT);
    }
    this.saveT += dt;
    if (this.saveT > 4 && sp < 0.1 && !this.busy) {
      this.saveT = 0;
      this.app.persist(true);
    }
  }
  private turnT = 0;

  suspend(): void {
    const { frank } = this.app.stage, p = frank.root.position;
    setPlace(this.app.save.data, this.app.stage.world.city, { x: +p.x.toFixed(2), z: +p.z.toFixed(2), yaw: +frank.yaw.toFixed(2) });
  }

  exit(): void {
    this.input.dispose();
    this.walker.halt();
    this.toys.dispose();
    this.app.audio.silenceAmbience();
    this.ring.removeFromParent();
    this.ring.geometry.dispose();
    (this.ring.material as THREE.Material).dispose();
    const cs = this.app.stage.world.colliders, b = this.brotherBox, i = b ? cs.indexOf(b) : -1;
    if (b && i >= 0) {
      cs.splice(i, 1);
      this.nav.refresh(...b.c, BROTHER_R);
    }
    this.app.stage.ball.visible = true;
    this.app.props.lead(null);
    this.app.hud.clearAction();
    this.app.hud.clearPins();
    this.app.hud.setGoal(null);
    this.app.hud.setMap(null);
    this.app.hud.setButtons([]);
    this.app.hud.show(false);
    this.app.stage.frank.onStep = undefined;
    this.app.stage.frank.lookAt = null;
    this.pal.lookAt = null;
  }
}
