// 第3章 フィレンツェ。アーチの橋で絵を描くアーレ → 絵の中に入って3つの盤 → 橋の上で一局 → 丘の上の夕焼けでリフティング。
// 町割りは tools/world/cities/firenze、調べたことの出典は docs/cities/firenze.md。
import { COATS } from '../../characters/coat';
import { REMEMBER } from '../../data/foes';
import type { CityDef } from '../types';
import type { Journey } from '../journey';
import { shot } from '../../world/camera';
import { porcellino } from './porcellino';
import { entra, guarda, Quadri } from './quadri';
import { FIRENZE_SKETCH } from './sketch';
import './style.css';

let trip: Journey | null = null;
/** アーレが、話の間も絵のほうを見る */
const paint = (): void => {
  const a = trip?.app.stage.actor('ale');
  if (a) a.lookAt = trip!.app.stage.world.point('cavalletto');
};
/** はじめて、こちらを見る */
const look = (): void => {
  const a = trip?.app.stage.actor('ale');
  if (a) a.lookAt = trip!.app.stage.frank;
};

/** 丘の上。2匹のうしろから、夕焼けの街ぜんたいを見せる */
const veduta = (): void => {
  const r = trip?.app.stage.rig;
  r?.to((tall) => (tall ? shot(61.0, 2.7, -4.2, 60.9, 1.0, -14, 58) : shot(60.6, 2.1, -5.6, 60.6, 1.2, -14, 48)), 1.6);
};

const boar = (j: Journey): Promise<boolean> => {
  let got: 'luck' | 'near' | null = null;
  return j.walking.engage(null, async () => {
    const p = j.app.stage.world.point('porcellino');
    j.app.stage.rig.to((tall) => (tall ? shot(p.x, 1.9, p.z + 5, p.x, -0.6, p.z, 50) : shot(p.x + 1.4, 1.7, p.z + 4.2, p.x + 1.4, 0.7, p.z, 42)), 0.8);
    await j.app.converse([
      { who: 'frank', face: 'smile', text: '子ぶたの像だ！\n鼻だけ、金ぴかだよ。' },
      { who: 'frank', face: 'check', text: '鼻をなでて、口からコイン。\n格子に落ちたら、いいことがある！' },
    ]);
    got = await porcellino(j);
    if (got) await j.app.converse([got === 'luck'
      ? { who: 'frank', face: 'win', text: 'ちゃりん、だって！\nきょうは、いい日になるぞ！' }
      : { who: 'frank', face: 'smile', text: '入らなかった。でも、\n鼻は、いっぱいなでたよ！' }]);
  }).then(() => {
    if (got) j.walking.found('firenze_porcellino');
    return false;
  });
};

export const city: CityDef = {
  id: 'firenze',
  friend: 'ale',
  areas: {
    ponte: { name: ['古い橋', 'Ponte Vecchio'], bgm: 'firenze_walk' },
    uffizi: { name: ['絵の回廊', 'Loggiato'], bgm: 'firenze_walk' },
    colle: { name: ['見晴らしの丘', 'Piazzale'], bgm: 'firenze_colle' },
  },
  map: FIRENZE_SKETCH,
  audio: true,
  arrive: { area: 'ponte', x: -10.6, z: 0.4, yaw: 1.9 },
  station: { area: 'ponte', at: 'stazione', r: 1.8, h: 2.1 },
  stand: [
    { area: 'ponte', x: 4.75, z: -1.95, yaw: -2.5 },
    { after: 'duel', area: 'colle', x: 62.3, z: -12.4, yaw: -0.5 },
  ],

  opening: ['列車は、丘のあいだをぬけて。', '赤い屋根の、絵のような街。', '橋のまん中に、画架がひとつ。'],
  hello: [
    { who: 'frank', face: 'win', text: 'わあ……。どっちを見ても、\n絵はがきみたいだ！' },
    { who: 'frank', face: 'smile', text: '丸い屋根が、あんなに大きい！\n橋の上なら、もっと見えるかな。' },
    { who: 'frank', face: 'thinking', text: 'あれ？ 橋のてっぺんに、\nだれかいる。……絵を描いてる？' },
  ],
  idle: { who: 'ale', face: 'smile', text: 'やあ、フランク。\nいい光の日だね。' },
  early: [
    { who: 'ale', face: 'thinking', text: '……あわてないで。\n絵は、下描きが大事なんだ。' },
    { who: 'ale', face: 'smile', text: '3枚の絵と、弟子のペンネッロ。\nそのあとで、ぼくと一局だ。' },
  ],
  chats: [
    [
      { who: 'ale', face: 'thinking', text: 'きみの兄さん？ 知っているよ。\n彼の手は、きれいすぎる。' },
      { who: 'ale', face: 'smile', text: 'わざと弱く描いた、\n絵みたいにね。' },
      { who: 'frank', face: 'thinking', text: 'わざと、弱く……？' },
    ],
    [
      { who: 'ale', face: 'smile', text: 'ナイトは、いい。\n1匹で、2つをねらえる。' },
      { who: 'ale', face: 'check', text: '線が2本、いっぺんに\nのびるんだ。美しいだろう？' },
    ],
    [
      { who: 'frank', face: 'check', text: '「ピン」って、なに？' },
      { who: 'ale', face: 'thinking', text: 'うしろの王さまが心配で、\n動けない。……そういう形さ。' },
      { who: 'ale', face: 'smile', text: '動けない駒は、守りに入らない。\n絵でいえば、額ぶちだね。' },
    ],
    [
      { who: 'ale', face: 'smile', text: 'きょうは、3試合目だ。\n丘のほうから、声が聞こえる。' },
      { who: 'ale', face: 'thinking', text: '勝った負けたは、いいんだ。\n……きれいな球は、見たいけれど。' },
    ],
    [
      { who: 'ale', face: 'thinking', text: 'この丸屋根は、\n木の枠を立てずに積んだそうだ。' },
      { who: 'ale', face: 'smile', text: '1段ずつ、まっすぐに。\nチェスと、おなじだね。' },
    ],
  ],

  tasks: [
    {
      id: 'meet', kind: 'talk', goal: '絵を描く犬に話そう',
      lines: [
        { who: 'frank', face: 'smile', text: 'こんにちは！ ぼく、フランク。\nローマから来たんだ。', act: paint },
        { who: 'ale', face: 'thinking', text: '……動かないで。\nいま、光がきれいなんだ。', act: paint },
        { who: 'frank', face: 'in-check', text: 'えっ！ は、はい！' },
        { who: 'ale', face: 'smile', text: '……よし。ぼくは、アーレ。\n目は、絵から離せないけれど。', act: paint },
        { who: 'ale', face: 'thinking', text: '勝ち負けより、ぼくは、\n美しい手が見たいな。', act: paint },
        { who: 'ale', face: 'check', text: '回廊に、入れる絵が3枚ある。\nまずは、そこを見ておいで。', act: paint },
      ],
    },
    {
      id: 'quadro1', kind: 'puzzle', goal: '1枚目の絵に入ろう', needs: ['meet'], venue: 'quadro1', puzzle: 'firenze-1',
      before: [
        { who: 'frank', face: 'thinking', text: '夜の川の絵だ。\n……あれ？ 波の音がする。', act: guarda(1) },
        { who: 'frank', face: 'in-check', text: 'わわっ、すいこまれるー！', act: entra(1) },
        { who: 'frank', face: 'win', text: 'ぼく、絵の中にいる！\nお月さまが、筆のあとだ！' },
        { who: 'frank', face: 'check', text: 'こんな所に、チェスの盤。\n……兄ちゃんの字だ！' },
      ],
      after: [
        { who: 'frank', face: 'win', text: 'ナイトなら、せまい所でも\nぴょーんって、跳べるんだ！' },
        { who: 'frank', face: 'smile', text: '兄ちゃんも、あの青い夜に\n入ったんだね。' },
      ],
    },
    {
      id: 'quadro2', kind: 'puzzle', goal: '2枚目の絵に入ろう', needs: ['meet'], venue: 'quadro2', puzzle: 'firenze-2',
      before: [
        { who: 'frank', face: 'smile', text: '金色の、麦畑だ。\n見てるだけで、あったかい。', act: guarda(2) },
        { who: 'frank', face: 'win', text: '風が、ふいてきた！\nよーし、えいっ！', act: entra(2) },
        { who: 'frank', face: 'thinking', text: '麦が、さわさわ言ってる。\nあ、ここにも書き置きだ。' },
      ],
      after: [
        { who: 'frank', face: 'check', text: 'うしろの王さまが心配で、\n動けない。これが「ピン」か！' },
        { who: 'frank', face: 'smile', text: '見はりがいても、動けないなら\nこわくないんだね。' },
      ],
    },
    {
      id: 'quadro3', kind: 'puzzle', goal: '3枚目の絵に入ろう', needs: ['meet'], venue: 'quadro3', puzzle: 'firenze-3',
      before: [
        { who: 'frank', face: 'smile', text: 'ばら色の、朝の庭だ。\nいいにおいまで、してきそう。', act: guarda(3) },
        { who: 'frank', face: 'win', text: 'おじゃましまーす！', act: entra(3) },
        { who: 'frank', face: 'thinking', text: '小道のまん中に、盤がある。\n兄ちゃん、お花見したのかな。' },
      ],
      after: [
        { who: 'frank', face: 'win', text: 'ナイトが道をあけて、\nルークが、ばしっ！' },
        { who: 'frank', face: 'thinking', text: '兄ちゃんの書き置き、\nどれも、きれいな手だな……。' },
      ],
    },
    {
      id: 'cat', kind: 'cat', goal: '弟子のねこと一局', needs: ['meet'], cat: 'firenze_pennello',
      before: [
        { who: 'firenze_pennello', face: 'smile', text: 'アーレ先生の、一番弟子！\nペンネッロだよ！' },
        { who: 'firenze_pennello', face: 'check', text: 'しっぽに絵の具がつくくらい、\nいっぱい練習したんだ。勝負！' },
      ],
      after: {
        win: [
          { who: 'firenze_pennello', face: 'in-check', text: 'うにゃあ、負けたー！\nきみの線、まっすぐだなあ。' },
          { who: 'firenze_pennello', face: 'win', text: '先生にも、教えなくちゃ！\nほら、足あとをどうぞ！' },
        ],
        loss: [
          { who: 'firenze_pennello', face: 'win', text: 'やった！ いまの一局、\n絵にして、かざろうっと！' },
          { who: 'firenze_pennello', face: 'smile', text: '2つねらわれてないか、\n見るといいよ。もう一枚、描く？' },
        ],
        draw: [{ who: 'firenze_pennello', face: 'thinking', text: 'おなじ色に、まざっちゃった。\nもう一局、描き直そうか？' }],
        give: [
          { who: 'firenze_pennello', face: 'smile', text: '3枚も、描いてくれた！\nいい下描きになったよ。' },
          { who: 'firenze_pennello', face: 'win', text: '先生はね、そういう子が\n好きなんだ。はい、足あと！' },
        ],
      },
    },
    {
      id: 'duel', kind: 'match', goal: '橋の上で一局', needs: ['quadro1', 'quadro2', 'quadro3', 'cat'],
      before: [
        { who: 'ale', face: 'thinking', text: '……きみの解いた手を、\nペンネッロが描いてきた。', act: paint },
        { who: 'ale', face: 'in-check', text: '……フランク。きみは、\nそんな顔をしていたのか。', act: look },
        { who: 'frank', face: 'in-check', text: 'えっ！ いままで、\n見てなかったの！？' },
        { who: 'ale', face: 'smile', text: 'きれいな手だった。\nつい、筆をおいてしまったよ。', act: look },
        { who: 'ale', face: 'check', text: 'さあ、一局。いちばん\n美しい手で、おいで。', act: look },
      ],
      after: {
        win: [
          { who: 'ale', face: 'in-check', text: '……まいったな。\n負けたのに、見とれていた。' },
          { who: 'ale', face: 'smile', text: 'フランク。きみの手は、\nきみの色をしているね。' },
          { who: 'ale', face: 'check', text: '見せたい景色がある。\n日がしずむ前に、丘の上へ。' },
        ],
        loss: [
          { who: 'ale', face: 'smile', text: 'いい絵になった。\nでも、まだ塗れる所がある。' },
          { who: 'ale', face: 'thinking', text: '1匹に、2つねらわれる前に。\n……もう一度、描いてみる？' },
        ],
        draw: [{ who: 'ale', face: 'smile', text: '引き分けか。左右がおなじ、\n静かな絵だ。……もう一局？' }],
        give: [
          { who: 'ale', face: 'smile', text: '三度も、描き直したね。\nぼくは、そういう絵が好きだ。' },
          { who: 'ale', face: 'check', text: '見せたい景色がある。\n日がしずむ前に、丘の上へ。' },
        ],
      },
    },
    {
      id: 'ball', kind: 'lift', goal: '丘の上へ行こう', needs: ['duel'],
      before: [
        { who: 'ale', face: 'smile', text: 'ごらん。空が、ぜんぶ\n絵の具になる時間だ。', act: veduta },
        { who: 'frank', face: 'win', text: '街じゅう、ばら色だ！\n橋も、丸屋根も見える！' },
        { who: 'ale', face: 'check', text: 'ボールは、筆だよ。\n1本の線が、描けるんだ。' },
      ],
      ask: { who: 'ale', face: 'smile', text: '空に、一本ひいてみせよう。\n用意は、いいかい？' },
      after: {
        win: [
          { who: 'ale', face: 'in-check', text: 'いまの、見たかい！？\nきみの線が、夕日に届いた！' },
          { who: 'frank', face: 'win', text: 'アーレが、大きな声だ！' },
          { who: 'ale', face: 'smile', text: '……こほん。\nいい線だった、と言ったんだ。' },
        ],
        loss: [
          { who: 'ale', face: 'smile', text: '虹は、消えるからいい。\nまた、かければいいからね。' },
          { who: 'frank', face: 'win', text: 'すごかった！\n空に、ほんとに虹が見えた！' },
        ],
        skip: [{ who: 'ale', face: 'smile', text: 'そうだね。今日は、\nただ、ながめていようか。' }],
      },
    },
  ],
  farewell: {
    before: [
      { who: 'ale', face: 'smile', text: 'ひとりで描くのが、\n好きだったんだけどね。' },
      { who: 'ale', face: 'thinking', text: 'となりに、だれかいる絵も\n……わるくない。' },
      { who: 'ale', face: 'check', text: 'これを、きみに。\nぼくの、いちばん好きな形だ。' },
    ],
    after: [
      { who: 'frank', face: 'win', text: '小さな、紫のナイト！\nアーレ、大事にするね！' },
      { who: 'ale', face: 'smile', text: 'つぎは、ボローニャだろう？\nおなかを、すかせていくといい。' },
      { who: 'ale', face: 'smile', text: '駅は、橋をもどった先だよ。\n……またね、友だち。' },
    ],
  },

  places: [
    { id: 'lampredotto', area: 'ponte', at: 'lampredotto', r: 1.8, h: 1.7, label: 'のぞく', icon: 'search', find: 'firenze_lampredotto', say: [
      { who: 'frank', face: 'check', text: 'おなべから、ゆげ！\nお肉を、パンにはさんでる。' },
      { who: 'frank', face: 'win', text: '緑のソースと、赤いソース。\nりょうほうだって！' },
    ] },
    { id: 'porcellino', area: 'ponte', at: 'porcellino', r: 1.8, h: 1.6, label: 'なでる', icon: 'hand', say: [], run: boar, find: 'firenze_porcellino' },
    { id: 'gelato', area: 'ponte', at: 'gelato', r: 1.6, h: 1.7, label: 'のぞく', icon: 'search', find: 'firenze_gelato', say: [
      { who: 'frank', face: 'win', text: 'ジェラートが、山もりだ！\nピスタチオ、いちご、レモン！' },
      { who: 'frank', face: 'in-check', text: 'ぜんぶ見てたら、\nとけちゃうよう……。' },
    ] },
    { id: 'finestra', area: 'ponte', at: 'finestra', r: 1.6, h: 1.6, label: 'ながめる', icon: 'eye', find: 'firenze_duomo', say: [
      { who: 'frank', face: 'win', text: '丸屋根が、アーチの中に\nすっぽり。額ぶちみたい！' },
      { who: 'frank', face: 'thinking', text: 'あんなに大きいのに、\nどうやって積んだんだろう。' },
    ] },
    { id: 'cantucci', area: 'ponte', at: 'cantucci', r: 1.5, h: 1.4, label: 'のぞく', icon: 'search', find: 'firenze_cantucci', say: [
      { who: 'frank', face: 'smile', text: 'アーモンドのお菓子だ。\nアーレの、おやつかな？' },
      { who: 'frank', face: 'in-check', text: 'かたっ！ ……これは、\nひたして食べるんだって。' },
    ] },
    { id: 'orafo', area: 'ponte', at: 'orafo', r: 1.7, h: 1.7, label: 'のぞく', icon: 'search', find: 'firenze_ponte', say: [
      { who: 'frank', face: 'win', text: '金の輪っかが、きらきら！\n橋の上に、お店があるなんて。' },
      { who: 'frank', face: 'thinking', text: 'お店の上にも、通り道だ。\nえらい人の、ひみつの道かな？' },
    ] },
    { id: 'schiacciata', area: 'uffizi', at: 'schiacciata', r: 1.7, h: 1.6, label: 'のぞく', icon: 'search', find: 'firenze_schiacciata', say: [
      { who: 'frank', face: 'smile', text: 'ぺったんこのパンだ！\nハムとチーズを、はさんでる。' },
      { who: 'frank', face: 'win', text: 'ぼくの顔より、大きいよ！' },
    ] },
    { id: 'colonne', area: 'uffizi', at: 'colonne', r: 1.6, h: 1.7, label: '見上げる', icon: 'eye', find: 'firenze_uffizi', say: [
      { who: 'frank', face: 'thinking', text: '灰色の柱が、ずらり。\n足音が、こつこつひびくね。' },
      { who: 'frank', face: 'smile', text: 'むかしは、お役所だったって。\nいまは、絵のおうちなんだ。' },
    ] },
    { id: 'david', area: 'colle', at: 'david', r: 1.9, h: 2.2, label: '見上げる', icon: 'eye', find: 'firenze_david', say: [
      { who: 'frank', face: 'win', text: 'おっきい！ 肩に布をかけて、\n遠くを見てるよ。' },
      { who: 'frank', face: 'thinking', text: 'ここのは、写しなんだって。\n本物は、美術館にいるんだ。' },
    ] },
    { id: 'veduta', area: 'colle', at: 'veduta', r: 1.7, h: 1.4, label: 'ながめる', icon: 'eye', say: [
      { who: 'frank', face: 'win', text: 'さっきの橋だ！\nあんなに、ちっちゃい！' },
      { who: 'frank', face: 'smile', text: '兄ちゃんも、ここから\nおなじ夕日を見たのかな。' },
    ] },
  ],
  finds: [
    { id: 'firenze_lampredotto', kind: 'gourmet', name: 'ランプレドット', hint: '橋の手前の、ゆげの立つ屋台。', text: '牛の4番目の胃を煮こんで、パンにはさんだもの。\nフィレンツェの屋台の名物。' },
    { id: 'firenze_gelato', kind: 'gourmet', name: 'ジェラート', hint: '橋の上の、色とりどりの店。', text: '16世紀に、この街の建築家ブオンタレンティが\n宮廷でふるまったのが始まりだといわれる。' },
    { id: 'firenze_schiacciata', kind: 'gourmet', name: 'スキアッチャータ', hint: '回廊の入り口の、しまもようの日よけ。', text: '「押しつぶした」という名前の、平たいパン。\nオリーブ油と塩で焼き、具をはさんで食べる。' },
    { id: 'firenze_cantucci', kind: 'gourmet', name: 'カントゥッチ', hint: '橋のてっぺん、アーレのおやつ。', text: 'アーモンドの入った、二度焼きのかたい菓子。\n大人は、甘いワインにひたして食べる。' },
    { id: 'firenze_duomo', kind: 'story', name: 'ドゥオーモの丸屋根', hint: '橋のまん中の、アーチの窓から。', text: '1420年から1436年に、ブルネレスキが築いた屋根。\n下から支える木の大きな枠を、立てずに積み上げた。' },
    { id: 'firenze_ponte', kind: 'story', name: 'ヴェッキオ橋', hint: '橋の東がわの、金色の店。', text: 'むかしは肉屋の橋。16世紀の終わりから、金細工の店がならぶ。\n店の上を、1565年にできた長い通路がわたっている。' },
    { id: 'firenze_david', kind: 'story', name: '丘のダビデ像', hint: '夕焼けの丘の広場。', text: '丘に立つのは、ブロンズの写し。\n大理石の本物は、街のアカデミア美術館にある。' },
    { id: 'firenze_uffizi', kind: 'story', name: 'ウフィツィの回廊', hint: '絵がならぶ、灰色の柱の列。', text: '名前は「役所」という意味。1560年にヴァザーリが建てはじめた。\nいまは、世界中の人が絵を見にくる美術館。' },
    { id: 'firenze_porcellino', kind: 'play', name: '子ぶたの運だめし', hint: '橋の手前の、鼻が金色の像。', text: '鼻をなでて、口からコインを落とした。\n「子ぶた」とよばれるけれど、本当はイノシシ。' },
  ],
  radio: {
    area: 'ponte',
    at: [12.08, -4],
    on: 0.543, // 店の台の上
    voice: [
      ['——けがをした仲間のかわりに、\n大きいのが入ります。'],
      ['——高い球に、頭ひとつ……入ったあ！\n決めたのは、その ひかえの選手！', 'goal'],
    ],
    frank: { who: 'frank', face: 'check', text: 'ひかえの選手が、大かつやく！\n……さいごの主役は、わからないね。' },
    hint: '古い橋の、店先。',
  },

  cats: [
    {
      id: 'firenze_pennello', base: 'tito', coat: COATS.white, voice: 1.2, venue: 'bottega',
      hello: { who: 'firenze_pennello', face: 'smile', text: 'いらっしゃい！ いま、\n青をまぜてたところだよ！' },
      chats: [
        [
          { who: 'firenze_pennello', face: 'smile', text: 'ペンネッロって、\n「筆」っていう意味なんだ。' },
          { who: 'firenze_pennello', face: 'win', text: 'しっぽが、ぼくの筆！\n……よく、青くなっちゃう。' },
        ],
        [
          { who: 'firenze_pennello', face: 'thinking', text: '先生はね、こわくないよ。\n絵のほうを、見てるだけ。' },
          { who: 'firenze_pennello', face: 'smile', text: 'きれいな物を見つけると、\n耳がぴくってするんだ。' },
        ],
      ],
    },
    {
      id: 'firenze_cinzia', base: 'adriano', coat: COATS.cream, voice: 1.1, venue: 'negozio',
      hello: { who: 'firenze_cinzia', face: 'smile', text: 'あら、小さなお客さん。\nうちの金の輪、見ていって。' },
      chats: [
        [
          { who: 'firenze_cinzia', face: 'smile', text: 'この橋の店はね、\n朝になると、木の戸がぱたん。' },
          { who: 'firenze_cinzia', face: 'win', text: '宝箱が、あくみたいでしょう？\n毎日見ても、あきないの。' },
        ],
        [
          { who: 'firenze_cinzia', face: 'thinking', text: '画家さん？ 朝から晩まで、\nおなじ屋根を描いてるわ。' },
          { who: 'firenze_cinzia', face: 'smile', text: 'でも、おやつは、\nちゃんと2匹分置いてあるの。' },
        ],
        [
          { who: 'firenze_cinzia', face: 'win', text: 'きょうは、大会の日！\n店先にも、旗を出したのよ。' },
        ],
      ],
    },
  ],
  foes: [
    {
      id: 'ale', name: 'アーレ', color: '#6b4a9c', venue: 'ponte', bgm: 'firenze_duel', seatY: 0.105, headY: 1.12,
      say: {
        start: ['……では、描きはじめよう。', 'まっさらな盤だ。いいね。'],
        capture: ['その色は、もらうよ。', '余白が、できたね。'],
        captured: ['……いい線だ。', 'おや。そこから来るのか。', '見とれてしまったよ。'],
        check: ['チェック。視線が、集まる所だ。', 'チェック。……きれいだろう？'],
        checked: ['……ほう。', '額ぶちに、入れられたね。'],
        behind: ['構図を、考え直そう。', '……困ったな。きみの色だ。'],
        ahead: ['いい色に、なってきた。', '筆が、よくすべる。'],
      },
      lines: { mine: '続きだね。きみの番だ。', foe: '続きだね。ぼくの番だ。', save: '先に、キングを助けてあげて。', stuck: 'その駒は、いまは動けないよ。', undo: 'いいよ。描き直そう。', slow: 'ゆっくりでいい。\n絵の具は、まだかわかないから。' },
      warn: REMEMBER,
    },
    {
      id: 'firenze_pennello', name: 'ペンネッロ', color: '#4d8fc4', venue: 'bottega', seatY: 0.5, headY: 0.98,
      say: {
        start: ['よーし、下描き開始！', 'しっぽ、よし！ 筆、よし！'],
        capture: ['ぺたっ！ もらい！', 'ここは、青くぬるよ！'],
        captured: ['にゃっ、にじんだ！', 'あーん、そこ、塗りたて！'],
        check: ['チェック！ じょうずでしょ！', 'キング、見っけ！'],
        checked: ['にゃにゃっ！？', 'け、消しゴム！'],
        behind: ['ま、まだ、下描きだもん。', '先生、見ないでー！'],
        ahead: ['きょうは、筆がのってる！', '一番弟子の、実力さ！'],
      },
      lines: { mine: '続きだよ。きみの番！', foe: '続きだね。ぼくの番！', save: '先に、キングを助けなきゃ！', stuck: 'その駒は、いまは動けないよ。', undo: 'いいよ、描き直しだね！', slow: 'ゆっくりどうぞ。\nぼく、筆を洗ってる。' },
      warn: REMEMBER,
    },
    {
      id: 'firenze_cinzia', name: 'チンツィア', color: '#c98f3c', venue: 'negozio', seatY: 0, headY: 1.1,
      say: {
        start: ['お店番のあいだに、一局ね。'],
        capture: ['これは、うちの棚へ。', 'いただくわね。'],
        captured: ['まあ、お目が高い。', 'あら、それは売り物よ？'],
        check: ['チェックよ。きらりとね。'],
        checked: ['あらあら、まぶしいわ。'],
        behind: ['お勉強、させられてるわ。'],
        ahead: ['きょうは、よく売れるわね。'],
      },
      lines: { mine: '続きね。あなたの番よ。', foe: '続きね。わたしの番だわ。', save: '先に、キングを助けてあげて。', stuck: 'その駒は、いまは動けないわ。', undo: 'ええ、お取りかえしましょう。', slow: 'ごゆっくり。お店は、\nまだ閉めないから。' },
      warn: REMEMBER,
    },
  ],
  games: { firenze_pennello: { profile: 'tito' }, firenze_cinzia: { profile: 'adriano' } },

  lift: { area: 'colle', x: 60, z: -13.4 },
  life: {
    ball: [-7.4, 1.9],
    flocks: [[-9.6, 2.0], [30.0, 1.4], [54.6, -13.6]],
    sounds: [
      { name: 'amb_river', level: 0.24, at: [6, -8], near: 8, far: 22, light: 'day' },
      { name: 'crowd_loop_small', level: 0.14, at: [28, -5], near: 3, far: 13, light: 'day' },
      { name: 'amb_wind', level: 0.3, at: [60, -14], near: 9, far: 20, light: 'sunset' },
      { name: 'firenze_campane', level: 0.4, at: [60, -26], near: 10, far: 26, light: 'sunset' },
    ],
  },
  parts: (j) => {
    trip = j;
    const q = new Quadri(j);
    return {
      update: () => q.update(),
      dispose: () => {
        q.dispose();
        if (trip === j) trip = null;
      },
    };
  },
};
