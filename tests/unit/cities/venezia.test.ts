// ヴェネツィアだけのしかけの決まり。どの街にも同じ試験は all.test.ts。
import { describe, expect, it } from 'vitest';
import { CITY } from '../../../src/cities';
import { BOOKS, MOODS } from '../../../src/cities/venezia/books';
import { LEAST, line, pace } from '../../../src/cities/venezia/ride';
import { bob, bounced, FORGET, onWood, WAVE } from '../../../src/cities/venezia/water';

const city = CITY.get('venezia')!;

describe('水の上の物', () => {
  it('舟は、ゆっくり小さくゆれる。とぎれない', () => {
    for (let i = 0; i < 9; i++)
      for (let t = 0; t < 40; t += 0.1) {
        const [y, r, q] = bob(t, i), [y2] = bob(t + 0.1, i);
        expect(Math.abs(y)).toBeLessThan(0.06);
        expect(Math.max(Math.abs(r), Math.abs(q))).toBeLessThan(0.04);
        expect(Math.abs(y2 - y)).toBeLessThan(0.008);
      }
  });
  it('木の足音は、船着き場と読書台と本の階段だけ', () => {
    for (const [x, z] of [[81, 0], [75, -4], [46, -9], [45.8, -6]]) expect(onWood(x, z), `${x},${z}`).toBe(true);
    for (const [x, z] of [[0, 0], [21, 0], [40, 0], [45.8, -3], [60, 0], [70, -2]]) expect(onWood(x, z), `${x},${z}`).toBe(false);
    expect(onWood(city.lift.x, city.lift.z)).toBe(true);
  });
  it('球の板の音は、落ちてはね返ったときだけ', () => {
    expect([bounced(-3, 3), bounced(-3, -2), bounced(2, 3), bounced(-0.2, 0.9)]).toEqual([true, false, false, false]);
  });
  it('リーノが手をふるのは、近づいたとき1回。はなれてから、また', () => expect(FORGET).toBeGreaterThan(WAVE + 2));
});

it('ゴンドラの旅は短く、たたくほど速い。いくらたたいても、速すぎない', () => {
  expect(LEAST).toBeLessThanOrEqual(2000);
  expect(pace(0)).toBe(1);
  expect(pace(3)).toBeGreaterThan(pace(1));
  expect(pace(100)).toBe(pace(6));
  for (const ms of [-8, 0, 1299, 1300, 60_000]) expect(line(ms), String(ms)).toBeTruthy();
  expect(line(-8)).toBe(line(0));
});

it('ねこの選ぶ本は、3つの気分に1冊ずつ。だれの話か、名前は言わない', () => {
  expect(MOODS.map((m) => m.value).sort()).toEqual(Object.keys(BOOKS).sort());
  const all = JSON.stringify(BOOKS);
  for (const n of ['ルカ', 'ファビオ', 'アーレ', 'マルコ', 'リーノ', 'ダニエレ']) expect(all).not.toContain(n);
});

it('リーノとの勝負は、盤3つとねこの一局のあと。どちらを先にするか選べる', () => {
  const last = city.tasks.filter((t) => t.kind === 'match' || t.kind === 'lift');
  expect(last.map((t) => t.kind).sort()).toEqual(['lift', 'match']);
  for (const t of last) expect([...t.needs!].sort()).toEqual(['cat', 'scala']);
  expect(city.pick).toBeTruthy();
  expect(city.stand.at(-1)).toMatchObject({ after: 'scala', area: 'canale' });
});
