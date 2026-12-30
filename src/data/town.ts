// 広くなったローマの流れ。5つのしるし（詰めチェス3問と、ねことの2局）を集めると、城の門が開く。
// 文章はここに集め、場所は tools/world/plan.py から来る見取り図（rome_map.json）に従う。
import type { OpponentId } from '../core/save';
import type { Line } from '../ui/talk';
import type { AreaName, VenueId } from '../world/townmap';

export type StopId = 'cafe' | 'arena' | 'tito' | 'bridge' | 'gate';
/** しるしのもらえる所。並びは、教える順 */
export interface Stop {
  id: StopId;
  venue: VenueId;
  /** 詰めチェスの番号（puzzles.ts の id） */
  puzzle?: string;
  /** 指す相手 */
  foe?: OpponentId;
  /** 画面の上に出す行き先 */
  goal: string;
  /** はじめて近づいたとき */
  before: Line[];
  /** しるしをもらったとき */
  after: Line[];
}

export const STOPS: readonly Stop[] = [
  {
    id: 'cafe', venue: 'cafe', puzzle: 'roma-1', goal: '路地のカフェで、盤を見よう',
    before: [
      { who: null, text: 'だれかが指しかけたままの盤。\nすみに、見おぼえのある字の紙がはさんである。' },
      { who: null, text: '「フランクへ。白の番だ。\nあと一手で決まる。　ダニエレ」' },
      { who: 'frank', face: 'win', text: '兄ちゃんの字だ！' },
    ],
    after: [
      { who: 'frank', face: 'win', text: 'できた！\nルークがふたつで、はしごみたい。' },
      { who: null, text: '足もとで、金の足あとがひとつ光った。' },
      { who: 'frank', face: 'thinking', text: 'つぎは……まるくて大きいほうだ！' },
    ],
  },
  {
    id: 'arena', venue: 'arena', puzzle: 'roma-2', goal: 'コロッセオ前の大きな盤へ',
    before: [
      { who: 'frank', face: 'in-check', text: 'おっきい盤！\n駒が、ぼくとおんなじくらいある！' },
      { who: null, text: '盤のふちに、二枚目の紙。\n「クイーンは強い。でも、ひとりで行かせるな。　ダニエレ」' },
    ],
    after: [
      { who: 'frank', face: 'win', text: 'ビショップが、うしろで見ててくれた！' },
      { who: 'tito', face: 'check', text: '……へえ。やるじゃん、そこのコーギー。' },
      { who: 'frank', face: 'in-check', text: 'えっ。だれ？' },
    ],
  },
  {
    id: 'tito', venue: 'tito', foe: 'tito', goal: '柱の上のねこと、一局',
    before: [
      { who: 'tito', face: 'smile', text: 'おれはティト。\nこのコロッセオの、王さ。' },
      { who: 'frank', face: 'thinking', text: '王さま？ かんむり、ないよ？' },
      { who: 'tito', face: 'check', text: 'いいんだよ。みんな昼寝でいそがしいから、\nおれが王なんだ。' },
      { who: 'tito', face: 'thinking', text: '兄ちゃんをさがしてるんだろ？\nおれと一局やったら、しるしをやるよ。' },
      { who: 'frank', face: 'win', text: 'やる！' },
    ],
    after: [
      { who: 'tito', face: 'smile', text: 'おまえの兄ちゃん？\nああ、あの紺色か。毎朝ここを通るぜ。' },
      { who: 'tito', face: 'thinking', text: '強いのなんの。\n……でもさ、一度も本気の顔を見せないんだ。' },
      { who: 'frank', face: 'thinking', text: '本気の、顔……？' },
      { who: 'tito', face: 'win', text: '川へ出て、橋をわたりな。\n城は、その先だ。' },
    ],
  },
  {
    id: 'bridge', venue: 'bridge', puzzle: 'roma-3', goal: '天使の橋の、まんなかへ',
    before: [
      { who: 'frank', face: 'in-check', text: 'わあ……。\n羽のはえた犬が、いっぱい！' },
      { who: null, text: '橋のまんなかの盤に、三枚目の紙。\n「こんどは二手だ。一手めで、逃げ道をふさげ。　ダニエレ」' },
    ],
    after: [
      { who: 'frank', face: 'win', text: '二手先が、見えた！' },
      { who: null, text: '城の上で、鐘がひとつ鳴った。' },
    ],
  },
  {
    id: 'gate', venue: 'gate', foe: 'adriano', goal: '城の門の前へ',
    before: [
      { who: 'adriano', face: 'check', text: '足あとが、四つ。\n……よく集めたな。' },
      { who: 'adriano', face: 'thinking', text: '最後のひとつは、わしが持っている。\nすわりなさい。' },
    ],
    after: [
      { who: 'frank', face: 'smile', text: '兄ちゃんも、ここで勝ったの？' },
      { who: 'adriano', face: 'thinking', text: 'いいや。勝てるところで、わざと駒を引いた。\nだから、わしだけが知っている。' },
      { who: 'adriano', face: 'check', text: 'あれは、まだだれにも見せていない。\n……ほんとうの強さを、な。' },
    ],
  },
];

/** 兄が、先に城へ行くと言いのこすところ。入門を終えたあと */
export const LEAVE_NEW: Line[] = [
  { who: 'daniele', face: 'smile', text: 'これで、ぜんぶだ。' },
  { who: 'frank', face: 'in-check', text: 'え、もう？' },
  { who: 'daniele', face: 'check', text: 'おぼえることは少ない。\n考えることが、いっぱいあるだけだ。' },
  { who: 'daniele', face: 'smile', text: 'あとは、街が教えてくれる。' },
];
/** 入門をとばしたとき、または、ルールを知っているとき */
export const LEAVE_RULES: Line[] = [
  { who: 'daniele', face: 'smile', text: '来たな。\n駒の動かし方は、もう知ってるんだったな。' },
  { who: 'frank', face: 'smile', text: 'うん！ 兄ちゃんの後ろで、ずっと見てたもん。' },
  { who: 'daniele', face: 'check', text: 'それなら、説明はなしだ。\nあとは、街が教えてくれる。' },
];
export const LEAVE_SKILLED: Line[] = [
  { who: 'daniele', face: 'thinking', text: '……その目。もう読みはじめてるな。' },
  { who: 'frank', face: 'check', text: 'えへへ。きょうは勝つつもりだよ。' },
  { who: 'daniele', face: 'check', text: 'いいだろう。\nおまえとやるなら、いい場所がある。' },
];
/** 城が見えている間のことば。どの始め方でも同じ */
export const LEAVE_CASTLE: Line[] = [
  { who: 'daniele', face: 'thinking', text: '川のむこうに、まるい城が見えるだろ。\nおれは、あの上で待ってる。' },
  { who: 'frank', face: 'in-check', text: 'お城の上！？' },
  { who: 'daniele', face: 'check', text: '門は、足あとを五つ集めると開く。\n金色の足あとを、たどっておいで。' },
  { who: 'daniele', face: 'smile', text: '……そこで、一局やろう。' },
];
/** 指し慣れている子への、もうひとこと */
export const LEAVE_HINT: Line = { who: 'daniele', face: 'thinking', text: '急ぐなら、門番に勝負をいどめ。\n勝てば、足あとがなくても通してくれる。' };

/** しるしを数えながら出す、短い知らせ */
export const PAW_TOAST = (n: number): string => `金の足あと　${n} / ${STOPS.length}`;

/** ねことの一局のあと */
export const CAT_AFTER: Record<'tito' | 'adriano', Record<'win' | 'loss' | 'draw' | 'give', Line[]>> = {
  tito: {
    win: [
      { who: 'tito', face: 'in-check', text: 'うにゃあ！？\nお、おれの王国が……。' },
      { who: 'frank', face: 'smile', text: '楽しかった！ またやろうね！' },
      { who: 'tito', face: 'win', text: '……へへ。へんなやつ。\nほら、しるしだ。持ってけ。' },
    ],
    loss: [
      { who: 'tito', face: 'win', text: 'にゃはは！\nコロッセオの王は、おれ！' },
      { who: 'frank', face: 'loss', text: 'ううー。もう一回！' },
      { who: 'tito', face: 'smile', text: 'いいぜ。何回でも来な。\nおれ、ひまだから。' },
    ],
    draw: [
      { who: 'tito', face: 'thinking', text: '引き分けかあ。\n王さまが、ふたりになっちゃうな。' },
      { who: 'frank', face: 'smile', text: 'じゃあ、もう一回！' },
    ],
    give: [
      { who: 'tito', face: 'thinking', text: 'おまえ、しつこいなあ。\n……きらいじゃないぜ、そういうの。' },
      { who: 'tito', face: 'smile', text: 'ほら、しるしだ。持ってけ。' },
    ],
  },
  adriano: {
    win: [
      { who: 'adriano', face: 'in-check', text: '……ほう。' },
      { who: 'adriano', face: 'win', text: 'みごとだ。\n短い足で、よくここまで歩いた。' },
    ],
    loss: [
      { who: 'adriano', face: 'smile', text: 'いい負け方だ。' },
      { who: 'frank', face: 'loss', text: '負けに、いいとか、あるの？' },
      { who: 'adriano', face: 'thinking', text: 'ある。どこで曲がったかを、おぼえている負けだ。\n……もう一局、指すかね。' },
    ],
    draw: [
      { who: 'adriano', face: 'thinking', text: '引き分けか。\n門も、半分だけ開けたい気分だな。' },
      { who: 'adriano', face: 'smile', text: '……もう一局、どうかね。' },
    ],
    give: [
      { who: 'adriano', face: 'smile', text: '三度も、最後まで指したな。\nその根気が、五つめのしるしだ。' },
    ],
  },
};

/** ねこの盤は、はじめから駒が少ない。そのわけと、さっき解いた詰めチェスとのつながり（指し慣れている子の盤はふつうなので、言わない） */
export const CAT_BOARD: Record<'tito' | 'adriano', Line[]> = {
  tito: [
    { who: 'tito', face: 'smile', text: '駒は、これだけだ。\nほかのやつらは、昼寝してる。' },
    { who: 'frank', face: 'win', text: 'ルークが、ふたつある。\n……カフェの、はしごができるかも！' },
  ],
  adriano: [
    { who: 'adriano', face: 'smile', text: 'わしの盤は、いつも途中から始まる。\n待っているうちに、少しずつへってな。' },
    { who: 'frank', face: 'thinking', text: 'クイーンは、ひとりで行かせない。\n……だれに、見ててもらおうかな。' },
  ],
};

/** 大きな盤を解くまえに、ティトに話しかけたとき */
export const TITO_WAIT: Line[] = [
  { who: 'tito', face: 'check', text: 'おっと。王さまに会うには、順番がある。' },
  { who: 'tito', face: 'smile', text: 'まずは、そこの大きな盤だ。\n話は、それからさ。' },
];
/** もう会ったねこに、また話しかけたとき */
export const CAT_HELLO: Record<'tito' | 'adriano', Line> = {
  tito: { who: 'tito', face: 'smile', text: 'よう、コーギー。\n昼寝するか？ それとも、一局？' },
  adriano: { who: 'adriano', face: 'smile', text: '来たか。\nわしは、どこへも行かんよ。' },
};
/** 指しかけのまま、席を立っていたとき */
export const CAT_KEPT: Record<'tito' | 'adriano', Line> = {
  tito: { who: 'tito', face: 'smile', text: 'さっきの盤、そのままにしてあるぜ。\n続き、やるだろ？' },
  adriano: { who: 'adriano', face: 'smile', text: '盤は、動かしておらんよ。\n……続きを、指すかね。' },
};
/** 石像だと思っていたら */
export const ADRIANO_WAKE: Line[] = [
  { who: 'adriano', face: 'thinking', text: '……石像に、見えたかね。' },
  { who: 'frank', face: 'in-check', text: 'しゃ、しゃべった！！' },
  { who: 'adriano', face: 'smile', text: 'わしはアドリアーノ。この門の番をしている。\nおまえの兄が、子犬だったころからな。' },
];
export const ADRIANO_STATUE: Line = { who: 'frank', face: 'thinking', text: 'おっきな、ねこの石像……。\nひげまで、ほんものみたい。' };
/** しるしが足りないとき */
export const ADRIANO_NEED = (n: number): Line[] => [
  { who: 'adriano', face: 'thinking', text: n ? `足あとは、まだ${'〇一二三四五'[n]}つか。\n……門は、開かんな。` : '上へ行きたいか。\n……足あとが、ひとつもないな。' },
];
export const ADRIANO_LATER: Line[] = [{ who: 'adriano', face: 'smile', text: '街がおまえに、教えたがっていることがある。\nゆっくり、集めておいで。' }];
export const ADRIANO_DARE: Line = { who: 'adriano', face: 'check', text: 'だが、わしに勝てるなら、話はべつだ。\nどうするね。' };
export const ADRIANO_AGAIN: Line[] = [{ who: 'adriano', face: 'smile', text: 'いい風だ。……上の、しっぽの短い兄弟も、\nいまごろ空を見ているだろう。' }];

/** 閉じている門を、下から見上げたとき */
export const GATE_LOOK = (n: number): Line[] => [
  { who: null, text: `見上げるような、石の扉。\n肉球のかたちが、五つならんでいる。` },
  { who: null, text: n ? `そのうちの${'〇一二三四五'[n]}つが、金色に光っている。` : 'まだ、ひとつも光っていない。' },
];
export const GATE_GOAL = '門番に、足あとを見せよう';
/** 五つそろって、門が開くとき */
export const GATE_OPEN: Line[] = [
  { who: 'adriano', face: 'smile', text: '五つ、そろった。\n……さあ、門よ。' },
];
export const GATE_AFTER: Line[] = [
  { who: 'adriano', face: 'thinking', text: '行きなさい。\n風と、兄が、上で待っている。' },
];
/** 白い幕の上の語り。門をくぐって、上に出るまで */
export const CLIMB = ['らせんの坂を、ぐるぐる、ぐるぐるのぼる。', '外に出ると、空は夕焼けだった。'];

export const TERRACE_FIRST: Line[] = [{ who: 'frank', face: 'in-check', text: 'わあ……。\n街が、ぜんぶ見える。' }];
export const TERRACE_MEET: Line[] = [
  { who: 'daniele', face: 'smile', text: '来たな、フランク。' },
  { who: 'frank', face: 'win', text: '来たよ！ 足あと、五つ集めた！' },
  { who: 'daniele', face: 'thinking', text: 'カフェ、コロッセオ、橋、門。\n……ぜんぶ、自分の足で歩いたんだな。' },
  { who: 'daniele', face: 'check', text: 'すわれよ。\nここからは、兄じゃない。相手だ。' },
];
export const TERRACE_AGAIN: Line[] = [{ who: 'daniele', face: 'check', text: '日は、まだ沈まない。\nもう一局だ。' }];
/** 切符をもらったあと、また城の上へ来たとき */
export const TERRACE_CHATS: Line[][] = [
  [
    { who: 'daniele', face: 'thinking', text: 'ここから見ると、街も盤に見えてくる。' },
    { who: 'frank', face: 'smile', text: 'じゃあ、ぼくは？' },
    { who: 'daniele', face: 'smile', text: 'きまってる。\nいちばん前を歩く、白いポーンだ。' },
  ],
  [
    { who: 'frank', face: 'thinking', text: '兄ちゃんも、ここで負けたことある？' },
    { who: 'daniele', face: 'win', text: 'あるさ。アドリアーノに、三十回は負けた。' },
    { who: 'daniele', face: 'thinking', text: '……三十一回めの話は、また今度な。' },
  ],
];
/** テラスの一局のあと、夜が明ける */
export const NEXT_MORNING = ['つぎの朝。', '庭に、いつもの光がさしていた。'];

/** 一度勝負した後の、ねこたち */
export const TITO_CHATS: Line[][] = [
  [
    { who: 'tito', face: 'smile', text: 'この床の下にはな、むかし、\n大きなエレベーターがあったんだぜ。' },
    { who: 'frank', face: 'in-check', text: 'そんなむかしに！？' },
    { who: 'tito', face: 'win', text: 'なかまのじいちゃんの、そのまたじいちゃんから聞いた。' },
  ],
  [
    { who: 'frank', face: 'thinking', text: 'ティトは、ひとりで暮らしてるの？' },
    { who: 'tito', face: 'smile', text: 'まさか。ごはんを運んでくれる人がいて、\n昼寝のなかまがいて、客も来る。' },
    { who: 'tito', face: 'check', text: 'きょうなんて、コーギーが来たぜ。' },
  ],
];
export const ADRIANO_CHATS: Line[][] = [
  [
    { who: 'adriano', face: 'thinking', text: 'この城は、はじめ、皇帝の墓だった。\nそれから城になり、いまは天使の名で呼ばれている。' },
    { who: 'frank', face: 'thinking', text: '名前が、かわったんだ。' },
    { who: 'adriano', face: 'smile', text: '長く立っていれば、役目もかわる。\nおまえも、いろいろになるといい。' },
  ],
  ADRIANO_AGAIN,
];

/** 場所の名前。入ったときに、いちどだけ出す */
export const AREA_NAMES: Record<AreaName, readonly [string, string]> = {
  garden: ['ローマの庭', 'Il giardino'],
  alley: ['バールのある路地', 'Il vicolo'],
  arena: ['コロッセオ前の広場', 'Piazza del Colosseo'],
  river: ['テヴェレ川と天使の橋', "Ponte Sant'Angelo"],
  castle: ['サンタンジェロ城', "Castel Sant'Angelo"],
  terrace: ['城の上のテラス', "La terrazza dell'Angelo"],
};
/** その場所で流す曲。無い所は、街の曲 */
export const AREA_BGM: Partial<Record<AreaName, 'castle' | 'terrace'>> = { castle: 'castle', terrace: 'terrace' };
