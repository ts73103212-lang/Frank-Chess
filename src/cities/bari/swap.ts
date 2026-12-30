// とりかえっこ市場。海の幸とカゴの値打ちを数えて、「どっちが得？」に答える。値打ちは、駒とおなじ。
import type { Journey } from '../journey';
import type { PieceType } from '../../chess/types';
import { pieceIcon } from '../../match/board2d';
import { button, fresh, h, leave, wait } from '../../ui/dom';
import { phrase } from '../../ui/phrase';

export type Good = 'shell' | 'fish' | 'basket' | 'octopus';
/** 品物の値打ち。となりは、おなじ値打ちの駒 */
export const GOODS: Record<Good, { name: string; worth: number; piece: string; types: readonly PieceType[] }> = {
  shell: { name: '貝', worth: 1, piece: 'ポーン', types: ['p'] },
  fish: { name: '魚', worth: 3, piece: 'ナイト・ビショップ', types: ['n', 'b'] },
  basket: { name: 'カゴ', worth: 5, piece: 'ルーク', types: ['r'] },
  octopus: { name: 'タコ', worth: 9, piece: 'クイーン', types: ['q'] },
};
export type Side = 'left' | 'same' | 'right';
export interface Deal { left: [Good, number]; right: [Good, number] }
export const DEALS: readonly Deal[] = [
  { left: ['shell', 4], right: ['basket', 1] },
  { left: ['fish', 3], right: ['octopus', 1] },
  { left: ['octopus', 1], right: ['basket', 2] },
];
export const worth = ([g, n]: [Good, number]): number => GOODS[g].worth * n;
export const better = (d: Deal): Side => {
  const l = worth(d.left), r = worth(d.right);
  return l === r ? 'same' : l > r ? 'left' : 'right';
};

const INK = 'stroke="#5d4326" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"';
const PIC: Record<Good, string> = {
  shell: `<path d="M32 54C14 50 7 36 11 24 14 14 23 10 32 10s18 4 21 14c4 12-3 26-21 30z" fill="#f7c9a8" ${INK}/><path d="M32 53V11M32 53L20 14M32 53L44 14M32 53L12 25M32 53L52 25" fill="none" stroke="#c98762" stroke-width="2"/><path d="M25 51h14l3 6H22z" fill="#eeb18c" ${INK}/>`,
  fish: `<path d="M6 32C14 18 34 16 46 30L58 20v24L46 34C34 48 14 46 6 32z" fill="#8fc4dd" ${INK}/><path d="M10 34c8 8 24 9 34-1-10 4-24 5-34 1z" fill="#eef7fa"/><circle cx="16" cy="29" r="2.600" fill="#2c2a33"/><path d="M24 25q4 7 0 14M32 24q4 8 0 14" fill="none" stroke="#4d8cab" stroke-width="2"/>`,
  basket: `<path d="M14 30C14 8 50 8 50 30" fill="none" stroke="#8a5a2c" stroke-width="5"/><path d="M8 29h48l-6 27H14z" fill="#d9a259" ${INK}/><path d="M11 38h42M13 47h38M20 30l3 25M32 30v25M44 30l-3 25" stroke="#8a5a2c" stroke-width="2.500" fill="none"/>`,
  octopus: `<path d="M14 34C6 40 12 52 5 54M22 40c-4 6 0 14-6 17M32 42c0 8 0 10 0 16M42 40c4 6 0 14 6 17M50 34c8 6 2 18 9 20" fill="none" stroke="#a34a63" stroke-width="7" stroke-linecap="round"/><path d="M12 28C12 12 20 5 32 5s20 7 20 23c0 10-8 16-20 16S12 38 12 28z" fill="#d9728a" ${INK}/><circle cx="25" cy="29" r="3" fill="#2c2a33"/><circle cx="39" cy="29" r="3" fill="#2c2a33"/><path d="M28 36q4 3 8 0" fill="none" stroke="#2c2a33" stroke-width="2" stroke-linecap="round"/>`,
};
const pic = (g: Good): HTMLElement => h('span', { class: 'bari-pic', html: `<svg viewBox="0 0 64 64" aria-hidden="true">${PIC[g]}</svg>` });
const tray = ([g, n]: [Good, number]): HTMLElement =>
  h('div', { class: 'bari-tray' }, h('div', { class: 'bari-goods', data: { n: String(n) } }, Array.from({ length: n }, () => pic(g))), h('b', null, `${GOODS[g].name} × ${n}`), h('span', { class: 'bari-sum' }));

/** 3回の「どっちが得？」と、値打ちの表。何度まちがえても、答えるまで待つ */
export async function swapGame(j: Journey): Promise<void> {
  const { app } = j;
  for (const [i, d] of DEALS.entries())
    await new Promise<void>((done) => {
      const ans = better(d), l = tray(d.left), r = tray(d.right), say = h('p', { class: 'bari-say', role: 'status' }, phrase('どっちが得？'));
      const row = h('div', { class: 'bari-answers' });
      const answer = (s: Side, b: HTMLButtonElement) => {
        if (s !== ans) {
          app.audio.sfx('illegal');
          b.disabled = true;
          say.textContent = phrase('おしい！ もう一度数えてみよう');
          for (const [t, x] of [[l, d.left], [r, d.right]] as const) t.querySelector('.bari-sum')!.textContent = `${GOODS[x[0]].worth} が ${x[1]}つ`;
          return;
        }
        app.audio.sfx('point');
        app.vibrate(18);
        for (const [t, x, on] of [[l, d.left, ans !== 'right'], [r, d.right, ans !== 'left']] as const) {
          t.querySelector('.bari-sum')!.textContent = `ぜんぶで ${worth(x)}`;
          t.classList.toggle('on', on);
        }
        say.textContent = phrase(ans === 'same' ? 'せいかい！ おなじ値打ちだ' : `せいかい！ ${GOODS[ans === 'left' ? d.left[0] : d.right[0]].name}のほうが得`);
        row.replaceChildren(button(i + 1 < DEALS.length ? 'つぎの品物' : '値打ちの表を見る', { class: 'orange wide', icon: 'next', onTap: () => void leave(el, 160).then(done) }));
        row.dataset.born = fresh().born;
      };
      for (const [s, t] of [['left', '左'], ['same', 'おなじ'], ['right', '右']] as const) {
        const b: HTMLButtonElement = button(t, { class: s === 'same' ? 'paper' : 'orange', id: `bari-${s}`, onTap: () => answer(s, b) });
        row.append(b);
      }
      const el = h('div', { class: 'bari-card', data: fresh() },
        h('div', { class: 'bari-head' }, h('b', null, 'とりかえっこ市場'), h('small', null, `${i + 1} / ${DEALS.length}`)),
        h('div', { class: 'bari-price' }, (Object.keys(GOODS) as Good[]).map((g) => h('span', null, pic(g), h('b', null, String(GOODS[g].worth))))),
        h('div', { class: 'bari-trays' }, l, r), say, row);
      app.ui.append(el);
    });
  await wait(60);
  await new Promise<void>((done) => {
    const el = h('div', { class: 'bari-card bari-table', data: fresh() },
      h('div', { class: 'bari-head' }, h('b', null, '駒の値打ち')),
      (Object.keys(GOODS) as Good[]).map((g) => h('div', { class: 'bari-row' }, pic(g), h('i', null, GOODS[g].types.map((t) => pieceIcon(t, 'w'))), h('span', null, GOODS[g].piece), h('b', null, String(GOODS[g].worth)))),
      h('p', { class: 'bari-say' }, phrase('キングだけは、とりかえっこできない')),
      button('おぼえた！', { class: 'orange wide', icon: 'check', onTap: () => void leave(el, 160).then(done) }));
    app.audio.sfx('idea');
    app.ui.append(el);
  });
}
