// 広くなったローマの流れ。庭で駒をおぼえ、兄とボールで遊び、街で5つのしるし（詰めチェス3問と、ねことの2局）を集めると、
// 城の門の前で、兄がバーリへの切符をくれる。門は閉じたまま。開くのは、旅の終わりに七つの駒がそろったとき。
// 文章はここに集め、場所は tools/world/plan.py から来る見取り図（rome_map.json）に従う。
import type { OpponentId } from '../core/save';
import type { Line } from '../ui/talk';
import type { Odds } from './storyGames';
import type { AreaName, VenueId } from '../world/townmap';

/** 五つまでを、漢字で数える */
const KAN = '〇一二三四五';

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
      { who: 'tito', face: 'thinking', text: '金の足あとを、さがしてるんだろ？\nおれと一局やったら、ひとつやるよ。' },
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
      { who: null, text: '老ねこは、そっと声をひそめた。' },
      { who: 'adriano', face: 'thinking', text: 'いいや。勝てるところで、わざと駒を引いた。\nだから、わしだけが知っている。' },
      { who: 'adriano', face: 'check', text: 'あれは、まだだれにも見せていない。\n……ほんとうの強さを、な。' },
    ],
  },
];

/** 入門を終えたところ */
export const LESSON_END: Line[] = [
  { who: 'daniele', face: 'smile', text: 'これで、ぜんぶだ。' },
  { who: 'frank', face: 'in-check', text: 'え、もう？' },
  { who: 'daniele', face: 'check', text: 'おぼえることは少ない。\n考えることが、いっぱいあるだけだ。' },
];
/** はじめの問いに答えたあと */
export const LEVEL_LATER: Line[] = [
  { who: null, text: '相手の強さは、旅のとちゅうでも\n「設定」で変えられます。' },
];
/** ルールを知っているとき */
export const KNOWS_RULES: Line[] = [
  { who: 'daniele', face: 'smile', text: '来たな。\n駒の動かし方は、もう知ってるんだったな。' },
  { who: 'frank', face: 'smile', text: 'うん！ 兄ちゃんの後ろで、ずっと見てたもん。' },
  { who: 'daniele', face: 'check', text: 'それなら、説明はなしだ。' },
];
export const KNOWS_WELL: Line[] = [
  { who: 'daniele', face: 'thinking', text: '……その目。もう読みはじめてるな。' },
  { who: 'frank', face: 'check', text: 'えへへ。きょうは、いっぱい指すよ。' },
  { who: 'daniele', face: 'check', text: 'いいだろう。\nきょうは、街じゅうが盤だ。' },
];
/** ボールに誘うひとこと。前は入門のあと、後ろは説明をとばしたとき */
export const BALL_REST: Line = { who: 'daniele', face: 'win', text: 'ずっと座ってたら、足がうずうずしてきたな。\nほら。ボール、持ってきたぞ。' };
export const BALL_WARM: Line = { who: 'daniele', face: 'win', text: 'そのまえに、足ならしだ。\nほら。ボール、持ってきたぞ。' };

/** 兄が、城の門の前で待つと言いのこして、先に出るところ。はじめの一言の間、城を映す */
export const LEAVE: Line[] = [
  { who: 'daniele', face: 'thinking', text: '川のむこうに、まるい城が見えるだろ。\nおれは、あの門の前で待ってる。' },
  { who: 'frank', face: 'in-check', text: 'お城！？\n中に、入れるの？' },
  { who: 'daniele', face: 'check', text: 'さあ、どうかな。\nまずは、金色の足あとを五つ、集めておいで。' },
  { who: 'daniele', face: 'smile', text: '街のあちこちに、盤を置いておいた。\nあとは、街が教えてくれる。' },
  { who: 'daniele', face: 'win', text: '五つそろったら、いいものをやる。' },
  { who: 'frank', face: 'win', text: 'いいもの！！' },
];
/** 指し慣れている子への、もうひとこと */
export const LEAVE_HINT: Line = { who: 'daniele', face: 'thinking', text: '急ぐなら、門番に勝負をいどめ。\n勝てば、五つとも認めてくれる。' };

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

/** 駒の少ない盤を、はじめて選んだとき。そのわけと、さっき解いた詰めチェスとのつながり */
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

/** どの盤で指すかを、えらぶとき */
export const CAT_ODDS: Record<'tito' | 'adriano', Line> = {
  tito: { who: 'tito', face: 'check', text: 'どの盤でやる？\nおれは、どれでも負けないぜ。' },
  adriano: { who: 'adriano', face: 'smile', text: '盤は、おまえが選びなさい。\n背のびは、しなくてよい。' },
};
export const ODDS: Record<Odds, { label: string; sub: string }> = {
  few: { label: '駒の少ない盤', sub: 'はじめてなら、これ。すぐに終わります' },
  queen: { label: 'クイーン落ち', sub: '相手には、クイーンがいません' },
  rook: { label: 'ルーク落ち', sub: '相手には、左のルークがいません' },
  none: { label: 'ふつうの盤', sub: 'どちらも、駒はぜんぶ' },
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
  { who: 'adriano', face: 'thinking', text: n ? `足あとは、まだ${KAN[n]}つか。\n……わしと指すのは、そのあとだな。` : '金の足あとを、さがしておるのか。\n……まだ、ひとつもないな。' },
];
export const ADRIANO_LATER: Line[] = [{ who: 'adriano', face: 'smile', text: '街がおまえに、教えたがっていることがある。\nゆっくり、集めておいで。' }];
export const ADRIANO_DARE: Line = { who: 'adriano', face: 'check', text: 'だが、わしに勝てるなら、話はべつだ。\n五つとも、認めよう。……どうするね。' };
/** 門が開いたあと */
export const ADRIANO_AGAIN: Line[] = [{ who: 'adriano', face: 'smile', text: 'いい風だ。……上の、しっぽの短い兄弟も、\nいまごろ空を見ているだろう。' }];

/** 閉じている門を、下から見上げたとき */
export const GATE_LOOK = (n: number): Line[] => [
  { who: null, text: '見上げるような、石の扉。\nまん中に、大きな肉球のかたち。' },
  { who: null, text: n >= STOPS.length ? '肉球は、五つとも金色に光っている。\n……それでも、扉は動かない。' : n ? `そのうちの${KAN[n]}つが、金色に光っている。` : '石は、眠っているように暗い。' },
  { who: 'frank', face: 'thinking', text: 'まわりに、駒のかたちのくぼみが……七つ。\nなにが、はまるんだろう。' },
];
export const GATE_GOAL = '兄に、足あとを見せよう';
/** 五つそろって、門の肉球がぜんぶ光ったとき。開きそうで、開かない */
export const GATE_LIT: Line[] = [
  { who: null, text: '門の肉球が、五つとも金色に光った。' },
  { who: 'frank', face: 'in-check', text: 'わあ！ 開く！？' },
  { who: null, text: '……扉は、しんとしたまま。' },
];

/** 門の前の兄。足あとが、まだそろっていないとき */
export const BROTHER_WAITS = (n: number, last: boolean): Line[] => [
  n ? { who: 'daniele', face: 'check', text: `お、${KAN[n]}つ集めたか。\nのこりは、${KAN[STOPS.length - n]}つだ。` } : { who: 'daniele', face: 'smile', text: '早いな。もう着いたのか。\n……でも、足あとがまだだな。' },
  last ? { who: 'daniele', face: 'thinking', text: 'さいごのひとつは……\nそこの、石のねこが持ってる。' } : { who: 'daniele', face: 'smile', text: '金色の足あとを、たどってごらん。\nあわてなくていい。待っててやるから。' },
];
/** 五つそろえて、兄に会ったとき。四つめの一言の間、門を映す */
export const BROTHER_GLAD: Line[] = [
  { who: 'daniele', face: 'smile', text: '来たな、フランク。' },
  { who: 'frank', face: 'win', text: '来たよ！ 足あと、五つ集めた！' },
  { who: 'daniele', face: 'thinking', text: 'カフェ、コロッセオ、橋、門。\n……ぜんぶ、自分の足で歩いたんだな。' },
  { who: 'frank', face: 'thinking', text: 'ねえ、この門、なんで開かないの？\n駒のかたちのくぼみが、七つもあるよ。' },
  { who: 'daniele', face: 'thinking', text: '……いつか、な。' },
  { who: 'frank', face: 'in-check', text: 'いつかって、いつ！？' },
  { who: 'daniele', face: 'win', text: 'おまえの足しだいだ。' },
  { who: 'daniele', face: 'smile', text: 'それより、約束の「いいもの」だ。\nほら。これを持っていけ。' },
];
/** 切符をもらって、庭へもどる間の語り */
export const HOMEWARD = ['門のわきの、小さな戸のむこうは、\nお城のひみつのぬけ道だった。', 'ふたりで走ったら、もう、うちの庭。'];
export const SEE_OFF: Line[] = [
  { who: 'daniele', face: 'smile', text: '駅は、路地をまっすぐ東だ。\n支度ができたら、いつでも行ってこい。' },
  { who: 'daniele', face: 'win', text: '列車が出るまでは、まだ時間がある。\nボールでも、もう一局でも、つきあうぞ。' },
];

// ---------------------------------------------------------------- 旅の終わり。ここから下は、アンドレアに勝ったあとの話

export const FINAL_GOAL = 'お城の、閉じた門へ';
/** 七つの駒を、門のくぼみにはめる */
export const GATE_SET: Line[] = [
  { who: null, text: '七つのくぼみに、七つの駒。\nひとつずつ、そっとはめていく。' },
];
export const GATE_OPEN: Line[] = [
  { who: 'adriano', face: 'smile', text: '七つ、そろった。\n……長いこと、待ったぞ。さあ、門よ。' },
];
export const GATE_AFTER: Line[] = [
  { who: 'adriano', face: 'thinking', text: '行きなさい。\n風と、兄が、上で待っている。' },
];
/** 白い幕の上の語り。門をくぐって、上に出るまで */
export const CLIMB = ['らせんの坂を、ぐるぐる、ぐるぐるのぼる。', '外に出ると、空は夕焼けだった。'];

export const TERRACE_FIRST: Line[] = [{ who: 'frank', face: 'in-check', text: 'わあ……。\n街が、ぜんぶ見える。' }];
export const TERRACE_MEET: Line[] = [
  { who: 'daniele', face: 'smile', text: '来たな、フランク。' },
  { who: 'frank', face: 'win', text: '来たよ、兄ちゃん。\n門、開いたよ！' },
  { who: 'daniele', face: 'thinking', text: 'ルカ、ファビオ、アーレ、マルコ、\nリーノ、ジャンルイジ、アンドレア。\n……いい顔になったな。' },
  { who: 'daniele', face: 'check', text: 'すわれよ。\nここからは、兄じゃない。相手だ。' },
];
export const TERRACE_AGAIN: Line[] = [{ who: 'daniele', face: 'check', text: '日は、まだ沈まない。\nもう一局だ。' }];
/** 本気の一局のあと、また城の上へ来たとき */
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
  [
    { who: 'frank', face: 'thinking', text: 'この門、いつ開くの？' },
    { who: 'adriano', face: 'thinking', text: 'わしが番をしてから、いちども開いておらん。\n七つの駒がそろう日を、待っておるのさ。' },
    { who: 'frank', face: 'in-check', text: '七つの、駒……？' },
  ],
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
