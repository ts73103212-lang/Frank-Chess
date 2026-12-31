// 盤の向こうにすわる相手。名前・席・声・対局中のひとことを、ここに集める。
// 文章は長くしない。考えている間に読み終わるくらいにする。
import type { OpponentId } from '../core/save';
import type { VenueId } from '../world/townmap';
import type { BgmName } from '../audio/audio';
import { MATCH_SAY, WARN } from './rome';

export interface Foe {
  id: OpponentId;
  name: string;
  /** 大写しの帯の色 */
  color: string;
  /** いる街。無ければローマ */
  city?: string;
  /** いつもの席。フリーバトルも、ここで指す */
  venue: VenueId;
  /** 対局の曲。<曲>_hot もあれば、緊張するほど重なる。無ければ、ねこはねこの曲、犬はいつもの対局の曲 */
  bgm?: BgmName;
  /** すわる高さ(m)。兄は石のいす、ティトは柱の輪切り、アドリアーノは地面 */
  seatY: number;
  /** 真上から見る画面で顔を映すための、すわったときの頭の高さ(m) */
  headY: number;
  say: Record<'start' | 'capture' | 'captured' | 'check' | 'checked' | 'behind' | 'ahead', readonly string[]>;
  lines: {
    /** 指しかけの局を開いたとき */
    mine: string;
    foe: string;
    /** 動かせない駒を押したとき。save はチェックされている間 */
    save: string;
    stuck: string;
    undo: string;
    /** 長く考えているとき */
    slow: string;
  };
  /** 危ない手の前の、ひと呼吸。兄がいない席では、フランクが兄のことばを思い出す */
  warn: { who: 'frank' | 'daniele'; text: string };
}

/** 兄のいない席での、危ない手の前の声かけ。どの街の相手にも使う */
export const REMEMBER = { who: 'frank', text: '「指すまえに、もう一回だけ見てごらん」\n……って、兄ちゃんが言ってたっけ。' } as const;

/** ローマの分。ほかの街の相手は、街のファイルが読みこまれたときに加わる（cities/index.ts） */
export const FOES: Record<OpponentId, Foe> = {
  daniele: {
    id: 'daniele', name: 'ダニエレ', color: '#313a68', venue: 'garden', seatY: 0.2845, headY: 0.98,
    say: MATCH_SAY,
    lines: { mine: '続きからだ。フランクの番だぞ。', foe: '続きからだ。おれの番だったな。', save: '先に、キングを助けてあげよう。', stuck: 'その駒は、いまは動けないな。', undo: 'いいぞ。もう一度考えてごらん。', slow: 'ゆっくりでいい。待ってるからな。' },
    warn: { who: 'daniele', text: WARN },
  },
  tito: {
    id: 'tito', name: 'ティト', color: '#c8571b', venue: 'tito', seatY: 0.5, headY: 0.98,
    say: {
      start: ['どっからでも来な！', 'さあ、試合開始だぜ。'],
      capture: ['いただき！', 'すきあり！'],
      captured: ['うにゃっ！？', 'い、いまのは、あげたんだ。', 'それ、おれの！'],
      check: ['チェックだぜ。どうする？', 'キングに、つめがとどくぞ。'],
      checked: ['ひゃっ。', 'うそだろ！？'],
      behind: ['あれ？ こんなはずじゃ……', 'しっぽが、ふくらんできた……。'],
      ahead: ['コロッセオの王は、おれだからな！', 'なかなかやるけど、まだまだ。'],
    },
    lines: { mine: '続きからだ。おまえの番だぜ。', foe: '続きからだ。おれの番だな。', save: '先に、キングを助けなよ。', stuck: 'その駒は、いまは動けないぜ。', undo: 'いいぜ。もう一回だけな。', slow: 'ふわあ……。昼寝しちゃうぞ。' },
    warn: REMEMBER,
  },
  adriano: {
    id: 'adriano', name: 'アドリアーノ', color: '#465a78', venue: 'gate', seatY: 0, headY: 1.1,
    say: {
      start: ['……では、はじめよう。', '急がんでいい。石は、待つのに慣れている。'],
      capture: ['……いただこう。', 'その駒は、もらっておく。'],
      captured: ['ほう。', '……見えていたか。', 'む。'],
      check: ['チェックだ。あわてるな、道はある。', '王に、手がとどいたぞ。'],
      checked: ['ほう、チェックか。', '……いい目をしている。'],
      behind: ['……ひげが、ふるえた。いつ以来かな。', 'これは、門が鳴るかもしれん。'],
      ahead: ['まだ、終わってはおらんぞ。', '困ったら、仲間の多いほうを見なさい。'],
    },
    lines: { mine: '続きだな。おまえの番だ。', foe: '続きだな。わしの番だ。', save: '先に、王を助けなさい。', stuck: 'その駒は、いまは動けん。', undo: 'よかろう。もう一度、見てみなさい。', slow: '急がんでいい。門は、逃げん。' },
    warn: REMEMBER,
  },
};
