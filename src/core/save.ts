// 自動保存。2つの置き場(A/B)へ交互に書き、検査値つきで読み戻す。
// 書き込みの途中で端末が落ちても、必ずどちらか一方は読める。

import type { Color } from '../chess/types';
import type { Level } from '../chess/profiles';
import type { LiftLevel } from '../lifting/core';
import type { VenueId } from '../world/townmap';
import { KNOWN } from './registry';

/** 2: 兄との城の上の一局が、旅の終わりに移った */
export const SAVE_VERSION = 2;

export type StoryStep =
  | 'opening' // はじまりの語り
  | 'meet' // 兄に話しかける
  | 'lesson' // 入門のとちゅう
  | 'ball' // 入門を終えて、兄とボールで遊ぶところ
  | 'town' // 街の5つのしるしを集めている
  | 'after' // 切符をもらった
  | 'final' // 旅の終わり。城の門が開き、上で本気の兄が待つ（いまの版では、まだここまで来られない）
  | 'done'; // 第0章をすませた（ローマを発った）

const EXPERIENCES = ['new', 'rules', 'skilled'] as const;
export type Experience = (typeof EXPERIENCES)[number];
/** 盤の向こうにすわる相手。街の友だちとねこは、台帳(registry.ts)に書き足される */
export type OpponentId = string;

export interface Tally {
  win: number;
  loss: number;
  draw: number;
  /** 勝ったときの最短手数（自分の手だけを数える） */
  best?: number;
  /** 「本気の一局」の戦績（上の勝ち負けにも数える） */
  ex?: { win: number; loss: number; draw: number };
}
export interface LiftTally {
  win: number;
  loss: number;
  rally: number;
  perfect: number;
  /** 「本気」の戦績（上の勝ち負けにも数える）。この項目があれば、本気を選べる */
  ex?: { win: number; loss: number };
}

export interface MatchOptions {
  level: Level;
  /** プレイヤーの色 */
  side: Color;
  /** 相手の駒落ち */
  handicap: 'none' | 'queen' | 'rook';
  /** 先生モード: 危ない手の前に声をかける */
  teacher: boolean;
  /** 狙いのヒント */
  hints: boolean;
  /** 待った */
  undo: boolean;
  /** 持ち時間(秒)。0 なら無制限 */
  base: number;
  inc: number;
}

export interface SavedGame {
  opponent: OpponentId;
  /** 指している場所。無ければ庭のテーブル */
  venue?: VenueId;
  mode: 'story' | 'free';
  options: MatchOptions;
  startFen?: string;
  moves: string[];
  /** 残り時間(ミリ秒) */
  clock: { w: number; b: number } | null;
  seed: number;
  /** ランダム連戦の一局。結果は SaveData.run へ */
  run?: true;
  undos: number;
  hintsUsed: number;
  startedAt: number;
}

export type MatchResult = 'win' | 'loss' | 'draw';
/** ランダム連戦。とちゅうで閉じても、続きから指せる */
export interface Run {
  /** 出てくる順。さいごの1匹は、そこまで全勝だと入れかわる（game/run.ts） */
  foes: OpponentId[];
  marks: MatchResult[];
  /** さいごの相手が「本気」で来る */
  ex?: true;
  side: Color | 'r';
  options: MatchOptions;
}

/** リフティングの大会。1試合ごとに保存する。決まりは game/cup.ts */
export interface Cup {
  /** 一回戦の相手 */
  first: string;
  /** 二回戦の組み合わせ。となりどうしが戦う。フランクは、いつも先頭 */
  seats: string[];
  /** 4試合の会場（街の id） */
  grounds: string[];
  /** すんだ試合の点 [フランク, 相手] */
  scores: [number, number][];
  /** 二回戦・準決勝・決勝で勝ち上がった子 */
  won: string[][];
  /** 「もう一本」を、もう使った */
  again?: true;
  /** 得意技を貸してくれた子。無ければ、いつもの回転 */
  trick?: string;
  best: number;
}
/** 大会の成績。歴代の世界一と、大会だけの最長ラリー */
export interface Cups {
  n: number;
  won: number;
  rally: number;
  hall: { n: number; who: string; at: number }[];
}

export type Quality = 'auto' | 'high' | 'mid' | 'low';
export type Fur = 'low' | 'mid' | 'high';
export interface Settings {
  master: number;
  bgm: number;
  sfx: number;
  /** 1文字あたりの速さ。0=ゆっくり 1=ふつう 2=はやい 3=一度に */
  text: 0 | 1 | 2 | 3;
  quality: Quality;
  /** 毛の細かさ。null は、選んでいない（端末に合わせる。furOf） */
  fur: Fur | null;
  fps: boolean;
  /** 盤の見せ方 */
  view: '3d' | '2d';
  /** 移動先を押したあと、もう一度確かめる */
  confirm: boolean;
  /** 画面のゆれ・点滅を減らす */
  calm: boolean;
  /** リフティングの判定をずらす(ミリ秒)。+なら遅めに押しても合う */
  offset: number;
  haptics: boolean;
  /** 街歩きで、小さな地図を出す */
  map: boolean;
}

/** ローマのほかの、街ひとつ分の進み */
export interface Trip {
  /** すんだ用事の id と、その日時 */
  done: Record<string, number>;
  flags: Record<string, number>;
  place: { x: number; z: number; yaw: number } | null;
  /** 物語の一局が決着してから、その後の場面を見終わるまでの印 */
  outcome: { foe: OpponentId; result: 'win' | 'loss' | 'draw'; ex?: true } | null;
}
export const newTrip = (): Trip => ({ done: {}, flags: {}, place: null, outcome: null });

export interface SaveData {
  v: number;
  createdAt: number;
  updatedAt: number;
  playSec: number;
  started: boolean;
  chapter: number;
  step: StoryStep;
  exp: Experience | null;
  /** 訪れた街 */
  visited: string[];
  /** いまいる街 */
  city: string;
  trips: Record<string, Trip>;
  /** ローマでの居場所。ほかの街の分は trips にある */
  place: { x: number; z: number; yaw: number } | null;
  lessons: Record<string, number>;
  tally: Record<string, Tally>;
  lift: Record<string, LiftTally>;
  /** 手帳: 見つけた日時 */
  found: Record<string, number>;
  /** 会話や仕掛けの既読 */
  flags: Record<string, number>;
  goals: number;
  cosmetics: { board: string; ball: string };
  /** フリーバトルとリフティングで最後に選んだ条件 */
  prefs: { match: MatchOptions; lift: LiftLevel; /** 物語の一局の強さ。設定で変えられる。null は、まだ決めていない記録（storyLevel） */ story: Level | null };
  /** 指しかけの一局。物語とフリーバトルで別に持ち、片方を始めてももう片方は消えない */
  game: SavedGame | null;
  free: SavedGame | null;
  run: Run | null;
  /** ランダム連戦の成績。局数ごとに、遊んだ回数・いちばん多い勝ち・全勝した回数 */
  runs: Record<string, { played: number; best: number; full: number }>;
  cup: Cup | null;
  cups: Cups;
  /** 最後にいた所。フリーバトルの途中で閉じたら、「つづきから」はその盤へ戻す */
  last: 'story' | 'free';
  settings: Settings;
}

export const defaultSettings = (): Settings => ({
  master: 0.9, bgm: 0.7, sfx: 0.9, text: 1, quality: 'auto', fur: null, fps: false, view: '3d', confirm: false, calm: false, offset: 0, haptics: true, map: true,
});

/** 指で操作する端末（スマホ・タブレット）か */
export const touchFirst = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** 毛の細かさ。スマホは、なめらかに動く「軽い」から始める。PC は「きれい」 */
export const furOf = (s: Settings, touch = touchFirst()): Fur => s.fur ?? (touch ? 'low' : 'high');

export const defaultMatch = (): MatchOptions => ({ level: 'easy', side: 'w', handicap: 'none', teacher: false, hints: true, undo: true, base: 0, inc: 0 });

/** 物語の一局の強さ。決めていない古い記録は、はじめの答えから */
export const storyLevel = (d: SaveData): Level => d.prefs.story ?? (d.exp === 'skilled' ? 'normal' : 'easy');

/** 街の友だちに、3回勝てなかったか。つぎの一局は、クイーン落ちを選べる */
export const tired = (d: SaveData, foe: OpponentId): boolean => (d.flags[`lost_${foe}`] ?? 0) >= 3;
/** 旅のおわりまで見た。題名の上に、星がともる。わけは、画面のどこにも書かない */
export const crowned = (d: SaveData): boolean => d.step === 'final' || !!d.flags.summer;
/** 二周目「もうひとつの夏」に入っているか。ミラノができるまでは、ローマの駅まで来たら二周目とみなす */
export const secondLap = (d: SaveData): boolean => d.step === 'done' && (!!d.flags.summer || !KNOWN.cities.has('milano'));
/** 「本気の一局」か。旅の終わりの兄と、もうひとつの夏の友だち */
export const inEarnest = (g: SavedGame): boolean => g.options.level === 'ex' || (g.mode === 'story' && g.opponent === 'daniele');
/** フリーバトルでも「本気」を選べる相手か。友だちは街で、兄は城の上で、一度始めると開く */
export const earnestOpen = (d: SaveData, foe: OpponentId): boolean => secondLap(d) && !!d.flags[foe === 'daniele' ? 'met' : `ex_${foe}`];
/** その街での居場所を書く */
export function setPlace(d: SaveData, city: string, p: { x: number; z: number; yaw: number }): void {
  if (city === 'roma') d.place = p;
  else (d.trips[city] ??= newTrip()).place = p;
}

const newCups = (): Cups => ({ n: 0, won: 0, rally: 0, hall: [] });
export const newSave = (now = Date.now()): SaveData => ({
  v: SAVE_VERSION, createdAt: now, updatedAt: now, playSec: 0, started: false, chapter: 0, step: 'opening', exp: null, visited: ['roma'], city: 'roma', trips: {}, place: null,
  lessons: {}, tally: {}, lift: {}, found: {}, flags: {}, goals: 0, cosmetics: { board: 'walnut', ball: 'classic' },
  prefs: { match: defaultMatch(), lift: 'normal', story: null }, game: null, free: null, run: null, runs: {}, cup: null, cups: newCups(), last: 'story', settings: defaultSettings(),
});

/** 記録の置き場。ふだんはブラウザーの localStorage。アプリにするときは、アプリ専用の置き場をここに差しかえる（docs/DESIGN.md「保存」） */
export interface Store {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

/** 場面チェックのページ（VITE_START=check）の記録は、遊ぶためのページの記録と、名前から分ける */
const KEY = import.meta.env.VITE_START === 'check' ? 'frankchess.check' : 'frankchess.save';
const SLOTS = ['.a', '.b'] as const;

/** FNV-1a。改ざん防止ではなく、書きかけ・欠けの検出用 */
export function checksum(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/**
 * 第1版では、しるしを五つ集めると城の門が開き、上で兄と指していた。いまは門を閉じたまま、兄が門の前で切符をくれる。
 * 兄との指しかけの一局は、フリーバトルとして残す
 */
function closeGate(d: SaveData): void {
  const f = d.flags, g = d.game;
  for (const k of ['gate', 'top', 'met']) delete f[k];
  if (f.outcome && f.outcome < 10) delete f.outcome;
  if (g?.opponent === 'daniele' && g.mode === 'story') [d.free, d.game, d.last] = [d.free ?? { ...g, mode: 'free' }, null, 'free'];
  if (d.free?.venue === 'terrace') d.free.venue = 'garden';
  if (d.place && d.place.z < -120) d.place = null;
  const step = d.step as string;
  if (step === 'match' || step === 'after') d.step = f.ticket ? 'after' : 'town';
}

/** 読めて、決まりどおりの大会か。決まった試合の数と、勝ち上がった子の数が合っている */
function goodCup(c: unknown): boolean {
  if (!isObj(c)) return false;
  const dog = (x: unknown) => x === 'frank' || KNOWN.foes.has(x as string), { first, seats, grounds, scores, won } = c as unknown as Cup;
  return dog(first) && Array.isArray(seats) && seats.length === 8 && seats.every(dog) && Array.isArray(grounds) && grounds.length === 4 && grounds.every((g) => KNOWN.cities.has(g))
    && Array.isArray(scores) && scores.length < 4 && scores.every((s) => Array.isArray(s) && s.length === 2)
    && Array.isArray(won) && won.length === Math.max(0, scores.length - 1) && won.every((w, i) => Array.isArray(w) && w.length === 4 >> i && w.every(dog)) && (won.at(-1) ?? seats)[0] === 'frank';
}

/** 足りない項目を既定値で埋め、型の合わない値は捨てる。古い版の記録もここで今の形になる */
export function normalize(x: unknown, now = Date.now()): SaveData | null {
  if (!isObj(x) || typeof x.v !== 'number' || x.v < 1 || x.v > SAVE_VERSION) return null;
  const d = newSave(now);
  const fill = (dst: Record<string, unknown>, src: Record<string, unknown>) => {
    for (const k of Object.keys(dst)) {
      const a = dst[k], b = src[k];
      if (b === undefined) continue;
      if (a === null || b === null) dst[k] = b;
      else if (Array.isArray(a)) dst[k] = Array.isArray(b) ? b : a;
      else if (isObj(a)) dst[k] = isObj(b) ? b : a;
      else if (typeof a === typeof b) dst[k] = b;
    }
  };
  fill(d as unknown as Record<string, unknown>, x);
  const s = defaultSettings();
  fill(s as unknown as Record<string, unknown>, isObj(x.settings) ? x.settings : {});
  if (!['low', 'mid', 'high'].includes(s.fur as string)) s.fur = null;
  d.settings = s;
  d.v = SAVE_VERSION;
  const playable = (g: unknown): boolean => isObj(g) && Array.isArray(g.moves) && g.moves.every((m) => typeof m === 'string') && isObj(g.options) && KNOWN.foes.has(g.opponent as string);
  if (!playable(d.game)) d.game = null;
  if (!playable(d.free)) d.free = null;
  const run = d.run as unknown;
  if (!isObj(run) || !isObj(run.options) || !Array.isArray(run.foes) || !run.foes.every((f) => KNOWN.foes.has(f as string)) || !Array.isArray(run.marks) || run.marks.length >= run.foes.length) d.run = null;
  if (!goodCup(d.cup)) d.cup = null;
  else {
    if (typeof d.cup!.best !== 'number') d.cup!.best = 0;
    if (!KNOWN.foes.has(d.cup!.trick as string)) delete d.cup!.trick;
  }
  const cups = newCups();
  fill(cups as unknown as Record<string, unknown>, d.cups as unknown as Record<string, unknown>);
  cups.hall = cups.hall.filter((x) => isObj(x) && (x.who === 'frank' || KNOWN.foes.has(x.who)));
  d.cups = cups;
  if (d.free?.run && !d.run) delete d.free.run;
  if (d.last !== 'free') d.last = 'story';
  if (d.exp && !EXPERIENCES.includes(d.exp)) d.exp = null;
  // 強さが3段階だったころの記録
  if (d.prefs.lift !== 'ex') d.prefs.lift = 'normal';
  // 「つよい」があったころの記録は、「歯ごたえも楽しむ」に読みかえる
  const level = (l: unknown): Level => (l === 'easy' || l === 'ex' ? l : 'normal');
  if (!isObj(d.prefs.match)) d.prefs.match = defaultMatch();
  d.prefs.match.level = level(d.prefs.match.level);
  for (const g of [d.game, d.free, d.run]) if (g) g.options.level = level(g.options.level);
  d.prefs.story = ['easy', 'normal', 'hard'].includes(d.prefs.story as string) ? level(d.prefs.story) : null;
  // 置き場が1つだったころの記録
  if (d.game?.mode === 'free') [d.free, d.game, d.last] = [d.free ?? d.game, null, 'free'];
  if (!KNOWN.cities.has(d.city)) d.city = 'roma';
  for (const [id, t] of Object.entries(d.trips)) {
    const n = newTrip();
    if (isObj(t)) fill(n as unknown as Record<string, unknown>, t as unknown as Record<string, unknown>);
    if (n.outcome && !KNOWN.foes.has(n.outcome.foe)) n.outcome = null;
    d.trips[id] = n;
  }
  if (x.v < 2) closeGate(d);
  for (const c of [d.city, ...Object.keys(d.trips)]) if (KNOWN.cities.has(c) && !d.visited.includes(c)) d.visited.push(c);
  return d;
}

const encode = (seq: number, body: string): string => JSON.stringify({ seq, sum: checksum(seq + body), body });
function decode(raw: string | null): { seq: number; body: string; data: SaveData } | null {
  if (!raw) return null;
  try {
    const { seq, sum, body } = JSON.parse(raw) as { seq: number; sum: string; body: string };
    if (typeof body !== 'string' || checksum(seq + body) !== sum) return null;
    const data = normalize(JSON.parse(body));
    return data ? { seq, body, data } : null;
  } catch {
    return null;
  }
}
/** 何回目の書き込みか。途中で切れた記録からも読める */
const seqOf = (raw: string | null): number => Number(/^\{"seq":(\d+)/.exec(raw ?? '')?.[1] ?? 0);
/** 時計のほかの中身。画面を離れるときの書き込みでは、時計だけが進む */
const timeless = (body: string): string => body.replace(/"(createdAt|updatedAt|playSec)":[^,]+,/g, '');

/** 長く開かなくても、端末の空きが減っても、記録を捨てないようにブラウザーへ頼む。聞き入れるかは、ブラウザーが決める */
export const askToKeep = (): void => void navigator.storage?.persist?.().catch(() => undefined);

export type SaveStatus = 'ok' | 'unavailable' | 'full';

export class SaveManager {
  data: SaveData;
  status: SaveStatus = 'ok';
  private seq = 0;
  private slot = 0;
  private store: Store | null;
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** 片方の置き場が壊れていて、もう片方から読み戻した */
  recovered = false;
  onStatus?: (s: SaveStatus) => void;
  /** いちばん後に読んだ、または書いた中身 */
  private body: string;
  /** 別のタブや窓で、旅が先へ進んだ。こちらは古いので、開き直すまで何も書かない */
  late = false;
  onLate?: () => void;

  constructor(store: Store | null = SaveManager.browserStore()) {
    this.store = store;
    this.data = newSave();
    this.body = JSON.stringify(this.data);
    if (!store) this.status = 'unavailable';
    this.load();
  }

  static browserStore(): Store | null {
    try {
      const s = window.localStorage;
      const k = `${KEY}.test`;
      s.setItem(k, '1');
      s.removeItem(k);
      return s;
    } catch {
      return null;
    }
  }

  private raw(): (string | null)[] {
    return SLOTS.map((s) => {
      try {
        return this.store?.getItem(KEY + s) ?? null;
      } catch {
        return null;
      }
    });
  }
  private load(): void {
    const raw = this.raw(), got = raw.map(decode);
    // 途中で切れたほうの番号も数に入れる。あとで、ほかの画面が書いたものと取りちがえない
    this.seq = Math.max(...raw.map(seqOf));
    const best = got[0] && got[1] ? (got[0].seq >= got[1].seq ? 0 : 1) : got[0] ? 0 : got[1] ? 1 : -1;
    if (best < 0) return;
    this.recovered = raw.some((r, i) => r !== null && !got[i]);
    this.data = got[best]!.data;
    this.body = got[best]!.body;
    this.slot = 1 - best;
  }

  /** 別のタブや窓が、あとから書いていないか。書いていれば、こちらの古い続きで上書きしない */
  check(): boolean {
    if (this.late || this.own) return this.late;
    const raw = this.raw(), seq = raw.map(seqOf), i = seq[0] > seq[1] ? 0 : 1;
    if (seq[i] <= this.seq) return false;
    if (timeless(decode(raw[i])?.body ?? '') === timeless(this.body)) {
      this.seq = seq[i];
      this.slot = 1 - i;
      return false;
    }
    this.late = true;
    this.onLate?.();
    return true;
  }

  /** 確認のために節目へ飛んでいる間の、本人の記録 */
  private own: SaveData | null = null;
  get peeking(): boolean {
    return !!this.own;
  }
  /** 作りかけの場面を見る間だけ、別の記録に差しかえる。unpeek までは何も書かないので、途中で閉じても本人の記録が残る */
  peek(patch: Partial<SaveData>): void {
    if (!this.own) {
      this.save();
      this.own = this.data;
    }
    const { settings, prefs } = this.own;
    this.data = { ...newSave(), settings, prefs, ...structuredClone(patch) };
  }
  unpeek(): void {
    if (!this.own) return;
    this.data = this.own;
    this.own = null;
  }

  /** すぐに書く。会話の区切り・1手ごと・画面を離れるときに呼ぶ */
  save(now = Date.now()): boolean {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.dirty = false;
    if (this.own) return true;
    if (this.check()) return false;
    this.data.updatedAt = now;
    if (!this.store) return false;
    const body = JSON.stringify(this.data);
    try {
      this.store.setItem(KEY + SLOTS[this.slot], encode(this.seq + 1, body));
      this.body = body;
      this.seq++;
      this.slot = 1 - this.slot;
      this.setStatus('ok');
      return true;
    } catch {
      this.setStatus('full');
      return false;
    }
  }
  /** 少し待ってまとめて書く。位置や設定など、続けて変わるもの用 */
  soon(ms = 700): void {
    this.dirty = true;
    if (!this.timer) this.timer = setTimeout(() => this.save(), ms);
  }
  flush(): void {
    if (this.dirty) this.save();
  }
  private setStatus(s: SaveStatus): void {
    if (s === this.status) return;
    this.status = s;
    this.onStatus?.(s);
  }

  /** はじめから。設定だけは引き継ぐ */
  reset(): void {
    this.unpeek();
    const keep = this.data.settings, prefs = this.data.prefs;
    this.data = newSave();
    this.data.settings = keep;
    this.data.prefs = prefs;
    this.save();
  }

  /** 引き継ぎコード */
  export(): string {
    const body = JSON.stringify(this.own ?? this.data);
    const bytes = new TextEncoder().encode(body);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return `FC1.${checksum(body)}.${btoa(bin)}`;
  }
  import(code: string): boolean {
    try {
      const [head, sum, b64] = code.trim().split('.');
      if (head !== 'FC1') return false;
      const body = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      if (checksum(body) !== sum) return false;
      const d = normalize(JSON.parse(body));
      if (!d) return false;
      this.own = null;
      this.data = d;
      // 自分で選んだ記録なので、ほかの画面が先へ進んでいても、こちらを残す
      this.seq = Math.max(this.seq, ...this.raw().map(seqOf));
      this.late = false;
      this.save();
      return true;
    } catch {
      return false;
    }
  }
}
