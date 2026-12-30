// 第0章ローマの台詞・小話。文章だけをここに集め、仕組みと切り離しておく。
import type { Line } from '../ui/talk';

export const OPENING = ['夏が、はじまったばかりのローマ。\n窓という窓で、旗がゆれている。', 'その朝、兄はフランクの首に、\n白いポーンをひとつ、かけてくれた。'];

export const OPENING_TALK: Line[] = [
  { who: 'daniele', face: 'smile', text: 'よし。似合ってる。' },
  { who: 'frank', face: 'in-check', text: 'ねえ兄ちゃん、これなに？\nちっちゃい……お人形？' },
  { who: 'daniele', face: 'check', text: 'ポーンだ。チェスの駒さ。\nいちばん小さくて、いちばん前を歩く。' },
  { who: 'frank', face: 'win', text: 'いちばん前！' },
  { who: 'daniele', face: 'smile', text: '続きが知りたくなったら、\nぶどう棚の下のテーブルにおいで。\nあわてなくていい。待っててやるから。' },
];

export const MEET_NEW: Line[] = [
  { who: 'daniele', face: 'smile', text: '来たな。すわれよ、フランク。' },
  { who: 'daniele', face: 'thinking', text: 'きょうは、世界でいちばん静かな勝負を教える。' },
  { who: 'frank', face: 'thinking', text: '静かなのに、勝負なの？' },
  { who: 'daniele', face: 'check', text: 'ああ。走らないし、ほえない。\nでも頭の中は、広場より大さわぎだ。' },
  { who: 'frank', face: 'smile', text: 'やりたい！ いますぐやりたい！' },
];

export const MEET_RULES: Line[] = [
  { who: 'daniele', face: 'smile', text: '来たな。\n駒の動かし方は、もう知ってるんだったな。' },
  { who: 'frank', face: 'smile', text: 'うん！ 兄ちゃんの後ろで、ずっと見てたもん。' },
  { who: 'daniele', face: 'check', text: 'それなら説明はなしだ。\nすわれよ。一局やろう。' },
];

export const MEET_SKILLED: Line[] = [
  { who: 'daniele', face: 'thinking', text: '……その目。もう読みはじめてるな。' },
  { who: 'frank', face: 'check', text: 'えへへ。きょうは勝つつもりだよ。' },
  { who: 'daniele', face: 'check', text: 'いいだろう。きょうは、少しまじめに指す。' },
];

export const BEFORE_FIRST: Line[] = [
  { who: 'daniele', face: 'smile', text: 'これで、ぜんぶだ。' },
  { who: 'frank', face: 'in-check', text: 'え、もう？' },
  { who: 'daniele', face: 'check', text: 'おぼえることは少ない。\n考えることが、いっぱいあるだけだ。' },
  { who: 'daniele', face: 'smile', text: 'さあ、一局やってみよう。\nまちがえてもいい。待った、もありだ。' },
];

export const RETURN_TO_MATCH: Line[] = [
  { who: 'daniele', face: 'smile', text: '盤は、そのままにしてある。\n続きをやろう。' },
];

export const AFTER: Record<'win' | 'loss' | 'draw', Line[]> = {
  win: [
    { who: 'daniele', face: 'in-check', text: '……おれの負けだ。' },
    { who: 'daniele', face: 'win', text: 'まいったな。\nきのうまで、ナイトをくわえて遊んでたくせに。' },
    { who: 'frank', face: 'smile', text: 'へへ。兄ちゃん、手かげんした？' },
    { who: 'daniele', face: 'thinking', text: 'さあな。' },
  ],
  loss: [
    { who: 'daniele', face: 'smile', text: 'いい一局だった。' },
    { who: 'frank', face: 'loss', text: '……くやしい。\nくやしいけど、もう一回やりたい。' },
    { who: 'daniele', face: 'win', text: 'その「もう一回」が言えるやつが、\n強くなるんだ。' },
  ],
  draw: [
    { who: 'daniele', face: 'thinking', text: '引き分けか。\n最後まで、よく守ったな。' },
    { who: 'frank', face: 'win', text: 'まけてないってことだよね？ やった！' },
  ],
};

export const TICKET: Line[] = [
  { who: 'daniele', face: 'smile', text: 'フランク。これを持っていけ。' },
  { who: 'frank', face: 'in-check', text: '切符？ ……「ローマ発、バーリ行き」！' },
  { who: 'daniele', face: 'check', text: '南の港町に、ルカってやつがいる。\nよく笑って、よく攻めてくるぞ。' },
  { who: 'frank', face: 'thinking', text: 'ぼく、ひとりで行くの？' },
  { who: 'daniele', face: 'smile', text: 'ひとりじゃない。\n首に、相棒がいるだろ。' },
  { who: 'daniele', face: 'win', text: '……でも、列車が出るまで時間がある。\nほら。ボール、持ってきたぞ。' },
];

export const LIFT_FIRST: Line[] = [
  { who: 'daniele', face: 'check', text: '落としたら相手に1点。先に3点で勝ちだ。' },
  { who: 'daniele', face: 'smile', text: '足もとの輪が重なった時に、けり返せ。\nあわてて何度もけると、足がもつれるぞ。' },
  { who: 'frank', face: 'win', text: 'まけないよ！' },
];

export const LIFT_AFTER: Record<'win' | 'loss', Line[]> = {
  win: [
    { who: 'frank', face: 'smile', text: 'やったー！ ぼくの勝ち！' },
    { who: 'daniele', face: 'win', text: 'まいった。\nその足があれば、どの街でも友達ができる。' },
  ],
  loss: [
    { who: 'daniele', face: 'win', text: 'まだまだ、おれの足のほうが長いな。' },
    { who: 'frank', face: 'thinking', text: '長さ、おんなじだよ！ ……もう一回！' },
  ],
};

/** 二周目に遊んで、「本気」が選べるようになったとき */
export const LIFT_OPEN: Line[] = [
  { who: 'daniele', face: 'check', text: 'いい足になったな、フランク。\n……次は、手を抜かないぞ。' },
  { who: 'frank', face: 'thinking', text: 'えっ。いままで、抜いてたの！？' },
];

/** 自由に歩いているときの、兄のひとこと。何度か話すと順に変わる */
export const CHATS: Line[][] = [
  [
    { who: 'daniele', face: 'smile', text: 'ルカに会ったら、クイーンに気をつけろ。\nあいつは、うれしくなるとすぐ飛び出してくる。' },
    { who: 'frank', face: 'smile', text: 'ぼくも、うれしくなると飛び出しちゃうよ。' },
    { who: 'daniele', face: 'win', text: '知ってる。' },
  ],
  [
    { who: 'frank', face: 'thinking', text: '兄ちゃんのペンダントは、キングなんだね。' },
    { who: 'daniele', face: 'thinking', text: '黒のキングだ。\nいちばん大事で、いちばん動けない駒さ。' },
    { who: 'frank', face: 'in-check', text: 'じゃあ、ぼくが動いてあげる！' },
  ],
  [
    { who: 'daniele', face: 'smile', text: 'ポーンは、うしろに下がれない。\nだから一歩ずつ、よく見て進むんだ。' },
    { who: 'frank', face: 'thinking', text: 'いちばん奥まで行ったら、どうなるの？' },
    { who: 'daniele', face: 'check', text: 'それは……行ってみてのお楽しみだな。' },
  ],
];

export interface Find {
  id: string;
  kind: 'gourmet' | 'story' | 'play';
  name: string;
  hint: string;
  text: string;
}
/** 手帳のローマの頁 */
export const FINDS: Find[] = [
  { id: 'nasone', kind: 'story', name: 'ナゾーネ', hint: '路地の先の、水の音がするところ。', text: 'ローマの街角にある水飲み場。蛇口が大きな鼻に見えるので「ナゾーネ（大きな鼻）」。口を指でふさぐと、上の小さな穴から水がふき出して飲みやすい。' },
  { id: 'dome', kind: 'story', name: '丘の上から見るドーム', hint: '庭の北がわ、手すりのところ。', text: 'ローマの昔の街は、七つの丘の上に広がった。高いところに立つと、屋根の海の向こうに大きなドームが見える。' },
  { id: 'arena', kind: 'story', name: '円い競技場', hint: '路地の先の広場から、北をながめる。', text: 'およそ二千年前に建てられた円形の競技場。五万人ほどが座れたという。歓声の大きさは、今のスタジアムにも負けない。' },
  { id: 'maritozzo', kind: 'gourmet', name: 'マリトッツォ', hint: 'バールの黒板をのぞいてみよう。', text: 'ふわふわのパンに、生クリームをぎゅっとはさんだローマの朝ごはん。フランクは鼻の先にクリームをつけたまま、一日すごした。' },
  { id: 'suppli', kind: 'gourmet', name: 'スップリ', hint: 'バールのテーブルのあたり。', text: 'トマト味のお米のコロッケ。割ると中のチーズが電話のコードみたいにのびるので「電話のスップリ」とも呼ばれる。' },
  { id: 'scale', kind: 'play', name: '庭の音階', hint: '庭の大きな盤を、いちばん手前から奥へ、一段ずつ。', text: 'ド、レ、ミ、ファ、ソ、ラ、シ、ド。八つの段を登りきると、床がきらめいた。八つ目のマスには、なにか特別なことがあるらしい。' },
  { id: 'goal', kind: 'play', name: 'チョークのゴール', hint: '塀に描かれた落書きに、ボールを。', text: '東の塀に、だれかがチョークで描いたゴール。よく見ると下のほうに、小さな肉球のあとがふたつ残っている。' },
  { id: 'orange', kind: 'play', name: '落ちたオレンジ', hint: '庭の木を、ゆすってみたら？', text: 'ゆすると、ひとつだけ落ちてくる。ローマの街路樹のオレンジは苦くて、そのまま食べるより、ながめるほうがおいしい。' },
];

export const INSPECT: Record<string, Line[]> = {
  bowls: [{ who: 'frank', face: 'smile', text: '赤いのがぼく。青いのが兄ちゃん。\nいつも兄ちゃんのほうが、先にからっぽになるんだ。' }],
  house: [
    { who: 'frank', face: 'thinking', text: 'おうちのドア。\n……おやつの時間には、まだ早いかあ。' },
  ],
  dome: [
    { who: 'frank', face: 'in-check', text: 'わあ。屋根が、海みたい。' },
    { who: null, text: 'ローマの昔の街は、七つの丘の上に広がった。\nここからも、大きなドームが見える。' },
  ],
  arena: [
    { who: 'frank', face: 'win', text: 'まあるい！ おっきい！\nここでもボール、けったのかな。' },
    { who: null, text: 'およそ二千年前の円形競技場。\n五万人ほどの歓声が、この空にひびいたという。' },
  ],
  nasone: [
    { who: null, text: 'ローマの水飲み場「ナゾーネ」。大きな鼻、という意味。' },
    { who: 'frank', face: 'thinking', text: 'お鼻をふさいだら……どうなるの？' },
  ],
  nasone2: [{ who: 'frank', face: 'smile', text: 'ひゃあ！ つめたい！\n……あ、にじ！' }],
  menu: [
    { who: null, text: '黒板に「きょうのおすすめ　マリトッツォ」と書いてある。' },
    { who: 'frank', face: 'win', text: 'クリームがね、パンより大きいの！' },
  ],
  table: [
    { who: null, text: 'お皿の上に、揚げたてのスップリ。\n割ると、チーズがどこまでものびる。' },
    { who: 'frank', face: 'smile', text: 'のびた！ ……まだのびてる！' },
  ],
  radio: [
    { who: null, text: '小さなラジオから、大きな歓声。\n「——さあボールを持った、前を向いた！」' },
    { who: 'frank', face: 'in-check', text: 'いま、どうなったの！？ ねえ、どうなったの！？' },
  ],
  poster: [{ who: null, text: '「今夜八時、広場の大画面にて」\n手描きのボールの絵が、少しゆがんでいる。' }],
  pine: [{ who: 'frank', face: 'smile', text: 'かさみたいな松！\n雨がふっても、ここなら平気だね。' }],
  station0: [
    { who: null, text: '「駅は、この先」' },
    { who: 'frank', face: 'thinking', text: 'まだ切符を持ってないや。\n先に、兄ちゃんのところへ行こう。' },
  ],
};

/** 対局中のひとこと。長くしない */
export const MATCH_SAY = {
  start: ['よろしくな、フランク。', 'ゆっくり考えていいぞ。'],
  think: ['ふむ……', 'そうきたか。', 'なるほどな。', 'どうするかな。'],
  goodMove: ['いい手だ。', 'お、見えてるな。', 'やるじゃないか。'],
  capture: ['もらうぞ。', 'これは取らせてもらう。'],
  captured: ['むっ。', 'しまった……。', 'そこか。'],
  check: ['チェックだ。', 'キングが見えたぞ。'],
  checked: ['おっと。', 'いいチェックだ。'],
  behind: ['……これは、手ごわい。', 'うれしい誤算だな。'],
  ahead: ['まだあきらめるなよ。', 'ここからが、おもしろいところだ。'],
};

export const WARN = '……フランク、もう一回だけ見てごらん。\n待っててやるから。';
