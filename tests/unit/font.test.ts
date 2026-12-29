import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../..');
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith('.ts') ? [join(d, e.name)] : []));
/** 注釈を除いた、画面に出うる文字 */
const visible = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');

describe('抜き出した書体', () => {
  it('台詞や表示に使う文字が、すべて入っている（足りなければ tools/fonts/build.py を実行）', () => {
    const have = new Set(readFileSync(join(ROOT, 'tools/fonts/chars.txt'), 'utf8'));
    const text = ['src', 'viewer'].flatMap((d) => files(join(ROOT, d))).map((f) => visible(readFileSync(f, 'utf8'))).join('') + ['index.html', 'viewer/index.html'].map((f) => readFileSync(join(ROOT, f), 'utf8')).join('');
    const miss = [...new Set(text)].filter((c) => c.charCodeAt(0) > 0x7f && !/[\u0300-\u036f\u200b]/.test(c) && !have.has(c));
    expect(miss.join('')).toBe('');
  });
});
