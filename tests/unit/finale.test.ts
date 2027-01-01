import { describe, expect, it } from 'vitest';
import * as F from '../../src/data/finale';
import { newSave } from '../../src/core/save';
import { chapters } from '../../src/game/milestones';
import { souvenirOf } from '../../src/game/finale';
import { duskAt } from '../../src/match/duel';
import { Swell } from '../../src/match/swell';
import { withoutFlags } from '../../src/world/flags';
import type { Line } from '../../src/ui/talk';

describe('終章', () => {
  it('みやげ話は、いちばん早く勝った友だちと、食べた物から。何も無くても、話はできる', () => {
    const d = newSave();
    expect(souvenirOf(d)).toEqual({ best: null, food: null });
    expect(F.souvenirs(souvenirOf(d)).length).toBeGreaterThan(1);
    d.tally = { luca: { win: 1, loss: 0, draw: 0, best: 31 }, fabio: { win: 1, loss: 0, draw: 0, best: 24 }, tito: { win: 1, loss: 0, draw: 0, best: 4 } };
    expect(souvenirOf(d).best).toEqual({ name: 'ファビオ', moves: 24 });
  });
  it('音は、兄がはじめの1手を指すまで、時計と風だけ。静かなあいだは1段、駒がぶつかると重なり、静まると遠のく', () => {
    const w = new Swell(), play = (n: number, from: number, men = 14) => Array.from({ length: n }, (_, i) => w.move({ ply: from + i, men }));
    expect(play(3, 1)).toEqual([0, 1, 1]);
    expect(play(12, 4).every((x) => x === 1)).toBe(true);
    // 小駒の取り合いで2段めが重なり、静まると、もどる
    expect([w.move({ ply: 16, men: 13, taken: 3 }), w.move({ ply: 17, men: 12, taken: 3 })]).toEqual([2, 2]);
    const calm = play(10, 18, 12);
    expect([calm[0], calm.at(-1)]).toEqual([2, 1]);
    expect(calm.every((x, i) => !i || x <= calm[i - 1])).toBe(true);
    // クイーンの取り合いで、全部。手が進むと、静かでも2段めまで
    expect([w.move({ ply: 28, men: 11, taken: 9 }), w.move({ ply: 29, men: 10, taken: 9 })]).toEqual([2, 3]);
    expect(play(16, 30, 10).at(-1)).toBe(2);
  });
  it('はじめの一手を長く考えていても、時計だけのままにはしない', () => {
    const w = new Swell(), at = { ply: 0, men: 14 };
    expect(w.rest(at)).toBe(0);
    expect(w.wake(at)).toBe(1);
    expect([w.rest(at), w.move({ ply: 1, men: 14 })]).toEqual([1, 1]);
  });
  it('形勢がひと息に動いたときと、終わり近くは、熱くなる', () => {
    const w = new Swell();
    w.judge(-20);
    expect(w.move({ ply: 24, men: 14 })).toBe(1);
    w.judge(-140);
    expect(w.move({ ply: 26, men: 14 })).toBe(2);
    const end = new Swell();
    expect(end.rest({ ply: 66, men: 5 })).toBe(2);
    end.judge(-250);
    expect(end.move({ ply: 67, men: 5, check: true })).toBe(3);
  });
  it('空は、夕焼けから始まって、行きすぎない', () => {
    expect([duskAt(0), duskAt(14), duskAt(76), duskAt(300)]).toEqual([0, 0, 1, 1]);
  });
  it('旗は、9枚に1枚だけのこす。旗でない布には、さわらない', () => {
    // 三角旗（5点3面）を18枚と、四角い布（4点2面）を1枚
    const ix: number[] = [];
    for (let i = 0; i < 18; i++) { const b = i * 5; ix.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 3, b + 4); }
    ix.push(90, 91, 92, 90, 92, 93);
    const left = withoutFlags(ix, 94)!, used = new Set(left);
    expect([90, 91, 92, 93].every((v) => used.has(v))).toBe(true);
    expect((left.length - 6) / 9).toBe(2);
  });
  it('せりふは、会話の窓に入る（3行まで）', () => {
    const lines = (Object.values(F) as unknown[]).flatMap((v): unknown[] => (Array.isArray(v) ? v : [])).filter((l): l is Line => typeof l === 'object' && !!l && 'text' in l).concat(Object.values(F.LAST).flat());
    expect(lines.length).toBeGreaterThan(25);
    for (const l of lines) expect(l.text.split('\n').length, l.text).toBeLessThanOrEqual(3);
  });
  it('見本ページの始まり（つぎの朝）が、場面の一覧にある', () => {
    const l = chapters()[0].list.map((m) => m.id);
    for (const id of ['dawn', 'final', 'top', 'duel', 'duel-last', 'lost']) expect(l).toContain(id);
  });
});
