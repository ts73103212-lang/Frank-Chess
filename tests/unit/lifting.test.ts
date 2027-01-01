import { describe, expect, it } from 'vitest';
import { ballPose, FLIGHT, gradeOf, LiftMatch, LOCK, POWER, REACH, STREAK, suggestOffset, TARGET, TRICKS, WINDOW, type Flight, type LiftEvent, type LiftLevel, type SpecialKind } from '../../src/lifting/core';
import { rng } from '../../src/core/math';
import { FRIENDS } from '../../src/data/friends';
import { temperOf } from '../../src/data/temper';

/** 決まったずれで蹴り返す人。毎回の予定を球ごとに一度だけ決める。aim: 相手のいない側へ、わざとずらして蹴る */
function play(o: { level?: LiftLevel; seed?: number; sigma?: number; dt?: number; maxT?: number; mash?: number; perfect?: boolean; aim?: boolean; rival?: SpecialKind; keep?: number; see?: (f: Flight, m: LiftMatch) => void }): { m: LiftMatch; ev: LiftEvent[]; time: number } {
  const m = new LiftMatch({ level: o.level ?? 'normal', seed: o.seed ?? 1, rivalSpecial: o.rival, keep: o.keep });
  const r = rng((o.seed ?? 1) * 7919 + 13);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r());
  const dt = o.dt ?? 1 / 60;
  const ev: LiftEvent[] = [];
  let planned = -1, tapAt = Infinity, lastMash = 0, seen: Flight | null = null;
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
        const want = o.aim && m.sway > 0.25 && !m.armed.player ? m.open.way * 0.04 * Math.min(1, m.tight * 1.2) : 0;
        tapAt = m.arrival + (o.perfect ? 0 : want + gauss() * (o.sigma ?? 0.07));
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
    if (m.flight && m.flight !== seen) o.see?.((seen = m.flight), m);
  }
  return { m, ev, time: m.t };
}
const winRate = (n: number, o: Parameters<typeof play>[0]): number => {
  let w = 0;
  for (let seed = 1; seed <= n; seed++) if (play({ ...o, seed }).m.winner === 'player') w++;
  return w / n;
};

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
    const dead = m.arrival + WINDOW.bad * m.tight;
    expect(m.advance(dead - 0.001)).toEqual([]);
    const lost = m.advance(dead + 0.001);
    expect(lost.map((e) => e.type)).toEqual(['miss', 'point']);
    expect(m.score).toEqual({ player: 0, rival: 1 });
  });

  it('3点を取った瞬間に終わり、デュースはない', () => {
    expect(TARGET).toBe(3);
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
        const { m } = play({ seed, mash, level: 'normal' });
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
      m.tap(m.arrival + d * m.tight);
      return m.flight!;
    };
    const p = at(0), g = at(0.09), o = at(0.15), b = at(0.22);
    expect([p, g, o, b].map((f) => f.grade)).toEqual(['perfect', 'great', 'good', 'bad']);
    expect(p.dur).toBeLessThan(g.dur);
    expect(g.dur).toBeLessThan(o.dur);
    expect(o.dur).toBeLessThan(b.dur);
    expect(p.apex).toBeLessThan(o.apex);
    // BAD だけは、打ち始めから乱れる
    expect(Math.hypot(b.spot.x, b.spot.z)).toBeGreaterThan(0.1);
    for (const f of [p, g, o]) expect(Math.hypot(f.spot.x, f.spot.z)).toBe(0);
  });

  it('PERFECT を3回続けると得意技がたまり、次の一本で出る。途中で乱れると消える', () => {
    let seen = 0;
    for (let seed = 1; seed <= 40 && seen < 5; seed++) {
      const { ev } = play({ seed, perfect: true, level: 'ex' });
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
      const m = new LiftMatch({ level: 'ex', seed, first: 'rival' });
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

  it('友だちの得意技は、どれも届くまで0.68秒以上あり、ぴったり押せば必ず返せる', () => {
    for (const kind of (Object.keys(TRICKS) as SpecialKind[]).filter((k) => k !== 'spin')) {
      let out = 0, back = 0;
      for (const level of ['normal', 'ex'] as const)
        for (let seed = 1; seed <= 60 && out < 12; seed++) {
          const flights: Flight[] = [];
          const { m } = play({ level, seed, perfect: true, rival: kind, maxT: 120, see: (f) => void flights.push(f) });
          expect(['over', 'rally', 'serve', 'point'].includes(m.state)).toBe(true);
          flights.forEach((f, i) => {
            if (f.special !== kind || f.to !== 'player') return;
            out++;
            expect(f.dur, kind).toBeGreaterThanOrEqual(0.68);
            const land = ballPose(f, f.t0 + f.dur);
            expect(land.k, kind).toBeCloseTo(1, 5);
            expect(land.arc, kind).toBeCloseTo(0, 5);
            if (flights[i + 1]?.from === 'player' || !flights[i + 1]) back++;
          });
        }
      expect(out, `${kind} が一度も出ない`).toBeGreaterThan(2);
      expect(back, kind).toBe(out);
    }
  });
  it('どの友だちが相手でも、「ふつう」の手ごわさは兄とあまり変わらない', () => {
    const base = winRate(80, { rival: 'tempo', sigma: 0.07 });
    for (const rival of ['header', 'absorb', 'rainbow', 'bullet', 'quick', 'rescue', 'float'] as const) expect(Math.abs(winRate(80, { rival, sigma: 0.07 }) - base), rival).toBeLessThan(0.22);
    expect(FLIGHT.perfect).toBeGreaterThan(0.68);
  });

  /** 秒の、短いほうから 5%・まん中・95% */
  const spread = (t: number[]) => [0.05, 0.5, 0.95].map((k) => [...t].sort((p, q) => p - q)[Math.floor(t.length * k)]);
  it('「ふつう」の1試合は、おおむね30〜90秒に収まる', () => {
    const times: number[] = [], by: Record<string, string> = {};
    for (const [sigma, aim] of [[0.1, false], [0.08, false], [0.065, true]] as const) {
      const a = Array.from({ length: 120 }, (_, i) => play({ sigma, aim, seed: i + 1 })), t = a.map((x) => x.time);
      times.push(...t);
      by[`σ${sigma}${aim ? ' ねらう' : ''}`] = `${spread(t).map((x) => x.toFixed(0)).join('/')}秒 最長ラリーの平均${(a.reduce((x, y) => x + y.m.stats.bestRally, 0) / a.length).toFixed(0)}`;
    }
    console.info(by);
    const inside = times.filter((t) => t >= 30 && t <= 90).length / times.length;
    console.info('試合時間の範囲内', (inside * 100).toFixed(0) + '%');
    expect(inside).toBeGreaterThan(0.92);
  });

  it('「ふつう」の相手は、長くて20〜25回まで返してくる。どの友だちでも、25回より長くはつづかない', () => {
    for (const rival of ['tempo', 'header', 'absorb', 'rainbow', 'bullet', 'quick', 'rescue', 'float'] as const) {
      const a = [0.055, 0.07].flatMap((sigma) => Array.from({ length: 60 }, (_, i) => play({ rival, sigma, seed: i + 1 }))), best = a.map((x) => x.m.stats.bestRally);
      const b = Array.from({ length: 60 }, (_, i) => play({ rival, perfect: true, seed: i + 1 }).m.stats.bestRally);
      // うまい人なら、1試合のいちばん長いラリーが、20回前後になる
      expect(spread(best)[1], rival).toBeGreaterThanOrEqual(18);
      expect(Math.max(...best, ...b), rival).toBeLessThanOrEqual(25);
      expect(Math.max(...best, ...b), rival).toBeGreaterThanOrEqual(24);
    }
  });

  it('中くらいの強さの「本気」（46回）は、たいてい30〜60回つづけてくる。1試合は3分ほどまでに決まる', () => {
    for (const [sigma, aim] of [[0.05, true], [0.04, false], [0.04, true], [0.03, false]] as const) {
      const a = Array.from({ length: 120 }, (_, i) => play({ level: 'ex', sigma, aim, seed: i + 1 })), t = spread(a.map((x) => x.time));
      // 相手が落とすまでに、何回つづいたか
      const drop = a.flatMap((x) => x.ev.flatMap((e) => (e.type === 'point' && e.side === 'player' ? [e.rally] : []))), mid = spread(drop);
      const inside = drop.filter((n) => n >= 30 && n <= 60).length / drop.length;
      console.info(`本気 σ${sigma}${aim ? ' ねらう' : ''} 相手が落とすまで ${mid.join('/')}回（30〜60回は${(inside * 100).toFixed(0)}%） ${t.map((x) => x.toFixed(0)).join('/')}秒`);
      expect(inside).toBeGreaterThan(0.88);
      expect(mid[1]).toBeGreaterThanOrEqual(41);
      expect(mid[1]).toBeLessThanOrEqual(50);
      expect(t[0]).toBeGreaterThan(75);
      expect(t[2]).toBeLessThan(210);
    }
  });

  it('「本気」が返してくる回数は、チェスの強さに比例する。いちばん弱いルカで40回ほど、兄で70回ほど', () => {
    const ids = Object.keys(FRIENDS), keep = (id: string): number => FRIENDS[id].keep, power = (id: string): number => temperOf(id, true).power;
    expect([Math.min(...ids.map(keep)), keep('luca'), Math.max(...ids.map(keep)), keep('daniele')]).toEqual([40, 40, 70, 70]);
    // 「対局」に出す手ごたえと、順番が食いちがわない
    for (const a of ids) for (const b of ids) if (power(a) > power(b)) expect(keep(a), `${a} と ${b}`).toBeGreaterThan(keep(b));
    const table: Record<string, string> = {}, win: Record<string, number> = {};
    for (const id of [...ids].sort((a, b) => keep(a) - keep(b))) {
      const o = { level: 'ex', rival: FRIENDS[id].trick, keep: keep(id) } as const;
      const a = [0.04, 0.03, 0.02].flatMap((sigma) => Array.from({ length: 60 }, (_, i) => play({ ...o, sigma, seed: i + 1 })));
      const drop = a.flatMap((x) => x.ev.flatMap((e) => (e.type === 'point' && e.side === 'player' ? [e.rally] : []))), [low, mid, high] = spread(drop);
      win[id] = winRate(150, { ...o, sigma: 0.045 });
      table[id] = `${keep(id)}回 → ${low}/${mid}/${high} 勝率${(win[id] * 100).toFixed(0)}%`;
      expect(Math.abs(mid - keep(id)), table[id]).toBeLessThanOrEqual(3);
      expect(low, table[id]).toBeGreaterThanOrEqual(30);
      expect(high, table[id]).toBeLessThanOrEqual(keep(id) + 11);
    }
    console.info('本気の長さ 5%/まん中/95%', table);
    // 兄がいちばん手ごわい。それでも、名人なら勝てる
    for (const id of ids) if (id !== 'daniele') expect(win[id], id).toBeGreaterThan(win.daniele);
    expect(win.luca).toBeGreaterThan(win.andrea + 0.2);
    expect(winRate(150, { level: 'ex', rival: 'tempo', keep: 70, sigma: 0.035 })).toBeGreaterThan(0.5);
  });

  it('「本気」は、10回までは同じ速さ。そこから1回ごとに、ほんの少しずつ速くなり、とどく時間は0.56秒より短くならない', () => {
    const m = new LiftMatch({ level: 'ex', seed: 1 }), at = (rally: number): number => ((m.rally = rally), 1 / m.pace);
    for (let n = 0; n <= 10; n++) expect(at(n), `${n}回`).toBe(1);
    for (let n = 11; n <= 38; n++) {
      // 1回ぶんでは気づかないくらい。でも、止まらずに速くなる
      expect(at(n) / at(n - 1), `${n}回`).toBeGreaterThan(1.01);
      expect(at(n) / at(n - 1), `${n}回`).toBeLessThan(1.025);
    }
    expect(at(20)).toBeGreaterThan(1.1);
    expect(at(30)).toBeGreaterThan(1.3);
    expect(at(60)).toBe(at(45));
    // 本当に飛んでいる球でも。同じ蹴り方どうしで、はじめの10回と、30回をこえてから
    const early: number[] = [], late: number[] = [];
    for (let seed = 1; seed <= 40; seed++)
      play({ seed, level: 'ex', sigma: 0.03, see: (f, k) => { if (!f.special && f.grade === 'great') (k.rally <= 10 ? early : k.rally > 30 ? late : []).push(f.dur); } });
    const mean = (l: number[]): number => l.reduce((x, y) => x + y, 0) / l.length;
    console.info(`本気のGREATの球: 10回まで ${mean(early).toFixed(2)}秒、30回をこえると ${mean(late).toFixed(2)}秒`);
    expect(mean(early)).toBeGreaterThan(0.93);
    expect(mean(late)).toBeLessThan(0.72);
    expect(Math.min(...late)).toBeGreaterThanOrEqual(0.56);
  });

  it('「本気」でも、うまい腕なら、自分から30回近くつづけられる。相手の強さを見る前に、終わらない', () => {
    const own = (sigma: number): number[] => Array.from({ length: 200 }, (_, i) => play({ level: 'ex', sigma, seed: i + 1 })).flatMap((x) => x.ev.flatMap((e) => (e.type === 'point' && e.side === 'rival' ? [e.rally] : [])));
    const mid = [0.09, 0.065, 0.05].map((k) => spread(own(k))[1]);
    console.info(`本気 自分が落とすまで 慣れた${mid[0]} うまい${mid[1]} 上手${mid[2]}回`);
    expect(mid[0]).toBeGreaterThan(14);
    expect(mid[1]).toBeGreaterThan(25);
    expect(mid[2]).toBeGreaterThan(32);
  });

  it('腕前どおりに勝率が変わり、「本気」は「ふつう」よりずっと手ごわい', () => {
    const t = {
      初めて: winRate(300, { sigma: 0.12 }), 慣れた: winRate(300, { sigma: 0.09 }), うまい: winRate(300, { sigma: 0.065 }),
      本気に慣れた腕で: winRate(300, { level: 'ex', sigma: 0.09 }), 本気にうまい腕で: winRate(300, { level: 'ex', sigma: 0.065 }), 本気に名人: winRate(300, { level: 'ex', sigma: 0.04 }),
    };
    console.info('勝率', t);
    // 「ふつう」でも、だれでも勝てる強さにはしない。慣れた人で五分、うまい人なら勝ち越せる
    expect(t.初めて).toBeLessThan(0.25);
    expect(t.慣れた).toBeGreaterThan(0.3);
    expect(t.慣れた).toBeLessThan(0.6);
    expect(t.うまい).toBeGreaterThan(0.75);
    expect(t.本気に慣れた腕で).toBeLessThan(0.08);
    expect(t.本気にうまい腕で).toBeLessThan(0.3);
    // 練習すれば勝てる
    expect(t.本気に名人).toBeGreaterThan(0.45);
    expect(t.本気に名人).toBeLessThan(0.85);
  });
});

describe('落ちる場所のゆれ: 打ち始めは同じ所、続くほど上下左右へ', () => {
  const LEVELS: LiftLevel[] = ['normal', 'ex'];
  /** 相手から始まる球を、ずれ off で返したところ。rally と stand は、ラリーの途中の形にしておく */
  const kick = (level: LiftLevel, rally: number, off: number, seed = 5): Flight => {
    const m = new LiftMatch({ level, seed, first: 'rival' });
    m.advance(1.2);
    m.rally = rally;
    m.tap(m.arrival + off);
    return m.flight!;
  };

  it('打ち始めは必ず定位置に落ち、ラリーが続くとゆれ幅が広がる', () => {
    for (const level of LEVELS) {
      const [from, full] = POWER[level].sway, far: Record<string, number[]> = {}, left: number[] = [], right: number[] = [], back: number[] = [], front: number[] = [];
      for (let seed = 1; seed <= 60; seed++)
        play({ level, sigma: 0.06, seed, see: (f, m) => {
          const { x, z } = f.spot;
          // 決めた幅から、はみ出さない（はみ出すと、画面の外や障害物へ走ることになる）
          expect(Math.abs(z)).toBeLessThanOrEqual(REACH.z + 1e-9);
          expect(f.to === 'rival' ? x : -x).toBeLessThanOrEqual(REACH.out + 1e-9);
          expect(f.to === 'rival' ? -x : x).toBeLessThanOrEqual(REACH.in + 1e-9);
          if (f.grade === 'bad' || f.grade === 'serve') return;
          if (m.rally <= from) expect(Math.hypot(x, z)).toBe(0);
          (far[m.rally <= from ? 'はじめ' : m.rally < full ? '途中' : 'いっぱい'] ??= []).push(Math.hypot(x, z));
          if (m.rally >= full) (x < 0 ? left : right).push(x), (z < 0 ? back : front).push(z);
        } });
      const mean = (a: number[]) => a.reduce((p, c) => p + c, 0) / a.length;
      expect(mean(far.途中)).toBeGreaterThan(0.1);
      expect(mean(far.いっぱい)).toBeGreaterThan(mean(far.途中) * 1.3);
      // 上下左右の、どちらへも振れる
      const all = far.いっぱい.length;
      for (const a of [left, right, back, front]) expect(a.length / all).toBeGreaterThan(0.25);
    }
  });

  it('早めに蹴ると奥へ、遅めに蹴ると手前へ。ずらすほど深い', () => {
    for (const level of LEVELS)
      for (let seed = 1; seed <= 40; seed++) {
        const early = kick(level, 30, -0.03, seed).spot.z, late = kick(level, 30, 0.03, seed).spot.z;
        expect(early).toBeLessThan(-0.25);
        expect(late).toBeGreaterThan(0.25);
      }
    const depth = (off: number) => Array.from({ length: 60 }, (_, i) => kick('normal', 30, off, i + 1).spot.z).reduce((a, b) => a + b, 0) / 60;
    expect(depth(0.05)).toBeGreaterThan(depth(0.01) + 0.1);
  });

  it('相手のいない側へ蹴れば判定が広く、寄っている側へは狭い', () => {
    const m = new LiftMatch({ level: 'normal', seed: 3, first: 'rival' });
    m.advance(1.2);
    m.stand.rival = { x: 0, z: 0.5 }; // 兄は手前にいる → 奥（早め）があいている
    expect(m.open).toEqual({ way: -1, room: 1 });
    const edge = WINDOW.bad * m.tight * 1.2, half = WINDOW.bad * m.tight * 0.9;
    const tap = (off: number) => {
      const n = new LiftMatch({ level: 'normal', seed: 3, first: 'rival' });
      n.advance(1.2);
      n.stand.rival = { x: 0, z: 0.5 };
      return n.tap(n.arrival + off)[0];
    };
    expect(tap(-edge)).toMatchObject({ type: 'kick' });
    expect(tap(half)).toMatchObject({ type: 'miss', side: 'player' }); // 遅すぎて、もう落ちている
    expect(tap(-0.03)).toMatchObject({ type: 'kick', grade: 'perfect', open: true });
    expect(tap(0.03)).toMatchObject({ type: 'kick', grade: 'perfect', open: false });
  });

  it('相手のいない側をねらうと、まん中だけをねらうより勝てる', () => {
    for (const [level, sigma] of [['normal', 0.09], ['ex', 0.05]] as const) {
      const plain = winRate(500, { level, sigma }), aim = winRate(500, { level, sigma, aim: true });
      console.info(`${level} まん中 ${(plain * 100).toFixed(0)}% → ねらう ${(aim * 100).toFixed(0)}%`);
      expect(aim).toBeGreaterThan(plain);
    }
  });

  it('一度も失敗しない人が相手でも、ラリーは必ず終わる', () => {
    for (const level of LEVELS) {
      let longest = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const { m, time } = play({ level, perfect: true, seed, maxT: 900 });
        expect(m.state).toBe('over');
        expect(time).toBeLessThan(400);
        longest = Math.max(longest, m.stats.bestRally);
      }
      console.info(`${level} 失敗しない人との最長ラリー ${longest}`);
      expect(longest).toBeLessThan(80);
    }
  });

  it('走らされる時間は、いつも足りる: 球が着くまでに、受ける側が着ける速さで', () => {
    for (const level of LEVELS)
      for (let seed = 1; seed <= 40; seed++)
        play({ level, sigma: 0.05, seed, see: (f) => {
          expect(f.dur).toBeGreaterThanOrEqual(0.56);
          // 0.56秒で、いちばん遠くても 1.8m。犬が 4m/秒 で走れば間に合う
          expect((f.run * 1.3 * f.dur) / (f.dur - 0.12)).toBeLessThan(4);
        } });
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
