import { describe, expect, it } from 'vitest';
import * as F from '../../src/data/finale';
import { newSave } from '../../src/core/save';
import { chapters } from '../../src/game/milestones';
import { souvenirOf } from '../../src/game/finale';
import { depthOf, duskAt } from '../../src/match/duel';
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
  it('音は、時計と風だけから、1段ずつ。定跡の中では重ならない', () => {
    const o = { book: true, ply: 6, swing: 0, men: 14, all: false };
    expect(depthOf(o)).toBe(0);
    expect(depthOf({ ...o, book: false })).toBe(1);
    expect(depthOf({ ...o, book: false, swing: 90 })).toBe(2);
    expect(depthOf({ ...o, book: false, ply: 64 })).toBe(3);
    expect(depthOf({ ...o, book: false, men: 6 })).toBe(3);
    expect(depthOf({ ...o, book: false, all: true })).toBe(3);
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
