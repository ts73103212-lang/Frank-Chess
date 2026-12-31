// 本屋のねこの、本えらび。いまの気分を3つから選ぶと、パジーナが、ゴンドラの山から1冊すすめてくれる。
// 本の中身は、これまでの友だちの話。だれのことか、名前は言わない。
import type { Journey } from '../journey';
import type { Line } from '../../ui/talk';

export type Mood = 'laugh' | 'brave' | 'calm';
export const MOODS: readonly { label: string; value: Mood }[] = [{ label: 'わらいたい', value: 'laugh' }, { label: '勇気がほしい', value: 'brave' }, { label: 'しずかにしたい', value: 'calm' }];
export const BOOKS: Record<Mood, { name: string; lines: Line[] }> = {
  laugh: { name: '『ボールは、どこへ行く？』', lines: [
    { text: '白い海岸で、ボールを追う犬の話。\nころがる先で、友だちがふえていく。' },
    { who: 'frank', face: 'win', text: 'あははは！\nこの犬、ぼく、知ってる気がする！' },
  ] },
  brave: { name: '『3匹たりない船』', lines: [
    { text: '船長は、いちばん小さな声の子に\n聞いた。「きみなら、どうする？」' },
    { who: 'frank', face: 'check', text: '……小さな声でも、いいんだ。\nなんだか、元気が出てきた！' },
  ] },
  calm: { name: '『兄さんのしおり』', lines: [
    { text: 'どの本にも、同じしおりがあった。\n先に読んだだれかの、小さな足あと。' },
    { who: 'frank', face: 'thinking', text: '足あと……。\nぼくも、その先を読んでみたいな。' },
  ] },
};

/** 選び終えたら true */
export async function choice(j: Journey): Promise<boolean> {
  const { app } = j, key = 'libro', again = !!j.trip.flags[key];
  const m = await app.talk.choose({ who: 'venezia_pagina', face: 'smile', text: again ? '読み終わりましたか？\nつぎは、どんな気分でしょう。' : 'この舟の本は、気分で選ぶの。\nいま、どんな気持ちですか？' }, [...MOODS, { label: 'またあとで', value: null }]);
  if (!m) {
    await app.talk.close();
    return false;
  }
  const b = BOOKS[m];
  app.audio.sfx('page_turn');
  await app.converse([{ who: 'venezia_pagina', face: 'thinking', text: `それなら……これ。\n${b.name}` }, ...b.lines]);
  j.trip.flags[key] = 1;
  app.save.save();
  return true;
}
