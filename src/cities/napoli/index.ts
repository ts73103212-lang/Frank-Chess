// 第2章 ナポリ。いなくなった仲間を3匹、下町と馬の広場でさがす → みんなの輪でリフティング → 夕日の卵城で一局。
// 町割りは tools/world/cities/napoli、調べたことの出典は docs/cities/napoli.md。
import { COATS } from '../../characters/coat';
import { REMEMBER } from '../../data/foes';
import type { CityDef } from '../types';
import type { Journey } from '../journey';
import type { Line } from '../../ui/talk';
import { blindWalk } from './blind';
import { RING, ring, watch } from './ring';
import { telescope } from './scope';
import { NAPOLI_SKETCH } from './sketch';
import './style.css';

/** しかけのあいだだけ、歩くのを止める */
const pause = async (j: Journey, f: () => Promise<void>, then?: () => void): Promise<boolean> => {
  await j.walking.engage(null, f);
  then?.();
  return false;
};
const blind = (j: Journey): Promise<boolean> => {
  const { flags } = j.trip;
  return pause(j, async () => {
    await j.app.converse(flags.blind
      ? [{ who: 'frank', face: 'check', text: '目をつぶって、もう一回！\n鈴の鳴るほうへ、まっすぐ。' }]
      : [
        { who: 'frank', face: 'thinking', text: '「目をつぶって歩き、\n2頭の馬の間をぬけられるか？」' },
        { who: 'frank', face: 'smile', text: 'まっすぐ歩くだけでしょ？\nむこうの鈴が、目じるしだね。' },
      ]);
    const { ok } = await blindWalk(j);
    const { audio, stage } = j.app;
    audio.sfx(ok ? 'cheer' : 'aww', { gain: 0.6 });
    if (ok) stage.frank.play('cheer');
    await j.app.converse(ok
      ? [
        { who: 'frank', face: 'win', text: 'やった！ ちゃんと、\n馬と馬の間だ！' },
        { who: 'frank', face: 'smile', text: 'みんなが拍手してくれてる。\nちょっと、てれるな。' },
      ]
      : [
        { who: 'frank', face: 'in-check', text: 'あれれ、馬の台の前だ！\nまっすぐ歩いた、つもりなのに。' },
        { who: 'frank', face: 'thinking', text: '自分では気づかないうちに、\nまがっちゃうんだね。' },
      ]);
    flags.blind = Math.max(flags.blind ?? 0, ok ? 2 : 1);
    j.app.save.save();
  });
};
const look = (j: Journey): Promise<boolean> => {
  let l = false, r = false;
  return pause(j, async () => {
    const seen = await telescope(j);
    l = seen.has('left');
    r = seen.has('right');
    if (l && r) await j.app.converse([
      { who: 'frank', face: 'win', text: 'ふもとの町が、灰にうまった山。\nそれから、青く光る洞窟！' },
      { who: 'frank', face: 'smile', text: 'ひとつの海に、\nどっちもあるんだね。' },
    ]);
  }, () => {
    if (l) j.walking.found('napoli_vesuvio');
    if (r) j.walking.found('napoli_azzurra');
  });
};
/** 赤い角。3つ目で手帳に書く */
const HORNS = ['banco', 'cesta', 'portone'] as const;
const horn = (k: (typeof HORNS)[number], first: Line) => async (j: Journey): Promise<boolean> => {
  const { flags } = j.trip, had = !!flags[`corno_${k}`];
  flags[`corno_${k}`] = 1;
  const n = HORNS.filter((x) => flags[`corno_${x}`]).length;
  if (had && n === 3) return pause(j, () => j.app.converse([{ who: 'frank', face: 'smile', text: '赤い角のお守り。\nいいこと、ありますように。' }]));
  if (!had) j.app.audio.sfx('point');
  const tell: Line = n < 3
    ? { who: 'frank', face: 'check', text: `赤い角、${n}つ目！\nこの通りに、あと${3 - n}つありそう。` }
    : { who: 'frank', face: 'win', text: '赤い角、3つ目！\nぜんぶ見つけたぞ！' };
  await pause(j, () => j.app.converse(had ? [tell] : [first, tell]), () => {
    if (n === 3) j.walking.found('napoli_corno');
  });
  j.app.save.save();
  return false;
};

export const city: CityDef = {
  id: 'napoli',
  friend: 'fabio',
  areas: {
    spacca: { name: ['下町の一本道', 'Spaccanapoli'], bgm: 'napoli_walk' },
    plebiscito: { name: ['馬の広場', 'Piazza del Plebiscito'], bgm: 'napoli_walk' },
    ovo: { name: ['卵城', "Castel dell'Ovo"], bgm: 'napoli_ovo' },
  },
  map: NAPOLI_SKETCH,
  audio: true,
  arrive: { area: 'spacca', x: -1.3, z: 0.6, yaw: 2.4 },
  station: { area: 'spacca', at: 'stazione', r: 1.6, h: 1.9 },
  stand: [
    { area: 'spacca', x: 0.1, z: -0.5, yaw: -0.85 },
    { after: 'team', area: 'plebiscito', x: 2.7, z: -31.4, yaw: -0.6 },
    { after: 'ball', area: 'ovo', x: 34.7, z: -42.2, yaw: 0.35 },
  ],

  opening: ['列車は、火山の見える町へ。', '頭の上に、洗たく物。', '窓という窓から、大きな声。'],
  hello: [
    { who: 'fabio', face: 'in-check', text: 'おい、そこのちっこいの！\nねこを3匹、見なかったか？' },
    { who: 'frank', face: 'in-check', text: 'ひゃっ！ み、見てないよ。\nいま、着いたところなんだ。' },
    { who: 'fabio', face: 'smile', text: 'そうか。どなって悪かったな。\nおれはファビオ。主将だ。' },
    { who: 'frank', face: 'smile', text: 'ぼくはフランク。\nバーリのルカの、友だちだよ。' },
    { who: 'fabio', face: 'win', text: 'ルカの友だち？\nなら、おれの友だちだ！' },
  ],
  idle: { who: 'fabio', face: 'smile', text: 'おう、フランク。\n腹はへってねえか？' },
  early: [
    { who: 'fabio', face: 'check', text: 'おれと指す？ いい度胸だ。\nだが、仲間をそろえるのが先だ。' },
    { who: 'fabio', face: 'smile', text: '主将ってのは、みんながいて、\nはじめて主将なんだよ。' },
  ],
  chats: [
    [
      { who: 'fabio', face: 'thinking', text: 'ダニエレ？ あいつは強え。\nでもな、いつも笑ってやがる。' },
      { who: 'fabio', face: 'check', text: 'まだ何か、かくしてやがる。\nおれの勘は、当たるんだ。' },
      { who: 'frank', face: 'thinking', text: '兄ちゃんが、\nかくしごと……？' },
    ],
    [
      { who: 'fabio', face: 'smile', text: 'きょうは、2試合目の日だ。\nバルコニーの旗、ふえたろ？' },
      { who: 'fabio', face: 'win', text: '窓のラジオも、みんな同じ声だ。\n町ごと、応援席なのさ！' },
    ],
    [
      { who: 'fabio', face: 'thinking', text: 'ルークはな、すみっこで\nじっとしてる駒じゃねえ。' },
      { who: 'fabio', face: 'check', text: 'キングを入れて、ルークを出す。\nそれで、みんなが動きだす。' },
      { who: 'frank', face: 'smile', text: 'チームみたいだね！' },
    ],
    [
      { who: 'fabio', face: 'smile', text: '口が悪いって、よく言われる。\nだがな、うそは言わねえ。' },
      { who: 'fabio', face: 'win', text: 'おまえは、いいやつだ。\nほら、これもほんとだ。' },
    ],
  ],

  tasks: [
    {
      id: 'team', kind: 'talk', goal: 'ファビオの話を聞こう',
      lines: [
        { who: 'fabio', face: 'loss', text: '試合だってのに、\n仲間が3匹、足りねえんだ。' },
        { who: 'fabio', face: 'thinking', text: 'ピザに目がねえ、ペッペ。\n歌いだすと止まらねえ、チーロ。' },
        { who: 'fabio', face: 'check', text: 'それから副キャプテンの、\nジェンナロ。こいつが頑固でな。' },
        { who: 'frank', face: 'win', text: 'ぼくも、さがすよ！' },
        { who: 'fabio', face: 'smile', text: '助かる。あいつら、\n盤のそばにいるはずだ。' },
        { who: 'fabio', face: 'win', text: 'おれは、馬の広場をさがす。\nこの道を、まっすぐ北だ！' },
      ],
    },
    {
      id: 'forno', kind: 'puzzle', goal: 'ピザ窯の前の盤へ', needs: ['team'], venue: 'forno', puzzle: 'napoli-1',
      before: [
        { who: 'napoli_peppe', face: 'smile', text: 'いま、焼きたてを待ってるの。\nあと1枚。……あと3枚。' },
        { who: 'frank', face: 'check', text: 'ペッペだね！\nファビオが、さがしてたよ。' },
        { who: 'napoli_peppe', face: 'thinking', text: 'この紙が気になって、\nピザの味が、わからないんだ。' },
        { who: 'frank', face: 'win', text: 'あっ、兄ちゃんの書き置き！' },
      ],
      after: [
        { who: 'napoli_peppe', face: 'win', text: 'ちっちゃいポーンが、\nクイーンをささえてる！' },
        { who: 'napoli_peppe', face: 'smile', text: 'ぼくも、ちっちゃいけど……。\nよし、チームにもどるよ！' },
      ],
    },
    {
      id: 'cortile', kind: 'puzzle', goal: '中庭の盤を見よう', needs: ['team'], venue: 'cortile', puzzle: 'napoli-2',
      before: [
        { who: 'napoli_ciro', face: 'win', text: 'ラララ〜♪\nこの中庭、声がひびくだろ？' },
        { who: 'frank', face: 'smile', text: 'チーロ！ ファビオが、\nチームに来てって！' },
        { who: 'napoli_ciro', face: 'thinking', text: 'でもこの盤、駒がふたつきり。\nさみしくて、歌にならないんだ。' },
        { who: 'frank', face: 'check', text: 'ふたつでも、力を合わせたら\n勝てるんじゃないかな。' },
      ],
      after: [
        { who: 'napoli_ciro', face: 'win', text: 'キングが歩いて、手伝った！\nこれは、いい歌になるぞ！' },
        { who: 'napoli_ciro', face: 'smile', text: 'よし、ひとりで歌うのは\nやめだ。広場へ行くよ！' },
      ],
    },
    {
      id: 'cavallo', kind: 'puzzle', goal: '馬の像の前の盤へ', needs: ['team'], venue: 'cavallo', puzzle: 'napoli-3',
      before: [
        { who: 'frank', face: 'win', text: '馬の像の前に、大きな盤！\nここにも、書き置きがある。' },
        { who: 'frank', face: 'thinking', text: '「主将の好きな手」だって。\nファビオのことかな？' },
      ],
      after: [
        { who: 'frank', face: 'win', text: 'キャスリングが、\nそのままメイトになった！' },
        { who: 'frank', face: 'smile', text: 'キングとルークが、\nいっぺんに動くからだね！' },
      ],
    },
    {
      id: 'cat', kind: 'cat', goal: 'ジェンナロと一局', needs: ['team'], cat: 'napoli_gennaro',
      before: [
        { who: 'napoli_gennaro', face: 'thinking', text: '……ファビオの使いか。\nわしは、もどらんぞ。' },
        { who: 'napoli_gennaro', face: 'check', text: 'あいつは攻めてばかりだ。\n守りの話を、聞きもせん。' },
        { who: 'frank', face: 'check', text: 'でも、ファビオは\nずっと、さがしてたよ。' },
        { who: 'napoli_gennaro', face: 'smile', text: 'ふむ。わしの守りをくずせたら、\n考えてやってもいい。' },
      ],
      after: {
        win: [
          { who: 'napoli_gennaro', face: 'in-check', text: 'むう……。わしの壁に、\n穴をあけおった。' },
          { who: 'napoli_gennaro', face: 'smile', text: 'いいだろう、もどってやる。\nほら、足あとだ。' },
        ],
        loss: [
          { who: 'napoli_gennaro', face: 'win', text: '守りは、くずれなかったな。\nだが、目のつけどころはいい。' },
          { who: 'napoli_gennaro', face: 'smile', text: 'せめる前に、\n駒をそろえてごらん。もう一局だ。' },
        ],
        draw: [{ who: 'napoli_gennaro', face: 'thinking', text: '壁と壁の、にらみ合いか。\nきらいじゃない。もう一局だ。' }],
        give: [
          { who: 'napoli_gennaro', face: 'thinking', text: '三度もぶつかってきたか。\n……ファビオに、そっくりだな。' },
          { who: 'napoli_gennaro', face: 'smile', text: 'わかった、わしの負けだ。\n足あとを持って、先に行け。' },
        ],
      },
    },
    {
      id: 'ball', kind: 'lift', goal: 'みんなで輪になろう', needs: ['forno', 'cortile', 'cavallo', 'cat'],
      before: [
        { who: 'fabio', face: 'win', text: '3匹とも、もどってきた！\nフランク、おまえのおかげだ！' },
        { who: 'fabio', face: 'smile', text: '見ろよ。町のやつらまで、\n輪になって待ってるぜ。' },
      ],
      ask: { who: 'fabio', face: 'check', text: 'どんな球でも、止めてやる。\n思いきり来い！' },
      after: {
        win: [
          { who: 'fabio', face: 'in-check', text: 'おれが、止めきれねえとはな！\nたいしたやつだ！' },
          { who: 'fabio', face: 'smile', text: 'さあ、つぎは盤の上だ。\n海の上の、卵城で待ってる。' },
          { who: 'fabio', face: 'check', text: '広場の東の、暗い通りの先だ。\n夕日に、おくれるなよ！' },
        ],
        loss: [
          { who: 'fabio', face: 'win', text: 'どうだ！ だが、いい球だった。\nみんなも、大よろこびだ！' },
          { who: 'fabio', face: 'smile', text: 'さあ、つぎは盤の上だ。\n海の上の、卵城で待ってる。' },
          { who: 'fabio', face: 'check', text: '広場の東の、暗い通りの先だ。\n夕日に、おくれるなよ！' },
        ],
        skip: [
          { who: 'fabio', face: 'smile', text: 'いいさ。輪は、いつでも\n空けとくからな。' },
          { who: 'fabio', face: 'check', text: 'つぎは盤の上だ。広場の東、\n暗い通りの先の、卵城へ来い！' },
        ],
      },
    },
    {
      id: 'duel', kind: 'match', goal: '卵城で一局', needs: ['ball'],
      before: [
        { who: 'fabio', face: 'smile', text: '来たな。この城の下にはな、\n卵がうまってるって話だ。' },
        { who: 'fabio', face: 'thinking', text: '卵が割れたら、城もくずれる。\nだから、みんなで守るんだとよ。' },
        { who: 'fabio', face: 'check', text: 'チェスも同じさ。\n王さまは、城に入れとけ。' },
        { who: 'frank', face: 'win', text: 'うん、キャスリングだね。\nいざ、勝負！' },
      ],
      after: {
        win: [
          { who: 'fabio', face: 'in-check', text: 'おれの城が、落ちただと！？\n……やるじゃねえか！' },
          { who: 'fabio', face: 'win', text: 'みんなで攻めてきたな。\nおまえも、もう主将だ！' },
        ],
        loss: [
          { who: 'fabio', face: 'win', text: '王さまを城に入れて、\nルークを出す。これが、おれだ！' },
          { who: 'fabio', face: 'smile', text: '早めに城へ入れてみろ。\nさあ、もう一番だ！' },
        ],
        draw: [{ who: 'fabio', face: 'smile', text: '引き分けか。\nどっちの卵も、割れなかったな。' }],
        give: [
          { who: 'fabio', face: 'smile', text: '三回たおれて、三回立った。\nそれが、いちばん強えんだ。' },
          { who: 'fabio', face: 'win', text: '胸をはれ、フランク。\nおまえは、おれたちの仲間だ！' },
        ],
      },
    },
  ],
  farewell: {
    before: [
      { who: 'fabio', face: 'smile', text: '仲間をさがしてくれて、\nありがとうな。……ほんとに。' },
      { who: 'frank', face: 'smile', text: 'ぼくも楽しかった！\nみんな、いいチームだね。' },
      { who: 'fabio', face: 'win', text: 'おまえも、その1匹だ。\nこれは、仲間のしるしだぜ。' },
    ],
    after: [
      { who: 'frank', face: 'win', text: '銀の、ちいさなルークだ！\nたいせつにするね！' },
      { who: 'fabio', face: 'check', text: '駅は、下町の南のはしだ。\n腹がへったら、いつでも来い！' },
    ],
  },

  places: [
    { id: 'margherita', area: 'spacca', at: 'margherita', r: 1.7, h: 1.6, label: 'のぞく', icon: 'search', find: 'napoli_margherita', say: [
      { who: 'frank', face: 'win', text: '赤、白、みどり！\nまるくて、ふちがぷっくり。' },
      { who: 'frank', face: 'thinking', text: '窯の火で、\nあっというまに焼けるんだって。' },
    ] },
    { id: 'sfoglia', area: 'spacca', at: 'sfoglia', r: 1.7, h: 1.6, label: 'のぞく', icon: 'search', find: 'napoli_sfogliatella', say: [
      { who: 'frank', face: 'smile', text: '貝がらの形のパイだ。\nうすい皮が、何枚も重なってる。' },
      { who: 'frank', face: 'win', text: 'かじったら、パリパリパリ、\nっていうんだろうな！' },
    ] },
    { id: 'corno_banco', area: 'spacca', at: 'cornetti', r: 1.5, h: 1.7, label: 'のぞく', icon: 'search', find: 'napoli_corno', say: [], run: horn('banco', { who: 'frank', face: 'thinking', text: '赤い角が、ずらり！\nトウガラシ……じゃないみたい。' }) },
    { id: 'corno_cesta', area: 'spacca', at: 'paniere', r: 1.5, h: 1.6, label: 'のぞく', icon: 'search', quiet: true, find: 'napoli_corno', say: [], run: horn('cesta', { who: 'frank', face: 'win', text: '上から、カゴがおりてきてる！\n中に、トマトと……あっ！' }) },
    { id: 'corno_portone', area: 'spacca', at: 'corno', r: 1.6, h: 1.5, label: 'のぞく', icon: 'search', quiet: true, find: 'napoli_corno', say: [], run: horn('portone', { who: 'frank', face: 'smile', text: '門の柱のかげに、\nなにか赤いのが下がってるよ。' }) },
    { id: 'cavalli', area: 'plebiscito', at: 'cavalli', r: 1.7, h: 1.9, label: '見上げる', icon: 'eye', find: 'napoli_plebiscito', say: [
      { who: 'frank', face: 'win', text: '馬が2頭、いまにも\n歩きだしそう！' },
      { who: 'frank', face: 'smile', text: 'まるい柱の列が、\n両手を広げてるみたいだね。' },
    ] },
    { id: 'bendata', area: 'plebiscito', at: [-2.6, -29.9], r: 1.3, h: 1.5, label: '目をつぶる', icon: 'play', say: [], run: blind },
    { id: 'baba', area: 'plebiscito', at: 'baba', r: 1.6, h: 1.6, label: 'のぞく', icon: 'search', find: 'napoli_baba', say: [
      { who: 'frank', face: 'thinking', text: 'きのこみたいなお菓子だ。\nつやつやで、ぷるぷるしてる。' },
      { who: 'frank', face: 'win', text: 'シロップが、じゅわっ！\n……って、書いてある。' },
    ] },
    { id: 'golfo', area: 'ovo', at: [25.7, -35.1], r: 1.6, h: 1.5, label: 'ながめる', icon: 'eye', find: 'napoli_vesuvio', say: [
      { who: 'frank', face: 'win', text: 'でっかい山！\nあれが、ヴェスヴィオ山だ。' },
      { who: 'frank', face: 'thinking', text: 'ふたこぶのお山だね。\nしずかに、ねむってるみたい。' },
    ] },
    { id: 'cannocchiale', area: 'ovo', at: 'cannocchiale', r: 1.6, h: 1.7, label: 'のぞく', icon: 'search', find: 'napoli_azzurra', say: [], run: look },
    { id: 'taralli', area: 'ovo', at: 'taralli', r: 1.6, h: 1.6, label: 'のぞく', icon: 'search', find: 'napoli_taralli', say: [
      { who: 'frank', face: 'smile', text: 'ねじった、ちいさな輪っか。\nこしょうの、いいにおい！' },
      { who: 'frank', face: 'win', text: '海を見ながら、\nぽりぽり食べるんだって。' },
    ] },
    { id: 'porta', area: 'ovo', at: 'porta', r: 2, h: 2.2, label: '見上げる', icon: 'eye', find: 'napoli_ovo', say: [
      { who: 'frank', face: 'win', text: '海の上に、おっきな城！\n門の上に、ほんとに卵がある。' },
      { who: 'frank', face: 'in-check', text: '割れたら、たいへんなんだよね。\nそーっと、そーっと……。' },
    ] },
  ],
  finds: [
    { id: 'napoli_margherita', kind: 'gourmet', name: 'マルゲリータ', hint: '着いてすぐの、火のもえる窯。', text: 'トマトとモッツァレラとバジルのピッツァ。\n1889年に、王妃マルゲリータの名をもらったといわれる。' },
    { id: 'napoli_sfogliatella', kind: 'gourmet', name: 'スフォリアテッラ', hint: '下町の、青いひさしの窓。', text: '何重もの皮が貝のように開く、焼き菓子。\n海ぞいの修道院で生まれたといわれる。' },
    { id: 'napoli_baba', kind: 'gourmet', name: 'ババ', hint: '馬の広場の、しま模様の屋台。', text: 'ラム酒のシロップをたっぷりしみこませた、きのこの形のお菓子。\nもとはポーランドの王さまのお菓子だったといわれる。' },
    { id: 'napoli_taralli', kind: 'gourmet', name: 'タラッリ', hint: '夕日の海ぞいの、赤い屋台。', text: 'あまったパンの生地に、ラードとこしょうを練りこんで焼いた輪。\nアーモンドも入る。' },
    { id: 'napoli_vesuvio', kind: 'story', name: 'ヴェスヴィオ山とポンペイ', hint: '見晴らし台から見る、大きな山。', text: '西暦79年の噴火で、ふもとの町ポンペイが灰にうまった。\nいまは、そのころの町のあとを歩ける。' },
    { id: 'napoli_ovo', kind: 'story', name: '卵城', hint: '海の橋の先の、大きな門。', text: '土台に魔法の卵がかくされていて、割れると城も町もあぶない。\nそんな言い伝えから、この名でよばれる。' },
    { id: 'napoli_plebiscito', kind: 'story', name: 'プレビシート広場', hint: '2頭の馬の、まん中。', text: '19世紀のはじめに形ができた、柱の列にかこまれた広場。\n目をつぶって馬の間をぬける遊びが、いまもある。' },
    { id: 'napoli_azzurra', kind: 'story', name: '青の洞窟', hint: '望遠鏡の、右のはし。', text: 'カプリ島の、海の洞窟。水の下から入る日の光で、中がまっ青に光る。\n入口は、高さ1メートルほどしかない。' },
    { id: 'napoli_corno', kind: 'play', name: '赤い角のお守り', hint: '下町の通りに、3つ。', text: '赤い角を、3つ見つけた。幸運をよぶ、ナポリのお守り。\n自分で買うより、人にもらうのがよいといわれる。' },
  ],
  radio: {
    area: 'spacca',
    at: [3.4, -11.9],
    yaw: -1.1,
    voice: [
      ['——ああ、味方の足に当たって……。', 'aww'],
      ['——つづいて、赤い札。\n若い選手が、うつむいて出ていきます。'],
      ['——でも、この町で生まれた主将は、\n手をたたいています。さあ、もう一度！'],
    ],
    frank: { who: 'frank', face: 'check', text: 'この町の、キャプテン……。\nファビオと、おんなじだ！' },
    hint: '下町の一本道の、入り口。',
  },

  cats: [
    {
      id: 'napoli_peppe', base: 'tito', coat: COATS.cream, voice: 1.2, venue: 'forno',
      hello: { who: 'napoli_peppe', face: 'smile', text: 'いいにおいでしょ？\nもう1枚だけ、待ってて！' },
      chats: [
        [
          { who: 'napoli_peppe', face: 'thinking', text: 'ピザは、8つに切るでしょ？\nポーンも、8つでしょ？' },
          { who: 'napoli_peppe', face: 'win', text: 'だから、ひとつも\nすてちゃだめなんだよ！' },
        ],
        [
          { who: 'napoli_peppe', face: 'smile', text: 'ファビオって、こわそうでしょ？\nでもね、いつもピザを半分くれる。' },
          { who: 'frank', face: 'win', text: '大きいほうを？' },
          { who: 'napoli_peppe', face: 'win', text: 'うん！ 大きいほう！' },
        ],
      ],
    },
    {
      id: 'napoli_ciro', base: 'tito', coat: COATS.black, voice: 0.94, venue: 'cortile',
      hello: { who: 'napoli_ciro', face: 'win', text: 'ララ〜♪ やあ、フランク！\n一曲、聞いていくかい？' },
      chats: [
        [
          { who: 'napoli_ciro', face: 'smile', text: '中庭の階段は、声の楽器さ。\n上まで、くるくるのぼっていく。' },
          { who: 'napoli_ciro', face: 'win', text: 'でもね、みんなと歌うほうが、\nもっと遠くまでとどくんだ。' },
        ],
        [
          { who: 'napoli_ciro', face: 'thinking', text: 'ファビオは、歌がへたでね。\nでも、声はいちばん大きい。' },
          { who: 'napoli_ciro', face: 'win', text: 'あの声が聞こえると、\nなぜか、勝てる気がするんだ。' },
        ],
      ],
    },
    {
      id: 'napoli_gennaro', base: 'adriano', coat: COATS.tuxedo, voice: 0.94, venue: 'capitano',
      hello: { who: 'napoli_gennaro', face: 'smile', text: '……きみか。\n守りの話なら、聞かせてやろう。' },
      chats: [
        [
          { who: 'napoli_gennaro', face: 'thinking', text: '壁は、ひとつの石では立たん。\n駒も、となりがいて強くなる。' },
          { who: 'napoli_gennaro', face: 'smile', text: 'ファビオも、わかっておるのさ。\n口が、追いつかんだけでな。' },
        ],
        [
          { who: 'napoli_gennaro', face: 'check', text: 'キングを、いつまでも\nまん中に置いておくな。' },
          { who: 'frank', face: 'smile', text: 'キャスリングだね！' },
          { who: 'napoli_gennaro', face: 'win', text: 'うむ。わかる子だ。' },
        ],
      ],
    },
  ],
  foes: [
    {
      id: 'fabio', name: 'ファビオ', color: '#2f6fb0', venue: 'torre', bgm: 'napoli_duel', seatY: 0.2, headY: 1.12,
      say: {
        start: ['よし、来い！', 'てかげんは、しねえぞ。'],
        capture: ['もらうぜ！', 'すきありだ！'],
        captured: ['ちっ、やるな。', 'そいつの分まで、がんばるぞ。', 'おれの仲間を……！'],
        check: ['チェックだ！', '王さま、どこへ行く？'],
        checked: ['おっと、あぶねえ。', '城の門を、しめろ！'],
        behind: ['まだだ。みんな、あきらめるな！', 'ここからが、主将の仕事だ。'],
        ahead: ['いい流れだ。このまま行くぜ。', 'みんな、よくやってる！'],
      },
      lines: { mine: '続きだな。おまえの番だ！', foe: '続きだな。おれの番だ！', save: '先に、王さまを助けてやれ！', stuck: 'そいつは、いま動けねえ。', undo: 'いいぜ、もう一回考えな。', slow: 'あせるな。じっくり考えろ。\nおれは、待てる男だ。' },
      warn: REMEMBER,
    },
    {
      id: 'napoli_gennaro', name: 'ジェンナロ', color: '#454250', venue: 'capitano', seatY: 0, headY: 1.1,
      say: {
        start: ['では、門をしめよう。', '守りから、始めるか。'],
        capture: ['壁に、ふれたな。', 'ひとつ、いただく。'],
        captured: ['む、石がひとつ落ちた。', 'ほう、そこから来るか。'],
        check: ['チェック。守るばかりではないぞ。'],
        checked: ['ふむ、門をたたいたな。'],
        behind: ['壁に、ひびが……。'],
        ahead: ['わしの壁は、あついぞ。'],
      },
      lines: { mine: '続きだ。きみの番だな。', foe: '続きだ。わしの番だな。', save: '先に、キングを助けなさい。', stuck: 'その駒は、いまは動けんよ。', undo: 'よかろう。考え直しなさい。', slow: 'ゆっくりでいい。壁は、にげん。' },
      warn: REMEMBER,
    },
    {
      id: 'napoli_peppe', name: 'ペッペ', color: '#c98a45', venue: 'forno', seatY: 0.5, headY: 0.98,
      say: {
        start: ['焼けるまで、一局！', 'おなかすいたなあ。'],
        capture: ['いただきます！', 'もぐっ！'],
        captured: ['ぼくの、おかわり！', 'あっ、落としちゃった！'],
        check: ['チェック！ あつあつだよ！'],
        checked: ['あちちっ！'],
        behind: ['はらぺこで、力が……。'],
        ahead: ['きょうは、大もりだ！'],
      },
      lines: { mine: '続きだよ！ きみの番！', foe: '続きだね！ ぼくの番！', save: '先に、キングを助けてあげて！', stuck: 'その駒は、いまは動けないよ。', undo: 'いいよ、もうひと口！', slow: 'ゆっくりどうぞ。\nピザも、まだ焼けないし。' },
      warn: REMEMBER,
    },
    {
      id: 'napoli_ciro', name: 'チーロ', color: '#3a3548', venue: 'cortile', seatY: 0.5, headY: 0.98,
      say: {
        start: ['ラララ〜♪ 開演だ！', '一曲、つきあってくれ！'],
        capture: ['いい音だ！', 'ここで、転調！'],
        captured: ['おっと、音がはずれた！', 'やるねえ、名演奏！'],
        check: ['チェック〜♪', 'さあ、サビだよ！'],
        checked: ['ひゃっ、高い音！'],
        behind: ['かなしい歌になってきた……。'],
        ahead: ['アンコールは、あるかな？'],
      },
      lines: { mine: '続きだ。きみのパートだよ。', foe: '続きだ。ぼくのパートだね。', save: '先に、キングを助けてあげて。', stuck: 'その駒は、いまはお休みさ。', undo: 'もう一回、頭から！', slow: 'ゆっくりした曲も、\nいいものさ。' },
      warn: REMEMBER,
    },
  ],
  games: { napoli_gennaro: { profile: 'adriano' }, napoli_peppe: { profile: 'tito' }, napoli_ciro: { profile: 'tito' } },

  lift: { area: 'plebiscito', ...RING, seats: [[-3.6, -1.4], [-3.9, -0.3], [4.1, 0.2]], tick: watch },
  life: {
    ball: [2.4, -2.2],
    flocks: [[-4.6, -1.2], [5.0, -1.4], [-1.6, -25.4], [5.6, -30.6], [-4.4, -35.2], [31.4, -33.2]],
    fires: [{ area: 'spacca', at: 'fuoco' }],
    sounds: [
      { name: 'amb_square', level: 0.28, at: [0, -4], near: 8, far: 26, light: 'day' },
      { name: 'crowd_loop_small', level: 0.2, at: [0, -34], near: 5, far: 16, light: 'day' },
      { name: 'napoli_sea', level: 0.5, at: [33, -39], near: 9, far: 22, light: 'sunset' },
    ],
  },
  parts: ring,
};
