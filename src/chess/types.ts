// チェスの共有型。ルール(rules.ts)・AI(engine/*)・画面(match/*)が同じ言葉で話すための取り決め。

export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionType = 'q' | 'r' | 'b' | 'n';

/** 0..63。a1=0, b1=1, …, h1=7, a2=8, …, h8=63 */
export type Square = number;

export interface Piece {
  readonly color: Color;
  readonly type: PieceType;
}

export interface MoveInput {
  from: Square;
  to: Square;
  promotion?: PromotionType;
}

export interface Move extends MoveInput {
  color: Color;
  piece: PieceType;
  captured?: PieceType;
  /** 取られた駒がいたマス。アンパッサンでは to と異なる */
  capturedSquare?: Square;
  enPassant?: boolean;
  castle?: 'K' | 'Q';
  check: boolean;
  mate: boolean;
  /** 例: Nf3, exd5, O-O, e8=Q# */
  san: string;
  /** 例: g1f3, e7e8q */
  uci: string;
}

export type DrawReason =
  | 'stalemate'
  | 'insufficient' // どう指しても詰みが作れない（駒不足）
  | 'fivefold' // 同一局面5回（自動）
  | 'seventyfive' // 75手ルール（自動）
  | 'threefold' // 同一局面3回（申告）
  | 'fifty' // 50手ルール（申告）
  | 'timeout-insufficient' // 時間切れだが、相手に詰ませる駒がない
  | 'agreement';

export type EndReason = 'checkmate' | 'resign' | 'timeout' | DrawReason;

export interface GameStatus {
  over: boolean;
  winner: Color | null;
  reason: EndReason | null;
}

/** 引き分けを申告できるか。手番の側だけが申告できる */
export interface DrawClaim {
  threefold: boolean;
  fifty: boolean;
}

// ---------------------------------------------------------------- AI

/** 棋風。-1..+1。0 は「こだわりなし」。評価が近い候補の中での好みだけに使い、実力(strength)とは独立させる */
export interface StyleWeights {
  /** 相手キングや陣地へ攻めかかる手 */
  aggression?: number;
  /** クイーンを早く出す（負なら温存する） */
  queenEarly?: number;
  /** 駒の交換を好む（負なら避ける） */
  trades?: number;
  /** 駒の展開を急ぐ */
  development?: number;
  /** キャスリングとキングの安全 */
  kingSafety?: number;
  /** 味方どうしが守り合う連携 */
  coordination?: number;
  /** ナイトを使う手・フォーク */
  knights?: number;
  /** ピンや串刺し */
  pins?: number;
  /** 駒を犠牲にする手 */
  sacrifice?: number;
  /** 次に何かを狙う手（脅威を作る） */
  threats?: number;
  /** 王手 */
  checks?: number;
  /** 堅実さ（隙を作らない、浮き駒を作らない） */
  solidity?: number;
  /** ポーンを進める・昇格を目指す */
  pawnPush?: number;
  /** 中央と空間を押さえる */
  center?: number;
  /** 相手の動ける手を減らす */
  restriction?: number;
}

export interface StrengthConfig {
  /** 反復深化の最大深さ */
  maxDepth: number;
  /** 1手あたりの思考時間の上限(ミリ秒)。端末の速さで強さが変わりすぎないよう nodes も併用する */
  timeMs: number;
  /** 探索局面数の上限 */
  nodes?: number;
  /** 最善手との差がこの値(センチポーン)以内の候補から棋風で選ぶ */
  marginCp: number;
  /** 候補の評価に加える揺らぎ(標準偏差、センチポーン)。人間らしいミスの源 */
  noiseCp: number;
  /** 相手の狙いを見落とす確率 0..1 */
  oversight: number;
  /**
   * 先生モード。AI側のリードがこの値(センチポーン)を超える手は避け、相手に考える余地を残す。
   * 未指定なら手加減しない。
   */
  mercyLeadCp?: number;
  /**
   * 先生モードで、しっかり手加減する手数（両者合計）。決めておくと、短いほど早く決着へ向かう。
   * 五分のまま長引けば大きな駒も見逃し、差がつけば狙われた駒にも詰みの筋にも気づかなくなる。
   * 省略時は 80 で、負けていても最後まで粘る。
   */
  patience?: number;
  /**
   * 先生モードで、1手で取り返してよい量(センチポーン)。350 なら小駒まで、1000 なら何でも、浮いた駒に飛びつく。
   * 省略時は 100〜200 で、駒を取れる手はたいてい見送る。
   */
  snatchCp?: number;
  /** 序盤の定跡 */
  book: 'none' | 'simple' | 'full';
}

export interface AiProfile {
  id: string;
  strength: StrengthConfig;
  style: StyleWeights;
}

export interface GameRef {
  /** 初期局面。省略時は通常の初期配置（クイーン落ちなどはここで指定） */
  startFen?: string;
  /** 初手からの全手順(uci)。千日手判定のため、途中局面のFENではなく手順で渡す */
  moves: string[];
}

/** 教えるための読みの量。局面の数で決め、timeMs は遅い端末で待たせすぎないための上限 */
export interface Effort {
  nodes: number;
  timeMs: number;
}

export interface ThinkRequest extends GameRef {
  profile: AiProfile;
  /** 乱数の種。同じ局面・同じ種なら同じ手を返す */
  seed: number;
}

export interface Candidate {
  uci: string;
  /** 手番側から見た評価(センチポーン)。詰みは ±(100000 - 手数) */
  scoreCp: number;
  /** 棋風による加点(センチポーン相当) */
  styleBonus: number;
}

export interface ThinkResult {
  uci: string;
  scoreCp: number;
  /** 正なら手番側が N 手で詰ませる。負なら詰まされる */
  mateIn?: number;
  depth: number;
  nodes: number;
  timeMs: number;
  pv: string[];
  candidates: Candidate[];
  /** 定跡から選んだか */
  fromBook: boolean;
}

export type ThreatKind = 'mate' | 'capture' | 'fork' | 'promotion' | 'check';

/** 「次に何を狙われている？」への答え。手番側(プレイヤー)がこのままパスしたら相手が何をするか */
export interface Threat {
  kind: ThreatKind;
  /** 相手が指したい手 */
  uci: string;
  from: Square;
  to: Square;
  attacker: PieceType;
  /** 狙われている駒（フォークなら複数） */
  targets: { square: Square; type: PieceType }[];
  /** 放っておいたときの損失(センチポーン) */
  lossCp: number;
  mateIn?: number;
}

export type SuggestTag =
  | 'mate'
  | 'win-piece' // ただで取れる・得な取り合い
  | 'check'
  | 'escape' // 狙われた駒を逃がす
  | 'defend' // 守りをつける
  | 'fork'
  | 'develop'
  | 'castle'
  | 'center'
  | 'promote'
  | 'attack'
  | 'solid';

export interface Suggestion {
  uci: string;
  scoreCp: number;
  mateIn?: number;
  tags: SuggestTag[];
}

/** 直前に指した1手の良し悪し */
export interface MoveJudge {
  /** 指した側から見た、指す前(最善手)と指した後の評価 */
  bestCp: number;
  playedCp: number;
  lossCp: number;
  bestUci: string;
  /** 相手の最善の返し */
  replyUci?: string;
  /** 直後に詰まされるなら手数 */
  allowsMateIn?: number;
}

export type TurningTheme =
  | 'allowed-mate' // 詰みを許した
  | 'missed-mate' // 詰みを逃した
  | 'hung-piece' // 駒をただで取られた
  | 'missed-capture' // 取れる駒を逃した
  | 'fork' // 両取りを許した
  | 'positional'; // その他

/** これより悪い局面(百分の一ポーン)では勝率がほとんど動かないので、駒の損得で手を測る */
export const LOST_CP = -450;

/** 分岐点。プレイヤーが別の手を選んでいれば流れが変わっていた局面 */
export interface TurningPoint {
  /** moves[ply] がプレイヤーの問題の手 */
  ply: number;
  fen: string;
  played: string;
  best: string;
  bestLine: string[];
  /** 指した手に対する相手の実際の好手順 */
  refutation: string[];
  bestCp: number;
  playedCp: number;
  /** 勝ちやすさの落ち込み 0..1 */
  winDrop: number;
  theme: TurningTheme;
  /** 主役になる駒のマス（ヒント表示用） */
  focus: Square[];
}

export type TryGrade = 'best' | 'good' | 'okay' | 'same-mistake' | 'worse';

export interface TryResult {
  grade: TryGrade;
  scoreCp: number;
  lossCp: number;
  reply?: string;
  line: string[];
}
