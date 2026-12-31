// 友だちとの一局の前に出る、短い幕。「バーリの勝負」。盤と曲の用意は、この幕の裏で進む。
import type { Foe } from '../data/foes';
import { fresh, h, leave, wait } from './dom';
import { faceUrl } from './talk';

/** 幕を出しておく長さ(ms)。押せば、すぐ次へ */
const HOLD = 2700;

export interface DuelCard {
  /** 見せ終わるか、押されるまで */
  shown: Promise<void>;
  close(): Promise<void>;
}

/** 2匹の、いちばん不敵な顔。向きは変えない（左右を反転すると、白い耳の先が反対になる） */
export function duelCard(ui: HTMLElement, foe: Foe, city: string, latin: string, calm: boolean, title = `${city}の勝負`): DuelCard {
  const side = (who: string, name: string, cls: string) => {
    const img = h('img', { src: faceUrl(who, 'check'), alt: '' });
    return { img, el: h('div', { class: `du-side ${cls}` }, h('div', { class: 'du-face' }, img), h('b', null, name)) };
  };
  const a = side(foe.id, foe.name, 'foe'), b = side('frank', 'フランク', 'me');
  let next!: () => void;
  const tapped = new Promise<void>((r) => (next = r));
  const el = h('button', { type: 'button', class: `duel${calm ? ' calm' : ''}`, id: 'duel', 'aria-label': `${title}。${foe.name}とフランク。押すと始まる`, data: fresh(), on: { click: () => next() }, style: { '--foe': foe.color } }, a.el, b.el, h('div', { class: 'du-mid' }, h('small', null, latin), h('strong', null, title)));
  // 顔の絵が届いてから動かし始める。届かなくても、待たせすぎない
  void Promise.race([Promise.all([a.img, b.img].map((i) => i.decode().catch(() => undefined))), wait(700)]).then(() => el.classList.add('go'));
  ui.append(el);
  return { shown: Promise.race([wait(HOLD), tapped]), close: () => leave(el, 260) };
}
