import { describe, expect, it } from 'vitest';
import { crowned, newSave, SaveManager, type Store } from '../../src/core/save';

class Mem implements Store {
  m = new Map<string, string>();
  getItem = (k: string): string | null => this.m.get(k) ?? null;
  setItem = (k: string, v: string): void => void this.m.set(k, v);
  removeItem = (k: string): void => void this.m.delete(k);
}
const open = (st: Store, late: string[] = [], name = ''): SaveManager => {
  const s = new SaveManager(st);
  s.onLate = () => late.push(name);
  return s;
};

describe('同じゲームを2つの画面で開いても、記録がもどらない', () => {
  it('ほかの画面で先へ進んでいたら、古いほうは書かずに、1度だけ知らせる', () => {
    const st = new Mem(), late: string[] = [], old = open(st, late, '古い');
    old.data.goals = 1;
    old.save();
    const now = open(st, late, '新しい');
    for (let i = 2; i <= 5; i++) {
      now.data.goals = i;
      expect(now.save()).toBe(true);
    }
    // 古い画面へもどってきた
    expect(old.check()).toBe(true);
    old.data.goals = 99;
    expect([old.save(), old.save()]).toEqual([false, false]);
    expect(late).toEqual(['古い']);
    expect(new SaveManager(st).data.goals).toBe(5);
    // 新しいほうは、そのまま続けられる
    now.data.goals = 6;
    expect([now.check(), now.save(), new SaveManager(st).data.goals]).toEqual([false, true, 6]);
  });

  it('もどって見るまえに書こうとしても、気づく', () => {
    const st = new Mem(), late: string[] = [], a = open(st, late, 'a'), b = open(st);
    b.data.goals = 3;
    b.save();
    a.soon(0);
    a.flush();
    expect([late, new SaveManager(st).data.goals]).toEqual([['a'], 3]);
  });

  it('ほかの画面が、離れるときに同じ中身を書いただけなら、じゃまをしない', () => {
    const st = new Mem(), late: string[] = [], a = open(st, late, 'a');
    a.data.goals = 1;
    a.save(1000);
    const b = open(st, late, 'b');
    a.data.playSec += 12.5;
    a.save(2000);
    expect(b.check()).toBe(false);
    b.data.goals = 2;
    expect(b.save(3000)).toBe(true);
    expect([late, new SaveManager(st).data.goals]).toEqual([[], 2]);
  });

  it('途中で切れた書き込みを、ほかの画面の記録と取りちがえない', () => {
    const st = new Mem(), a = new SaveManager(st);
    for (const n of [1, 2]) {
      a.data.goals = n;
      a.save();
    }
    const newest = [...st.m].find(([, v]) => JSON.parse(v).seq === 2)![0];
    st.m.set(newest, st.m.get(newest)!.slice(0, 80));
    for (const both of [false, true]) {
      if (both) for (const [k, v] of st.m) st.m.set(k, v.slice(0, 60)); // 両方だめでも、はじめから遊んで、残せる
      const late: string[] = [], b = open(st, late, 'b');
      b.data.goals = 7;
      expect([b.data.goals, b.save(), late, new SaveManager(st).data.goals]).toEqual([7, true, [], 7]);
    }
  });

  it('引き継ぎコードは、ほかの画面が先へ進んでいても、入れた記録になる', () => {
    const st = new Mem(), a = open(st), b = open(st), far = new SaveManager(new Mem());
    b.data.goals = 4;
    b.save();
    far.data.goals = 50;
    expect([a.import(far.export()), new SaveManager(st).data.goals]).toEqual([true, 50]);
  });

  it('記録を消された（ブラウザーの設定などで）ときは、いまの続きをまた書く', () => {
    const st = new Mem(), a = open(st);
    a.data.goals = 8;
    a.save();
    st.m.clear();
    expect([a.check(), a.save(), new SaveManager(st).data.goals]).toEqual([false, true, 8]);
  });
});

describe('題名の星', () => {
  it('ともるのは、旅のおわりまで見た人だけ。はじめからにすると、消える', () => {
    const d = newSave();
    for (const step of ['opening', 'town', 'after', 'done'] as const) expect(crowned({ ...d, step })).toBe(false);
    expect(crowned({ ...d, step: 'final' })).toBe(true);
    const s = new SaveManager(new Mem());
    Object.assign(s.data, { step: 'done', flags: { summer: 1 } });
    expect(crowned(s.data)).toBe(true);
    s.reset();
    expect(crowned(s.data)).toBe(false);
  });
});
