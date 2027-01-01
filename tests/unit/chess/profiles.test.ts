import { describe, expect, it } from 'vitest';
import { PROFILES, profileFor } from '../../../src/chess/profiles';

describe('対局相手の設定', () => {
  const characters = ['daniele', 'luca', 'fabio', 'ale', 'marco', 'rino', 'gianluigi', 'andrea'];

  it('全員に3つの難易度があり、IDがキーと一致する', () => {
    for (const c of characters) {
      for (const level of ['easy', 'normal', 'hard'] as const) expect(profileFor(c, level).id).toBe(`${c}-${level}`);
      expect(profileFor(c).id).toBe(`${c}-normal`);
      expect(PROFILES[`${c}-ex`].id).toBe(`${c}-ex`);
    }
    for (const [key, p] of Object.entries(PROFILES)) expect(p.id).toBe(key);
  });

  it('「やさしい」は物語と同じ強さ。「ふつう」「つよい」「本気」と、上ほど深く読む', () => {
    for (const c of characters) {
      const story = PROFILES[c === 'daniele' ? 'daniele-first' : `${c}-story`], [a, b, d] = (['easy', 'normal', 'hard'] as const).map((l) => profileFor(c, l).strength);
      expect(a, c).toEqual(story.strength);
      expect(d.nodes, c).toBeGreaterThan(b.nodes!);
      if (c !== 'daniele') expect(PROFILES[`${c}-ex`].strength.nodes, c).toBeGreaterThan(d.nodes!);
    }
  });

  it('完成したIDをそのまま渡せ、知らない相手はエラーにする', () => {
    expect(profileFor('daniele-first').strength.mercyLeadCp).toBeGreaterThan(0);
    expect(profileFor('daniele-ex', 'easy').id).toBe('daniele-ex');
    expect(() => profileFor('nobody')).toThrow();
  });

  it('本気のダニエレは手加減も揺らぎもなく、最も深く、広い定跡で指す', () => {
    const { strength: s } = PROFILES['daniele-ex'];
    expect(s).toMatchObject({ noiseCp: 0, oversight: 0, book: 'full' });
    expect(s.mercyLeadCp).toBeUndefined();
    expect(s.nodes).toBeUndefined();
    for (const p of Object.values(PROFILES)) expect(p.strength.maxDepth).toBeLessThanOrEqual(s.maxDepth);
  });

  it('本気のダニエレ以外は、端末の速さで強さが変わらないよう局面数で制限する', () => {
    for (const p of Object.values(PROFILES)) if (p.id !== 'daniele-ex') expect(p.strength.nodes, p.id).toBeGreaterThan(0);
  });
});
