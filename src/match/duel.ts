// 城の上の、さいごの一局だけの演出。いつもの幕も、題字も、声も、曲も無い所から始まり、
// 盤の上で起きたことだけが、音・目・モノクル・空を動かす。対局の進み方と強さには、いっさい触れない。
import * as THREE from 'three';
import type { Move, ThinkResult } from '../chess/types';
import type { Dog } from '../characters/dog';
import { parseUci } from '../chess/rules';
import { clamp } from '../core/math';
import { LENS_OFF } from '../data/finale';
import type { App } from '../game/app';
import { h, wait } from '../ui/dom';
import { faceUrl } from '../ui/talk';
import { PIECES } from '../world/gate';
import { boardAt, type Table } from './table';
import { SQ } from './board3d';
import { bit, heard, MEMORIES, type Memory, remember } from './memories';
import type { MatchSession } from './session';
import { watchBoard } from './seat';
import { Swell } from './swell';
import { VALUES } from './ui';

const STEMS = ['finale_low', 'finale_mid', 'finale_theme'];
/** だれも指さなくても、時計がこれだけ鳴ったら、曲が入る（秒）。8小節 */
const ALONE = 16;
/** さいごの一局が近い。曲と、兄の考える係を、先に取り寄せておく。向かい合ってからだと、弱い電波では、どちらも十数秒おくれる */
export function summon(app: App): void {
  app.engine.warm();
  app.audio.prefetch(...STEMS);
}
/** 幕の裏で。曲を開いておく */
export function rouse(app: App): void {
  app.audio.prime(...STEMS);
}
/** 形勢がこれより動いたら、兄がモノクルにふれる。これより良ければ、外す（センチポーン） */
const STIR = 80, LOSING = 350;
/** 空が変わりはじめる手と、変わりおわる手（両方の手を数えて） */
const DUSK_FROM = 14, DUSK_TO = 76;

/** 空の進みぐあい 0..1 */
export const duskAt = (ply: number): number => clamp((ply - DUSK_FROM) / (DUSK_TO - DUSK_FROM), 0, 1);

export class Duel {
  private evals = new Map<number, number>();
  private last = 0;
  private swell = new Swell();
  private nudged = -9;
  private losing = 0;
  private off = false;
  /** 時計。さいごに鳴らした番号と、そこからの秒。曲がまだ無くて、自分で数えているか */
  private beat = -1;
  private sec = 0;
  private alone = true;
  private live = true;
  /** 時計だけの時間（秒） */
  private still = 0;
  private dusk: number;
  /** 兄が、つぎに動かすつもりの駒 */
  private next: number | null = null;
  private faces = h('div', { class: 'mem-at' });

  constructor(
    private app: App,
    private s: MatchSession,
    private d: Dog,
    host: HTMLElement,
    private say: (text: string, sec: number) => void,
  ) {
    host.append(this.faces);
    app.audio.stems(STEMS);
    this.dusk = duskAt(s.game.ply);
    app.stage.evening(this.dusk);
    this.swell.rest(this.count());
    this.stack();
  }

  private get mask(): number {
    return this.app.save.data.flags.notes ?? 0;
  }
  private count(): { ply: number; men: number } {
    const m = this.s.game.material(), n = (x: Record<string, number>) => x.n + x.b + x.r + x.q;
    return { ply: this.s.game.ply, men: n(m.w) + n(m.b) };
  }
  /** 七つの音がそろったら、さいごまで全部 */
  private stack(): void {
    this.app.audio.depth(heard(this.mask).length === MEMORIES.length ? 3 : this.swell.depth);
  }
  /** どちらかの駒が、盤に下りた。音が重なるのは、この瞬間 */
  landed(m: Move): void {
    if (!this.live) return;
    this.swell.move({ ...this.count(), taken: m.captured && VALUES[m.captured], check: m.check, promoted: !!m.promotion });
    this.stack();
  }

  /** 兄が読みおわって、指すまで。ねらいの駒、行き先、その先の駒へと、目と耳が動く */
  async ponder(r: ThinkResult, table: Table): Promise<void> {
    const at = [r.pv[0] ?? r.uci, r.pv[2]].filter((u): u is string => !!u).flatMap((u) => [parseUci(u).from, parseUci(u).to]);
    for (const sq of at.slice(0, 3)) {
      if (!this.live) return;
      watchBoard(this.app, this.d, table, sq);
      this.d.perk();
      await wait(330);
    }
  }
  /** 兄が指した。think が無ければ、続きから始めたとき */
  answered(think: ThinkResult | undefined, mine: number): void {
    const { s } = this, ply = s.game.ply;
    this.next = think?.pv[2] ? parseUci(think.pv[2]).from : null;
    if (think && !think.fromBook) {
      this.evals.set(ply, mine);
      this.lens(mine, ply);
      this.swell.judge(mine);
      this.last = mine;
    }
    const found = remember(s.saved.startFen, s.game.uciMoves(), s.me, this.evals).filter((m) => !(this.mask & bit(m)));
    if (found.length) void this.ring(found);
  }
  /** 番を待つ間、目が向く所。つぎに動かすつもりの駒 */
  get glance(): number | null {
    return this.next !== null && this.s.game.pieceAt(this.next)?.color === this.s.foe ? this.next : null;
  }

  private lens(mine: number, ply: number): void {
    const { stage } = this.app, { lens, scene } = stage;
    if (this.off || !lens.on) return;
    this.losing = mine > LOSING ? this.losing + 1 : 0;
    if (this.losing >= 2) {
      this.off = true;
      setTimeout(() => {
        if (!this.live) return;
        this.app.audio.sfx('lens_down');
        // 兄の手もと。盤のふちの外、石の机の上
        const v = stage.venue(this.s.saved.venue ?? 'terrace');
        lens.rest(scene, boardAt(v).add(new THREE.Vector3(-2.7 * SQ, -0.3 * SQ + 0.004, -4.92 * SQ)));
        this.say(LENS_OFF, 3.4);
      }, 1300);
      return;
    }
    if (mine > STIR && mine - this.last > 45 && ply - this.nudged >= 6) {
      this.nudged = ply;
      setTimeout(() => this.live && lens.on && lens.nudge(), 900);
    }
  }

  /** 曲の、つぎの区切り（秒）まで待つ。曲が無ければ、待たない */
  private async until(step: number): Promise<void> {
    const t = this.app.audio.stemTime;
    if (t !== null) await wait((Math.ceil(t / step) * step - t) * 1000);
  }
  /** 門で鳴った、あの音と、その友だちの顔。曲の拍に乗せる */
  private async ring(found: Memory[]): Promise<void> {
    await wait(1000);
    for (const m of found) {
      await this.until(0.5);
      if (!this.live) return;
      const i = MEMORIES.indexOf(m);
      this.app.save.data.flags.notes = this.mask | bit(m);
      this.app.save.soon();
      this.app.audio.sfx('floor_note', { index: i + 1, gain: 1.15 });
      const el = h('div', { class: 'mem', data: { who: m }, style: { '--c': PIECES[i][1] } }, h('img', { src: faceUrl(m, 'win'), alt: '' }));
      this.faces.append(el);
      setTimeout(() => el.remove(), 1500);
      await wait(1100);
    }
    if (heard(this.mask).length < MEMORIES.length) return;
    // 七つそろうと、旅の8段が1小節でひとつながりになり、つぎの小節から、全部の音が重なる
    await this.until(2);
    if (!this.live) return;
    for (let i = 0; i < 8; i++) this.app.audio.sfx('floor_note', { index: i, gain: 0.9, delay: 0.25 * i });
    await wait(300);
    if (this.live) this.stack();
  }

  update(dt: number): void {
    if (!this.live) return;
    const { app } = this;
    app.audio.ambience('amb_wind', 0.85);
    this.tick(dt);
    if (!this.swell.depth && (this.still += dt) > ALONE) {
      this.swell.wake(this.count());
      this.stack();
    }
    const to = duskAt(this.s.game.ply);
    if (Math.abs(to - this.dusk) > 0.0005) app.stage.evening((this.dusk += (to - this.dusk) * Math.min(1, dt * 0.5)));
  }

  /** 時計。曲が用意できたら、曲の秒にぴったり合わせる（1秒 = 2拍）。それまでは、自分で数える */
  private tick(dt: number): void {
    const { audio } = this.app, t = audio.stemTime;
    this.sec += dt;
    if (t === null) {
      if (this.sec >= 1) this.strike(this.beat + 1);
      this.alone = true;
      return;
    }
    // 少し先まで予約しておくと、こまがゆれても、拍はゆれない
    const n = Math.floor(t + 0.3);
    if (this.alone) {
      this.alone = false;
      this.beat = this.sec < 0.55 ? n : n - 1; // 鳴らしたばかりなら、ひとつ待つ
    }
    if (n <= this.beat) return;
    // 大きく止まっていて、拍を過ぎてしまったら、鳴らさない
    if (t - n > 0.06) this.beat = n;
    else this.strike(n, Math.max(0, n - t));
  }
  /** 偶数がチク、奇数がタク */
  private strike(n: number, delay = 0): void {
    this.beat = n;
    this.sec = 0;
    const hi = n % 2 === 0;
    this.app.audio.sfx('clock_tick', { gain: hi ? 0.9 : 0.65, rate: hi ? 1 : 0.9, delay });
  }

  /** 決着。勝ったときは、音がぜんぶ止まり、倒れたキングの横に、モノクルを置く */
  async close(win: boolean, table: Table): Promise<void> {
    const { audio, stage } = this.app, { lens, scene } = stage;
    this.live = false;
    this.faces.remove();
    audio.ambience('amb_wind', win ? 0 : 0.85);
    audio.bgm(null, win ? 0.25 : 3);
    if (!win) return wait(1500);
    this.app.vibrate(40);
    await wait(1500);
    const king = this.s.game.kingSquare(this.s.foe), p = table.b3.world(king), side = p.x > boardAt(table.venue).x ? -1 : 1;
    if (table.view === '2d') table.view = '3d';
    table.mark({});
    table.b3.only(king);
    stage.rig.to((tall) => ({ eye: new THREE.Vector3(p.x, p.y + 0.86, p.z + 0.5), at: new THREE.Vector3(p.x - side * 0.02, p.y, p.z + 0.05), fov: tall ? 46 : 30 }), 1.4);
    watchBoard(this.app, this.d, table, king);
    await wait(1500);
    table.b3.topple(king, -side);
    await wait(420);
    audio.sfx('piece_place', { gain: 0.8 });
    await wait(1100);
    lens.rest(scene, p.clone().add(new THREE.Vector3(side * SQ * 0.95, 0.004, 0.02)));
    lens.flash();
    audio.sfx('lens_down');
    await wait(2200);
  }
  /** 場面を離れる */
  dispose(): void {
    this.live = false;
    this.faces.remove();
    this.app.audio.ambience('amb_wind', 0);
  }
}
