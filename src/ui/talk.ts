import { button, fresh, h, icon, leave, wait } from './dom';
import type { OpponentId } from '../core/save';
import { FRIENDS } from '../data/friends';
import { dyed, mobOf, modelOf } from '../characters/coat';
import { phrase } from './phrase';

export type Who = OpponentId;
export type FaceName = 'smile' | 'thinking' | 'check' | 'in-check' | 'win' | 'loss';

export interface Line {
  who?: Who | null;
  face?: FaceName;
  text: string;
  /** この行が出た瞬間に起こすこと */
  act?: () => void;
}
export interface Choice<T> {
  label: string;
  sub?: string;
  value: T;
}

export const NAMES: Record<Who, string> = { frank: 'フランク', radio: 'ラジオ', tito: 'ティト', adriano: 'アドリアーノ', ...Object.fromEntries(Object.entries(FRIENDS).map(([k, f]) => [k, f.name])) };
/** 街のねこの、染めた顔。preloadFaces が作る。できるまでは、もとのねこの顔 */
const dyedFaces = new Map<string, string>();
/** 兄が本気の間は、会話も名札も大写しも、銀のモノクルの顔になる */
let earnest = false;
export const setEarnest = (on: boolean): void => void (earnest = on);
export const faceUrl = (who: string, face: FaceName): string => dyedFaces.get(`${who}_${face}`) ?? `./assets/portraits/${earnest && who === 'daniele' ? 'daniele-ex' : modelOf(who)}_${face}.webp`;

/** 先に絵を読んでおき、表情が変わる瞬間に空白を出さない */
const cache = new Map<string, HTMLImageElement>();
export function preloadFaces(who: Who[]): void {
  for (const w of who)
    for (const f of ['smile', 'thinking', 'check', 'in-check', 'win', 'loss'] as const) {
      const mob = mobOf(w), key = `${w}_${f}`;
      if (mob) {
        if (dyedFaces.has(key)) continue;
        const im = new Image();
        im.onload = () => dyedFaces.set(key, dyed(mob, im, im.naturalWidth >> 1, im.naturalHeight >> 1).toDataURL('image/webp', 0.9));
        im.src = `./assets/portraits/${mob.base}_${f}.webp`;
        continue;
      }
      const u = faceUrl(w, f);
      if (cache.has(u)) continue;
      const im = new Image();
      im.src = u;
      cache.set(u, im);
    }
}

const SPEED = [58, 34, 18, 0];

/** 会話の窓。画面のどこを押しても、文字送り→次へ と進む */
export class Talk {
  private root: HTMLElement;
  private box: HTMLElement;
  private name: HTMLElement;
  private shown: HTMLElement;
  private rest: HTMLElement;
  private face: HTMLImageElement;
  private more: HTMLElement;
  private live: HTMLElement;
  private skipBtn: HTMLButtonElement;
  private tap: (() => void) | null = null;
  private openedAt = 0;
  skipping = false;
  speed: 0 | 1 | 2 | 3 = 1;
  onBlip?: (who: Who) => void;
  onSpeak?: (who: Who | null, on: boolean) => void;

  constructor(private host: HTMLElement) {
    this.name = h('div', { class: 'talk-name' });
    this.shown = h('span');
    this.rest = h('span', { class: 'talk-rest', 'aria-hidden': 'true' });
    this.face = h('img', { class: 'talk-face', alt: '' });
    this.more = h('div', { class: 'talk-more' }, icon('next'));
    this.live = h('div', { class: 'sr', 'aria-live': 'polite' });
    this.skipBtn = button('スキップ', { class: 'chip talk-skip', icon: 'skip', onTap: () => this.skip() });
    this.box = h('div', { class: 'talk-box' }, this.name, h('p', { class: 'talk-text' }, this.shown, this.rest), this.more);
    this.root = h('div', { class: 'talk', on: { click: () => this.onTap() } }, this.skipBtn, h('div', { class: 'talk-in' }, this.face, this.box), this.live);
  }

  get open(): boolean {
    return this.root.isConnected;
  }

  private onTap(): void {
    // 開いた直後の指離しを、誤って1行目の送りに使わない
    if (performance.now() - this.openedAt < 220) return;
    this.tap?.();
  }
  skip(): void {
    this.skipping = true;
    this.tap?.();
  }
  /** 外（キーボードなど）から送る */
  advance(): void {
    this.onTap();
  }

  private show(o: { skippable?: boolean } = {}): void {
    this.skipBtn.hidden = o.skippable === false;
    if (!this.root.isConnected) {
      this.root.classList.remove('leave');
      this.host.append(this.root);
      this.openedAt = performance.now();
    }
  }

  private setFace(l: Line): void {
    const who = l.who ?? null;
    this.root.dataset.who = who ?? 'none';
    this.name.textContent = who ? NAMES[who] : '';
    this.name.hidden = !who;
    this.face.hidden = !who;
    if (who) {
      const u = faceUrl(who, l.face ?? 'smile');
      if (this.face.getAttribute('src') !== u) {
        this.face.src = u;
        this.face.classList.remove('pop');
        void this.face.offsetWidth;
        this.face.classList.add('pop');
      }
    }
  }

  async say(l: Line): Promise<void> {
    l.act?.();
    if (this.skipping) return;
    this.show();
    this.setFace(l);
    this.live.textContent = `${l.who ? NAMES[l.who] + '、' : ''}${l.text}`;
    this.more.classList.remove('on');
    const text = phrase(l.text), chars = [...text];
    const step = SPEED[this.speed];
    let i = 0, done = step === 0;
    this.onSpeak?.(l.who ?? null, true);
    this.tap = () => (done = true);
    while (i < chars.length && !done) {
      i++;
      this.shown.textContent = chars.slice(0, i).join('');
      this.rest.textContent = chars.slice(i).join('');
      const c = chars[i - 1];
      if (c === '\u200b') continue;
      if (l.who && i % 2 === 1 && !/[\s、。…！？「」]/.test(c)) this.onBlip?.(l.who);
      await wait(/[。！？]/.test(c) ? step * 7 : /[、…]/.test(c) ? step * 4 : step);
    }
    this.shown.textContent = text;
    this.rest.textContent = '';
    this.onSpeak?.(l.who ?? null, false);
    if (this.skipping) return;
    this.more.classList.add('on');
    await new Promise<void>((r) => (this.tap = r));
    this.tap = null;
  }

  async choose<T>(l: Line | null, options: Choice<T>[]): Promise<T> {
    // 選ぶ場面は、早送りの途中でも必ず止まる
    this.skipping = false;
    this.show({ skippable: false });
    if (l) {
      l.act?.();
      this.setFace(l);
      this.shown.textContent = phrase(l.text);
      this.rest.textContent = '';
      this.live.textContent = l.text;
    }
    this.more.classList.remove('on');
    this.tap = null;
    this.box.classList.toggle('hide', !l);
    return new Promise<T>((resolve) => {
      const list = h(
        'div',
        { class: 'talk-choices', data: fresh() },
        options.map((o, i) =>
          button([h('b', { class: o.label.includes('\u200b') ? 'words' : '' }, o.label), o.sub ? h('small', null, o.sub) : null], {
            class: i === 0 ? 'choice first' : 'choice',
            onTap: () => {
              void leave(list, 120);
              this.box.classList.remove('hide');
              this.openedAt = performance.now();
              resolve(o.value);
            },
          }),
        ),
      );
      this.root.append(list);
    });
  }

  async run(lines: Line[]): Promise<void> {
    for (const l of lines) await this.say(l);
  }

  async close(): Promise<void> {
    this.skipping = false;
    this.tap = null;
    this.onSpeak?.(null, false);
    await leave(this.root, 160);
  }
}
