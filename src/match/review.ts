import { Game, parseUci } from '../chess/rules';
import type { Square, TryGrade, TurningPoint } from '../chess/types';
import type { App, Mode } from '../game/app';
import { button, h, leave, wait } from '../ui/dom';
import type { Dog } from '../characters/dog';
import { FOES } from '../data/foes';
import { REVIEW_SAY } from '../data/finale';
import type { VenueId } from '../world/townmap';
import type { MatchEnd } from './match';
import { leaveSeats, meetEyes, seatDogs, seatedShot, watchBoard } from './seat';
import { Table } from './table';
import { Coach, pickPromotion } from './ui';
import { gradeText, turningText } from './words';

/** 終わった一局の分かれ道(最大2つ)へ戻り、一手だけ指し直してみる */
export class ReviewMode implements Mode {
  readonly name = 'match';
  table!: Table;
  points: TurningPoint[] = [];
  private i = 0;
  private game: Game | null = null;
  private ui = h('div', { class: 'layer mt' });
  private coach: Coach;
  private closed = false;
  private busy = true;
  private bar = h('i');
  /** ふり返りに付き合う兄。ねことの一局は、フランクがひとりで見直す */
  private d: Dog | null;

  constructor(
    private app: App,
    private end: MatchEnd,
    private onDone: () => void,
    private where: { venue: VenueId; brother: boolean; earnest?: boolean } = { venue: 'garden', brother: true },
  ) {
    this.coach = new Coach(this.ui, () => {
      const t = this.ui.querySelector<HTMLElement>('.mt-top')!.getBoundingClientRect();
      return { top: `${t.bottom + 10}px` };
    });
    this.ui.append(
      h('div', { class: 'mt-top' }, h('div', { class: 'ls-head' }, h('b', { class: 'ls-name' }, 'ふり返り')), button('おわる', { class: 'chip', icon: 'skip', onTap: () => this.finish() })),
      h('div', { class: 'mt-bottom ls-bottom' }),
    );
    app.ui.prepend(this.ui);
    const v = app.stage.venue(where.venue);
    this.d = seatDogs(app, v, where.brother ? FOES.daniele : null, false);
    app.stage.rig.to(seatedShot(v), 0);
    app.audio.bgm(where.earnest ? null : 'talk_warm');
    app.gfx.onResize = () => this.layout();
  }

  async begin(): Promise<void> {
    this.table = await Table.create(this.app, this.app.stage.venue(this.where.venue));
    if (this.closed) return this.table.dispose();
    const T = this.table, me = this.end.me;
    T.flip = me === 'b';
    T.set(Game.fromMoves(this.end.startFen, this.end.moves).board());
    T.rules = {
      mine: () => (this.busy || !this.game ? [] : this.game.board().flatMap((p, sq) => (p?.color === me ? [sq] : []))),
      targets: (f) => [...new Map((this.game?.legalMoves(f) ?? []).map((m) => [m.to, !!m.captured]))].map(([to, capture]) => ({ to, capture })),
      why: () => (this.where.earnest ? null : this.game),
      onMove: (a, b) => void this.attempt(a, b),
      onStuck: () => this.app.audio.sfx('illegal'),
    };
    this.layout();
    this.app.stage.rig.to(T.shot(), 0.9);
    void this.app.stage.rig.settle().then(() => !this.closed && meetEyes(this.app, this.d));
    this.act('sit_think', 'think');
    const prog = h('div', { class: 'prog' }, this.bar);
    this.coach.show({ text: this.where.earnest ? REVIEW_SAY.wait : '一局を、はじめから見直している。\n少しだけ待っててくれ。', face: 'thinking', steps: prog });
    try {
      this.points = await this.app.engine.review({ startFen: this.end.startFen, moves: this.end.moves, playerColor: me, max: 2 }, (d, t) => (this.bar.style.width = `${(d / Math.max(1, t)) * 100}%`));
    } catch {
      this.points = [];
    }
    if (this.closed) return;
    if (!this.points.length) {
      this.coach.show({ text: this.where.earnest ? REVIEW_SAY.clean : '大きなまちがいは、見当たらなかった。\nいい一局だったぞ。', face: 'win', actions: [{ label: 'おわる', tone: 'orange', run: () => this.finish() }] });
      return;
    }
    this.load();
  }

  private act(pose: Parameters<Dog['setPose']>[0], mood: Dog['mood']): void {
    this.d?.setPose(pose, 0.4);
    if (this.d) this.d.mood = mood;
  }

  private layout(): void {
    if (!this.table) return;
    const t = this.ui.querySelector<HTMLElement>('.mt-top')!.getBoundingClientRect();
    this.table.inset = this.app.gfx.portrait ? { top: t.bottom + 4, bottom: 96, right: 0 } : { top: 14, bottom: 14, right: this.app.gfx.width - t.left + 10 };
    this.table.layout();
    this.app.stage.rig.to(this.table.shot(), 0);
  }

  private load(): void {
    const p = this.points[this.i], played = parseUci(p.played);
    this.game = new Game(p.fen);
    this.table.set(this.game.board());
    this.table.mark({ last: [played.from, played.to], hint: [], check: this.game.inCheck() ? this.game.kingSquare(this.game.turn) : null });
    this.coach.show({
      text: turningText(p, this.i + 1, this.points.length),
      face: 'thinking',
      actions: [{ label: '答えを見る', tone: 'paper', run: () => void this.answer() }],
    });
    this.act('sit_idle', 'smile');
    watchBoard(this.app, this.d, this.table, played.to);
    this.busy = false;
    this.table.enabled = true;
  }

  private async attempt(from: Square, to: Square): Promise<void> {
    const g = this.game!, p = this.points[this.i], T = this.table;
    let promotion: 'q' | 'r' | 'b' | 'n' | undefined;
    if (g.needsPromotion(from, to)) {
      const v = await pickPromotion(this.app.ui, this.end.me, false);
      if (!v) return void T.v.drop(from);
      promotion = v;
    }
    const m = g.move({ from, to, promotion });
    if (!m) return;
    this.busy = true;
    T.enabled = false;
    const s = T.move(m);
    T.mark({ last: [from, to] });
    await wait(s * 1000);
    this.app.audio.sfx(m.captured ? 'piece_capture' : 'piece_place');
    this.coach.show({ text: 'どれどれ……', face: 'thinking' });
    let grade: TryGrade = 'okay', reply: string | undefined;
    try {
      const r = await this.app.engine.tryMove({ fen: p.fen, uci: m.uci, best: p.best, playedUci: p.played });
      grade = r.grade;
      reply = r.reply;
    } catch {
      grade = m.uci === p.best ? 'best' : 'okay';
    }
    if (this.closed) return;
    const good = grade === 'best' || grade === 'good';
    if (reply && !g.status().over) {
      await wait(350);
      const q = g.move(reply);
      if (q) {
        const s2 = T.move(q);
        T.mark({ last: [q.from, q.to] });
        await wait(s2 * 1000);
        this.app.audio.sfx(q.captured ? 'piece_capture' : 'piece_place');
      }
    }
    if (this.closed) return;
    this.app.audio.sfx(good ? 'idea' : 'illegal', { gain: good ? 1 : 0.5 });
    meetEyes(this.app, this.d);
    this.act(good ? 'sit_happy' : 'sit_idle', good ? 'grin' : 'think');
    const again = { label: 'もう一度', tone: good ? ('paper' as const) : ('green' as const), run: () => this.load() };
    this.coach.show({ text: this.where.earnest ? REVIEW_SAY[grade] : gradeText(grade, p.bestCp), face: good ? 'win' : 'thinking', actions: good ? [this.nextAction(), again] : [again, { label: '答えを見る', tone: 'paper', run: () => void this.answer() }] });
  }

  private async answer(): Promise<void> {
    const p = this.points[this.i], T = this.table, b = parseUci(p.best);
    this.busy = true;
    T.enabled = false;
    this.game = new Game(p.fen);
    T.set(this.game.board());
    T.mark({ hint: [b.from, b.to], arrow: { from: b.from, to: b.to, tone: 'hint' } });
    await wait(700);
    // 好手順を3手ぶん、ゆっくり見せる
    for (const u of [p.best, ...p.bestLine.filter((x, i) => !(i === 0 && x === p.best))].slice(0, 3)) {
      if (this.closed) return;
      const m = this.game.move(u);
      if (!m) break;
      const s = T.move(m);
      T.mark({ last: [m.from, m.to] });
      await wait(s * 1000);
      this.app.audio.sfx(m.captured ? 'piece_capture' : 'piece_place');
      await wait(520);
    }
    if (this.closed) return;
    meetEyes(this.app, this.d);
    this.coach.show({ text: this.where.earnest ? REVIEW_SAY.answer : 'こういう道も、あったわけだ。\n次に出会ったら、思い出せばいい。', face: 'smile', actions: [this.nextAction(), { label: 'もう一度', tone: 'paper', run: () => this.load() }] });
  }

  private nextAction() {
    const last = this.i >= this.points.length - 1;
    return { label: last ? 'おわる' : 'つぎの分かれ道', tone: 'orange' as const, run: () => {
      if (last) return this.finish();
      this.i++;
      this.load();
    } };
  }

  private finish(): void {
    if (this.closed) return;
    this.closed = true;
    this.app.engine.cancel();
    this.coach.hide();
    this.onDone();
  }
  update(dt: number): void {
    this.table?.update(dt);
  }
  exit(): void {
    this.closed = true;
    this.app.gfx.onResize = undefined;
    this.table?.dispose();
    void leave(this.ui, 0);
    leaveSeats(this.app, this.d);
  }
}
