import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameAudio } from '../../src/audio/audio';
import { CITY } from '../../src/cities';
import { murmurs } from '../../src/world/toys';

// 街が広がって環境音が増えた。ぜんぶを展開したまま持つと30MBを超えるので、聞こえる所の分だけにする
const MAN = {
  bgm: {},
  jingle: {},
  sfx: {
    ui_tap: { src: ['ui.mp3'], gain: 1 },
    amb_river: { src: ['river.mp3'], gain: 0.2, loop: true, loopLength: 11 },
    fire: { src: ['fire.mp3'], gain: 0.2, loop: true, loopLength: 5 },
  },
};
let decoded: string[], live: Set<object>, broken: boolean, asked = 0;
const param = () => ({ value: 0, setTargetAtTime(v: number) { this.value = v; }, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
const node = (x: object = {}) => ({ connect: (to: unknown) => to, disconnect() { live.delete(this); }, gain: param(), ...x });
class Ctx {
  currentTime = 0;
  state = 'running';
  destination = {};
  createGain = () => node();
  createDynamicsCompressor = () => node({ threshold: param(), ratio: param(), attack: param(), release: param() });
  createBufferSource = () => {
    const s = node({ start() { live.add(this); }, stop() { live.delete(this); } });
    return s;
  };
  resume = () => Promise.resolve();
  suspend = () => Promise.resolve();
  decodeAudioData = (b: ArrayBuffer) => {
    decoded.push(new TextDecoder().decode(b));
    return Promise.resolve({ duration: 1 });
  };
}
const settle = async () => {
  for (let i = 0; i < 12; i++) await vi.advanceTimersByTimeAsync(1);
};

describe('環境音', () => {
  let a: GameAudio;
  beforeEach(async () => {
    vi.useFakeTimers();
    decoded = [];
    live = new Set();
    broken = false;
    vi.stubGlobal('window', { AudioContext: Ctx, setTimeout, clearTimeout });
    vi.stubGlobal('fetch', async (u: string) => {
      if (u.endsWith('.json')) return { json: async () => MAN };
      asked++;
      return broken ? { ok: false, status: 500 } : { ok: true, arrayBuffer: async () => new TextEncoder().encode(u.split('/').pop()!).buffer };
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
  const frames = async (name: string, level: number, n = 5) => {
    for (let i = 0; i < n; i++) {
      a.ambience(name, level);
      await settle();
    }
  };

  it('はじめに展開するのは、短い効果音だけ', () => expect(decoded).toEqual(['ui.mp3']));

  it('聞こえる所へ来たら展開して鳴らし、何こま呼んでも1回だけ', async () => {
    await frames('amb_river', 0.5);
    expect(decoded.filter((x) => x === 'river.mp3')).toHaveLength(1);
    expect(live.size).toBeGreaterThan(0);
    expect(decoded).not.toContain('fire.mp3');
  });

  it('1回しか呼ばれなくても、展開がすんだら鳴る（題名の小鳥）', async () => {
    a.ambience('amb_river', 0.7);
    await settle();
    expect(live.size).toBeGreaterThan(0);
  });

  it('境目を行き来しても展開し直さず、離れてしばらくしたら手放す。もどれば、また鳴る', async () => {
    await frames('amb_river', 0.5);
    await frames('amb_river', 0);
    await frames('amb_river', 0.3);
    expect(decoded.filter((x) => x === 'river.mp3')).toHaveLength(1);
    const track = () => (a as unknown as { ambient: Map<string, { track: unknown }> }).ambient.get('amb_river')!.track;
    expect(track()).not.toBeNull();
    a.ambience('amb_river', 0);
    await vi.advanceTimersByTimeAsync(3500);
    expect(track()).toBeNull();
    expect(live.size).toBe(0);
    await frames('amb_river', 0.4);
    expect(track()).not.toBeNull();
    expect(decoded.filter((x) => x === 'river.mp3')).toHaveLength(2);
  });

  it('展開している間に離れたら、鳴らさない', async () => {
    a.ambience('fire', 0.6);
    a.ambience('fire', 0);
    await settle();
    expect(live.size).toBe(0);
  });

  it('読めなくても、毎こま取りに行かない', async () => {
    broken = true;
    asked = 0;
    await frames('fire', 0.6, 40);
    expect(asked).toBe(1);
  });
});

describe('街に置いた音', () => {
  const at = (x: number, light = 'day') => murmurs([{ name: 'amb_river', level: 0.5, at: [0, 0], near: 2, far: 10, light: 'day' }, { name: 'amb_river', level: 0.4, at: [50, 0], near: 2, far: 10, light: 'day' }, { name: 'fire', level: 0.3, light: 'night' }], light, x, 0, 0);

  it('同じ名前の音が何か所にあっても、頼むのは名前ごとに1つ、いちばん大きい音で', () => {
    // 近いほうを鳴らした直後に、遠いほうの分で止めていたので、音のファイルを毎こま開き直し、しかも鳴らなかった
    expect([...at(0)]).toEqual([['fire', 0], ['amb_river', 0.5]]);
    expect(at(50).get('amb_river')).toBe(0.4);
    expect(at(25).get('amb_river')).toBe(0);
    expect(at(25, 'night').get('fire')).toBe(0.3);
  });
  it.each([...CITY.values()].filter((c) => c.life?.sounds).map((c) => [c.id, c] as const))('%s: 音を置いた所に立てば、その音が鳴る', (_, c) => {
    for (const s of c.life!.sounds!) expect(murmurs(c.life!.sounds, s.light ?? 'day', ...(s.at ?? ([0, 0] as const)), 0).get(s.name), s.name).toBeGreaterThanOrEqual(s.level);
  });
});

it('くり返す音を、1回だけの鳴らし方（sfx）で頼んでいない。だまって鳴らないので、気づけない', () => {
  const audio = 'public/assets/audio', lists = readdirSync(audio).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(`${audio}/${f}`, 'utf8')).sfx as Record<string, { loop?: boolean }>);
  const loops = new Set(lists.flatMap((l) => Object.keys(l).filter((n) => l[n].loop)));
  expect(loops).toContain('fire');
  const bad = (readdirSync('src', { recursive: true }) as string[]).filter((f) => f.endsWith('.ts')).flatMap((f) => [...readFileSync(`src/${f}`, 'utf8').matchAll(/\bsfx\(\s*'(\w+)'/g)].filter((m) => loops.has(m[1])).map((m) => `${f}: ${m[1]}`));
  expect(bad).toEqual([]);
});
