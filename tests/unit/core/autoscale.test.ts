import { describe, expect, it } from 'vitest';
import { AutoScale, type Scene, Tuners } from '../../../src/core/autoscale';
import { calm } from '../../../src/core/gfx';
import { defaultSettings, furOf } from '../../../src/core/save';
import { furFor } from '../../../src/world/stage';

/** 端末のまね。描く画素の数に比例する時間と、画素に関係ない時間を足し、画面の書きかえ間隔に合わせて待つ */
const device = (perPixel: number, fixed: number, vsync = 1000 / 60) => (scale: number): number => {
  const cost = Math.max(fixed, perPixel * scale * scale + fixed * 0.3);
  return Math.max(1, Math.ceil(cost / vsync - 0.02)) * vsync;
};
/** 約0.9秒ごとの判断を n 回。使った細かさの履歴を返す */
function run(a: AutoScale, d: (s: number) => number, n: number, fps = 60): number[] {
  const seen: number[] = [];
  for (let i = 0; i < n; i++) seen.push(a.next(d(a.scale), fps));
  return seen;
}
const last = (v: number[], n = 60): number[] => v.slice(-n);

describe('画質「自動」の細かさ', () => {
  it('余裕のある端末では、いちばん細かいまま変えない', () => {
    expect(new Set(run(new AutoScale(), device(8, 4), 200))).toEqual(new Set([1]));
  });

  it('画素の多さで重い端末では、目標に届くところまで下げて落ち着く', () => {
    const d = device(26, 6), a = new AutoScale(), v = run(a, d, 300);
    expect(d(a.scale)).toBeLessThan(17);
    expect(a.scale).toBeGreaterThanOrEqual(0.5);
    // 何度も行き来して、画面をちらつかせない
    const flips = v.filter((x, i) => i > 60 && x !== v[i - 1]).length;
    expect(flips).toBeLessThanOrEqual(6);
  });

  it('省電力などで30fpsに抑えられた端末では、下げても速くならないので、細かさを元へ戻す', () => {
    const a = new AutoScale(), v = run(a, device(6, 4, 1000 / 30), 400);
    expect(a.scale).toBe(1);
    // 試しに下げてぼやける時間は、全体のごくわずか。失敗したら、しばらく試さない
    expect(v.filter((x) => x < 1).length / v.length).toBeLessThan(0.05);
  });

  it('画素と関係なく重い端末でも、むだにぼかさない', () => {
    const a = new AutoScale();
    run(a, () => 40, 200);
    expect(a.scale).toBe(1);
  });

  it('一度だけの引っかかりでは動かない', () => {
    const a = new AutoScale();
    a.next(90, 60);
    expect(a.scale).toBe(1);
    run(a, device(6, 4), 5);
    expect(a.scale).toBe(1);
  });

  it('軽い場面に移れば、少しずつ元の細かさへ戻る', () => {
    const a = new AutoScale();
    run(a, device(30, 5), 40);
    expect(a.scale).toBeLessThan(1);
    expect(last(run(a, device(5, 4), 200), 20).every((x) => x === 1)).toBe(true);
  });

  it('街歩きの目標(45fps)では、40fps出ていれば下げない', () => {
    const a = new AutoScale();
    run(a, () => 25, 100, 45);
    expect(a.scale).toBe(1);
  });

  it('下げても目標に届かない端末では、いちばん軽いところで止まる', () => {
    const d = (s: number): number => 90 * s * s + 12, a = new AutoScale();
    run(a, d, 100);
    expect(a.scale).toBe(0.5);
  });

  it('目標に届かなくても、はっきり速くなるなら、軽いままにする。ほとんど変わらないなら、元へ戻す', () => {
    // 21fps が 28fps になる端末と、20fps が 22fps にしかならない端末
    const gain = new AutoScale(), none = new AutoScale();
    run(gain, (s) => 15 * s * s + 32, 30, 45);
    run(none, (s) => 6 * s * s + 44, 30, 45);
    expect([gain.scale, none.scale]).toEqual([0.5, 1]);
  });

  it('毛の層は、標準で24枚。重いときは画素より速く減らし、いちばん軽いところで6枚', () => {
    expect([1, 0.86, 0.74, 0.62, 0.5].map((k) => furFor('high', k))).toEqual([24, 19, 15, 10, 6]);
    expect([furFor('high', 1), furFor('mid', 1), furFor('low', 1)]).toEqual([24, 12, 0]);
  });

  it('毛の細かさは、選ぶまで、スマホが「軽い」・PCが「きれい」。選んだら、どちらでもその通り', () => {
    const s = defaultSettings();
    expect([furOf(s, true), furOf(s, false)]).toEqual(['low', 'high']);
    expect([furOf({ ...s, fur: 'mid' }, true), furOf({ ...s, fur: 'low' }, false)]).toEqual(['mid', 'low']);
  });

  it('会話とリフティングの間は、毛の設定が何でも、層を重ねない', () => {
    for (const q of ['high', 'mid', 'low'] as const) expect(furFor(q, 1, true), q).toBe(0);
  });

  // ここから下は、こまの間隔を1つずつ渡す
  it('毎秒2こましか描けない端末でも、10秒ほどで軽くする', () => {
    const a = new AutoScale();
    let sec = 0;
    while (sec < 12) {
      const ms = 480 * a.scale ** 2 + 15;
      a.feed(ms, 45);
      sec += ms / 1000;
    }
    expect(a.scale).toBeLessThan(0.7);
  });

  it('60fpsを狙う場面で30fpsも出ない端末は、3秒以内に下げきる。出だしを長くカクつかせない', () => {
    const a = new AutoScale();
    let sec = 0;
    while (sec < 3) {
      const ms = 60 * a.scale ** 2 + 4;
      a.feed(ms, 60);
      sec += ms / 1000;
    }
    expect(a.scale).toBe(0.5);
  });

  it('前にちょうどよかった段から始められ、軽ければ上げ直す', () => {
    const a = new AutoScale(3);
    expect(a.scale).toBe(0.62);
    run(a, device(5, 4), 60);
    expect(a.scale).toBe(1);
    expect(new AutoScale(99).scale).toBe(0.5);
  });

  it('読み込みの引っかかりがときどき混ざっても、下げない', () => {
    const a = new AutoScale();
    // 毎秒60こまのあいだに、2秒に1回だけ0.4秒止まる
    for (let i = 0; i < 60 * 60; i++) a.feed(i % 120 === 60 ? 400 : 16.7, 60);
    expect(a.scale).toBe(1);
  });

  it('ほかの画面から戻ったときの長い空白は、数えない', () => {
    const a = new AutoScale();
    for (let i = 0; i < 30; i++) {
      a.feed(9000, 60);
      for (let k = 0; k < 40; k++) a.feed(16.7, 60);
    }
    expect(a.scale).toBe(1);
  });
});

describe('場面ごとの細かさ', () => {
  /** 端末に置く覚え書きのまね */
  const memo = (m = new Map<string, number>()) => ({ m, get: (k: string) => m.get(k) ?? null, set: (k: string, v: number | null) => void (v === null ? m.delete(k) : m.set(k, v)) });
  /** 1こまずつ渡して sec 秒。重い（30fps に届かない）こまの合計(秒)を返す */
  const play = (t: Tuners, s: Scene, d: (k: number) => number, sec: number, fps = 45): number => {
    let heavy = 0;
    for (let now = 0; now < sec; ) {
      const a = t.of(s), ms = d(a.scale);
      if (a.feed(ms, fps)) t.keep(s);
      if (ms > 34) heavy += ms / 1000;
      now += ms / 1000;
    }
    return heavy;
  };
  /** 本人の iPhone のまね。会話は、細かさ 0.74 で 17fps、0.5 で 60fps。歩くのは、いちばん細かくても 60fps */
  const talk = (k: number): number => (k > 0.7 ? 59 : k > 0.55 ? 25 : 16.7), stroll = (): number => 16.7;

  it('スマホの会話は、はじめから軽い段で始まる。歩く細かさは、会話をはさんでも変わらない', () => {
    const t = new Tuners(memo(), true);
    play(t, 'walk', stroll, 20);
    expect(play(t, 'talk', talk, 20)).toBe(0);
    expect(t.of('walk').scale).toBe(1);
  });

  it('軽い対局の間に細かさが上がっても、もどった街は、歩いていたときの細かさのまま。出だしがカクつかない', () => {
    // 大聖堂の中のような重い所を歩き、3分の軽い対局をして、もどる
    const t = new Tuners(memo(), true), heavy = (k: number): number => (k > 0.8 ? 35 : 16.7), board = (): number => 16.7;
    expect(play(t, 'walk', heavy, 12)).toBeGreaterThan(0);
    const own = t.of('walk').scale;
    expect(own).toBeLessThan(0.8);
    play(t, 'board', board, 180);
    expect(t.of('board').scale).toBe(1);
    expect(t.of('walk').scale).toBe(own);
    expect(play(t, 'walk', heavy, 5)).toBe(0);
  });

  it('見え始めた直後には、細かさを上げてみない。どれだけ歩いてから場面をはさんでも', () => {
    const heavy = (k: number): number => (k > 0.8 ? 35 : 16.7);
    for (let sec = 10; sec < 120; sec++) {
      const t = new Tuners(memo(), true);
      play(t, 'walk', heavy, sec);
      if (t.of('walk').scale > 0.8) continue; // ちょうど試している最中
      t.of('walk').fresh();
      expect(play(t, 'walk', heavy, 7), `${sec}秒歩いたあと`).toBe(0);
    }
  });

  /** はじめの sec 秒だけ、うしろの仕事で遅い（細かさを下げても効かない）。そのあとは、画素の多さで遅い */
  const busy = (sec: number): ((k: number) => number) => {
    let now = 0;
    return (k) => {
      const ms = now < sec ? 27 : k > 0.7 ? 27 : 16.7;
      now += ms / 1000;
      return ms;
    };
  };
  it('下げても効かなかったのが、うしろの仕事のせいなら、落ちついたころにもう一度試す。1試合ずっと重いままにしない', () => {
    const t = new Tuners(memo(), true), d = busy(12);
    play(t, 'lift', d, 12, 60);
    play(t, 'lift', d, 50, 60);
    expect(t.of('lift').scale).toBeLessThan(0.7);
  });

  it('何度も効かなくても、場面が替われば、はじめから見直す', () => {
    const t = new Tuners(memo(), true), d = busy(300);
    play(t, 'lift', d, 300, 60);
    t.of('lift').renew();
    play(t, 'lift', d, 6, 60);
    expect(t.of('lift').scale).toBeLessThan(0.7);
  });

  it('30fpsに抑えられた端末では、場面が替わっても、むだにぼかさない', () => {
    const t = new Tuners(memo(), false), d = (): number => 1000 / 30;
    play(t, 'lift', d, 20, 60);
    let blurred = 0;
    for (let n = 0; n < 5; n++) {
      t.of('lift').renew();
      for (let i = 0; i < 300; i++) {
        t.of('lift').feed(d(), 60);
        if (t.of('lift').scale < 1) blurred++;
      }
    }
    expect(blurred).toBe(0);
  });

  it('会話でちょうどよかった段は、次に開いたときの、1行目から使う', () => {
    const m = memo(), slow = (k: number): number => (k > 0.55 ? 59 : 16.7), a = new Tuners(m, true);
    expect(play(a, 'talk', slow, 20)).toBeLessThan(2);
    expect(a.of('talk').scale).toBe(0.5);
    const b = new Tuners(m, true);
    expect(b.of('talk').scale).toBe(0.5);
    expect(play(b, 'talk', slow, 40)).toBe(0);
    expect(b.of('walk').scale).toBe(1);
  });

  it('余裕のある端末では、会話も少しずつ細かくなり、それも覚えている', () => {
    const m = memo(), a = new Tuners(m, true);
    play(a, 'talk', stroll, 120);
    expect(a.of('talk').scale).toBe(1);
    expect(new Tuners(m, true).of('talk').scale).toBe(1);
  });

  it('会話を細かくしてみて重かったら、すぐもどし、長いあいだ試さない', () => {
    const t = new Tuners(memo(), true);
    // 会話だけで10分
    expect(play(t, 'talk', talk, 600)).toBeLessThan(8);
    expect(t.of('talk').scale).toBeLessThan(0.7);
  });

  it('PC の会話は、歩いているときの細かさから始まる', () => {
    expect(new Tuners(memo(), false).of('talk').scale).toBe(1);
  });

  it('リフティングは、歩いているときの段か、覚えている段の、軽いほうから始まる', () => {
    const m = memo(), a = new Tuners(m, true);
    play(a, 'lift', (k) => 40 * k * k + 4, 20, 60);
    const at = a.of('lift').level;
    expect(at).toBeGreaterThan(0);
    expect(new Tuners(m, true).of('lift').level).toBe(at);
  });

  it('はじめてのリフティングは、会話で軽くした段から始まる。一度覚えたら、その段から', () => {
    const m = memo(), a = new Tuners(m, true);
    play(a, 'talk', (k) => (k > 0.55 ? 59 : 16.7), 20);
    expect(a.of('lift').scale).toBe(0.5);
    m.set('frank-chess-fine60', 1);
    expect(new Tuners(m, true).of('lift').level).toBe(1);
  });

  it('画質を選び直したら、覚えた段を忘れる', () => {
    const m = memo(), t = new Tuners(m, true);
    play(t, 'lift', (k) => 40 * k * k + 4, 20, 60);
    play(t, 'talk', () => 59, 10);
    t.clear();
    expect(m.m.size).toBe(0);
    expect(t.of('lift').level).toBe(0);
  });
});

describe('端末が、こまを30fpsに抑えているとき（iPhone の低電力モードなど）', () => {
  const memo = (m = new Map<string, number>()) => ({ m, get: (k: string) => m.get(k) ?? null, set: (k: string, v: number | null) => void (v === null ? m.delete(k) : m.set(k, v)) });
  /** くり返しても同じになる、でたらめな数 */
  const dice = (seed: number): (() => number) => {
    let a = (seed * 2654435761) >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let x = Math.imul(a ^ (a >>> 15), 1 | a);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  };
  /**
   * 画面の書きかえに合わせて呼ばれる端末のまね。low: 抑えられていて、1回おきにしか呼ばれない。
   * cost: その細かさで描くのにかかる時間(ms)。描かないこまは、計算の分だけ。late: ほかの仕事でおくれるこまの割合
   */
  class Phone {
    /** 細かさを変えた回数、ぼかした時間(ms)、描くのを休んだこまの数 */
    turns = 0;
    blurred = 0;
    blank = 0;
    now = 0;
    private roll: () => number;
    constructor(readonly t: Tuners, public low: boolean, public cost: (k: number) => number, public late = 0, seed = 1) {
      this.roll = dice(seed);
    }
    play(s: Scene, sec: number, fps = 45, hold = false): this {
      for (const end = this.now + sec * 1000; this.now < end; ) {
        const drew = !this.t.throttle.asking, beat = 1000 / (this.low ? 30 : 60);
        const ms = Math.max(1, Math.ceil((drew ? this.cost(this.t.of(s).scale) : 3) / beat - 0.02) + (this.roll() < this.late ? 1 : 0)) * beat;
        if (!drew) this.blank++;
        if (this.t.of(s).scale < 1) this.blurred += ms;
        this.now += ms;
        if (this.t.feed(s, ms, fps, hold)) this.turns++;
      }
      return this;
    }
  }
  const light = (): number => 9;

  /** 歩く・盤・リフティングを20秒ずつ、4回まわる（4分）。場面が替わるたびに、見直す */
  const tour = (p: Phone): Phone => {
    for (let n = 0; n < 4; n++) {
      for (const [s, fps] of [['walk', 45], ['board', 45], ['lift', 60]] as const) {
        p.t.of(s).renew();
        p.play(s, 20, fps);
      }
    }
    return p;
  };
  /** 200台ぶんの平均。変えた回数と、ぼかした時間の割合 */
  const mean = (low: boolean, late: number): { turns: number; blurred: number } => {
    const n = 200, all = Array.from({ length: n }, (_, i) => tour(new Phone(new Tuners(memo(), false), low, light, late, i + 1)));
    return { turns: all.reduce((a, p) => a + p.turns, 0) / n, blurred: all.reduce((a, p) => a + p.blurred / p.now, 0) / n };
  };

  it('細かさを、一度も変えない。場面が何度替わっても', () => {
    for (const late of [0, 0.03]) {
      for (let seed = 1; seed <= 20; seed++) {
        const t = new Tuners(memo(), false), p = tour(new Phone(t, true, light, late, seed));
        expect([p.turns, p.blurred, t.throttle.on], `おくれ ${late}・${seed}`).toEqual([0, 0, true]);
      }
    }
  });

  it('ほかの仕事でこまがおくれるだけなら、むだに上げ下げしない。抑えられていても、いなくても', () => {
    // 4分で変える回数。直す前は、30fpsの端末で19回ほど変え、7割の間ぼやけていた。60fpsの端末でも、おくれが15%なら3回
    expect(mean(true, 0.08).turns).toBeLessThan(0.3);
    const low = mean(true, 0.15);
    expect(low.turns).toBeLessThan(2.5);
    expect(low.blurred).toBeLessThan(0.1);
    expect(mean(false, 0.08).turns).toBeLessThan(0.1);
    expect(mean(false, 0.15).turns).toBeLessThan(0.8);
  });

  it('画素の多さで重いときは、こまがときどきおくれても、3秒で見つけて下げる', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const t = new Tuners(memo(), false), cost = (k: number): number => 26 * k * k + 2;
      new Phone(t, false, cost, 0.08, seed).play('lift', 3, 60);
      expect(cost(t.of('lift').scale), `${seed}`).toBeLessThan(17);
    }
  });

  it('確かめるのに描くのを休むのは、はじめの一度、0.2秒まで', () => {
    const p = new Phone(new Tuners(memo(), false), true, light).play('walk', 600);
    expect(p.blank).toBeGreaterThan(0);
    expect((p.blank * 1000) / 30).toBeLessThanOrEqual(200);
  });

  it('さくさく動いている間は、描くのを休まない。読みこみの引っかかりが混ざっても', () => {
    for (let seed = 1; seed <= 20; seed++) expect(new Phone(new Tuners(memo(), false), false, light, 0.15, seed).play('walk', 120).blank, `${seed}`).toBe(0);
  });

  it('抑えられていなくて、重くて30fpsの端末では、これまでどおり、細かさを下げて60fpsにする', () => {
    // 1こま28ms。画面の書きかえに合わせると、ぴったり33msおきになり、間隔だけでは見分けられない
    const t = new Tuners(memo(), false), p = new Phone(t, false, (k) => 26 * k * k + 2).play('lift', 4, 60);
    expect(t.throttle.on).toBe(false);
    expect(t.of('lift').scale).toBeLessThan(0.8);
    expect(p.blank).toBeLessThan(8);
  });

  it('抑えられているうえに重い端末では、30fpsに届く所まで下げる', () => {
    const cost = (k: number): number => 50 * k * k, t = new Tuners(memo(), false);
    new Phone(t, true, cost).play('walk', 20);
    expect(t.throttle.on).toBe(true);
    expect(cost(t.of('walk').scale)).toBeLessThan(1000 / 30);
    expect(t.of('walk').scale).toBeGreaterThan(0.7);
  });

  it('とちゅうで低電力モードを入れても、切っても、ぼかさない。切れば、また60fpsをねらう', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const t = new Tuners(memo(), false), p = new Phone(t, false, light, 0.02, seed).play('lift', 10 + seed / 7, 60);
      p.low = true;
      p.play('lift', 30, 60);
      expect([p.turns, p.blurred, t.throttle.on], `入れる ${seed}`).toEqual([0, 0, true]);
      p.low = false;
      p.play('lift', 2, 60);
      expect([p.turns, t.throttle.on], `切る ${seed}`).toEqual([0, false]);
    }
  });

  it('幕の裏で読みこんでいる間は、確かめない。ほかの仕事で遅いだけのことがある', () => {
    const t = new Tuners(memo(), false), p = new Phone(t, false, () => 28).play('walk', 5, 45, true);
    expect([p.blank, p.turns, t.throttle.on]).toEqual([0, 0, false]);
  });

  it('抑えられている間に見つけた段は、次に開いたときの目安にしない', () => {
    const m = memo();
    new Phone(new Tuners(m, true), true, (k) => 60 * k * k).play('lift', 20, 60).play('talk', 200);
    expect(m.m.size).toBe(0);
  });
});

describe('幕を上げてよいか', () => {
  it('はじめの数こまの引っかかりが過ぎ、同じ間隔で3こま続いたら上げる', () => {
    expect(calm([20, 420, 130, 17])).toBe(false);
    expect(calm([20, 420, 130, 17, 17, 16])).toBe(true);
  });
  it('もともと遅い端末でも、そろっていれば待たせない', () => {
    expect(calm([300, 66, 70, 61])).toBe(true);
    expect(calm([300, 66, 170, 61])).toBe(false);
  });
});
