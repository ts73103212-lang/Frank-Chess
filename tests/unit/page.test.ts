import { readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

/** 組み立てたときに足される数: index.html・本体・見た目・うしろで動く2つ */
const BUILT = 5;

it('遊べるページに載せられる数（1つの版に512個まで）に、収まっている', () => {
  // アイコンと、ホーム画面のための書類は、ページには載せない（vite.config.ts の noHomeScreen）
  const n = (readdirSync('public', { recursive: true, withFileTypes: true })).filter((f) => f.isFile() && !f.parentPath.endsWith('icons') && f.name !== 'manifest.webmanifest').length;
  expect(n + BUILT).toBeLessThanOrEqual(512);
});
