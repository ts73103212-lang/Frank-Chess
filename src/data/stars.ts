// 勝ち星。友だち1匹に、席が4つ。もとの記録（戦績）から、そのつど数えるだけで、新しく保存する物はない。
import { crowned, type SaveData } from '../core/save';
import { FRIENDS } from './friends';

/** 席の順: 旅の対局・旅のリフティング・本気の対局・本気のリフティング */
export const SEATS = ['match', 'lift', 'match-ex', 'lift-ex'] as const;
export type Seat = (typeof SEATS)[number];
export const SEAT_NAMES: Record<Seat, string> = { match: '旅の対局', lift: '旅のリフティング', 'match-ex': '本気の対局', 'lift-ex': '本気のリフティング' };

type Known = Pick<SaveData, 'tally' | 'lift' | 'step' | 'flags'>;
/** 灯っている席。合計の勝ちには本気の分も入っているので、旅の席は、その分を引いて見る */
export function litOf(d: Pick<SaveData, 'tally' | 'lift'>, id: string): Seat[] {
  const t = d.tally[id], l = d.lift[id], ex = { match: t?.ex?.win ?? 0, lift: l?.ex?.win ?? 0 };
  const on: Record<Seat, boolean> = { match: (t?.win ?? 0) > ex.match, lift: (l?.win ?? 0) > ex.lift, 'match-ex': ex.match > 0, 'lift-ex': ex.lift > 0 };
  return SEATS.filter((s) => on[s]);
}
/** 見せる席。ねこは対局の1つだけ。本気の席は、旅のおわりを見終えるまで、あることも知らせない */
export const seatsOf = (d: Known, id: string, of?: 'match' | 'lift'): Seat[] =>
  (!FRIENDS[id] ? (['match'] as Seat[]) : crowned(d as SaveData) ? [...SEATS] : SEATS.slice(0, 2)).filter((s) => !of || s.startsWith(of));
/** 4つとも灯ったか */
export const complete = (d: Known, id: string): boolean => !!FRIENDS[id] && crowned(d as SaveData) && litOf(d, id).length === SEATS.length;
/** 本気のリフティングで、友だち全員に勝ったか */
export const sweptLift = (d: Pick<SaveData, 'tally' | 'lift'>): boolean => Object.keys(FRIENDS).every((id) => litOf(d, id).includes('lift-ex'));
/** 勝ったことで、はじめて灯った席。まだ見せていない席なら、だまっておく */
export const newStar = (d: Known, id: string, was: readonly Seat[]): Seat | null => seatsOf(d, id).find((s) => litOf(d, id).includes(s) && !was.includes(s)) ?? null;
