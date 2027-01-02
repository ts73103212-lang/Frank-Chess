import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Plugin, UserConfig } from 'vite';
import { expect, it } from 'vitest';
import { writeOffline } from '../../tools/offline/list';
import config from '../../vite.config';

const names = (mode: string): string[] => ((config as (e: { mode: string; command: 'build' }) => UserConfig)({ mode, command: 'build' }).plugins as Plugin[]).map((p) => p.name);

it('裏方（service worker）は、ふつうの組み立てだけに入る。claude.ai 用には入らない', () => {
  expect(names('production')).toContain('offline');
  expect(names('artifact')).not.toContain('offline');
});

it('一覧の版は、中身が同じなら同じで、1つでも変われば変わる。index.html の版と、裏方の版がそろう', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fc-list-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<title>x</title>');
  writeFileSync(join(dir, 'assets/a.json'), '{"a":"$&"}');
  const a = writeOffline(dir), b = writeOffline(dir);
  expect(b).toEqual(a);
  expect(Object.keys(a.files)).toEqual(['assets/a.json', 'index.html']);
  expect(readFileSync(join(dir, 'index.html'), 'utf8')).toContain(`content="${a.version}"`);
  const sw = readFileSync(join(dir, 'sw.js'), 'utf8');
  expect(sw).toContain(`'${a.version}'`);
  expect(sw).toContain(JSON.stringify(a.files));
  writeFileSync(join(dir, 'assets/a.json'), '{"a":2}');
  const c = writeOffline(dir);
  expect(c.version).not.toBe(a.version);
  expect(c.files['assets/a.json'][0]).not.toBe(a.files['assets/a.json'][0]);
  rmSync(dir, { recursive: true });
});
