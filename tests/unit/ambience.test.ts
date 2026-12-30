import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameAudio } from '../../src/audio/audio';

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
    const s = node({ start() { live.add(this); }, stop() {} });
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
