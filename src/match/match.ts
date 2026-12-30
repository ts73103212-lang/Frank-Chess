import * as THREE from 'three';
import type { Color, EndReason, Move, Square, ThinkResult } from '../chess/types';
import { parseUci } from '../chess/rules';
import type { SavedGame } from '../core/save';
import { MATCH_SAY, WARN } from '../data/rome';
import type { App, Mode } from '../game/app';
import { button, h, icon, leave, uiSound, wait } from '../ui/dom';
import { confirmBox, keptNote, openSettings, sheet } from '../ui/menus';
import { shot } from '../world/camera';
import { PIECE_NAME } from './board2d';
import { type Marks } from './board3d';
import { MatchSession, type MatchResult, type SessionEvent } from './session';
import { Table, TABLE } from './table';
import { Coach, cutIn, pickPromotion, Plate, Say, VALUES } from './ui';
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
}

export const SEAT = { n: new THREE.Vector3(5.4, 0.2845, -5.51), s: new THREE.Vector3(5.4, 0.295, -3.39) };
const pickOne = <T>(l: readonly T[]): T => l[(Math.random() * l.length) | 0];

/** 2匹が向かい合って座る、はじまりの構図 */
export const seatedShot = () => (portrait: boolean) => (portrait ? shot(6.5, 1.5, -1.72, 5.0, 0.84, -4.7, 58) : shot(6.95, 1.45, -1.5, 5.3, 0.84, -4.5, 44));

export function seatDogs(app: App, frank = true): void {
  const { frank: f, daniele: d } = app.stage;
  d.stopShot();
  f.stopShot();
  d.place(SEAT.n.x, SEAT.n.z, 0, SEAT.n.y);
  d.setPose('sit_idle', 0);
  d.mood = 'smile';
  f.place(SEAT.s.x, SEAT.s.z, Math.PI, SEAT.s.y);
  f.setPose('sit_idle', 0);
  f.mood = 'smile';
  f.setVisible(frank);
  d.lookAt = f;
  f.lookAt = d;
  app.stage.ball.visible = false;
  app.stage.shadowFocus = TABLE;
}

const eye = new THREE.Vector3();
/** 兄が盤のマスを見る。顔はこちらへ向けたまま、目だけを落とす（頭を下げると、上からは頭頂しか見えない） */
export function watchBoard(app: App, table: Table, sq: Square): void {
  const d = app.stage.daniele, p = table.b3.world(sq, 0.5);
  d.gaze = [Math.max(-0.3, Math.min(0.3, (p.x - d.root.position.x) * 0.6)), -0.3];
  d.lookAt = eye.copy(p).lerp(app.stage.rig.cam.position, 0.5);
}
/** 兄が顔を上げて、こちらを見る */
export function meetEyes(app: App): void {
  const d = app.stage.daniele;
  d.gaze = null;
  d.lookAt = eye.copy(app.stage.rig.cam.position);
}

export class MatchMode implements Mode {
  readonly name = 'match';
  readonly s: MatchSession;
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
    this.foeP = new Plate('daniele', 'ダニエレ');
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
    const list = [g.hints ? this.tools.threat : null, g.hints ? this.tools.hint : null, g.undo ? this.tools.undo : null, this.tools.view, this.tools.resign];
    this.ui.append(
      h('div', { class: 'mt-top' }, this.foeP.root, button(null, { class: 'paper round', icon: 'menu', aria: 'メニュー', onTap: () => this.openMenu(), id: 'match-menu' })),
      h('div', { class: 'mt-bottom' }, h('div', { class: 'mt-me' }, this.meP.root, this.state), h('div', { class: 'mt-tools' }, list)),
    );
    this.ui.hidden = true;
    app.ui.prepend(this.ui);
    seatDogs(app);
    app.stage.rig.to(seatedShot(), 0);
    app.audio.matchBgm();
    app.audio.setTension(0);
    app.gfx.onResize = () => this.layout();
  }

  /** 駒の用意ができたら始める */
  async begin(): Promise<void> {
    this.table = await Table.create(this.app);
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
      onMove: (a, b) => void this.tryPlay(a, b),
      onStuck: () => this.stuck(),
      onUnsure: () => this.app.toast('もう少し、マスのまんなかを押してね', { sec: 1.6 }),
      onSelect: (sq) => {
        this.idle = 0;
        this.confirmSq = null;
        if (sq !== null) this.coach.hide();
        if (sq !== null) watchBoard(this.app, this.table, sq);
      },
    };
    t.b3.onLand = (m) => this.landed(m);
    const hist = s.game.history();
    this.last = hist.length ? [hist[hist.length - 1].from, hist[hist.length - 1].to] : null;
    this.lead = this.material();
    this.checks = hist.filter((m) => m.check).length;
    this.refresh();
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
    if (!this.o.resumed && !hist.length) this.say.show(pickOne(MATCH_SAY.start));
    else if (this.o.resumed) this.say.show(s.myTurn ? '続きからだ。フランクの番だぞ。' : '続きからだ。おれの番だったな。');
    s.start();
  }

  private playShot() {
    // 真上表示では、盤より上に兄の顔が見える構図にする
    if (this.table.view === '2d') {
      const g = this.app.gfx;
      const top = this.table.b2.screen(this.table.flip ? 0 : 56).y / g.height;
      return (portrait: boolean) => {
        if (!portrait) {
          // 右の欄のまんなかに、兄の顔が来るように
          const x = 5.4 - (1 - this.table.inset.right / g.width) * 2.4 * Math.tan((20 * Math.PI) / 180) * (g.width / g.height);
          return shot(x, 1.35, -3.1, x, 1.05, -5.5, 40);
        }
        const f = 44, T = Math.tan((f * Math.PI) / 360), d = 2.35, y = 0.98; // 頭の中心
        const want = 1 - 2 * (0.12 + top * 0.33); // 画面上での高さ
        return shot(5.4, y - want * T * d + 0.1, -5.45 + d, 5.4, y - want * T * d, -5.45, f);
      };
    }
    return this.table.shot();
  }

  private layout(): void {
    if (!this.table) return;
    const { width: w, height: ht, portrait } = this.app.gfx;
    const b = this.ui.querySelector<HTMLElement>('.mt-bottom')!.getBoundingClientRect(), t = this.ui.querySelector<HTMLElement>('.mt-top')!.getBoundingClientRect();
    this.table.inset = portrait ? { top: t.bottom + 4, bottom: Math.max(120, ht - b.top + 4), right: 0 } : { top: 14, bottom: 14, right: w - t.left + 10 };
    this.table.layout();
    if (!this.intro || !this.ui.hidden) this.app.stage.rig.to(this.playShot(), 0);
  }

  /** ひとことは兄の胸のあたり。画面が短いときは、盤に重ならない所まで上げる */
  private sayTop(): number {
    const t = this.ui.querySelector<HTMLElement>('.mt-top')!.getBoundingClientRect(), g = this.app.gfx;
    return g.portrait ? Math.max(t.bottom + 8, Math.min(g.height * 0.318, this.table.farEdge() - 60)) : t.bottom + 12;
  }

  /** 助言の窓は、画面の上側（兄の顔の下）に出して盤を隠さない */
  private coachPlace(): Partial<CSSStyleDeclaration> {
    this.say.hide(); // ひとことの上に窓を重ねない
    const t = this.ui.querySelector<HTMLElement>('.mt-top')!.getBoundingClientRect();
    return { top: `${t.bottom + 8}px` };
  }

  // ---------------------------------------------------------------- 指す

  private confirmSq: Square | null = null;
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
    this.say.show(inCheck ? '先に、キングを助けてあげよう。' : 'その駒は、いまは動けないな。', 1.8);
  }

  private onEvent(e: SessionEvent): void {
    if (this.closed) return;
    const d = this.app.stage.daniele;
    switch (e.type) {
      case 'phase':
        this.table.enabled = e.phase === 'mine';
        this.idle = 0;
        if (e.phase === 'foe') this.foeSince = performance.now();
        if (e.phase === 'foe' || e.phase === 'check') {
          d.setPose('sit_think', 0.35);
          d.mood = 'think';
          watchBoard(this.app, this.table, this.table.flip ? 52 : 12);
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
        else this.showMove(e.move);
        break;
      case 'warn':
        void this.warn(e.judge, e.move);
        break;
      case 'undo': {
        this.extra = {};
        this.hintFor = null;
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

  /** 兄が手を伸ばし、触れた瞬間に駒が動く */
  private foeMove(m: Move, think?: ThinkResult): void {
    this.lastThink = think ?? null;
    this.thinkMs.push(performance.now() - this.foeSince);
    const d = this.app.stage.daniele;
    watchBoard(this.app, this.table, m.to);
    let done = false;
    const go = () => {
      if (done || this.closed) return;
      done = true;
      this.showMove(m);
    };
    this.pendingLand = go;
    if (this.table.view === '3d') d.play('sit_move', { speed: 1.25, at: [[d.contact.sit_move ?? 0.42, go]] });
    else go();
    // 端末が重くて動きが遅れても、駒は必ず動く
    setTimeout(go, 650);
  }

  private landed(m: Move): void {
    if (this.closed) return;
    const a = this.app.audio;
    a.sfx(m.captured ? 'piece_capture' : 'piece_place');
    if (m.castle) a.sfx('castle', { delay: 0.1 });
    if (m.promotion) a.sfx('promotion', { delay: 0.05 });
    if (m.captured) {
      this.app.vibrate(m.color === this.s.me ? 16 : 26);
      if (VALUES[m.captured] >= 3) this.app.stage.rig.shake(0.012);
    }
    const now = this.material(), mine = m.color === this.s.me, d = this.app.stage.daniele;
    if (m.check && !m.mate) {
      this.checks++;
      a.sfx('check');
      if (this.checks === 1) this.cut = cutIn(this.app.ui, { who: mine ? 'frank' : 'daniele', face: 'check', text: 'チェック！', color: mine ? '#ee7f1a' : '#313a68', calm: this.app.save.data.settings.calm, rev: !mine });
      else if (!mine && Math.random() < 0.6) this.speak(MATCH_SAY.check);
      else if (mine && Math.random() < 0.5) this.speak(MATCH_SAY.checked);
    } else if (m.captured && VALUES[m.captured] >= 3) {
      if (mine) {
        d.play('sit_surprise');
        this.speak(MATCH_SAY.captured);
      } else this.speak(MATCH_SAY.capture);
    }
    this.lead = now;
    this.setMoods();
    this.refresh();
  }

  private speak(l: readonly string[], force = false): void {
    if (!force && this.quiet > 0) return;
    this.quiet = 7;
    this.say.show(pickOne(l), 2.2);
  }

  private material(): number {
    const c = this.s.game.material(), sum = (x: Record<string, number>) => x.p + x.n * 3 + x.b * 3 + x.r * 5 + x.q * 9;
    const v = sum(c.w) - sum(c.b);
    return this.s.me === 'w' ? v : -v;
  }

  private setMoods(): void {
    const g = this.s.game, d = this.app.stage.daniele, chk = g.inCheck(), foeChk = chk && g.turn !== this.s.me, meChk = chk && g.turn === this.s.me, m = this.s.mine;
    this.foeP.face = foeChk ? 'in-check' : meChk ? 'check' : m > 350 ? 'in-check' : m < -350 ? 'check' : 'smile';
    this.meP.face = meChk ? 'in-check' : foeChk ? 'check' : m < -350 ? 'thinking' : m > 350 ? 'check' : 'smile';
    d.mood = foeChk ? 'surprise' : meChk ? 'bold' : m > 350 ? 'worry' : m < -350 ? 'proud' : 'smile';
  }

  private turned = 0;
  private onEval(mine: number): void {
    const side = mine > 160 ? 1 : mine < -160 ? -1 : 0;
    this.app.audio.setTension(Math.min(1, Math.abs(mine) / 700 + this.s.game.ply / 160));
    if (side !== 0 && this.turned !== 0 && side !== this.turned && this.s.game.ply > 9) {
      this.app.audio.sfx('turnaround', { delay: 0.5 });
      const up = side > 0;
      setTimeout(() => {
        if (!this.closed && this.s.phase !== 'over') this.cut = cutIn(this.app.ui, { who: up ? 'frank' : 'daniele', face: up ? 'win' : 'check', text: up ? '形勢逆転！' : '流れが\n変わった！', color: up ? '#1d6b4b' : '#313a68', calm: this.app.save.data.settings.calm, rev: !up });
      }, 500);
      this.spoke = 3;
    } else if (side !== 0 && this.turned === 0 && this.spoke <= 0) {
      this.speak(side > 0 ? MATCH_SAY.behind : MATCH_SAY.ahead);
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
    this.state.textContent = over ? '' : mine ? (chk !== null ? 'チェックされてる！' : 'フランクの番') : s.phase === 'ask' ? '考えなおす？' : 'ダニエレが考え中…';
    this.state.hidden = over;
    this.state.classList.toggle('check', mine && chk !== null);
    this.tools.threat.disabled = this.tools.hint.disabled = !mine;
    this.tools.undo.disabled = !s.canUndo;
    this.tools.resign.disabled = over;
    const v = this.table.view;
    this.ui.classList.toggle('v3d', v === '3d');
    this.tools.view.replaceChildren(icon(v === '3d' ? 'grid' : 'cube'), h('span', null, v === '3d' ? '真上から' : '3Dで'));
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

  private async askThreat(): Promise<void> {
    this.busyTool(this.tools.threat, true);
    const t = await this.s.threat();
    this.busyTool(this.tools.threat, false);
    if (t === undefined || this.closed) return;
    this.table.select(null);
    this.extra = t ? { warn: t.targets.map((x) => x.square), arrow: { from: t.from, to: t.to, tone: 'warn' } } : {};
    this.refresh();
    this.coach.show({ text: threatText(t), face: t ? 'thinking' : 'smile', actions: [{ label: 'わかった', run: () => this.clearExtra() }] });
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
    this.coach.show({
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
    const d = this.app.stage.daniele;
    d.mood = 'worry';
    this.foeP.face = 'thinking';
    this.app.audio.sfx('blip_daniele', { gain: 0.9 });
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
      this.coach.show({ text: warnText(j, r), face: 'thinking', actions: [again, go] });
    };
    this.coach.show({ text: WARN, face: 'thinking', actions: [again, { label: 'どこが？', run: reveal, tone: 'paper', keep: true }, go] });
    void move;
  }

  /** はじめて出会う特別な手や状況を、その場で一度だけ教える */
  private maybeTip(): void {
    const d = this.app.save.data, g = this.s.game, o = this.s.options;
    if (!o.teacher && d.exp !== 'new') return;
    const once = (id: string): boolean => {
      if (d.flags[id]) return false;
      d.flags[id] = 1;
      return true;
    };
    const say = (text: string, marks: Marks = {}) => {
      this.extra = marks;
      this.coach.show({ text, face: 'smile', actions: [{ label: 'わかった', run: () => this.clearExtra() }] });
    };
    const legal = g.legalMoves();
    if (g.inCheck()) {
      if (once('tip.check')) say('キングが狙われている。「チェック」だ。\n逃げる・間に入る・取る。どれかで助けよう。');
      return;
    }
    const ep = legal.find((m) => m.enPassant);
    if (ep && once('tip.ep')) return say('めずらしい形だ。2マス進んだばかりのポーンは、\n1マス進んだところを、ななめに取れる。\n「アンパッサン」だ。', { hint: [ep.from, ep.to], arrow: { from: ep.from, to: ep.to, tone: 'hint' } });
    const cs = legal.find((m) => m.castle);
    if (cs && once('tip.castle')) return say('キングを2マス横へ。ルークもいっしょに動く、\n「キャスリング」だ。キングを守れるぞ。', { hint: [cs.from, cs.to], arrow: { from: cs.from, to: cs.to, tone: 'hint' } });
    const pr = legal.find((m) => m.promotion);
    if (pr && once('tip.near')) return say('もう一歩で、いちばん奥だ。\nポーンは、好きな駒に生まれ変われるぞ。', { hint: [pr.from] });
    if (this.lead >= 9 && g.material()[this.s.foe].q === 0 && once('tip.stale')) say('リードは大きいぞ。ただし、相手がどこにも動けなくなると\n引き分けになる。チェックをかけながら追いつめよう。');
  }

  private takeBack(): void {
    if (!this.s.canUndo) return;
    this.coach.hide();
    this.s.undo();
    this.say.show('いいぞ。もう一度考えてごらん。', 1.8);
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
      this.menuOpen = false;
      this.s.paused = false;
    };
    const draw = this.s.drawOffer();
    const sh = sheet(this.app, '対局メニュー', { onClose: close });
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
    this.table.enabled = false;
    this.coach.hide();
    this.pendingLand?.();
    this.refresh();
    const { audio, stage, save } = this.app, d = stage.daniele;
    const win = result === 'win';
    await wait(reason === 'checkmate' ? 620 : 250);
    if (this.closed) return;
    if (reason === 'checkmate') {
      audio.sfx('mate');
      this.app.vibrate([30, 50, 60]);
      stage.rig.shake(0.03);
      await cutIn(this.app.ui, { who: win ? 'frank' : 'daniele', face: win ? 'win' : 'check', text: 'チェック\nメイト！', color: win ? '#ee7f1a' : '#313a68', calm: save.data.settings.calm, rev: !win });
    }
    if (this.closed) return;
    audio.bgm(null, 0.6);
    this.app.jingle(result === 'win' ? 'win' : result === 'loss' ? 'lose' : 'draw');
    // 負けた兄も、弟の一勝を喜んで顔を上げる
    meetEyes(this.app);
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
    const t = this.table, s = this.s, { daniele: d, frank: f } = this.app.stage;
    t.update(dt);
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
      // 考えている弟を、ときどき見守る
      if (!d.busy && t.sel === null && this.idle > 0.7) {
        if (Math.sin(this.idle * 0.45) > -0.55) meetEyes(this.app);
        else watchBoard(this.app, t, 27);
      }
      if (this.idle > 40 && this.idle - dt <= 40) this.say.show('ゆっくりでいい。待ってるからな。', 2.6);
      if (this.idle > 6 && Math.floor(this.idle / 9) !== Math.floor((this.idle - dt) / 9) && this.meP.face === 'smile') this.meP.face = 'thinking';
    }
  }

  suspend(): void {
    this.s.suspend();
  }

  exit(): void {
    this.closed = true;
    this.app.gfx.onResize = undefined;
    this.say.hide();
    this.coach.hide();
    this.s.dispose();
    this.table?.dispose();
    void leave(this.ui, 0);
    const d = this.app.stage.daniele;
    d.lookAt = d.gaze = this.app.stage.frank.lookAt = null;
    this.app.stage.frank.setVisible(true);
    this.app.stage.ball.visible = true;
    this.app.stage.shadowFocus = null;
  }
}
