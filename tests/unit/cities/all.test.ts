// どの街にも同じようにかける試験。街を足すだけで、ここに加わる。ローマで何度もつまずいた所を、機械が見つける。
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isCat, mobOf, modelOf } from '../../../src/characters/coat';
import { PROFILES } from '../../../src/chess/profiles';
import { CITY, nextStop, ROUTE } from '../../../src/cities';
import type { CityDef, Task, Where } from '../../../src/cities/types';
import { newSave, normalize } from '../../../src/core/save';
import { CITIES } from '../../../src/data/cities';
import { FOES } from '../../../src/data/foes';
import { FRIENDS } from '../../../src/data/friends';
import { PUZZLES } from '../../../src/data/puzzles';
import { FINDS } from '../../../src/data/rome';
import { LIGHTS } from '../../../src/world/lights';
import { RADIO_R } from '../../../src/world/radio';
import { leftWords, needed } from '../../../src/cities/journey';
import { bumpy, steep } from '../slopes';
import { doorway, inZone, inZones, type RawTown, readTown, type TownMap, type Zone } from '../../../src/world/townmap';
import { filePrefix } from '../../../src/world/world';

const PUBLIC = new URL('../../../public/assets/', import.meta.url);
const file = (p: string): URL => new URL(p, PUBLIC);
/** 文だけを、深い所まで集める */
const texts = (x: unknown): string[] => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(texts) : []);
const at = (m: TownMap, w: Where): [number, number] | null => {
  if (typeof w !== 'string') return [w[0], w[1]];
  for (const a of Object.values(m.areas)) if (a.points[w]) return [a.points[w][0], a.points[w][2]];
  return null;
};
const gap = (z: Zone, x: number, y: number): number => {
  if ('disc' in z && z.disc) return Math.hypot(x - z.disc[0], y - z.disc[1]) - z.disc[2];
  const [x0, x1, z0, z1] = (z as { rect: [number, number, number, number] }).rect;
  return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - y, 0, y - z1));
};

it('見本の街も、台帳にのっている', () => {
  expect(CITY.has('_sample')).toBe(true);
  expect(ROUTE[0]).toBe('roma');
});

describe.each([...CITY.values()].map((c) => [c.id, c] as const))('%s', (id, c: CityDef) => {
  const map = readTown(JSON.parse(readFileSync(file(`models/${filePrefix(id)}_map.json`), 'utf8')) as RawTown), real = !id.startsWith('_');
  const friend = c.foes.find((f) => f.id === c.friend);
  /** 歩ける範囲から、その物までの遠さ */
  const far = (w: Where, area: string): number => {
    const p = at(map, w);
    expect(p, `${String(w)} という点が、見取り図に無い`).not.toBeNull();
    return Math.min(...map.zones.filter((z) => z.area === area).map((z) => gap(z, ...p!)));
  };

  it('着く所・友だちの立つ所・駅は、歩ける範囲の中', () => {
    for (const p of [c.arrive, ...c.stand]) expect(inZones(map.zones.filter((z) => z.area === p.area), p.x, p.z), JSON.stringify(p)).toBe(true);
    expect(far(c.station.at, c.station.area)).toBeLessThan(c.station.r - 0.3);
    expect(c.stand[0].after).toBeUndefined();
    for (const s of c.stand.slice(1)) expect(c.tasks.some((t) => t.id === s.after), s.after).toBe(true);
  });

  it('調べられる物には、歩いて手が届く', () => {
    for (const p of c.places) expect(far(p.at, p.area), p.id).toBeLessThan(p.r - 0.3);
    for (const t of c.tasks) if (t.kind === 'play' || (t.kind === 'talk' && t.at)) {
      const p = t.kind === 'play' ? t : t.at!;
      expect(far(p.at, p.area), t.id).toBeLessThan(p.r - 0.3);
    }
  });

  it('盤と席は、どれも歩ける範囲の中。友だちとねこには、席とことばがある', () => {
    const seats = [...c.foes.map((f) => f.venue), ...c.cats.map((k) => k.venue), ...c.tasks.flatMap((t) => (t.kind === 'puzzle' ? [t.venue] : []))];
    for (const n of seats) {
      const v = map.venues[n];
      expect(v, n).toBeDefined();
      expect(inZones(map.zones.filter((z) => z.area === v.area), v.x, v.z), n).toBe(true);
    }
    expect(friend, '友だちの Foe').toBeDefined();
    expect(FRIENDS[c.friend]).toBeDefined();
    for (const k of c.cats) {
      expect(c.foes.find((f) => f.id === k.id)?.venue, k.id).toBe(k.venue);
      expect(isCat(k.id) && !!mobOf(k.id), k.id).toBe(true);
    }
  });

  it('坂や階段は、なめらかに登れて、カメラが地面にもぐらない。盤とリフティングの場所は平ら', () => {
    expect(steep(map)).toEqual([]);
    for (const v of Object.values(map.venues)) expect(bumpy(map, v.x, v.z, v.kind === 'floor' ? 4.5 * v.sq : 2.5), `${v.id} の盤のまわり`).toBeLessThan(0.02);
    expect(bumpy(map, c.lift.x, c.lift.z, 4), 'リフティングの場所').toBeLessThan(0.02);
  });

  it('用事は、上から順にぜんぶたどれる。行き先は13文字まで', () => {
    const done = new Set<string>(), left = [...c.tasks];
    for (let i = 0; left.length && i < 99; i++) {
      const k = left.findIndex((t) => (t.needs ?? []).every((n) => done.has(n)));
      expect(k, `先に進めない: ${left.map((t) => t.id).join(', ')}`).toBeGreaterThanOrEqual(0);
      done.add(left.splice(k, 1)[0].id);
    }
    expect(done.size).toBe(c.tasks.length);
    for (const t of c.tasks) expect([...t.goal].length, t.goal).toBeLessThanOrEqual(13);
    const n = (k: Task['kind']) => c.tasks.filter((t) => t.kind === k).length;
    expect(n('match'), '友だちとの一局').toBe(1);
    expect(n('lift'), 'リフティング').toBe(1);
    if (real) {
      const own = PUZZLES.filter((p) => p.town === id).map((p) => p.id);
      expect(c.tasks.flatMap((t) => (t.kind === 'puzzle' ? [t.puzzle] : [])).sort()).toEqual(own.sort());
      expect(n('cat')).toBeGreaterThanOrEqual(1);
    }
  });

  it('友だちとの一局は、詰めチェスとねこの一局が、ぜんぶすんでから', () => {
    const duel = c.tasks.find((t) => t.kind === 'match')!, first = needed(c.tasks, duel);
    expect(c.tasks.filter((t) => (t.kind === 'puzzle' || t.kind === 'cat') && !first.includes(t)).map((t) => t.id)).toEqual([]);
    // 「のこりは…」のことばは、どこまで進んでいても、1枚に収まる
    for (let i = 0; i < first.length; i++) for (const l of leftWords(first.slice(i)).split('\n')) expect([...l].length, l).toBeLessThanOrEqual(20);
  });

  it('対局の強さが、用意してある', () => {
    for (const f of c.foes) {
      const story = c.games[f.id]?.profile ?? (f.id === c.friend ? `${f.id}-story` : '');
      expect(PROFILES[story], `${f.id} の物語の強さ ${story}`).toBeDefined();
      for (const l of ['easy', 'normal']) expect(PROFILES[`${modelOf(f.id)}-${l}`], `${f.id} ${l}`).toBeDefined();
    }
  });

  it('曲は、どれも書き出してある。友だちとの一局の重ねる層は、もとの曲と同じ長さ', () => {
    const bgm = (id: string): Record<string, { src: string; loopLength: number }> => (existsSync(file(`audio/${id}.json`)) ? JSON.parse(readFileSync(file(`audio/${id}.json`), 'utf8')).bgm : {});
    const own = bgm(c.id), all = { ...bgm('manifest'), ...own };
    for (const s of [...Object.values(c.areas).map((a) => a.bgm), ...c.foes.map((f) => f.bgm)]) if (s) expect(existsSync(file(`audio/${all[s]?.src}`)), s).toBe(true);
    for (const [k, v] of Object.entries(own)) if (k.endsWith('_hot')) expect(Math.abs(v.loopLength - own[k.slice(0, -4)]!.loopLength), k).toBeLessThan(1e-6);
  });

  it('場所どうしは、歩いてつながっている。となりどうしは、おたがいに near に書いてある', () => {
    const names = Object.keys(map.areas), seen = new Set([c.arrive.area]), q = [c.arrive.area];
    for (const a of names) for (const b of map.areas[a].near) expect(map.areas[b]?.near, `${b} の near に ${a}`).toContain(a);
    for (let a = q.shift(); a; a = q.shift()) for (const b of map.areas[a].near) if (!seen.has(b) && doorway(map.zones, a, b)) { seen.add(b); q.push(b); }
    for (const t of c.tasks) {
      const a = t.kind === 'play' ? t.area : t.kind === 'talk' ? t.at?.area : t.kind === 'puzzle' ? map.venues[t.venue].area : undefined;
      if (a) expect(seen.has(a), `${t.id} の ${a} へ歩いて行けない`).toBe(true);
    }
    for (const a of names) {
      expect(c.areas[a], `${a} の名札`).toBeDefined();
      expect(LIGHTS[map.areas[a].light], `${a} の光 ${map.areas[a].light}`).toBeDefined();
    }
  });

  it('リフティングの場所は、2匹が立てる広さがある', () => {
    const z = map.zones.filter((q) => q.area === c.lift.area);
    for (const [dx, dz] of [[0, 0], [-1.6, 0.4], [1.6, -0.4]]) expect(z.some((q) => inZone(q, c.lift.x + dx, c.lift.z + dz)), `${dx}, ${dz}`).toBe(true);
  });

  it('手帳は、食べ物4つ・建物や風景4つ・遊び1つ。どれも街のどこかで見つかり、名前が重ならない', () => {
    const all = [...FINDS.map((f) => f.id), ...[...CITY.values()].flatMap((x) => x.finds.map((f) => f.id))];
    expect(new Set(all).size).toBe(all.length);
    for (const f of c.finds) {
      expect(f.id.startsWith(`${id}_`), f.id).toBe(true);
      const by = c.places.some((p) => p.find === f.id) || JSON.stringify(c.tasks, (_, v) => (typeof v === 'function' ? String(v) : (v as unknown))).includes(f.id);
      expect(by, `${f.id} を見つける所が無い`).toBe(true);
    }
    for (const p of c.places) if (p.find) expect(c.finds.some((f) => f.id === p.find), p.id).toBe(true);
    if (!real) return;
    const n = (k: string) => c.finds.filter((f) => f.kind === k).length;
    expect([n('gourmet'), n('story'), n('play')]).toEqual([4, 4, 1]);
  });

  it('夏のラジオが、どの街にも1つ。歩いて近づけて、声のあとに、フランクがひとこと言う', () => {
    const { radio: r } = c, all = [...r.voice.map((v) => v[0]), r.frank.text];
    expect(far(r.at, r.area)).toBeLessThan(RADIO_R - 0.3);
    if (r.on === undefined) expect(far(r.at, r.area), '丸いすが、歩く所をふさぐ').toBeGreaterThan(0.2);
    // ほかの印と重ならない
    const marks = [...c.places.map((p) => [p.id, at(map, p.at)!] as const), ...Object.values(map.venues).map((v) => [v.id, [v.x, v.z]] as const), ['station', at(map, c.station.at)!] as const, ...c.stand.map((s) => [c.friend, [s.x, s.z]] as const)];
    for (const [k, [x, z]] of marks) expect(Math.hypot(x - r.at[0], z - r.at[1]), `ラジオと ${k} が近すぎる`).toBeGreaterThan(1.5);
    expect(r.voice.length).toBeGreaterThanOrEqual(1);
    expect(r.voice.length).toBeLessThanOrEqual(3);
    for (const [t] of r.voice) expect(t).toMatch(/^——/);
    expect(r.frank.who).toBe('frank');
    for (const t of all) {
      expect(t, '数字は出さない').not.toMatch(/[0-9０-９]/);
      // 幅 375 の iPhone でも、決めた所でだけ改行する
      for (const l of t.split('\n')) expect([...l.replace(/ /g, '')].length, l).toBeLessThanOrEqual(18);
      expect(t.split('\n').length).toBeLessThanOrEqual(2);
    }
    expect(r.hint).toBeTruthy();
  });

  it('大会の名前を出さず、本気の開け方も書かない', () => {
    for (const t of texts({ ...c, parts: null })) expect(t).not.toMatch(id === 'milano' ? /ワールドカップ|W杯|Ｗ杯|2006|FIFA|二周目/ : /ワールドカップ|W杯|Ｗ杯|2006|FIFA|優勝|二周目/);
  });

  it('記録に書いても、読み直せる', () => {
    const s = newSave(1);
    s.city = id;
    s.visited.push(id);
    s.trips[id] = { done: { [c.tasks[0].id]: 5 }, flags: { met: 1 }, place: { x: 1, z: 2, yaw: 0 }, outcome: { foe: c.friend, result: 'win' } };
    expect(normalize(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it.runIf(real)('絵と形は、そろっていて、重すぎない', () => {
    expect(CITIES.some((x) => x.id === id)).toBe(true);
    let sum = 0;
    const size = (p: string, max: number) => {
      expect(existsSync(file(p)), p).toBe(true);
      const n = statSync(file(p)).size;
      expect(n, `${p} が大きすぎる`).toBeLessThan(max);
      sum += n;
    };
    for (const a of Object.keys(map.areas)) {
      size(`models/${id}_${a}.glb`, 1.2e6);
      size(`textures/${id}_${a}_a.webp`, 7e5);
      size(`textures/${id}_${a}_b.webp`, 7e5);
      for (const k of ['sun.jpg', 'amb.jpg']) size(`textures/${id}_${a}_${k}`, 3e5);
    }
    for (const a of Object.values(map.areas)) for (const k of a.pano.near ? ['far.jpg', 'near.webp'] : ['far.jpg']) expect(existsSync(file(`textures/pano_${a.pano.tex}_${k}`)), `${a.name} の遠景 pano_${a.pano.tex}_${k}（panorama.py で作る）`).toBe(true);
    for (const f of readdirSync(file('textures')).filter((x) => x.startsWith(`pano_${id}_`))) size(`textures/${f}`, 6e5);
    // ミラノだけは大きめ（歩く3か所に、大聖堂の屋上と中。本人の希望）
    expect(sum, '街ひとつの重さ').toBeLessThan(id === 'milano' ? 1e7 : 7e6);
    if (id !== 'milano') expect(nextStop(id)).not.toBeNull();
  });
});

it('知らない街や相手の記録は、ローマからやり直せる形に直す', () => {
  const s = JSON.parse(JSON.stringify({ ...newSave(1), city: 'atlantis', trips: { atlantis: { done: {}, outcome: { foe: 'nobody', result: 'win' } } }, game: { opponent: 'nobody', moves: [], options: {} } })) as unknown;
  const d = normalize(s)!;
  expect(d.city).toBe('roma');
  expect(d.trips.atlantis.outcome).toBeNull();
  expect(d.game).toBeNull();
  expect(Object.keys(FOES)).toContain('luca');
});
