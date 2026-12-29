// 対局中の助言と説明の言葉。局面の読みはAI、言い方はここ。

import { LOST_CP, type MoveJudge, type Suggestion, type SuggestTag, type Threat, type TryGrade, type TurningPoint } from '../chess/types';
import { PIECE_NAME } from './board2d';

export function threatText(t: Threat | null): string {
  if (!t) return 'いまのところ、大きな狙いはなさそうだ。\n自分の作戦を進めよう。';
  const a = PIECE_NAME[t.attacker], v = t.targets.map((x) => PIECE_NAME[x.type]);
  if (t.kind === 'mate') return t.mateIn && t.mateIn > 1 ? `気をつけろ。${a}から始まる\nチェックメイトを狙われている。` : `あぶない！ 次に${a}で、\nチェックメイトを狙われている。`;
  if (t.kind === 'fork' && v.length > 1) return `${a}が、${v[0]}と${v[1]}を\nいっぺんに狙っている。`;
  if (t.kind === 'promotion') return 'あのポーンが、もうすぐ奥まで届く。\nクイーンになる前に止めよう。';
  if (t.kind === 'check') return `${a}で、チェックをかけてくるつもりだ。\n逃げ道はあるか？`;
  return v.length ? `${a}が、フランクの${v[0]}を狙っている。` : `${a}の動きに、気をつけよう。`;
}

const WHY: Record<SuggestTag, string> = {
  mate: 'これで、チェックメイトにできるぞ。',
  'win-piece': 'この取り合いは、こっちが得だ。',
  check: '相手のキングに、チェックをかけられる。',
  escape: '狙われている駒を、逃がしてあげよう。',
  defend: '味方を守ってあげられる。',
  fork: '2つの駒を、いっぺんに狙えるぞ。',
  develop: 'まだ寝ている駒を、外へ連れ出そう。',
  castle: 'キングを、安全な場所へ移せる。',
  center: '盤のまんなかに、顔を出そう。',
  promote: 'ポーンが、生まれ変われるぞ。',
  attack: '相手の陣地に、近づいていける。',
  solid: 'あわてず、形を整える手だ。',
};
export function suggestText(s: Suggestion, piece: string, second: boolean): string {
  if (!second) return s.mateIn !== undefined && s.mateIn > 0 && s.mateIn <= 2 ? `大きなチャンスだ。\nこの${piece}を、よく見てごらん。` : `この${piece}に、いい手がありそうだ。\nどこへ動かす？`;
  return WHY[s.tags[0] ?? 'solid'];
}

/** 先生が止めたあと「どこがあぶない？」への答え */
export function warnText(j: MoveJudge, reply: { piece: string; captured?: string } | null): string {
  if (j.allowsMateIn !== undefined && j.allowsMateIn <= 2) return 'キングのまわりだ。\nこのままだと、詰まされてしまうかもしれない。';
  if (reply?.captured) return `${reply.piece}に、${reply.captured}を取られそうだぞ。`;
  return '相手の次の一手を、想像してごらん。';
}

export function turningText(t: TurningPoint, n: number, total: number): string {
  const no = Math.floor(t.ply / 2) + 1, head = total > 1 ? `分かれ道 ${n}/${total}。${no}手目だ。` : `分かれ道は、${no}手目だ。`;
  const why = {
    'allowed-mate': 'この後、詰まされてしまった。',
    'missed-mate': 'じつは、詰みのチャンスがあった。',
    'hung-piece': 'この後、大事な駒を取られてしまった。',
    'missed-capture': '取れる駒を、見のがしていた。',
    fork: 'この後、2つの駒をいっぺんに狙われた。',
    positional: 'ここから、流れが変わっていった。',
  }[t.theme];
  return `${head}\n${why}\n別の手を、試してごらん。`;
}

const GRADE_TEXT: Record<TryGrade, string> = {
  best: 'それだ！ いちばんいい手だぞ。\nこれなら、流れは変わっていた。',
  good: 'いい手だ。\nこれでも、じゅうぶん戦えた。',
  okay: '悪くない。\nでも、もっといい手がありそうだ。',
  'same-mistake': 'それだと、また同じことになりそうだ。\nもう一回、見てごらん。',
  worse: 'うーん、それは少し苦しい。\nもう一回、見てごらん。',
};
/** 大きく負けている場面では「流れは変わっていた」と言えない。ねばり方をほめる */
const HOLD_TEXT: Partial<Record<TryGrade, string>> = {
  best: 'それだ！ いちばんいい手だぞ。\n苦しいときほど、駒を大事にな。',
  good: 'いい手だ。\nこうしてねばれば、チャンスは来る。',
};
export const gradeText = (g: TryGrade, bestCp: number): string => (bestCp < LOST_CP && HOLD_TEXT[g]) || GRADE_TEXT[g];
