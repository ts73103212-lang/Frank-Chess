import { describe, expect, it } from 'vitest';
import { astcSize, encodeAstc } from '../../../src/core/astc';

/** 書き方の決まりに沿って、1マスを読み戻す（このゲームが使う2つの形だけ） */
function decode(b: Uint8Array, at: number, alpha: boolean): number[][] {
  const bit = (i: number) => (b[at + (i >> 3)] >> (i & 7)) & 1, num = (from: number, n: number) => Array.from({ length: n }, (_, i) => bit(from + i) << i).reduce((x, y) => x | y, 0);
  expect(num(0, 11)).toBe(alpha ? 0x42 : 0x53);
  expect(num(11, 2)).toBe(0);
  expect(num(13, 4)).toBe(alpha ? 12 : 8);
  const v = Array.from({ length: alpha ? 8 : 6 }, (_, i) => num(17 + i * 8, 8)), n = alpha ? 2 : 3;
  expect(v[1] + v[3] + v[5]).toBeGreaterThanOrEqual(v[0] + v[2] + v[4]);
  return Array.from({ length: 16 }, (_, i) => {
    let q = 0;
    for (let k = 0; k < n; k++) q |= bit(127 - n * i - k) << k;
    let w = alpha ? (q << 4) | (q << 2) | q : (q << 3) | q;
    if (w > 32) w++;
    return [0, 1, 2, 3].map((c) => (c === 3 && !alpha ? 255 : Math.round((v[c * 2] * (64 - w) + v[c * 2 + 1] * w) / 64)));
  });
}
const psnr = (w: number, h: number, f: (x: number, y: number) => number[], alpha = false): number => {
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(f(x, y).map((v) => Math.max(0, Math.min(255, Math.round(v)))), (y * w + x) * 4);
  const out = new Uint8Array(astcSize(w, h));
  encodeAstc(px, w, h, alpha, new Uint32Array(out.buffer));
  let e = 0;
  for (let by = 0, o = 0; by < h; by += 4)
    for (let bx = 0; bx < w; bx += 4, o += 16)
      decode(out, o, alpha).forEach((p, i) => {
        const x = bx + (i & 3), y = by + (i >> 2);
        if (x < w && y < h) for (let c = 0; c < (alpha ? 4 : 3); c++) e += (p[c] - px[(y * w + x) * 4 + c]) ** 2;
      });
  return 10 * Math.log10(255 ** 2 / Math.max(1e-9, e / (w * h * (alpha ? 4 : 3))));
};

describe('絵を4分の1に縮める', () => {
  it('一色は、そのままの色', () => expect(psnr(8, 8, () => [200, 90, 30, 255])).toBeGreaterThan(60));
  it('なだらかな色', () => expect(psnr(64, 64, (x, y) => [40 + x * 3, 60 + y * 2, 200 - x, 255])).toBeGreaterThan(44));
  it('くっきりした境目（毛の模様や、石のつぎ目）', () => expect(psnr(64, 64, (x, y) => (x + y * 2) % 13 < 6 ? [235, 230, 220, 255] : [150, 80, 30, 255])).toBeGreaterThan(44));
  it('明るいほうと暗いほうが逆の色の組でも、入れ替わらない', () => expect(psnr(16, 16, (x) => (x & 1 ? [250, 10, 10, 255] : [10, 120, 250, 255]))).toBeGreaterThan(40));
  it('4の倍数でない大きさ', () => expect(psnr(30, 13, (x, y) => [40 + x * 3, 60 + y * 2, 90, 255])).toBeGreaterThan(44));
  it('透けのある絵', () => expect(psnr(32, 32, (x, y) => [60 + y, 120, 50, x < 14 ? 255 : 0], true)).toBeGreaterThan(38));
  it('いちばん小さい 1×1 の絵', () => expect(psnr(1, 1, () => [12, 34, 56, 255])).toBeGreaterThan(60));
});
