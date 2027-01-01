// 相手の強さ（10段階）と、どんなチェスをしてくるか。「対局」で相手をえらぶと出る。フランクの手帳の書きぶりで。
// 「物語を楽しむ」と「歯ごたえも楽しむ」は分けない（本人の希望、2027-01-01）。強さの数字は docs/VERIFICATION.md「10段階」から。
import type { Level } from '../chess/profiles';
import type { PieceType } from '../chess/types';
import { modelOf } from '../characters/coat';

/** 画面に出す、強さの名前。「つよい」は無い。強い相手は、旅のあとの「本気」（本人の希望、2027-01-01） */
export const LEVEL_NAMES: Record<Level, string> = { easy: '物語を楽しむ', normal: '歯ごたえのある\u200bチェスも楽しむ', ex: '本気' };

export interface Temper {
  /** 1〜10 */
  power: number;
  /** ひとことで言うと */
  name: string;
  /** どんなチェスをしてくるか */
  text: string;
}
/** 首にさげた駒と、その色。強さは、この駒の数でしめす */
export const PENDANT: Record<string, readonly [PieceType, string]> = {
  daniele: ['k', '#5b6078'], luca: ['r', '#ee5a4c'], fabio: ['r', '#c9d3e0'], ale: ['n', '#a473dd'], marco: ['b', '#b93a58'], rino: ['p', '#57b36c'], gianluigi: ['k', '#5b8fe0'], andrea: ['q', '#ffcb4d'],
};

const TEMPERS: Record<string, { story: Temper; ex?: Temper }> = {
  daniele: {
    story: { power: 3, name: 'お手本の兄', text: '駒をきれいにならべて、盤のまん中をとる。考える時間を、ちゃんとくれる。' },
    ex: { power: 10, name: 'しずかな嵐', text: 'しずかに駒をととのえて、動ける場所をへらしてくる。うっかりも、手かげんも、なし。' },
  },
  luca: {
    story: { power: 2, name: 'クイーンまっしぐら', text: 'すぐにクイーンで、どーんと来る。守りは、るすになりがち。' },
    ex: { power: 7, name: 'みんなで、どーん', text: 'クイーンは、がまん。仲間を先にならべてから、いっせいに攻めてくる。' },
  },
  fabio: {
    story: { power: 2, name: '守りのキャプテン', text: 'まず、キャスリング。仲間どうしで、しっかり守りあう。' },
    ex: { power: 8, name: '守って、切りかえす', text: '守りの形のまま、こっちのすきを見つけて、いっきに反撃してくる。' },
  },
  ale: {
    story: { power: 4, name: 'とびはねるナイト', text: 'ナイトの両取りと、ピンがとくい。つぎにナイトがとぶ先を、よく見て。' },
    ex: { power: 7, name: '先まわりのナイト', text: 'ナイトのいい場所を先に作ってから、両取りをしかけてくる。' },
  },
  marco: {
    story: { power: 4, name: '気前のいい突撃', text: '駒をさし出して、攻めてくる。もらう前に、つぎの手を考えよう。' },
    ex: { power: 8, name: 'ためて、つき破る', text: 'じっくり準備をしてから、ここぞという所で、駒をさし出してくる。' },
  },
  rino: {
    story: { power: 5, name: 'とまらない、ねらい', text: '一手ごとに、なにかをねらってくる。「いま、なにをねらった？」を忘れずに。' },
    ex: { power: 8, name: '逃げ道も、ふさぐ', text: 'ねらいを重ねながら、こっちの逃げ道まで、へらしてくる。' },
  },
  gianluigi: {
    story: { power: 5, name: '最後の門番', text: 'すきを見せずに駒を交換して、終盤のポーンで勝ちに来る。' },
    ex: { power: 8, name: '門番、前へ', text: 'かたい守りのまま、ポーンをどんどん進めてくる。' },
  },
  andrea: {
    story: { power: 7, name: '盤ぜんぶの司令塔', text: '盤ぜんぶを使って、動ける場所を、少しずつせばめてくる。' },
    ex: { power: 9, name: '見えている司令塔', text: 'まん中をにぎって、動ける場所を、順番に消していく。' },
  },
  tito: { story: { power: 2, name: 'とびつきねこ', text: '取れる駒には、なんでもとびつく。ただで取れる駒を、置いておかないこと。' } },
  adriano: { story: { power: 3, name: '待ちぶせねこ', text: '守りをかためて、こっちがくずれるのを、じっと待っている。' } },
};
/** 街のねこは、もとのねこと同じ指し方 */
export const temperOf = (id: string, ex = false): Temper => {
  const t = TEMPERS[modelOf(id)];
  return (ex && t.ex) || t.story;
};
