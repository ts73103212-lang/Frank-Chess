/**
 * 電波が無くても遊べるようにする、裏方（service worker）。
 * 組み立てのとき、tools/offline/list.ts が、版と全ファイルの一覧をここに書きこむ。
 *
 * - ダウンロードは、しない。画面の側（src/core/offline.ts）が、中身のハッシュを名前にして置き場へ入れる
 * - 一覧の物がぜんぶ置き場にそろっているときだけ、入れる（install が通る）。とちゅうの版に切り替わることは無い
 * - 前の版で開いている画面があるうちは、待つ（ブラウザーの決まり）。遊んでいる最中に版が変わらない
 */
const VERSION = '__VERSION__';
/** 道 → [中身のハッシュ, 大きさ] */
const FILES = __FILES__;

const SCOPE = self.registration.scope;
const keyOf = (hash) => `${SCOPE}offline/${hash}`;
const open = () => caches.open('frankchess-files');
let store = null;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const have = new Set((await (await open()).keys()).map((r) => r.url));
    if (Object.values(FILES).some(([hash]) => !have.has(keyOf(hash)))) throw new Error('まだ、ぜんぶそろっていません');
  })());
});

/** 新しい版に切り替わった。もう使わない物を片づける */
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const c = await open(), need = new Set(Object.values(FILES).map(([hash]) => keyOf(hash)));
    for (const r of await c.keys()) if (!need.has(r.url)) await c.delete(r);
  })());
});

self.addEventListener('fetch', (e) => {
  const r = e.request, url = new URL(r.url);
  if (r.method !== 'GET' || !url.href.startsWith(SCOPE)) return;
  const path = decodeURIComponent(url.pathname.slice(new URL(SCOPE).pathname.length)) || 'index.html';
  // ?v= は、置き場を通さずにサーバーへ聞くしるし
  if (url.searchParams.has('v')) {
    if (path === 'offline.json') e.respondWith(fetch(r).catch(() => new Response(null, { status: 204 })));
    return;
  }
  if (path === 'offline.json') return e.respondWith(new Response(JSON.stringify({ version: VERSION, files: FILES }), { headers: { 'content-type': 'application/json' } }));
  if (!Object.prototype.hasOwnProperty.call(FILES, path)) return;
  e.respondWith((async () => {
    const hit = await (await (store ??= open())).match(keyOf(FILES[path][0]));
    // 入れ直すのは、置き場での名前を、もとの住所だと取りちがえさせないため
    return hit ? new Response(hit.body, { headers: hit.headers }) : fetch(r);
  })());
});

self.addEventListener('message', (e) => {
  const { type, version } = e.data ?? {}, reply = (x) => e.ports[0]?.postMessage(x);
  if (type === 'version') reply(VERSION);
  // はじめて入れたとき。開いている画面が同じ版なら、そのまま受け持つ
  if (type === 'claim') e.waitUntil((async () => {
    const same = version === VERSION;
    if (same) await self.clients.claim();
    reply(same);
  })());
  // 題名画面で「切り替える」を押したとき。ほかにも開いている画面があれば、しない
  if (type === 'switch') e.waitUntil((async () => {
    const wins = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((c) => c.url.startsWith(SCOPE));
    reply(wins.length < 2);
    if (wins.length < 2) await self.skipWaiting();
  })());
});
