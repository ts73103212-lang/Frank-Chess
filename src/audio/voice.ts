// 話し声と、ほえ声。録った声があるのはフランク・ダニエレ・ローマのねこ（とラジオ）だけで、ほかの友だちは、その声の高さを変えて使う。
import { mobOf } from '../characters/coat';

export interface Voice {
  /** もとにする声 */
  as: string;
  /** 高さと速さ。1 より大きいと、小さな子の声 */
  rate: number;
}
const OWN = new Set(['frank', 'daniele', 'tito', 'adriano', 'radio']);
const FRIENDS: Record<string, Voice> = {
  luca: { as: 'daniele', rate: 1.14 },
  fabio: { as: 'daniele', rate: 0.9 },
  ale: { as: 'frank', rate: 0.88 },
  marco: { as: 'daniele', rate: 0.76 },
  rino: { as: 'frank', rate: 1.2 },
  gianluigi: { as: 'daniele', rate: 0.82 },
  andrea: { as: 'daniele', rate: 1.04 },
};
const cats = new Map<string, number>();
/** 街のねこの声の高さ */
export const setCatVoice = (id: string, rate: number): void => void cats.set(id, rate);
export function voiceOf(who: string): Voice {
  if (OWN.has(who)) return { as: who, rate: 1 };
  const m = mobOf(who);
  return m ? { as: m.base, rate: cats.get(who) ?? 1.08 } : (FRIENDS[who] ?? { as: 'daniele', rate: 1 });
}
