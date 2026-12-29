import * as THREE from 'three';
import { clamp, smooth } from '../core/math';
import { CHATS, FINDS, INSPECT } from '../data/rome';
import type { IconName } from '../ui/dom';
import type { Line } from '../ui/talk';
import { WalkInput } from '../world/input';
import { Toys } from '../world/toys';
import { Walker } from '../world/walker';
import type { App, Mode } from './app';

interface Spot {
  id: string;
  x: number;
  z: number;
  /** 反応する距離 */
  r: number;
  /** 印の高さ */
  h: number;
  label: string;
  icon: IconName;
  run: () => Promise<void> | void;
  when?: () => boolean;
  /** 近づくまで印を出さない */
  quiet?: boolean;
}

export interface WalkOptions {
  at?: { x: number; z: number; yaw: number };
  goal?: string | null;
  /** 兄に話しかけたとき。無ければ世間話 */
  onDaniele?: () => Promise<void> | void;
  onStation?: () => Promise<void> | void;
  onMenu: () => void;
  onNotebook: () => void;
  /** 兄の立ち位置 */
  brother?: { x: number; z: number; yaw: number };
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

  constructor(
    private app: App,
    private o: WalkOptions,
  ) {
    const { stage, save } = app;
    const { frank, daniele } = stage;
    this.input = new WalkInput(app.gfx.canvas);
    this.walker = new Walker(frank, stage.rome.colliders, stage.nav);
    this.toys = new Toys(stage, {
      sfx: (n, p) => app.audio.sfx(n, p),
      ambience: (n, l) => app.audio.ambience(n, l),
      on: (w, at) => this.onToy(w, at),
    });
    this.toys.goals = save.data.goals;
    stage.scene.add(this.toys.group);
    frank.onStep = (_s, run) => this.toys.step(frank.root.position.x, frank.root.position.z, run);
    const p = o.at ?? save.data.place ?? { x: -5.6, z: -1.2, yaw: 0.6 };
    const free = stage.nav.nearest(p.x, p.z) ?? { x: 0, z: 1 };
    frank.place(Math.hypot(free.x - p.x, free.z - p.z) < 0.3 ? p.x : free.x, Math.hypot(free.x - p.x, free.z - p.z) < 0.3 ? p.z : free.z, p.yaw);
    frank.setPose('idle', 0);
    frank.mood = 'normal';
    frank.setVisible(true);
    const b = o.brother ?? { x: 4.0, z: -3.0, yaw: -0.9 };
    daniele.place(b.x, b.z, b.yaw);
    daniele.setPose('idle', 0);
    daniele.mood = 'normal';
    daniele.speed = 0;
    // 兄は歩いて通り抜けられない
    this.brotherBox = { t: 'cyl', c: [b.x, b.z], r: 0.24 };
    stage.rome.colliders.push(this.brotherBox);
    stage.ball.visible = true;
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
    stage.scene.add(this.ring);
    this.spots = this.makeSpots();
    app.hud.show(true);
    app.hud.setButtons([
      { icon: 'book', aria: '旅の手帳', onTap: () => this.free(() => o.onNotebook()) },
      { icon: 'menu', aria: 'メニュー', onTap: () => this.free(() => o.onMenu()) },
    ]);
    app.hud.setGoal(o.goal ?? null);
    app.audio.bgm('rome_walk');
    app.gfx.targetFps = 60;
    if (o.tutorial) this.tutorial();
  }
  private brotherBox: { t: 'cyl'; c: [number, number]; r: number };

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
    const app = this.app, d = app.stage.daniele.root.position;
    const say = (id: string, find?: string) => async () => {
      await this.speak(INSPECT[id]);
      if (find) this.found(find);
    };
    const list: Spot[] = [
      { id: 'daniele', x: d.x, z: d.z, r: 1.45, h: 1.42, label: '話す', icon: 'talk', run: () => this.talkBrother() },
      { id: 'tree', x: -5.35, z: -5.75, r: 1.5, h: 1.6, label: 'ゆする', icon: 'hand', quiet: true, run: () => this.shake() },
      { id: 'bowls', x: -7.0, z: -2.76, r: 1.0, h: 0.7, label: 'のぞく', icon: 'search', quiet: true, run: say('bowls') },
      { id: 'house', x: -7.6, z: -1.35, r: 1.0, h: 1.5, label: '見る', icon: 'search', quiet: true, run: say('house') },
      { id: 'dome', x: -2.0, z: -7.6, r: 1.15, h: 1.25, label: 'ながめる', icon: 'eye', run: say('dome', 'dome') },
      { id: 'menu', x: 10.4, z: 0.17, r: 1.0, h: 1.25, label: '読む', icon: 'search', run: say('menu', 'maritozzo') },
      { id: 'table', x: 13.05, z: 0.95, r: 1.0, h: 1.1, label: 'のぞく', icon: 'search', run: say('table', 'suppli') },
      { id: 'radio', x: 12.2, z: -0.3, r: 0.95, h: 1.7, label: '聞く', icon: 'search', quiet: true, run: say('radio') },
      { id: 'poster', x: 17.0, z: -0.3, r: 0.9, h: 1.9, label: '読む', icon: 'search', quiet: true, run: say('poster') },
      { id: 'nasone', x: 24.6, z: -1.95, r: 1.05, h: 1.45, label: 'さわる', icon: 'hand', run: () => this.nasone() },
      { id: 'arena', x: 23.2, z: -6.2, r: 1.2, h: 1.25, label: 'ながめる', icon: 'eye', run: say('arena', 'arena') },
      { id: 'pine', x: 28.6, z: -4.2, r: 1.7, h: 1.6, label: '見上げる', icon: 'eye', quiet: true, run: say('pine') },
      { id: 'station', x: 31.4, z: 1.7, r: 1.4, h: 1.9, label: '駅へ', icon: 'ticket', run: () => (this.o.onStation ? this.hold(this.o.onStation) : say('station0')()) },
    ];
    return list;
  }

  private async hold(f: () => Promise<void> | void): Promise<void> {
    await f();
  }

  /** 会話。終わるまで歩きを止め、構図を寄せる */
  async speak(lines: Line[], cam = false): Promise<void> {
    this.busy = true;
    this.input.release();
    this.input.enabled = false;
    this.walker.halt();
    this.app.hud.clearAction();
    this.near = null;
    this.app.hud.show(false);
    if (cam) this.app.stage.rig.to(this.app.talkShot(this.app.stage.frank.root.position, this.app.stage.daniele.root.position), 0.8);
    await this.app.converse(lines);
    this.release();
  }
  release(): void {
    this.app.stage.frank.setPose('idle');
    this.app.stage.frank.mood = 'normal';
    this.app.stage.daniele.setPose('idle');
    this.app.stage.daniele.mood = 'normal';
    this.app.stage.rig.to(this.app.stage.follow.fn, 0.7);
    this.app.hud.show(true);
    this.input.enabled = true;
    this.busy = false;
  }

  private async use(s: Spot): Promise<void> {
    if (this.busy) return;
    this.walker.halt();
    const f = this.app.stage.frank, p = f.root.position;
    f.yaw = Math.atan2(s.x - p.x, s.z - p.z);
    this.app.audio.sfx('ui_open', { gain: 0.7 });
    await s.run();
  }

  private async talkBrother(): Promise<void> {
    const { frank, daniele } = this.app.stage;
    this.busy = true;
    this.input.release();
    this.input.enabled = false;
    this.app.hud.clearAction();
    await Promise.all([this.app.face(frank, daniele), this.app.face(daniele, frank)]);
    this.busy = false;
    if (this.o.onDaniele) {
      this.busy = true;
      this.app.hud.show(false);
      this.app.stage.rig.to(this.app.talkShot(frank.root.position, daniele.root.position), 0.8);
      await this.o.onDaniele();
      if (this.app.mode === this) this.release();
      return;
    }
    const n = this.app.save.data.flags.chat ?? 0;
    this.app.save.data.flags.chat = n + 1;
    await this.speak(CHATS[n % CHATS.length], true);
    this.app.save.save();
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
    const f = FINDS.find((x) => x.id === id);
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
      if (!this.busy && f.speed < 0.3) f.play('cheer');
      f.mood = 'joy';
      if (stage.daniele.root.position.distanceTo(at!) < 9) {
        stage.daniele.play('wave1');
        stage.daniele.mood = 'smile';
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
    for (const s of this.spots) {
      if (s.when && !s.when()) continue;
      const a = scr(_v.set(s.x, s.h * 0.95, s.z)), b = scr(_v.set(s.x, s.id === 'daniele' ? 0.1 : s.h * 0.35, s.z));
      if (a[2] > 1) continue;
      const t = clamp(((px - a[0]) * (b[0] - a[0]) + (py - a[1]) * (b[1] - a[1])) / Math.max(1, (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2), 0, 1);
      const d = Math.hypot(px - a[0] - (b[0] - a[0]) * t, py - a[1] - (b[1] - a[1]) * t);
      if (d < hd) {
        hd = d;
        hit = s;
      }
    }
    const f = stage.frank.root.position;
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
      const k = (s.r * 0.72) / d;
      // 目的の物の手前まで。届いたら自動で調べる
      if (this.walker.goTo(s.x + (f.x - s.x) * k, s.z + (f.z - s.z) * k, { stop: 0.1, onArrive: () => Math.hypot(s.x - f.x, s.z - f.z) < s.r + 0.25 && void this.use(s) })) this.mark(this.walker.target!);
      return;
    }
    _n.set((px / gfx.width) * 2 - 1, 1 - (py / gfx.height) * 2);
    _ray.setFromCamera(_n, cam);
    const g = _ray.ray.intersectPlane(_pl, _v);
    if (!g || g.distanceTo(cam.position) > 26) return;
    if (this.walker.goTo(clamp(g.x, -7.8, 31.6), clamp(g.z, -7.6, 4.8))) this.mark(this.walker.target!);
  }
  private mark(p: { x: number; z: number }): void {
    this.ring.position.set(p.x, 0.02, p.z);
    this.ringT = 0;
    this.app.audio.sfx('ui_toggle', { gain: 0.35 });
  }

  // ---------------------------------------------------------------- 毎こま

  update(dt: number): void {
    const { stage, hud } = this.app;
    const { frank, daniele, follow } = stage;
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
    this.toys.update(dt, p.x, p.z, sp);
    if (!this.busy) follow.update(dt, p, this.walker.vx, this.walker.vz);
    this.moved += sp * dt;

    // 近くにある調べられる物
    let near: Spot | null = null, nd = 1e9;
    if (!this.busy)
      for (const q of this.spots) {
        if (q.when && !q.when()) continue;
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        if (d < q.r && d - (q.id === 'daniele' ? 0.5 : 0) < nd) {
          nd = d;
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
      const show = !this.busy && (q.id === 'daniele' ? !!this.o.onDaniele && d < 14 : !q.quiet && d < 7 && d > q.r * 0.6);
      hud.pin(q.id, show ? _v.set(q.x, q.h, q.z) : null, q.icon, q.id !== 'daniele');
    }

    // 目線: 近くの気になるものを見る
    this.idleT += dt;
    if (!this.busy) {
      const b = this.toys.ball.pos, bd = Math.hypot(b.x - p.x, b.z - p.z), dd = Math.hypot(daniele.root.position.x - p.x, daniele.root.position.z - p.z);
      if (near && near.id !== 'daniele') frank.lookAt = this.look.set(near.x, near.h * 0.6, near.z);
      else if (dd < 3.2) frank.lookAt = daniele.headPosition(this.look);
      else if (bd < 2.6) frank.lookAt = this.look.copy(b);
      else frank.lookAt = null;
      frank.lookWeight = sp > 0.5 ? 0.45 : 1;
      if (this.idleT > 0) frank.mood = sp > 1.8 ? 'grin' : sp > 0.2 ? 'smile' : 'normal';
      const see = dd < 6.5;
      daniele.lookAt = see ? (this.brotherLook ??= new THREE.Vector3()).copy(frank.headPosition()) : null;
      if (dd < 4.2 && !this.greeted && this.moved > 0.5) {
        this.greeted = true;
        daniele.play('wave1');
        daniele.mood = 'smile';
        if (this.o.onDaniele) hud.bubble('フランク！', () => daniele.headPosition().add(new THREE.Vector3(0, 0.42, 0)), 1.8);
        this.app.audio.sfx('woof_daniele', { gain: 0.6 });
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
          daniele.speed = 0.26;
        } else daniele.speed = 0;
      } else daniele.speed = 0;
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
      this.suspend();
      this.app.save.soon();
    }
  }
  private brotherLook: THREE.Vector3 | null = null;
  private turnT = 0;

  suspend(): void {
    const { frank } = this.app.stage, p = frank.root.position;
    this.app.save.data.place = { x: +p.x.toFixed(2), z: +p.z.toFixed(2), yaw: +frank.yaw.toFixed(2) };
  }

  exit(): void {
    this.input.dispose();
    this.walker.halt();
    this.toys.dispose();
    this.app.audio.silenceAmbience();
    this.ring.removeFromParent();
    this.ring.geometry.dispose();
    (this.ring.material as THREE.Material).dispose();
    const cs = this.app.stage.rome.colliders, i = cs.indexOf(this.brotherBox);
    if (i >= 0) cs.splice(i, 1);
    this.app.hud.clearAction();
    this.app.hud.clearPins();
    this.app.hud.setGoal(null);
    this.app.hud.setButtons([]);
    this.app.hud.show(false);
    this.app.stage.frank.onStep = undefined;
    this.app.stage.frank.lookAt = null;
    this.app.stage.daniele.lookAt = null;
    this.app.stage.daniele.speed = 0;
  }
}
