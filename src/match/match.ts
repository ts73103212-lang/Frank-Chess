import * as THREE from 'three';
import type { Color, EndReason, Move, Square, ThinkResult } from '../chess/types';
import { parseUci } from '../chess/rules';
import type { BgmName } from '../audio/audio';
import type { Dog } from '../characters/dog';
import type { SavedGame } from '../core/save';
import { isCat } from '../characters/coat';
import { FOES, type Foe } from '../data/foes';
import type { App, Mode } from '../game/app';
import { button, h, icon, leave, uiSound, wait } from '../ui/dom';
import { confirmBox, keptNote, openSettings, sheet, type Sheet } from '../ui/menus';
import { shot } from '../world/camera';
import { PIECE_NAME } from './board2d';
import { type Marks } from './board3d';
import { Duel } from './duel';
import { MatchSession, type MatchResult, type SessionEvent } from './session';
import { leaveSeats, meetEyes, seatDogs, seatedShot, watchBoard } from './seat';
import { Table } from './table';
import { Coach, cutIn, pickPromotion, Plate, Say, VALUES } from './ui';
import { NO_LESSON } from '../data/finale';
import { suggestText, threatText, warnText } from './words';

export interface MatchEnd {
  result: MatchResult;
  reason: EndReason;
  moves: string[];
  startFen?: string;
  me: Color;
  undos: number;
  hints: number;
}
export interface MatchOptionsUi {
  saved: SavedGame;
  /** 決着の瞬間。戦績はここで書く */
  onOver?: (r: MatchEnd) => void;
  /** 演出が終わって、結果の画面へ移るとき */
  onEnd: (r: MatchEnd) => void;
  /** 中断して戻る。記録は残る */
  onQuit: () => void;
  /** 再開した局か */
  resumed?: boolean;
  /** 前の幕が上がるまで、始まりの動きを待つ */
  curtain?: Promise<void>;
  /** 勝ったとき、勝ちの音楽も結果の札も出さず、すわったまま、つぎの場面（旅の終わり）へ渡す */
  hush?: boolean;
  /** 城の上の、さいごの一局。声も助言も曲も無く、演出は duel.ts が受けもつ */
  duel?: boolean;
}

/** さいごの一局で、兄の頭のまん中を、画面の上から、これより下に置く(px) */
const FACE = 78;
const pickOne = <T>(l: readonly T[]): T => l[(Math.random() * l.length) | 0];

export class MatchMode implements Mode {
  readonly name = 'match';
  readonly s: MatchSession;
  /** 相手の名前や声と、舞台の上のその子 */
  private foe: Foe;
  private d: Dog;
  private duel: Duel | null = null;
  table!: Table;
  private ui = h('div', { class: 'layer mt' });
  private foeP: Plate;
  private meP: Plate;
  private state = h('div', { class: 'mt-state', role: 'status' });
  private say: Say;
  private coach: Coach;
  private tools: Record<'threat' | 'hint' | 'undo' | 'view' | 'resign', HTMLButtonElement>;
  private last: [Square, Square] | null = null;
  private extra: Marks = {};
  private hintFor: { ply: number; uci: string; stage: number; text: string } | null = null;
  private pendingLand: (() => void) | null = null;
  private checks = 0;
  private lead = 0;
  private idle = 0;
  private spoke = 0;
  private quiet = 0;
  private closed = false;
  private intro = true;
  private ticked = 99;
  private menuOpen = false;
  private menu: Sheet | null = null;
  private frankOff = 0;
  /** 描画や計測のための、直近の思考 */
  lastThink: ThinkResult | null = null;
  thinkMs: number[] = [];
  private foeSince = 0;
  /** いま流れている表情の大写し。助言の窓と重ねない */
  private cut: Promise<void> = Promise.resolve();

  constructor(
    private app: App,
    private o: MatchOptionsUi,
  ) {
    this.s = new MatchSession({ saved: o.saved, engine: app.engine, onSave: (g) => app.setGame(o.saved.mode, g) });
    this.s.on = (e) => this.onEvent(e);
    this.foe = FOES[o.saved.opponent];
    const v = app.stage.venue(o.saved.venue ?? 'garden');
    this.foeP = new Plate(this.foe.id, this.foe.name);
    this.meP = new Plate('frank', 'フランク');
    this.say = new Say(this.ui, () => this.sayTop());
    this.coach = new Coach(this.ui, () => this.coachPlace());
    const tool = (label: string, ic: Parameters<typeof icon>[0], run: () => void, sfx = 'ui_tap') => {
      const b = h('button', { class: 'tool', type: 'button' }, icon(ic), h('span', null, label));
      let t = 0;
      b.addEventListener('click', () => {
        if (performance.now() - t < 300) return;
        t = performance.now();
        uiSound(sfx);
        run();
      });
      return b;
    };
    this.tools = {
      threat: tool('狙いは？', 'eye', () => void this.askThreat()),
      hint: tool('ヒント', 'bulb', () => void this.askHint()),
      undo: tool('待った', 'undo', () => this.takeBack()),
      view: tool('真上から', 'grid', () => this.toggleView(), 'ui_toggle'),
      resign: tool('投了', 'flag', () => void this.askResign()),
    };
    this.tools.resign.id = 'resign';
    const g = o.saved.options;
    const teach = !o.duel;
    const list = [teach && g.hints ? this.tools.threat : null, teach && g.hints ? this.tools.hint : null, teach && g.undo ? this.tools.undo : null, this.tools.view, this.tools.resign];
    this.ui.append(
      h('div', { class: 'mt-top' }, this.foeP.root, button(null, { class: 'paper round', icon: 'menu', aria: 'メニュー', onTap: () => this.openMenu(), id: 'match-menu' })),
      h('div', { class: 'mt-bottom' }, h('div', { class: 'mt-me' }, this.meP.root, this.state), h('div', { class: 'mt-tools' }, list)),
    );
    this.ui.hidden = true;
    app.ui.prepend(this.ui);
    this.d = seatDogs(app, v, this.foe)!;
    app.stage.rig.to(seatedShot(v), 0);
    if (o.duel) {
      this.ui.classList.add('mt-duel');
      this.foeP.face = 'check';
      this.duel = new Duel(app, this.s, this.d, this.ui, (t, sec) => this.say.show(t, sec));
      this.s.pace = (r) => (this.table ? this.duel!.ponder(r, this.table) : undefined);
      app.gfx.onResize = () => this.layout();
      return;
    }
    const own = v.id === 'terrace' ? 'terrace' : (this.foe.bgm ?? (isCat(this.foe.id) ? 'cats' : null));
    app.audio.matchBgm((own ?? undefined) as BgmName | undefined);
    app.gfx.onResize = () => this.layout();
  }

  /** 駒の用意ができたら始める */
  async begin(): Promise<void> {
    this.table = await Table.create(this.app, this.app.stage.venue(this.o.saved.venue ?? 'garden'));
    if (this.closed) return this.table.dispose();
    const t = this.table, s = this.s;
    t.flip = s.me === 'b';
    t.set(s.game.board());
    t.rules = {
      mine: () => (s.phase === 'mine' ? s.game.board().flatMap((p, sq) => (p?.color === s.me ? [sq] : [])) : []),
      targets: (from) => {
        const seen = new Map<Square, boolean>();
        for (const m of s.game.legalMoves(from)) seen.set(m.to, !!m.captured);
        return [...seen].map(([to, capture]) => ({ to, capture }));
      },
      why: () => (!this.duel && s.saved.options.hints && s.phase === 'mine' ? s.game : null),
      onMove: (a, b) => void this.tryPlay(a, b),
      onStuck: () => this.stuck(),
      onUnsure: () => this.app.toast('もう少し、マスのまんなかを押してね', { sec: 1.6 }),
      onSelect: (sq, no) => {
        this.noShown = no;
        this.turnWord();
        this.idle = 0;
        this.confirmSq = null;
        if (sq !== null) this.coach.hide();
        if (sq !== null) watchBoard(this.app, this.d, this.table, sq);
      },
    };
    t.b3.onLand = (m) => this.landed(m);
    const hist = s.game.history();
    this.last = hist.length ? [hist[hist.length - 1].from, hist[hist.length - 1].to] : null;
    this.lead = this.material();
    this.checks = hist.filter((m) => m.check).length;
    this.refresh();
    await this.o.curtain;
    await wait(this.o.resumed ? 700 : 1500);
    if (this.closed) return;
    this.ui.hidden = false;
    this.layout();
    this.app.stage.rig.to(this.playShot(), 1.25);
    this.frankOff = 0.5;
    await wait(900);
    await this.app.stage.rig.settle();
    if (this.closed) return;
    this.intro = false;
    if (this.duel) {
      if (!hist.length) this.say.show(NO_LESSON, 2.6);
    } else if (!this.o.resumed && !hist.length) this.say.show(pickOne(this.foe.say.start));
    else if (this.o.resumed) this.say.show(s.myTurn ? this.foe.lines.mine : this.foe.lines.foe);
    s.start();
  }

  private playShot() {
    // 真上表示では、盤より上に相手の顔が見える構図にする
    if (this.table.view === '2d') {
      const g = this.app.gfx, { x: vx, z: vz } = this.table.venue;
      const top = this.table.b2.screen(this.table.flip ? 0 : 56).y / g.height;
      return (portrait: boolean) => {
        if (!portrait) {
          // 右の欄のまんなかに、相手の顔が来るように
          const x = vx - (1 - this.table.inset.right / g.width) * 2.4 * Math.tan((20 * Math.PI) / 180) * (g.width / g.height);
          return shot(x, 1.35, vz + 1.35, x, 1.05, vz - 1.05, 40);
        }
        const f = 44, T = Math.tan((f * Math.PI) / 360), d = 2.35, y = this.foe.headY; // 頭の中心
        const want = 1 - 2 * (0.12 + top * 0.33); // 画面上での高さ
        return shot(vx, y - want * T * d + 0.1, vz - 1 + d, vx, y - want * T * d, vz - 1, f);
      };
    }
    // さいごの一局では、背の低い画面でも、兄の目を見せる。つぎに動かす駒を、じっと見ていることがある
    const r = this.d.root.position;
    return this.table.shot(this.duel ? { at: new THREE.Vector3(r.x, this.foe.headY, r.z), room: FACE } : undefined);
  }

  private layout(): void {
    if (!this.table) return;
    const { width: w, height: ht, portrait } = this.app.gfx;
    const b = this.ui.querySelector<HTMLElement>('.mt-bottom')!.getBoundingClientRect(), t = this.ui.querySelector<HTMLElement>('.mt-top')!.getBoundingClientRect();
    this.table.inset = portrait ? { top: t.bottom + 4, bottom: Math.max(this.duel ? 0 : 120, ht - b.top + 4), right: 0 } : { top: 14, bottom: 14, right: w - t.left + 10 };
    this.table.layout();
    if (!this.intro || !this.ui.hidden) this.app.stage.rig.to(this.playShot(), 0);
  }

  /** ひとことは相手の胸のあたり。画面が短いときは、盤に重ならない所まで上げる */
  private sayTop(): number {
    const t = this.ui.querySelector<HTMLElement>('.mt-top')!.getBoundingClientRect(), g = this.app.gfx;
    return g.portrait ? Math.max(t.bottom + 8, Math.min(g.height * 0.318, this.table.farEdge() - 60)) : t.bottom + 12;
  }

  /** 助言の窓は、画面の上側（相手の顔の下）に出して盤を隠さない */
  private coachPlace(): Partial<CSSStyleDeclaration> {
    this.say.hide(); // ひとことの上に窓を重ねない
    const t = this.ui.querySelector<HTMLElement>('.mt-top')!.getBoundingClientRect();
    return { top: `${t.bottom + 8}px` };
  }

  // ---------------------------------------------------------------- 指す

  private confirmSq: Square | null = null;
  private noShown = false;
  private async tryPlay(from: Square, to: Square): Promise<void> {
    const s = this.s, t = this.table;
    if (s.phase !== 'mine') return;
    if (this.app.save.data.settings.confirm && this.confirmSq !== to) {
      this.confirmSq = to;
      t.v.drop(from);
      this.say.show('ここでいい？ もう一度押すと決まるよ', 2.2);
      return;
    }
    this.confirmSq = null;
    if (s.game.needsPromotion(from, to)) {
      const f = this.app.save.data.flags;
      t.enabled = false;
      s.paused = true;
      const p = await pickPromotion(this.app.ui, s.me, !f['tip.promo']);
      f['tip.promo'] = 1;
      s.paused = false;
      t.enabled = s.phase === 'mine';
      if (!p) {
        t.v.drop(from);
        t.select(null);
        return;
      }
      s.play({ from, to, promotion: p });
      return;
    }
    s.play({ from, to });
  }

  private stuck(): void {
    const inCheck = this.s.game.inCheck();
    this.app.audio.sfx('illegal');
    this.app.vibrate(18);
    if (!this.duel) this.say.show(inCheck ? this.foe.lines.save : this.foe.lines.stuck, 1.8);
  }

  private onEvent(e: SessionEvent): void {
    if (this.closed) return;
    const { d } = this;
    switch (e.type) {
      case 'phase':
        this.table.enabled = e.phase === 'mine';
        this.idle = 0;
        if (e.phase === 'foe') this.foeSince = performance.now();
        if (e.phase === 'foe' || e.phase === 'check') {
          d.setPose('sit_think', 0.35);
          d.mood = 'think';
          watchBoard(this.app, d, this.table, this.table.flip ? 52 : 12);
          this.foeP.face = 'thinking';
        } else if (e.phase === 'mine') {
          d.setPose('sit_idle', 0.35);
          this.setMoods();
          this.maybeTip();
        }
        this.refresh();
        break;
      case 'move':
        this.extra = {};
        this.hintFor = null;
        this.coach.hide();
        if (e.by === 'foe') this.foeMove(e.move, e.think);
        else {
          this.pendingLand?.(); // 相手の手がまだ届いていなければ、先にそれを盤へ
          this.showMove(e.move);
        }
        break;
      case 'warn':
        void this.warn(e.judge, e.move);
        break;
      case 'undo': {
        this.extra = {};
        this.hintFor = null;
        this.pendingLand = null; // 伸ばしかけの相手の手も、なかったことに
        const l = this.s.game.history().at(-1);
        this.last = l ? [l.from, l.to] : null;
        this.table.set(this.s.game.board());
        this.app.audio.sfx('piece_place', { gain: 0.7 });
        this.lead = this.material();
        this.refresh();
        break;
      }
      case 'eval':
        this.onEval(e.mine);
        break;
      case 'over':
        void this.over(e.result, e.reason, e.winner);
        break;
    }
  }

  private showMove(m: Move): void {
    this.last = [m.from, m.to];
    this.table.move(m);
    if (this.table.view === '2d') setTimeout(() => this.landed(m), 170);
    this.refresh();
  }

  /** 相手が手を伸ばし、触れた瞬間に駒が動く */
  private foeMove(m: Move, think?: ThinkResult): void {
    this.lastThink = think ?? null;
    this.duel?.answered(think, this.s.mine);
    this.thinkMs.push(performance.now() - this.foeSince);
    const { d } = this;
    watchBoard(this.app, d, this.table, m.to);
    const go = () => {
      if (this.pendingLand !== go || this.closed) return;
      this.pendingLand = null;
      this.showMove(m);
    };
    this.pendingLand = go;
    if (this.table.view === '3d') d.play('sit_move', { speed: 1.25, at: [[d.contact.sit_move ?? 0.42, go]] });
    else go();
    // 端末が重くて動きが遅れても、駒は必ず動く
    setTimeout(go, 650);
  }

  private heard: Move | null = null;
  private landed(m: Move): void {
    // 真上から見ている間も立体の盤は裏で動くので、同じ手の知らせが2回来る
    if (this.closed || this.heard === m) return;
    this.heard = m;
    const a = this.app.audio;
    a.sfx(m.captured ? 'piece_capture' : 'piece_place');
    if (m.castle) a.sfx('castle', { delay: 0.1 });
    if (m.promotion) a.sfx('promotion', { delay: 0.05 });
    if (m.captured) {
      this.app.vibrate(m.color === this.s.me ? 16 : 26);
      if (VALUES[m.captured] >= 3) this.app.stage.rig.shake(0.012);
    }
    const now = this.material(), mine = m.color === this.s.me, { d, foe } = this;
    this.duel?.landed(m);
    if (m.check && !m.mate) {
      this.checks++;
      a.sfx('check');
      if (this.duel) d.perk();
      else if (this.checks === 1) this.cut = cutIn(this.app.ui, { who: mine ? 'frank' : foe.id, face: 'check', text: 'チェック！', color: mine ? '#ee7f1a' : foe.color, calm: this.app.save.data.settings.calm, rev: !mine });
      else if (!mine && Math.random() < 0.6) this.speak(foe.say.check);
      else if (mine && Math.random() < 0.5) this.speak(foe.say.checked);
    } else if (m.captured && VALUES[m.captured] >= 3) {
      if (mine) {
        if (!this.duel) d.play('sit_surprise');
        this.speak(foe.say.captured);
      } else this.speak(foe.say.capture);
    }
    this.lead = now;
    this.setMoods();
    this.refresh();
  }

  /** 場面の側から、相手にひとこと言わせる */
  remark(text: string, sec = 2.4): void {
    this.quiet = 7;
    this.say.show(text, sec);
  }
  /** 相手の顔へ、しばらくカメラを寄せる。真上から見ている間は、動かさない */
  lean(sec: number): void {
    if (this.table.view !== '3d') return;
    const { x, z } = this.table.venue, y = this.foe.headY;
    this.app.stage.rig.to((tall) => shot(x, y + 0.34, z + (tall ? 1.35 : 1.0), x, y - 0.12, z - 1.06, tall ? 44 : 34), 0.7);
    setTimeout(() => !this.closed && this.s.phase !== 'over' && this.app.stage.rig.to(this.playShot(), 0.7), sec * 1000);
  }

  private speak(l: readonly string[], force = false): void {
    if (this.duel || (!force && this.quiet > 0)) return;
    this.quiet = 7;
    this.say.show(pickOne(l), 2.2);
  }

  private material(): number {
    const c = this.s.game.material(), sum = (x: Record<string, number>) => x.p + x.n * 3 + x.b * 3 + x.r * 5 + x.q * 9;
    const v = sum(c.w) - sum(c.b);
    return this.s.me === 'w' ? v : -v;
  }

  private setMoods(): void {
    const g = this.s.game, { d } = this, chk = g.inCheck(), foeChk = chk && g.turn !== this.s.me, meChk = chk && g.turn === this.s.me, m = this.s.mine;
    this.foeP.face = foeChk ? 'in-check' : meChk ? 'check' : m > 350 ? 'in-check' : m < -350 ? 'check' : 'smile';
    this.meP.face = meChk ? 'in-check' : foeChk ? 'check' : m < -350 ? 'thinking' : m > 350 ? 'check' : 'smile';
    // 本気の兄は、笑わない
    if (this.duel) this.foeP.face = foeChk ? 'in-check' : m > 350 ? 'thinking' : 'check';
    d.mood = foeChk ? 'surprise' : this.duel && m <= 350 ? 'bold' : meChk ? 'bold' : m > 350 ? 'worry' : m < -350 ? 'proud' : 'smile';
  }

  private turned = 0;
  private onEval(mine: number): void {
    if (this.duel) return;
    const side = mine > 160 ? 1 : mine < -160 ? -1 : 0;
    this.app.audio.setTension(Math.min(1, Math.abs(mine) / 700 + this.s.game.ply / 160));
    if (side !== 0 && this.turned !== 0 && side !== this.turned && this.s.game.ply > 9) {
      this.app.audio.sfx('turnaround', { delay: 0.5 });
      const up = side > 0;
      setTimeout(() => {
        if (!this.closed && this.s.phase !== 'over') this.cut = cutIn(this.app.ui, { who: up ? 'frank' : this.foe.id, face: up ? 'win' : 'check', text: up ? '形勢逆転！' : '流れが\n変わった！', color: up ? '#1d6b4b' : this.foe.color, calm: this.app.save.data.settings.calm, rev: !up });
      }, 500);
      this.spoke = 3;
    } else if (side !== 0 && this.turned === 0 && this.spoke <= 0) {
      this.speak(side > 0 ? this.foe.say.behind : this.foe.say.ahead);
      this.spoke = 6;
    }
    if (side !== 0) this.turned = side;
  }

  // ---------------------------------------------------------------- 見た目の更新

  private refresh(): void {
    if (!this.table) return;
    const s = this.s, g = s.game, over = s.phase === 'over', mine = s.phase === 'mine';
    const chk = g.inCheck() ? g.kingSquare(g.turn) : null;
    this.table.mark({ last: this.last, check: chk, ...this.extra });
    const c = g.captured(), foe = s.foe;
    // captured().w は「取られた白の駒」
    this.meP.captured(c[foe], foe, Math.max(0, this.lead));
    this.foeP.captured(c[s.me], s.me, Math.max(0, -this.lead));
    this.meP.turn(!over && g.turn === s.me);
    this.foeP.turn(!over && g.turn !== s.me);
    if (this.table.sel === null) this.noShown = false;
    this.turnWord();
    this.tools.threat.disabled = this.tools.hint.disabled = !mine;
    this.tools.undo.disabled = !s.canUndo;
    this.tools.resign.disabled = over;
    const v = this.table.view;
    this.ui.classList.toggle('v3d', v === '3d');
    this.tools.view.replaceChildren(icon(v === '3d' ? 'grid' : 'cube'), h('span', null, v === '3d' ? '真上から' : '3Dで'));
  }

  /** 盤の下の、いまのようす。✕が出ている間は、その意味 */
  private turnWord(): void {
    const s = this.s, over = s.phase === 'over', mine = s.phase === 'mine', chk = mine && s.game.inCheck();
    this.state.textContent = over ? '' : chk ? 'チェックされてる！' : mine ? (this.noShown ? '× キングが取られる' : 'フランクの番') : s.phase === 'ask' ? '考えなおす？' : `${this.foe.name}が考え中…`;
    this.state.hidden = over;
    this.state.classList.toggle('check', chk);
  }

  private toggleView(): void {
    const t = this.table;
    t.view = t.view === '3d' ? '2d' : '3d';
    this.app.save.data.settings.view = t.view;
    this.app.save.soon();
    this.layout();
    this.app.stage.rig.to(this.playShot(), 0.01);
    this.refresh();
  }

  // ---------------------------------------------------------------- 助言

  /** 兄のことばで教える。兄のいない席では、思い出したこととして見出しをつける */
  private teach(o: Parameters<Coach['show']>[0]): void {
    this.coach.show({ ...o, from: this.s.saved.opponent === 'daniele' ? undefined : '兄ちゃんなら、こう言う' });
  }

  private async askThreat(): Promise<void> {
    this.busyTool(this.tools.threat, true);
    const t = await this.s.threat();
    this.busyTool(this.tools.threat, false);
    if (t === undefined || this.closed) return;
    this.table.select(null);
    this.extra = t ? { warn: t.targets.map((x) => x.square), arrow: { from: t.from, to: t.to, tone: 'warn' } } : {};
    this.refresh();
    this.teach({ text: threatText(t), face: t ? 'thinking' : 'smile', actions: [{ label: 'わかった', run: () => this.clearExtra() }] });
  }

  private async askHint(): Promise<void> {
    const ply = this.s.game.ply;
    if (this.hintFor?.ply !== ply) {
      this.busyTool(this.tools.hint, true);
      const r = await this.s.suggest();
      this.busyTool(this.tools.hint, false);
      if (!r || this.closed) return;
      const p = this.s.game.pieceAt(parseUci(r.uci).from)!;
      this.hintFor = { ply, uci: r.uci, stage: 0, text: suggestText(r, PIECE_NAME[p.type], true) };
      this.showHint(suggestText(r, PIECE_NAME[p.type], false));
      return;
    }
    this.hintFor.stage = 1;
    this.showHint(this.hintFor.text);
  }
  /** 1段目は「どの駒か」、2段目で「どこへ、なぜ」 */
  private showHint(text: string): void {
    const hf = this.hintFor!, m = parseUci(hf.uci);
    this.table.select(null);
    this.extra = hf.stage === 0 ? { hint: [m.from] } : { hint: [m.from, m.to], arrow: { from: m.from, to: m.to, tone: 'hint' } };
    this.refresh();
    this.teach({
      text,
      face: 'smile',
      actions: hf.stage === 0 ? [{ label: 'わかった', run: () => undefined }, { label: 'もっと教えて', run: () => void this.askHint(), tone: 'paper' }] : [{ label: 'わかった', run: () => undefined }],
    });
  }
  private busyTool(b: HTMLButtonElement, on: boolean): void {
    b.classList.toggle('on', on);
    b.disabled = on || this.s.phase !== 'mine';
  }
  private clearExtra(): void {
    this.extra = {};
    this.refresh();
  }

  private async warn(j: import('../chess/types').MoveJudge, move: Move): Promise<void> {
    await this.cut; // 「チェック！」の大写しが終わってから、声をかける
    if (this.closed || this.s.phase !== 'ask') return;
    const { who, text } = this.foe.warn;
    this.d.mood = 'worry';
    this.foeP.face = 'thinking';
    this.app.blip(who, { gain: 0.9 });
    const again = { label: '考えなおす', run: () => this.s.answerWarn(true), tone: 'green' as const };
    const go = { label: 'このまま', run: () => this.s.answerWarn(false), tone: 'paper' as const };
    const reveal = () => {
      let r: Parameters<typeof warnText>[1] = null;
      if (j.replyUci) {
        const m = this.s.game.legalMoves().find((x) => x.uci === j.replyUci);
        if (m) {
          r = { piece: PIECE_NAME[m.piece], captured: m.captured ? PIECE_NAME[m.captured] : undefined };
          this.extra = { warn: m.capturedSquare !== undefined ? [m.capturedSquare] : [this.s.game.kingSquare(this.s.me)], arrow: { from: m.from, to: m.to, tone: 'warn' } };
          this.refresh();
        }
      }
      this.teach({ text: warnText(j, r), face: 'thinking', actions: [again, go] });
    };
    this.coach.show({ text, who, face: 'thinking', actions: [again, { label: 'どこが？', run: reveal, tone: 'paper', keep: true }, go] });
    void move;
  }

  /** はじめて出会う特別な手や状況を、その場で一度だけ教える */
  private maybeTip(): void {
    if (this.duel) return;
    const d = this.app.save.data, g = this.s.game, o = this.s.options, foe = g.material()[this.s.foe];
    if (!o.teacher && d.exp !== 'new') return;
    // 駒の少ない盤は、すぐに決まる。キャスリングの話は、駒がそろった盤で
    const few = !!this.o.saved.startFen && o.handicap === 'none';
    const once = (id: string): boolean => {
      if (d.flags[id]) return false;
      d.flags[id] = 1;
      return true;
    };
    const say = (text: string, marks: Marks = {}) => {
      this.extra = marks;
      this.teach({ text, face: 'smile', actions: [{ label: 'わかった', run: () => this.clearExtra() }] });
    };
    const legal = g.legalMoves();
    if (g.inCheck()) {
      if (once('tip.check')) say('キングが狙われている。「チェック」だ。\n逃げる・間に入る・取る。どれかで助けよう。');
      return;
    }
    const ep = legal.find((m) => m.enPassant);
    if (ep && once('tip.ep')) return say('めずらしい形だ。2マス進んだばかりのポーンは、\n1マス進んだところを、ななめに取れる。\n「アンパッサン」だ。', { hint: [ep.from, ep.to], arrow: { from: ep.from, to: ep.to, tone: 'hint' } });
    const cs = legal.find((m) => m.castle);
    if (cs && !few && once('tip.castle')) return say('キングを2マス横へ。ルークもいっしょに動く、\n「キャスリング」だ。キングを守れるぞ。', { hint: [cs.from, cs.to], arrow: { from: cs.from, to: cs.to, tone: 'hint' } });
    const pr = legal.find((m) => m.promotion);
    if (pr && once('tip.near')) return say('もう一歩で、いちばん奥だ。\nポーンは、好きな駒に生まれ変われるぞ。', { hint: [pr.from] });
    if (this.lead >= 9 && foe.q + foe.r + foe.b + foe.n === 0 && once('tip.stale')) say('リードは大きいぞ。ただし、相手がどこにも動けなくなると\n引き分けになる。チェックをかけながら追いつめよう。');
  }

  private takeBack(): void {
    if (!this.s.canUndo) return;
    this.coach.hide();
    this.s.undo();
    this.say.show(this.foe.lines.undo, 1.8);
  }

  // ---------------------------------------------------------------- メニュー

  /** 負けを認めて終える。押しまちがいで終わらないよう、必ず聞き返す。聞いている間は、時計も止める */
  private async askResign(before?: () => void): Promise<void> {
    const s = this.s, { menuOpen } = this, { paused } = s;
    if (s.phase === 'over') return;
    this.menuOpen = s.paused = true;
    const y = await confirmBox(this.app, { title: '投了しますか？', text: '負けを認めて、この一局を終えます。', yes: '投了する', no: 'つづける', danger: true });
    this.menuOpen = menuOpen;
    s.paused = paused;
    if (!y || this.closed) return;
    before?.();
    s.resign();
  }

  private openMenu(): void {
    if (this.menuOpen || this.s.phase === 'over') return;
    this.menuOpen = true;
    this.s.paused = true;
    const close = () => {
      this.menu = null;
      this.menuOpen = false;
      this.s.paused = false;
    };
    const draw = this.s.drawOffer();
    const sh = (this.menu = sheet(this.app, '対局メニュー', { onClose: close }));
    sh.foot.append(
      button('対局にもどる', { onTap: () => sh.close() }),
      button('設定', { class: 'paper', icon: 'gear', onTap: () => openSettings(this.app) }),
      ...(draw
        ? [
            button(`引き分けを申告（${draw.kind === 'threefold' ? '同じ局面が3回' : '50手ルール'}）`, {
              class: 'paper',
              onTap: () => {
                sh.close();
                this.s.claimDraw();
              },
            }),
          ]
        : []),
      button('中断してもどる', {
        class: 'paper',
        icon: 'back',
        onTap: () => {
          sh.close();
          this.s.suspend();
          this.o.onQuit();
        },
      }),
      button('投了する', {
        class: 'text',
        onTap: () => void this.askResign(() => sh.close()),
      }),
    );
    sh.body.append(keptNote(this.app, '対局は1手ごとに自動で保存されています。中断しても、同じ手番から続けられます。'));
  }

  // ---------------------------------------------------------------- 決着

  private async over(result: MatchResult, reason: EndReason, winner: Color | null): Promise<void> {
    const end: MatchEnd = { result, reason, moves: this.s.game.uciMoves(), startFen: this.s.saved.startFen, me: this.s.me, undos: this.s.saved.undos, hints: this.s.saved.hintsUsed };
    this.o.onOver?.(end);
    this.menu?.close(); // 開いている間に決着がついたら、結果の札の上に残さない
    this.table.enabled = false;
    this.coach.hide();
    this.pendingLand?.();
    this.refresh();
    const { audio, stage, save } = this.app, { d, foe } = this;
    const win = result === 'win';
    if (this.duel) {
      if (reason === 'checkmate') {
        await wait(620);
        if (!win) audio.sfx('mate', { gain: 0.6 });
      }
      if (win) this.ui.hidden = true;
      await this.duel.close(win, this.table);
      if (!this.closed) this.o.onEnd(end);
      return;
    }
    await wait(reason === 'checkmate' ? 620 : 250);
    if (this.closed) return;
    if (reason === 'checkmate') {
      audio.sfx('mate');
      this.app.vibrate([30, 50, 60]);
      stage.rig.shake(0.03);
      await cutIn(this.app.ui, { who: win ? 'frank' : foe.id, face: win ? 'win' : 'check', text: 'チェック\nメイト！', color: win ? '#ee7f1a' : foe.color, calm: save.data.settings.calm, rev: !win });
    }
    if (this.closed) return;
    if (win && this.o.hush) {
      audio.bgm(null, 0.6);
      return this.o.onEnd(end);
    }
    audio.bgm(null, 0.6);
    this.app.jingle(result === 'win' ? 'win' : result === 'loss' ? 'lose' : 'draw');
    // 負けた相手も、フランクの一勝を喜んで顔を上げる
    meetEyes(this.app, d);
    d.setPose(result === 'loss' ? 'sit_bold' : 'sit_happy', 0.4);
    d.mood = win ? 'grin' : result === 'loss' ? 'proud' : 'smile';
    this.foeP.face = win ? 'loss' : result === 'loss' ? 'win' : 'smile';
    this.meP.face = win ? 'win' : result === 'loss' ? 'loss' : 'smile';
    void winner;
    await wait(500);
    if (this.closed) return;
    this.o.onEnd(end);
  }

  // ---------------------------------------------------------------- 毎こま

  update(dt: number): void {
    if (!this.table) return;
    const t = this.table, s = this.s, { d } = this, f = this.app.stage.frank;
    t.update(dt);
    this.duel?.update(dt);
    if (this.frankOff > 0) {
      this.frankOff -= dt;
      if (this.frankOff <= 0) f.setVisible(false);
    }
    s.tick(dt);
    if (s.clock) {
      this.meP.clock(s.clock[s.me]);
      this.foeP.clock(s.clock[s.foe]);
      const left = Math.ceil(s.clock[s.me] / 1000);
      if (s.phase === 'mine' && !s.paused && left < this.ticked && left <= 10) this.app.audio.sfx(left <= 5 ? 'clock_low' : 'clock_tick');
      this.ticked = left;
    }
    this.quiet -= dt;
    this.spoke -= dt;
    if (s.phase === 'mine' && !this.menuOpen) {
      this.idle += dt;
      // 考えているフランクを、ときどき見守る
      if (!d.busy && t.sel === null && this.idle > 0.7) {
        if (Math.sin(this.idle * 0.45) > -0.55) meetEyes(this.app, d);
        else watchBoard(this.app, d, t, this.duel?.glance ?? 27);
      }
      if (!this.duel && this.idle > 40 && this.idle - dt <= 40) this.say.show(this.foe.lines.slow, 2.6);
      if (this.idle > 6 && Math.floor(this.idle / 9) !== Math.floor((this.idle - dt) / 9) && this.meP.face === 'smile') this.meP.face = 'thinking';
    }
  }

  suspend(): void {
    this.s.suspend();
  }

  exit(): void {
    this.closed = true;
    this.duel?.dispose();
    this.app.gfx.onResize = undefined;
    this.say.hide();
    this.coach.hide();
    this.s.dispose();
    this.table?.dispose();
    void leave(this.ui, 0);
    leaveSeats(this.app, this.d);
  }
}
