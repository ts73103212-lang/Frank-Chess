import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssetScope } from '../../../src/core/assets';

/** 三角形1つもない、いちばん小さな glb */
const glb = (): ArrayBuffer => {
  const json = new TextEncoder().encode(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }] }).padEnd(64, ' ')), b = new ArrayBuffer(20 + 64), v = new DataView(b);
  [0x46546c67, 2, 84, 64, 0x4e4f534a].forEach((x, i) => v.setUint32(i * 4, x, true));
  new Uint8Array(b, 20).set(json);
  return b;
};

describe('資源の入れ物', () => {
  afterEach(() => (vi.unstubAllGlobals(), vi.useRealTimers()));

  it('読めなかった物は、覚えておかない。電波が戻れば、もう一度読める', async () => {
    vi.useFakeTimers();
    let online = false, asked = 0;
    vi.stubGlobal('fetch', async () => {
      asked++;
      if (!online) throw new Error('圏外');
      return new Response(glb());
    });
    const s = new AssetScope('試し'), first = s.model('models/x.glb').then(() => '読めた', () => '読めない');
    await vi.runAllTimersAsync();
    expect([await first, asked]).toEqual(['読めない', 3]);
    online = true;
    await expect(s.model('models/x.glb')).resolves.toHaveProperty('scene');
    // 読めた物は、二度は取りに行かない
    await s.model('models/x.glb');
    expect(asked).toBe(4);
  });
});
