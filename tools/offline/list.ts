import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';

/** 道 → [中身のハッシュ, 大きさ] */
export type FileList = Record<string, [string, number]>;

/** ここが書き出す物と、遊びに使わない物 */
const SKIP = new Set(['sw.js', 'offline.json', '.nojekyll', '.DS_Store']);
const META = /\s*<meta name="offline"[^>]*>/;

function scan(dir: string): FileList {
  const out: FileList = {};
  const all = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !SKIP.has(f.name)).map((f) => relative(dir, join(f.parentPath, f.name)).split(sep).join('/'));
  for (const p of all.sort()) {
    const b = readFileSync(join(dir, p));
    out[p] = [createHash('sha256').update(b).digest('hex').slice(0, 24), b.length];
  }
  return out;
}

/** 組み立て終わったフォルダーに、全ファイルの一覧（offline.json）と、裏方（sw.js）を書く。index.html には、版と大きさを入れる */
export function writeOffline(dir: string): { version: string; files: FileList } {
  const page = join(dir, 'index.html'), html = readFileSync(page, 'utf8').replace(META, '');
  writeFileSync(page, html);
  const sw = readFileSync(resolve(import.meta.dirname, 'sw.js'), 'utf8'), before = scan(dir);
  const version = createHash('sha256').update(sw + JSON.stringify(before)).digest('hex').slice(0, 12), bytes = Object.values(before).reduce((n, f) => n + f[1], 0);
  writeFileSync(page, html.replace('</title>', `</title>\n    <meta name="offline" content="${version}" data-bytes="${bytes}" />`));
  const files = scan(dir);
  writeFileSync(join(dir, 'offline.json'), JSON.stringify({ version, files }));
  writeFileSync(join(dir, 'sw.js'), sw.replace('__VERSION__', () => version).replace('__FILES__', () => JSON.stringify(files)));
  return { version, files };
}

/** ふつうの組み立てだけに入れる（claude.ai の枠の中では、service worker を使えない） */
export const offline = (): Plugin => {
  let dir = '';
  return {
    name: 'offline',
    apply: 'build',
    configResolved(c) {
      dir = resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      writeOffline(dir);
    },
  };
};
