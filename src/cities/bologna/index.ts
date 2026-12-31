// 第4章 ボローニャ。柱の回廊で、声だけの犬にパンをゆずる → 食べ物の市場 → 夕方の二本の塔の下で一局。
// ゆずると、もっと良い物が返ってくる（フォカッチャ → チーズ → パスタの包み → 食卓のまん中の席）。
// 町割りは tools/world/cities/bologna、調べたことの出典は docs/cities/bologna.md。
import { COATS } from '../../characters/coat';
import { REMEMBER } from '../../data/foes';
import { shot } from '../../world/camera';
import type { Journey } from '../journey';
import type { CityDef, P3 } from '../types';
import { BOLOGNA_SKETCH } from './sketch';
import { stairs } from './stairs';
import { echo, swing, swingDoor } from './things';
import { whisperGame } from './whisper';
import './style.css';

let trip: Journey | null = null;
/** とびらの遠くから、低い声がひびく */
const rumble = (gain = 0.3) => (): void => trip?.app.audio.sfx('woof_daniele', { rate: 0.72, gain });
const given = (name = 'paper') => (): void => trip?.app.audio.sfx(name);

const LOFT: P3 = { area: 'cima', x: 47.9, z: -121.4, yaw: Math.PI }, DOOR: P3 = { area: 'torri', x: 51.9, z: -6.3, yaw: 0 };

const listen = async (j: Journey): Promise<boolean> => {
  let ok = false;
  const again = j.has('voce'), y = j.app.stage.rise(-4.5, -17);
  await j.walking.engage(null, async () => {
    if (again) {
      j.app.stage.rig.to((tall) => (tall ? shot(-1.9, y + 1.7, -13.2, -4.4, y + 0.75, -17.4, 46) : shot(-0.6, y + 1.7, -12.8, -3.4, y + 0.9, -17.4, 40)), 0.8);
      await j.app.converse([
        { who: 'frank', face: 'thinking', text: 'だれか、向こうのすみで\nないしょ話をしてる……。' },
        { text: '「モルタはな、ほんとうは\nハムより、チーズが好きなんだ」' },
        { text: '「高い塔は、かたむいた塔を\nずっと心配しているんだって」' },
        { text: '「大きな声の犬が、朝、\n駅でフランクを待っていたよ」' },
        { who: 'frank', face: 'win', text: 'わあ……。\nぜんぶ、聞こえちゃった！' },
      ]);
      ok = true;
      return;
    }
    j.app.stage.rig.to((tall) => (tall ? shot(-2.2, y + 1.6, -13.4, -4.4, y - 0.35, -17.4, 50) : shot(-0.8, y + 1.6, -13, -2.8, y + 0.8, -17.4, 42)), 0.8);
    await j.app.converse([{ who: 'frank', face: 'thinking', text: '柱から、声がする……？\n耳を当ててみよう。' }]);
    if (!(await whisperGame(j))) return;
    await j.app.converse([
      { text: '「……腹が、へった……。\n……パンの、いいにおいだ……」', act: rumble() },
      { who: 'frank', face: 'in-check', text: 'わっ、大きな声！\nでも、だれもいないよ？' },
      { who: 'frank', face: 'smile', text: 'ぼくのフォカッチャでよければ、\nここに置いておくね。' },
      { text: '「なにっ、くれるのか！？\nおれは、マルコ。恩に着る！」', act: rumble(0.42) },
      { text: '「礼に、いいことを教えよう。\nまん中の盤を、見てみな」' },
    ]);
    ok = true;
  });
  if (ok && again) j.walking.found('bologna_voltone');
  return ok && !again;
};

const window_ = async (j: Journey): Promise<boolean> => {
  await j.walking.engage(null, async () => {
    const y = j.app.stage.rise(8.5, -3);
    j.app.stage.rig.to((tall) => (tall ? shot(8.5, y + 2.05, -0.9, 8.5, y + 0.95, -5.5, 46) : shot(8.5, y + 1.95, -1.5, 8.5, y + 1.0, -5.5, 40)), 0.9);
    await j.app.converse([{ who: 'frank', face: 'thinking', text: 'かべに、小さな戸がある。\nあけても、いいのかな……。' }]);
    swing(1);
    j.app.audio.sfx('ui_open');
    j.app.stage.rig.to((tall) => (tall ? shot(8.5, y + 1.95, -2.3, 8.5, y + 0.75, -6, 52) : shot(8.5, y + 1.85, -2.5, 8.5, y + 0.95, -6, 46)), 1.5);
    await j.app.converse([
      { who: 'frank', face: 'win', text: 'わあ、川だ！\n町の中に、水がかくれてた！' },
      { who: 'frank', face: 'smile', text: '小さな窓の向こうだけ、\nちがう町みたい。' },
    ]);
  });
  swing(0);
  return true;
};

/** 丘の窓から、街を見おろす。ふだんのカメラは窓の上から見るので、塔が見える低さまで下ろす */
const gaze = async (j: Journey): Promise<boolean> => {
  await j.walking.engage(null, async () => {
    const y = j.app.stage.rise(-0.5, -16.9);
    j.app.stage.rig.to((tall) => (tall ? shot(-0.95, y + 1.6, -15.0, -0.5, y + 1.95, -18.5, 58) : shot(-0.8, y + 1.6, -14.8, -0.45, y + 2.0, -18.5, 46)), 1.1);
    await j.app.converse([
      { who: 'frank', face: 'win', text: 'まっ赤な屋根が、いっぱい！\nあっ、高い塔が見える！' },
      { who: 'frank', face: 'smile', text: '丘の上の、まるい屋根まで、\n回廊が、ずっと登ってるんだ。' },
    ]);
  });
  return false;
};

const climb = async (j: Journey): Promise<boolean> => {
  if (!j.has('torre')) {
    await j.walking.speak([
      { who: 'frank', face: 'thinking', text: '首がいたくなるほど、高い塔。\nでも、とびらは閉まってる。' },
      { who: 'frank', face: 'check', text: '前の盤に、紙がある。\n門の開け方かな？' },
    ]);
    return false;
  }
  await stairs(j, true, () => j.moveTo(LOFT));
  await j.walking.speak([{ who: 'frank', face: 'in-check', text: 'はあ、はあ……。\n階だん、長かったあ！' }, { who: 'frank', face: 'win', text: '着いた！ 塔の、てっぺんだ！' }]);
  return false;
};

const YOURS = { who: 'marco', face: 'smile', text: '市場と塔の盤、それにモルタ。\nぜんぶすんだら、おれと一局だ！' } as const;
const AHEAD = { who: 'marco', face: 'win', text: '塔の下に、食卓を用意する！\n腹をすかせて、来い！' } as const;

export const city: CityDef = {
  id: 'bologna',
  friend: 'marco',
  areas: {
    portici: { name: ['柱の回廊', 'I Portici'], bgm: 'bologna_walk' },
    mercato: { name: ['食べ物の市場', 'Quadrilatero'], bgm: 'bologna_walk' },
    torri: { name: ['二本の塔', 'Le Due Torri'], bgm: 'bologna_walk' },
    cima: { name: ['塔のてっぺん', 'In Cima'], bgm: 'bologna_walk' },
  },
  map: BOLOGNA_SKETCH,
  audio: true,
  arrive: { area: 'portici', x: -17.4, z: -0.4, yaw: 1.5 },
  station: { area: 'portici', at: 'stazione', r: 1.7, h: 1.9 },
  stand: [
    { area: 'portici', x: -16, z: -31, yaw: 0 },
    { after: 'voltone', area: 'portici', x: -11.4, z: -1.5, yaw: -0.5 },
    { after: 'ball', area: 'torri', x: 56.9, z: -0.9, yaw: -0.6 },
  ],

  opening: ['列車は、長靴のつけ根へ。', '赤い屋根と、どこまでも続く柱。', 'だれかのおなかが、鳴っている。'],
  hello: [
    { who: 'frank', face: 'win', text: 'おいしいにおいの町だ！\n駅で、フォカッチャも買ったし。' },
    { text: '「……へった……」', act: rumble(0.2) },
    { who: 'frank', face: 'in-check', text: 'い、いまの、なに？\n石だんの、上のほうから……。' },
  ],
  idle: { who: 'marco', face: 'win', text: 'おう、フランク！\n腹は、へってないか？' },
  early: [
    { who: 'marco', face: 'win', text: 'がはは！ 気が早いな！\nだが、前菜がまだだぞ。' },
    { who: 'marco', face: 'smile', text: '盤をぜんぶ解いて、モルタに\n勝ってこい。席は取っておく！' },
  ],
  chats: [
    [
      { who: 'marco', face: 'thinking', text: 'おまえの兄か。\n借りは返す男だ。' },
      { who: 'marco', face: 'smile', text: 'だが、あいつに本気を\n借りたことは、まだねえ。' },
      { who: 'frank', face: 'thinking', text: '兄ちゃんの、本気……？' },
    ],
    [
      { who: 'marco', face: 'check', text: 'きょうは、大きな試合の日だ。\n負けたら、そこで終わりのな。' },
      { who: 'marco', face: 'win', text: 'だから市場は、朝から大さわぎ！\nこういう日は、よく食うに限る！' },
    ],
    [
      { who: 'marco', face: 'smile', text: '先に、さし出す。\nあとで、大きくなって返ってくる。' },
      { who: 'marco', face: 'check', text: '食い物も、駒も、おなじだ。\nけちな手は、腹がへるぞ！' },
    ],
    [
      { who: 'frank', face: 'smile', text: 'マルコって、大きいねえ。\nなにを食べたら、そうなるの？' },
      { who: 'marco', face: 'win', text: 'ぜんぶだ！ がはは！' },
    ],
  ],

  tasks: [
    { id: 'voce', kind: 'play', goal: '声のするほうへ', area: 'portici', at: 'angolo', r: 1.7, h: 1.9, label: '耳をすます', icon: 'search', run: listen },
    {
      id: 'voltone', kind: 'puzzle', goal: '丸天井の盤を見よう', needs: ['voce'], venue: 'voltone', puzzle: 'bologna-1',
      before: [
        { who: 'frank', face: 'win', text: 'あっ、兄ちゃんの字！\n「大きなおくりもの」だって。' },
        { who: 'frank', face: 'thinking', text: 'いちばん強い駒を、\nあげちゃうの……？' },
      ],
      after: [
        { who: 'frank', face: 'win', text: 'あげたら、もっと\nいいものが返ってきた！' },
        { text: '「がはは！ そのとおりだ！\nふり向いてみな、フランク！」', act: rumble(0.4) },
        { who: 'frank', face: 'in-check', text: 'フォカッチャを置いた所に、\nでっかいチーズがある！', act: given() },
        { text: '「さっきの礼だ！\n下の回廊で、待ってるぞ！」' },
      ],
    },
    {
      id: 'ball', kind: 'lift', goal: '回廊でボールを蹴ろう', needs: ['voltone'],
      before: [
        { who: 'marco', face: 'win', text: 'おう！ おれが、マルコだ！\nあのパンは、うまかったぞ！' },
        { who: 'frank', face: 'in-check', text: 'わあ……声とおなじくらい、\n体も大きい！' },
        { who: 'marco', face: 'check', text: '食ったら、動く！\n屋根が低いから、球も低くだ！' },
      ],
      ask: { who: 'marco', face: 'smile', text: '足もとを、よく見ろよ。\nいいか、いくぞ！' },
      after: {
        win: [
          { who: 'marco', face: 'win', text: 'がはは！ まいった！\nうまいのは、パンだけじゃねえな！' },
          YOURS, AHEAD,
        ],
        loss: [
          { who: 'marco', face: 'win', text: 'いい足だ！ 屋根が\nこわれるかと思ったぞ！' },
          YOURS, AHEAD,
        ],
        skip: [{ who: 'marco', face: 'smile', text: 'いいさ。腹ごなしは、\nいつでもつきあうぞ。' }, YOURS, AHEAD],
      },
    },
    {
      id: 'salumi', kind: 'puzzle', goal: '市場の盤を見よう', needs: ['voltone'], venue: 'salumi', puzzle: 'bologna-2',
      before: [
        { who: 'bologna_tigella', face: 'in-check', text: 'たいへん、たいへん！\nチーズを、配り忘れちゃった！' },
        { who: 'frank', face: 'smile', text: 'ぼくの、使って！\nでっかいのが、ひとつあるよ。' },
        { who: 'bologna_tigella', face: 'win', text: 'いいの！？ たすかるーっ！\nこの盤、見てていいからね！' },
      ],
      after: [
        { who: 'frank', face: 'check', text: 'さし出した駒で、\n相手の道がふさがった！' },
        { who: 'bologna_tigella', face: 'win', text: 'おまたせ！ チーズのお礼に、\n手作りパスタを、ひと包み！', act: given() },
        { who: 'frank', face: 'win', text: 'また、大きくなって\n返ってきた！' },
      ],
    },
    {
      id: 'cat', kind: 'cat', goal: '市場のねこと一局', needs: ['voltone'], cat: 'bologna_morta',
      before: [
        { who: 'bologna_morta', face: 'smile', text: '……ハム屋の番をしておる。\nわしは、モルタ。' },
        { who: 'bologna_morta', face: 'thinking', text: '動くと、腹がへる。\n指すのは……まあ、よかろう。' },
      ],
      after: {
        win: [
          { who: 'bologna_morta', face: 'in-check', text: 'むう……。\nひと切れも、のこらなんだ。' },
          { who: 'bologna_morta', face: 'smile', text: 'うまい一局だった。\nほれ、足あとをやろう。' },
        ],
        loss: [
          { who: 'bologna_morta', face: 'win', text: 'ごちそうさま、だ。' },
          { who: 'bologna_morta', face: 'smile', text: 'おかわりか？\n……よし、もう一局。' },
        ],
        draw: [{ who: 'bologna_morta', face: 'thinking', text: '半分こ、か。\nもう一局、どうだ。' }],
        give: [
          { who: 'bologna_morta', face: 'thinking', text: '三度も、食いついてきたな。\nその根気、気に入った。' },
          { who: 'bologna_morta', face: 'smile', text: '足あとを、持っていけ。\n……わしは、ひるねだ。' },
        ],
      },
    },
    {
      id: 'torre', kind: 'puzzle', goal: '塔の下の盤を見よう', needs: ['ball'], venue: 'torre', puzzle: 'bologna-3',
      before: [
        { who: 'frank', face: 'in-check', text: 'た、高い……！ それに、\nとなりの塔、かたむいてる！' },
        { who: 'frank', face: 'check', text: '書き置きの名前は、\n「門をこじあける」だ。' },
      ],
      after: [
        { who: 'frank', face: 'win', text: 'ひとつさし出したら、\n門がバーンって開いた！', act: given('gate_open') },
        { who: 'frank', face: 'in-check', text: '……あれ？ 塔のとびらも、\nほんとに開いてる！' },
      ],
    },
    {
      id: 'duel', kind: 'match', goal: '塔の下で一局', needs: ['torre', 'salumi', 'cat'],
      before: [
        { who: 'marco', face: 'win', text: '来たな！ いいにおいだ。\nその包みは、パスタか！' },
        { who: 'frank', face: 'smile', text: 'うん。食卓のみんなで、\nどうぞ！', act: given() },
        { who: 'marco', face: 'win', text: 'がはは！ なら、おまえの席は\nここだ。食卓の、まん中！' },
        { who: 'marco', face: 'check', text: '料理ができるまで、一局だ。\nおれは、駒を惜しまんぞ！' },
        { who: 'frank', face: 'check', text: 'もらう前に、そのあとまで\nよーく見るもんね！' },
      ],
      after: {
        win: [
          { who: 'marco', face: 'in-check', text: 'なんと……！\nぜんぶ、食われちまった！' },
          { who: 'marco', face: 'win', text: '見事だ、フランク！\nさあ、みんなで食おう！' },
        ],
        loss: [
          { who: 'marco', face: 'win', text: 'がはは！ おくりものは、\nうまかったか？' },
          { who: 'marco', face: 'smile', text: '取るまえに、あとの一手を見ろ。\nおかわり、あるぞ！' },
        ],
        draw: [{ who: 'marco', face: 'thinking', text: '引き分け！ 皿は、からっぽ。\nだが腹は、まだいけるな？' }],
        give: [
          { who: 'marco', face: 'thinking', text: '三局も、残さず食ったか。\nたいした腹だ。' },
          { who: 'marco', face: 'win', text: '気に入った！ おまえはもう、\nうちの食卓の家族だ！' },
        ],
      },
    },
  ],
  farewell: {
    before: [
      { who: 'marco', face: 'smile', text: 'ふう、食った食った。\nフランク、いい食べっぷりだ。' },
      { who: 'marco', face: 'check', text: 'つぎは、水の町だな。\n小さくて、すばしこいのがいるぞ。' },
      { who: 'marco', face: 'win', text: 'パンひとつの、借りを返そう。\nこいつを、持っていけ！' },
    ],
    after: [
      { who: 'frank', face: 'win', text: '深い赤の、ビショップだ！\nマルコ、ありがとう！' },
      { who: 'marco', face: 'smile', text: '駅は、回廊のはしだ。\n腹がへったら、いつでも来い！' },
    ],
  },

  places: [
    { id: 'cartello', area: 'portici', at: 'cartello', r: 1.9, h: 2.0, label: '読む', icon: 'search', find: 'bologna_portici', say: [
      { who: 'frank', face: 'thinking', text: 'どこまで歩いても、柱、柱！\nぜんぶつなぐと、六十二キロ？' },
      { who: 'frank', face: 'win', text: '雨の日でも、ぬれずに\nおさんぽできるね！' },
    ] },
    { id: 'pane', area: 'portici', at: 'forno', r: 1.7, h: 1.7, label: 'のぞく', icon: 'search', quiet: true, say: [
      { who: 'frank', face: 'smile', text: '焼きたてのパンだ。\nもうひとつ、買っちゃおうかな。' },
    ] },
    { id: 'veduta', area: 'portici', at: 'veduta', r: 1.7, h: 1.9, label: 'ながめる', icon: 'eye', quiet: true, say: [], run: gaze },
    { id: 'finestrella', area: 'mercato', at: 'finestrella', r: 1.7, h: 2.2, label: 'あける', icon: 'hand', find: 'bologna_finestrella', say: [], run: window_ },
    { id: 'mortadella', area: 'mercato', at: 'mortadella', r: 1.8, h: 1.7, label: 'のぞく', icon: 'search', find: 'bologna_mortadella', say: [
      { who: 'frank', face: 'in-check', text: 'まるたみたいに、\nでっかいハムだ！' },
      { who: 'frank', face: 'smile', text: 'ピンクに、白い水玉。\nふわっと、いいにおい！' },
    ] },
    { id: 'formaggi', area: 'mercato', at: 'formaggi', r: 1.8, h: 1.7, label: 'のぞく', icon: 'search', quiet: true, say: [
      { who: 'frank', face: 'thinking', text: 'ぼくがもらったのも、\nこのチーズかな。' },
      { who: 'frank', face: 'win', text: 'ぼくより、重そう！' },
    ] },
    { id: 'tortellini', area: 'mercato', at: 'tortellini', r: 1.8, h: 1.7, label: 'のぞく', icon: 'search', find: 'bologna_tortellini', say: [
      { who: 'frank', face: 'thinking', text: 'ちっちゃな指輪みたいな、\nパスタがいっぱい。' },
      { who: 'frank', face: 'win', text: '中に、おにくが\nかくれてるんだって！' },
    ] },
    { id: 'ragu', area: 'mercato', at: 'ragu', r: 2.0, h: 2.0, label: 'のぞく', icon: 'search', find: 'bologna_ragu', say: [
      { who: 'frank', face: 'win', text: 'おなべが、ことこと。\n朝から、ずっと煮てるみたい。' },
      { who: 'frank', face: 'smile', text: '平たいパスタに、\nよーくからめるんだって！' },
    ] },
    { id: 'nettuno', area: 'torri', at: 'nettuno', r: 1.8, h: 2.4, label: '見上げる', icon: 'eye', find: 'bologna_nettuno', say: [
      { who: 'frank', face: 'win', text: '海の神さまの、犬だ！\n大きなフォークを持ってる！' },
      { who: 'frank', face: 'thinking', text: '……フォークじゃなくて、\nやり、なんだって。' },
    ] },
    { id: 'garisenda', area: 'torri', at: 'garisenda', r: 1.9, h: 2.0, label: '見上げる', icon: 'eye', find: 'bologna_torri', say: [
      { who: 'frank', face: 'in-check', text: 'ぼくがかたむいてるの？\n塔がかたむいてるの？' },
      { who: 'frank', face: 'smile', text: '九百年も、このかっこうで\nがんばってるんだって！' },
    ] },
    { id: 'porta_torre', area: 'torri', at: 'porta_torre', r: 2.4, h: 2.1, label: 'のぼる', icon: 'eye', say: [], run: climb },
    { id: 'lasagne', area: 'torri', at: 'tavolata', r: 1.8, h: 1.7, label: 'のぞく', icon: 'search', find: 'bologna_lasagne', say: [
      { who: 'frank', face: 'thinking', text: 'みどり色のパスタが、\n何枚もかさなってる。' },
      { who: 'frank', face: 'win', text: 'ほうれん草を、\n練りこんであるんだって！' },
    ] },
    { id: 'vista', area: 'cima', at: 'vista', r: 1.6, h: 1.9, label: 'ながめる', icon: 'eye', say: [
      { who: 'frank', face: 'win', text: 'うわあ……。\n町じゅうが、夕日の色だ！' },
      { who: 'frank', face: 'smile', text: 'マルコの食卓も、\nあんなに小さく見えるよ。' },
    ] },
    { id: 'scala', area: 'cima', at: 'scala', r: 1.6, h: 2.0, label: 'おりる', icon: 'hand', say: [], run: async (j) => {
      await stairs(j, false, () => j.moveTo(DOOR));
      return false;
    } },
  ],
  finds: [
    { id: 'bologna_ragu', kind: 'gourmet', name: 'タリアテッレのラグー', hint: '市場の、おなべの窓。', text: 'おにくを、ことこと煮こんだソース。平たいパスタに合わせる。\nゆでたパスタの幅は8ミリと、1972年に届け出てある。' },
    { id: 'bologna_tortellini', kind: 'gourmet', name: 'トルテッリーニ', hint: '市場の、粉をふった台。', text: 'おにくを包んだ、指輪の形の小さなパスタ。\n女神のおへそをまねた形だ、という言い伝えがある。' },
    { id: 'bologna_mortadella', kind: 'gourmet', name: 'モルタデッラ', hint: '市場の、ハムの店。', text: 'なめらかにすったぶたにくに、白い脂の角切りをまぜて、\nゆっくり火を通した、大きなソーセージ。' },
    { id: 'bologna_lasagne', kind: 'gourmet', name: '緑のラザニア', hint: '塔の広場の、大きな食卓。', text: 'ほうれん草を練りこんだ生地と、ラグーと、白いソースを、\n何枚もかさねて焼く。' },
    { id: 'bologna_torri', kind: 'story', name: '二本の塔', hint: '夕方の広場の、塔の足もと。', text: '高いアジネッリの塔は、約97メートル。\nかたむいたガリゼンダの塔は、14世紀に低くされて、約48メートル。' },
    { id: 'bologna_portici', kind: 'story', name: '柱の回廊', hint: '回廊の、柱のそばの立て札。', text: '町じゅうの回廊をつなぐと、約62キロ。2021年に世界遺産になった。\n丘の聖堂へ登る回廊のアーチは、666あるといわれる。' },
    { id: 'bologna_nettuno', kind: 'story', name: 'ネプチューンの噴水', hint: '夕方の広場の、水の音のする所。', text: '1566年ごろにできた、海の神の噴水。銅像を作ったのは、\nジャンボローニャ。町の人は「巨人」とよぶ。' },
    { id: 'bologna_finestrella', kind: 'story', name: '運河が見える小窓', hint: '橋の上の、小さな赤い戸。', text: 'ピエッラ通りのかべにある、小さな窓。\nあけると、家のあいだを流れる運河が見える。' },
    { id: 'bologna_voltone', kind: 'play', name: 'ささやきの丸天井', hint: '声を聞いた柱へ、もう一度。', text: '柱のすみで小さく話すと、向かいのすみに声がとどく。\nないしょ話を、3つ聞いた。' },
  ],
  radio: {
    area: 'portici',
    at: [-15.0, -3.95],
    voice: [
      ['——ひとり少ないまま、守りきって、\nもう、終わりの笛の ほんの少し前……。'],
      ['——球の前に、ひとり。……入ったあ！\nフランチェスコ！ フランチェスコです！', 'goal'],
    ],
    frank: { who: 'frank', face: 'in-check', text: 'あっ！\nぼくと同じ名前の選手だ！' },
    hint: '柱の回廊の、窓の下。',
  },

  cats: [
    {
      id: 'bologna_morta', base: 'adriano', coat: COATS.cream, voice: 0.84, venue: 'banco',
      hello: { who: 'bologna_morta', face: 'smile', text: '……うむ。\nハムなら、わしが見張っておる。' },
      chats: [
        [
          { who: 'bologna_morta', face: 'thinking', text: '見張りは、いそがしい。\n一日じゅう、動けんからな。' },
          { who: 'frank', face: 'smile', text: '……動かないだけじゃ、\nないの？' },
        ],
        [
          { who: 'bologna_morta', face: 'smile', text: 'ただの駒が、落ちておるとな。\nまず、うしろを見るのだ。' },
          { who: 'bologna_morta', face: 'thinking', text: 'マルコの落とし物は、\nたいてい、高くつくぞ。' },
        ],
      ],
    },
    {
      id: 'bologna_tigella', base: 'tito', coat: COATS.brown, voice: 1.2, venue: 'salumi',
      hello: { who: 'bologna_tigella', face: 'win', text: 'はいっ、お使いのティジェ！\nきょうも、走ってるよ！' },
      chats: [
        [
          { who: 'bologna_tigella', face: 'smile', text: 'ティジェって名前は、\n丸くてひらたいパンのことさ。' },
          { who: 'bologna_tigella', face: 'win', text: 'ころころ転がるから、\n足が速いってわけ！' },
        ],
        [
          { who: 'bologna_tigella', face: 'thinking', text: 'マルコの家の食卓は、\n席が、いつもひとつ空いてるんだ。' },
          { who: 'bologna_tigella', face: 'smile', text: '「だれか来たら、こまるだろ」\nだってさ！' },
        ],
      ],
    },
  ],
  foes: [
    {
      id: 'marco', name: 'マルコ', color: '#a32f2e', venue: 'tavolone', bgm: 'bologna_duel', seatY: 0.2, headY: 1.25,
      say: {
        start: ['さあ、めしの前の一局だ！', 'えんりょは、いらんぞ！'],
        capture: ['いただくぞ！', 'うまい！'],
        captured: ['いいぞ、持っていけ！', 'それは、おくりものだ！', 'がはは！ 食ったな！'],
        check: ['チェックだ！ 腹に、ひびくぞ！', 'そら、門をたたくぞ！'],
        checked: ['ぬおっ！？', 'おれの城に、入ってきたか！'],
        behind: ['ふむ……皿が、軽くなったな。', 'まだだ。いまから、うまくなる！'],
        ahead: ['いい煮え具合だ！', '腹が鳴るほど、楽しいな！'],
      },
      lines: { mine: '続きだ。おまえの番だぞ！', foe: '続きだ。おれの番だな！', save: '先に、キングを助けてやれ！', stuck: 'その駒は、いまは動けんぞ。', undo: 'いいとも！ 皿を、もどそう。', slow: 'ゆっくり、味わって考えろ。\n料理は、にげん。' },
      warn: REMEMBER,
    },
    {
      id: 'bologna_morta', name: 'モルタ', color: '#c98f52', venue: 'banco', seatY: 0, headY: 1.1,
      say: {
        start: ['……いただきます。'],
        capture: ['もぐ。', 'ひと切れ、もらうぞ。'],
        captured: ['む、つまみ食いか。', '……よい舌をしておる。'],
        check: ['チェック。……ふう。'],
        checked: ['むう。動かねばならんか。'],
        behind: ['腹が、へってきたな。'],
        ahead: ['よい、昼めしだ。'],
      },
      lines: { mine: '続きだな。そなたの番だ。', foe: '続きだな。わしの番か。', save: '先に、キングを助けてやれ。', stuck: 'その駒は、動けんようだ。', undo: 'かまわん。皿を、もどそう。', slow: '……ゆっくりでよい。\nわしも、ねむい。' },
      warn: REMEMBER,
    },
    {
      id: 'bologna_tigella', name: 'ティジェ', color: '#7d5636', venue: 'salumi', seatY: 0.5, headY: 0.98,
      say: {
        start: ['よーい、ドン！'],
        capture: ['お届け、完了！', 'いただきっ！'],
        captured: ['わっ、落とし物！', '待って待って！'],
        check: ['チェック、急ぎの用だよ！'],
        checked: ['ひゃっ、行き止まり！'],
        behind: ['道に、まよったかも……。'],
        ahead: ['きょうは、足が軽い！'],
      },
      lines: { mine: '続きだよ。きみの番！', foe: '続きだね。ぼくの番！', save: '先に、キングを助けて！', stuck: 'その駒は、通行止めだよ。', undo: 'いいよ、来た道をもどろう！', slow: 'ゆっくりでいいよ。\nぼく、足ぶみしてるから。' },
      warn: REMEMBER,
    },
  ],
  games: { bologna_morta: { profile: 'adriano' }, bologna_tigella: { profile: 'tito' } },

  lift: { area: 'portici', x: -13, z: -0.6, tick: (_dt, ball) => echo(ball) },
  life: {
    ball: [-9.2, 0.8],
    flocks: [[1.4, -0.4], [22.5, 0.6], [54.2, 0.8]],
    sounds: [
      { name: 'amb_square', level: 0.3, at: [23, -4], near: 5, far: 22, light: 'day' },
      { name: 'crowd_loop_small', level: 0.22, at: [23.5, -5], near: 3, far: 15, light: 'day' },
      { name: 'amb_river', level: 0.3, at: [8.5, 4], near: 4, far: 13, light: 'day' },
      { name: 'amb_river', level: 0.32, at: [44.75, -6.3], near: 2.5, far: 11, light: 'sunset' },
    ],
  },
  parts: (j) => {
    trip = j;
    const door = swingDoor(j);
    return { update: (dt) => door(dt), dispose: () => { if (trip === j) trip = null; } };
  },
};
