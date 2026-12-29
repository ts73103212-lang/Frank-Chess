import { describe, expect, it } from 'vitest';
import { pickPiece, pickTarget, type Spot } from '../../../src/match/pick';

const spot = (sq: number, x: number, y: number, size = 44, h = 0): Spot => ({ sq, x, y, size, tx: x, ty: y - h });

describe('指の位置からマスを決める', () => {
  it('駒の頭を押しても、足もとを押しても、その駒', () => {
    const men = [spot(4, 100, 600, 44, 50), spot(12, 100, 562, 42, 30)];
    expect(pickPiece(102, 604, men)).toBe(4);
    expect(pickPiece(100, 540, men)).toBe(12);
  });
  it('離れたところを押したら、何も選ばない', () => {
    expect(pickPiece(300, 300, [spot(4, 100, 600, 44, 50)])).toBeNull();
  });
  it('移動先は、少しずれていても一番近い合法なマス', () => {
    expect(pickTarget(118, 108, [spot(20, 100, 100), spot(28, 100, 56)])).toBe(20);
  });
  it('2つの候補のちょうど境目は、決めつけない', () => {
    expect(pickTarget(100, 122, [spot(20, 100, 100), spot(12, 100, 144)])).toBe('unsure');
  });
  it('合法でない場所は候補にならない', () => {
    expect(pickTarget(300, 300, [spot(20, 100, 100)])).toBeNull();
  });
  it('奥の小さなマスでも、指1本ぶんの余裕がある', () => {
    expect(pickTarget(100, 119, [spot(60, 100, 100, 28)])).toBe(60);
  });
});
