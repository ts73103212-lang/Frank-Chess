// 第5章 ヴェネツィア。橋の迷路で、手帳を持って走るリーノを追いかける → 水べの本屋 → 夕ぐれの大運河で、順番を自分で選ぶ勝負。
// 町割りは tools/world/cities/venezia、調べたことの出典は docs/cities/venezia.md。
import { COATS } from '../../characters/coat';
import { REMEMBER } from '../../data/foes';
import { shot } from '../../world/camera';
import type { Journey } from '../journey';
import type { CityDef, P3 } from '../types';
import { choice } from './books';
import { ride, warm } from './ride';
import { VENEZIA_SKETCH } from './sketch';
import { deck, onWood, water } from './water';
import './style.css';

const PIER: P3 = { area: 'canale', x: 78.8, z: -2.6, yaw: 0.4 }, QUAY: P3 = { area: 'calli', x: -9.9, z: -2.4, yaw: 0.4 };

/** 舟に乗る。2つ目の橋の盤を解くと、レモが送ってくれるようになる */
const board = (to: P3) => async (j: Journey): Promise<boolean> => {
  if (!j.has('ponte2')) {
    await j.walking.speak([
      { who: 'frank', face: 'smile', text: '黒くて細い舟、ゴンドラだ！\nぎーこ、ぎーこ、乗ってみたいな。' },
      { who: 'frank', face: 'thinking', text: 'でも、船頭さんがいないや。\n2つ目の橋のほうかな？' },
    ]);
    return false;
  }
  let go = false;
  const far = to === PIER;
  await j.walking.engage(null, async () => {
    go = await j.app.talk.choose({ who: 'venezia_remo', face: 'smile', text: far ? '大運河まで、乗ってくかい？\nおれっちが、こぐぜ！' : '駅まで、もどるかい？\nおれっちが、こぐぜ！' }, [{ label: '乗る', value: true }, { label: 'またあとで', value: false }]);
    await j.app.talk.close();
  });
  if (go) await ride(j, to);
  return false;
};

/** 本屋のねこに、本を選んでもらう */
const book = async (j: Journey): Promise<boolean> => {
  let ok = false;
  await j.walking.engage(null, async () => {
    const { rig } = j.app.stage;
    rig.to((tall) => (tall ? shot(38.6, 2.0, -0.6, 38.6, 0.1, -5.2, 52) : shot(39.6, 1.8, -1.0, 39.6, 0.8, -5.2, 46)), 0.9);
    ok = await choice(j);
  });
  return ok;
};

/** 読書台から、水のむこうの工房を見る */
const yard = async (j: Journey): Promise<boolean> => {
  await j.walking.engage(null, async () => {
    j.app.stage.rig.to((tall) => (tall ? shot(44.7, 2.3, -7.4, 45.3, -1.1, -17.5, 60) : shot(44.6, 1.9, -7.6, 46.2, -0.7, -17.5, 50)), 1.1);
    await j.app.converse([
      { who: 'frank', face: 'win', text: 'むこう岸に、舟がならんでる！\nひっくり返ってるのもあるよ。' },
      { who: 'frank', face: 'thinking', text: 'ゴンドラを作って、直す所かな。\nよく見ると、左右で形がちがう！' },
    ]);
  });
  return true;
};

/** 大運河のむこうを見る。どちらの名所を見るかで、カメラの向きが変わる */
const across = (x: number, tx: number, lines: readonly [string, string]) => async (j: Journey): Promise<boolean> => {
  await j.walking.engage(null, async () => {
    j.app.stage.rig.to((tall) => (tall ? shot(x, 1.5, -1.2, tx, 3.0, -20, 40) : shot(x, 1.5, -1.2, tx, 3.2, -20, 34)), 1.1);
    await j.app.converse([{ who: 'frank', face: 'win', text: lines[0] }, { who: 'frank', face: 'smile', text: lines[1] }]);
  });
  return true;
};

const RULES = { who: 'rino', face: 'smile', text: '勝負は、盤をぜんぶ解いて、\n本屋のねこに勝ったらね！' } as const;

export const city: CityDef = {
  id: 'venezia',
  friend: 'rino',
  areas: {
    calli: { name: ['橋の迷路', 'Calli e Ponti'], bgm: 'venezia_walk' },
    libreria: { name: ['水べの本屋', 'La Libreria'], bgm: 'venezia_walk' },
    canale: { name: ['夕ぐれの大運河', 'Canal Grande'], bgm: 'venezia_walk' },
  },
  map: VENEZIA_SKETCH,
  // 夕ぐれの大運河。水と空がすみれ色でも、2匹の顔とボールは、はっきり見える明るさに
  lights: { crepuscolo: { top: '#3a3f7e', sky: '#c3b8e6', ground: '#b88064', hemi: 2.15, sun: '#ffb27a', power: 2.6, rim: '#ffc89a', motes: '#ffd9a0' } },
  audio: true,
  arrive: { area: 'calli', x: -9.9, z: -1.2, yaw: 1.5 },
  station: { area: 'calli', at: 'stazione', r: 1.7, h: 1.9 },
  stand: [
    { area: 'calli', x: -8.65, z: -1.95, yaw: -1.0 },
    { after: 'ladro', area: 'calli', x: 1.7, z: -1.6, yaw: -0.9 },
    { after: 'ponte1', area: 'calli', x: 22.4, z: -1.6, yaw: -0.9 },
    { after: 'ponte2', area: 'libreria', x: 43.7, z: -8.9, yaw: 0.35 },
    { after: 'scala', area: 'canale', x: 74.0, z: -1.4, yaw: -0.8 },
  ],

  opening: ['列車は、海の上の橋をわたる。', '車のいない、水の町。', '迷路の橋に、旗がゆれている。'],
  hello: [
    { who: 'frank', face: 'win', text: '町の中が、水だらけ！\n手帳に書いておこう……あれ？' },
    { who: 'rino', face: 'smile', text: 'ねえねえ、おにいさん。\nこれ、なーんだ？' },
    { who: 'frank', face: 'in-check', text: 'あっ、ぼくの手帳！\nいつのまに！？' },
    { who: 'rino', face: 'win', text: 'おれはリーノ！ この町で、\nいちばん足が速いんだ！' },
  ],
  idle: { who: 'rino', face: 'smile', text: 'お、つかまえたって顔だね？\nざんねん、手帳はここさ！' },
  early: [
    { who: 'rino', face: 'smile', text: 'おっと、まだまだ！\n追いかけっこの、とちゅうだろ？' },
    RULES,
  ],
  chats: [
    [
      { who: 'rino', face: 'thinking', text: 'ダニエレのスキ？\nああ、あったよ。1回だけね。' },
      { who: 'rino', face: 'check', text: '……でも、あれさ。\nわざとじゃないか？' },
      { who: 'frank', face: 'thinking', text: '兄ちゃんが、わざと……？' },
    ],
    [
      { who: 'rino', face: 'smile', text: 'きょうは、大きな試合の日！\n橋も船も、旗だらけだろ？' },
      { who: 'rino', face: 'win', text: '勝った日は、町じゅうの舟が\nぴーぽー、笛を鳴らすんだ！' },
    ],
    [
      { who: 'rino', face: 'check', text: '小さいのは、とくなんだぜ。\nどんなすき間も、通れるから！' },
      { who: 'frank', face: 'smile', text: 'ポーンみたいだね。\n小さいのに、どんどん進む！' },
      { who: 'rino', face: 'win', text: 'おっ、わかってるじゃん！\nおれのお守り、ポーンなんだ。' },
    ],
    [
      { who: 'rino', face: 'thinking', text: 'にげるコツ？ 相手の返事を、\n1つだけにしちゃうのさ。' },
      { who: 'rino', face: 'smile', text: 'そしたら、つぎにどこへ来るか、\nぜーんぶ、わかるだろ？' },
    ],
  ],

  tasks: [
    {
      id: 'ladro', kind: 'talk', goal: 'リーノに話しかけよう',
      lines: [
        { who: 'frank', face: 'check', text: '返してよ！ それ、\n旅の宝物なんだ！' },
        { who: 'rino', face: 'smile', text: 'じゃあ、おれをつかまえてみな！\n橋の先に、盤があるからさ。' },
        { who: 'rino', face: 'check', text: '解いたら、つぎの橋で待ってる。\nのんびりしてると、日がくれるよ！' },
        RULES,
        { who: 'frank', face: 'in-check', text: 'あっ、もう橋の上！？\n……待ってよー！' },
      ],
    },
    {
      id: 'ponte1', kind: 'puzzle', goal: '1つ目の橋の先の盤へ', needs: ['ladro'], venue: 'ponte1', puzzle: 'venezia-1',
      before: [
        { who: 'frank', face: 'thinking', text: '橋をわたったのに、いない！\n……盤に、紙がはさまってる。' },
        { who: 'frank', face: 'win', text: '兄ちゃんの字だ！\n「追いかけっこ」だって！' },
      ],
      after: [
        { who: 'frank', face: 'win', text: 'にげ道が1つなら、\n先まわりできるんだ！' },
        { who: 'rino', face: 'in-check', text: 'げっ、もう解いたの！？\nつぎの橋まで、ダッシュだ！' },
      ],
    },
    {
      id: 'ponte2', kind: 'puzzle', goal: '2つ目の橋の先の盤へ', needs: ['ponte1'], venue: 'ponte2', puzzle: 'venezia-2',
      before: [
        { who: 'venezia_remo', face: 'smile', text: 'よう、旅の人！ おれっちはレモ。\n見習いの、船こぎさ！' },
        { who: 'venezia_remo', face: 'thinking', text: 'リーノ？ 右の道か、左の道か、\nどっちかへ行ったぜ。' },
        { who: 'frank', face: 'check', text: 'どっちに来ても、だいじょうぶ。\n両方の答えを、用意しよう！' },
      ],
      after: [
        { who: 'venezia_remo', face: 'win', text: '右でも左でも、つかまえるのか！\nたいしたもんだにゃ！' },
        { who: 'venezia_remo', face: 'smile', text: '気に入った！ これからは、\nおれっちの舟に、乗せてやるぜ。' },
        { who: 'venezia_remo', face: 'check', text: '乗り場は、駅の前と船着き場。\nリーノは、本屋へ行ったよ！' },
      ],
    },
    {
      id: 'scala', kind: 'puzzle', goal: '本の階段の上の盤へ', needs: ['ponte2'], venue: 'scala', puzzle: 'venezia-3',
      before: [
        { who: 'frank', face: 'smile', text: '本の階段を登ったら、\n水の上に、しずかな盤がある。' },
        { who: 'frank', face: 'thinking', text: '走っても、リーノはにげちゃう。\n……そーっと、近づこう。' },
      ],
      after: [
        { who: 'frank', face: 'win', text: 'しずかに近づいたら、\nもう、にげられないんだ！' },
        { who: 'rino', face: 'in-check', text: 'うわっ、いつからそこに！？\n足音、しなかったよ！' },
        { who: 'rino', face: 'win', text: 'あははは！ まいったまいった！\n大運河で、決着をつけよう！' },
      ],
    },
    {
      id: 'cat', kind: 'cat', goal: '本屋のねこと一局', needs: ['ladro'], cat: 'venezia_pagina',
      before: [
        { who: 'venezia_pagina', face: 'smile', text: 'いらっしゃい、しずかなお客さん。\nわたしは、パジーナ。' },
        { who: 'venezia_pagina', face: 'thinking', text: '本も、一局も、おなじですよ。\nつぎのページを、思いえがくの。' },
        { who: 'venezia_pagina', face: 'check', text: 'わたしの返事が読めたら、\nリーノにも、追いつけますよ。' },
      ],
      after: {
        win: [
          { who: 'venezia_pagina', face: 'win', text: 'おみごと。さいごのページまで、\n読まれてしまいました。' },
          { who: 'venezia_pagina', face: 'smile', text: 'しおりのかわりに、\n足あとを、はさんでおきますね。' },
        ],
        loss: [
          { who: 'venezia_pagina', face: 'smile', text: 'まだ、お話のとちゅうですよ。\nもう一度、開いてみましょうか。' },
          { who: 'venezia_pagina', face: 'thinking', text: '指す前に、わたしの返事を\n1つだけ、考えてみて。' },
        ],
        draw: [{ who: 'venezia_pagina', face: 'thinking', text: '引き分け。つづきの気になる、\n終わりかたですね。もう一局？' }],
        give: [
          { who: 'venezia_pagina', face: 'smile', text: '三度も読んでくれた本は、\nもう、あなたの友だちです。' },
          { who: 'venezia_pagina', face: 'win', text: '足あとを、どうぞ。\nまた、いつでも来てくださいね。' },
        ],
      },
    },
    {
      id: 'duel', kind: 'match', goal: 'リーノと一局', needs: ['scala', 'cat'],
      before: [
        { who: 'rino', face: 'check', text: 'この盤、水の音がするだろ？\nおれの、とっておきの席さ。' },
        { who: 'rino', face: 'smile', text: 'いっとくけど、おれの手は\n1回じゃ、終わらないぜ！' },
        { who: 'frank', face: 'check', text: 'だいじょうぶ。\n返事は、読めるようになったんだ！' },
      ],
      after: {
        win: [
          { who: 'rino', face: 'in-check', text: 'ええっ、行き止まり！？\nにげ道が、ひとつもない！' },
          { who: 'rino', face: 'win', text: 'あははは！ くやしいー！\nでも、すっごくおもしろかった！' },
        ],
        loss: [
          { who: 'rino', face: 'win', text: 'へへっ、つかまえた！\nこんどは、おれの番だったね！' },
          { who: 'rino', face: 'smile', text: 'チェックされたら、あわてない！\nにげ道を、数えるんだ。もう一回！' },
        ],
        draw: [{ who: 'rino', face: 'thinking', text: 'ひきわけ！？ ずるいなあ、\nどっちもにげきった！ もう一回！' }],
        give: [
          { who: 'rino', face: 'smile', text: '三回も追いかけてくるなんて、\nきみ、しつこいね！' },
          { who: 'rino', face: 'win', text: '……うん、気に入った！\nおれの負けで、いいや！' },
        ],
      },
    },
    {
      id: 'ball', kind: 'lift', goal: '船着き場でボール', needs: ['scala', 'cat'],
      before: [
        { who: 'rino', face: 'win', text: '船着き場は、水にうかんでる！\nぷかぷか、いい気持ちだろ？' },
        { who: 'rino', face: 'check', text: 'おれは、ちょこまか蹴るぜ。\n目を、まわすなよ！' },
      ],
      ask: { who: 'rino', face: 'smile', text: 'さあ、ついてこれる？' },
      after: {
        win: [
          { who: 'rino', face: 'in-check', text: 'うそだろ！ おれのテンポに、\nついてきた！' },
          { who: 'rino', face: 'win', text: 'はあ、はあ……あははは！\nもう、足がうごかないや！' },
        ],
        loss: [
          { who: 'rino', face: 'win', text: 'へへん、おれの勝ち！\nでも、あぶなかったー！' },
          { who: 'rino', face: 'smile', text: 'きみの足、だんだん速くなってた。\nつぎは、わかんないな！' },
        ],
        skip: [{ who: 'rino', face: 'smile', text: 'ちぇっ、あとでぜったいだぞ！\nボールは、にげないからさ。' }],
      },
    },
  ],
  pick: { who: 'rino', face: 'check', text: '順番は、きみが選びなよ。\nどっちで、先に決める？' },
  farewell: {
    before: [
      { who: 'rino', face: 'smile', text: 'はい、約束の手帳。\nちゃんと、ぬらさなかったぜ。' },
      { who: 'frank', face: 'thinking', text: 'よかったあ……あれ？\nさいごのページに、らくがきが。' },
      { who: 'frank', face: 'win', text: 'ぼくとリーノが、\n橋の上で、笑ってる絵だ！' },
      { who: 'rino', face: 'in-check', text: 'う、うまいだろ！？\n……友だちのしるし、だよ。' },
      { who: 'rino', face: 'win', text: 'それと、これ！\nいちばん小さくて、強いやつ！' },
    ],
    after: [
      { who: 'frank', face: 'win', text: '小さな、緑のポーンだ！\nリーノ、ありがとう！' },
      { who: 'rino', face: 'smile', text: '駅へは、レモの舟が速いぜ！\nまた、追いかけっこしようなー！' },
    ],
  },

  places: [
    { id: 'traghetto', area: 'calli', at: 'traghetto', r: 1.7, h: 1.5, label: '舟に乗る', icon: 'next', say: [], run: board(PIER) },
    { id: 'cicchetti', area: 'calli', at: 'cicchetti', r: 1.7, h: 1.6, label: 'のぞく', icon: 'search', find: 'venezia_cicchetti', say: [
      { who: 'frank', face: 'win', text: '小さなパンの上に、\nエビに、オリーブに、チーズ！' },
      { who: 'frank', face: 'smile', text: 'ひと口ずつなら、\nぜんぶ食べられそうだね。' },
    ] },
    { id: 'frittelle', area: 'calli', at: 'frittelle', r: 1.7, h: 1.5, label: 'のぞく', icon: 'search', find: 'venezia_frittelle', say: [
      { who: 'frank', face: 'win', text: 'ころころの、揚げたておかし！\n雪みたいな、おさとうだ。' },
    ] },
    { id: 'sospiri', area: 'calli', at: 'sospiri', r: 1.9, h: 1.9, label: 'ながめる', icon: 'eye', find: 'venezia_sospiri', say: [
      { who: 'frank', face: 'thinking', text: '白い橋に、屋根とかべがある。\n小さな窓が、ふたつだけ。' },
      { who: 'frank', face: 'smile', text: 'ため息橋、だって。\n……ふう。ぼくも、ついちゃった。' },
    ] },
    { id: 'baccala', area: 'calli', at: 'baccala', r: 1.7, h: 1.6, label: 'のぞく', icon: 'search', find: 'venezia_baccala', say: [
      { who: 'frank', face: 'check', text: 'まっ白な、ふわふわのクリーム。\nこれ、お魚なの！？' },
    ] },
    { id: 'libro', area: 'libreria', at: [36.9, -4.3], r: 1.9, h: 1.7, label: '本を選ぶ', icon: 'search', find: 'venezia_libro', say: [], run: book },
    { id: 'tiramisu', area: 'libreria', at: 'tiramisu', r: 1.9, h: 1.6, label: 'のぞく', icon: 'search', find: 'venezia_tiramisu', say: [
      { who: 'frank', face: 'win', text: '白と茶色の、しましまケーキ！\nココアの粉が、ふわふわだ。' },
    ] },
    { id: 'squero', area: 'libreria', at: 'altana', r: 1.8, h: 1.6, label: 'ながめる', icon: 'eye', find: 'venezia_squero', say: [], run: yard },
    { id: 'sanmarco', area: 'canale', at: 'riva', r: 1.8, h: 1.6, label: 'ながめる', icon: 'eye', find: 'venezia_sanmarco', say: [], run: across(70.1, 66.0, ['四角くて、とんがり屋根。\n町で、いちばん高い塔だ！', 'リーノは、あの広場まで\n毎朝、走ってるんだって。']) },
    { id: 'rialto', area: 'canale', at: 'pontile', r: 1.9, h: 1.6, label: 'ながめる', icon: 'eye', find: 'venezia_rialto', say: [], run: across(82.2, 84.0, ['白い橋に、灯りがならんでる！\n橋の上に、お店があるんだ。', '下を、舟が通っていく。\n大きなアーチが、1つだけだね。']) },
    { id: 'gondole', area: 'canale', at: [85.6, -4.6], r: 1.7, h: 1.5, label: '舟に乗る', icon: 'next', say: [], run: board(QUAY) },
  ],
  finds: [
    { id: 'venezia_cicchetti', kind: 'gourmet', name: 'チケッティ', hint: '1つ目の橋の手前の、小さな店。', text: 'ひと口で食べる、ヴェネツィアのおつまみ。\n「バーカロ」という小さな店にならぶ。' },
    { id: 'venezia_baccala', kind: 'gourmet', name: 'バッカラ・マンテカート', hint: '2つ目の橋の先の、窓辺。', text: '干したタラを、オリーブオイルとねり上げたクリーム。\n焼いたポレンタやパンにのせる。' },
    { id: 'venezia_frittelle', kind: 'gourmet', name: 'フリッテッレ', hint: '井戸の広場の、屋台。', text: 'カーニバルの季節の、丸い揚げ菓子。\n干しぶどうと松の実の入ったものが、昔ながらの味。' },
    { id: 'venezia_tiramisu', kind: 'gourmet', name: 'ティラミス', hint: '本屋のとなりの、カフェ。', text: 'コーヒーをしみこませたビスケットと、チーズのクリームを重ねる。\nふるさとは、となり町のトレヴィーゾといわれる。' },
    { id: 'venezia_rialto', kind: 'story', name: 'リアルト橋', hint: '船着き場から、北を見て。', text: '1591年にできた、大きなアーチ1つの石の橋。\n橋の上に、店がならんでいる。' },
    { id: 'venezia_sanmarco', kind: 'story', name: 'サン・マルコの鐘楼', hint: '大運河の岸から、水のむこう。', text: '高さは、およそ99メートル。1902年に一度くずれて、\n10年かけて、同じ場所に同じ姿で建て直された。' },
    { id: 'venezia_sospiri', kind: 'story', name: 'ため息橋', hint: '2つ目の橋の、てっぺんから。', text: '宮殿と牢屋をつなぐ、屋根のある橋。\n渡る人が窓の外を見てため息をついた、といわれる。' },
    { id: 'venezia_squero', kind: 'story', name: 'ゴンドラの工房', hint: '本の階段を登った、水の上。', text: 'ゴンドラは、280ほどの部品と8種類の木で作る。\n1本のかいでまっすぐ進むように、左右の形がちがう。' },
    { id: 'venezia_libro', kind: 'play', name: 'パジーナの選んだ本', hint: '本屋の前の、大きなゴンドラ。', text: '本をつんだゴンドラから、本屋のねこが、\nいまの気分にぴったりの1冊を選んでくれた。' },
  ],
  radio: {
    area: 'calli',
    at: [34.6, -4.3],
    yaw: 0.15,
    on: 0.78, // たるの上
    voice: [
      ['——また、あの のっぽが決めました！', 'goal'],
      ['——耳のそばで、手を、くるくる！\nいつもの、あれです！'],
    ],
    frank: { who: 'frank', face: 'smile', text: '耳のそばで、くるくる……こう？\nルカに教えたら、ぜったい まねするよ。' },
    hint: '橋をわたった先の、たるの上。',
  },

  cats: [
    {
      id: 'venezia_pagina', base: 'adriano', coat: COATS.silver, voice: 1.12, venue: 'libri',
      hello: { who: 'venezia_pagina', face: 'smile', text: 'おかえりなさい。\nきょうは、どのページから？' },
      chats: [
        [
          { who: 'venezia_pagina', face: 'thinking', text: '水がふえる日も、あるでしょう？\nだから本は、舟にのせるの。' },
          { who: 'frank', face: 'win', text: 'そうか！\n舟なら、ぷかぷかうくもんね！' },
        ],
        [
          { who: 'venezia_pagina', face: 'smile', text: 'むかし、にこにこした犬が来て、\n同じ本を3回、読んでいきました。' },
          { who: 'venezia_pagina', face: 'thinking', text: '「弟が、いつか来るから」って。\n……そのお顔、よく似ていますね。' },
        ],
      ],
    },
    {
      id: 'venezia_remo', base: 'tito', coat: COATS.tuxedo, voice: 1.0, venue: 'ponte2',
      hello: { who: 'venezia_remo', face: 'smile', text: 'よう！ 舟なら、駅の前と\n船着き場で、待ってるぜ。' },
      chats: [
        [
          { who: 'venezia_remo', face: 'win', text: 'おれっちの名前はな、\n「かい」って意味なんだぜ！' },
          { who: 'venezia_remo', face: 'in-check', text: '……でも、水はきらいさ。\nねこだからにゃ。' },
        ],
        [
          { who: 'venezia_remo', face: 'thinking', text: 'ゴンドラは、かい1本でこぐ。\n力より、つぎの波を読むんだ。' },
          { who: 'frank', face: 'smile', text: 'チェスと、おなじだ！' },
        ],
      ],
    },
  ],
  foes: [
    {
      id: 'rino', name: 'リーノ', color: '#3f8f4f', venue: 'pontile', bgm: 'venezia_duel', seatY: 0.46, headY: 0.98,
      say: {
        start: ['よーし、おにごっこ開始！', 'ついてこれるかな？'],
        capture: ['いただきっ！', 'へへっ、すきあり！'],
        captured: ['あっ、ずるい！', 'いてて！ やるじゃん！', 'おれの、だいじなやつ！'],
        check: ['チェック！ まだつづくぜ！', 'ほら、にげろにげろ！'],
        checked: ['おっと、あぶない！', 'へへっ、つかまらないよ！'],
        behind: ['むむっ、まだまだー！', '足は、とまらないぜ！'],
        ahead: ['どうだい、速いだろ！', 'このまま、にげきるぜ！'],
      },
      lines: { mine: 'つづきだね！ きみの番！', foe: 'つづきだね！ おれの番！', save: '先に、キングをにがしてやれよ！', stuck: 'その駒は、いま動けないぜ！', undo: 'もう一回？ いいぜ、何度でも！', slow: 'まーだー？\n……うそうそ、ゆっくりでいいよ。' },
      warn: REMEMBER,
    },
    {
      id: 'venezia_pagina', name: 'パジーナ', color: '#6f7f96', venue: 'libri', seatY: 0, headY: 1.1,
      say: {
        start: ['では、1ページめを。'],
        capture: ['しおりを、はさみますね。', '1枚、いただきました。'],
        captured: ['あら、思わぬ展開。', 'そう来ましたか。'],
        check: ['チェック。山場ですよ。'],
        checked: ['どきどきしますね。'],
        behind: ['まだ、最後の章がありますよ。'],
        ahead: ['お話は、順調です。'],
      },
      lines: { mine: 'つづきですね。あなたの番。', foe: 'つづきですね。わたしの番。', save: '先に、キングを助けましょう。', stuck: 'その駒は、いまは動けません。', undo: 'どうぞ。1ページ、もどしますね。', slow: 'ゆっくり、読んでくださいね。' },
      warn: REMEMBER,
    },
    {
      id: 'venezia_remo', name: 'レモ', color: '#2f5fae', venue: 'ponte2', seatY: 0.5, headY: 0.98,
      say: {
        start: ['よーし、こぎ出すぜ！'],
        capture: ['いただきにゃ！', 'すいすいだぜ！'],
        captured: ['にゃっ、水がかかった！', 'ゆ、ゆれるにゃ！'],
        check: ['チェックだ、つかまれ！'],
        checked: ['にゃにゃっ、橋にぶつかる！'],
        behind: ['向かい風だにゃ……。'],
        ahead: ['追い風だぜ！'],
      },
      lines: { mine: 'つづきだ。きみの番だぜ！', foe: 'つづきだ。おれっちの番！', save: '先に、キングを助けなよ。', stuck: 'その駒は、いま動けないにゃ。', undo: 'いいとも、こぎなおそう！', slow: 'ゆっくりでいいぜ。波まかせさ。' },
      warn: REMEMBER,
    },
  ],
  games: { venezia_pagina: { profile: 'adriano' }, venezia_remo: { profile: 'tito' } },

  lift: { area: 'canale', x: 81, z: -0.6, tick: (_dt, ball) => deck(ball) },
  life: {
    flocks: [[-11.2, 1.4], [12.8, -2.0], [31.6, 0.8], [52.6, 0.6], [67.4, 1.0]],
    step: (x, z) => (onWood(x, z) ? 'venezia_deck' : 'step_stone'),
    sounds: [
      { name: 'amb_river', level: 0.16, at: [0.5, -4], near: 5, far: 22, light: 'day' },
      { name: 'amb_river', level: 0.16, at: [46, -13], near: 5, far: 16, light: 'day' },
      { name: 'amb_river', level: 0.24, at: [80, -8], near: 10, far: 30, light: 'crepuscolo' },
      { name: 'bell_far', level: 0.2, at: [70, -20], near: 20, far: 60, light: 'crepuscolo' },
    ],
  },
  parts: (j) => {
    const w = water(j);
    let near = '';
    return {
      update: (dt) => {
        w.update(dt);
        if (!j.has('ponte2') || j.app.mode?.name !== 'walk') return;
        // 乗り場の前まで来たら、行き先を先に読んでおく（はなれたら、また読めるように忘れる）
        const p = j.app.stage.frank.root.position, at = Math.hypot(p.x + 9.6, p.z + 3.9) < 5 ? 'canale' : Math.hypot(p.x - 85.6, p.z + 4.6) < 5 ? 'calli' : '';
        if (at !== near && (near = at)) warm(j, at === 'canale' ? PIER : QUAY);
      },
      dispose: () => w.dispose(),
    };
  },
};
