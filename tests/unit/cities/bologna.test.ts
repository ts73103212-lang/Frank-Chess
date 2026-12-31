// ボローニャだけのしかけの決まり。どの街にも同じ試験は all.test.ts。
import { STEPS, cry, reached } from '../../../src/cities/bologna/stairs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../../../src/cities';
import { bounced } from '../../../src/cities/bologna/things';
import { clear, ENOUGH, WORDS } from '../../../src/cities/bologna/whisper';
import { groundAt } from '../../../src/world/ground';
import { readTown } from '../../../src/world/townmap';
import map from '../../../public/assets/models/bologna_map.json';

const city = CITY.get('bologna')!;
const g = (x: number, z: number): number => groundAt(readTown(map as never).ground, x, z);

describe('ささやきの丸天井', () => {
  it('声は、よく通る高さのまわりだけで聞こえる。はずれると、ほとんど聞こえない', () => {
    for (const { at } of WORDS) {
      expect(clear(at, at)).toBe(1);
      expect(clear(at + 0.06, at)).toBeGreaterThan(ENOUGH);
      expect(clear(at + 0.06, at)).toBeCloseTo(clear(at - 0.06, at));
      expect(clear(at + 0.3, at)).toBeLessThan(0.02);
    }
  });
  it('耳をあてた初めの高さでは、まだ聞きとれない。つぎのことばは、動かさないと聞こえない', () => {
    expect(clear(0.95, WORDS[0].at)).toBeLessThan(ENOUGH);
    WORDS.slice(1).forEach((w, i) => expect(clear(WORDS[i].at, w.at)).toBeLessThan(ENOUGH));
    for (const w of WORDS) expect(w.at > 0.15 && w.at < 0.85).toBe(true);
  });
});

it('屋根のこだまは、球がはね返ったときだけ', () => {
  expect(bounced(-3, 3)).toBe(true);
  expect(bounced(3, -3)).toBe(false);
  expect(bounced(-3, -2)).toBe(false);
  expect(bounced(0, 3)).toBe(false);
});

describe('登る所', () => {
  it('石段の上の丸天井は 2 m より高い。橋はまん中がいちばん高く、両はしは平ら', () => {
    expect(g(-0.5, 0)).toBe(0);
    expect(g(-0.5, -14.6)).toBeGreaterThan(2);
    expect(g(8.5, 0)).toBeGreaterThan(1);
    expect(g(6, 0)).toBeLessThan(g(8.5, 0));
    expect([g(4.2, 0), g(12.8, 0)].every((v) => Math.abs(v) < 1e-6)).toBe(true);
  });
  it('食卓の台と、塔のてっぺんの見はらし台も、一段高い', () => {
    expect(g(59.4, -5.4)).toBeCloseTo(0.6);
    expect(g(48, -126)).toBeCloseTo(0.45);
  });
});

it('マルコは、丸天井の用事がすむまで、歩いて行けない所にいる', () => {
  const [a, b] = city.stand;
  expect(a.after).toBeUndefined();
  expect(a.z).toBeLessThan(-25);
  expect(b.after).toBe('voltone');
});

describe('塔の階だんの、待ち時間の絵', () => {
  it('段の数は増えるだけで、用意が終わるまでは498段に届かない', () => {
    let was = -1;
    for (let ms = 0; ms <= 60_000; ms += 100) {
      const n = reached(ms);
      expect(n).toBeGreaterThanOrEqual(was);
      expect(n).toBeLessThan(STEPS);
      was = n;
    }
  });
  it('「まだ半分」は、半分に来てから言う', () => {
    expect(cry(STEPS / 2 - 1, true).text).toContain('のぼって');
    expect(cry(STEPS / 2, true).text).toContain('半分');
    expect(cry(0, false).text).toContain('おりて');
  });
});
