import { describe, expect, it } from 'vitest';
import { ballPose, gradeOf, LiftMatch, LOCK, STREAK, suggestOffset, TARGET, WINDOW, type LiftEvent, type LiftLevel } from '../../src/lifting/core';
import { rng } from '../../src/core/math';

/** 決まったずれで蹴り返す人。毎回の予定を球ごとに一度だけ決める */
function play(o: { level?: LiftLevel; seed?: number; sigma?: number; dt?: number; maxT?: number; mash?: number; perfect?: boolean }): { m: LiftMatch; ev: LiftEvent[]; time: number } {
  const m = new LiftMatch({ level: o.level ?? 'normal', seed: o.seed ?? 1 });
  const r = rng((o.seed ?? 1) * 7919 + 13);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r());
  const dt = o.dt ?? 1 / 60;
  const ev: LiftEvent[] = [];
  let planned = -1, tapAt = Infinity, lastMash = 0;
  for (let i = 1; i * dt < (o.maxT ?? 400) && m.state !== 'over'; i++) {
    const t = i * dt;
    // こまの途中で押された分は、押した時刻のまま渡す
    for (;;) {
      if (o.mash) {
        if (lastMash + 1 / o.mash > t) break;
        lastMash += 1 / o.mash;
        ev.push(...m.tap(lastMash));
        continue;
      }
      if (m.state === 'serve' && m.server === 'player' && planned !== -2) {
        planned = -2;
        tapAt = Math.max(m.t, t - dt) + 0.35;
      } else if (m.state === 'rally' && m.flight!.to === 'player' && planned !== m.flight!.t0) {
        planned = m.flight!.t0;
        tapAt = m.arrival + (o.perfect ? 0 : gauss() * (o.sigma ?? 0.07));
      }
      if (tapAt <= t) {
        const at = tapAt;
        tapAt = Infinity;
        ev.push(...m.tap(at));
        continue;
      }
      break;
    }
    ev.push(...m.advance(t));
  }
  return { m, ev, time: m.t };
}

describe('リフティングの判定', () => {
  it('中心からのずれで PERFECT→GREAT→GOOD→BAD→空振り と段階的に下がる', () => {
    expect(gradeOf(0)).toBe('perfect');
    expect(gradeOf(-WINDOW.perfect)).toBe('perfect');
    expect(gradeOf(WINDOW.perfect + 0.001)).toBe('great');
    expect(gradeOf(-(WINDOW.great + 0.001))).toBe('good');
    expect(gradeOf(WINDOW.good + 0.001)).toBe('bad');
    expect(gradeOf(WINDOW.bad + 0.001)).toBeNull();
  });

  it('何も押さなければ、窓が閉じた時刻に失点する', () => {
    const m = new LiftMatch({ level: 'normal', seed: 3, first: 'rival' });
    const ev = m.advance(1.2);
    expect(ev.map((e) => e.type)).toEqual(['serve']);
    const dead = m.arrival + WINDOW.bad;
    expect(m.advance(dead - 0.001)).toEqual([]);
    const lost = m.advance(dead + 0.001);
    expect(lost.map((e) => e.type)).toEqual(['miss', 'point']);
    expect(m.score).toEqual({ player: 0, rival: 1 });
  });

  it('5点を取った瞬間に終わり、デュースはない', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { m, ev } = play({ seed, sigma: 0.09 });
      expect(m.state).toBe('over');
      const hi = Math.max(m.score.player, m.score.rival), lo = Math.min(m.score.player, m.score.rival);
      expect(hi).toBe(TARGET);
      expect(lo).toBeLessThan(TARGET);
      expect(ev.filter((e) => e.type === 'over')).toHaveLength(1);
      expect(ev.at(-1)!.type).toBe('over');
      // 終わったあとに押しても点は動かない
      const before = { ...m.score };
      m.tap(m.t + 1);
      m.advance(m.t + 10);
      expect(m.score).toEqual(before);
    }
  });

  it('こま数が違っても、同じ時刻に押せば同じ結果になる', () => {
    for (const seed of [2, 5, 11, 23]) {
      const a = play({ seed, dt: 1 / 120 }), b = play({ seed, dt: 1 / 60 }), c = play({ seed, dt: 1 / 14 });
      const sig = (x: LiftEvent[]) => x.filter((e) => e.type === 'kick' || e.type === 'point').map((e) => (e.type === 'kick' ? `${e.side}:${e.grade}:${e.t.toFixed(4)}` : `${e.player}-${e.rival}`));
      // 開始の一押しだけは、こまの区切りで決まる遊び手側の都合なので、並びで比べる
      const kinds = (x: LiftEvent[]) => sig(x).map((s) => s.split(':').slice(0, 2).join(':'));
      expect(kinds(b.ev)).toEqual(kinds(a.ev));
      expect(kinds(c.ev)).toEqual(kinds(a.ev));
    }
  });

  it('大きく時間が飛んでも、順番どおりに一つずつ起きる', () => {
    const m = new LiftMatch({ level: 'normal', seed: 4, first: 'rival' });
    const ev = m.advance(60);
    const t = ev.map((e) => e.t);
    expect([...t].sort((a, b) => a - b)).toEqual(t);
    expect(m.score.rival).toBeGreaterThan(0);
  });

  it('連打は有利にならない: 毎秒4〜14回の連打では1点も取れないか、ほぼ勝てない', () => {
    let wins = 0, games = 0;
    for (const mash of [4, 6, 8, 10, 14])
      for (let seed = 1; seed <= 30; seed++) {
        const { m } = play({ seed, mash, level: 'easy' });
        games++;
        if (m.winner === 'player') wins++;
      }
    expect(wins / games).toBeLessThan(0.02);
  });

  it('早すぎた空振りの直後は蹴れないが、少し待てば間に合う', () => {
    const m = new LiftMatch({ level: 'normal', seed: 9, first: 'rival' });
    m.advance(1.2);
    const a = m.arrival;
    expect(m.tap(a - 0.6).map((e) => e.type)).toEqual(['whiff']);
    expect(m.locked(a - 0.6 + LOCK - 0.01)).toBe(true);
    const ev = m.tap(a - 0.6 + LOCK + 0.31);
    expect(ev[0]).toMatchObject({ type: 'kick', side: 'player', grade: 'perfect' });
  });

  it('PERFECT は低く速く、GOOD は高く緩い', () => {
    const at = (d: number) => {
      const m = new LiftMatch({ level: 'normal', seed: 9, first: 'rival' });
      m.advance(1.2);
      m.tap(m.arrival + d);
      return m.flight!;
    };
    const p = at(0), g = at(0.09), o = at(0.15), b = at(0.22);
    expect(p.dur).toBeLessThan(g.dur);
    expect(g.dur).toBeLessThan(o.dur);
    expect(o.dur).toBeLessThan(b.dur);
    expect(p.apex).toBeLessThan(o.apex);
    expect(Math.abs(b.off)).toBeGreaterThan(0.2);
    expect(p.off).toBe(0);
  });

  it('PERFECT を3回続けると得意技がたまり、次の一本で出る。途中で乱れると消える', () => {
    let seen = 0;
    for (let seed = 1; seed <= 40 && seen < 5; seed++) {
      const { ev } = play({ seed, perfect: true, level: 'hard' });
      const mine = ev.filter((e) => (e.type === 'kick' && e.side === 'player') || (e.type === 'armed' && e.side === 'player') || e.type === 'point');
      const i = mine.findIndex((e) => e.type === 'armed');
      if (i < 0) continue;
      seen++;
      expect(mine.slice(i - STREAK, i).every((e) => e.type === 'kick' && e.grade === 'perfect' && !e.special)).toBe(true);
      const next = mine[i + 1];
      if (next.type === 'kick') expect(next.special).toBe('spin');
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('兄の緩急は、蹴ってから届くまで1.1秒以上あり、届く時刻は合図と一致する', () => {
    let seen = 0;
    for (let seed = 1; seed <= 200 && seen < 6; seed++) {
      const m = new LiftMatch({ level: 'hard', seed, first: 'rival' });
      m.armed.rival = true;
      m.advance(1.2);
      m.tap(m.arrival);
      const ev = m.advance(m.arrival + 0.3);
      const k = ev.find((e) => e.type === 'kick' && e.side === 'rival');
      if (!k || k.type !== 'kick' || k.special !== 'tempo') continue;
      seen++;
      const f = m.flight!;
      expect(f.dur).toBeGreaterThanOrEqual(1.1);
      expect(ballPose(f, m.arrival).k).toBeCloseTo(1, 5);
      expect(ballPose(f, m.arrival).arc).toBeCloseTo(0, 5);
      expect(ballPose(f, m.arrival).bend).toBeCloseTo(0, 5);
      // 前半はゆっくり
      expect(ballPose(f, f.t0 + f.dur / 2).k).toBeLessThan(0.4);
    }
    expect(seen).toBeGreaterThan(2);
  });

  it('1試合はおおむね30〜120秒に収まる', () => {
    const times: number[] = [];
    for (const [level, sigma] of [['easy', 0.12], ['easy', 0.09], ['normal', 0.09], ['normal', 0.07], ['hard', 0.07], ['hard', 0.055]] as const)
      for (let seed = 1; seed <= 40; seed++) times.push(play({ level, sigma, seed }).time);
    const by: Record<string, string> = {};
    for (const [level, sigma] of [['easy', 0.12], ['easy', 0.08], ['normal', 0.09], ['normal', 0.06], ['hard', 0.07]] as const) {
      const a = Array.from({ length: 60 }, (_, i) => play({ level, sigma, seed: i + 1 })).sort((p, q) => p.time - q.time);
      by[`${level} σ${sigma}`] = `${a[3].time.toFixed(0)}/${a[30].time.toFixed(0)}/${a[56].time.toFixed(0)}秒 ラリー${(a.reduce((x, y) => x + y.m.stats.bestRally, 0) / 60).toFixed(0)}`;
    }
    console.info(by);
    times.sort((a, b) => a - b);
    const inside = times.filter((t) => t >= 30 && t <= 120).length / times.length;
    console.info('試合時間(秒) 5%/中央/95%:', times[Math.floor(times.length * 0.05)].toFixed(0), times[times.length >> 1].toFixed(0), times[Math.floor(times.length * 0.95)].toFixed(0), '範囲内', (inside * 100).toFixed(0) + '%');
    expect(inside).toBeGreaterThan(0.9);
  });

  it('腕前どおりに勝率が変わる', () => {
    const rate = (level: LiftLevel, sigma: number) => {
      let w = 0;
      for (let seed = 1; seed <= 80; seed++) if (play({ level, sigma, seed }).m.winner === 'player') w++;
      return w / 80;
    };
    const table = { 初めて: rate('easy', 0.12), 慣れ始め: rate('easy', 0.09), ふつう: rate('normal', 0.09), うまい: rate('normal', 0.06), 強敵: rate('hard', 0.09), 強敵とうまい: rate('hard', 0.06) };
    console.info('勝率', table);
    expect(table.初めて).toBeGreaterThan(0.3);
    expect(table.うまい).toBeGreaterThan(table.ふつう);
    expect(table.強敵).toBeLessThan(table.ふつう);
  });
});

describe('判定の合わせ直し: 端末の遅れや押すくせを、試合の後にひと押しで直す', () => {
  const around = (mean: number, n = 14, spread = 0.03): number[] => Array.from({ length: n }, (_, i) => mean + (i % 2 ? spread : -spread) * (0.4 + (i % 5) * 0.15));

  it('いつも遅め・早めなら、そのぶんの補正をすすめる', () => {
    expect(suggestOffset(around(0.04), 0)).toBe(40);
    expect(suggestOffset(around(-0.035), 0)).toBe(-35);
    expect(suggestOffset(around(0.03), 20)).toBe(50);
  });
  it('ずれが小さい・ばらついている・回数が少ないときは、何も言わない', () => {
    expect(suggestOffset(around(0.012), 0)).toBeNull();
    expect(suggestOffset(around(0.03, 14, 0.16), 0)).toBeNull();
    expect(suggestOffset(around(0.05, 5), 0)).toBeNull();
    expect(suggestOffset([], 0)).toBeNull();
  });
  it('設定できる幅(±100)を超えない', () => {
    expect(suggestOffset(around(0.06), 80)).toBe(100);
    expect(suggestOffset(around(0.06), 100)).toBeNull();
  });
});
