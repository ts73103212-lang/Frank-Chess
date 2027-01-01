// 大会のことば。ラジオの知らせ・負けた友だちの声援・会場のひとこと。
import type { News } from '../game/cup';
import { FRIENDS } from './friends';

const UPSET = [(w: string, l: string) => `番くるわせ！ ${w}が、${l}をやぶりました！`, (w: string, l: string) => `なんと、${l}が敗れました！ 勝ったのは${w}！`];
const PLAIN = [(w: string, l: string) => `${w}が、${l}に勝ちました。`, (w: string, l: string) => `${w}、${l}をおさえて先へ。`, (w: string, l: string) => `長いラリーのすえ、${l}に${w}が勝利。`];
/** ラジオの声。i は、その回の何番めの知らせか */
export const radioWords = (n: News, i: number): string => {
  const l = n.upset ? UPSET : PLAIN;
  return (n.round === 3 ? '決勝。' : '') + l[i % l.length](FRIENDS[n.win].name, FRIENDS[n.lose].name);
};
/** 80回をこえたとき、大会で負けた友だちがフランクにかける声 */
export const CHEERS: Record<string, string> = {
  daniele: 'フランク、球だけを見ろ！', luca: 'フランク、すっごいよ！', fabio: 'ひざだ、フランク！', ale: 'いい絵だ、そのまま！',
  marco: 'がはは、止まるな！', rino: 'はしれ、はしれー！', gianluigi: '……落とすなよ。', andrea: '……まだ、行ける。',
};
