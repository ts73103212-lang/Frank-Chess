// Node で src/**/*.ts をそのまま動かすための読み込み補助。
// Vite は拡張子なしの import を解決するが Node はしないので、相対パスに .ts を補う。
// 使い方: node --import ./tools/chess/ts-hooks.mjs tools/chess/bench.mjs
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:') && !/\.[cm]?[jt]s$/.test(specifier)) {
      const url = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(url))) return next(url.href, context);
    }
    return next(specifier, context);
  },
});
