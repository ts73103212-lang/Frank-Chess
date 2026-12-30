// チェス入門と教室の問題。盤の形と言葉だけをここに置く。

import type { Color, PieceType, Square } from '../chess/types';

const sq = (n: string): Square => n.charCodeAt(0) - 97 + (Number(n[1]) - 1) * 8;
const sqs = (s: string): Square[] => s.split(' ').filter(Boolean).map(sq);

/** 駒を1つだけ動かして、チーズを集める */
export interface CollectStep {
  kind: 'collect';
  text: string;
  piece: PieceType;
  at: Square;
  cheese: Square[];
  /** 味方のポーン。とびこえられるのはナイトだけ */
  walls?: Square[];
  /** 取れる相手の駒 */
  foes?: Square[];
  done: string;
  /** この手数を超えたら、道すじを見せる */
  par: number;
}
export type Goal =
  | { type: 'escape'; ways: ('move' | 'block' | 'capture')[] }
  /** in: 何手でメイトにするか。2 なら、相手の返事のあとにもう一手 */
  | { type: 'mate'; in?: 1 | 2 | 3 }
  | { type: 'move'; ok: string[] };
/** 本物のルールで動く局面 */
export interface PositionStep {
  kind: 'position';
  text: string;
  fen: string;
  goal: Goal;
  /** 何度か失敗したら見せる道すじ */
  hint: string;
  done: string;
  /** 2手以上の問題で、相手が返事をするたびの言葉 */
  mid?: readonly string[];
  /** うまくいかなかった手への言葉。キーは uci か * */
  wrong?: Record<string, string>;
  marks?: Square[];
}
export type LessonStep = CollectStep | PositionStep;

export interface LessonDef {
  id: string;
  group: 'basic' | 'special' | 'puzzle';
  name: string;
  about: string;
  steps: LessonStep[];
}

export const LESSONS: LessonDef[] = [
  {
    id: 'rook', group: 'basic', name: 'ルーク', about: 'まっすぐ、どこまでも',
    steps: [{ kind: 'collect', piece: 'r', at: sq('a1'), cheese: sqs('a5 g5'), par: 2, text: 'ルークは、たてと横へまっすぐ。\nどこまでも行ける。チーズを集めてごらん。', done: 'そうだ。広い道が大好きな駒さ。' }],
  },
  {
    id: 'bishop', group: 'basic', name: 'ビショップ', about: 'ななめに、すいすい',
    steps: [{ kind: 'collect', piece: 'b', at: sq('c1'), cheese: sqs('g5 e7'), par: 2, text: 'ビショップは、ななめだけ。\nはじめに立った色のマスから、ずっと出ない。', done: 'うまい。2匹そろうと、とても頼もしい。' }],
  },
  {
    id: 'queen', group: 'basic', name: 'クイーン', about: 'ルークとビショップを合わせた力',
    steps: [{ kind: 'collect', piece: 'q', at: sq('d1'), cheese: sqs('h5 b5 b8'), par: 3, text: 'クイーンは、まっすぐも、ななめも。\nいちばん強い。だから、取られると痛いぞ。', done: 'いい走りだ。うれしくても、飛び出しすぎるなよ。' }],
  },
  {
    id: 'knight', group: 'basic', name: 'ナイト', about: 'ひとりだけ、とびこえられる',
    steps: [{ kind: 'collect', piece: 'n', at: sq('g1'), walls: sqs('e2 f2 g2 h2'), cheese: sqs('f3 e5 d7'), par: 3, text: 'ナイトは、2マス進んで1マス曲がる。\n前に仲間がいても、とびこえていくぞ。', done: 'ぴょん、ぴょん、とな。くせ者だろう？' }],
  },
  {
    id: 'king', group: 'basic', name: 'キング', about: '一歩ずつ。いちばん大事な駒',
    steps: [{ kind: 'collect', piece: 'k', at: sq('e1'), cheese: sqs('f2 e3'), par: 2, text: 'キングは、まわりへ1マスだけ。\nつかまったら負けの、いちばん大事な駒だ。', done: 'ゆっくりでいい。王さまだからな。' }],
  },
  {
    id: 'pawn', group: 'basic', name: 'ポーン', about: '前へ進み、ななめに取る',
    steps: [
      { kind: 'collect', piece: 'p', at: sq('e2'), cheese: sqs('e4 e5'), par: 2, text: 'おまえの首にいる、ポーンだ。前へ1マス。\n最初の一歩だけは、2マス進んでもいい。', done: 'うしろへは、下がれない。勇かんな駒だ。' },
      { kind: 'collect', piece: 'p', at: sq('d4'), foes: sqs('e5 d6'), cheese: sqs('e5 d6'), par: 2, text: 'おもしろいのは、取るときだ。\nポーンは、ななめ前の相手だけを取れる。', done: '進むのは前、取るのはななめ。もう忘れないな。' },
    ],
  },
  {
    id: 'check', group: 'basic', name: 'チェック', about: 'キングを助ける、3つの方法',
    steps: [
      {
        kind: 'position', fen: 'R3r3/6k1/8/8/8/8/5P2/2B1K3 w - - 0 1', goal: { type: 'escape', ways: ['move', 'block', 'capture'] }, hint: 'a8e8',
        text: '相手のルークが、キングを狙っている。「チェック」だ。\n逃げる・間に入る・取る。3つとも見つけてごらん。',
        done: 'ぜんぶ見つけたな。\nチェックされたら、この3つを思い出せばいい。',
      },
    ],
  },
  {
    id: 'mate', group: 'basic', name: 'チェックメイト', about: '逃げ道がなくなったら、勝ち',
    steps: [
      {
        kind: 'position', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', goal: { type: 'mate' }, hint: 'a1a8',
        text: 'チェックされて、助ける方法が1つもない。\nそれが「チェックメイト」。あと一手で勝てるぞ。',
        done: '見事だ！ 自分のポーンにふさがれて、\nキングは逃げられない。',
        wrong: { '*': '相手のキングは、ポーンの後ろから出られない。\n横から、まっすぐ狙える駒はないか？' },
      },
      {
        kind: 'position', fen: '7k/8/5K2/8/8/8/6Q1/8 w - - 0 1', goal: { type: 'mate' }, hint: 'g2g7',
        text: '今度は、キングとクイーンで力を合わせよう。\n一手で、チェックメイトだ。',
        done: 'それだ。クイーンの後ろに、キングがついている。\nだから、だれにも取れない。',
        wrong: {
          g2g6: 'おっと。相手はチェックじゃないのに、動けない。\nこれは引き分け「ステイルメイト」。もう一度だ。',
          '*': '相手のキングに、ぐっと近づいてごらん。\nうしろに味方がいれば、取られない。',
        },
      },
    ],
  },
  {
    id: 'castle', group: 'special', name: 'キャスリング', about: 'キングとルークが、いっぺんに動く',
    steps: [
      {
        kind: 'position', fen: 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 0 1', goal: { type: 'move', ok: ['e1g1', 'e1c1'] }, hint: 'e1g1',
        text: 'キングを2マス横へ。すると、ルークが反対側へ来る。\n「キャスリング」だ。やってごらん。',
        done: 'いいぞ。キングもルークも、まだ動いていないこと。\n間に駒がないこと。それと、チェックされていないこと。',
        wrong: { '*': 'キングを押して、2マス横を選んでごらん。' },
      },
    ],
  },
  {
    id: 'passant', group: 'special', name: 'アンパッサン', about: '通りすぎたポーンを取る',
    steps: [
      {
        kind: 'position', fen: '4k3/pp3ppp/8/3pP3/8/8/PP3PPP/4K3 w - d6 0 1', goal: { type: 'move', ok: ['e5d6'] }, hint: 'e5d6',
        text: '黒のポーンが、いま2マス進んで横に並んだ。\nその直後だけ、1マス進んだつもりで取れるんだ。',
        done: 'それが「アンパッサン」。\n使えるのは、並ばれたすぐ次の一手だけだぞ。',
        wrong: { '*': 'e5のポーンを、ななめ前へ。黒のポーンのうしろだ。' },
      },
    ],
  },
  {
    id: 'promote', group: 'special', name: '昇格', about: 'いちばん奥で、生まれ変わる',
    steps: [
      {
        kind: 'position', fen: '8/P6k/8/8/8/8/6PP/6K1 w - - 0 1', goal: { type: 'move', ok: ['a7a8q', 'a7a8r', 'a7a8b', 'a7a8n'] }, hint: 'a7a8q',
        text: 'ポーンが、いちばん奥まで届くと……\n好きな駒に生まれ変われる。何になりたい？',
        done: 'いちばん小さな駒が、いちばん遠くまで歩いたごほうびだ。',
        wrong: { '*': 'a7のポーンが、あと一歩だぞ。' },
      },
    ],
  },
  {
    id: 'stalemate', group: 'special', name: 'ステイルメイト', about: '勝っていても、引き分けになる形',
    steps: [
      {
        kind: 'position', fen: '7k/5K2/8/6Q1/8/8/8/8 w - - 0 1', goal: { type: 'mate' }, hint: 'g5g7',
        text: '勝てる局面だ。でも、近くに落とし穴がある。\nチェックメイトにできるか？',
        done: 'よく見えていたな。最後の一手ほど、ゆっくりだ。',
        wrong: {
          g5g6: 'チェックじゃないのに、動ける場所がない。\n「ステイルメイト」。引き分けになってしまう。',
          '*': 'あわてなくていい。\nチェックになる手を、さがしてごらん。',
        },
      },
    ],
  },
];

export const BASIC = LESSONS.filter((l) => l.group === 'basic');

/** 駒1つだけの盤での行き先。walls は通れず、foes は取れる */
export function reach(piece: PieceType, at: Square, walls: readonly Square[], foes: readonly Square[], color: Color = 'w'): { to: Square; capture: boolean }[] {
  const out: { to: Square; capture: boolean }[] = [], f0 = at & 7, r0 = at >> 3;
  const add = (f: number, r: number): boolean => {
    if (f < 0 || f > 7 || r < 0 || r > 7) return false;
    const to = r * 8 + f;
    if (walls.includes(to)) return false;
    const capture = foes.includes(to);
    out.push({ to, capture });
    return !capture;
  };
  const line = (dirs: number[][], n = 8) => {
    for (const [df, dr] of dirs) for (let i = 1; i <= n && add(f0 + df * i, r0 + dr * i); i++);
  };
  const R = [[1, 0], [-1, 0], [0, 1], [0, -1]], B = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  if (piece === 'r') line(R);
  else if (piece === 'b') line(B);
  else if (piece === 'q') line([...R, ...B]);
  else if (piece === 'k') line([...R, ...B], 1);
  else if (piece === 'n') for (const [a, b] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) add(f0 + a, r0 + b);
  else {
    const d = color === 'w' ? 1 : -1, one = at + 8 * d, two = at + 16 * d;
    const free = (s: Square) => s >= 0 && s < 64 && !walls.includes(s) && !foes.includes(s);
    if (free(one)) {
      out.push({ to: one, capture: false });
      if (r0 === (color === 'w' ? 1 : 6) && free(two)) out.push({ to: two, capture: false });
    }
    for (const df of [-1, 1]) {
      const f = f0 + df, r = r0 + d, to = r * 8 + f;
      if (f >= 0 && f < 8 && r >= 0 && r < 8 && foes.includes(to)) out.push({ to, capture: true });
    }
  }
  return out;
}

/** 残りのチーズを全部集める最短の道 */
export function shortest(s: CollectStep, at = s.at, cheese: readonly Square[] = s.cheese, foes: readonly Square[] = s.foes ?? []): Square[] | null {
  type N = { at: Square; left: number; path: Square[] };
  const seen = new Set<string>(), full = (1 << cheese.length) - 1;
  let q: N[] = [{ at, left: full, path: [] }];
  for (let d = 0; d < 8; d++) {
    const nx: N[] = [];
    for (const n of q) {
      if (n.left === 0) return n.path;
      const eaten = cheese.filter((_, i) => !(n.left & (1 << i)));
      for (const t of reach(s.piece, n.at, s.walls ?? [], foes.filter((f) => !eaten.includes(f)))) {
        const i = cheese.indexOf(t.to), left = i >= 0 ? n.left & ~(1 << i) : n.left, k = `${t.to}|${left}`;
        if (seen.has(k)) continue;
        seen.add(k);
        nx.push({ at: t.to, left, path: [...n.path, t.to] });
      }
    }
    q = nx;
  }
  return null;
}
