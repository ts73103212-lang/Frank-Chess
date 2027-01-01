// 旅で会う犬たち。どの街にも同じ形で効く「その子らしさ」を、ここに集める。
// 対局中のことばと席は foes.ts（兄とねこ）と、街の index.ts（友だち）にある。
import type { SpecialKind } from '../lifting/core';

export interface Friend {
  name: string;
  /** リフティングの得意技と、出たときの名前 */
  trick: SpecialKind;
  /**
   * 本気のリフティングで返してくる回数のまん中。本気のチェスの強さに比例（本人の希望「40から70回程度」、2027-01-01）。
   * もとの点は、計算どうしの対局から: ルカ1615・アーレ1700・ファビオ1756・マルコ1931・リーノ2084・ジャンルイジ2121・アンドレア2576・ダニエレ2851
   */
  keep: number;
  call: string;
  /** 得意技がそろったときと、2点負けているとき（本気の勝負だけ）のひとこと */
  armed: string;
  roused: string;
  /** 別れぎわにくれる、小さな駒。城の門のくぼみに入る */
  piece?: string;
  /** 得意技の光の色。中心から外へ */
  glow: readonly [string, string, string];
}
export const FRIENDS: Record<string, Friend> = {
  daniele: { name: 'ダニエレ', trick: 'tempo', keep: 70, call: '兄の緩急！', armed: '次は、ひと味ちがうぞ。', roused: '……いい足だ。もう、手は抜かない。', glow: ['#7fb0ff', '#cfe0ff', '#ffffff'] },
  luca: { name: 'ルカ', piece: '赤いルーク', trick: 'header', keep: 40, call: 'きらきらヘディング！', armed: '見てて見てて、すごいのいくよ！', roused: 'わあ、強い！ ぼくも、ぜんぶ出す！', glow: ['#ff8a3c', '#ffe08a', '#ffffff'] },
  fabio: { name: 'ファビオ', piece: '銀のルーク', trick: 'absorb', keep: 43, call: 'ぴたりと吸収！', armed: 'どんな球でも、おれが止める。', roused: 'ここからが、キャプテンの仕事だ。', glow: ['#8fd0ff', '#e6f4ff', '#ffffff'] },
  ale: { name: 'アーレ', piece: '紫のナイト', trick: 'rainbow', keep: 42, call: '虹の軌道！', armed: '空に、一本ひいてみせよう。', roused: '……うん。絵になってきた。', glow: ['#c58bff', '#ffc4e8', '#fff3b0'] },
  marco: { name: 'マルコ', piece: '深紅のビショップ', trick: 'bullet', keep: 48, call: '地をはう一撃！', armed: '低いのが、いくぞ。', roused: 'がはは！ 腹に力が入ってきた！', glow: ['#ff6a4a', '#ffc0a0', '#ffffff'] },
  rino: { name: 'リーノ', piece: '緑のポーン', trick: 'quick', keep: 51, call: 'ちょこまかテンポ！', armed: 'ついてこれる？', roused: 'まだまだ！ 足はとまらないよ！', glow: ['#5fd68a', '#d6ffd9', '#ffffff'] },
  gianluigi: { name: 'ジャンルイジ', piece: '青いキング', trick: 'rescue', keep: 52, call: '奇跡の救出！', armed: '……ここは、通さない。', roused: '最後の一球まで、わからない。', glow: ['#6aa8ff', '#d5e6ff', '#ffffff'] },
  andrea: { name: 'アンドレア', piece: '金のクイーン', trick: 'float', keep: 63, call: '止まる時間', armed: '……見えた。', roused: '……もう一手、先へ行こう。', glow: ['#ffcf5a', '#fff0c0', '#ffffff'] },
};
/** 得意技が飛んでいる間の案内 */
export const TRICK_TIPS: Record<SpecialKind, string> = {
  spin: '大きく曲がるよ！',
  tempo: 'はじめはゆっくり、あとから速い！',
  header: '頭から、まっすぐ来るよ！',
  absorb: '足もとで止めた。つぎの動きを見て！',
  rainbow: '高い高い虹。落ちてくるまで待って！',
  bullet: '低くて速い！ 影をよく見て！',
  quick: 'しばらく、テンポが速くなるよ！',
  rescue: '拾われた！ ゆっくり落ちてくるよ',
  float: '空で止まる。輪が閉じるまで待って！',
};
