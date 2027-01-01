import { describe, expect, it } from 'vitest';
import '../../src/cities';
import { rng } from '../../src/core/math';
import { newSave, normalize, type SaveData } from '../../src/core/save';
import { CAPTAINS, CHEERS, LEND, radioWords, TRICK_NOTES, VERSUS } from '../../src/data/cup';
import { FRIENDS } from '../../src/data/friends';
import { calls, heat, hush } from '../../src/game/gallery';
import { beaten, captainOf, chance, champion, closeCup, drawCup, entrants, GROUNDS, lentBy, ME, newsOf, nextMatch, ROUNDS, rulesOf, settle } from '../../src/game/cup';
import { LiftMatch, type LiftEvent, type LiftOptions } from '../../src/lifting/core';

const save = (o: Partial<SaveData>): SaveData => normalize(JSON.parse(JSON.stringify({ ...newSave(), ...o })))!;
const all = Object.keys(FRIENDS).sort();

describe('大会の組み合わせ', () => {
  it('友だち8匹ぜんぶが1度ずつ。相手は2度出ず、会場も重ならない。勝ちつづけると4戦で世界一', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const r = rng(seed), c = drawCup(r), foes: string[] = [];
      expect([c.first, ...c.seats.slice(1)].sort()).toEqual(all);
      expect(new Set(c.grounds).size).toBe(4);
      expect(c.grounds.every((g) => (GROUNDS as readonly string[]).includes(g))).toBe(true);
      for (let m = nextMatch(c); m; m = nextMatch(c)) {
        expect(m.round).toBe(foes.length);
        foes.push(m.foe);
        settle(c, true, [ROUNDS[m.round].target, 1], r);
      }
      expect(new Set(foes).size).toBe(4);
      expect(champion(c)).toBe(ME);
      // ダニエレは決勝だけ。アンドレアは準決勝から
      expect(foes.slice(0, 3)).not.toContain('daniele');
      expect(foes.slice(0, 2)).not.toContain('andrea');
    }
  });
  it('ルカは、たまにダニエレに勝つ。反対の山の試合でも、そのとおりになる', () => {
    expect(chance('luca', 'daniele')).toBeGreaterThan(0.1);
    expect(chance('luca', 'daniele')).toBeLessThan(0.3);
    expect(chance('luca', 'ale') + chance('ale', 'luca')).toBeCloseTo(1);
    const r = rng(5);
    let n = 0, up = 0;
    for (let i = 0; i < 6000; i++) {
      const c = drawCup(r);
      settle(c, true, [3, 0], r);
      settle(c, true, [3, 0], r);
      for (const x of newsOf(c, 1)) {
        if (![x.win, x.lose].includes('daniele') || ![x.win, x.lose].includes('luca')) continue;
        n++;
        if (x.win === 'luca') up++;
        expect(x.upset).toBe(x.win === 'luca');
      }
    }
    expect(n).toBeGreaterThan(300);
    expect(up / n).toBeGreaterThan(0.1);
    expect(up / n).toBeLessThan(0.3);
  });
  it('どこで負けても、残りの試合が続いて、世界一が1匹決まる。負けた相手が勝ち上がる', () => {
    for (let lose = 0; lose < 4; lose++) {
      const r = rng(lose + 9), c = drawCup(r);
      for (let i = 0; i < lose; i++) settle(c, true, [3, 0], r);
      const { foe } = nextMatch(c)!;
      settle(c, false, [0, 3], r);
      expect(nextMatch(c)).toBeNull();
      expect(champion(c)).not.toBe(ME);
      expect(c.won.map((w) => w.length)).toEqual([4, 2, 1]);
      expect(entrants(c, Math.min(3, lose + 1))).toContain(foe);
      if (lose < 3) expect(entrants(c, lose + 1)).not.toContain(ME);
    }
  });
});

describe('大会の強さ', () => {
  it('決勝だけ5点先取。強い子ほど、後の試合ほど、長くつづく', () => {
    expect(ROUNDS.map((_, i) => rulesOf(i, 'luca').target)).toEqual([3, 3, 3, 5]);
    for (const id of all) expect(ROUNDS.map((_, i) => rulesOf(i, id).keep!)).toEqual(ROUNDS.map((_, i) => rulesOf(i, id).keep!).sort((a, b) => a - b));
    expect(rulesOf(3, 'daniele').keep).toBeGreaterThan(rulesOf(3, 'luca').keep!);
  });
  it.each(ROUNDS.map((r, i) => [r.name, i] as const))('%s: 相手が落とす回が、本人の表の中（5〜95%%）', (_n, i) => {
    const at: number[] = [], foes = i < 2 ? ['luca', 'gianluigi'] : i === 2 ? ['luca', 'andrea'] : ['luca', 'daniele'];
    for (const foe of foes) for (let seed = 1; seed <= 60; seed++) {
      const m = new LiftMatch({ level: 'ex', seed, rivalSpecial: FRIENDS[foe].trick, ...rulesOf(i, foe) });
      // 一度もずれない人が相手。だれが先に落とすかではなく、相手の限りだけを数える
      for (let g = 0; m.state !== 'over' && g < 20_000; g++) {
        const ev = m.state === 'serve' && m.server === 'player' ? m.tap(m.t + 0.35) : m.state === 'rally' && m.flight!.to === 'player' ? m.tap(Math.max(m.arrival, m.t + 0.001)) : m.advance(m.t + 0.05);
        for (const e of ev) if (e.type === 'point' && e.side === 'player') at.push(e.rally);
      }
    }
    at.sort((a, b) => a - b);
    const q = (k: number) => at[Math.floor((at.length - 1) * k)];
    console.log(`  ${ROUNDS[i].name}: ${q(0.05)}・${q(0.5)}・${q(0.95)}回 (${at.length}点)`);
    // 得意技の救出などで、はしが1〜3回ゆれるのは、あってよい
    expect(q(0.05)).toBeGreaterThanOrEqual(ROUNDS[i].lo - 3);
    expect(q(0.95)).toBeLessThanOrEqual(ROUNDS[i].hi + 3);
  });
});

describe('大会の観客', () => {
  it('曲の熱さは、60回でいちばん上。90〜99回は、曲も声も引いて、100回で戻る', () => {
    expect([0, 8, 60, 89].map(heat)).toEqual([0, 0, 1, 1]);
    for (let n = 1; n < 90; n++) expect(heat(n)).toBeGreaterThanOrEqual(heat(n - 1));
    for (let n = 90; n < 100; n++) expect([heat(n), hush(n) < 0.1]).toEqual([0, true]);
    expect([heat(100), hush(100), hush(89)]).toEqual([1, 1, 1]);
  });
  it('声援は、フランクがこの大会で勝った相手から。新しい順に2匹まで、静けさの前に', () => {
    const r = rng(2), c = drawCup(r), foes: string[] = [];
    expect(beaten(c)).toEqual([]);
    for (let i = 0; i < 3; i++) {
      foes.unshift(nextMatch(c)!.foe);
      settle(c, true, [3, 1], r);
      expect(beaten(c)).toEqual(foes);
    }
    expect(calls(3)).toHaveLength(2);
    expect(Math.max(...calls(3))).toBeLessThan(90);
  });
});

describe('大会の保存', () => {
  it('2戦めのあとで閉じて開き直しても、組み合わせ・会場・結果が同じ', () => {
    const r = rng(3), c = drawCup(r);
    settle(c, true, [3, 1], r);
    settle(c, true, [3, 2], r);
    c.again = true;
    const d = save({ cup: structuredClone(c) });
    expect(d.cup).toEqual(c);
    expect(nextMatch(d.cup!)).toEqual(nextMatch(c));
  });
  it('古い記録は、大会なしで読める。こわれた大会は捨てて、ほかは残す', () => {
    const old = JSON.parse(JSON.stringify({ ...newSave(), goals: 7 })) as Record<string, unknown>;
    delete old.cup;
    delete old.cups;
    expect(normalize(old)).toMatchObject({ goals: 7, cup: null, cups: { n: 0, won: 0, rally: 0, hall: [] } });
    const c = drawCup(rng(1));
    for (const bad of [{ ...c, first: 'nobody' }, { ...c, seats: c.seats.slice(1) }, { ...c, scores: [[3, 0], [3, 0]] }, { ...c, grounds: ['x', 'y', 'z', 'w'] }, 5, []])
      expect(save({ goals: 7, cup: bad as never })).toMatchObject({ goals: 7, cup: null });
    expect(save({ cups: { n: 2, won: 'x', hall: [{ n: 1, who: 'nobody', at: 1 }, { n: 2, who: 'luca', at: 1 }] } as never }).cups).toEqual({ n: 2, won: 0, rally: 0, hall: [{ n: 2, who: 'luca', at: 1 }] });
  });
  it('すんだ大会は、歴代に1行。フランクが勝った回だけ、優勝に数える', () => {
    const d = save({}), r = rng(8);
    for (const win of [true, false]) {
      d.cup = drawCup(r);
      closeCup(d, 5);
      expect(d.cup).not.toBeNull(); // 決まるまでは、何も起きない
      while (nextMatch(d.cup!)) settle(d.cup!, win, win ? [3, 0] : [0, 3], r);
      closeCup(d, 5);
      expect(d.cup).toBeNull();
    }
    expect([d.cups.n, d.cups.won, d.cups.hall.length, d.cups.hall[0].who]).toEqual([2, 1, 2, ME]);
  });
});

describe('大会のことば', () => {
  const lines = [
    ...Object.entries(VERSUS).flatMap(([w, o]) => Object.entries(o).map(([l, t]) => [`${w}→${l}`, t, 2] as const)),
    ...Object.entries(LEND).map(([k, t]) => [`貸す ${k}`, t, 2] as const),
    ...Object.entries(CAPTAINS).flatMap(([k, c]) => Object.entries(c).map(([n, t]) => [`団長 ${k} ${n}`, t, n === 'oath' || n === 'crown' ? 2 : 1] as const)),
    ...Object.entries(CHEERS).map(([k, t]) => [`声援 ${k}`, t, 1] as const),
  ];
  it('どの2匹が当たっても、勝った子から負けた子へのことばがある（56通り。同じ文は無い）', () => {
    expect(Object.keys(VERSUS).sort()).toEqual(all);
    for (const w of all) expect(Object.keys(VERSUS[w]).sort(), w).toEqual(all.filter((x) => x !== w));
    expect(new Set(lines.map((l) => l[1])).size).toBe(lines.length);
  });
  it('1行は18字まで。試合中のひと声は1行。数字と、英字は書かない', () => {
    for (const [who, t, rows] of lines) {
      const l = t.split('\n');
      expect(l.length, who).toBeLessThanOrEqual(rows);
      for (const x of l) expect([...x].length, `${who}: ${x}`).toBeLessThanOrEqual(18);
      expect(t, who).not.toMatch(/[0-9０-９A-Za-zＡ-Ｚａ-ｚ]/);
      // 名前を呼ぶなら、その相手だけ
      if (who.includes('→')) {
        const to = who.split('→')[1];
        for (const id of all) if (id !== to && t.includes(FRIENDS[id].name)) expect(`${who} ${t}`).toBe(`${who.split('→')[0]}→${to} は ${FRIENDS[id].name} の名前を呼んでいる`);
      }
    }
  });
  it('一回戦に出る子は、みな応援団長になれる。決勝より前に当たる子は、みな技を貸せる', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const r = rng(seed), c = drawCup(r);
      expect(CAPTAINS[c.first], c.first).toBeTruthy();
      expect(captainOf(c)).toBeNull();
      for (let m = nextMatch(c); m; m = nextMatch(c)) {
        if (m.round < 3) expect(LEND[m.foe], m.foe).toBeTruthy();
        settle(c, true, [ROUNDS[m.round].target, 0], r);
        expect(captainOf(c)).toBe(c.first);
      }
    }
    const lost = drawCup(rng(3));
    settle(lost, false, [0, 3], rng(3));
    expect(captainOf(lost)).toBeNull();
    for (const f of Object.values(FRIENDS)) expect(TRICK_NOTES[f.trick]).toBeTruthy();
    expect(radioWords({ round: 3, win: 'luca', lose: 'daniele', upset: true }, 0)).toContain('決勝');
  });
});

describe('借りた技', () => {
  it('借りられるのは、この大会で勝った相手の技だけ。保存しても残り、知らない名前は消える', () => {
    const r = rng(8), c = drawCup(r), first = c.first;
    c.trick = first;
    expect(lentBy(c)).toBeNull();
    settle(c, true, [3, 1], r);
    expect(lentBy(c)).toBe(first);
    expect(lentBy(save({ cup: c }).cup!)).toBe(first);
    c.trick = 'nobody';
    expect(save({ cup: c }).cup!.trick).toBeUndefined();
  });
  /** いつもまん中で蹴る。skip 回めの球だけ、見送る */
  const play = (playerSpecial: LiftOptions['playerSpecial'], skip: number[] = []) => {
    const m = new LiftMatch({ level: 'ex', seed: 4, playerSpecial, steady: true }), ev: LiftEvent[] = [];
    for (let n = 0, got = 0; n < 4000 && got < 30 && m.state !== 'over'; n++) {
      if (m.state === 'serve' && m.server === 'player') ev.push(...m.tap(m.t + 0.4));
      else if (m.state === 'rally' && m.flight!.to === 'player') {
        got++;
        ev.push(...(skip.includes(got) ? m.advance(m.arrival + 0.5) : m.tap(m.arrival)));
      } else ev.push(...m.advance(m.t + 0.05));
    }
    return { m, ev };
  };
  it('PERFECT を3回つづけたつぎに、借りた技が出る。相手の技は変わらない', () => {
    for (const k of ['header', 'rainbow', 'bullet', 'absorb', 'quick', 'float', 'tempo'] as const) {
      const { ev } = play(k), mine = ev.filter((e) => e.type === 'kick' && e.side === 'player' && e.special);
      expect(mine.length, k).toBeGreaterThan(2);
      expect(mine.every((e) => e.type === 'kick' && e.special === k), k).toBe(true);
    }
  });
  it('「救出」は、落とした球を1試合に1度だけ拾う。2度めは、点になる', () => {
    const { m, ev } = play('rescue', [6, 14]);
    const saved = ev.filter((e) => e.type === 'kick' && e.side === 'player' && e.special === 'rescue');
    expect(saved).toHaveLength(1);
    expect(m.score.rival).toBe(1);
    expect(play('spin', [6, 14]).m.score.rival).toBe(2);
  });
  it('フランクの「ちょこまかテンポ」で速くなるのは、フランクの球だけ', () => {
    const m = new LiftMatch({ level: 'ex', seed: 4, playerSpecial: 'quick', steady: true, power: { haste: [0, 0] } }), dur: Record<string, number[]> = { player: [], rival: [] };
    let on = false;
    for (let n = 0; n < 400 && dur.player.length < 3; n++) {
      if (m.state === 'serve') m.tap(m.t + 0.4);
      else if (m.flight!.to === 'player') {
        const ev = m.tap(m.arrival);
        if (on) dur.player.push(m.flight!.dur);
        if (ev.some((e) => e.type === 'kick' && e.special)) on = true;
      } else {
        m.advance(m.arrival + 0.03);
        if (on && m.flight) dur.rival.push(m.flight.dur);
      }
    }
    expect(Math.max(...dur.player)).toBeLessThan(0.7);
    expect(Math.min(...dur.rival)).toBeGreaterThan(0.77);
  });
});
