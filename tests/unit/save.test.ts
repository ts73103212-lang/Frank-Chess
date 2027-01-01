import { describe, expect, it } from 'vitest';
import { defaultMatch, newSave, normalize, SaveManager, type SavedGame, type Store, storyLevel } from '../../src/core/save';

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
  it('街が1つだったころの記録は、ローマにいるものとして読む。旅の記録は、そのまま戻る', () => {
    for (const v of [1, 2]) {
      const d = normalize({ v, started: true, step: 'town', flags: { marks: 3 }, visited: ['roma'], place: { x: 1, z: 2, yaw: 0 } })!;
      expect([d.city, d.trips, d.step, d.flags.marks, d.place]).toEqual(['roma', {}, 'town', 3, { x: 1, z: 2, yaw: 0 }]);
    }
    const s = newSave(), trip = { done: { cafe: 1700000000000 }, flags: { met: 1 }, place: { x: 3, z: 4, yaw: 1 }, outcome: null };
    Object.assign(s, { started: true, step: 'after', trips: { bari: trip } });
    const back = normalize(JSON.parse(JSON.stringify(s)))!;
    expect(back.trips.bari).toEqual(trip);
    // その街がまだ入っていないゲームで開いたら、ローマから。旅の記録は消さない
    const away = normalize({ ...JSON.parse(JSON.stringify(s)), city: 'atlantide', trips: { atlantide: trip } })!;
    expect([away.city, away.trips.atlantide]).toEqual(['roma', trip]);
  });
  it('章・位置・戦績・収集・設定・対局の手順が、そのまま戻る', () => {
    const st = new Mem(), a = new SaveManager(st);
    a.data.step = 'town';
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
    expect(storyLevel(normalize({ v: 1, exp: 'skilled' })!)).toBe('normal');
    expect(storyLevel(normalize({ v: 1, exp: 'new', prefs: { story: 'max' } })!)).toBe('easy');
    // 「つよい」があったころの記録は、「歯ごたえ」に。指しかけの一局も、そのまま続けられる
    const g = { opponent: 'tito', mode: 'story', moves: ['e2e4'], options: { ...defaultMatch(), level: 'hard' } };
    const was = normalize({ v: 1, exp: 'new', prefs: { story: 'hard', match: { ...defaultMatch(), level: 'hard' } }, game: g, free: { ...g, mode: 'free' } })!;
    expect([storyLevel(was), was.prefs.match.level, was.game!.options.level, was.free!.options.level]).toEqual(['normal', 'normal', 'normal', 'normal']);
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

  it('城の上の一局が旅の終わりに移る前の記録は、門の前の兄に会いに行く所から。兄との指しかけは、フリーバトルに残る', () => {
    const old = (x: object) => normalize({ v: 1, started: true, step: 'match', ...x })!;
    // まだ切符のない人は、街の足あと集めから。集めた数は、そのまま
    for (const x of [{}, { tally: { daniele: { win: 0, loss: 1, draw: 0 } } }, { flags: { outcome: 2 } }, { step: 'after' }]) {
      const d = old(x);
      expect([d.step, d.flags.outcome]).toEqual(['town', undefined]);
    }
    // 門は閉じなおし、城の上で終えた人は庭から始める
    const up = old({ flags: { gate: 1, marks: 31, top: 1, met: 1, tito: 1 }, place: { x: 1, z: -203, yaw: 0 } });
    expect([up.step, up.flags, up.place]).toEqual(['town', { marks: 31, tito: 1 }, null]);
    // 指しかけの一局は、なくならない
    const kept = old({ game: { ...game(['e2e4']), opponent: 'daniele', venue: 'terrace' } });
    expect([kept.step, kept.game, kept.free!.moves, kept.free!.mode, kept.free!.venue, kept.last]).toEqual(['town', null, ['e2e4'], 'free', 'garden', 'free']);
    const cat = old({ step: 'town', flags: { outcome: 11 }, game: { ...game(['e2e4']), opponent: 'tito', venue: 'tito' } });
    expect([cat.step, cat.game!.opponent, cat.flags.outcome]).toEqual(['town', 'tito', 11]);
    // もう先へ進んでいる人と、まだ始めたばかりの人は、そのまま
    for (const step of ['meet', 'lesson', 'done']) expect(old({ step }).step).toBe(step);
    expect(old({ step: 'after', flags: { ticket: 1 } }).step).toBe('after');
    // いまの記録には、何もしない
    const now = normalize({ v: 2, step: 'final', flags: { gate: 1, outcome: 1 } })!;
    expect([now.step, now.flags]).toEqual(['final', { gate: 1, outcome: 1 }]);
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
    expect(normalize({ v: 2, game: game(['e2e4']) })!.game!.moves).toEqual(['e2e4']);
    expect('extra' in d).toBe(false);
    expect(normalize({ v: 99 })).toBeNull();
    expect(normalize(null)).toBeNull();
  });
});
