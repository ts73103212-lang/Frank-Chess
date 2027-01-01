// 節目まで飛んで、大事な場面と演出を確かめるための一覧。
// 「場面チェック」のページ（VITE_START=check）と、大会の見本にだけ出る。遊ぶためのページには出さない。
// 飛んでいる間は何も保存しないので、本人の記録は変わらない（core/save.ts の peek）。
import { CITY, cityName, ROUTE } from '../cities';
import type { CityDef } from '../cities/types';
import { newTrip, type SaveData, type SavedGame } from '../core/save';
import { BASIC } from '../data/lessons';
import { FRIENDS } from '../data/friends';
import { STOPS } from '../data/town';
import { newGame } from '../match/session';
import { drawCup, settle } from './cup';
import type { LiftStart } from './lift';
import { rng } from '../core/math';

/** 試験と手もとの確認だけ、?debug&check を付けて開くと出る */
const ASKED = typeof location !== 'undefined' && /[?&]debug\b.*&check\b/.test(location.search);
/** 場面チェックのページか。場所と版も、画面のいちばん上に出す */
export const CHECK_PAGE = import.meta.env.VITE_START === 'check';
/** 場面チェックのページの版（日付と、コミットの番号） */
export const EDITION = (import.meta.env.VITE_TAG as string | undefined) ?? '';
export const CHECKING = CHECK_PAGE || import.meta.env.VITE_START === 'cup' || ASKED;

export interface Milestone {
  id: string;
  name: string;
  about: string;
  /** その場面の直前の記録 */
  data: Partial<SaveData>;
  /** 記録だけでは始められない場面 */
  act?: 'sendoff' | 'duel' | 'lift' | 'gather' | 'finale' | 'cup' | 'crown' | 'invite';
  /** 大会の試合を、とちゅうの点やラリーから始める */
  lift?: LiftStart;
}
export interface Chapter {
  title: string;
  list: Milestone[];
}

const DAY = 1;
/** しるしを n 個集めたところ */
const paws = (n: number) => (1 << n) - 1;
const base = (o: Partial<SaveData>): Partial<SaveData> => ({ started: true, exp: 'rules', ...o, flags: { lifted: 1, ...o.flags } });
/** ローマのほかの、旅の街 */
const abroads = (): string[] => ROUTE.filter((c) => c !== 'roma');
/** 旅を終えた街の記録。用事も、ラジオも、切符も、ぜんぶ済んでいる */
export const toured = (ids: readonly string[]): SaveData['trips'] =>
  Object.fromEntries(ids.map((id) => [id, { ...newTrip(), done: Object.fromEntries(CITY.get(id)!.tasks.map((t) => [t.id, DAY])), flags: { met: 1, ticket: 1, radio: 1 } }]));
/** その街で出会った友だちと、用事の相手のねこ。小さな駒も、受けとっている */
export const befriended = (ids: readonly string[]): Record<string, number> =>
  Object.fromEntries(ids.flatMap((id) => {
    const { friend, tasks } = CITY.get(id)!;
    return [friend, `piece_${friend}`, ...tasks.flatMap((t) => (t.kind === 'cat' ? [t.cat] : []))].map((k) => [k, 1]);
  }));
const town = (n: number, place: SaveData['place'], flags: Record<string, number> = {}): Partial<SaveData> => base({ step: 'town', place, flags: { marks: paws(n), ...flags } });
/** 白の次の一手（クイーンで f7 をとる）で、チェックメイトになる盤 */
const almost = (foe = 'tito', venue = 'tito'): SavedGame => ({ ...newGame(foe, 'story', { level: 'easy', side: 'w', handicap: 'none', teacher: false, hints: true, undo: true, base: 0, inc: 0 }, 1), venue, moves: 'e2e4 e7e5 d1h5 b8c6 f1c4 g8f6'.split(' ') });

/** キングは f2 へ行けず（ビショップ）、ルークは横へ動けない（うしろのキングが取られる）盤 */
const barred = (): SavedGame => ({ ...almost(), startFen: '4r1k1/5ppp/8/2b5/8/8/P3R1PP/4K3 w - - 0 1', moves: [] });

function rome(): Milestone[] {
  const n = STOPS.length, end = { ticket: 1, marks: paws(n), tito: 1, adriano: 1, beat_tito: 1, beat_adriano: 1, home: 1, sworn: 1, ...befriended(abroads()) };
  const last = (o: Partial<SaveData>): Partial<SaveData> => base({ step: 'final', visited: [...ROUTE], trips: toured(abroads()), ...o });
  const top = { ...end, gate: 1, top: 1 }, duel = (moves: string): SavedGame => ({ ...newGame('daniele', 'story', { level: 'normal', side: 'w', handicap: 'none', teacher: false, hints: false, undo: false, base: 0, inc: 0 }, 7), venue: 'terrace', moves: moves.split(' ') });
  return [
    { id: 'opening', name: 'はじまりの朝', about: '幕開けの語りと、兄との出会い', data: { started: true, exp: null, step: 'opening' } },
    { id: 'lesson', name: 'チェス入門', about: '兄に、駒の動かし方を教わる', data: { started: true, exp: 'new', step: 'lesson' } },
    { id: 'ball', name: '入門のあと、ボール遊びへ', about: '席を立って、リフティングにさそわれる', data: { started: true, exp: 'new', step: 'lesson', lessons: Object.fromEntries(BASIC.map((l) => [l.id, DAY])) } },
    { id: 'sendoff', name: '兄が、先に街へ出る', about: '城の話をして、足あと集めが始まる', data: base({ step: 'ball' }), act: 'sendoff' },
    { id: 'arena', name: 'コロッセオ前の大きな盤', about: '床の盤で、詰めチェス', data: town(1, { x: 19.6, z: -20.2, yaw: 3.1 }) },
    { id: 'tito', name: 'ねこのティトと一局', about: 'ハンデを選んで対局', data: town(2, { x: 31.6, z: -25.2, yaw: 2.4 }) },
    { id: 'mate', name: 'あと一手でチェックメイト', about: 'h5 のクイーンで f7 をとると、勝ちの演出', data: { ...town(2, { x: 31.6, z: -25.2, yaw: 2.4 }, { tito: 1 }), game: almost() } },
    { id: 'barred', name: '行けないマスの、×の印', about: 'キングかルークを押すと×が出る。×を押すと、わけが出る', data: { ...town(2, { x: 31.6, z: -25.2, yaw: 2.4 }, { tito: 1 }), game: barred() } },
    { id: 'bridge', name: '天使の橋の盤', about: '橋のまんなかで、詰めチェス', data: town(3, { x: -12, z: -30.4, yaw: 3.1 }) },
    { id: 'gate', name: '門番のアドリアーノ', about: '石の像が、目をあける', data: town(4, { x: -10.6, z: -46, yaw: 3.5 }) },
    { id: 'paws', name: '足あとが、五つそろう', about: '門番に勝ったところ。門の肉球が光る', data: town(4, { x: -10.6, z: -47.4, yaw: 3.5 }, { adriano: 1, tries_adriano: 1, beat_adriano: 1, outcome: 21 }) },
    { id: 'ticket', name: '兄から、切符をもらう', about: '門の前の兄に話しかける', data: town(n, { x: -10.4, z: -49.2, yaw: 2.4 }) },
    { id: 'station', name: '駅で、ローマ編のおわり', about: '「駅へ」を押す', data: base({ step: 'after', place: { x: 29.6, z: 1.4, yaw: 1.5 }, flags: { ticket: 1, marks: paws(n) } }) },
    { id: 'dawn', name: '旅を終えた、つぎの朝', about: 'エンドロールのあと。「つづきから」と同じ', data: last({ tally: { luca: { win: 1, loss: 1, draw: 0, best: 23 } }, found: { napoli_baba: DAY }, flags: { ...end, home: 0, sworn: 0 } }) },
    { id: 'final', name: '城の門に、七つの駒をはめる', about: '門の前で「駒をはめる」', data: last({ place: { x: -11.6, z: -48.8, yaw: 3.1 }, flags: end }) },
    { id: 'top', name: '夕焼けの、城の上', about: '兄が待っている', data: last({ place: { x: 0.6, z: -195.6, yaw: 3.1 }, flags: top }) },
    { id: 'duel', name: '兄との一局', about: 'はじめから指す', data: last({ flags: { ...top, met: 1 } }), act: 'duel' },
    { id: 'duel-last', name: '兄との一局、あと一手', about: 'h5 のクイーンで f7 をとると、勝ち', data: last({ flags: { ...top, met: 1 }, game: duel('e2e4 e7e5 d1h5 b8c6 f1c4 g8f6') }) },
    { id: 'lost', name: '兄に、負けたあと', about: '城の上の話から、つぎの朝へ', data: last({ flags: { ...top, met: 1, notes: 0b0100011, outcome: 2 } }) },
  ];
}

/** 旅のあと。友だちが、強くなって待っている */
function summer(): Milestone[] {
  const towns = abroads().map((id) => CITY.get(id)!), trips = toured(abroads());
  for (const c of towns) {
    const s = c.stand[c.stand.length - 1];
    trips[c.id].place = { x: s.x - 1.2, z: s.z + 0.8, yaw: 2.2 };
  }
  const at = (city: string, o: Partial<SaveData> = {}): Partial<SaveData> =>
    base({ step: 'done', city, visited: [...ROUTE], trips, ...o, flags: { ticket: 1, marks: paws(STOPS.length), tito: 1, adriano: 1, home: 1, sworn: 1, gate: 1, top: 1, met: 1, summer: 1, ...befriended(abroads()), ...o.flags } });
  const first = towns[0], { venue } = first.foes.find((f) => f.id === first.friend)!, last = almost(first.friend, venue);
  return [
    { id: 'summer', name: 'ローマの庭', about: '駅から、友だちに会いに行ける', data: at('roma', { place: { x: -4.6, z: -0.6, yaw: 1.5 } }) },
    ...towns.map((c) => ({ id: `summer-${c.id}`, name: `${cityName(c.id)}の${FRIENDS[c.friend].name}`, about: '話しかけると、本気で勝負できる', data: at(c.id) })),
    { id: 'summer-last', name: '本気の一局、あと一手', about: 'h5 のクイーンで f7 をとると、勝ち', data: at(first.id, { game: { ...last, options: { ...last.options, level: 'ex', hints: false, undo: false } }, flags: { [`ex_${first.friend}`]: 1, [`sum_${first.friend}`]: 1 } }) },
  ];
}

/** 旅のおわりの街だけにある、大事な場面 */
function ending(c: CityDef, at: (n: number, met: boolean) => Partial<SaveData>): Milestone[] {
  const { id } = c, all = c.tasks.length, s = c.stand[c.stand.length - 1], foe = c.foes.find((f) => f.id === c.friend)!;
  const near = (n: number, flags: Record<string, number> = {}): Partial<SaveData> => {
    const d = at(n, true), t = d.trips![id];
    return { ...d, trips: { ...d.trips, [id]: { ...t, flags: { ...t.flags, ...flags }, place: { x: s.x - 1.4, z: s.z + 1.2, yaw: 2.4 } } } };
  };
  return [
    { id: `${id}-card`, name: '封をした札から', about: '絵の前の友だちに話しかける', data: near(all - 1) },
    { id: `${id}-mate`, name: '最後の一局、あと一手', about: 'h5 のクイーンで f7 をとると、勝ち', data: { ...near(all - 1, { seen_duel: 1 }), game: almost(foe.id, foe.venue) } },
    { id: `${id}-won`, name: '勝ったところから、エンディング', about: '祝いの夜から、朝の列車まで', data: near(all), act: 'finale' },
    { id: `${id}-credits`, name: 'エンドロール', about: '朝の列車と、窓の外の街', data: near(all, { credits: 1 }), act: 'finale' },
  ];
}

/** ローマのほかの街は、街の用事（tasks）の順に、自動で並ぶ。それまでの街は、ラジオも聞いて、通ってきたことにする（旅の終わりに、その声が出てくる） */
function abroad(id: string): Milestone[] {
  const c = CITY.get(id)!, visited = ROUTE.slice(0, ROUTE.indexOf(id) + 1), at = (n: number, met: boolean): Partial<SaveData> =>
    base({ step: 'after', city: id, visited, flags: { ticket: 1, marks: paws(STOPS.length) }, trips: { ...toured(visited.slice(1, -1)), [id]: { ...newTrip(), done: Object.fromEntries(c.tasks.slice(0, n).map((t) => [t.id, DAY])), flags: met ? { met: 1 } : {} } } });
  return [
    { id: `${id}-0`, name: '列車で着いたところ', about: '友だちとの出会い', data: at(0, false) },
    ...c.tasks.map((t, i) => ({ id: `${id}-${t.id}`, name: t.goal, about: `金の足あと ${i} / ${c.tasks.length} から`, data: at(i, true) })),
    { id: `${id}-end`, name: '用事が、ぜんぶすんだところ', about: c.finale ? '友だちに話しかけると、旅のおわりへ' : '小さな駒と切符をもらう', data: at(c.tasks.length, true) },
    ...(c.finale ? ending(c, at) : []),
  ];
}

/** 大会。本人が100回つづけなくても、ぜんぶの演出を見られるように、とちゅうのラリーからも始められる */
function worlds(): Milestone[] {
  const won = (n: number) => Object.fromEntries(Object.keys(FRIENDS).map((k, i) => [k, { win: 2, loss: 0, rally: 52, perfect: 20, ex: { win: i < n ? 1 : 0, loss: 1 } }]));
  const at = (o: Partial<SaveData>, flags: Record<string, number> = {}): Partial<SaveData> => base({ step: 'done', visited: [...ROUTE], lift: won(8), ...o, flags: { summer: 1, met: 1, cup: 1, ...befriended(abroads()), ...flags } });
  const cup = (n: number, over = false) => {
    const r = rng(12), c = drawCup(r);
    for (let i = 0; i < n; i++) settle(c, true, [i === 3 ? 5 : 3, 1 + (i % 2)], r);
    c.best = 64;
    if (over) settle(c, false, [1, 3], r);
    return c;
  };
  const last = { act: 'cup' as const, data: at({ cup: cup(3) }) };
  return [
    { id: 'cup-eighth', name: '8匹めに勝つ、あと1点', about: 'ジャンルイジと本気。1点とると、星と招待状', act: 'cup', lift: { eighth: 'gianluigi', score: [2, 0] }, data: at({ lift: { ...won(8), gianluigi: { win: 2, loss: 3, rally: 40, perfect: 9, ex: { win: 0, loss: 3 } } } }, { cup: 0 }) },
    { id: 'cup-invite', name: '招待状', about: '鳩が、封筒をはこんでくる', act: 'invite', data: at({}, { cup: 0 }) },
    ...['一回戦', '二回戦', '準決勝', '決勝'].map((name, i) => ({ id: `cup-${i + 1}`, name: `${name}の前`, about: ['はじめての組み合わせ表', '応援団長ができる。借りた技をえらぶ', '残り4匹。勝った子たちのひとことも', '5点先取。借りた技は、3つそろう'][i], act: 'cup' as const, data: at({ cup: cup(i) }) })),
    { id: 'cup-r28', name: '28回めから', about: 'ギャラリーの旗と、手びょうしが始まる', lift: { from: 28 }, ...last },
    { id: 'cup-r58', name: '58回めから', about: '紙ふぶき。曲も、いちばん熱く', lift: { from: 58 }, ...last },
    { id: 'cup-r78', name: '78回めから', about: '負けた友だちの声援と、そのあとの静けさ', lift: { from: 78 }, ...last },
    { id: 'cup-r98', name: '98回めから', about: '静けさから、100回の祝い', lift: { from: 98 }, ...last },
    { id: 'cup-match', name: '決勝のあと1点', about: '4-3 から。1点とると、世界一', lift: { score: [4, 3] }, ...last },
    { id: 'cup-crown', name: '世界一のあと', about: '杯の「コッペッタ」と、金のボール', act: 'crown', data: at({ cup: cup(4) }) },
    { id: 'cup-lost', name: '準決勝で負けたあと', about: '残りの試合も決まる', act: 'crown', data: at({ cup: cup(2, true) }) },
  ];
}

/** 場面チェックのページの、はじめの記録。旅を終えて、対局もリフティングも大会も、どの相手・どの強さでも選べる */
export const allOpen = (): Partial<SaveData> => {
  const s = summer()[0].data, c = worlds().find((m) => m.id === 'cup-1')!.data;
  return { ...s, lift: c.lift, flags: { ...s.flags, cup: 1 } };
};

export function chapters(): Chapter[] {
  const lift = Object.fromEntries(Object.keys(FRIENDS).map((k) => [k, { win: 0, loss: 0, rally: 0, perfect: 0, ex: { win: 0, loss: 0 } }]));
  return [
    { title: 'ローマ', list: rome() },
    ...abroads().map((c) => ({ title: cityName(c), list: abroad(c) })),
    { title: 'もうひとつの夏', list: summer() },
    { title: '小さな世界大会', list: worlds() },
    {
      title: 'メインキャラみんな', list: [
        { id: 'lift', name: 'みんなとリフティング', about: '相手と強さを、ぜんぶ選べる', data: base({ step: 'done', lift }), act: 'lift' },
        { id: 'gather', name: '9匹の集合写真', about: '大勢が並んだときの速さをはかる（約40秒）', data: base({ step: 'done' }), act: 'gather' },
      ],
    },
  ];
}
