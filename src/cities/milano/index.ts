// 第7章 ミラノ。人影のないアーケード → 運河 → 決勝の夜の広場 → 大聖堂の屋上 → 絵の前の一局 → 旅のおわり。
// 町割りは tools/world/cities/milano、調べたことの出典は docs/cities/milano.md。
import { COATS } from '../../characters/coat';
import { REMEMBER } from '../../data/foes';
import type { CityDef, P3 } from '../types';
import type { Journey } from '../journey';
import { carta } from './carte';
import { LIGHTS } from '../../world/lights';
import { finale } from './fine';
import { FUOCO, Notte, notte } from './notte';
import { vai } from './passaggi';
import { PEZZI, PITTURA, QUADRO, prologo } from './prologo';
import { MILANO_SKETCH } from './sketch';
import './style.css';

const TETTO: P3 = { area: 'tetto', x: 78.4, z: -113.6, yaw: Math.PI - 0.1 };
const SCALA: P3 = { area: 'duomo', x: 94.4, z: -8.2, yaw: -0.5 };
const SAGRATO: P3 = { area: 'duomo', x: 82, z: -12.2, yaw: Math.PI };
const PORTONE: P3 = { area: 'navata', x: 120, z: -113.6, yaw: Math.PI };

/** 階段の口。屋上へは、とびらの絵の裏で移る。用事は、てっぺんの小窓をのぞいたときにすむ */
const sali = async (j: Journey): Promise<boolean> => {
  if (!j.has('tetto') && !j.trip.flags.salito) {
    j.trip.flags.salito = 1;
    await j.walking.speak([
      { who: 'gianluigi', face: 'smile', text: '……通っていい。\n足もとに、気をつけろ。' },
      { who: 'frank', face: 'check', text: 'うん！ てっぺんに、\nいるのかな。' },
    ]);
  }
  await vai(j, 'su', TETTO);
  return false;
};
/** てっぺんの、床の小窓。中のろうそくの明かりが見える */
const finestrella = async (j: Journey): Promise<boolean> => {
  if (j.has('tetto')) {
    await j.walking.speak([{ who: 'frank', face: 'thinking', text: '小窓の下で、\nろうそくが、ゆれてる。' }]);
    return false;
  }
  await j.walking.speak([
    { who: 'frank', face: 'thinking', text: 'てっぺんまで来たのに、\nだれも、いない……。' },
    { who: 'frank', face: 'thinking', text: 'あれ？ 足もとの小窓から、\n明かりが、もれてる。' },
    { who: 'frank', face: 'in-check', text: 'ろうそくだ。長いテーブルに、\n……白と黒の、長い毛。' },
    { who: 'frank', face: 'check', text: '……下だ！' },
  ]);
  await vai(j, 'giu', SAGRATO);
  await j.finish(j.city.tasks.find((t) => t.id === 'tetto')!);
  return false;
};
/** 大きなとびら。すんだあとは、出入りだけ */
const entra = async (j: Journey): Promise<boolean> => {
  const first = !j.has('cena');
  if (first) await j.walking.speak([
    { who: 'frank', face: 'thinking', text: '大きな、とびらだ。\nちょっとだけ、開いてる。' },
    { who: 'frank', face: 'check', text: '……うん。行こう。' },
  ]);
  await vai(j, 'dentro', PORTONE, () => notte?.quadro() ?? Promise.resolve());
  return first;
};
/** 絵のすぐ前まで行って、左はしから右はしまで見ていく。それから食卓へ寄って、おわりに、ぜんぶ */
const guarda = async (j: Journey): Promise<boolean> => {
  const { rig } = j.app.stage, { calm } = j.app.save.data.settings;
  await j.walking.speak([
    { who: 'frank', face: 'thinking', text: '犬とねこが、13びき。\n立ったり、手をひろげたり。', act: () => rig.to(PITTURA(calm ? 0 : 9), 0) },
    { who: 'frank', face: 'win', text: 'あっ。お皿のあいだに、\nチェスの駒が、まざってる！', act: () => rig.to(PEZZI, calm ? 0 : 1.8) },
    { who: 'frank', face: 'smile', text: 'そっくりな絵の本物は、\nべつの建物の、食堂の壁だって。', act: () => rig.to(QUADRO, calm ? 0 : 3) },
  ]);
  return false;
};
/** 食卓での会話の構図 */
const tavola = (): void => notte?.tavola();
/** 床の牛の上で、くるりと3回 */
const gira = async (j: Journey): Promise<boolean> => {
  const { frank } = j.app.stage;
  await j.walking.speak([{ who: 'frank', face: 'smile', text: '牛さんの、モザイクだ！\n上で3回まわると、いいことが？' }]);
  j.walking.hold();
  const y = frank.yaw, t0 = performance.now(), sec = 1500;
  j.app.audio.sfx('hop');
  await new Promise<void>((ok) => {
    const spin = () => {
      const k = Math.min(1, (performance.now() - t0) / sec);
      frank.yaw = y + Math.PI * 6 * (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));
      if (k < 1) requestAnimationFrame(spin);
      else (frank.yaw = y), ok();
    };
    spin();
  });
  return true;
};
/** 窓のむこうの声の大きさ */
let voce = 0.4;
/** 窓のむこうの声を聞く。街じゅうが、同じ試合を見ている。耳をすますと近くなり、みんなが息を止めると、聞こえなくなる */
const finestre = async (j: Journey): Promise<boolean> => {
  await j.walking.speak([
    { who: 'frank', face: 'thinking', text: 'どの窓からも、\n同じ声がするよ。', act: () => (voce = 1) },
    { who: 'frank', face: 'in-check', text: 'あっ、しずかになった。\n……みんな、息を止めてる。', act: () => (voce = 0) },
  ]);
  voce = 0.4;
  return false;
};

export const city: CityDef = {
  id: 'milano',
  friend: 'andrea',
  areas: {
    galleria: { name: ['ガラス天井のアーケード', 'Galleria'], bgm: 'milano_walk' },
    navigli: { name: ['路面電車の通り', 'Navigli'], bgm: 'milano_walk' },
    duomo: { name: ['決勝の夜の広場', 'Piazza del Duomo'], bgm: 'milano_walk' },
    tetto: { name: ['大聖堂の屋上', 'Le Terrazze'], bgm: 'milano_walk' },
    // 曲なし。外の曲が、壁ごしにかすかに聞こえるだけ（下の life.sounds）
    navata: { name: ['大聖堂の中', 'La Navata'], bgm: null },
    alba: { name: ['大聖堂の屋上', 'Le Terrazze'], bgm: null },
  },
  map: MILANO_SKETCH,
  lights: {
    // 空のてっぺんは、遠景の絵の上のはしと同じ色（見あげたときに、つぎ目を出さない）
    sunset: { ...LIGHTS.sunset, top: '#7d73ba' },
    dusk: { ...LIGHTS.dusk, top: '#384a92' },
    night: { ...LIGHTS.night, top: '#15214b' },
    // ろうそくの明かり。盤と駒は、ローマの机と同じくらい明るく
    candele: { top: '#120d18', sky: '#a99cb2', ground: '#a5683a', hemi: 1.5, sun: '#ffc27a', power: 2.3, rim: '#ffcf8a', motes: '#ffd08a' },
    // 日がのぼる少し前から、青い空へ
    alba: { top: '#468ee3', sky: '#c3d6f6', ground: '#c79a86', hemi: 1.7, sun: '#ffd0a0', power: 2.2, rim: '#ffd9b0', motes: '#fff0d6' },
  },
  audio: true,
  duel: '最後の一局',
  arrive: { area: 'galleria', x: -18.6, z: -0.2, yaw: Math.PI / 2 },
  station: { area: 'galleria', at: [-20.4, -1.4], r: 1.6, h: 1.9 },
  stand: [
    { area: 'galleria', x: -8.2, z: -3.6, yaw: -0.7 },
    { after: 'ball', area: 'navigli', x: 35.2, z: -2.4, yaw: 0 },
    { after: 'cat', area: 'duomo', x: 86.4, z: -8.2, yaw: 0 },
    { after: 'gigi', area: 'navata', x: 120, z: -127.14, yaw: 0 },
  ],

  opening: ['夕方の、大きな街。', 'ガラスの屋根の下に、だれも、いない。', 'ボールのはねる音だけが、ひびいている。'],
  hello: [
    { who: 'frank', face: 'thinking', text: 'お店が、みんな閉まってる。\n決勝の日、なのに……？' },
    { who: 'frank', face: 'in-check', text: 'あっ、あそこに、だれかいる。\nすっごく、しずかな子だ。' },
    { who: 'andrea', face: 'thinking', text: '…………。' },
    { who: 'frank', face: 'smile', text: 'ねえ、きょうは決勝だよ！\nどきどき、しないの？' },
    { who: 'andrea', face: 'thinking', text: '……昼は、寝ていた。' },
  ],
  idle: { who: 'andrea', face: 'thinking', text: '……来ると、思っていた。', act: tavola },
  early: [
    { who: 'andrea', face: 'thinking', text: '……まだだ。\nみんなが、待っている。' },
    { who: 'andrea', face: 'check', text: '友だちの盤を6つ。\n電車のねこに、一局。' },
  ],
  chats: [
    [
      { who: 'frank', face: 'smile', text: 'さじで すくうみたいに、\nふわっと蹴ってみようかな。' },
      { who: 'andrea', face: 'thinking', text: '……やめておけ。' },
      { who: 'frank', face: 'thinking', text: 'ええー……。\nきれいだと、思うんだけど。' },
    ],
    [
      { who: 'frank', face: 'thinking', text: 'いつも、ぼくより先に\nいるね。どうして？' },
      { who: 'andrea', face: 'smile', text: '……きみの足あとは、\n読みやすい。' },
    ],
    [
      { who: 'andrea', face: 'thinking', text: '……急ぐと、見えない。\n止まると、見える。' },
      { who: 'frank', face: 'check', text: '止まる……。\nこう？ ……むずかしいや。' },
    ],
  ],

  tasks: [
    {
      id: 'ball', kind: 'lift', goal: '静かな犬と、ボールを',
      before: [
        { who: 'frank', face: 'smile', text: 'そのボール、いっしょに\nやってもいい？' },
        { who: 'andrea', face: 'thinking', text: '…………。' },
        { who: 'frank', face: 'win', text: 'あっ、ころがしてくれた！\nいい、ってことだよね。' },
      ],
      ask: { who: 'andrea', face: 'thinking', text: '……。' },
      after: {
        win: [
          { who: 'frank', face: 'win', text: 'やったあ！ 球が、\nぴたっと止まって見えたよ。' },
          { who: 'andrea', face: 'smile', text: '……アンドレア。\nわたしの、名前だ。' },
          { who: 'andrea', face: 'thinking', text: '橋のむこうで、友だちが\n待っている。……夜に、また。' },
        ],
        loss: [
          { who: 'frank', face: 'in-check', text: 'うわあ、負けたあ……。\n球が、空で止まったみたい。' },
          { who: 'andrea', face: 'smile', text: '……アンドレア。\nわたしの、名前だ。' },
          { who: 'andrea', face: 'thinking', text: '橋のむこうで、友だちが\n待っている。……夜に、また。' },
        ],
        skip: [
          { who: 'andrea', face: 'thinking', text: '……アンドレア。\nわたしの、名前だ。' },
          { who: 'andrea', face: 'thinking', text: '橋のむこうで、友だちが\n待っている。……夜に、また。' },
        ],
      },
    },
    {
      id: 'luca', kind: 'puzzle', goal: 'ルカの盤を見よう', needs: ['ball'], venue: 'stella', puzzle: 'milano-1',
      before: [
        { who: 'luca', face: 'win', text: 'フランクーっ！\n来てくれたんだね！' },
        { who: 'frank', face: 'win', text: 'ルカ！ バーリから、\n来たの！？' },
        { who: 'luca', face: 'smile', text: 'みんな来てるよ！ 決勝だもん。\nそれとね、この盤！' },
        { who: 'luca', face: 'check', text: '兄ちゃんの書き置き、\nぼくのことが書いてあるんだ！' },
      ],
      after: carta('milano-1', [{ who: 'luca', face: 'win', text: 'すごーい！ もうクイーンが、\nひとりで走ってない！' }]),
    },
    {
      id: 'fabio', kind: 'puzzle', goal: 'ファビオの盤を見よう', needs: ['ball'], venue: 'canale1', puzzle: 'milano-2',
      before: [
        { who: 'fabio', face: 'win', text: 'よう、ちっこいの！\nちゃんと、ここまで来たな。' },
        { who: 'frank', face: 'smile', text: 'ファビオ！ ファビオだって、\nちっこいよ！' },
        { who: 'fabio', face: 'smile', text: 'へっ。キャプテンはな、\n背の高さで決まらねえのさ。' },
      ],
      after: carta('milano-2', [{ who: 'fabio', face: 'win', text: '王さまを城に入れて、\nそのまま攻める。いい輪だ！' }]),
    },
    {
      id: 'ale', kind: 'puzzle', goal: 'アーレの盤を見よう', needs: ['ball'], venue: 'canale2', puzzle: 'milano-3',
      before: [
        { who: 'ale', face: 'smile', text: 'やあ、フランク。水に、\n窓の明かりがならんでる。' },
        { who: 'frank', face: 'win', text: 'アーレ！ きょうも、\n絵をかいてるの？' },
        { who: 'ale', face: 'smile', text: 'きょうは、出番を待つ気分さ。\nさあ、2つのナイトを見て。' },
      ],
      after: carta('milano-3', [{ who: 'ale', face: 'win', text: '……みごとな線だ。\n2つで、1つの絵になった。' }]),
    },
    {
      id: 'cat', kind: 'cat', goal: '電車のねこと一局', needs: ['ball'], cat: 'milano_tram',
      before: [
        { who: 'milano_tram', face: 'smile', text: 'ちんちん。……お客さん、\n今夜は、電車はお休みです。' },
        { who: 'milano_tram', face: 'thinking', text: '運転手も、車掌も、\nみんな画面の前でしてな。' },
        { who: 'milano_tram', face: 'check', text: 'ひまつぶしに、一局。\n発車、しますよ。' },
      ],
      after: {
        win: [
          { who: 'milano_tram', face: 'in-check', text: 'おっと、急ブレーキ。\n……終点で、ございます。' },
          { who: 'milano_tram', face: 'win', text: '足あとを、どうぞ。\nきっぷの、かわりにね。' },
        ],
        loss: [{ who: 'milano_tram', face: 'smile', text: '定刻どおり、ですな。\nつぎの便も、出ますよ。' }],
        draw: [{ who: 'milano_tram', face: 'thinking', text: '引き分け。……途中で、\n停車してしまいましたな。' }],
        give: [
          { who: 'milano_tram', face: 'smile', text: '三度も乗ってくださるとは。\nもう、お得意さまだ。' },
          { who: 'milano_tram', face: 'win', text: '足あとを、どうぞ。\nよい夜を、お客さん。' },
        ],
      },
    },
    {
      id: 'marco', kind: 'puzzle', goal: 'マルコの盤を見よう', needs: ['ball'], venue: 'schermo1', puzzle: 'milano-4',
      before: [
        { who: 'marco', face: 'thinking', text: 'しーっ。……いま、\nいちばん、いい所だ。' },
        { who: 'frank', face: 'in-check', text: 'マルコが、小声だ！\nはじめて聞いたよ。' },
        { who: 'marco', face: 'smile', text: 'がはは……っと。こういう夜は、\n腹もへらん。盤でも、どうだ。' },
      ],
      after: carta('milano-4', [{ who: 'marco', face: 'win', text: 'おう！ 大きく出して、\n大きくもらう。うまいっ！' }]),
    },
    {
      id: 'rino', kind: 'puzzle', goal: 'リーノの盤を見よう', needs: ['ball'], venue: 'schermo2', puzzle: 'milano-5',
      before: [
        { who: 'rino', face: 'in-check', text: 'だめだー！ じっとしてられない！\nもう、広場を8周したよ！' },
        { who: 'frank', face: 'smile', text: 'リーノは、\nやっぱりリーノだね。' },
        { who: 'rino', face: 'check', text: 'この盤、おれの追いかけっこ！\nいっしょに、走ってくれよ！' },
      ],
      after: carta('milano-5', [{ who: 'rino', face: 'win', text: 'つかまえたー！ へへん、\nちょっとだけ、落ちついた！' }]),
    },
    {
      id: 'gigi', kind: 'puzzle', goal: '番犬の盤を見よう', needs: ['marco', 'rino'], venue: 'schermo3', puzzle: 'milano-6',
      before: [
        { who: 'gianluigi', face: 'thinking', text: '……来たか。この階段は、\nわたしが守っている。' },
        { who: 'frank', face: 'win', text: 'ジャンルイジ！\nどこでも、門番なんだね。' },
        { who: 'gianluigi', face: 'check', text: '持ち場だ。\n……通りたければ、解いてみろ。' },
      ],
      after: carta('milano-6', [{ who: 'gianluigi', face: 'smile', text: 'キングも、歩いたな。\n……上へ、行くといい。' }], '大聖堂で、待つ。'),
    },
    { id: 'tetto', kind: 'play', goal: '大聖堂の屋上へ登ろう', needs: ['gigi'], area: 'duomo', at: 'scala', r: 2.4, h: 2.0, label: '登る', icon: 'next', run: sali },
    { id: 'cena', kind: 'play', goal: '大聖堂へ入ろう', needs: ['luca', 'fabio', 'ale', 'cat', 'tetto'], area: 'duomo', at: 'portale', r: 2.2, h: 2.4, label: '入る', icon: 'next', run: entra },
    {
      id: 'duel', kind: 'match', goal: '絵の前で、一局', needs: ['cena'], run: prologo,
      before: [{ who: 'andrea', face: 'check', text: '……始めよう。\n最後の一局だ。' }],
      after: {
        win: [{ who: 'andrea', face: 'smile', text: '……いい一局だった。', act: tavola }],
        loss: [
          { who: 'andrea', face: 'thinking', text: '……読んだとおりに、\nなってしまった。', act: tavola },
          { who: 'andrea', face: 'smile', text: 'もう一局。\n知らない手を、見せてほしい。' },
        ],
        draw: [{ who: 'andrea', face: 'thinking', text: '……引き分け。\nそれも、1つの答えだ。', act: tavola }],
        give: [
          { who: 'andrea', face: 'thinking', text: '三度も、わたしを\n考えさせた。', act: tavola },
          { who: 'andrea', face: 'smile', text: '……こんな夜は、\nはじめてだ。' },
        ],
      },
    },
  ],
  farewell: { before: [{ who: 'andrea', face: 'smile', text: '……いい一局だった。' }], after: [{ who: 'andrea', face: 'smile', text: '……また、指そう。' }] },
  finale,

  places: [
    { id: 'panettone', area: 'galleria', at: 'panettone', r: 2.2, h: 1.9, label: 'のぞく', icon: 'search', find: 'milano_panettone', say: [
      { who: 'frank', face: 'win', text: 'コックさんの、ぼうしみたいな\nパンだ！ 背が高いなあ。' },
      { who: 'frank', face: 'thinking', text: '札に、「今夜は、早じまい」\nって書いてある。' },
    ] },
    { id: 'toro', area: 'galleria', at: 'toro', r: 1.3, h: 0.8, label: 'まわる', icon: 'search', find: 'milano_toro', run: gira, say: [
      { who: 'frank', face: 'in-check', text: 'うわわ、目が、\nまわるう……。' },
      { who: 'frank', face: 'win', text: 'でも、なんだか、\nいいこと、ありそう！' },
    ] },
    { id: 'galleria', area: 'galleria', at: 'galleria', r: 2.0, h: 2.2, label: '見上げる', icon: 'eye', find: 'milano_galleria', say: [
      { who: 'frank', face: 'win', text: '空が、ガラスでできてる！\n雲が、そのまま見えるよ。' },
    ] },
    { id: 'scala', area: 'navigli', at: 'scala_teatro', r: 5.4, h: 2.2, label: 'ながめる', icon: 'eye', find: 'milano_scala', quiet: true, say: [
      { who: 'frank', face: 'smile', text: '歌の劇場だって。\n今夜は、ここもお休みだ。' },
      { who: 'frank', face: 'win', text: '……と思ったら、中から\n応援の歌が、聞こえる！' },
    ] },
    { id: 'castello', area: 'navigli', at: 'tram', r: 1.5, h: 2.0, label: '窓の絵', icon: 'search', find: 'milano_castello', quiet: true, say: [
      { who: 'frank', face: 'smile', text: '電車の窓に、お城の絵。\n赤いれんがの、大きな塔だ。' },
    ] },
    { id: 'radio1', area: 'navigli', at: 'radio1', r: 5.4, h: 1.9, label: '耳をすます', icon: 'search', say: [], run: finestre, quiet: true },
    { id: 'risotto', area: 'navigli', at: 'risotto', r: 1.3, h: 1.6, label: 'のぞく', icon: 'search', find: 'milano_risotto', say: [
      { who: 'frank', face: 'win', text: '金色の、ごはんだ！\nお皿ごと、光ってるみたい。' },
    ] },
    { id: 'cotoletta', area: 'navigli', at: 'cotoletta', r: 1.7, h: 1.6, label: '札を読む', icon: 'search', find: 'milano_cotoletta', quiet: true, say: [
      { who: 'frank', face: 'smile', text: 'ほねのついた、カツレツ。\n……ほね。いいひびき。' },
    ] },
    { id: 'schermo', area: 'duomo', at: 'schermo', r: 4.6, h: 1.8, label: '見上げる', icon: 'eye', quiet: true, say: [
      { who: 'frank', face: 'thinking', text: '青い影が、走ってる。\nだれも、しゃべらない。' },
      { who: 'frank', face: 'in-check', text: 'わっ、大きな影が、\n手の先で、球をはじいた……！' },
    ] },
    { id: 'ossobuco', area: 'duomo', at: 'ossobuco', r: 1.6, h: 1.6, label: 'のぞく', icon: 'search', find: 'milano_ossobuco', say: [
      { who: 'frank', face: 'win', text: 'まんなかに、あなの\nあいた、ほね！' },
      { who: 'frank', face: 'smile', text: 'あなの中が、いちばん\nおいしいんだって。' },
    ] },
    { id: 'giu', area: 'tetto', at: 'scala_giu', r: 2.0, h: 1.8, label: 'おりる', icon: 'next', quiet: true, say: [], run: async (j) => (await vai(j, 'giu', SCALA), false) },
    { id: 'guglie', area: 'tetto', at: 'duomo', r: 1.8, h: 1.9, label: '見わたす', icon: 'eye', find: 'milano_duomo', say: [
      { who: 'frank', face: 'win', text: '白い、とげとげの森だ！\n塔の上に、みんな像がいる。' },
      { who: 'frank', face: 'thinking', text: '下の街の窓が、いっせいに、\nまたたいた。……音は、しない。' },
    ] },
    { id: 'finestrella', area: 'tetto', at: 'finestrella', r: 1.7, h: 0.9, label: 'のぞく', icon: 'search', say: [], run: finestrella },
    { id: 'cena_vera', area: 'navata', at: [117.5, -128.1], r: 1.55, h: 1.6, label: '絵を見る', icon: 'eye', say: [], run: guarda },
    { id: 'esci', area: 'navata', at: 'uscita', r: 1.4, h: 1.8, label: '外へ', icon: 'next', quiet: true, say: [], run: async (j) => (await vai(j, 'fuori', { ...SAGRATO, yaw: 0 }), false) },
  ],
  radio: {
    area: 'navigli',
    at: [47.2, -5.45],
    voice: [
      ['——バーの下を、たたいて……\n線の内がわに、ぽとり。', 'aww'],
      ['——角から 高い球。頭で……入ったあ！\nまた、あの ひかえの選手！', 'goal'],
    ],
    frank: { who: 'frank', face: 'win', text: 'わあっ、街ぜんぶが ゆれた！\nどーん！ って、マルコみたいだね。' },
    hint: '運河の岸の、食堂の前。',
  },
  finds: [
    { id: 'milano_risotto', kind: 'gourmet', name: 'ミラノ風リゾット', hint: '運河の、ランタンの食堂。', text: 'サフランで、金色に染めたお米の料理。\n大聖堂の色ガラスの職人が思いついた、という言い伝えがある。' },
    { id: 'milano_cotoletta', kind: 'gourmet', name: 'コトレッタ', hint: '運河の食堂の、立て札。', text: 'ほねつきの子牛に、卵とパン粉をつけて、バターで焼く。\nミラノの街が、名物としてみとめた料理。' },
    { id: 'milano_panettone', kind: 'gourmet', name: 'パネットーネ', hint: 'アーケードの、菓子屋。', text: '干しぶどうなどの入った、背の高いクリスマスの菓子パン。\n「トーニのパン」が名前のもと、という言い伝えがある。' },
    { id: 'milano_ossobuco', kind: 'gourmet', name: 'オッソブーコ', hint: '広場の屋台。', text: '名前は「あなのあいた、ほね」。子牛のすねの煮こみ。\nレモンの皮とパセリとにんにくを、ふりかける。' },
    { id: 'milano_duomo', kind: 'story', name: '大聖堂', hint: '屋上の、塔の林の中。', text: '1386年に建てはじめ、さいごの仕上げは1965年。\n塔は135本。いちばん高い塔に、金色の像が立つ。' },
    { id: 'milano_galleria', kind: 'story', name: 'ガッレリア', hint: 'アーケードの、まん中の奥。', text: '1867年に開いた、ガラスの屋根のアーケード。\n大聖堂の広場と、スカラ座の広場をつないでいる。' },
    { id: 'milano_scala', kind: 'story', name: 'スカラ座', hint: '路面電車の通りの、劇場。', text: '1778年8月3日に開いた、オペラの劇場。\n名前は、前にそこにあった教会からもらった。' },
    { id: 'milano_castello', kind: 'story', name: 'スフォルツェスコ城', hint: '路面電車の、窓の絵。', text: 'れんがの、大きなお城。\nレオナルドが、天井いっぱいに木の絵をかいた部屋がある。' },
    { id: 'milano_toro', kind: 'play', name: '牛のモザイク', hint: 'アーケードの、床の牛。', text: '牛の上で、かかとで3回まわると、いいことがあるという。\nみんながまわるので、床がへこんでしまう。' },
  ],

  cats: [
    {
      id: 'milano_tram', base: 'adriano', coat: COATS.black, voice: 0.88, venue: 'tram',
      hello: { who: 'milano_tram', face: 'smile', text: 'ちんちん。\nご乗車、ありがとうございます。' },
      chats: [
        [
          { who: 'milano_tram', face: 'thinking', text: '白と黒の犬ですか？ ええ、\n夕方の便に、乗っておられた。' },
          { who: 'milano_tram', face: 'smile', text: '「一局、ぜんぶ覚えている」と。\n……ふしぎな、お客さんだ。' },
        ],
        [
          { who: 'frank', face: 'smile', text: '電車は、いつ動くの？' },
          { who: 'milano_tram', face: 'win', text: '決まったら、ですよ。勝ったら、\n一晩じゅう、鐘を鳴らして走ります。' },
        ],
      ],
    },
  ],
  foes: [
    {
      id: 'andrea', name: 'アンドレア', color: '#b98a3a', venue: 'tavola', bgm: 'milano_duel', seatY: 0.2, headY: 1.1,
      say: {
        start: ['……どうぞ。', '……はじめよう。'],
        capture: ['……もらう。', '……ここだ。'],
        captured: ['……そう。', '……いい目だ。'],
        check: ['……チェック。', '……王を。'],
        checked: ['……うん。', '……静かに。'],
        behind: ['……深いな。', '…………。'],
        ahead: ['……もう少し、先へ。', '……まだ、道はある。'],
      },
      lines: { mine: '……続きだ。きみの番。', foe: '……続きだ。わたしの番。', save: '……先に、キングを。', stuck: '……その駒は、動けない。', undo: '……いいよ。もう一度。', slow: '……ゆっくりで、いい。\n夜は、長い。' },
      warn: REMEMBER,
    },
    {
      id: 'milano_tram', name: 'トラム', color: '#4a4650', venue: 'tram', seatY: 0, headY: 1.1,
      say: {
        start: ['発車、いたします。', 'お立ちの方は、つり革を。'],
        capture: ['きっぷを、拝見。', '回収いたします。'],
        captured: ['おや、途中下車で。', 'お忘れ物ですよ。'],
        check: ['チェック。ちんちん。', '赤信号で、ございます。'],
        checked: ['急ブレーキ！', 'おっとっと。'],
        behind: ['少々、遅れております。'],
        ahead: ['定刻どおりです。', 'つぎは、終点。'],
      },
      lines: { mine: '続きですな。お客さんの番です。', foe: '続きですな。わたしの番です。', save: '先に、キングをお助けください。', stuck: 'その駒は、いまは動きません。', undo: 'かまいません。一駅、もどりましょう。', slow: 'ごゆっくり。今夜は、\nつぎの便もありませんから。' },
      warn: REMEMBER,
    },
  ],
  games: { milano_tram: { profile: 'adriano' } },

  lift: { area: 'galleria', x: -12, z: -2 },
  life: {
    flocks: [[70, -1.4]],
    sounds: [
      { name: 'radio_murmur', get level() { return voce; }, at: [17.2, -9.4], near: 4, far: 13, light: 'dusk' },
      { name: 'crowd_loop_small', level: 0.32, at: [67, -10], near: 6, far: 26, light: 'night' },
      // 大聖堂の中。とびらのそばでは、外の曲が厚い壁ごしに、ごく小さく。奥へ進むほど遠のいて、絵の前では、ろうそくの火の音だけ。時間が止まると、それも消える
      { name: 'milano_fuori', get level() { return notte?.frozen ? 0 : 0.7; }, at: [120, -113.2], near: 1.5, far: 12.5, light: 'candele' },
      { name: 'fire', get level() { return notte?.frozen ? 0 : FUOCO; }, light: 'candele' },
    ],
  },
  parts: (j) => new Notte(j),
};
