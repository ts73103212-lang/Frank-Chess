// 勝ち星の絵。灯った星と、輪かくだけの星。色だけにたよらず、形でも分かるようにする。
import type { SaveData } from '../core/save';
import { complete, litOf, type Seat, SEAT_NAMES, seatsOf } from '../data/stars';
import { h } from './dom';
import { phrase } from './phrase';
import { faceUrl, NAMES } from './talk';

const POINTS = Array.from({ length: 10 }, (_, i) => {
  const a = ((i * 36 - 90) * Math.PI) / 180, r = i % 2 ? 4.7 : 10;
  return `${(12 + r * Math.cos(a)).toFixed(1)},${(12.6 + r * Math.sin(a)).toFixed(1)}`;
}).join(' ');
/** 星1つ。多角形を2枚重ねて、ふちを付ける */
export const STAR = `<svg viewBox="0 0 24 24" aria-hidden="true">${`<polygon points="${POINTS}"/>`.repeat(2)}</svg>`;

export const star = (on: boolean, cls = ''): HTMLElement => h('i', { class: `seat ${on ? 'on' : ''} ${cls}`, html: STAR });
const told = (d: SaveData, id: string, l: Seat[]): string => {
  const lit = litOf(d, id);
  return l.map((s) => `${SEAT_NAMES[s]}${lit.includes(s) ? 'に勝った' : 'はまだ'}`).join('、');
};
/** 顔の隅に置く、小さな星のならび */
export function starsFor(d: SaveData, id: string, of?: 'match' | 'lift'): HTMLElement {
  const l = seatsOf(d, id, of), lit = litOf(d, id);
  return h('span', { class: `seats ${complete(d, id) ? 'all' : ''}`, role: 'img', 'aria-label': `勝ち星: ${told(d, id, l)}` }, l.map((s) => star(lit.includes(s))));
}
/** 勝ったその場で、顔の隅に星が1つ灯る。got は、いま灯った席 */
export function gained(d: SaveData, id: string, got: Seat): HTMLElement {
  const l = seatsOf(d, id), lit = litOf(d, id), all = complete(d, id);
  return h('div', { class: `gained ${all ? 'all' : ''} ${d.settings.calm ? 'calm' : ''}`, role: 'status', id: 'gained' },
    h('img', { src: faceUrl(id, 'smile'), alt: '' }),
    h('div', null, h('span', { class: 'seats', 'aria-hidden': 'true' }, l.map((s) => star(lit.includes(s), s === got ? 'new' : ''))), h('p', null, phrase(all ? `${NAMES[id]}の星が、ぜんぶそろった！` : `${SEAT_NAMES[got]}の星が灯った！`))));
}
