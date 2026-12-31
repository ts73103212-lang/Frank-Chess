import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as foes from '../../src/data/foes';
import { BROTHER_AT, TOWN_PLACES } from '../../src/data/places';
import { PUZZLES } from '../../src/data/puzzles';
import { FINDS, INSPECT } from '../../src/data/rome';
import { STORY_GAMES } from '../../src/data/storyGames';
import * as town from '../../src/data/town';
import { inZones, type RawTown, readTown } from '../../src/world/townmap';

const MAP = readTown(JSON.parse(readFileSync(new URL('../../public/assets/models/rome_map.json', import.meta.url), 'utf8')) as RawTown);
const { STOPS } = town;
/** 文だけを、深い所まで集める */
const texts = (x: unknown): string[] => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(texts) : []);

describe('ローマの金の足あと', () => {
  it('五つ。詰めチェス3問と、ねことの2局。切符をもらうまでに、どれも一度は経験する', () => {
    expect(STOPS).toHaveLength(5);
    expect(STOPS.filter((s) => s.foe).map((s) => s.foe)).toEqual(['tito', 'adriano']);
    const ids = STOPS.filter((s) => s.puzzle).map((s) => s.puzzle);
    expect(ids).toEqual(['roma-1', 'roma-2', 'roma-3']);
    for (const id of ids) expect(PUZZLES.some((q) => q.id === id), id!).toBe(true);
    // どの用事も、詰めチェスか対局のどちらか片方
    for (const s of STOPS) expect(Number(!!s.puzzle) + Number(!!s.foe), s.id).toBe(1);
  });

  it('指す所は、どれも歩いてよい範囲の中にある。ねことの対局には、それぞれの声がある', () => {
    for (const s of STOPS) {
      const v = MAP.venues[s.venue];
      expect(inZones(MAP.zones.filter((z) => z.area === v.area), v.x, v.z), s.id).toBe(true);
      if (s.foe) expect(foes.FOES[s.foe].venue).toBe(s.venue);
    }
  });

  it('行き先の文は、縦画面の1行に収まる', () => {
    for (const g of [...STOPS.map((s) => s.goal), town.GATE_GOAL, town.FINAL_GOAL]) expect([...g].length, g).toBeLessThanOrEqual(13);
  });

  it('ねことは、駒の少ない盤・クイーン落ち・ルーク落ち・ふつうの盤から選べる', () => {
    expect(Object.keys(town.ODDS).sort()).toEqual(['few', 'none', 'queen', 'rook']);
    for (const id of ['tito', 'adriano'] as const) {
      expect(STORY_GAMES[id].startFen, id).toBeDefined();
      expect(town.CAT_ODDS[id].who).toBe(id);
    }
  });

  it('城の門の前で兄が待つ所は、歩いてよい範囲の中。門番のねこの席や、門の入り口をふさがない', () => {
    const b = BROTHER_AT.gate, v = MAP.venues.gate;
    expect(inZones(MAP.zones.filter((z) => z.area === 'castle'), b.x, b.z)).toBe(true);
    expect(Math.hypot(b.x - v.x - 1.45, b.z - v.z + 0.74)).toBeGreaterThan(1);
    expect(Math.hypot(b.x + 12, b.z + 51.4)).toBeGreaterThan(1.8);
    // 門の七つのくぼみは、旅で会う友だちの数と同じ
    expect(Object.keys(MAP.areas.castle.points).filter((n) => n.startsWith('sock'))).toHaveLength(7);
  });

  it('調べる物には、どれも言葉がある', () => {
    for (const t of TOWN_PLACES) {
      if (t.id !== 'bell' && !(t.id.startsWith('cat') && t.find === 'gatti')) expect(INSPECT[t.id], t.id).toBeDefined();
      if (t.find) expect(FINDS.some((f) => f.id === t.find), t.find).toBe(true);
    }
  });

  it('場所と場所の境目は、広く通りぬけられる', () => {
    const raw = JSON.parse(readFileSync(new URL('../../public/assets/models/rome_map.json', import.meta.url), 'utf8')) as RawTown;
    const solid = Object.values(raw.areas).flatMap((a) => a.colliders), body = 0.28;
    // フランクの体の中心が、そこに立てるか（x=東、y=北）
    const free = (x: number, y: number): boolean => inZones(MAP.zones, x, -y) && solid.every((c) => {
      if (c.t !== 'box') return Math.hypot(x - c.c[0], y - c.c[1]) >= c.r + body;
      const gap = (v: number, a: number, b: number): number => Math.max(Math.min(a, b) - v, 0, v - Math.max(a, b));
      return Math.hypot(gap(x, c.a[0], c.b[0]), gap(y, c.a[1], c.b[1])) >= body;
    });
    const widest = (at: (v: number) => [number, number], from: number, to: number): number => {
      let run = 0, best = 0;
      for (let v = from; v <= to; v += 0.05) best = Math.max(best, (run = free(...at(v)) ? run + 0.05 : 0));
      return best;
    };
    expect(widest((y) => [8.17, y], -6, 8), '庭と路地').toBeGreaterThan(3.5);
    expect(widest((x) => [x, 6.7], 20, 32), '路地と凱旋門').toBeGreaterThan(4.5);
    expect(widest((x) => [x, 10.5], 20, 32), '凱旋門の下').toBeGreaterThan(4.5);
    expect(widest((y) => [10, y], 14, 30), 'コロッセオ前と川辺').toBeGreaterThan(5);
    expect(widest((x) => [x, 22.8], -20, 0), '川辺と橋').toBeGreaterThan(5);
    expect(widest((x) => [x, 43.6], -20, 0), '橋と城の前').toBeGreaterThan(5);
  });

  it('床どうしは重ならない（重なると、歩くたびにちらつく）', () => {
    for (const [name, a] of Object.entries(MAP.areas))
      for (const [i, f] of a.floors.entries())
        for (const g of a.floors.slice(i + 1)) {
          if (!f.rect || !g.rect || f.tex === g.tex) continue; // 同じ絵なら、つなぎ目を少し重ねてよい
          const w = Math.min(f.rect[1], g.rect[1]) - Math.max(f.rect[0], g.rect[0]), d = Math.min(f.rect[3], g.rect[3]) - Math.max(f.rect[2], g.rect[2]);
          expect(w > 0.03 && d > 0.03, `${name}: ${f.tex} と ${g.tex}`).toBe(false);
        }
  });

  it('街の言葉に、大会の名前・年・勝った国は出てこない', () => {
    for (const s of [...texts(town), ...texts(foes), ...texts(INSPECT), ...texts(FINDS)]) expect(s).not.toMatch(/ワールドカップ|W杯|Ｗ杯|2006|FIFA|優勝/i);
  });
});
