import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Game } from '../../src/chess/rules';
import { newSave, normalize, SaveManager, type Store } from '../../src/core/save';
import { ROME_SKETCH } from '../../src/data/romeMap';
import { BROTHER_AT } from '../../src/data/places';
import { STOPS } from '../../src/data/town';
import { FRIENDS } from '../../src/data/friends';
import { allOpen, chapters } from '../../src/game/milestones';
import { plainMarks, streets } from '../../src/ui/streetmap';
import { inZones, type RawTown, readTown } from '../../src/world/townmap';

const MAP = readTown(JSON.parse(readFileSync(new URL('../../public/assets/models/rome_map.json', import.meta.url), 'utf8')) as RawTown);
const mem = (): Store & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

describe('節目へ飛ぶ（確認用）', () => {
  const all = chapters().flatMap((c) => c.list);
  it('飛んでいる間は何も書かない。途中で閉じても、もどっても、本人の記録が残る', () => {
    const st = mem(), a = new SaveManager(st);
    Object.assign(a.data, { started: true, step: 'town', flags: { marks: 7 }, place: { x: 1, z: 2, yaw: 0 } });
    a.save(5);
    const mine = structuredClone(a.data);
    for (const m of all) {
      a.peek(m.data);
      const kept = JSON.stringify([...st.m]);
      a.data.flags.marks = 31;
      a.data.step = 'done';
      expect(a.save(), m.id).toBe(true);
      a.soon(0);
      a.flush();
      expect(JSON.stringify([...st.m]), m.id).toBe(kept);
      expect({ ...new SaveManager(st).data, updatedAt: 0 }, m.id).toEqual({ ...mine, updatedAt: 0 });
    }
    // 引き継ぎコードも、本人の記録で作る
    const b = new SaveManager(mem());
    expect(b.import(a.export())).toBe(true);
    expect(b.data.flags.marks).toBe(7);
    a.unpeek();
    expect({ ...a.data, updatedAt: 0 }).toEqual({ ...mine, updatedAt: 0 });
  });
  it('旅の終わりがある街には、おわりの場面の節目が4つ。勝つ一手まえの盤は、f7 で詰む', () => {
    const last = all.filter((m) => /-(card|mate|won|credits)$/.test(m.id));
    expect(last.map((m) => m.id)).toEqual(['milano-card', 'milano-mate', 'milano-won', 'milano-credits']);
    const g = last[1].data.game!, b = Game.fromMoves(g.startFen, g.moves);
    expect(b.legalMoves().find((m) => m.uci === 'h5f7')?.mate).toBe(true);
    expect(last.map((m) => m.act)).toEqual([undefined, undefined, 'finale', 'finale']);
  });
  it('×の印の盤では、キングもルークも、行けないマスがある', () => {
    const g = all.find((m) => m.id === 'barred')!.data.game!, b = Game.fromMoves(g.startFen, g.moves), to = (sq: string) => b.legalMoves().filter((m) => m.uci.startsWith(sq)).map((m) => m.uci.slice(2, 4));
    expect(b.turn).toBe('w');
    expect(to('e1')).toEqual(expect.arrayContaining(['d1', 'd2', 'f1']));
    expect(to('e1')).not.toContain('f2');
    expect(to('e2').every((s) => s[0] === 'e')).toBe(true);
  });
  it('場面チェックのページの、はじめの記録では、どの友だちとも本気で遊べて、大会も開いている', () => {
    const d = normalize(JSON.parse(JSON.stringify({ ...newSave(), ...allOpen() })))!;
    expect(d.started && d.step === 'done' && !!d.flags.cup && !!d.flags.summer).toBe(true);
    for (const id of Object.keys(FRIENDS)) expect([id, !!d.lift[id]?.ex?.win]).toEqual([id, true]);
  });
  it('どの節目の記録も、保存できる形になっていて、立つ所は歩いてよい範囲の中', () => {
    expect(new Set(all.map((m) => m.id)).size).toBe(all.length);
    for (const m of all) {
      const d = normalize(JSON.parse(JSON.stringify({ ...newSave(), ...m.data })))!, p = m.data.place;
      expect([d.step, d.exp, d.city, !!d.game], m.id).toEqual([m.data.step, m.data.exp ?? null, m.data.city ?? 'roma', !!m.data.game]);
      if (p) expect(inZones(MAP.zones, p.x, p.z), m.id).toBe(true);
    }
  });
});

describe('街の小さな地図', () => {
  const on = streets(MAP.zones);
  it('歩いてつながる街だけを描く。城の上は入れない。目じるしも行き先も、地図の中にある', () => {
    expect([...on].sort()).toEqual(['alley', 'arena', 'castle', 'garden', 'river']);
    const [x0, x1, z0, z1] = ROME_SKETCH.view!, inside = (x: number, z: number) => x > x0 && x < x1 && z > z0 && z < z1;
    for (const m of ROME_SKETCH.marks) expect(inside(m.x + (m.at?.[0] ?? 0), m.z + (m.at?.[1] ?? 0)), m.name).toBe(true);
    for (const s of STOPS) expect(inside(MAP.venues[s.venue].x, MAP.venues[s.venue].z), s.id).toBe(true);
    for (const z of MAP.zones) if (z.rect && on.has(z.area)) expect(inside(z.rect[0], z.rect[2]) && inside(z.rect[1], z.rect[3]), z.area).toBe(true);
    expect(inside(BROTHER_AT.gate.x, BROTHER_AT.gate.z)).toBe(true);
  });
  it('かざりを決めていない街でも、場所の名前が出る', () => {
    const l = plainMarks(MAP.zones, (a) => (on.has(a) ? `${a}の名` : undefined));
    expect(l.map((m) => m.name).sort()).toEqual([...on].map((a) => `${a}の名`).sort());
  });
});
