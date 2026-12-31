// 第1章 バーリ。白い海岸通りでルカとボール → 白い迷路の市場と3つの盤 → 夕方の港で一局。
// 町割りは tools/world/cities/bari、調べたことの出典は docs/cities/bari.md。
import { COATS } from '../../characters/coat';
import { REMEMBER } from '../../data/foes';
import type { CityDef } from '../types';
import type { Journey } from '../journey';
import { shot } from '../../world/camera';
import { BARI_SKETCH } from './sketch';
import { pastaGame } from './pasta';
import { splashBall, waves } from './sea';
import { swapGame } from './swap';
import './style.css';

let trip: Journey | null = null;
/** 札の上（横の画面では左）に、店先が見える構図 */
const front = (j: Journey, x: number, z: number): void =>
  j.app.stage.rig.to((tall) => (tall ? shot(x, 2.1, z + 5.2, x, -0.75, z, 50) : shot(x + 1.5, 1.9, z + 4.4, x + 1.5, 0.75, z, 42)), 0.8);
/** あいさつの中で、足もとのボールを海のほうへけり返す */
const kickBack = (): void => {
  if (!trip) return;
  const { app } = trip, f = app.stage.frank;
  f.play('kick_R', { speed: 1.1, at: [[f.contact.kick_R ?? 0.2, () => {
    if (app.mode?.name === 'walk') trip?.walking.toys.ball.kick(2.6, 2.4, -0.7);
    app.audio.sfx('kick_great');
  }]] });
};

const market = (j: Journey): Promise<boolean> => {
  let ok = false;
  return j.walking.engage(null, async () => {
    if (j.has('swap')) await j.app.converse([{ who: 'bari_nicola', face: 'smile', text: 'また来たね！\nうでは、にぶってないかい？' }]);
    else await j.app.converse([
      { who: 'bari_nicola', face: 'win', text: 'いらっしゃい、いらっしゃい！\nとりかえっこ市場だよ！' },
      { who: 'bari_nicola', face: 'smile', text: '貝は1、魚は3。\nカゴは5で、タコは9だ。' },
      { who: 'bari_nicola', face: 'check', text: 'どっちをもらうと得か、\nぱっと数えられるかい？' },
    ]);
    front(j, 36.9, -7.05);
    await swapGame(j);
    if (!j.has('swap')) await j.app.converse([
      { who: 'bari_nicola', face: 'win', text: 'やるねえ！ 計算の早い客は、\n大好きさ！' },
      { who: 'frank', face: 'smile', text: '駒も、おなじなんだね。\n取りかえっこの前に、数えるんだ！' },
      { who: 'bari_nicola', face: 'thinking', text: 'そういや、町の盤に、\n書き置きがはさまってたっけ。' },
      { who: 'bari_nicola', face: 'smile', text: 'パスタの家と、教会の前だよ。\n見たら、おいらと一局どうだい？' },
    ]);
    ok = true;
  }).then(() => ok);
};
const pasta = (j: Journey): Promise<boolean> => {
  let ok = false;
  return j.walking.engage(null, async () => {
    await j.app.converse([
      { who: 'frank', face: 'thinking', text: '生地が、ならんでる。\n「おてつだい、かんげい」だって！' },
      { who: 'frank', face: 'smile', text: '指でシュッとはらうと、\nくるんと丸まるみたい。' },
    ]);
    front(j, 21.75, -7.0);
    ok = await pastaGame(j);
    if (ok) await j.app.converse([{ who: 'frank', face: 'win', text: 'できた！ 3つとも、\nちっちゃな耳みたいだ。' }]);
  }).then(() => {
    if (ok) j.walking.found('bari_pasta');
    return false;
  });
};

export const city: CityDef = {
  id: 'bari',
  friend: 'luca',
  areas: {
    lungomare: { name: ['白い海岸通り', 'Lungomare'], bgm: 'bari_walk' },
    vecchia: { name: ['白い迷路', 'Bari Vecchia'], bgm: 'bari_walk' },
    porto: { name: ['夕方の古い港', 'Porto Vecchio'], bgm: 'bari_porto' },
  },
  map: BARI_SKETCH,
  audio: true,
  arrive: { area: 'lungomare', x: -9.5, z: -0.5, yaw: 1.5 },
  station: { area: 'lungomare', at: 'stazione', r: 1.6, h: 1.9 },
  stand: [
    { area: 'lungomare', x: -8.35, z: -1.5, yaw: -0.85 },
    { after: 'ball', area: 'vecchia', x: 34.6, z: -0.6, yaw: -0.5 },
    { after: 'barca', area: 'porto', x: 62.2, z: -1.0, yaw: -1.2 },
  ],

  opening: ['列車は、かかとの海岸へ。', '白い町に、青い海。', 'ころころと、ボールがひとつ。'],
  hello: [
    { who: 'luca', face: 'in-check', text: 'わわっ、ボールがそっちへ！\nきみ、けって、けって！' },
    { who: 'frank', face: 'smile', text: 'よーし！ えいっ！', act: kickBack },
    { who: 'luca', face: 'win', text: 'ナイスキック！ ぼくはルカ！\nあいさつ、あとになっちゃった！' },
    { who: 'frank', face: 'smile', text: 'ぼくはフランク。\nローマから来たんだ。' },
    { who: 'luca', face: 'check', text: 'フランク！ ダニエレの弟だ！\nねえねえ、ボールで遊ぼうよ！' },
  ],
  idle: { who: 'luca', face: 'win', text: 'フランク！ フランク！\nなにして遊ぶ？' },
  early: [
    { who: 'luca', face: 'in-check', text: 'さしたい！ すっごく、さしたい！\nでも、がまん、がまん！' },
    { who: 'luca', face: 'check', text: '町の盤をぜんぶ解いて、\nニコラに勝ったら、勝負だよ！' },
  ],
  chats: [
    [
      { who: 'luca', face: 'check', text: 'ダニエレ？ 前に指したよ！\nずーっと、にこにこしてた。' },
      { who: 'frank', face: 'thinking', text: '兄ちゃん、ここでも\nにこにこしてたのか……。' },
      { who: 'luca', face: 'smile', text: '強かったなあ！\nぼく、三回もころんじゃった！' },
    ],
    [
      { who: 'luca', face: 'win', text: 'きょうは、大会の初戦の日！\n町じゅう、そわそわしてるよ！' },
      { who: 'luca', face: 'smile', text: 'ぼくも朝から、\n海岸を三往復しちゃった！' },
    ],
    [
      { who: 'luca', face: 'smile', text: 'クイーンって、かっこいいよね！\nびゅーんって、どこまでも行く！' },
      { who: 'frank', face: 'smile', text: 'でも、取られたら\nいちばん、いたいよ？' },
      { who: 'luca', face: 'in-check', text: 'えへへ……。\nそれ、よくやっちゃうんだ。' },
    ],
    [
      { who: 'luca', face: 'thinking', text: '白い迷路では、\nぼくも、たまにまようんだ。' },
      { who: 'luca', face: 'win', text: 'そんなときは、においだよ！\n揚げたてのほうへ、まっしぐら！' },
    ],
  ],

  tasks: [
    {
      id: 'ball', kind: 'lift', goal: 'ルカとボールで遊ぼう',
      before: [
        { who: 'luca', face: 'smile', text: '波が、足もとまで来る所！\nぼくの、お気に入りなんだ！' },
        { who: 'luca', face: 'check', text: 'とくいは、ヘディング！\n高い球は、まかせてね！' },
      ],
      ask: { who: 'luca', face: 'win', text: '用意はいい？\nいっくよー！' },
      after: {
        win: [
          { who: 'luca', face: 'win', text: 'つよーい！ 楽しかったー！\n足が、まだはねてるよ！' },
          { who: 'luca', face: 'smile', text: 'チェスの勝負は、町の盤と\n市場のニコラに勝ってからね！' },
          { who: 'luca', face: 'check', text: 'つぎは、白い迷路の市場！\n先に行ってるね！' },
        ],
        loss: [
          { who: 'luca', face: 'win', text: 'やったあ！ でも、いまの\nきみの球、きらきらしてた！' },
          { who: 'luca', face: 'smile', text: 'チェスの勝負は、町の盤と\n市場のニコラに勝ってからね！' },
          { who: 'luca', face: 'check', text: 'つぎは、白い迷路の市場！\n先に行ってるね！' },
        ],
        skip: [
          { who: 'luca', face: 'smile', text: 'じゃあ、あとでぜったいね！' },
          { who: 'luca', face: 'smile', text: 'チェスの勝負は、町の盤と\n市場のニコラに勝ってからね！' },
          { who: 'luca', face: 'check', text: 'つぎは、白い迷路の市場！\n先に行ってるね！' },
        ],
      },
    },
    { id: 'swap', kind: 'play', goal: '市場をのぞこう', needs: ['ball'], area: 'vecchia', at: 'mercato', r: 1.9, h: 1.7, label: 'のぞく', icon: 'search', run: market },
    {
      id: 'pasta', kind: 'puzzle', goal: 'パスタの家の盤へ', needs: ['swap'], venue: 'pasta', puzzle: 'bari-1',
      before: [
        { who: 'frank', face: 'thinking', text: '粉のついた盤だ。\nパスタを干す間に、指すのかな。' },
        { who: 'frank', face: 'win', text: '紙がはさまってる。\n……兄ちゃんの字だ！' },
      ],
      after: [
        { who: 'frank', face: 'win', text: 'ナイトがいるから、クイーンが\n飛びこめるんだ！' },
        { who: 'frank', face: 'smile', text: '兄ちゃんも、この台で\n考えたのかな。' },
      ],
    },
    {
      id: 'chiesa', kind: 'puzzle', goal: '教会の前の盤へ', needs: ['swap'], venue: 'chiesa', puzzle: 'bari-2',
      before: [
        { who: 'frank', face: 'smile', text: '教会の前に、大きな盤！\nここにも、書き置きがある。' },
        { who: 'frank', face: 'check', text: '「ルカの大好きな形」だって。\nよく見ておこう。' },
      ],
      after: [
        { who: 'frank', face: 'check', text: 'クイーンとビショップで、\nf7をねらうのか！' },
        { who: 'frank', face: 'thinking', text: 'ルカと指すときは、\nキングのとなりに気をつけよう。' },
      ],
    },
    {
      id: 'cat', kind: 'cat', goal: '市場のねこと一局', needs: ['swap'], cat: 'bari_nicola',
      before: [
        { who: 'bari_nicola', face: 'smile', text: '数えるのが早い客、発見！\nおいらと一局、どうだい？' },
        { who: 'bari_nicola', face: 'check', text: '取って、取られて、\n得したほうが商売上手さ！' },
      ],
      after: {
        win: [
          { who: 'bari_nicola', face: 'in-check', text: 'うにゃ！ ぜんぶ、\n持っていかれちゃった！' },
          { who: 'bari_nicola', face: 'win', text: 'いい買い物だったね。\nおまけに、足あとをどうぞ！' },
        ],
        loss: [
          { who: 'bari_nicola', face: 'win', text: 'まいどあり！\nきょうは、おいらの得だね。' },
          { who: 'bari_nicola', face: 'smile', text: '取る前に、数えるんだよ。\nさあ、もう一局どうだい？' },
        ],
        draw: [{ who: 'bari_nicola', face: 'thinking', text: 'おなじ値打ちで、引き分けか。\nもう一局、いっとくかい？' }],
        give: [
          { who: 'bari_nicola', face: 'thinking', text: 'きみ、へこたれないねえ。\nそこが、いちばん高い値打ちだ。' },
          { who: 'bari_nicola', face: 'smile', text: 'ほら、足あと。\nおまけしとくよ！' },
        ],
      },
    },
    {
      id: 'barca', kind: 'puzzle', goal: '港の盤を見よう', needs: ['swap'], venue: 'barca', puzzle: 'bari-3',
      before: [
        { who: 'bari_polpo', face: 'smile', text: '……よく来た、小さなお客。\nわしはポルポ。漁師だ。' },
        { who: 'bari_polpo', face: 'thinking', text: 'この紙はな、むかし、\nにこにこした犬が置いていった。' },
        { who: 'frank', face: 'check', text: '兄ちゃんだ！' },
        { who: 'bari_polpo', face: 'smile', text: '網を引くのと、おなじさ。\n味方の数を、先に数えてごらん。' },
      ],
      after: [
        { who: 'bari_polpo', face: 'win', text: 'ほう。ちゃんと数えたな。\nいい漁師になれるぞ。' },
        { who: 'frank', face: 'smile', text: '取り合う前に、数える。\nうん、おぼえた！' },
      ],
    },
    {
      id: 'duel', kind: 'match', goal: '港でルカと一局', needs: ['pasta', 'chiesa', 'cat', 'barca'],
      before: [
        { who: 'luca', face: 'win', text: 'フランク！ 盤もニコラも、\nぜんぶすんだんだね！' },
        { who: 'luca', face: 'win', text: 'ずーっと、待ってたよー！\nさあ、チェスで勝負だ！' },
        { who: 'luca', face: 'check', text: 'ぼくのクイーン、\nすっごく速いよ！' },
        { who: 'frank', face: 'smile', text: 'だいじょうぶ。\nちゃんと、数えて守るから！' },
      ],
      after: {
        win: [
          { who: 'luca', face: 'in-check', text: 'あーっ！ クイーンが、\nひとりぼっちになっちゃった！' },
          { who: 'luca', face: 'win', text: 'まけたー！ でも、楽しい！\nもう、しっぽが止まらないよ！' },
        ],
        loss: [
          { who: 'luca', face: 'win', text: 'びゅーん！ やったあ！\nクイーン、速かったでしょ！' },
          { who: 'luca', face: 'smile', text: 'キングのとなりを守られると、\nぼく、こまっちゃうんだ。もう一回！' },
        ],
        draw: [{ who: 'luca', face: 'smile', text: 'ひきわけ！？ 夕日も、\nびっくりしてるよ！ もう一回！' }],
        give: [
          { who: 'luca', face: 'smile', text: '三回も、つきあってくれた！\nそんな子、きみだけだよ！' },
          { who: 'luca', face: 'win', text: 'すっごく、いい勝負だった！\nぼくたち、もう友だちだね！' },
        ],
      },
    },
  ],
  farewell: {
    before: [
      { who: 'luca', face: 'smile', text: 'はー、楽しかった！\nもう、夕日があんなに低いよ。' },
      { who: 'luca', face: 'check', text: 'つぎは、ナポリでしょ？\nあっちにも、すごい子がいるよ！' },
      { who: 'luca', face: 'win', text: 'これ、あげる！\nぼくのたからもの！' },
    ],
    after: [
      { who: 'frank', face: 'win', text: '小さな、赤いルークだ！\nルカ、ありがとう！' },
      { who: 'luca', face: 'smile', text: '駅は、海岸通りのはしっこ！\nまた、けりっこしようねー！' },
    ],
  },

  places: [
    { id: 'ringhiera', area: 'lungomare', at: 'ringhiera', r: 1.9, h: 1.5, label: 'ながめる', icon: 'eye', find: 'bari_lungomare', say: [
      { who: 'frank', face: 'win', text: 'うわあ、青い！\n空と海が、くっついてる。' },
      { who: 'frank', face: 'smile', text: 'ふるい街灯が、\nずーっと先までならんでるよ。' },
    ] },
    { id: 'forno', area: 'vecchia', at: 'forno', r: 1.7, h: 1.6, label: 'のぞく', icon: 'search', find: 'bari_focaccia', say: [
      { who: 'frank', face: 'win', text: 'トマトがのった、まるいパン！\n焼きたてのにおいだ……。' },
    ] },
    { id: 'sgagliozze', area: 'vecchia', at: 'sgagliozze', r: 1.7, h: 1.5, label: 'のぞく', icon: 'search', find: 'bari_sgagliozze', say: [
      { who: 'frank', face: 'check', text: '大きななべで、\n四角いのがジュワジュワいってる。' },
      { who: 'frank', face: 'smile', text: '外はカリッ、中はほわっ、\nっていう音だ！' },
    ] },
    { id: 'orecchiette', area: 'vecchia', at: 'orecchiette', r: 1.8, h: 1.5, label: 'のぞく', icon: 'search', find: 'bari_orecchiette', say: [
      { who: 'frank', face: 'thinking', text: 'ちっちゃな耳が、\nいっぱい干してある。' },
      { who: 'frank', face: 'smile', text: 'ぼくの耳とは、\nちょっと形がちがうね。' },
    ] },
    { id: 'spianatoia', area: 'vecchia', at: 'spianatoia', r: 1.7, h: 1.5, label: 'てつだう', icon: 'hand', say: [], run: pasta, find: 'bari_pasta' },
    { id: 'chiesa_look', area: 'vecchia', at: 'chiesa', r: 1.9, h: 2.1, label: '見上げる', icon: 'eye', find: 'bari_nicola_chiesa', say: [
      { who: 'frank', face: 'thinking', text: 'まっ白で、どっしり。\n大きな船みたいな教会だ。' },
      { who: 'frank', face: 'win', text: 'サンタクロースのもとの人が、\nここにねむってるんだって！' },
    ] },
    { id: 'panzerotti', area: 'vecchia', at: 'panzerotti', r: 1.7, h: 1.5, label: 'のぞく', icon: 'search', find: 'bari_panzerotti', say: [
      { who: 'frank', face: 'smile', text: '半分に折って揚げたパン。\nかじると、チーズがのびるんだ！' },
    ] },
    { id: 'barche', area: 'porto', at: 'barche', r: 1.7, h: 1.5, label: 'のぞく', icon: 'search', find: 'bari_porto', say: [
      { who: 'frank', face: 'smile', text: '網と、たると、小さな舟。\nちゃぷちゃぷ、ゆれてる。' },
    ] },
    { id: 'castello', area: 'porto', at: 'castello', r: 1.8, h: 1.5, label: 'ながめる', icon: 'eye', find: 'bari_castello', say: [
      { who: 'frank', face: 'thinking', text: '夕日の中に、四角いお城。\nもう、八百年も立ってるんだ。' },
    ] },
  ],
  finds: [
    { id: 'bari_focaccia', kind: 'gourmet', name: 'フォカッチャ・バレーゼ', hint: '白い迷路の、入り口のパン屋。', text: 'トマトとオリーブをのせて焼く、バーリの丸いパン。\nふちはカリッと、中はふんわり。' },
    { id: 'bari_sgagliozze', kind: 'gourmet', name: 'スガリオッツェ', hint: '白い迷路の、大きななべ。', text: 'トウモロコシの粉を練ったポレンタを、四角く切って揚げたもの。\n昔は、聖ニコラのお祭りの食べ物だったといわれる。' },
    { id: 'bari_orecchiette', kind: 'gourmet', name: 'オレキエッテ', hint: 'パスタの家の、干し台。', text: '「小さな耳」という名前のパスタ。\n旧市街には、家の前で手作りする路地がある。' },
    { id: 'bari_panzerotti', kind: 'gourmet', name: 'パンツェロッティ', hint: '市場のとなりの、揚げ物の屋台。', text: 'トマトとモッツァレラを生地で包んで、半月の形に揚げたパン。' },
    { id: 'bari_nicola_chiesa', kind: 'story', name: '聖ニコラ教会', hint: '大きな盤の、うしろ。', text: '1087年に船乗りたちが運んできた、聖ニコラの骨をまつる教会。\nこの聖人が、サンタクロースのもとになった。' },
    { id: 'bari_castello', kind: 'story', name: 'スヴェヴォ城', hint: '夕方の港から、北を見て。', text: '12世紀にはじまり、13世紀に皇帝フェデリコ2世が建て直した城。' },
    { id: 'bari_lungomare', kind: 'story', name: '白い海岸通り', hint: '着いてすぐの、手すりの前。', text: '1920〜30年代に作られた、海ぞいの長い散歩道。\n鉄の街灯は、200本近くならぶといわれる。' },
    { id: 'bari_porto', kind: 'story', name: '古い港', hint: '夕方の港の、舟のそば。', text: '朝になると、漁師がとれたての魚を売る岸がある。\n「舟の下の地面で」という意味の、方言の名前でよばれる。' },
    { id: 'bari_pasta', kind: 'play', name: 'おばあちゃんのパスタ', hint: 'パスタの家の、木の台。', text: '指ではらって、くるん。\n耳の形のパスタを、3つ作った。' },
  ],
  radio: {
    area: 'vecchia',
    at: [26.2, -8.35],
    voice: [
      ['——だれも見ていない所に、\n静かな司令塔が、ひとり……。'],
      ['——すみへ、入ったあ！\nこの夏の、はじめの一点！', 'goal'],
    ],
    frank: { who: 'frank', face: 'thinking', text: 'しずかに立ってるだけで、みんなが\n動きだすの？ ……牧羊犬みたい。' },
    hint: '白い迷路の、教会の手前。',
  },

  cats: [
    {
      id: 'bari_nicola', base: 'tito', coat: COATS.rust, voice: 1.12, venue: 'mercato',
      hello: { who: 'bari_nicola', face: 'smile', text: 'いらっしゃい！\nきょうのおすすめは、一局だよ！' },
      chats: [
        [
          { who: 'bari_nicola', face: 'smile', text: 'おいらの名前は、\n教会の聖人さまと、おそろいさ。' },
          { who: 'bari_nicola', face: 'win', text: 'この町には、ニコラって名前が\nいーっぱいいるんだぜ！' },
        ],
        [
          { who: 'bari_nicola', face: 'thinking', text: 'タコは高い。でもな、\nあわてて出すと、すぐ取られる。' },
          { who: 'frank', face: 'smile', text: 'クイーンの話？' },
          { who: 'bari_nicola', face: 'win', text: 'いいや、タコの話さ！\n……どっちも、おなじだけどね。' },
        ],
      ],
    },
    {
      id: 'bari_polpo', base: 'adriano', coat: COATS.smoke, voice: 0.9, venue: 'barca',
      hello: { who: 'bari_polpo', face: 'smile', text: '……おお、小さなお客。\n海を見ていくかね。' },
      chats: [
        [
          { who: 'bari_polpo', face: 'thinking', text: '名前がタコだからな。\n網に入ると、みなが笑うのさ。' },
          { who: 'frank', face: 'win', text: 'ポルポって、タコのこと！？' },
        ],
        [
          { who: 'bari_polpo', face: 'smile', text: '海はな、いそがん。\n寄せては、引いていく。' },
          { who: 'bari_polpo', face: 'thinking', text: '一手も、おなじさ。\nたまには、待つといい。' },
        ],
      ],
    },
  ],
  foes: [
    {
      id: 'luca', name: 'ルカ', color: '#d9542b', venue: 'molo', bgm: 'bari_duel', seatY: 0.2, headY: 1.15,
      say: {
        start: ['よーし、いっくよー！', 'わくわくするね！'],
        capture: ['もらったー！', 'びゅーん！'],
        captured: ['わわっ！？', 'あーっ、それ、大事なやつ！', 'やるなあ、フランク！'],
        check: ['チェック！ 速いでしょ！', 'キング、みーつけた！'],
        checked: ['えっ、ほんと？', 'ひゃあ！ にげろー！'],
        behind: ['むむむ……。でも、楽しい！', 'まだまだ、ここからだよ！'],
        ahead: ['いい調子！', '見てて見てて！'],
      },
      lines: { mine: '続きからだね！ きみの番！', foe: '続きからだね！ ぼくの番！', save: '先に、キングを助けてあげて！', stuck: 'その駒は、いまは動けないよ！', undo: 'いいよ、いいよ、もう一回！', slow: 'ゆっくりでいいよ！\nぼく、しっぽで待ってる。' },
      warn: REMEMBER,
    },
    {
      id: 'bari_nicola', name: 'ニコラ', color: '#b4552a', venue: 'mercato', seatY: 0.5, headY: 0.98,
      say: {
        start: ['さあさあ、開店だよ！', 'いらっしゃい！'],
        capture: ['まいどあり！', 'お買い得！'],
        captured: ['にゃっ、値切られた！', 'そ、それは売り物じゃ……！'],
        check: ['チェックだよ、お客さん！', 'キングのお値段は？'],
        checked: ['にゃにゃっ！？', 'お代は、あとで……！'],
        behind: ['きょうは、赤字だ……。', '計算が、合わないぞ？'],
        ahead: ['おいら、商売上手だからね！', 'もうかってるねえ！'],
      },
      lines: { mine: '続きだよ。きみの番！', foe: '続きだね。おいらの番！', save: '先に、キングを助けなよ。', stuck: 'その駒は、いまは売り切れさ。', undo: 'いいよ、返品だね。', slow: 'ゆっくり選んでいきな。' },
      warn: REMEMBER,
    },
    {
      id: 'bari_polpo', name: 'ポルポ', color: '#525c70', venue: 'barca', seatY: 0, headY: 1.1,
      say: {
        start: ['……では、舟を出そう。'],
        capture: ['かかったな。', '一ぴき、もらうよ。'],
        captured: ['ほう、逃げられたか。', 'いい引きだ。'],
        check: ['チェック。波が来るぞ。'],
        checked: ['おっと、ゆれるな。'],
        behind: ['潮が、引いてきたな。'],
        ahead: ['きょうは、大漁だ。'],
      },
      lines: { mine: '続きだな。きみの番だ。', foe: '続きだな。わしの番だ。', save: '先に、キングを助けておやり。', stuck: 'その駒は、いまは動けんよ。', undo: 'いいとも。網も、投げ直す。', slow: 'いそがんでいい。海は、にげん。' },
      warn: REMEMBER,
    },
  ],
  games: { bari_nicola: { profile: 'tito' }, bari_polpo: { profile: 'adriano' } },

  lift: { area: 'lungomare', x: 2, z: -1.2, tick: (_dt, ball) => splashBall(ball) },
  life: {
    ball: [-8.7, 0.15],
    flocks: [[7.4, -2.6], [27.2, -5.6], [65.6, 0.6]],
    sounds: [
      { name: 'bari_wave', level: 0.5, at: [0, -6], near: 6, far: 24, light: 'day' },
      { name: 'bari_wave', level: 0.5, at: [58, -7], near: 8, far: 20, light: 'sunset' },
      { name: 'crowd_loop_small', level: 0.22, at: [37, -5], near: 3, far: 15, light: 'day' },
    ],
  },
  parts: (j) => {
    trip = j;
    const w = waves(j);
    return { update: (dt) => w.update(dt), dispose: () => { w.dispose(); if (trip === j) trip = null; } };
  },
};
