import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as foes from '../../src/data/foes';
import { TOWN_PLACES } from '../../src/data/places';
import { PUZZLES } from '../../src/data/puzzles';
import { FINDS, INSPECT } from '../../src/data/rome';
import * as town from '../../src/data/town';
import { inZones, type RawTown, readTown } from '../../src/world/townmap';

const MAP = readTown(JSON.parse(readFileSync(new URL('../../public/assets/models/rome_map.json', import.meta.url), 'utf8')) as RawTown);
const { STOPS } = town;
/** 文だけを、深い所まで集める */
const texts = (x: unknown): string[] => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(texts) : []);

describe('ローマの金の足あと', () => {
  it('五つ。詰めチェス3問と、ねことの2局。兄との一局までに、どれも一度は経験する', () => {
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
    for (const g of [...STOPS.map((s) => s.goal), town.GATE_GOAL]) expect([...g].length, g).toBeLessThanOrEqual(13);
  });

  it('調べる物には、どれも言葉がある', () => {
    for (const t of TOWN_PLACES) {
      if (t.id !== 'bell' && !(t.id.startsWith('cat') && t.find === 'gatti')) expect(INSPECT[t.id], t.id).toBeDefined();
      if (t.find) expect(FINDS.some((f) => f.id === t.find), t.find).toBe(true);
    }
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
