import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY, ROUTE } from '../../src/cities';
import { defaultMatch, earnestOpen, inEarnest, newSave, normalize, type SaveData } from '../../src/core/save';
import { CITIES } from '../../src/data/cities';
import { MORNING } from '../../src/data/rome';
import { BROTHER, HOW_BALL, HOW_DUEL, SUMMER } from '../../src/data/summer';
import { chapters } from '../../src/game/milestones';
import { newGame, strengthOf } from '../../src/match/session';
import type { Line } from '../../src/ui/talk';
import { inZones, islands, type RawTown, readTown, type TownMap } from '../../src/world/townmap';

const towns = ROUTE.filter((c) => CITIES.some((x) => x.id === c) && c !== 'roma').map((id) => CITY.get(id)!), friends = towns.map((c) => c.friend);
const mapOf = (city: string): TownMap => readTown(JSON.parse(readFileSync(new URL(`../../public/assets/models/${city}_map.json`, import.meta.url), 'utf8')) as RawTown);
const at = (o: Partial<SaveData> = {}): SaveData => ({ ...newSave(), step: 'done', ...o, flags: { summer: 1, ...o.flags } });

describe('もうひとつの夏', () => {
  const said = (id: string): Line[] => {
    const s = SUMMER[id];
    return [...s.hello, s.idle, s.duel, s.ball, ...s.chats.flat(), ...Object.values(s.after).flat()];
  };
  it('七つの街の友だち、みんなのことばがそろっている。話すのは、その友だちとフランクだけ', () => {
    expect(Object.keys(SUMMER).sort()).toEqual([...friends].sort());
    for (const id of friends) {
      const s = SUMMER[id], who = new Set(said(id).map((l) => l.who));
      expect([...who].filter((w) => w !== id && w !== 'frank'), id).toEqual([]);
      expect(s.chats.length, id).toBe(3);
      expect([s.idle.who, s.duel.who, s.ball.who], id).toEqual([id, id, id]);
      for (const l of Object.values(s.after)) expect(l.length, id).toBeGreaterThan(0);
    }
  });
  it('せりふは会話の窓に入る。顔の絵があり、大会の名前や、しくみのことばは出さない', () => {
    for (const l of [...friends.flatMap(said), BROTHER.ball, ...BROTHER.chats.flat(), ...MORNING.slice(-2)]) {
      const rows = l.text.split('\n');
      expect(rows.length, l.text).toBeLessThanOrEqual(3);
      for (const r of rows) expect([...r.replace(/ /g, '')].length, r).toBeLessThanOrEqual(18);
      expect(l.text).not.toMatch(/カップ|[A-ZＡ-Ｚ]杯|[0-9０-９]{3,}|優勝|決勝|二周目|クリア|レベル/);
      expect(existsSync(new URL(`../../public/assets/portraits/${l.who}_${l.face}.webp`, import.meta.url)), `${l.who} ${l.face}`).toBe(true);
    }
  });
  it('えらぶ道は3つ。本気・いつもの強さ・やめる', () => {
    for (const l of [HOW_DUEL, HOW_BALL]) expect(l.map((c) => c.value)).toEqual([true, false, null]);
  });
  it('「本気」は、旅のあとに、街で一度始めた友だちとだけ、いつでも選べる。兄は、城の上で一度指してから', () => {
    const went = { ex_luca: 1, met: 1 };
    expect([earnestOpen(at({ flags: went }), 'luca'), earnestOpen(at({ flags: went }), 'fabio'), earnestOpen(at({ flags: went }), 'daniele'), earnestOpen(at(), 'daniele')]).toEqual([true, false, true, false]);
    // 旅のとちゅうでは、印が残っていても出さない
    expect(earnestOpen({ ...newSave(), step: 'after', flags: went }, 'luca')).toBe(false);
  });
  it('本気の一局は、成長したその子の強さと棋風。兄とは、どう始めても、いちばんの本気', () => {
    const ex = { ...defaultMatch(), level: 'ex' as const };
    for (const id of friends) for (const mode of ['story', 'free'] as const) {
      const g = newGame(id, mode, ex, 1), p = strengthOf(g);
      expect([p.id, inEarnest(g)]).toEqual([`${id}-ex`, true]);
      // 旅のなかの一局より、ずっと深く読み、見落とさない
      const was = strengthOf(newGame(id, 'free', { ...ex, level: 'normal' }, 1)).strength;
      expect(p.strength.nodes!, id).toBeGreaterThan(was.nodes! * 1.9);
      expect(p.strength.oversight, id).toBeLessThan(was.oversight);
    }
    expect([strengthOf(newGame('daniele', 'free', ex, 1)).id, strengthOf(newGame('daniele', 'story', defaultMatch(), 1)).id]).toEqual(['daniele-ex', 'daniele-ex']);
    expect([inEarnest(newGame('daniele', 'story', defaultMatch(), 1)), inEarnest(newGame('daniele', 'free', defaultMatch(), 1)), inEarnest(newGame('tito', 'story', defaultMatch(), 1))]).toEqual([true, false, false]);
  });
  it('本気の戦績と、決着の印は、書いて読み直しても残る', () => {
    const d = at({ tally: { luca: { win: 2, loss: 1, draw: 0, ex: { win: 1, loss: 1, draw: 0 } } } });
    d.trips.bari = { done: { duel: 1 }, flags: { ticket: 1 }, place: null, outcome: { foe: 'luca', result: 'loss', ex: true } };
    const back = normalize(JSON.parse(JSON.stringify(d)))!;
    expect([back.tally.luca, back.trips.bari.outcome]).toEqual([d.tally.luca, d.trips.bari.outcome]);
  });
  it('場面の一覧から、どの友だちのそばへも飛べる。立つ所は、その街の歩ける範囲の中', () => {
    const list = chapters().find((c) => c.title === 'もうひとつの夏')!.list;
    for (const c of towns) {
      const m = list.find((x) => x.id === `summer-${c.id}`)!, map = mapOf(c.id);
      const p = m.data.trips![c.id].place!, s = c.stand[c.stand.length - 1];
      expect(inZones(map.zones, p.x, p.z), c.id).toBe(true);
      expect(Math.hypot(p.x - s.x, p.z - s.z), c.id).toBeLessThan(1.6);
      expect(c.tasks.every((t) => m.data.trips![c.id].done[t.id]), c.id).toBe(true);
    }
  });
  it('終章のどの節目から始めても、七つの街は旅を終えている。会いに行くと、はじめての話にもどる、ということがない', () => {
    const l = chapters()[0].list, late = l.slice(l.findIndex((m) => m.id === 'dawn'));
    expect(late.map((m) => m.id)).toEqual(['dawn', 'final', 'top', 'duel', 'duel-last', 'lost']);
    for (const { id, data } of late) for (const c of towns) {
      expect(data.visited, `${id} ${c.id}`).toContain(c.id);
      expect([data.trips![c.id].flags.ticket, c.tasks.filter((t) => !data.trips![c.id].done[t.id]).length], `${id} ${c.id}`).toEqual([1, 0]);
    }
  });
  it('終章と、もうひとつの夏のどの節目でも、旅で出会った友だちとねこは、もう顔なじみ。「対局」や「リフティング」で、影のままにならない', () => {
    const l = chapters()[0].list, summer = chapters().find((c) => c.title === 'もうひとつの夏')!.list, late = [...l.slice(l.findIndex((m) => m.id === 'dawn')), ...summer], cats = towns.flatMap((c) => c.tasks.flatMap((t) => (t.kind === 'cat' ? [t.cat] : [])));
    expect(cats.length).toBe(towns.length);
    for (const { id, data } of late) expect(['tito', 'adriano', ...towns.map((c) => c.friend), ...cats].filter((k) => !data.flags![k]), id).toEqual([]);
  });
  it('どの街でも、着いた所から友だちの所まで歩いて行ける。つながっていない街には、入る口がある', () => {
    const cut = towns.filter((c) => {
      const on = islands(mapOf(c.id).zones).find((i) => i.areas.has(c.arrive.area))!.areas;
      if (on.has(c.stand[c.stand.length - 1].area)) return false;
      expect(c.tasks.some((t) => t.kind === 'play' && on.has(t.area)), c.id).toBe(true);
      return true;
    });
    expect(cut.map((c) => c.id)).toEqual(['milano']);
  });
});
