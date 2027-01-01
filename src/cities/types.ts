// 街ひとつ分の約束。街を作るときは、src/cities/<街>/index.ts がこの形の `city` を1つ出すだけでよい。
// 進み方・記録・地図・手帳・切符と列車は、journey.ts とまわりの仕組みが受け持つ。
import type { BgmName } from '../audio/audio';
import type { CatBase, Coat } from '../characters/coat';
import type { DogId } from '../characters/dog';
import type { MatchEnd } from '../match/match';
import type { Foe } from '../data/foes';
import type { Odds, StoryGame } from '../data/storyGames';
import type { LiftField } from '../game/lift';
import type { IconName } from '../ui/dom';
import type { Sketch } from '../ui/streetmap';
import type { Line } from '../ui/talk';
import type { AlleyKind } from '../characters/alleyCats';
import type { LightLook } from '../world/lights';
import type { Life } from '../world/toys';
import type { AreaName, VenueId } from '../world/townmap';
import type { Journey } from './journey';

type MatchResult = MatchEnd['result'];
export type P3 = { area: AreaName; x: number; z: number; yaw: number };
/** 立てる所か、見取り図の点の名前 */
export type Where = string | readonly [number, number];

/** 手帳に書く物。gourmet 4つ、story（建物と風景）4つ、play 1つが目安 */
export interface Find {
  /** 全部の街で重ならない名前。街の id をはじめに付ける（bari_focaccia） */
  id: string;
  kind: 'gourmet' | 'story' | 'play';
  name: string;
  /** 2文まで。本当のことだけを書く（出典は docs/cities/<街>.md） */
  text: string;
  hint: string;
}

/** 近づくと調べられる物 */
export interface CityPlace {
  id: string;
  area: AreaName;
  at: Where;
  /** ボタンが出る距離(m)。歩ける範囲から物までの間も入れる */
  r: number;
  /** 印の高さ(m) */
  h: number;
  label: string;
  icon: IconName;
  say: Line[];
  /** 手帳に書く物の id */
  find?: string;
  /** 近づくまで印を出さない */
  quiet?: boolean;
  /** 話のかわりにすること。true を返すと、say と手帳へ進む */
  run?: (j: Journey) => Promise<boolean> | boolean;
}

/**
 * 夏のラジオ。どの街でも、窓辺か店先で、同じ赤いラジオが鳴っている。
 * 声は中継の切れはしだけで、だれのことかも、何の大会かも言わない。フランクも答えは言わず、ほんの少しだけ、においをかぎつける。
 * 七つの街の声が、旅の終わりに1つにつながる
 */
export interface Radio {
  area: AreaName;
  /** 置く所。歩ける範囲の、すぐ外 */
  at: readonly [number, number];
  /** 向き。0 が手前（南） */
  yaw?: number;
  /** もとからある台（たる、店の台）の上に置くときの、台の高さ(m)。省くと、丸いすを置く */
  on?: number;
  /** ラジオの声。1〜3枚。数字と名字は出さない。うしろに書いた歓声やため息が、その1枚といっしょに鳴る */
  voice: readonly (readonly [text: string, crowd?: 'goal' | 'aww'])[];
  /** そのあとの、フランクのひとこと */
  frank: Line;
  /** まだ聞いていないときに、手帳に出る手がかり */
  hint: string;
}

interface TaskBase {
  id: string;
  /** 画面の上に出る行き先。13文字まで */
  goal: string;
  /** 先にすませておく用事 */
  needs?: readonly string[];
}
export type Task = TaskBase &
  (
    | { kind: 'talk'; /** 省略すると、友だちに話しかける */ at?: { area: AreaName; at: Where; r: number; h: number; label: string; icon: IconName }; lines: Line[] }
    /** 街角の盤。puzzle は data/puzzles.ts の id。盤には、むかし旅をした兄の書き置きがはさまっている（問題の文は、兄の声） */
    | { kind: 'puzzle'; venue: VenueId; puzzle: string; before: Line[]; after: Line[] }
    /** ねこと一局。勝つか、3局がんばればすむ */
    | { kind: 'cat'; cat: string; before: Line[]; after: Record<MatchResult, Line[]> & { /** 3局がんばったあと */ give: Line[] } }
    /** 友だちと一局。勝つまで、すまない（本人の希望、2027-01-01）。3回負けると、クイーン落ちを選べる。offer は、そのときのさそい */
    | { kind: 'match'; before: Line[]; /** はじめて始めるとき、before のかわりに見せる場面 */ run?: (j: Journey) => Promise<void>; after: Record<MatchResult, Line[]>; offer: Line }
    /** 友だちとリフティング。勝っても負けても、とばしてもすむ */
    | { kind: 'lift'; before: Line[]; ask: Line; after: { win: Line[]; loss: Line[]; skip: Line[] } }
    /** この街だけのしかけ。true を返すと、すんだことになる。場所を返すと、すんだうえで、幕をはさんでそこへ移る（歩いて行けない建物の中など） */
    | { kind: 'play'; area: AreaName; at: Where; r: number; h: number; label: string; icon: IconName; run: (j: Journey) => Promise<boolean | P3> }
  );

/**
 * 街のねこ。ローマのねこの、名前と色だけを替える。
 * 用事（kind: 'cat'）の無いねこも、話しかければ hello と chats で話し、腕だめしの一局もできる。
 * 詰めチェスの盤の前にすわらせると、解いたあとで、その盤のところで話せる
 */
export interface CityCat {
  id: string;
  base: CatBase;
  coat: Coat;
  /** 声の高さ。1 がもとのねこ */
  voice?: number;
  venue: VenueId;
  hello: Line;
  chats: Line[][];
}

export interface CityDef {
  /** data/cities.ts の id */
  id: string;
  friend: DogId;
  /** 名札（日本語、イタリア語）と曲。曲を流さない場所は、null と書く（書かずにおくと気づけない。ローマの散歩の曲が、大聖堂の中で鳴っていた） */
  areas: Record<AreaName, { name: readonly [string, string]; bgm: BgmName | null }>;
  /** 小さな地図のかざり（川や海、目じるしの絵）。無ければ、場所の名前だけを書く */
  map?: Sketch;
  /** この街だけの光。無ければ world/lights.ts の表から */
  lights?: Record<string, LightLook>;
  /** この街だけの曲と効果音があるなら true（public/assets/audio/<街>.json。形は manifest.json と同じ） */
  audio?: boolean;
  arrive: P3;
  station: { area: AreaName; at: Where; r: number; h: number };
  /** 友だちの立つ所。after の用事がすむと、その行へ移る。はじめの行には after を書かない */
  stand: readonly (P3 & { after?: string })[];
  places: readonly CityPlace[];
  finds: readonly Find[];
  radio: Radio;
  cats: readonly CityCat[];
  /** 盤の向こうにすわる相手（友だちと、ねこ）のことばと席 */
  foes: readonly Omit<Foe, 'city'>[];
  games: Record<string, StoryGame>;
  /** 上から順に、つぎの行き先になる。needs を満たしていれば、順番を変えてすませてもよい */
  tasks: readonly Task[];
  lift: LiftField;
  /** 着いたときの語り（2〜3行）と、そのあとの話。arrive と stand[0] の間が2.6m未満なら、2匹を映して話す */
  opening: readonly string[];
  hello: Line[];
  /** 友だちとの世間話 */
  chats: Line[][];
  /** 用事の無いときに話しかけた、はじめのひとこと */
  idle?: Line;
  /** 詰めチェスとねこの一局がすむ前に、「一局やろう」とさそわれたときの返事。のこりの数は、このあとフランクが言う */
  early?: Line[];
  /** リフティングと対局が同時に始められるとき（needs が同じ）、どちらを先にするか聞くことば */
  pick?: Line;
  /** 用事がぜんぶすんだとき。小さな駒と切符を受けとる前と後 */
  farewell: { before: Line[]; after: Line[] };
  /** ミラノだけ。友だちとの一局がすむと、farewell のかわりに呼ばれる（途中で閉じたら、友だちに話しかけてもう一度）。勝ったときは、盤の前にすわったまま seated で呼ばれる。おわりに j.host.epilogue を呼ぶ */
  finale?: (j: Journey, seated?: boolean) => Promise<void>;
  /** 友だちとの一局の、幕の題。省略すると「〈街〉の勝負」 */
  duel?: string;
  /** 街の生きもの・音 */
  life?: Life & {
    /** 火やろうそくをともす、見取り図の点 */
    fires?: readonly { area: AreaName; at: string }[];
    /** くつろぐねこ。見取り図の点の名前 */
    strays?: { area: AreaName; cats: readonly { at: string; kind: AlleyKind; yaw: number }[] };
  };
  /** 毎こま動かす物があるとき。街にいる間だけ生きている。題名画面から友だちを呼んだときは、物語はほかの街にいる（j が見るのは、いつもこの街の記録） */
  parts?: (j: Journey) => { update(dt: number): void; dispose(): void };
}
export type { Odds };
