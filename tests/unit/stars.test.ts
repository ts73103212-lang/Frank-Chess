import { describe, expect, it } from 'vitest';
import { newSave, normalize, type SaveData } from '../../src/core/save';
import { FRIENDS } from '../../src/data/friends';
import { complete, litOf, newStar, seatsOf, sweptLift } from '../../src/data/stars';

const save = (o: Partial<SaveData>): SaveData => normalize({ ...JSON.parse(JSON.stringify(newSave())), ...o })!;
const end = { step: 'done' as const, flags: { summer: 1 } };

describe('勝ち星', () => {
  it('前からの記録でも、正しい席が点く。本気だけで勝った分は、旅の席に数えない', () => {
    const d = save({
      tally: { luca: { win: 2, loss: 1, draw: 0 }, ale: { win: 1, loss: 0, draw: 0, ex: { win: 1, loss: 0, draw: 0 } }, rino: { win: 3, loss: 0, draw: 0, ex: { win: 1, loss: 4, draw: 0 } } },
      lift: { luca: { win: 0, loss: 3, rally: 9, perfect: 1 }, rino: { win: 2, loss: 0, rally: 40, perfect: 5, ex: { win: 1, loss: 0 } } },
    });
    expect(['luca', 'ale', 'rino', 'marco'].map((id) => litOf(d, id))).toEqual([['match'], ['match-ex'], ['match', 'lift', 'match-ex', 'lift-ex'], []]);
  });
  it('旅のおわりを見るまでは、席は2つだけ。本気で勝っていても、あることを知らせない', () => {
    const ex = { tally: { daniele: { win: 1, loss: 0, draw: 0, ex: { win: 1, loss: 0, draw: 0 } } } }, d = save({ step: 'after', ...ex });
    expect(seatsOf(d, 'daniele')).toEqual(['match', 'lift']);
    expect(newStar(d, 'daniele', [])).toBeNull();
    const e = save({ ...end, ...ex });
    expect(seatsOf(e, 'daniele')).toHaveLength(4);
    expect(newStar(e, 'daniele', [])).toBe('match-ex');
    expect(seatsOf(e, 'daniele', 'lift')).toEqual(['lift', 'lift-ex']);
    expect([seatsOf(e, 'tito'), complete(e, 'tito')]).toEqual([['match'], false]);
  });
  it('8匹ぜんぶに、本気のリフティングで勝ったときだけ、そろう', () => {
    const won = (n: number) => save({ ...end, lift: Object.fromEntries(Object.keys(FRIENDS).map((id, i) => [id, { win: 2, loss: 0, rally: 50, perfect: 3, ex: { win: i < n ? 1 : 0, loss: 1 } }])) });
    expect([won(0), won(7), won(8)].map(sweptLift)).toEqual([false, false, true]);
  });
});
