// 終章。旅を終えた翌朝の庭。カメラも、2匹の立つ所も、はじまりの朝（Story.opening）とそっくり同じにしてある。
// どこまで見たかは記録（flags）だけで決まる。home: 朝の話を聞いた。sworn: 「やる！」と答えた。
import { CITY, ROUTE } from '../cities';
import { type City, CITIES } from '../data/cities';
import {
  ALL, ALL_NOTES, DAWN, DAWN_RADIO, KEYS, NEVER, NOT_YET, SHALL_WE, souvenirs, type Souvenir, TITLE, WAS_IT, YES,
} from '../data/finale';
import { FRIENDS } from '../data/friends';
import { FINDS } from '../data/rome';
import type { SaveData } from '../core/save';
import { pieceIcon } from '../match/board2d';
import { button, fresh, h, leave, wait } from '../ui/dom';
import type { Line } from '../ui/talk';
import { shot } from '../world/camera';
import { PIECES } from '../world/gate';
import { Walker } from '../world/walker';
import type { App } from './app';
import { SceneMode } from './scene';

/** はじまりの朝と同じ、2匹の立つ所と、遠くからの構図 */
export const FIRST = { frank: { x: -5.7, z: -1.15, yaw: 1.35 }, daniele: { x: -4.75, z: -1.0, yaw: -1.75 } } as const;
export const FAR = () => shot(-4.9, 2.4, 6.2, -4.6, 2.3, -2.2, 46);
/** 庭から路地へ出る口。城へは、ここから町を通っていく */
const WAY_OUT = { x: 10.2, z: 1.2 };

/** モノクルをかけたあとの、兄の向き。フランクと、見ている人の間 */
export const TOWARD = -0.62;

/** みやげ話の中身を、手帳の記録から */
export function souvenirOf(d: Pick<SaveData, 'tally' | 'found'>): Souvenir {
  const best = Object.keys(FRIENDS)
    .filter((id) => id !== 'daniele' && d.tally[id]?.win && d.tally[id]?.best)
    .map((id) => ({ name: FRIENDS[id].name, moves: d.tally[id].best! }))
    .sort((a, b) => a.moves - b.moves)[0] ?? null;
  // 食べた物は、いちばんあとに見つけた1つ
  const eaten = [...FINDS, ...ROUTE.flatMap((c) => CITY.get(c)?.finds ?? [])].filter((f) => f.kind === 'gourmet' && d.found[f.id]);
  const food = eaten.sort((a, b) => d.found[b.id] - d.found[a.id])[0]?.name ?? null;
  return { best, food };
}

/** 兄がひとりで話す間、フランクは下を向かない。曲と環境音の世話も、ここで */
export class Finale {
  constructor(private app: App) {}
  private get lens() {
    return this.app.stage.lens;
  }
  private get d(): SaveData {
    return this.app.save.data;
  }

  /** 城の上で、まだ決着がついていないか。町が静まりかえり、兄がモノクルをかけている間 */
  get hushed(): boolean {
    return this.d.city === 'roma' && this.d.step === 'final';
  }
  /** 旗と、兄の右目を、いまの記録に合わせる。place は、兄が本気で向かい合う場面か */
  dress(earnest = false): void {
    const { d } = this, { world, daniele } = this.app.stage;
    this.app.stage.evening(0);
    world.furl(d.step === 'final' || !!d.flags.summer);
    const on = earnest || (this.hushed && !!(d.flags.home || d.flags.gate));
    if (on !== this.lens.on) this.lens.wear(on ? daniele : null);
  }

  // ---------------------------------------------------------------- 終わったはずの朝

  /** lines は、前の街から帰るまでの語り。幕は、呼んだ側が下ろして、上げる */
  async raise(lines: readonly string[]): Promise<void> {
    const { app } = this, { frank, daniele, rig, ball } = app.stage;
    app.setMode(() => new SceneMode());
    app.audio.bgm(null, 0.8);
    app.audio.silenceAmbience();
    // 帰りの語りの間に、庭と、兄の2つめの顔を用意する
    for (const f of ['radio_smile', 'daniele-ex_smile', 'daniele-ex_thinking', 'daniele-ex_check']) new Image().src = `./assets/portraits/${f}.webp`;
    const told = app.narrate([...lines, ...DAWN], { skip: false });
    await app.stage.go('roma', 'garden').finally(() => told);
    this.dress();
    app.props.read();
    frank.place(FIRST.frank.x, FIRST.frank.z, FIRST.frank.yaw);
    daniele.place(FIRST.daniele.x, FIRST.daniele.z, FIRST.daniele.yaw);
    for (const x of [frank, daniele]) {
      x.stopShot();
      x.setPose('idle', 0);
      x.setVisible(true);
      x.mood = 'normal';
    }
    frank.lookAt = daniele;
    daniele.lookAt = frank;
    ball.visible = false;
    app.audio.bgm('talk_warm', 2.4);
    app.audio.ambience('birds_loop', 0.8);
    rig.to(FAR, 0);
  }

  /** 幕が上がってから。申し込みを聞くところまで。答えを返す */
  async dawn(): Promise<boolean> {
    const { app, d } = this, { frank, daniele, rig } = app.stage, near = app.talkShot(frank.root.position, daniele.root.position);
    rig.to(near, 3.6);
    await wait(3800);
    await app.converse(souvenirs(souvenirOf(d)));
    // ラジオは、話のとぎれ目に、ふと聞こえてくる
    app.audio.ambience('radio_murmur', 0.55);
    await wait(900);
    await app.converse(DAWN_RADIO.map((l, i): Line => (i === 0 ? { ...l, act: () => void (frank.perk(), daniele.perk()) } : l)));
    app.audio.ambience('radio_murmur', 0);
    await wait(500);
    await app.converse(ALL_NOTES);
    await app.converse([{ ...ALL, act: () => this.silence() }]);
    await this.putOn();
    d.flags.home = 1;
    app.save.save();
    app.props.read();
    return this.ask(true);
  }

  /** 曲が、節のとちゅうで切れる。鳥もやむ */
  private silence(): void {
    this.app.audio.bgm(null, 0.03);
    this.app.audio.silenceAmbience();
  }
  /** 時計の音だけが3秒。兄がうつむき、箱が開いて、鎖が鳴る。顔を上げると、銀のモノクル */
  private async putOn(): Promise<void> {
    const { app } = this, { audio } = app, { frank, daniele, rig } = app.stage;
    daniele.mood = 'normal';
    daniele.setPose('idle', 0.5);
    frank.mood = 'normal';
    for (let i = 0; i < 3; i++) {
      audio.sfx('clock_tick', { gain: 2, rate: 0.82 });
      await wait(1000);
    }
    daniele.lookAt = null;
    daniele.gaze = [0, -1];
    daniele.setPose('sad', 0.55);
    daniele.mood = 'normal';
    await wait(900);
    audio.sfx('box_open');
    await wait(800);
    audio.sfx('chain');
    await wait(650);
    this.lens.wear(daniele);
    await wait(450);
    // 顔を上げて、こちらを見る。横顔のままだと、右目は鼻のむこうにかくれる
    daniele.gaze = null;
    daniele.lookAt = rig.cam.position;
    daniele.setPose('idle', 0.8);
    daniele.mood = 'bold';
    await app.turn(daniele, TOWARD, 0.6);
    await wait(200);
    this.lens.flash();
    frank.mood = 'surprise';
    frank.perk();
    await wait(1100);
  }

  /** 「……一局、どうだ？」。何度でも聞ける。やると答えたら true */
  async ask(first = false): Promise<boolean> {
    const { app } = this;
    if (first) {
      await app.converse([NEVER]);
      await wait(2000);
    }
    for (let asked = false; ; asked = true) {
      const c = await app.talk.choose({ ...SHALL_WE, act: () => app.act({ ...SHALL_WE, act: undefined }) }, [
        { label: 'やる！', value: 'yes' as const },
        ...(asked ? [] : [{ label: '……いままでの、\n本気じゃなかったの？', value: 'was' as const }]),
        { label: 'またあとで', value: 'later' as const },
      ]);
      if (c === 'was') {
        await app.converse(WAS_IT);
        await wait(900);
        continue;
      }
      if (c === 'later') await app.converse(NOT_YET);
      return c === 'yes';
    }
  }

  /** 城の上で向かい合う。旅のあとの一局でも、話しかけたときに、かける */
  async greet(lines: Line[]): Promise<void> {
    if (!this.lens.on) {
      this.app.audio.bgm(null, 0.4);
      await this.app.talk.close();
      this.app.audio.sfx('chain');
      await wait(500);
      this.lens.wear(this.app.stage.daniele);
      this.lens.flash();
      await wait(500);
    }
    await this.app.converse(lines);
  }

  /** 兄は、先に行く。町のほうへ遠ざかる背中を、フランクが見送る。手帳を開くと、七つの駒が光る */
  async accept(): Promise<void> {
    const { app, d } = this;
    await app.converse(YES);
    this.goAhead();
    d.flags.sworn = 1;
    app.save.save();
    await wait(2700);
    await app.converse(KEYS);
    await this.title();
  }

  /** 兄が、庭の右の口へ歩いていく。フランクが道をふさいでいたら、わきを通る。つぎの幕が下りるまで、止まらない */
  private goAhead(): void {
    const { app } = this, { frank, daniele, world, nav, rig } = app.stage, f = frank.root.position, p = daniele.root.position;
    const walker = new Walker(daniele, [...world.colliders, { t: 'cyl', c: [f.x, f.z], r: 0.3 }], nav);
    app.setMode(() => new SceneMode((dt) => walker.update(dt, 0, 0), () => {
      walker.halt();
      frank.lookAt = null;
    }));
    daniele.lookAt = null;
    daniele.mood = 'bold';
    daniele.setPose('idle');
    frank.lookAt = daniele;
    const pace = 0.6, out = () => void walker.goTo(WAY_OUT.x, WAY_OUT.z, { pace });
    const shut = f.x > p.x && f.x < p.x + 3 && Math.abs(f.z - p.z) < 0.9;
    if (shut) walker.goTo(f.x, f.z + (f.z < p.z ? 1 : -1), { stop: 0.3, pace, onArrive: out });
    else out();
    // フランクも、そちらへ向き直る。弟の肩ごしに。縦の画面では、まうしろの少し上から
    void app.turn(frank, Math.atan2(WAY_OUT.x - f.x, WAY_OUT.z - f.z), 0.9);
    const x = Math.max(-7.5, f.x - 1.9);
    rig.to((portrait) => (portrait ? shot(x, 1.75, f.z + 0.22, f.x + 2.2, 0.55, f.z + 0.3, 56) : shot(x, 1.3, f.z + 1.05, f.x + 3, 0.72, f.z + 0.1, 40)), 1.2);
  }

  /** 手帳の頁。くぼみと同じ順に七つの駒がともり、いちばん下に「七つ、そろった」 */
  private async title(): Promise<void> {
    const { app } = this, towns = CITIES.slice(1);
    const men = PIECES.map(([type, color], i) => h('li', { style: { '--c': color, '--i': String(i) } }, pieceIcon(type as 'p', 'w'), h('small', null, (towns[i] as City).name)));
    app.audio.sfx('page_turn');
    await new Promise<void>((next) => {
      const el = h('div', { class: `keys${app.save.data.settings.calm ? ' calm' : ''}`, data: fresh(), role: 'dialog', 'aria-label': TITLE[0] },
        h('div', { class: 'page' }, h('ul', { 'aria-label': '友だちにもらった七つの駒' }, men), h('div', { class: 'head' }, h('small', { lang: 'it' }, TITLE[1]), h('b', null, TITLE[0]))),
        button('城へ', { class: 'orange', id: 'keys-go', onTap: () => void leave(el, 260).then(next) }));
      app.ui.append(el);
      men.forEach((_, i) => setTimeout(() => el.isConnected && app.audio.sfx('idea', { gain: 0.16, rate: 0.8 }), 500 + i * 260));
    });
  }
}
