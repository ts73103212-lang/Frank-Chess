import type { Piece, Square } from '../chess/types';
import { mating, stubborn } from '../chess/mate';
import { Game, parseUci } from '../chess/rules';
import { reach, shortest, type CollectStep, type LessonDef, type PositionStep } from '../data/lessons';
import type { App, Mode } from '../game/app';
import { button, h, leave, wait } from '../ui/dom';
import { phrase } from '../ui/phrase';
import type { FaceName } from '../ui/talk';
import type { Marks } from './board3d';
import type { Dog } from '../characters/dog';
import { FOES } from '../data/foes';
import type { VenueId } from '../world/townmap';
import { leaveSeats, meetEyes, seatDogs, seatedShot, watchBoard } from './seat';
import { Table } from './table';
import { Coach, pickPromotion } from './ui';

/** 盤の前にすわって教わる、短い練習。1つずつ終えるたびに記録する */
export class LessonMode implements Mode {
  readonly name = 'lesson';
  table!: Table;
  private ui = h('div', { class: 'layer mt lesson-ui' });
  private coach: Coach;
  private bar = h('div', { class: 'steps' });
  private title = h('b', { class: 'ls-name' });
  private closed = false;
  private at = 0;
  private step = 0;
  /** 進行中の問題。画面の試験からも読む */
  state: { cheese: Square[]; at: Square; foes: Square[]; moves: number; game: Game | null; tries: number; found: Set<string>; mid: string | null; /** あと何手で詰ませるか */ left: number } = { cheese: [], at: 0, foes: [], moves: 0, game: null, tries: 0, found: new Set(), mid: null, left: 1 };
  private busy = true;
  /** 向かいで教える兄。書き置きの問題では、いない */
  private d: Dog | null;

  constructor(
    private app: App,
    private o: {
      lessons: LessonDef[];
      onDone: (finished: boolean) => void;
      skipLabel: string;
      from?: number;
      /** 兄の書き置きの問題。街のその盤で、ひとりで解く */
      note?: VenueId;
    },
  ) {
    this.at = o.from ?? 0;
    this.coach = new Coach(this.ui, () => this.place());
    this.ui.append(
      h('div', { class: 'mt-top' }, h('div', { class: 'ls-head' }, this.title, this.bar), button(o.skipLabel, { class: 'chip', icon: 'skip', onTap: () => this.end(false), id: 'lesson-skip' })),
      h('div', { class: 'mt-bottom ls-bottom' }, button('もう一度', { class: 'chip', icon: 'undo', onTap: () => !this.busy && this.restart(), id: 'lesson-retry' }), button('道すじを見る', { class: 'chip', icon: 'bulb', onTap: () => !this.busy && this.showHint(), id: 'lesson-hint' })),
    );
    this.ui.hidden = true;
    app.ui.prepend(this.ui);
    const v = app.stage.venue(o.note ?? 'garden');
    this.d = seatDogs(app, v, o.note ? null : FOES.daniele);
    app.stage.rig.to(seatedShot(v), 0);
    app.audio.bgm('talk_warm');
    app.gfx.onResize = () => this.layout();
    if (o.lessons.length > 1) this.bar.replaceChildren(...o.lessons.map(() => h('i')));
  }

  async begin(): Promise<void> {
    this.table = await Table.create(this.app, this.app.stage.venue(this.o.note ?? 'garden'));
    if (this.closed) return this.table.dispose();
    this.table.rules = {
      mine: () => (this.busy ? [] : this.state.game ? this.state.game.board().flatMap((p, sq) => (p?.color === 'w' ? [sq] : [])) : [this.state.at]),
      targets: (from) => {
        const g = this.state.game, s = this.now;
        if (g) return [...new Map(g.legalMoves(from).map((m) => [m.to, !!m.captured]))].map(([to, capture]) => ({ to, capture }));
        const c = s as CollectStep;
        return reach(c.piece, this.state.at, c.walls ?? [], this.state.foes);
      },
      why: () => this.state.game,
      onMove: (a, b) => void (this.state.game ? this.playPosition(a, b) : this.playCollect(a, b)),
      onStuck: () => this.app.audio.sfx('illegal'),
      onSelect: (sq) => (sq === null ? meetEyes(this.app, this.d) : watchBoard(this.app, this.d, this.table, sq)),
    };
    this.load(true);
    await wait(900);
    if (this.closed) return;
    this.ui.hidden = false;
    this.layout();
    this.app.stage.rig.to(this.table.shot(), 1.1);
    await wait(560);
    if (this.closed) return;
    this.app.stage.frank.setVisible(false);
    await this.app.stage.rig.settle();
    if (!this.closed) this.load();
  }

  private get now(): CollectStep | PositionStep {
    return this.o.lessons[this.at].steps[this.step];
  }

  private layout(): void {
    if (!this.table) return;
    const { width: w, height: ht, portrait } = this.app.gfx;
    const b = this.ui.querySelector<HTMLElement>('.ls-bottom')!.getBoundingClientRect(), t = this.ui.querySelector<HTMLElement>('.mt-top')!.getBoundingClientRect();
    this.table.inset = portrait ? { top: t.bottom + 4, bottom: Math.max(80, ht - b.top + 10), right: 0 } : { top: 14, bottom: 14, right: w - t.left + 10 };
    this.table.layout();
    if (!this.ui.hidden) this.app.stage.rig.to(this.table.shot(), 0);
  }
  private place(): Partial<CSSStyleDeclaration> {
    const t = this.ui.querySelector<HTMLElement>('.mt-top')!.getBoundingClientRect();
    return { top: `${t.bottom + 10}px` };
  }

  /** 問題のはじめから。2手以上の問題でも、相手の返事の前まで戻る */
  private restart(): void {
    this.state.mid = null;
    this.load();
  }

  private load(quiet = false): void {
    const s = this.now, l = this.o.lessons[this.at], T = this.table;
    this.title.replaceChildren(phrase(l.name), ...(l.group === 'puzzle' ? [h('small', null, l.about)] : []));
    [...this.bar.children].forEach((e, i) => (e.className = i < this.at ? 'ok' : i === this.at ? 'on' : ''));
    const keep = this.state.found;
    this.state = { cheese: [], at: 0, foes: [], moves: 0, game: null, tries: this.state.tries, found: s.kind === 'position' && s.goal.type === 'escape' ? keep : new Set(), mid: this.state.mid, left: this.state.mid ? this.state.left : s.kind === 'position' && s.goal.type === 'mate' ? (s.goal.in ?? 1) : 1 };
    if (s.kind === 'collect') {
      const b: (Piece | null)[] = Array(64).fill(null);
      b[s.at] = { type: s.piece, color: 'w' };
      s.walls?.forEach((w) => (b[w] = { type: 'p', color: 'w' }));
      s.foes?.forEach((w) => (b[w] = { type: 'p', color: 'b' }));
      Object.assign(this.state, { cheese: [...s.cheese], at: s.at, foes: [...(s.foes ?? [])] });
      T.set(b);
      T.treats(s.cheese.filter((c) => !s.foes?.includes(c)));
    } else {
      this.state.game = new Game(this.state.mid ?? s.fen);
      T.set(this.state.game.board());
      T.treats([]);
    }
    this.marks();
    if (quiet) return;
    this.say(s.text, 'smile');
    this.busy = false;
    T.enabled = true;
  }

  private marks(extra: Marks = {}): void {
    const g = this.state.game;
    this.table.mark({ check: g?.inCheck() ? g.kingSquare(g.turn) : null, warn: g ? [] : this.state.foes.filter((f) => this.state.cheese.includes(f)), ...extra });
  }
  private say(text: string, face: FaceName, actions: Parameters<Coach['show']>[0]['actions'] = []): void {
    const w = this.state.found.size;
    const s = this.now;
    const steps = s.kind === 'position' && s.goal.type === 'escape' ? h('div', { class: 'steps in' }, s.goal.ways.map((_, i) => h('i', { class: i < w ? 'ok' : '' }))) : undefined;
    this.coach.show({ text, face, actions, steps, from: this.o.note ? '兄の書き置き' : undefined });
    this.app.audio.sfx(this.o.note ? 'paper' : 'blip_daniele', { gain: 0.7 });
    const { d } = this;
    if (!d) return;
    d.setPose(face === 'win' ? 'sit_happy' : face === 'thinking' ? 'sit_think' : 'sit_idle');
    d.mood = face === 'win' ? 'grin' : face === 'thinking' ? 'think' : 'smile';
    meetEyes(this.app, d);
  }

  // ---------------------------------------------------------------- チーズ集め

  private async playCollect(a: Square, b: Square): Promise<void> {
    const s = this.now as CollectStep, st = this.state, T = this.table;
    this.busy = true;
    T.enabled = false;
    const eatFoe = st.foes.includes(b), got = st.cheese.includes(b);
    st.at = b;
    st.moves++;
    st.foes = st.foes.filter((f) => f !== b);
    const sec = T.hop(a, b, eatFoe);
    this.marks();
    await wait(sec * 1000 + 40);
    if (this.closed) return;
    this.app.audio.sfx(eatFoe ? 'piece_capture' : 'piece_place');
    if (got) {
      st.cheese = st.cheese.filter((c) => c !== b);
      this.app.audio.sfx('floor_note', { index: Math.min(7, s.cheese.length - st.cheese.length + 1) });
      this.app.vibrate(14);
      T.treats(st.cheese.filter((c) => !st.foes.includes(c)));
      this.marks();
    }
    if (!st.cheese.length) return this.clear(s.done);
    // ポーンなどで、もう届かなくなったら戻す
    if (!shortest(s, st.at, st.cheese, st.foes)) {
      this.say('おっと、もう届かないな。\nもう一度、はじめから行こう。', 'thinking');
      await wait(1500);
      if (!this.closed) this.load();
      return;
    }
    if (st.moves === s.par + 3) this.say('ゆっくりでいい。\n「道すじを見る」を押してもいいぞ。', 'smile');
    this.busy = false;
    T.enabled = true;
  }

  // ---------------------------------------------------------------- 本物の局面

  private async playPosition(from: Square, to: Square): Promise<void> {
    const s = this.now as PositionStep, g = this.state.game!, T = this.table;
    let promotion: 'q' | 'r' | 'b' | 'n' | undefined;
    if (g.needsPromotion(from, to)) {
      const p = await pickPromotion(this.app.ui, 'w', false);
      if (!p) {
        T.v.drop(from);
        T.select(null);
        return;
      }
      promotion = p;
    }
    // 2手目からは、詰みへ続く手ならどれでもいい
    const { left, mid } = this.state, next = left > 1 && mid ? mating(g, left) : [s.hint];
    const m = g.move({ from, to, promotion });
    if (!m) return;
    this.busy = true;
    T.enabled = false;
    const sec = T.move(m);
    this.table.mark({ last: [from, to], check: g.inCheck() ? g.kingSquare('b') : null });
    await wait(sec * 1000 + 60);
    if (this.closed) return;
    this.app.audio.sfx(m.captured ? 'piece_capture' : m.castle ? 'castle' : m.promotion ? 'promotion' : 'piece_place');
    const goal = s.goal;
    if (goal.type === 'escape') {
      const way = m.captured ? 'capture' : m.piece === 'k' ? 'move' : 'block', dup = this.state.found.has(way);
      this.state.found.add(way);
      if (this.state.found.size === goal.ways.length) return this.clear(s.done);
      const word = { move: '「逃げる」', block: '「間に入る」', capture: '「取る」' }[way], left = goal.ways.filter((x) => !this.state.found.has(x)).map((x) => ({ move: '逃げる', block: '間に入る', capture: '取る' })[x]);
      if (!dup) this.app.audio.sfx('idea');
      this.say(dup ? `${word}は、もう見つけたな。\nのこりは「${left.join('」「')}」だ。` : `そう、${word}だ。\nのこりは「${left.join('」「')}」。`, dup ? 'thinking' : 'smile');
      await wait(1700);
      if (this.closed) return;
      const keep = this.state.found;
      this.load(true);
      this.state.found = keep;
      this.busy = false;
      T.enabled = true;
      return;
    }
    if (goal.type === 'mate' && left > 1 && !m.mate && next.includes(m.uci)) return this.reply(s);
    const ok = goal.type === 'mate' ? m.mate : goal.ok.includes(m.uci);
    if (ok) {
      if (m.mate) this.app.audio.sfx('mate');
      return this.clear(s.done);
    }
    this.state.tries++;
    this.app.audio.sfx('illegal', { gain: 0.6 });
    const own = this.state.mid ? undefined : s.wrong?.[m.uci];
    this.say(own ?? (this.state.mid ? 'まだ、にげ道がある。\nキングが動けなくなる手を、さがそう。' : s.wrong?.['*']) ?? 'うーん、もう一度だ。', 'thinking');
    await wait(own ? 3200 : 1900);
    if (this.closed) return;
    const tries = this.state.tries;
    this.load(true);
    this.busy = false;
    T.enabled = true;
    if (tries >= 2) this.showHint();
  }

  /** 詰みへ続く手だった。相手が返事をして、続きへ */
  private async reply(s: PositionStep): Promise<void> {
    const g = this.state.game!, T = this.table;
    this.app.audio.sfx('idea');
    await wait(620);
    if (this.closed) return;
    const list = stubborn(g, this.state.left - 1), m = g.move(list[Math.floor(Math.random() * list.length)])!;
    const sec = T.move(m);
    T.mark({ last: [m.from, m.to], check: g.inCheck() ? g.kingSquare('w') : null });
    await wait(sec * 1000 + 60);
    if (this.closed) return;
    this.app.audio.sfx(m.captured ? 'piece_capture' : 'piece_place');
    this.state.mid = g.fen();
    this.state.left--;
    this.state.tries = 0;
    this.say(s.mid?.[(s.goal as { in: number }).in - this.state.left - 1] ?? 'さあ、もう一手だ。', 'smile');
    this.busy = false;
    T.enabled = true;
  }

  private showHint(): void {
    const s = this.now, st = this.state;
    this.table.select(null);
    let a: Square, b: Square;
    if (s.kind === 'collect') {
      const p = shortest(s, st.at, st.cheese, st.foes);
      if (!p?.length) return;
      [a, b] = [st.at, p[0]];
    } else {
      let u = s.hint;
      if (st.mid) u = mating(st.game!, st.left)[0] ?? u;
      if (s.goal.type === 'escape') {
        // まだ見つけていない方法を見せる
        const m = st.game!.legalMoves().find((x) => !st.found.has(x.captured ? 'capture' : x.piece === 'k' ? 'move' : 'block'));
        if (m) u = m.uci;
      }
      ({ from: a, to: b } = parseUci(u));
    }
    this.marks({ hint: [a, b], arrow: { from: a, to: b, tone: 'hint' } });
  }

  private async clear(text: string): Promise<void> {
    const l = this.o.lessons[this.at], lastStep = this.step === l.steps.length - 1;
    this.app.audio.sfx('idea', { delay: 0.1 });
    if (lastStep) {
      this.app.save.data.lessons[l.id] = Date.now();
      this.app.save.save();
    }
    const last = lastStep && this.at === this.o.lessons.length - 1;
    if (last) this.app.jingle('lesson_clear');
    this.say(text, 'win', [
      {
        label: last ? 'できた！' : 'つぎへ',
        tone: 'orange',
        run: () => {
          if (last) return this.end(true);
          if (lastStep) {
            this.at++;
            this.step = 0;
          } else this.step++;
          this.state.tries = 0;
          this.state.found = new Set();
          this.restart();
        },
      },
    ]);
  }

  private end(finished: boolean): void {
    if (this.closed) return;
    this.closed = true;
    this.coach.hide();
    if (this.table) this.table.enabled = false;
    this.o.onDone(finished);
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
