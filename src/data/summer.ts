// もうひとつの夏。旅を終えたあとに会いに行ったときの、友だちのことば。
// フランクと指してから、みんなも強くなった。どう変わったかを、本気の一局の前のひとことで言う（棋風は chess/profiles.ts の GROWN）。
// 一局のあとのことばは、どんな勝ちかた・負けかたにも合うように書く。
import type { Choice, Line } from '../ui/talk';

export interface Summer {
  /** 旅のあと、はじめて会ったとき */
  hello: Line[];
  /** 話しかけるたびの、ひとこと */
  idle: Line;
  chats: Line[][];
  /** 本気の一局と、本気のリフティングにさそったとき */
  duel: Line;
  ball: Line;
  after: Record<'win' | 'loss' | 'draw', Line[]>;
  /** 机の向こうにすわったまま話す子。フランクの肩ごしに映す */
  seated?: true;
}

export const SUMMER: Record<string, Summer> = {
  luca: {
    hello: [
      { who: 'luca', face: 'win', text: 'フランクだ！ フランクだー！\nまた、来てくれたんだね！' },
      { who: 'luca', face: 'check', text: 'ぼくね、あれからまいにち、\nチェスのれんしゅうしたんだよ！' },
    ],
    idle: { who: 'luca', face: 'win', text: 'フランク！ まってたよ！\nきょうは、なにで勝負する？' },
    duel: { who: 'luca', face: 'check', text: 'クイーンは、まだ出さないよ！\nみんなが、ならぶまでね！' },
    ball: { who: 'luca', face: 'win', text: 'ぼく、とまらなくなったんだ！\n何回でも、返せるよ！' },
    after: {
      win: [
        { who: 'luca', face: 'in-check', text: 'ええーっ！ みんなで行ったのに、\nまけちゃった！' },
        { who: 'luca', face: 'win', text: 'でも、いちばん楽しかった！\nつぎは、もっとがまんするね！' },
      ],
      loss: [
        { who: 'luca', face: 'win', text: 'やったあ！ みんなでいっしょに、\nどーんって、いけた！' },
        { who: 'luca', face: 'smile', text: 'がまんって、すごいんだね！\nねえねえ、もう一回！' },
      ],
      draw: [{ who: 'luca', face: 'smile', text: 'ひきわけ！ どっちも、\nしっぽをふってるね！' }],
    },
    chats: [
      [
        { who: 'luca', face: 'smile', text: 'ダニエレが、めがねかけたって\nほんと！？' },
        { who: 'frank', face: 'smile', text: 'うん。銀の、まあるいやつ。\nこわくて、かっこいいよ！' },
        { who: 'luca', face: 'win', text: 'いいなー！ ぼくとやったときは、\nにこにこしてたのに！' },
      ],
      [
        { who: 'frank', face: 'thinking', text: 'ルカ、しっぽがふるえてるよ。\nさむいの？' },
        { who: 'luca', face: 'in-check', text: 'ううん……！ クイーンを、\nがまんする、れんしゅう……！' },
      ],
      [
        { who: 'luca', face: 'win', text: 'ねえ、海まで競走しよ！\n勝ったほうが、ジェラートおごる！' },
        { who: 'frank', face: 'thinking', text: '……それ、ぎゃくじゃない？' },
        { who: 'luca', face: 'smile', text: 'いいの！ ぼく、きみに\nジェラートあげたいんだもん！' },
      ],
    ],
  },
  fabio: {
    hello: [
      { who: 'fabio', face: 'win', text: 'フランク！ よく来たな！\n飯は……あとだ。まず、盤だ！' },
      { who: 'fabio', face: 'check', text: 'おまえと指してから、毎晩だ。\nみんなで、守りをねり直した。' },
    ],
    idle: { who: 'fabio', face: 'smile', text: 'おう、フランク。\nおれたちの守り、見ていくか？' },
    duel: { who: 'fabio', face: 'check', text: '守りながら、前へ出る。\nそれが、おれたちの新しい形だ。' },
    ball: { who: 'fabio', face: 'check', text: '何十回でも、止めてやる。\n先に音をあげるのは、どっちだ？' },
    after: {
      win: [
        { who: 'fabio', face: 'in-check', text: 'あの守りを、\nこじあけやがったか……！' },
        { who: 'fabio', face: 'win', text: '胸をはれ、フランク。\nおまえは、本物だ！' },
      ],
      loss: [
        { who: 'fabio', face: 'win', text: '見たか！ 守った駒が、\nそのまま、攻めになるんだ。' },
        { who: 'fabio', face: 'smile', text: 'だが、ひやっとしたぜ。\n飯を食って、もう一番だ！' },
      ],
      draw: [{ who: 'fabio', face: 'smile', text: '引き分けか。どっちの城も、\nりっぱだったぜ。' }],
    },
    chats: [
      [
        { who: 'fabio', face: 'thinking', text: 'やっぱりな。あの笑い顔には、\n何かあると思ってたんだ。' },
        { who: 'frank', face: 'win', text: '銀のめがねを、かけたよ！' },
        { who: 'fabio', face: 'win', text: 'ほら見ろ！ おれの勘は、\n当たるって言ったろ？' },
      ],
      [
        { who: 'frank', face: 'smile', text: 'あの3匹は、げんき？' },
        { who: 'fabio', face: 'smile', text: 'おう。まいにち、\nおまえの話をしてるぜ。' },
        { who: 'fabio', face: 'win', text: '輪は、いつでも空けてある。\nおまえの場所は、まん中だ！' },
      ],
      [
        { who: 'fabio', face: 'check', text: 'ルークを、たてに2つ重ねる。\n城門が、2枚になるわけだ。' },
        { who: 'frank', face: 'in-check', text: 'あけるの、たいへんそう！' },
        { who: 'fabio', face: 'win', text: 'だろ？ だから、\nおまえに来てほしいのさ。' },
      ],
    ],
  },
  ale: {
    hello: [
      { who: 'ale', face: 'smile', text: 'やあ。きみの絵がね、\nまだ、仕上がらないんだ。' },
      { who: 'ale', face: 'check', text: 'だから、会いたかったよ。\n……盤の前の、きみに。' },
    ],
    idle: { who: 'ale', face: 'smile', text: 'やあ、フランク。\nきょうは、いい線が引けそうだ。' },
    duel: { who: 'ale', face: 'thinking', text: 'ナイトの居場所を、先に描く。\n跳ぶのは、そのあとさ。' },
    ball: { who: 'ale', face: 'check', text: '虹を、何本でもかけよう。\n空が、いっぱいになるまで。' },
    after: {
      win: [
        { who: 'ale', face: 'in-check', text: '……下描きまで、\n読まれていたのか。' },
        { who: 'ale', face: 'smile', text: 'くやしいな。……うん。\nくやしい色も、わるくない。' },
      ],
      loss: [
        { who: 'ale', face: 'smile', text: 'いい絵になったよ。\nきみの色も、たくさん入ってる。' },
        { who: 'ale', face: 'check', text: 'つづきを描こう。\nつぎの紙は、もう用意してある。' },
      ],
      draw: [{ who: 'ale', face: 'smile', text: '引き分けか。\n……あわせ鏡みたいな、絵だね。' }],
    },
    chats: [
      [
        { who: 'ale', face: 'thinking', text: 'きみの兄さんが、めがねを？\n……そうか。かけたのか。' },
        { who: 'ale', face: 'smile', text: 'やっと、ほんとうの線で\n描いたんだね。' },
        { who: 'frank', face: 'smile', text: 'うん。すっごく、\nきれいだったよ。' },
      ],
      [
        { who: 'frank', face: 'win', text: 'ねえ、ぼくの絵、見せて！' },
        { who: 'ale', face: 'thinking', text: '……しっぽだけ、描けないんだ。\nちっとも、止まってくれなくて。' },
        { who: 'frank', face: 'in-check', text: 'えっ。いまも、動いてる！？' },
      ],
      [
        { who: 'ale', face: 'check', text: '仲間に守られた所へ、\nナイトを置く。もう、動かない。' },
        { who: 'frank', face: 'smile', text: '額ぶちに、入ったみたい！' },
        { who: 'ale', face: 'in-check', text: '……いいね、それ。\nぼくが、言いたかったな。' },
      ],
    ],
  },
  marco: {
    hello: [
      { who: 'marco', face: 'win', text: 'がはは！ フランクじゃねえか！\nしばらく見ねえ間に、いい顔だ！' },
      { who: 'marco', face: 'check', text: 'おれも、腕を上げたぞ。\nこんどは、仕こみからちがう！' },
    ],
    idle: { who: 'marco', face: 'win', text: 'おう、フランク！\n仕こみは、すんでるぞ！' },
    duel: { who: 'marco', face: 'check', text: 'さし出すのは、煮えてからだ。\n火かげんを、おぼえたんでな！' },
    ball: { who: 'marco', face: 'win', text: '腹いっぱい、食ったからな！\nきょうは、いくらでも蹴れるぞ！' },
    after: {
      win: [
        { who: 'marco', face: 'in-check', text: 'じっくり煮こんだのに、\nまた、食われちまった！' },
        { who: 'marco', face: 'win', text: 'がはは！ 食いっぷりじゃ、\nおまえにかなわん！' },
      ],
      loss: [
        { who: 'marco', face: 'win', text: 'どうだ、うまかったか！\nあつあつの、できたてだ！' },
        { who: 'marco', face: 'smile', text: 'くやしいか？ なら、\nおかわりだ！' },
      ],
      draw: [{ who: 'marco', face: 'thinking', text: '引き分けだと？ 鍋も腹も、\nちょうど、空っぽだな。' }],
    },
    chats: [
      [
        { who: 'marco', face: 'smile', text: 'あいつ、とうとう本気を\n貸したのか！ おまえにだけ！' },
        { who: 'frank', face: 'thinking', text: 'ぼく、かえさなきゃ\nいけないかな？' },
        { who: 'marco', face: 'win', text: 'がはは！ なんどでも指せ。\nそれが、いちばんの返し方だ！' },
      ],
      [
        { who: 'marco', face: 'thinking', text: '新しいパスタを考えたぞ。\nその名も、フランク風だ。' },
        { who: 'frank', face: 'win', text: 'ほんと！？\nなにが入ってるの？' },
        { who: 'marco', face: 'win', text: 'ぜんぶだ！ がはは！' },
      ],
      [
        { who: 'marco', face: 'check', text: '攻める前に、みんなを呼ぶ。\n食卓も盤も、いっしょだ。' },
        { who: 'frank', face: 'smile', text: 'ひとりで食べても、\nさみしいもんね。' },
        { who: 'marco', face: 'in-check', text: '……おまえ、いいこと言うな。\nもう一杯、食ってけ！' },
      ],
    ],
  },
  rino: {
    hello: [
      { who: 'rino', face: 'win', text: 'フランク！ ひさしぶり！\nその手帳、また借りていい？' },
      { who: 'frank', face: 'in-check', text: 'だ、だめー！' },
      { who: 'rino', face: 'smile', text: 'あはは、うそうそ！ こんどは、\n盤の上で、つかまえてやるよ！' },
    ],
    idle: { who: 'rino', face: 'smile', text: 'お、来た来た！\nこんどは、おれが追っかける番！' },
    duel: { who: 'rino', face: 'check', text: 'ねらいは、1つじゃないぜ。\nにげ道も、ふさいどくからね！' },
    ball: { who: 'rino', face: 'win', text: '足の速さは、まえのまま。\nしつこさは、まえの3倍だぜ！' },
    after: {
      win: [
        { who: 'rino', face: 'in-check', text: 'ええっ！ ふさいだのに、\nどこから出たんだよ！？' },
        { who: 'rino', face: 'win', text: 'あははは！ やっぱり、\nきみがいちばん、おもしろいや！' },
      ],
      loss: [
        { who: 'rino', face: 'win', text: 'へへっ、行き止まりー！\nこの町、そういう所だろ？' },
        { who: 'rino', face: 'smile', text: 'でも、あと1つ道があったら、\nにげられてたなあ。もう一回！' },
      ],
      draw: [{ who: 'rino', face: 'thinking', text: 'ひきわけ！？ どっちも、\nつかまらなかったかー！' }],
    },
    chats: [
      [
        { who: 'rino', face: 'check', text: 'な、言っただろ？ やっぱり、\nわざとだったんだ、あのスキ！' },
        { who: 'frank', face: 'smile', text: '本気の兄ちゃんはね、\nスキが、いっこも無いんだよ。' },
        { who: 'rino', face: 'in-check', text: 'うへえ……。聞いただけで、\n足がもつれそう。' },
      ],
      [
        { who: 'rino', face: 'smile', text: 'おれね、レモの舟を\nこがせてもらったんだ！' },
        { who: 'frank', face: 'win', text: 'すごい！ じょうずにできた？' },
        { who: 'rino', face: 'in-check', text: '……まわった。\nずーっと、その場で、まわった。' },
      ],
      [
        { who: 'rino', face: 'thinking', text: 'ねらいを、2つにするだろ？\nすると、返事がおっつかない。' },
        { who: 'frank', face: 'check', text: 'そのあいだに、にげ道を\nふさぐんだね！' },
        { who: 'rino', face: 'in-check', text: 'わあっ、しーっ！\nそこ、ひみつのとこ！' },
      ],
    ],
  },
  gianluigi: {
    hello: [
      { who: 'gianluigi', face: 'smile', text: '……来たか。\n待っていた。' },
      { who: 'gianluigi', face: 'check', text: '門のうしろに、道を作った。\nポーン1つ分の、細い道だ。' },
    ],
    idle: { who: 'gianluigi', face: 'smile', text: '……おまえか。\nすわれ。' },
    duel: { who: 'gianluigi', face: 'check', text: '守って、終わりではない。\n小さい1歩を、止めてみろ。' },
    ball: { who: 'gianluigi', face: 'check', text: '何度でも、拾う。\n……根くらべだ。' },
    after: {
      win: [
        { who: 'gianluigi', face: 'in-check', text: '……また、開けられたか。' },
        { who: 'gianluigi', face: 'smile', text: 'くやしいものだな。\n……よい気分だ。' },
      ],
      loss: [
        { who: 'gianluigi', face: 'thinking', text: '門は、閉まったままだ。' },
        { who: 'gianluigi', face: 'smile', text: '……だが、おまえの足音は、\nすぐそこまで来ていた。' },
      ],
      draw: [{ who: 'gianluigi', face: 'thinking', text: '引き分け、か。\n……門が、半分開いたな。' }],
    },
    chats: [
      [
        { who: 'gianluigi', face: 'thinking', text: '兄は、もう、\n待つ目をしていまい。' },
        { who: 'gianluigi', face: 'smile', text: '待っていた相手が、\n来たのだからな。' },
        { who: 'frank', face: 'thinking', text: 'それって……ぼくのこと？' },
        { who: 'gianluigi', face: 'smile', text: 'ほかに、だれがいる。' },
      ],
      [
        { who: 'frank', face: 'smile', text: 'ジャンルイジ、しっぽ、\nちょっとゆれてるよ？' },
        { who: 'gianluigi', face: 'in-check', text: '……風だ。' },
        { who: 'frank', face: 'win', text: '風、ふいてないよ！' },
      ],
      [
        { who: 'gianluigi', face: 'check', text: 'さいごに勝つのは、\nいちばん小さい駒だ。' },
        { who: 'frank', face: 'smile', text: 'ポーンだね！' },
        { who: 'gianluigi', face: 'smile', text: 'だから、粗末にするな。\n……育てろ。' },
      ],
    ],
  },
  andrea: {
    seated: true,
    hello: [
      { who: 'andrea', face: 'smile', text: '……足音で、わかった。' },
      { who: 'andrea', face: 'thinking', text: 'まだ、見せていない指し方が\n……ある。' },
    ],
    idle: { who: 'andrea', face: 'smile', text: '……すわるか。' },
    duel: { who: 'andrea', face: 'thinking', text: '……きみの行ける所を、\n1つずつ、静かにしまっていく。' },
    ball: { who: 'andrea', face: 'thinking', text: '……落ちるまで、長い。\nそのほうが、いい。' },
    after: {
      win: [
        { who: 'andrea', face: 'in-check', text: '……見えなかった。' },
        { who: 'andrea', face: 'smile', text: '見えない手は、\n……うれしい。' },
      ],
      loss: [
        { who: 'andrea', face: 'thinking', text: '……静かな一局だった。' },
        { who: 'andrea', face: 'smile', text: 'つぎは、ちがう道から\n来てほしい。' },
      ],
      draw: [{ who: 'andrea', face: 'smile', text: '……答えは、\n1つではないらしい。' }],
    },
    chats: [
      [
        { who: 'frank', face: 'win', text: '兄ちゃんと、\n本気で指したんだよ！' },
        { who: 'andrea', face: 'thinking', text: '……知っている。' },
        { who: 'frank', face: 'in-check', text: 'えっ、どうして！？' },
        { who: 'andrea', face: 'smile', text: '目が、少し遠くを\n見るようになった。' },
      ],
      [
        { who: 'andrea', face: 'thinking', text: '…………。' },
        { who: 'frank', face: 'thinking', text: '…………。' },
        { who: 'frank', face: 'in-check', text: 'ぷはあ！ だまってるのって、\nむずかしい！' },
        { who: 'andrea', face: 'smile', text: '……いまのは、長かった。' },
      ],
      [
        { who: 'andrea', face: 'thinking', text: '取らない。急がない。\n……道だけを、見る。' },
        { who: 'frank', face: 'check', text: 'そうすると、だんだん\n動けなくなるんだ……。' },
        { who: 'andrea', face: 'smile', text: '……よく、見ている。' },
      ],
    ],
  },
};

/** 本気でいくか、いつもの強さか。null は、やめる */
const either = (sub: string): Choice<boolean | null>[] => [{ label: '本気で勝負！', sub, value: true }, { label: 'いつもの強さで', value: false }, { label: 'またあとで', value: null }];
export const HOW_DUEL = either('ヒントも、待ったも、ありません');
export const HOW_BALL = either('縮む輪は、出ません');

/** ローマの兄。庭で話すとき */
export const BROTHER: Pick<Summer, 'chats' | 'ball'> = {
  ball: { who: 'daniele', face: 'check', text: 'じゃあ、数えるのをやめるな。\nどこまでも、続くぞ。' },
  chats: [
    [
      { who: 'daniele', face: 'smile', text: 'ルカから、手紙だ。「クイーンを、\nがまんできるようになったよ！」' },
      { who: 'frank', face: 'win', text: 'ほんとかなあ！' },
      { who: 'daniele', face: 'win', text: '自分の目で、たしかめてこい。\n駅は、いつでも開いてる。' },
    ],
    [
      { who: 'frank', face: 'thinking', text: '兄ちゃん、あのめがねは、\nもう、かけないの？' },
      { who: 'daniele', face: 'smile', text: '城の上に、置いてある。\nあれは、相手がいるときだけだ。' },
    ],
    [
      { who: 'daniele', face: 'thinking', text: 'みんな、おまえと指してから、\n練習ばかりしているらしい。' },
      { who: 'frank', face: 'in-check', text: 'じゃあ、ぼくも\n練習しなきゃ！' },
      { who: 'daniele', face: 'win', text: 'いちばんの練習を、教えようか。\n……会いに行くことだ。' },
    ],
  ],
};
