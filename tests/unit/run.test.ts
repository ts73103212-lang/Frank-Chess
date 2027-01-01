import { describe, expect, it } from 'vitest';
import '../../src/cities';
import { FOES } from '../../src/data/foes';
import { PENDANT, temperOf } from '../../src/data/temper';
import { defaultMatch, newSave, normalize, type Run } from '../../src/core/save';
import { encore, type Entry, lineup } from '../../src/game/run';
import { isCat } from '../../src/characters/coat';
import { PIECES } from '../../src/world/gate';

const DOGS = ['luca', 'fabio', 'ale', 'marco', 'rino', 'gianluigi', 'andrea'];
const entry = (id: string, ex = false): Entry => ({ id, cat: isCat(id), power: temperOf(id).power, ex: ex ? temperOf(id, true).power : 0 });
/** くり返しても同じになる、くじ */
const seeded = (n: number) => () => ((n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const all = (ex: boolean): Entry[] => Object.keys(FOES).filter((id) => id !== '_sample_cat').map((id) => entry(id, ex && !isCat(id)));

describe('相手の手ごたえ', () => {
  it('どの相手にも、10段階の数と、指し方のことばがある。本気は、物語より上', () => {
    for (const id of Object.keys(FOES)) for (const ex of [false, true]) {
      const t = temperOf(id, ex);
      expect(t.power, id).toBeGreaterThanOrEqual(1);
      expect(t.power, id).toBeLessThanOrEqual(10);
      expect(t.name.length, id).toBeLessThanOrEqual(11);
      expect(t.text.length, id).toBeGreaterThan(12);
      expect(t.text.length, id).toBeLessThanOrEqual(48);
    }
    for (const id of ['daniele', ...DOGS]) expect(temperOf(id, true).power, id).toBeGreaterThan(temperOf(id).power);
    expect(Math.max(...['daniele', ...DOGS].map((id) => temperOf(id, true).power))).toBe(temperOf('daniele', true).power);
  });
  it('強さをしめす駒は、首にさげた駒と同じ形', () => {
    expect(DOGS.map((id) => PENDANT[id][0])).toEqual(PIECES.map(([t]) => t));
    expect([PENDANT.daniele[0], PENDANT.tito]).toEqual(['k', undefined]);
  });
});

describe('ランダム連戦', () => {
  it('同じ相手は出ない。だんだん強くなり、さいごは、いちばん強い3匹のだれか', () => {
    const pool = all(false), top = [...pool].sort((a, b) => b.power - a.power).slice(0, 3).map((e) => e.id);
    for (const n of [3, 5]) {
      const sum = Array.from({ length: n }, () => 0), seen = new Set<string>(), lasts = new Set<string>();
      for (let i = 0; i < 400; i++) {
        const l = lineup(pool, n, seeded(i * 97 + 5)), p = l.map((id) => temperOf(id).power);
        expect(new Set(l).size).toBe(n);
        expect(top).toContain(l.at(-1));
        expect(Math.max(...p)).toBe(p.at(-1));
        // ねこばかりにならない
        expect(l.filter(isCat).length).toBeLessThanOrEqual(1);
        p.forEach((x, k) => (sum[k] += x));
        l.forEach((id) => seen.add(id));
        lasts.add(l.at(-1)!);
      }
      for (let k = 1; k < n; k++) expect(sum[k], `${n}局の${k + 1}局め`).toBeGreaterThan(sum[k - 1]);
      // 毎回ちがう顔ぶれ
      expect(lasts.size).toBe(3);
      for (const id of ['daniele', ...DOGS]) expect(seen, id).toContain(id);
    }
  });
  it('旅のはじめは、会った相手だけで。足りなければ、始められない', () => {
    const rome = ['daniele', 'tito', 'adriano'].map((id) => entry(id));
    for (let i = 0; i < 20; i++) expect([...lineup(rome, 3, seeded(i))].sort()).toEqual(['adriano', 'daniele', 'tito']);
    expect(lineup(rome, 5)).toEqual([]);
    expect(lineup(rome.slice(0, 2), 3)).toEqual([]);
  });
  it('さいごの一局の前まで全勝なら、「本気」を選べる子が来る。1つでも落とすか、だれも開いていなければ、そのまま', () => {
    const foes = ['tito', 'andrea', 'rino'];
    for (let i = 0; i < 40; i++) expect(['daniele', 'fabio', 'marco', 'rino', 'gianluigi']).toContain(encore(all(true), foes, ['win', 'win'], seeded(i)));
    expect(encore(all(true), foes, ['win', 'draw'])).toBeNull();
    expect(encore(all(true), foes, ['win'])).toBeNull();
    expect(encore(all(false), foes, ['win', 'win'])).toBeNull();
  });
  it('とちゅうの連戦は、書いて読み直しても残る。終わったものと、こわれたものは、持ちこさない', () => {
    const run: Run = { foes: ['tito', 'luca', 'daniele'], marks: ['win'], side: 'r', options: defaultMatch() }, d = { ...newSave(), run, runs: { 3: { played: 2, best: 3, full: 1 } } };
    const back = (r: unknown) => normalize(JSON.parse(JSON.stringify({ ...d, run: r })))!;
    expect(back(run).run).toEqual(run);
    expect(back(run).runs).toEqual(d.runs);
    expect(back({ ...run, marks: ['win', 'win', 'loss'] }).run).toBeNull();
    expect(back({ ...run, foes: ['tito', 'nobody', 'daniele'] }).run).toBeNull();
    expect(back({ foes: 3 }).run).toBeNull();
    expect(normalize({ v: 1 })!.runs).toEqual({});
  });
});
