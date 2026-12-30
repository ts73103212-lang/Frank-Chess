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
];
/** 庭で切符をもらったあと */
export const BALL: Line = { who: 'daniele', face: 'win', text: '……でも、列車が出るまで時間がある。\nほら。ボール、持ってきたぞ。' };
/** 城の上で切符をもらった、つぎの朝の庭 */
export const MORNING: Line[] = [
  { who: 'daniele', face: 'smile', text: 'おはよう。\nポーンをにぎったまま、ぐっすりだったな。' },
  { who: 'frank', face: 'smile', text: 'お城の上の夢、見てた！' },
  { who: 'daniele', face: 'win', text: '列車が出るまで、まだ時間がある。\nほら。ボール、持ってきたぞ。' },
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
  { id: 'ottanta', kind: 'story', name: '八十の入り口', hint: 'コロッセオを、まん前から見上げる。', text: '一階には八十の入り口があり、アーチごとに番号がきざまれている。切符の番号と合わせて入るしくみは、いまのスタジアムとおなじ。' },
  { id: 'tevere', kind: 'story', name: 'テヴェレ川', hint: '川ぞいの道から、水をながめる。', text: 'ローマのまん中を、ゆっくり曲がりながら流れる川。オオカミに育てられた双子が、このほとりで街をひらいたという言い伝えがある。' },
  { id: 'libri', kind: 'story', name: '川べりの本屋', hint: '川ぞいの、緑の箱をのぞいてみよう。', text: '箱を開けると本屋になり、閉じると箱にもどる。すりきれたチェスの本に、だれかの字で「ここで、ポーンを信じる」と書いてあった。' },
  { id: 'angeli', kind: 'story', name: '天使の橋', hint: '城へわたる橋の、まっ白な像。', text: '134年に架けられ、いまも歩いてわたれる橋。両がわに立つ十体の天使は、彫刻家ベルニーニが考えた。ここでは、羽のはえた犬の姿をしている。' },
  { id: 'castello', kind: 'story', name: '名前のかわる城', hint: 'まるい城の壁を、近くで見上げる。', text: 'はじめは皇帝ハドリアヌスの墓だった。のちに、屋上で大天使が剣をおさめるのを見たという話から、「サンタンジェロ（聖天使）城」と呼ばれるようになった。' },
  { id: 'passetto', kind: 'story', name: '壁の中のぬけ道', hint: '城の広場の、西のはしの戸。', text: '城からのびる壁の中に、およそ800メートルの通路がかくれている。1527年、街が攻められたときに、ほんとうに使われた。' },
  { id: 'girandola', kind: 'story', name: 'ジランドラ', hint: '城のてっぺんで、西の空をながめる。', text: '毎年、夏のはじめにこの城から上がる花火。五百年以上前にはじまった。「ジランドラ」は、くるくる回る花火のこと。' },
  { id: 'limonata', kind: 'gourmet', name: 'レモネード', hint: 'コロッセオの足もとに、しまの日よけ。', text: '南の海辺のレモンをしぼって、氷をひとつ。すっぱくて目がつぶれるのに、なぜかもう一口ほしくなる。' },
  { id: 'maritozzo', kind: 'gourmet', name: 'マリトッツォ', hint: 'バールの黒板をのぞいてみよう。', text: 'ふわふわのパンに、生クリームをぎゅっとはさんだローマの朝ごはん。フランクは鼻の先にクリームをつけたまま、一日すごした。' },
  { id: 'suppli', kind: 'gourmet', name: 'スップリ', hint: 'バールのテーブルのあたり。', text: 'トマト味のお米のコロッケ。割ると中のチーズが電話のコードみたいにのびるので「電話のスップリ」とも呼ばれる。' },
  { id: 'scale', kind: 'play', name: '庭の音階', hint: '庭の大きな盤を、いちばん手前から奥へ、一段ずつ。', text: 'ド、レ、ミ、ファ、ソ、ラ、シ、ド。八つの段を登りきると、床がきらめいた。八つ目のマスには、なにか特別なことがあるらしい。' },
  { id: 'goal', kind: 'play', name: 'チョークのゴール', hint: '塀に描かれた落書きに、ボールを。', text: '東の塀に、だれかがチョークで描いたゴール。よく見ると下のほうに、小さな肉球のあとがふたつ残っている。' },
  { id: 'gatti', kind: 'play', name: '石のあいだのねこたち', hint: 'あたたかい石の上で、まるくなっている。', text: '遺跡の石は昼の日ざしをためて、夕方まであたたかい。ねこたちは、それをだれよりよく知っている。' },
  { id: 'campana', kind: 'play', name: '夕やけの鐘', hint: '城のてっぺんの、すみっこ。', text: 'テラスのすみにある、小さな鐘。ゆらすと、低くてやさしい音が街じゅうにひろがる。' },
  { id: 'cannocchiale', kind: 'play', name: '兄の望遠鏡', hint: '城のてっぺんから、うちは見えるかな。', text: 'のぞくと、庭のぶどう棚と石のテーブルが、まん中に入っていた。だれかが、もう合わせてあったのだ。' },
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
  arco: [
    { who: null, text: '勝ったしるしに建てた、石の門。\nむかしは、凱旋の行列がこういう門をくぐって帰ってきた。' },
    { who: 'frank', face: 'check', text: 'じゃあ、ぼくは勝ってから……\nあっ。もう、くぐっちゃった。' },
  ],
  ottanta: [
    { who: 'frank', face: 'in-check', text: 'おっきい……。\nてっぺんを見ると、うしろにひっくりかえりそう。' },
    { who: null, text: '一階の入り口は、八十。アーチに番号がきざまれていて、\n切符と同じ番号の所から入ったという。' },
    { who: 'frank', face: 'win', text: 'サッカーの切符と、おんなじだ！' },
  ],
  limonata: [
    { who: null, text: 'しまの日よけの下に、山もりのレモン。\n「つめたいレモネード。勝った日は、もう一杯おまけ」' },
    { who: 'frank', face: 'in-check', text: '……すっぱーい！！\nでも、もうひとくち！' },
  ],
  gatti: [
    { who: 'frank', face: 'smile', text: 'あったかい。\n……ごろごろ、いってる。' },
    { who: null, text: 'ローマの古い石のあいだには、むかしからねこが暮らしている。\n毎日ごはんを運ぶ人たちがいて、みんな顔なじみだ。' },
  ],
  tevere: [
    { who: null, text: 'テヴェレ川。\nオオカミに育てられた双子が、このほとりで\nローマをひらいたという。' },
    { who: 'frank', face: 'thinking', text: 'コーギーの双子じゃ、なかったのかな。' },
  ],
  libri: [
    { who: null, text: '緑の箱を開けると、そこが本屋になる。\n古い地図、版画、それに、すりきれたチェスの本。' },
    { who: 'frank', face: 'thinking', text: 'はしっこに、えんぴつで書いてある。\n「ここで、ポーンを信じる」……だって。' },
  ],
  easel: [
    { who: null, text: 'かきかけの絵。\n橋と、城と、水にうつった空。' },
    { who: 'frank', face: 'win', text: 'はしっこに、ちっちゃい犬がいる！\n……これ、ぼく？' },
  ],
  flowers: [{ who: 'frank', face: 'in-check', text: 'いいにおい！\n……は、は、はくしょん！' }],
  cathole: [{ who: 'frank', face: 'thinking', text: 'ちいさな穴。「ねこ専用」って書いてある。\n……おしりが、つかえそう。' }],
  angeli: [
    { who: 'frank', face: 'win', text: '羽のはえた犬！\nみんな、なにか持ってる！' },
    { who: null, text: 'この橋がかかったのは、およそ千九百年前。\nいまも、歩いてわたれる。' },
  ],
  trough: [
    { who: null, text: '石の犬の口から、水が落ちている。' },
    { who: 'frank', face: 'thinking', text: 'これ……よだれじゃ、ないよね？' },
  ],
  hut: [
    { who: null, text: '門番の小屋。ねこの大きさの戸口に、\nまるいお皿がひとつ。' },
    { who: 'frank', face: 'smile', text: 'おさかなの、いいにおい。' },
  ],
  castello: [
    { who: null, text: 'まるい城は、はじめ、皇帝の墓だった。\nそれから城になり、牢屋になり、いまは博物館になっている。' },
    { who: 'frank', face: 'thinking', text: 'おしごと、いっぱいかわったんだね。' },
  ],
  passetto: [
    { who: null, text: 'がっしりした戸。むこうから、かんぬきがかかっている。' },
    { who: null, text: 'この壁の中には、およそ八百メートルの秘密の通路がある。\n五百年ほど前、ほんとうに人がにげるのに使われた。' },
    { who: 'frank', face: 'in-check', text: 'ひみつの、ぬけ道！？' },
  ],
  bell: [
    { who: null, text: '低くてやさしい音が、\n川のむこうまで、ゆっくりひろがった。' },
    { who: 'frank', face: 'win', text: 'ぼくが鳴らしたんだよ！' },
  ],
  scope: [
    { who: null, text: '望遠鏡のまるい窓に、見おぼえのある赤い屋根。\nぶどう棚と、石のテーブルも見える。' },
    { who: 'frank', face: 'in-check', text: 'うちだ！\n……兄ちゃん、ここから見てたのかな。' },
  ],
  basket: [
    { who: null, text: 'たたんだ毛布と、オレンジがふたつ。' },
    { who: 'frank', face: 'smile', text: 'ふたつ。\n……ひとつは、ぼくの分だ。' },
  ],
  girandola: [
    { who: null, text: '夏のはじめ、この城からは大きな花火が上がる。\n「ジランドラ」と呼ばれて、五百年も前から続いている。' },
    { who: 'frank', face: 'win', text: 'ここから花火！？\nぜったい、兄ちゃんと見る！' },
  ],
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
