// 終章のことば。旅を終えた翌朝の庭から、門の七つの駒、城の上の一局、そのあとまで。
// 何のことかは、だれも説明しない。知らない人には、ただの朝と、ただの一局に見えてよい。
import type { FaceName, Line, Who } from '../ui/talk';

/** 語り。第0章の OPENING と、同じ形 */
export const DAWN = ['夏が、すこしだけ すすんだローマ。\n窓の旗は、もう、ほとんど しまわれている。', 'その朝も、兄は、ぶどう棚のそばにいた。'];

export interface Souvenir {
  /** いちばん早く勝った友だちと、その手数 */
  best: { name: string; moves: number } | null;
  /** 旅で食べた物の名前 */
  food: string | null;
}
/** みやげ話。中身は、手帳の記録から */
export const souvenirs = ({ best, food }: Souvenir): Line[] => [
  { who: 'daniele', face: 'smile', text: 'おかえり、フランク。\nさあ、聞かせてくれ。ぜんぶだ。' },
  ...(best
    ? ([
        { who: 'frank', face: 'win', text: `あのね、あのね！ ぼく、\n${best.name}に、${best.moves}手で勝ったんだよ！` },
        { who: 'daniele', face: 'win', text: `${best.moves}手！\nあいつ、いまごろ しっぽをかんでるぞ。` },
      ] as Line[])
    : ([
        { who: 'frank', face: 'win', text: 'あのね、あのね！ ぼく、\nともだちが、七匹もできたんだよ！' },
        { who: 'daniele', face: 'win', text: 'ああ。みんなから、手紙が来てる。\nどれも、おまえの話ばかりだ。' },
      ] as Line[])),
  ...(food
    ? ([
        { who: 'frank', face: 'smile', text: `それからね、${food}！\nおかわり、しちゃった。` },
        { who: 'daniele', face: 'win', text: 'はは。どうりで、\nすこし大きくなったと思った。' },
      ] as Line[])
    : []),
];

/** 庭の赤いラジオ。手帳の、さいごの1枚にもなる */
export const DAWN_VOICE = '——夏のはじめに、赤い札で去った若い選手が、\nさいごの夜に、帰ってきました。';
export const DAWN_FRANK = '……その選手、\n兄ちゃんと、おんなじ名前だ。';
export const DAWN_RADIO: Line[] = [
  { who: 'radio', face: 'smile', text: DAWN_VOICE },
  { who: 'frank', face: 'thinking', text: DAWN_FRANK },
  { who: 'daniele', face: 'win', text: '…………。' },
];
export const ALL_NOTES: Line[] = [
  { who: 'frank', face: 'win', text: 'あ、そうだ！ 兄ちゃんの書き置き、\nぜんぶ見つけたよ。ぜんぶ、解いた！' },
];
/** ここで、音がぜんぶ止まる */
export const ALL: Line = { who: 'daniele', face: 'thinking', text: '……ぜんぶ？' };
/** ここから、兄の顔が変わる */
export const NEVER: Line = { who: 'daniele', face: 'check', text: 'そういえば、まだ一度も\n本気でやったことがなかったな。' };
export const SHALL_WE: Line = { who: 'daniele', face: 'check', text: '……一局、どうだ？' };
export const WAS_IT: Line[] = [
  { who: 'frank', face: 'in-check', text: '……いままでの、\n本気じゃなかったの？' },
  { who: 'daniele', face: 'smile', text: 'ああ。' },
];
export const NOT_YET: Line[] = [{ who: 'daniele', face: 'smile', text: 'そうか。\nおれは、いつでもいい。' }];
export const YES: Line[] = [
  { who: 'frank', face: 'check', text: 'やる！' },
  { who: 'daniele', face: 'check', text: '城の上で待ってる。\n鍵は、もう、ぜんぶ持ってるはずだ。' },
];
export const KEYS: Line[] = [{ who: 'frank', face: 'thinking', text: '鍵……？' }];
/** 友だちにもらった七つの駒が光る幕。鍵は、これだった */
export const TITLE = ['七つ、そろった', 'Tutti e sette'] as const;
export const ANSWER_GOAL = '兄に、返事をしよう';

// ---------------------------------------------------------------- 静かな町と、門

/** 終章の間だけの、ねこたちのひとこと */
export const TITO_HUSH: Line[] = [
  { who: 'tito', face: 'thinking', text: 'よっと……旗も、これで しまいだ。\n祭りのあとは、静かでいけねえ。' },
  { who: 'tito', face: 'in-check', text: '……さっき、あいつが通ったぜ。\nかけてたのか。あの、めがね。' },
  { who: 'frank', face: 'thinking', text: 'ティトは、見たことあるの？' },
  { who: 'tito', face: 'smile', text: 'むかし、いちどだけな。\n……いってきな、ちびすけ。' },
];
export const ADRIANO_HUSH: Line[] = [
  { who: 'adriano', face: 'thinking', text: '七つの駒が、そろったようだな。\nひとつずつ、自分の手で はめなさい。' },
  { who: 'adriano', face: 'smile', text: 'わしは、見ているだけだ。\nきょうは、おまえの門だ。' },
];
export const GATE_START: Line[] = [{ who: null, text: '七つのくぼみに、七つの駒。\n友だちの顔が、ひとつずつ うかぶ。' }];
/** はめる順に、友だちとひとこと。音は、旅の順に1段ずつ上がる（Re から高い Do まで） */
export const CHEERS: readonly { who: Who; face: FaceName; text: string }[] = [
  { who: 'luca', face: 'win', text: 'どーんといけ！' },
  { who: 'fabio', face: 'check', text: 'まず、守りだ。' },
  { who: 'ale', face: 'smile', text: '美しくね。' },
  { who: 'marco', face: 'check', text: '惜しむな！' },
  { who: 'rino', face: 'win', text: 'つづけて、つづけて！' },
  { who: 'gianluigi', face: 'smile', text: '最後まで、\nあきらめるな。' },
  { who: 'andrea', face: 'smile', text: '……盤ぜんぶを、見て。' },
];
/** 七つともはめたのに、門は動かない。足りないのは、はじめの Do */
export const ONE_MORE: Line[] = [
  { who: 'frank', face: 'thinking', text: '……あれ？ 開かない。' },
  { who: null, text: '首の白いポーンが、\n小さく ふるえている。' },
];

// ---------------------------------------------------------------- 城の上

export const MEET_TOP: Line[] = [
  { who: 'daniele', face: 'check', text: '来たな、フランク。' },
  { who: 'frank', face: 'smile', text: '来たよ、兄ちゃん。\n門、開いたよ。' },
  { who: 'daniele', face: 'smile', text: 'ルカ、ファビオ、アーレ、マルコ、\nリーノ、ジャンルイジ、アンドレア。\n……いい顔になったな。' },
  { who: 'daniele', face: 'check', text: 'すわれよ。\nここからは、兄じゃない。相手だ。' },
];
export const AGAIN_TOP: Line[] = [{ who: 'daniele', face: 'check', text: 'すわれよ。\n日は、まだ沈まない。' }];
export const RESUME_TOP: Line[] = [{ who: 'daniele', face: 'check', text: '盤は、そのままにしてある。\nおまえの番から、逃げるなよ。' }];

/** 盤の前で、兄が言うことは、これだけ */
export const NO_LESSON = 'きょうは、教えない。';
export const LENS_OFF = '……おまえの手は、\nおれの目で見る。';

export const LAST: Record<'win' | 'loss' | 'draw', Line[]> = {
  win: [
    { who: 'daniele', face: 'in-check', text: '……おれの、負けだ。' },
    { who: 'daniele', face: 'win', text: 'はじめて本気でやって、はじめて負けた。\n……うれしいもんだな、フランク。' },
    { who: 'frank', face: 'smile', text: 'へへ。……もう一回、やる？' },
    { who: 'daniele', face: 'win', text: 'はは！ ……ああ。\nなんどでもだ。' },
  ],
  loss: [
    { who: 'daniele', face: 'smile', text: 'いい一局だった。' },
    { who: 'frank', face: 'loss', text: '……くやしい。\nくやしいけど、もう一回やりたい。' },
    { who: 'daniele', face: 'win', text: 'その「もう一回」が言えるやつが、\n強くなるんだ。' },
    { who: 'daniele', face: 'smile', text: 'いつでも、ここにいる。' },
  ],
  draw: [
    { who: 'daniele', face: 'thinking', text: '引き分けか。\n最後まで、よく守ったな。' },
    { who: 'frank', face: 'win', text: 'まけてないってことだよね？ やった！' },
    { who: 'daniele', face: 'smile', text: '……つぎは、決めよう。\nいつでも、ここにいる。' },
  ],
};
/** 二度め からの勝ち */
export const LAST_AGAIN: Line[] = [
  { who: 'daniele', face: 'in-check', text: '……また、おれの負けだ。' },
  { who: 'daniele', face: 'win', text: 'まぐれじゃ、なかったな。' },
  { who: 'frank', face: 'win', text: 'へへ。……もう一回？' },
  { who: 'daniele', face: 'win', text: 'ああ。なんどでもだ。' },
];
export const SILVER = { title: '銀の盤と駒', text: '兄の、しまってあった盤です。\n庭と城の上の一局で使えます。\n盤は「設定」で、いつでも選べます。' };
/** 分かれ道の見直しで、本気の兄が言うこと */
export const REVIEW_SAY = {
  wait: '一局を、はじめから見直す。\n……すこし、待て。',
  clean: '大きなまちがいは、無い。\nおれが、読み勝っただけだ。',
  best: 'それだ。\nその手が、いちばん こわかった。',
  good: '悪くない。\nそれでも、おれは苦しかった。',
  okay: '指せる手だ。\nだが、まだ上がある。',
  worse: 'それは、読んでいる。\nもう一度だ。',
  'same-mistake': 'さっきと、同じ道だ。\nもう一度だ。',
  answer: 'こういう道もあった。\nつぎは、おまえが見つけろ。',
} as const;
