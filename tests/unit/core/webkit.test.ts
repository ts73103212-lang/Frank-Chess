import { describe, expect, it } from 'vitest';
import { oldWebKit } from '../../../src/core/pictures';

const ios = (v: string, tail = 'Version/16.6 Mobile/15E148 Safari/604.1') => `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`;

describe('古い Safari の見分け', () => {
  it('iPhone は OS の番号で見る。アプリの中で開いたとき（Safari と名乗らない）も同じ', () => {
    expect(oldWebKit(ios('16_6'))).toBe(true);
    expect(oldWebKit(ios('15_8_2', 'Mobile/15E148'))).toBe(true);
    expect(oldWebKit(ios('17_0'))).toBe(false);
    expect(oldWebKit(ios('18_5', 'Mobile/15E148'))).toBe(false);
  });
  it('iPhone の Chrome も、中身は Safari と同じ', () => {
    expect(oldWebKit(ios('16_3', 'CriOS/120.0.0.0 Mobile/15E148 Safari/604.1'))).toBe(true);
  });
  it('Mac の Safari は Version で見る（パソコンのふりをする iPad も同じ）', () => {
    const mac = (v: string) => `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v} Safari/605.1.15`;
    expect(oldWebKit(mac('16.4'))).toBe(true);
    expect(oldWebKit(mac('17.2'))).toBe(false);
  });
  it('Chrome・Android・Firefox は当てはまらない', () => {
    for (const ua of [
      'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Android 14; Mobile; rv:120.0) Gecko/120.0 Firefox/120.0',
    ]) expect(oldWebKit(ua)).toBe(false);
  });
});
