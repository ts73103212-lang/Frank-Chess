// 第6章 トリノ。朝もやの王宮で「ポーンの行進」→ ガラス屋根の喫茶店通り → 川辺から丘のてっぺんへ → 王宮の門で一局 → ゴールの前のリフティング。
// 町割りは tools/world/cities/torino、調べたことの出典は docs/cities/torino.md。
import { COATS } from '../../characters/coat';
import { REMEMBER } from '../../data/foes';
import type { CityDef } from '../types';
import type { Journey } from '../journey';
import { march } from './marcia';
import { TORINO_SKETCH } from './sketch';
import { tram, type Stop } from './tram';
import './style.css';

const marcia = (j: Journey): Promise<boolean> => {
  let ok = false;
  return j.walking.engage(null, async () => {
    if (j.has('marcia')) await j.app.converse([{ who: 'gianluigi', face: 'thinking', text: '……また、来たか。\n見ているぞ。' }]);
    else await j.app.converse([
      { who: 'frank', face: 'thinking', text: '白い石、青い石……。\nぜんぶで、8つだ。' },
      { who: 'gianluigi', face: 'check', text: 'その石は、ポーンの道。\n8つ目まで、来られるか。' },
      { who: 'gianluigi', face: 'thinking', text: 'わたしが見ていない間だけ、\n進め。' },
    ]);
    await march(j);
    if (!j.has('marcia')) await j.app.converse([
      { who: 'frank', face: 'win', text: 'わあ……！ 胸のポーンが、\n光った！' },
      { who: 'frank', face: 'check', text: '8つ目の石。ポーンが、\n生まれ変わる所だ！' },
    ]);
    ok = true;
  }).then(() => ok);
};

/** 路面電車。はじめての丘へは、歩いて登ってもらう（登るほど塔が見えてくる坂が、この街の見せ場） */
const ride = (to: Stop) => async (j: Journey): Promise<boolean> => {
  if (!j.has('belvedere')) {
    await j.walking.speak([
      { who: 'frank', face: 'thinking', text: '電車の、のりばだ。\n……つぎが来るのは、まだ先か。' },
      { who: 'frank', face: 'smile', text: 'いいお天気だもん。\nきょうは、歩いて行こう！' },
    ]);
    return false;
  }
  let go = false;
  await j.walking.engage(null, async () => {
    go = await j.app.talk.choose({ who: 'frank', face: 'smile', text: to === 'reale' ? '王宮前へ行く電車だ！\n乗っていこうか？' : '川辺へ行く電車だ！\n乗っていこうか？' }, [{ label: '電車に乗る', value: true }, { label: '歩いていく', value: false }]);
    await j.app.talk.close();
  });
  if (go) await tram(j, to);
  return false;
};

/** 3か所の水飲み場。見つけた数をかぞえる */
const toret = (n: 1 | 2 | 3) => async (j: Journey): Promise<boolean> => {
  const f = j.trip.flags, first = !f[`toret${n}`];
  f[`toret${n}`] = 1;
  j.app.save.save();
  const got = [1, 2, 3].filter((k) => f[`toret${k}`]).length;
  j.app.audio.sfx('splash', { gain: 0.35, rate: 1.4 });
  if (!first) {
    await j.walking.speak([{ who: 'frank', face: 'smile', text: 'つめたくて、おいしい！\n牛さん、ありがとう。' }]);
    return false;
  }
  await j.walking.speak([
    got === 1 ? { who: 'frank', face: 'win', text: '緑の、小さな牛だ！\n口から、お水が出てる。' } : got === 2 ? { who: 'frank', face: 'smile', text: 'あっ、また牛さん！\nこれで、2頭めだ。' } : { who: 'frank', face: 'win', text: '3頭め、みーつけた！' },
    ...(got === 1 ? [{ who: 'frank', face: 'check', text: 'ほかの場所にも、\nいるのかな？' } as const] : []),
  ]);
  if (got === 1) j.walking.found('torino_toret');
  if (got === 3) j.walking.found('torino_toret3');
  return false;
};

export const city: CityDef = {
  id: 'torino',
  friend: 'gianluigi',
  areas: {
    palazzo: { name: ['王宮前の広場', 'Piazza Reale'], bgm: 'torino_walk' },
    galleria: { name: ['ガラス屋根の喫茶店通り', 'Galleria'], bgm: 'torino_walk' },
    riva: { name: ['ポー川の岸', 'Lungo Po'], bgm: 'torino_walk' },
    monte: { name: ['川辺の丘', 'Monte dei Cappuccini'], bgm: 'torino_walk' },
  },
  map: TORINO_SKETCH,
  audio: true,
  arrive: { area: 'palazzo', x: -1.6, z: 2.6, yaw: Math.PI - 0.15 },
  station: { area: 'palazzo', at: 'stazione', r: 1.9, h: 1.9 },
  stand: [
    { area: 'palazzo', x: 0, z: -9.8, yaw: 0 },
    { after: 'guardia', area: 'palazzo', x: 4.15, z: -8.9, yaw: 0 },
    { after: 'duel', area: 'palazzo', x: -9.0, z: -2.2, yaw: 0.6 },
  ],

  opening: ['列車は、朝もやの中へ。', '白い王宮。ならんだ窓に、旗。', '門の前に、大きな犬がひとり。'],
  hello: [
    { who: 'frank', face: 'win', text: 'うわあ……。\nなんて、しずかな広場だろう。' },
    { who: 'frank', face: 'thinking', text: '門の前に、大きな犬がいる。\nまばたきも、しないよ。' },
    { who: 'gianluigi', face: 'thinking', text: '…………。' },
    { who: 'gianluigi', face: 'check', text: 'そこの、小さいの。\n……石の道の、前に立て。' },
  ],
  idle: { who: 'gianluigi', face: 'thinking', text: '……なんだ。\n聞こう。' },
  early: [
    { who: 'gianluigi', face: 'thinking', text: 'あわてるな。\nまず、街を歩け。' },
    { who: 'gianluigi', face: 'check', text: '盤を3つと、ビチェ。\nぜんぶすんだら、相手をしよう。' },
  ],
  chats: [
    [
      { who: 'frank', face: 'smile', text: 'ずっと立ってて、\nつかれないの？' },
      { who: 'gianluigi', face: 'thinking', text: 'つかれる。' },
      { who: 'gianluigi', face: 'smile', text: '……だが、守る物があると、\n足は動かんものだ。' },
    ],
    [
      { who: 'gianluigi', face: 'thinking', text: 'きょうは、準決勝の日だ。\n窓の旗が、いつもより多い。' },
      { who: 'frank', face: 'win', text: 'ジャンルイジも、\nどきどきする？' },
      { who: 'gianluigi', face: 'smile', text: '……しっぽには、\n出さんようにしている。' },
    ],
    [
      { who: 'gianluigi', face: 'thinking', text: '負けそうなとき、\nやることは、ひとつだけだ。' },
      { who: 'frank', face: 'check', text: 'なに？' },
      { who: 'gianluigi', face: 'check', text: 'つぎの一手を、さがす。\nそれだけだ。' },
    ],
    [
      { who: 'frank', face: 'thinking', text: '兄ちゃんは、どんな顔で\nここにいたの？' },
      { who: 'gianluigi', face: 'thinking', text: '城の門の前で、足を止めた。\n何かを、待つ目だった。' },
    ],
  ],

  tasks: [
    { id: 'marcia', kind: 'play', goal: '8つの敷石を進もう', area: 'palazzo', at: [0, 2.9], r: 1.5, h: 1.2, label: 'ならぶ', icon: 'pawn', run: marcia },
    {
      id: 'guardia', kind: 'talk', goal: '番犬に話しかけよう', needs: ['marcia'],
      lines: [
        { who: 'gianluigi', face: 'smile', text: '……8つ目まで来た者は、\nひさしぶりだ。' },
        { who: 'gianluigi', face: 'thinking', text: 'わたしは、ジャンルイジ。\nこの門を、守っている。' },
        { who: 'frank', face: 'smile', text: 'ぼくはフランク！\n兄ちゃんを、知ってる？' },
        { who: 'gianluigi', face: 'thinking', text: 'ダニエレ、か。丘の上の盤に、\n紙をはさんで行った。' },
        { who: 'gianluigi', face: 'check', text: '盤を3つ。喫茶店のねこ、\nビチェに一局。' },
        { who: 'gianluigi', face: 'smile', text: 'ぜんぶすんだら、ここへ来い。\nわたしが、相手をしよう。' },
      ],
    },
    {
      id: 'belvedere', kind: 'puzzle', goal: '丘の上の盤を見よう', needs: ['guardia'], venue: 'belvedere', puzzle: 'torino-1',
      before: [
        { who: 'frank', face: 'win', text: '登ったあ！ 塔も、雪の山も、\nぜんぶ見える！' },
        { who: 'frank', face: 'check', text: '大きな盤の上に、紙がある。\n兄ちゃんの、書き置きだ！' },
      ],
      after: [
        { who: 'frank', face: 'win', text: '8つ目のマスで、\nポーンがクイーンになった！' },
        { who: 'frank', face: 'smile', text: 'ぼくがさっき歩いた、\n石の道と、おなじだね。' },
      ],
    },
    {
      id: 'fiume', kind: 'puzzle', goal: '川辺の盤を見よう', needs: ['belvedere'], venue: 'fiume', puzzle: 'torino-3',
      before: [
        { who: 'torino_toretto', face: 'smile', text: 'おう、坊主。丘から\nおりてきたか。' },
        { who: 'torino_toretto', face: 'thinking', text: '一歩、また一歩。登り坂も、\nポーンも、おんなじよ。' },
        { who: 'torino_toretto', face: 'smile', text: 'この紙に、つづきが\n書いてあるぜ。' },
      ],
      after: [
        { who: 'frank', face: 'check', text: '急がなくても、\n止められなければ、いいんだ。' },
        { who: 'torino_toretto', face: 'win', text: 'ははっ、そういうこった！\n水でも飲んでいきな。' },
      ],
    },
    {
      id: 'caffe', kind: 'puzzle', goal: '喫茶店の盤を見よう', needs: ['guardia'], venue: 'caffe', puzzle: 'torino-2',
      before: [
        { who: 'frank', face: 'smile', text: 'コーヒーの、いいにおい！\n卓の上に、盤があるよ。' },
        { who: 'frank', face: 'thinking', text: '紙に、しみがついてる。\n兄ちゃん、こぼしたのかな。' },
      ],
      after: [
        { who: 'frank', face: 'win', text: 'クイーンじゃなくて、ルーク！\n強すぎても、だめなんだね。' },
        { who: 'frank', face: 'thinking', text: '動けなくしたら、引き分け。\nよく、おぼえておこう。' },
      ],
    },
    {
      id: 'cat', kind: 'cat', goal: '喫茶店のねこと一局', needs: ['guardia'], cat: 'torino_bice',
      before: [
        { who: 'torino_bice', face: 'smile', text: 'いらっしゃいませぇ。\nあまーい一局は、いかが？' },
        { who: 'torino_bice', face: 'win', text: '上から、クリーム、チョコ、\nコーヒー。あ、飲み物の話よ？' },
        { who: 'torino_bice', face: 'check', text: 'でも、わたしの指し手は、\nちょっぴり、にがいの。' },
      ],
      after: {
        win: [
          { who: 'torino_bice', face: 'in-check', text: 'あらぁ……。\nとけちゃったわ、わたしの陣地。' },
          { who: 'torino_bice', face: 'win', text: 'ごちそうさまでした！\nはい、足あとをどうぞ。' },
        ],
        loss: [
          { who: 'torino_bice', face: 'win', text: 'うふふ、あまい、あまい！\nもう一杯、いかが？' },
          { who: 'torino_bice', face: 'smile', text: '取る前に、ひと口。\nじゃなくて、ひと呼吸よ。' },
        ],
        draw: [{ who: 'torino_bice', face: 'thinking', text: '引き分け？ はんぶんこね。\nもう一局、いきましょ！' }],
        give: [
          { who: 'torino_bice', face: 'smile', text: '三杯も、おかわりする子は\nはじめてよ。' },
          { who: 'torino_bice', face: 'win', text: '足あとは、サービス！\nまた来てねぇ。' },
        ],
      },
    },
    {
      id: 'duel', kind: 'match', goal: '王宮の門で一局', needs: ['fiume', 'caffe', 'cat'],
      before: [
        { who: 'gianluigi', face: 'thinking', text: '……来たか。\n盤も、ビチェも、すんだな。' },
        { who: 'gianluigi', face: 'check', text: 'ひとつ、言っておく。\n追いつめても、勝ちではない。' },
        { who: 'gianluigi', face: 'check', text: 'わたしは、最後の一手まで\nあきらめん。……すわれ。' },
        { who: 'frank', face: 'check', text: 'うん。ぼくも、\nさいごまで読むよ！' },
      ],
      after: {
        win: [
          { who: 'gianluigi', face: 'in-check', text: '……門が、開いたか。' },
          { who: 'gianluigi', face: 'smile', text: 'みごとだ。' },
          { who: 'frank', face: 'win', text: 'えへへ……。そのひとこと、\nすっごく、うれしい！' },
        ],
        loss: [
          { who: 'gianluigi', face: 'thinking', text: 'わたしの、勝ちだ。\n……だが、いい目をしている。' },
          { who: 'gianluigi', face: 'smile', text: '終盤は、キングも歩け。\nもう一度、来い。' },
        ],
        draw: [{ who: 'gianluigi', face: 'thinking', text: '引き分け、か。\n……どちらも、門を守ったな。' }],
        give: [
          { who: 'gianluigi', face: 'thinking', text: '三度、たおれて、\n三度、すわったな。' },
          { who: 'gianluigi', face: 'smile', text: 'それができる者を、\nわたしは、通すことにしている。' },
        ],
      },
    },
    {
      id: 'ball', kind: 'lift', goal: 'ゴールを破ろう', needs: ['duel'],
      before: [
        { who: 'gianluigi', face: 'thinking', text: '盤の上は、終わった。\n……つぎは、あれだ。' },
        { who: 'frank', face: 'win', text: 'あっ、ゴールだ！\nジャンルイジが、守るの？' },
        { who: 'gianluigi', face: 'check', text: 'わたしのうしろへ、\n落としてみろ。……通さん。' },
      ],
      ask: { who: 'gianluigi', face: 'check', text: '準備は、いいか。' },
      after: {
        win: [
          { who: 'gianluigi', face: 'in-check', text: '……抜かれたのは、\nいつ以来だ。' },
          { who: 'gianluigi', face: 'smile', text: 'いい球だ。' },
        ],
        loss: [
          { who: 'gianluigi', face: 'thinking', text: '通さん、と言った。' },
          { who: 'gianluigi', face: 'smile', text: '……だが、さいごの一球は、\nひやりとした。' },
        ],
        skip: [{ who: 'gianluigi', face: 'smile', text: 'かまわん。\nゴールは、にげない。' }],
      },
    },
  ],
  farewell: {
    before: [
      { who: 'gianluigi', face: 'thinking', text: 'つぎは、ミラノだな。\n……旅の、終わりの街だ。' },
      { who: 'frank', face: 'thinking', text: 'うん。ちょっと、\nどきどきしてきた。' },
      { who: 'gianluigi', face: 'smile', text: '8つ目の石を、思い出せ。\nおまえは、歩いて来た。' },
      { who: 'gianluigi', face: 'check', text: '持っていけ。\n……小さいが、たおれん。' },
    ],
    after: [
      { who: 'frank', face: 'win', text: '青い、キングだ！\nありがとう、ジャンルイジ！' },
      { who: 'gianluigi', face: 'smile', text: '駅は、さくの左のはしだ。\n……よい旅を。' },
    ],
  },

  places: [
    { id: 'cancello', area: 'palazzo', at: [-3.2, -12.2], r: 2.4, h: 2.2, label: '見上げる', icon: 'eye', find: 'torino_palazzo', say: [
      { who: 'frank', face: 'win', text: '金の、とんがりのさく！\nむこうに、窓がずらーり。' },
      { who: 'frank', face: 'thinking', text: 'ぜんぶの窓をふくのに、\n何日かかるのかな。' },
    ] },
    { id: 'toret1', area: 'palazzo', at: 'toret1', r: 1.7, h: 1.4, label: '水を飲む', icon: 'search', say: [], run: toret(1), find: 'torino_toret' },
    { id: 'tram_reale', area: 'palazzo', at: 'tram_reale', r: 1.4, h: 2.0, label: '電車', icon: 'next', say: [], run: ride('riva'), quiet: true },
    { id: 'bicerin', area: 'galleria', at: 'bicerin', r: 1.8, h: 1.4, label: 'のぞく', icon: 'search', find: 'torino_bicerin', say: [
      { who: 'frank', face: 'win', text: '小さなグラスに、しましま！\n黒と、茶色と、白だ。' },
      { who: 'frank', face: 'smile', text: 'まぜないで飲むんだって。\n……まぜたいなあ。' },
    ] },
    { id: 'grissini', area: 'galleria', at: 'grissini', r: 2.0, h: 1.9, label: 'のぞく', icon: 'search', find: 'torino_grissini', say: [
      { who: 'frank', face: 'thinking', text: 'びんに、細長い枝が\nいっぱいささってる。' },
      { who: 'frank', face: 'win', text: 'ちがった、パンだ！\nポリポリって、音がしそう。' },
    ] },
    { id: 'gianduiotto', area: 'galleria', at: 'gianduiotto', r: 2.0, h: 1.9, label: 'のぞく', icon: 'search', find: 'torino_gianduiotto', say: [
      { who: 'frank', face: 'win', text: '金色の山だ！\n小さな舟を、ひっくりかえした形。' },
      { who: 'frank', face: 'smile', text: 'ひとつぶずつ、\nきれいに包んであるよ。' },
    ] },
    { id: 'agnolotti', area: 'riva', at: 'agnolotti', r: 1.8, h: 1.6, label: 'のぞく', icon: 'search', find: 'torino_agnolotti', say: [
      { who: 'frank', face: 'smile', text: '四角くて、ふっくら。\nちっちゃな、まくらみたい。' },
    ] },
    { id: 'toret2', area: 'riva', at: 'toret2', r: 1.5, h: 1.4, label: '水を飲む', icon: 'search', say: [], run: toret(2) },
    { id: 'tram_riva', area: 'riva', at: 'tram_riva', r: 1.4, h: 2.0, label: '電車', icon: 'next', say: [], run: ride('reale'), quiet: true },
    { id: 'toret3', area: 'monte', at: 'toret3', r: 1.6, h: 1.4, label: '水を飲む', icon: 'search', say: [], run: toret(3), find: 'torino_toret3' },
    { id: 'mole', area: 'monte', at: 'torino_mole', r: 1.7, h: 1.5, label: 'のぞく', icon: 'eye', find: 'torino_mole', say: [
      { who: 'frank', face: 'win', text: '望遠鏡だ！ あの塔、\n空に、ささりそうだよ。' },
      { who: 'frank', face: 'thinking', text: '川のそばでは、先っぽしか\n見えなかったのにね。' },
    ] },
    { id: 'alpi', area: 'monte', at: 'torino_alpi', r: 1.7, h: 1.4, label: 'ながめる', icon: 'eye', find: 'torino_alpi', say: [
      { who: 'frank', face: 'win', text: '雪の山が、ずーっと、\nぐるりとならんでる！' },
      { who: 'frank', face: 'smile', text: 'まっ白な駒が、\nせいぞろいしたみたいだ。' },
    ] },
  ],
  finds: [
    { id: 'torino_gianduiotto', kind: 'gourmet', name: 'ジャンドゥイオット', hint: 'ガラス屋根の下の、赤い店。', text: 'ヘーゼルナッツとカカオを練った、舟の形のチョコレート。\n1865年のカーニバルで、おひろめされた。' },
    { id: 'torino_bicerin', kind: 'gourmet', name: 'ビチェリン', hint: '喫茶店の、小さな丸い卓。', text: 'コーヒーとチョコレートとミルクのクリームを、重ねて飲む。\n名前は、この土地のことばで「小さなグラス」。' },
    { id: 'torino_grissini', kind: 'gourmet', name: 'グリッシーニ', hint: 'ガラス屋根の下の、緑の店。', text: '細長くて、カリカリのパン。\nおなかの弱い王子さまのために、焼かれたのが始まりといわれる。' },
    { id: 'torino_agnolotti', kind: 'gourmet', name: 'アニョロッティ', hint: '川辺の、緑の食堂。', text: '焼いた肉などをつめた、小さな四角いパスタ。\n指でつまんで閉じる物は、「つまむ」という名前でよばれる。' },
    { id: 'torino_palazzo', kind: 'story', name: '王宮', hint: '金の、とんがりのさく。', text: 'サヴォイア家の王たちが、1865年まで住んだ館。\nまわりの館といっしょに、世界遺産になっている。' },
    { id: 'torino_mole', kind: 'story', name: 'モーレ・アントネッリアーナ', hint: '丘の上の、望遠鏡。', text: '高さ167.5m。はじめは、ユダヤ教の会堂として建てられた。\nいまは、映画の博物館。' },
    { id: 'torino_toret', kind: 'story', name: '牛の水飲み場トレット', hint: '王宮前の、東のすみ。', text: '「小さな牡牛」という名前の、緑の水飲み場。\n街じゅうに、800こよりたくさんある。' },
    { id: 'torino_alpi', kind: 'story', name: 'アルプスの山なみ', hint: '丘の上の、北の手すり。', text: '晴れた日は、モンヴィーゾからモンテ・ローザまで見わたせる。\n丘の名前は、モンテ・デイ・カップチーニ。' },
    { id: 'torino_toret3', kind: 'play', name: '牛をさがせ', hint: '広場と、川辺と、登る途中。', text: '緑の牛を、3頭とも見つけた。\nどの牛も、お水がつめたい。' },
  ],
  radio: {
    area: 'galleria',
    at: [36.9, -5.2],
    voice: [
      ['——あの主将が、球をうばった！\n走る、走る。だれも、止まらない！'],
      ['——虹のように、上のすみへ……。\n入ったあ！だめ押しの、もう一点！', 'goal'],
      ['——この街の『画家』が決めました！\nさあ、かばんを閉じて。決勝の街へ！'],
    ],
    frank: { who: 'frank', face: 'in-check', text: '画家さんが、虹をかけたの？\n……それ、アーレじゃないよね！？' },
    hint: 'ガラス屋根の通りの、店と店の間。',
  },

  cats: [
    {
      id: 'torino_bice', base: 'tito', coat: COATS.brown, voice: 1.18, venue: 'vetrina',
      hello: { who: 'torino_bice', face: 'smile', text: 'いらっしゃいませぇ。\nなにか、めしあがる？' },
      chats: [
        [
          { who: 'torino_bice', face: 'win', text: 'チョコはね、ナッツと\nなかよしになったのが、えらいの。' },
          { who: 'torino_bice', face: 'thinking', text: 'カカオが、とっても高かった\nころの、ちえなんですって。' },
        ],
        [
          { who: 'torino_bice', face: 'smile', text: 'ジャンルイジさん？\n毎朝、門から香りだけ、かぐのよ。' },
          { who: 'frank', face: 'win', text: '飲みに、来ればいいのに！' },
          { who: 'torino_bice', face: 'smile', text: '「持ち場だ」ですって。\nだから、わたしが届けるの。' },
        ],
      ],
    },
    {
      id: 'torino_toretto', base: 'adriano', coat: COATS.black, voice: 0.94, venue: 'fiume',
      hello: { who: 'torino_toretto', face: 'smile', text: 'おう、坊主。\nのどは、かわいてねえか。' },
      chats: [
        [
          { who: 'torino_toretto', face: 'smile', text: 'おれの名前は、\nそこの緑の牛から、もらったのさ。' },
          { who: 'torino_toretto', face: 'win', text: '3頭とも見つけたら、\nいっちょまえの、街の子だ！' },
        ],
        [
          { who: 'torino_toretto', face: 'thinking', text: '兄ちゃんのことか？ 丘で、\nずーっと塔を見てたな。' },
          { who: 'torino_toretto', face: 'smile', text: '「弟にも見せたい」ってよ。\n……よかったじゃねえか。' },
        ],
      ],
    },
  ],
  foes: [
    {
      id: 'gianluigi', name: 'ジャンルイジ', color: '#3f73b8', venue: 'cancello', bgm: 'torino_duel', seatY: 0.2, headY: 1.15,
      say: {
        start: ['……始めよう。', '門は、閉まっている。'],
        capture: ['通さん。', 'もらう。'],
        captured: ['……まだ、立っている。', 'いい手だ。', 'それで、終わりか。'],
        check: ['……チェック。', '王よ、動け。'],
        checked: ['まだだ。', '見えている。'],
        behind: ['ここからだ。', '最後の一手まで、わからん。'],
        ahead: ['気をぬくな。', '……よく、耐えている。'],
      },
      lines: { mine: '続きだ。……おまえの番だ。', foe: '続きだ。わたしの番だな。', save: 'まず、キングを助けろ。', stuck: 'その駒は、いまは動けん。', undo: '……かまわん。やり直せ。', slow: '急ぐな。\nわたしは、待つのになれている。' },
      warn: REMEMBER,
    },
    {
      id: 'torino_bice', name: 'ビチェ', color: '#7d5636', venue: 'vetrina', seatY: 0.5, headY: 0.98,
      say: {
        start: ['では、いただきまーす！', 'お席へどうぞぉ。'],
        capture: ['おいしい！', 'ぺろり。'],
        captured: ['あらっ、つまみ食い！', 'それ、とっておいたのに！'],
        check: ['チェック。にがいでしょ？', 'ひと口、いかが？'],
        checked: ['きゃっ、あっつい！', 'こぼれちゃう！'],
        behind: ['ちょっと、にがいわ……。', 'お砂糖、お砂糖……。'],
        ahead: ['あまーい！', 'おかわり、まだあるわよ！'],
      },
      lines: { mine: '続きですね。あなたの番！', foe: '続きですね。わたしの番！', save: '先に、キングを助けてあげて。', stuck: 'その子は、いま動けないの。', undo: 'いいわよ、いれなおしましょ。', slow: 'ごゆっくりぃ。\nさめても、おいしいから。' },
      warn: REMEMBER,
    },
    {
      id: 'torino_toretto', name: 'トレット', color: '#4a4650', venue: 'fiume', seatY: 0, headY: 1.1,
      say: {
        start: ['よーし、いっちょやるか。'],
        capture: ['ごくり、とな。', 'もらったぜ。'],
        captured: ['おっと、こぼれた。', 'やるな、坊主。'],
        check: ['チェックだ。水をさすぜ。'],
        checked: ['ひゃっ、つめてえ！'],
        behind: ['水位が、下がってきたな。'],
        ahead: ['きょうは、よく出るぜ。'],
      },
      lines: { mine: '続きだな。坊主の番だ。', foe: '続きだな。おれの番だ。', save: '先に、キングを助けてやんな。', stuck: 'その駒は、いまは動けねえよ。', undo: 'いいって。水に流そうぜ。', slow: 'ゆっくりやんな。\n川も、のんびり流れてらあ。' },
      warn: REMEMBER,
    },
  ],
  games: { torino_bice: { profile: 'adriano' }, torino_toretto: { profile: 'adriano' } },

  lift: { area: 'palazzo', x: -10.4, z: -1.2 },
  life: {
    ball: [-6.2, 0.6],
    flocks: [[8.4, -3.2], [47.5, 0.8], [68.6, -29.0]],
    sounds: [
      { name: 'amb_river', level: 0.4, at: [51, -8], near: 6, far: 22, light: 'day' },
      { name: 'crowd_loop_small', level: 0.2, at: [35, -3], near: 4, far: 14, light: 'day' },
    ],
  },
};
