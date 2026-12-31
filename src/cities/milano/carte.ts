// 先読みの札。盤を解くと、すみから出てくる。いまフランクが指した答えが、もう書いてある。
import { PIECE_NAME } from '../../match/board2d';
import { PUZZLES } from '../../data/puzzles';
import type { PieceType } from '../../chess/types';
import type { App } from '../../game/app';
import type { Line } from '../../ui/talk';
import { h, leave } from '../../ui/dom';
import { phrase } from '../../ui/phrase';

/** 札が出る盤の用事 */
export const CARTE = ['luca', 'fabio', 'ale', 'marco', 'rino', 'gigi'] as const;
const NO = ['一', '二', '三', '四', '五', '六'];

/** 問題の答えの1手目を、札のことばに。「クイーンは、f6へ。」 */
export function foretell(puzzle: string): string {
  const p = PUZZLES.find((x) => x.id === puzzle)!, from = p.hint.slice(0, 2), to = p.hint.slice(2, 4);
  const row = [...p.fen.split(' ')[0].split('/')[8 - Number(from[1])]].flatMap((c) => (/\d/.test(c) ? Array<string>(Number(c)).fill('') : [c]));
  const piece = row['abcdefgh'.indexOf(from[0])].toLowerCase() as PieceType;
  return `${PIECE_NAME[piece]}は、\n${to}へ。`;
}

/** n 枚めの札を見たときの、フランク。3枚めで、耳がぺたり */
export const REACT: readonly Line[] = [
  { who: 'frank', face: 'thinking', text: 'あれ？ いま指した手が、\nもう書いてある……。' },
  { who: 'frank', face: 'thinking', text: 'また、札だ。\n……また、当たってる。' },
  { who: 'frank', face: 'in-check', text: 'ぼくの考えること、\nぜんぶ知ってるみたい……。' },
  { who: 'frank', face: 'thinking', text: '4枚め。書いた子は、\nぼくより、ずっと先にいる。' },
  { who: 'frank', face: 'check', text: '5枚めも、当たり。\n……だれだか、わかってきた。' },
  { who: 'frank', face: 'check', text: 'これで、6枚。\n……1つも、はずれなかった。' },
];

let app: App | null = null, el: HTMLElement | null = null;
/** parts が、街にいる間だけ入れる */
export const bind = (a: App | null): void => {
  app = a;
  if (!a) el?.remove(), (el = null);
};
/** いま何枚め（1〜6）か。この盤の用事は、話のあとで済みになる */
const count = (): number => {
  const done = app?.save.data.trips.milano?.done ?? {};
  return Math.min(6, CARTE.filter((k) => done[k]).length + 1);
};

/** 金のふちの札。back は、うらの字 */
export function card(front: string, no = '', back = ''): HTMLElement {
  return h('div', { class: `milano-carta${back ? ' turn' : ''}`, 'aria-hidden': 'true' }, h('div', null, h('p', { class: 'front' }, h('small', null, no), phrase(front)), back ? h('p', { class: 'back' }, phrase(back)) : null));
}
function show(c: HTMLElement | null): void {
  const { talk } = app!;
  if (el) void leave(el, 200);
  el = c;
  if (!c || talk.skipping) return void (el = null);
  app!.ui.append(c);
  app!.audio.sfx('paper');
}

/** 盤を解いたあとの話に、札の場面を足す */
export function carta(puzzle: string, lines: Line[], back = ''): Line[] {
  const see: Line = {
    ...REACT[0],
    get text() { return REACT[count() - 1].text; },
    get face() { return REACT[count() - 1].face; },
    act: () => show(card(foretell(puzzle), NO[count() - 1])),
  };
  return [...lines, see, ...(back ? [{ who: 'frank', face: 'in-check', text: 'うらにも、字がある……！', act: () => show(card(foretell(puzzle), '', back)) } as Line] : []),
    { who: 'frank', face: 'check', text: back ? '……大聖堂だ。\nあの子が、待ってる。' : '札は、ポケットに\nしまっておこう。', act: () => show(null) }];
}
