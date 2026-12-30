import type { Color, PieceType, PromotionType } from '../chess/types';
import { button, fresh, h, leave, wait } from '../ui/dom';
import { phrase } from '../ui/phrase';
import { faceUrl, type FaceName, type Who } from '../ui/talk';
import { PIECE_NAME, pieceIcon } from './board2d';

const VALUE: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** 名札。顔・名前・取った駒・残り時間 */
export class Plate {
  readonly root: HTMLElement;
  private img: HTMLImageElement;
  private cap = h('span', { class: 'cap' });
  private clk = h('span', { class: 'clk', hidden: true });
  private face_: FaceName = 'smile';
  private capKey = '';
  constructor(
    readonly who: Who,
    name: string,
  ) {
    this.img = h('img', { src: faceUrl(who, 'smile'), alt: '' });
    this.root = h('div', { class: 'plate' }, this.img, h('div', null, h('div', { class: 'nm' }, name), this.cap), this.clk);
  }
  set face(f: FaceName) {
    if (f === this.face_) return;
    this.face_ = f;
    this.img.src = faceUrl(this.who, f);
    this.img.classList.remove('swap');
    void this.img.offsetWidth;
    this.img.classList.add('swap');
  }
  get face(): FaceName {
    return this.face_;
  }
  turn(on: boolean): void {
    this.root.classList.toggle('turn', on);
  }
  /** taken: この側が取った駒 */
  captured(taken: PieceType[], color: Color, lead: number): void {
    const l = [...taken].sort((a, b) => VALUE[b] - VALUE[a]), key = l.join('') + lead;
    if (key === this.capKey) return;
    this.capKey = key;
    this.cap.replaceChildren(...l.map((t) => pieceIcon(t, color)), ...(lead > 0 ? [h('em', null, `+${lead}`)] : []));
  }
  clock(ms: number | null): void {
    this.clk.hidden = ms === null;
    if (ms === null) return;
    const s = Math.ceil(ms / 1000), t = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (this.clk.textContent !== t) this.clk.textContent = t;
    this.clk.classList.toggle('low', ms < 20000);
  }
}

/** 相手のひとこと。短く出て、自然に消える */
export class Say {
  private el: HTMLElement | null = null;
  private timer = 0;
  constructor(
    private host: HTMLElement,
    /** 出す高さ。盤の見え方が変わるので、出すたびに尋ねる */
    private top: () => number,
  ) {}
  show(text: string, sec = 2.6): void {
    this.hide();
    const el = h('div', { class: 'mt-say', role: 'status', style: { top: `${Math.round(this.top())}px` } }, phrase(text));
    this.el = el;
    this.host.append(el);
    this.timer = window.setTimeout(() => this.hide(), sec * 1000);
  }
  hide(): void {
    clearTimeout(this.timer);
    if (this.el) void leave(this.el, 200);
    this.el = null;
  }
}

export interface CoachAction {
  label: string;
  run: () => void;
  tone?: 'green' | 'orange' | 'paper';
  /** 押しても閉じない */
  keep?: boolean;
}

/** 兄が盤の横から教える窓。盤を隠さない場所に出す */
export class Coach {
  private el: HTMLElement | null = null;
  private text = h('p');
  private img = h('img', { alt: '' });
  constructor(
    private host: HTMLElement,
    private place: () => Partial<CSSStyleDeclaration>,
  ) {}
  get open(): boolean {
    return !!this.el;
  }
  show(o: { text: string; face?: FaceName; who?: Who; actions?: CoachAction[]; steps?: HTMLElement; /** 声ではなく、書き置きのときの見出し */ from?: string }): void {
    this.img.src = faceUrl(o.who ?? 'daniele', o.face ?? 'smile');
    this.text.textContent = phrase(o.text);
    const acts = (o.actions ?? []).map((a, i) =>
      button(a.label, {
        class: a.tone === 'paper' ? 'paper' : a.tone === 'orange' ? 'orange' : a.tone === 'green' || i === 0 ? '' : 'paper',
        onTap: () => {
          if (!a.keep) this.hide();
          a.run();
        },
      }),
    );
    const el = h('div', { class: o.from ? 'coach letter' : 'coach', data: fresh(), role: 'dialog', 'aria-live': 'polite' }, this.img, h('div', null, o.from ? h('small', { class: 'from' }, o.from) : null, o.steps ?? null, this.text), acts.length ? h('div', { class: 'acts' }, acts) : null);
    Object.assign(el.style, this.place());
    this.el?.remove();
    this.el = el;
    this.host.append(el);
  }
  hide(): void {
    if (this.el) void leave(this.el, 150);
    this.el = null;
  }
}

/** 表情の大写し。押さなくても自然に流れていく */
export async function cutIn(host: HTMLElement, o: { who: Who; face: FaceName; text: string; color: string; calm: boolean; rev?: boolean }): Promise<void> {
  const el = h('div', { class: `cut ${o.rev ? 'rev' : ''} ${o.calm ? 'calm' : ''}`, style: { '--cc': o.color } }, h('img', { src: faceUrl(o.who, o.face), alt: '' }), h('b', null, o.text));
  host.append(el);
  await wait(1450);
  el.remove();
}

/** 昇格先を選ぶ。閉じれば、その手は指さない */
export function pickPromotion(host: HTMLElement, color: Color, first: boolean): Promise<PromotionType | null> {
  return new Promise((resolve) => {
    const done = (v: PromotionType | null) => {
      void leave(back, 160);
      resolve(v);
    };
    const back = h(
      'div',
      { class: 'sheet-back mid', data: fresh(), role: 'dialog', 'aria-label': 'どの駒になる？', on: { click: (e) => e.target === back && done(null) } },
      h(
        'div',
        { class: 'dialog' },
        h('h2', null, '何になりたい？'),
        first ? h('p', null, 'いちばん奥まで歩いたポーンは、\n好きな駒に生まれ変われる。') : null,
        h(
          'div',
          { class: 'promo' },
          (['q', 'r', 'b', 'n'] as const).map((t) => h('button', { type: 'button', on: { click: () => done(t) } }, pieceIcon(t, color), PIECE_NAME[t])),
        ),
        button('やめる', { class: 'text', onTap: () => done(null), sfx: 'ui_back' }),
      ),
    );
    host.append(back);
  });
}

export const VALUES = VALUE;
