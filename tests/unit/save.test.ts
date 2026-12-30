import { describe, expect, it } from 'vitest';
import { newSave, normalize, SaveManager, type SavedGame, type Store } from '../../src/core/save';

class Mem implements Store {
  m = new Map<string, string>();
  quota = Infinity;
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    if (v.length > this.quota) throw new Error('QuotaExceededError');
    this.m.set(k, v);
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
}

const game = (moves: string[]): SavedGame => ({
  opponent: 'daniele', mode: 'story', moves, clock: { w: 60000, b: 45500 }, seed: 5, undos: 1, hintsUsed: 2, startedAt: 1,
  options: { level: 'easy', side: 'w', handicap: 'none', teacher: true, hints: true, undo: true, base: 600, inc: 5 },
});

describe('自動保存', () => {
  it('章・位置・戦績・収集・設定・対局の手順が、そのまま戻る', () => {
    const st = new Mem(), a = new SaveManager(st);
    a.data.step = 'match';
    a.data.started = true;
    a.data.exp = 'new';
    a.data.place = { x: 1.25, z: -3.5, yaw: 0.7 };
    a.data.tally.daniele = { win: 1, loss: 2, draw: 0, best: 14 };
    a.data.found.maritozzo = 123;
    a.data.settings.bgm = 0.25;
    a.data.settings.view = '2d';
    a.data.game = game(['e2e4', 'e7e5', 'g1f3']);
    a.save(1000);
    const b = new SaveManager(st);
    expect(b.data).toEqual(a.data);
    expect(b.data.game!.moves).toEqual(['e2e4', 'e7e5', 'g1f3']);
    expect(b.recovered).toBe(false);
  });

  it('物語の一局とフリーバトルの指しかけを、別々に覚えておく', () => {
    const st = new Mem(), a = new SaveManager(st);
    a.data.game = game(['e2e4', 'e7e5']);
    a.data.free = { ...game(['d2d4']), mode: 'free' };
    a.data.last = 'free';
    a.save();
    const b = new SaveManager(st).data;
    expect([b.game!.moves, b.free!.moves, b.last]).toEqual([['e2e4', 'e7e5'], ['d2d4'], 'free']);
  });

  it('リフティングの強さが3段階だったころの記録は「ふつう」になり、戦績は残る。「本気」を開いた印と戦績も残る', () => {
    for (const lift of ['easy', 'normal', 'hard', undefined]) expect(normalize({ v: 1, prefs: { lift } })!.prefs.lift).toBe('normal');
    const old = normalize({ v: 1, lift: { daniele: { win: 3, loss: 1, rally: 12, perfect: 20 } } })!;
    expect(old.lift.daniele).toEqual({ win: 3, loss: 1, rally: 12, perfect: 20 });
    const st = new Mem(), a = new SaveManager(st);
    a.data.prefs.lift = 'ex';
    a.data.lift.daniele = { win: 1, loss: 2, rally: 14, perfect: 9, ex: { win: 0, loss: 1 } };
    a.save();
    const b = new SaveManager(st).data;
    expect([b.prefs.lift, b.lift.daniele]).toEqual(['ex', a.data.lift.daniele]);
  });

  it('置き場が1つだったころの記録でも、フリーバトルの続きは失われない', () => {
    const d = normalize({ v: 1, started: true, game: { ...game(['e2e4']), mode: 'free' } })!;
    expect([d.game, d.free!.moves, d.last]).toEqual([null, ['e2e4'], 'free']);
    // 開けない対局は、フリーバトルの側でも捨てる
    expect(normalize({ v: 1, free: { ...game(['e2e4']), mode: 'free', opponent: 'luca' } })!.free).toBeNull();
    expect(normalize({ v: 1, last: 'moon' })!.last).toBe('story');
    expect([normalize({ v: 1, exp: 'expert' })!.exp, normalize({ v: 1, exp: 'skilled' })!.exp]).toEqual([null, 'skilled']);
  });

  it('庭ですぐ兄と指していたころの記録は、街の足あと集めから。指しかけの局や、まだ見ていない結果があれば、そのまま続ける', () => {
    const old = (x: object): string => normalize({ v: 1, started: true, step: 'match', ...x })!.step;
    expect(old({})).toBe('town');
    expect(old({ tally: { daniele: { win: 0, loss: 1, draw: 0 } } })).toBe('town');
    expect(old({ game: game(['e2e4']) })).toBe('match');
    expect(old({ flags: { outcome: 2 } })).toBe('match');
    expect(old({ flags: { gate: 1, marks: 31 } })).toBe('match');
    // もう先へ進んでいる人は、そのまま
    for (const step of ['meet', 'lesson', 'after', 'done']) expect(normalize({ v: 1, step })!.step).toBe(step);
  });

  it('いちばん新しい記録を読む。何度書いても同じ', () => {
    const st = new Mem(), a = new SaveManager(st);
    for (let i = 1; i <= 9; i++) {
      a.data.goals = i;
      a.save();
      expect(new SaveManager(st).data.goals).toBe(i);
    }
  });

  it('最後の書き込みが途中で切れても、ひとつ前の記録から続けられる', () => {
    const st = new Mem(), a = new SaveManager(st);
    a.data.game = game(['e2e4']);
    a.save();
    a.data.game = game(['e2e4', 'e7e5']);
    a.save();
    const keys = [...st.m.keys()];
    const newest = keys.find((k) => JSON.parse(st.m.get(k)!).seq === 2)!;
    st.m.set(newest, st.m.get(newest)!.slice(0, 80));
    const b = new SaveManager(st);
    expect(b.data.game!.moves).toEqual(['e2e4']);
    expect(b.recovered).toBe(true);
    // その後の保存で、壊れたほうが上書きされる
    b.data.game = game(['e2e4', 'c7c5']);
    b.save();
    expect(new SaveManager(st).data.game!.moves).toEqual(['e2e4', 'c7c5']);
  });

  it('中身が書き換わっていたら検査値で気づく', () => {
    const st = new Mem(), a = new SaveManager(st);
    a.data.goals = 3;
    a.save();
    for (const [k, v] of st.m) st.m.set(k, v.replace('\\"goals\\":3', '\\"goals\\":9'));
    expect(new SaveManager(st).data.goals).toBe(0);
  });

  it('保存できない環境でも遊べる', () => {
    const a = new SaveManager(null);
    expect(a.status).toBe('unavailable');
    expect(a.save()).toBe(false);
    expect(a.data.step).toBe('opening');
  });

  it('容量があふれたら知らせ、前の記録は残す', () => {
    const st = new Mem(), a = new SaveManager(st);
    a.data.goals = 1;
    a.save();
    const seen: string[] = [];
    a.onStatus = (s) => seen.push(s);
    st.quota = 10;
    a.data.goals = 2;
    expect(a.save()).toBe(false);
    expect(seen).toEqual(['full']);
    st.quota = Infinity;
    expect(new SaveManager(st).data.goals).toBe(1);
  });

  it('はじめからでも設定は残る', () => {
    const a = new SaveManager(new Mem());
    a.data.settings.text = 3;
    a.data.step = 'after';
    a.reset();
    expect(a.data.step).toBe('opening');
    expect(a.data.settings.text).toBe(3);
  });

  it('引き継ぎコードで別の端末へ移せる。壊れたコードは受けつけない', () => {
    const a = new SaveManager(new Mem()), b = new SaveManager(new Mem());
    a.data.found.maritozzo = 1;
    a.data.game = game(['d2d4']);
    const code = a.export();
    expect(b.import(code)).toBe(true);
    expect(b.data.found.maritozzo).toBe(1);
    expect(b.data.game!.moves).toEqual(['d2d4']);
    expect(b.import(code.slice(0, -6))).toBe(false);
    expect(b.import('')).toBe(false);
    expect(b.data.found.maritozzo).toBe(1);
  });

  it('知らない項目は無視し、欠けた項目は既定値で埋める', () => {
    const d = normalize({ v: 1, goals: 'x', settings: { bgm: 0.1, master: 'loud' }, game: { moves: [1] }, extra: 1 })!;
    expect(d.goals).toBe(0);
    expect(d.settings.bgm).toBe(0.1);
    expect(d.settings.master).toBe(newSave().settings.master);
    expect(d.game).toBeNull();
    // 知らない相手の対局は開かない（開くと、相手の手番で止まってしまう）
    expect(normalize({ v: 1, game: { ...game(['e2e4']), opponent: 'luca' } })!.game).toBeNull();
    expect(normalize({ v: 1, game: game(['e2e4']) })!.game!.moves).toEqual(['e2e4']);
    expect('extra' in d).toBe(false);
    expect(normalize({ v: 99 })).toBeNull();
    expect(normalize(null)).toBeNull();
  });
});
