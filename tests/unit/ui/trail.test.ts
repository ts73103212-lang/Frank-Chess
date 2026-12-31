// 街の用意を待つ間の、足あとと、ひとこと
import { describe, expect, it } from 'vitest';
import { CITIES } from '../../../src/data/cities';
import { after, along, FLOOR, lines, prints, reach, SAY } from '../../../src/ui/trail';

const SIZES: [string, number, number][] = [['iPhone SE', 375, 667], ['小さい窓', 375, 553], ['iPhone', 390, 844], ['横', 844, 390], ['iPad', 1024, 768], ['PC', 1280, 720]];

describe('待つ間の、ひとこと', () => {
  it.each(CITIES.map((c) => [c.name, c] as const))('%s: ふりと落ちが3組。1行に入り、大会のことは言わない', (_, c) => {
    expect(c.wait).toHaveLength(3);
    for (const t of c.wait.flat()) {
      expect([...t.replace(/ /g, '')].length, t).toBeLessThanOrEqual(18);
      expect(t).not.toMatch(/\n|ワールドカップ|W杯|2006|FIFA|優勝|決勝|本気/);
    }
  });
  it('同じことばは、どの街にも二度と出ない', () => {
    const all = CITIES.flatMap((c) => c.wait.flat());
    expect(new Set(all).size).toBe(all.length);
  });

  it('つぎの組から始まり、ふりのあとに、いつもその落ちが来る', () => {
    const w = [['あ', 'い'], ['う', 'え'], ['お', 'か']] as const;
    expect(lines(w, 0)).toEqual(['あ', 'い', 'う', 'え', 'お', 'か']);
    expect(lines(w, 2)).toEqual(['お', 'か', 'あ', 'い', 'う', 'え']);
  });
  it('落ちまで読めた組は、つぎに来たときはとばす。ふりだけで切れた組は、もう一度', () => {
    expect(after(0, SAY * 0.9)).toBe(0);
    expect(after(0, SAY * 1.1)).toBe(0); // 落ちは、出たばかり
    expect(after(0, SAY * 1.6)).toBe(1);
    expect(after(1, SAY * 3.6)).toBe(0); // 2組とも読めた
    expect(after(2, SAY * 1.6)).toBe(0);
  });
});

describe('足あとの道', () => {
  it('フランクの1歩は、ローマで兄の3分の1。旅が進むほどのびて、さいごの街で、ならぶ', () => {
    const r = CITIES.map((c) => reach(c.no));
    expect(r[0]).toBeCloseTo(1 / 3, 5);
    expect(r[7]).toBeCloseTo(1, 5);
    for (let i = 1; i < r.length; i++) expect(r[i]).toBeGreaterThan(r[i - 1]);
    // フィレンツェの「二歩で、兄ちゃんの一歩」
    expect(Math.round(1 / reach(4))).toBe(2);
  });

  it.each(SIZES)('%s（%i×%i）: ことばの所へは下りてこない。となりとの間は、歩はばのとおり', (_, w, hgt) => {
    for (const no of [1, 4, 8]) {
      const { big, small } = prints(w, hgt, no);
      expect(big.length).toBeGreaterThan(4);
      expect(small.length).toBeGreaterThanOrEqual(big.length);
      for (const p of [...big, ...small]) expect(p.y).toBeLessThan(hgt * FLOOR);
      // ほとんどは、画面の中に見える
      const seen = small.filter((p) => p.x > 0 && p.x < w && p.y > 0);
      expect(seen.length / small.length).toBeGreaterThan(0.75);
    }
  });
  it.each(SIZES)('%s（%i×%i）: ミラノでは、兄の足あとに、ぴったり重なる', (_, w, hgt) => {
    const { big, small } = prints(w, hgt, 8);
    expect(small).toHaveLength(big.length);
    small.forEach((p, i) => expect(Math.hypot(p.x - big[i].x, p.y - big[i].y)).toBeLessThan(0.5));
  });

  it('道の上を同じ長さだけ進むと、どこでも同じ速さに見える', () => {
    const road = along(375, 667);
    const p = Array.from({ length: 12 }, (_, i) => road.at(i * 40));
    for (let i = 1; i < p.length; i++) {
      const d = Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
      expect(d).toBeGreaterThan(34);
      expect(d).toBeLessThanOrEqual(40.5);
    }
  });
});
