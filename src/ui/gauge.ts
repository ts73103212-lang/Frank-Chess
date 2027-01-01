// 相手の強さを、首にさげた駒と同じ駒の数でしめす。ねこは、さかなの数。「対局」と、ランダム連戦のくじに出る。
import { FOES } from '../data/foes';
import { PENDANT, type Temper } from '../data/temper';
import type { MatchResult, Run, SaveData } from '../core/save';
import { h } from './dom';
import { phrase } from './phrase';
import { faceUrl } from './talk';

const COL = { k: 0, q: 1, r: 2, b: 3, n: 4, p: 5 } as const, TOP = 10;

/** 10個の駒。power 個だけ色がつく */
export function pips(id: string, power: number): HTMLElement {
  const p = PENDANT[id], style = { '--c': p?.[1] ?? '#ee9a3a', '--x': `${p ? COL[p[0]] * 20 : 0}%` };
  return h('div', { class: `pips ${p ? '' : 'fish'}`, role: 'img', 'aria-label': power ? `手ごたえ ${TOP}のうち${power}` : '手ごたえは、まだわからない', style },
    Array.from({ length: TOP }, (_, i) => h('i', { class: i < power ? 'on' : '', style: { '--i': String(i) } })));
}

/** えらんだ相手の、手ごたえと指し方。t が無ければ、まだ指していない */
export function gauge(id: string, t: Temper | null, ex: boolean, tally?: { win: number; loss: number; draw: number }): HTMLElement {
  return h('section', { class: `gauge ${ex ? 'ex' : ''} ${t ? '' : 'yet'}`, id: 'gauge', 'aria-label': `${FOES[id].name}の手ごたえ` },
    h('div', { class: 'gg-top' }, h('b', null, ex ? '本気の手ごたえ' : '手ごたえ'), tally ? h('small', null, `${tally.win}勝 ${tally.loss}敗${tally.draw ? ` ${tally.draw}分け` : ''}`) : null),
    pips(id, t?.power ?? 0),
    h('strong', null, t ? t.name : '？？？'),
    h('p', null, phrase(t ? t.text : '一局指すと、手ごたえと、どんなチェスをするかが、ここに書きこまれます。')));
}

/** 「対局」で見せる分。指したことのある相手だけ。本気は、本気で指したことがあるときだけ */
export function gaugeOf(d: SaveData, id: string, ex: boolean, of: (id: string, ex?: boolean) => Temper): HTMLElement {
  const t = d.tally[id], mine = t && (ex ? t.ex : t.ex ? { win: t.win - t.ex.win, loss: t.loss - t.ex.loss, draw: t.draw - t.ex.draw } : t);
  const done = !!mine && mine.win + mine.loss + mine.draw > 0;
  return gauge(id, done ? of(id, ex) : null, ex, done ? mine : undefined);
}

const MARK: Record<MatchResult, string> = { win: '○', loss: '●', draw: '△' }, WORD: Record<MatchResult, string> = { win: '勝ち', loss: '負け', draw: '引き分け' };
/** ランダム連戦の星取り表。まだの相手は「？」 */
export const roundsOf = (run: Run): HTMLElement =>
  h('ol', { class: 'rounds' }, run.foes.map((id, i) => {
    const m = run.marks[i], now = i === run.marks.length;
    return h('li', { class: m ?? (now ? 'now' : ''), 'aria-label': m ? `${i + 1}局め ${FOES[id].name}に${WORD[m]}` : `${i + 1}局め まだ` },
      m ? [h('img', { src: faceUrl(id, m === 'win' ? 'loss' : m === 'loss' ? 'win' : 'smile'), alt: '' }), h('b', null, MARK[m])] : h('span', null, '？'));
  }));
