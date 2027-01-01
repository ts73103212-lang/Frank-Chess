import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameAudio } from '../../src/audio/audio';

// 対局の曲は、盤が熱くなるほど、もう1つの層が重なる。街の曲の目録は、あとから届くことがある
const song = (src: string) => ({ src, loopLength: 40, gain: 0.7 });
const stem = (src: string) => ({ ...song(src), loopLength: 64, bpm: 120 });
const MAN = { bgm: { match_calm: song('calm.mp3'), match_tense: song('tense.mp3'), cats: song('cats.mp3'), low: stem('low.mp3'), mid: stem('mid.mp3'), top: stem('top.mp3') }, jingle: {}, sfx: {} };
const TOWN = { bgm: { bari_duel: song('duel.mp3'), bari_duel_hot: song('hot.mp3') } };

/** 鳴らし始めた音源。つなぎを先に外した物（cut）は、Safari では終わりにならず、曲のデータが残る */
interface Source { buffer: null | { name: string }; to: { off: boolean }; ends: number | null; ended: boolean; cut: boolean; onended?: () => void }
let on: Map<string, { value: number; at: number }>, starts: Map<string, number>, letTown: () => void, now: number, sources: Source[];
/** 時計を進め、止める時刻の来た音源に「終わり」を知らせる */
const pass = (sec: number) => {
  now += sec;
  for (const s of sources) if (!s.ended && s.ends !== null && s.ends <= now) {
    if (s.to.off) s.cut = true;
    else (s.ended = true), s.onended?.();
  }
};
const param = () => {
  const p = { value: 0, at: 0, setTargetAtTime: (v: number, at: number) => void ((p.value = v), (p.at = at)), setValueAtTime: () => undefined, linearRampToValueAtTime: (v: number) => void (p.value = v), cancelScheduledValues: () => undefined };
  return p;
};
const node = () => ({ gain: param(), off: false, connect: (to: unknown) => to, disconnect() { this.off = true; } });
class Ctx {
  get currentTime() {
    return now;
  }
  state = 'running';
  destination = {};
  createGain = () => node();
  createDynamicsCompressor = () => ({ ...node(), threshold: param(), ratio: param(), attack: param(), release: param() });
  createBufferSource = () => {
    let gain: { value: number; at: number };
    const s = {
      buffer: null as null | { name: string }, to: { off: false }, ends: null as number | null, ended: false, cut: false,
      connect: (to: { gain: { value: number; at: number }; off: boolean }) => ((gain = to.gain), (s.to = to), to),
      disconnect: () => undefined,
      start: (at: number) => (on.set(s.buffer!.name, gain), starts.set(s.buffer!.name, at), sources.push(s)),
      stop: (at: number) => void (s.ends = at),
    };
    return s;
  };
  resume = () => Promise.resolve();
  decodeAudioData = (b: ArrayBuffer) => Promise.resolve({ name: new TextDecoder().decode(b) });
}
const settle = async () => {
  for (let i = 0; i < 20; i++) await vi.advanceTimersByTimeAsync(1);
};

describe('対局の曲', () => {
  let a: GameAudio;
  beforeEach(async () => {
    vi.useFakeTimers();
    on = new Map();
    starts = new Map();
    sources = [];
    now = 0;
    vi.stubGlobal('window', { AudioContext: Ctx, setTimeout, clearTimeout });
    const wait = new Promise<void>((r) => (letTown = r));
    vi.stubGlobal('fetch', async (u: string) => {
      if (u.endsWith('bari.json')) await wait;
      if (u.endsWith('.json')) return { json: async () => structuredClone(u.endsWith('bari.json') ? TOWN : MAN) };
      return { ok: true, arrayBuffer: async () => new TextEncoder().encode(u.split('/').pop()!).buffer };
    });
    a = new GameAudio();
    await a.init();
    a.unlock();
    await settle();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('いつもの曲は、緊張で calm から tense へ入れ替わる', async () => {
    a.matchBgm();
    await settle();
    expect([on.get('calm.mp3')!.value, on.get('tense.mp3')!.value]).toEqual([0.7, 0]);
    a.setTension(1);
    expect(on.get('calm.mp3')!.value).toBeCloseTo(0);
    expect(on.get('tense.mp3')!.value).toBeCloseTo(0.7);
  });

  it('曲が替わったら、前の曲の音源を止める。つなぎを外すのは、止まったあと（先に外すと、iPhone で曲のデータが残りつづける）', async () => {
    a.bgm('cats');
    await settle();
    const old = [...sources];
    expect(old).toHaveLength(1);
    a.matchBgm();
    await settle();
    await vi.advanceTimersByTimeAsync(5000); // 画面の時計だけが進み、音の時計は止まっている（裏へ回した）間も、外さない
    expect(old[0].to.off).toBe(false);
    pass(5);
    expect(old.map((s) => [s.ended, s.cut, s.buffer, s.to.off])).toEqual([[true, false, null, true]]);
  });

  it('_hot のある曲は、もとの曲を鳴らしたまま、緊張するほど _hot を重ねる。2つは同時に始まる', async () => {
    void a.town('bari');
    letTown();
    await settle();
    a.matchBgm('bari_duel');
    await settle();
    expect([on.get('duel.mp3')!.value, on.get('hot.mp3')!.value]).toEqual([0.7, 0]);
    expect(starts.get('duel.mp3')).toBe(starts.get('hot.mp3'));
    a.setTension(1);
    expect(on.get('duel.mp3')!.value).toBe(0.7);
    expect(on.get('hot.mp3')!.value).toBeCloseTo(0.7);
    a.matchBgm('bari_duel');
    expect(on.get('duel.mp3')!.value).toBe(0.7);
  });

  it('街の目録が遅れて届いても、届いてから鳴る', async () => {
    void a.town('bari');
    a.matchBgm('bari_duel');
    await settle();
    expect(on.size).toBe(0);
    letTown();
    await settle();
    expect([...on.keys()].sort()).toEqual(['duel.mp3', 'hot.mp3']);
  });

  it('_hot の無い曲は、1つだけ', async () => {
    a.matchBgm('cats');
    await settle();
    expect([...on.keys()]).toEqual(['cats.mp3']);
  });

  it('さいごの一局の3段は、聞こえないまま流れていて、はじめて聞かせるときに、小節の頭から始まる', async () => {
    const levels = () => ['low.mp3', 'mid.mp3', 'top.mp3'].map((n) => on.get(n)!.value), all = (v: number[]) => v.every((x) => x === v[0]);
    expect(a.stemTime).toBeNull();
    a.stems(['low', 'mid', 'top']);
    await settle();
    expect(levels()).toEqual([0, 0, 0]);
    const zero = starts.get('low.mp3')!;
    now = zero + 5.3;
    expect(a.stemTime).toBeCloseTo(5.3);
    a.depth(1);
    // 1小節は2秒。5.3秒なら、つぎは6秒から。3つとも同時に
    expect(levels()).toEqual([0.7, 0, 0]);
    expect(starts.get('low.mp3')).toBeCloseTo(zero + 6);
    expect(all([...starts.values()])).toBe(true);
    // 時計を合わせるための秒は、つづいたまま
    expect(a.stemTime).toBeCloseTo(5.3);
  });

  it('段が上がるのは、つぎの小節の頭から。下がるのは、すぐに', async () => {
    a.stems(['low', 'mid', 'top']);
    await settle();
    const zero = starts.get('low.mp3')!;
    now = zero + 4;
    a.depth(1);
    now = zero + 9.5;
    a.depth(3);
    for (const n of ['mid.mp3', 'top.mp3']) {
      expect(on.get(n)!.value).toBe(0.7);
      expect(on.get(n)!.at).toBeGreaterThan(zero + 9.8);
      expect(on.get(n)!.at).toBeLessThanOrEqual(zero + 10);
    }
    now = zero + 13.1;
    a.depth(2);
    expect([on.get('mid.mp3')!.value, on.get('top.mp3')!.value, on.get('top.mp3')!.at]).toEqual([0.7, 0, zero + 13.1]);
    a.bgm(null);
    expect(a.stemTime).toBeNull();
  });
});

it('目録を読みそこねても、つぎにタップしたときに取り直して、待たせていた曲を始める', async () => {
  vi.useFakeTimers();
  on = new Map();
  starts = new Map();
  sources = [];
  now = 0;
  let down = true, asked = 0;
  vi.stubGlobal('window', { AudioContext: Ctx, setTimeout, clearTimeout });
  vi.stubGlobal('fetch', async (u: string) => {
    if (u.endsWith('manifest.json')) asked++;
    if (down) throw new TypeError('Load failed');
    return { ok: true, json: async () => structuredClone(MAN), arrayBuffer: async () => new TextEncoder().encode(u.split('/').pop()!).buffer };
  });
  const a = new GameAudio();
  void a.init();
  a.bgm('cats');
  a.unlock();
  await vi.advanceTimersByTimeAsync(5000);
  expect([asked, on.size]).toEqual([3, 0]);
  down = false;
  a.unlock();
  await settle();
  expect([...on.keys()]).toEqual(['cats.mp3']);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
