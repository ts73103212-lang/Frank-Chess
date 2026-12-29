import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { glbToJson, jsonToGlb } from '../../../src/core/gltfjson';

const dir = new URL('../../../public/assets/models/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.glb'));

/** GLB を JSON の部分とデータの部分に分ける */
function parts(b: Uint8Array): { json: unknown; bin: Uint8Array } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = v.getUint32(12, true);
  expect([v.getUint32(0, true), v.getUint32(4, true), v.getUint32(8, true)]).toEqual([0x46546c67, 2, b.byteLength]);
  return { json: JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + n))), bin: b.subarray(28 + n, 28 + n + v.getUint32(20 + n, true)) };
}

describe('3Dモデルを JSON に埋め込んだ glTF に変え、元に戻す', () => {
  it('調べるモデルがある', () => expect(files.length).toBeGreaterThanOrEqual(5));

  it.each(files)('%s: 文字にして配っても、中身が1バイトも変わらない', (f) => {
    const src = new Uint8Array(readFileSync(new URL(f, dir)));
    const text = JSON.stringify(glbToJson(src));
    const back = new Uint8Array(jsonToGlb(JSON.parse(text)));
    const a = parts(src), b = parts(back);
    expect(b.json).toEqual(a.json);
    expect(Buffer.compare(Buffer.from(b.bin), Buffer.from(a.bin))).toBe(0);
    expect(back.byteLength % 4).toBe(0);
  });

  it('埋め込んだ形も標準の glTF 2.0 で、ほかの道具で開ける', () => {
    const g = glbToJson(new Uint8Array(readFileSync(new URL('pieces.glb', dir)))) as { asset: { version: string }; buffers: { uri: string; byteLength: number }[] };
    expect(g.asset.version).toBe('2.0');
    expect(g.buffers).toHaveLength(1);
    const bytes = Buffer.from(g.buffers[0].uri.replace(/^data:application\/octet-stream;base64,/, ''), 'base64');
    expect(bytes.length).toBeGreaterThanOrEqual(g.buffers[0].byteLength);
  });

  it('GLB でないものは、はっきり断る', () => {
    expect(() => glbToJson(new Uint8Array(40))).toThrow('GLB');
    expect(() => jsonToGlb({ asset: { version: '2.0' }, buffers: [{ byteLength: 4, uri: 'model.bin' }] })).toThrow('埋め込まれていない');
  });
});
