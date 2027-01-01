// 大会のギャラリー。ラリーが続くほど、見物と音が増えていく。90回からは、みんなが息をのんで、100回で鐘が鳴る。
// 球と影のまわりには、何も出さない（奥か、両わきだけ）。画面はゆらさず、光らせない。
// はじめて映る物で引っかからないように、全部を幕の裏で一度描いておく（hide までは、全部出ている）。
import * as THREE from 'three';
import { AlleyCats } from '../characters/alleyCats';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AssetScope } from '../core/assets';
import { clamp, damp } from '../core/math';
import { Bunting, Confetti } from '../world/festa';
import { shared } from '../world/shaders';
import type { App } from './app';

/** 何回めから、何が始まるか */
export const STEPS = { cats: 20, flags: 30, claps: 40, wave: 50, paper: 60, friends: 80, hush: 90, hundred: 100 } as const;
/** 曲の熱い層の大きさ 0..1。10回から重なりはじめ、60回でいちばん上。90〜99回は、曲ごと引く */
export const heat = (n: number): number => (n >= STEPS.hush && n < STEPS.hundred ? 0 : clamp((n - 8) / 52, 0, 1));
/** 曲と観客の声の大きさ 0..1。息をのむ10回だけ、ほとんど消える */
export const hush = (n: number): number => (n >= STEPS.hush && n < STEPS.hundred ? 0.06 : 1);
/** 声援をかける回。負けた友だちの数だけ（2匹まで） */
export const calls = (friends: number): number[] => Array.from({ length: Math.min(2, friends) }, (_, i) => STEPS.friends + i * 5);

/** ねこの席（まん中からのずれ）。球の通り道の外 */
const SEATS = [
  { kind: 'sit', x: -2.15, z: -2.5, yaw: 0.5, size: 1.15 },
  { kind: 'loaf', x: -1.2, z: -2.95, yaw: 0.2, size: 1.15 },
  { kind: 'sit', x: 2.2, z: -2.5, yaw: -0.5, size: 1.1 },
] as const;

export interface GalleryOptions {
  bgm: string;
  /** 大会で負けた友だち。80回・85回に、ひと声かける */
  cheers: readonly string[];
  /** 応援団長。ことばは data/cup.ts の CAPTAINS */
  captain?: string | null;
  /** 先に読んでおいた、ねこ（Gallery.cats）。無くても遊べる */
  cats?: Cats | null;
}
interface Cats {
  gltf: GLTF;
  scope: AssetScope;
}

export class Gallery {
  private cats: AlleyCats | null = null;
  private flags: Bunting;
  private paper: Confetti;
  /** それぞれが出ている量 0..1 */
  private on = { cats: 0, flags: 0, paper: 0 };
  private n = 0;
  private best = 0;
  private showing = true;
  private eye = new THREE.Vector3();

  constructor(
    private app: App,
    private c: THREE.Vector3,
    private o: GalleryOptions,
    /** 声援を出す */
    private call: (who: string) => void,
  ) {
    const { stage, audio, save } = app;
    this.flags = new Bunting(c.x, c.z - 2.95);
    this.paper = new Confetti(save.data.settings.calm ? 50 : 200, c.x, c.z);
    stage.scene.add(this.flags.mesh, this.paper.points);
    if (o.cats) {
      this.cats = new AlleyCats(o.cats.gltf, SEATS.map((s) => ({ ...s, x: c.x + s.x, z: c.z + s.z })));
      this.cats.setFur(0);
      stage.scene.add(this.cats.root);
    }
    audio.setTension(0);
    audio.bgm(o.bgm, 0.6);
  }

  /** ねこを読む。組み合わせ表を見ている間に。読めなければ、ねこなしで遊べる */
  static async cats(): Promise<Cats | null> {
    const scope = new AssetScope('gallery');
    return scope.model('models/cats.glb').then((gltf) => ({ gltf, scope }), () => (scope.dispose(), null));
  }
  /** 幕が上がる。リハーサルで出していた物を引っこめる */
  hide(): void {
    this.showing = false;
    this.on = { cats: 0, flags: 0, paper: 0 };
  }

  /** ラリーが n 回になった。mine: フランクが蹴った */
  rally(n: number, mine: boolean): void {
    const { audio } = this.app, was = this.n, pass = (k: number) => was < k && n >= k;
    this.n = n;
    this.best = Math.max(this.best, n);
    const q = hush(n);
    audio.setTension(heat(n));
    if (pass(STEPS.hush)) audio.sfx('cup_gasp');
    audio.quiet(q, n >= STEPS.hundred ? 0.05 : 0.5);
    audio.ambience('crowd_loop_small', q < 1 ? 0 : clamp((n - 2) / 8, 0, 0.9));
    audio.ambience('crowd_loop_big', q < 1 ? 0 : clamp((n - 8) / 42, 0, 1));
    // 手びょうしは、相手が蹴るときだけ。自分が蹴る音には重ねない
    if (!mine && n >= STEPS.claps && q === 1) audio.sfx('cup_clap', { gain: clamp(0.5 + (n - STEPS.claps) / 40, 0.5, 1) });
    if (pass(STEPS.wave) || pass(70)) audio.sfx('cup_wave');
    else if (n > 0 && n % 10 === 0 && q === 1 && n < STEPS.hundred) audio.sfx('cheer', { gain: 0.6 + n / 200 });
    if (pass(STEPS.hundred)) audio.sfx('cup_bells');
    else if (n > STEPS.hundred && n % 10 === 0) audio.sfx('cheer');
    const i = calls(this.o.cheers.length).indexOf(n);
    if (i >= 0) this.call(this.o.cheers[i]);
  }
  /** 鳩の数 */
  get birds(): number {
    return 2 + Math.floor(this.n * 0.8);
  }
  /** 球が落ちた。ねこと旗は、そのまま残る */
  drop(): void {
    const { audio } = this.app;
    audio.quiet(1, 0.8);
    audio.setTension(0);
    this.n = 0;
  }

  update(dt: number, ball: THREE.Vector3, px: number): void {
    const { on, n, best, cats, showing: all } = this, calm = this.app.save.data.settings.calm;
    const go = (k: keyof typeof on, to: number, speed: number) => (on[k] = all ? 1 : on[k] + clamp(to - on[k], -dt * speed, dt * speed));
    go('cats', best >= STEPS.cats ? 1 : 0, 1.1);
    go('flags', best >= STEPS.flags ? 1 : 0, 0.8);
    go('paper', (n >= STEPS.paper && n < STEPS.hush) || n >= STEPS.hundred ? 1 : 0, 0.7);
    if (cats) {
      // 奥から、ぴょこぴょこと出てくる
      cats.root.visible = on.cats > 0;
      if (cats.root.visible) {
        cats.cats.forEach((c, i) => {
          const s = SEATS[i], k = clamp(on.cats * 1.6 - i * 0.3, 0, 1), far = 1 - k;
          c.root.position.set(this.c.x + s.x * (1 + far * 0.9), Math.abs(Math.sin(far * Math.PI * 4)) * 0.16, this.c.z + s.z - far * 1.4);
          c.root.scale.setScalar(s.size * clamp(k * 4, 0.001, 1));
          const p = c.root.position;
          c.sunVis.value = 0.12 + 0.88 * this.app.stage.world.sunAt(p.x, p.z, 0.2);
        });
        cats.lookAt = this.eye.copy(ball);
        cats.update(dt);
      }
    }
    this.flags.update(dt, on.flags);
    this.paper.update(dt, on.paper, px, !all && n >= STEPS.hundred);
    // 窓の旗と、洗たく物が、ラリーにあおられる
    const wind = calm || n < STEPS.flags ? 1 : 1 + clamp((n - 26) / 24, 0, 1) * 2;
    shared.uWind.value += (wind - shared.uWind.value) * damp(1.4, dt);
  }

  dispose(): void {
    this.cats?.dispose();
    this.o.cats?.scope.dispose();
    this.flags.dispose();
    this.paper.dispose();
    shared.uWind.value = 1;
    this.app.audio.quiet(1, 0.3);
    this.app.audio.setTension(0);
  }
}
