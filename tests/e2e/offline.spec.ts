import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { type BrowserContext, chromium, type Page, test as base } from '@playwright/test';
import { type FileList, writeOffline } from '../../tools/offline/list';
import { booted, expect, moves, myTurn, play, savedGame, seed, test as plain, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

// 電波を切るときは、サーバーを本当に止める。閉じて開き直すときは、ブラウザーごと閉じる

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };

class Host {
  /** 送った道（? から後ろも） */
  log: string[] = [];
  /** あと何個送ったら、電波が切れるか */
  left = Infinity;
  private server: Server | null = null;
  private sockets = new Set<Socket>();
  port = 0;
  constructor(readonly dir: string) {}
  async up(): Promise<void> {
    this.left = Infinity;
    this.server = createServer((q, a) => {
      if (this.left-- <= 0) return void q.socket.destroy();
      const url = new URL(q.url!, 'http://x'), path = decodeURIComponent(url.pathname.replace(/^\/game\//, '')) || 'index.html';
      this.log.push(path + url.search);
      try {
        const b = readFileSync(join(this.dir, path));
        a.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }).end(b);
      } catch {
        a.writeHead(404).end();
      }
    });
    this.server.on('connection', (s) => (this.sockets.add(s), s.on('close', () => this.sockets.delete(s))));
    await new Promise<void>((f) => this.server!.listen(this.port, '127.0.0.1', f));
    this.port = (this.server.address() as AddressInfo).port;
  }
  async down(): Promise<void> {
    const s = this.server;
    this.server = null;
    for (const x of this.sockets) x.destroy();
    if (s) await new Promise((f) => s.close(f));
  }
}

interface Phone {
  host: Host;
  /** 画面のエラーと、読めなかったファイル */
  bad: string[];
  open(query?: string): Promise<Page>;
  close(): Promise<void>;
}
const test = base.extend<{ phone: Phone }>({
  phone: async ({ launchOptions, viewport }, use) => {
    const root = mkdtempSync(join(tmpdir(), 'fc-offline-')), dir = join(root, 'game'), bad: string[] = [];
    cpSync('.e2e/game', dir, { recursive: true });
    const host = new Host(dir);
    await host.up();
    let ctx: BrowserContext | null = null;
    const close = async () => (await ctx?.close(), void (ctx = null));
    await use({
      host, bad, close,
      open: async (query = '') => {
        ctx ??= await chromium.launchPersistentContext(join(root, 'browser'), { ...launchOptions, viewport, hasTouch: true, isMobile: true, locale: 'ja-JP' });
        const p = ctx.pages()[0] ?? (await ctx.newPage());
        p.on('pageerror', (e) => bad.push(`例外: ${e.message}`));
        p.on('console', (m) => m.type() === 'error' && bad.push(`記録: ${m.text()} ${m.location().url}`));
        p.on('requestfailed', (r) => bad.push(`読めない: ${r.url()}`));
        await p.goto(`http://localhost:${host.port}/game/?debug${query}`);
        await booted(p);
        return p;
      },
    });
    await close();
    await host.down();
    rmSync(root, { recursive: true, force: true });
  },
});

const READY = 'ぜんぶ入りました';
const sheetText = (p: Page): Promise<string> => p.evaluate(() => (document.querySelector('.sheet')?.textContent ?? '').replace(/\u200b/g, ''));
async function openFly(p: Page): Promise<void> {
  await p.waitForTimeout(400);
  await p.locator('#fly').tap();
  await p.locator('#fly-go').waitFor();
  await p.waitForTimeout(400);
}
async function saveAll(p: Page): Promise<void> {
  await openFly(p);
  await p.locator('#fly-go').tap();
  await expect.poll(() => sheetText(p), { timeout: 90_000 }).toContain(READY);
}
/** 一覧の全部を、ゲームと同じ読み方で読んで、中身のハッシュまで確かめる。だめだった物を返す */
const unreadable = (p: Page): Promise<string[]> => p.evaluate(async () => {
  const { files } = (await (await fetch('./offline.json')).json()) as { files: Record<string, [string, number]> }, out: string[] = [];
  const todo = Object.entries(files);
  await Promise.all(Array.from({ length: 16 }, async () => {
    for (let f = todo.pop(); f; f = todo.pop()) {
      const [path, [hash]] = f, b = await fetch(`./${path}`).then((r) => r.arrayBuffer()).catch(() => null);
      const sum = b && [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('');
      if (!sum?.startsWith(hash)) out.push(path);
    }
  }));
  return Object.keys(files).length > 500 ? out : ['一覧が短い'];
});
const listOf = (dir: string): { version: string; files: FileList } => JSON.parse(readFileSync(join(dir, 'offline.json'), 'utf8'));
const fetched = (log: string[]): string[] => log.filter((x) => /\?v=/.test(x) && !/^(offline\.json|sw\.js)/.test(x)).map((x) => x.split('?')[0]).sort();
/** 場面をえらぶ（確認用） */
async function jump(p: Page, id: string): Promise<void> {
  await p.waitForTimeout(400);
  await p.locator('#check').tap();
  await p.waitForTimeout(400);
  await p.locator(`.lesson[data-id="${id}"]`).tap();
}

test('飛行機 › 押すまでは何も保存しない。保存して、電波を切り、閉じて開き直しても、ぜんぶの街・対局・リフティング・曲・大会が動く', async ({ phone }) => {
  test.setTimeout(600_000);
  const { host, bad } = phone;
  let p = await phone.open();
  await p.waitForTimeout(2500);
  expect(host.log.filter((x) => /^(sw\.js|offline\.json)/.test(x))).toEqual([]);
  expect(host.log.length).toBeLessThan(200);
  await openFly(p);
  const all = listOf(host.dir), total = Math.round(Object.values(all.files).reduce((n, f) => n + f[1], 0) / 1e6);
  expect(await sheetText(p)).toContain(`約${total}MB`);
  await p.locator('#fly-go').tap();
  await expect(p.locator('#fly-count')).toContainText(/\d+ \/ \d+ MB（\d+%）/);
  await expect.poll(() => sheetText(p), { timeout: 90_000 }).toContain(`${READY}。機内モードでも遊べます`);
  // 閉じずに、そのまま電波が切れても、まだ読んでいない物が読める
  await host.down();
  expect(await unreadable(p)).toEqual([]);
  await seed(p, { started: true, exp: 'rules', step: 'done', goals: 7, flags: { ticket: 1, lifted: 1 }, last: 'free', free: savedGame('e2e4 e7e5', {}, { mode: 'free' }) });
  await phone.close();

  p = await phone.open();
  expect(await p.evaluate(() => [navigator.serviceWorker.controller !== null, fc.save.data.goals])).toEqual([true, 7]);
  await openFly(p);
  expect(await sheetText(p)).toContain(READY);
  await p.locator('#fly-go').tap();
  await p.waitForTimeout(400);
  // 対局: 相手（worker）も考えて指す
  await p.locator('#continue').tap();
  await myTurn(p, 2);
  await play(p, 'g1', 'f3');
  await myTurn(p, 4, 60_000);
  expect((await moves(p)).split(' ')).toHaveLength(4);
  expect(await p.evaluate(() => fc.audio.tracks.length)).toBeGreaterThan(0);

  // 手帳の地図から、ぜんぶの街へ
  await p.goto(`http://localhost:${host.port}/game/?debug&check`);
  await booted(p);
  await jump(p, 'summer');
  await walking(p);
  for (const [name, city] of [['バーリ', 'bari'], ['ナポリ', 'napoli'], ['フィレンツェ', 'firenze'], ['ボローニャ', 'bologna'], ['ヴェネツィア', 'venezia'], ['トリノ', 'torino'], ['ミラノ', 'milano'], ['ローマ', 'roma']]) {
    await p.waitForTimeout(500);
    await p.getByLabel('旅の手帳').tap();
    await p.waitForTimeout(400);
    await p.getByLabel(`${name}へ行く`).tap();
    await p.waitForFunction((c) => fc.stage.world.city === c && fc.save.data.city === c, city, { timeout: 60_000 });
    await walking(p);
    await expect.poll(() => p.evaluate(() => fc.audio.tracks.length), { message: `${name}の曲` }).toBeGreaterThan(0);
  }

  // 大会の決勝と、リフティング
  await p.goto(`http://localhost:${host.port}/game/?debug&check`);
  await booted(p);
  await jump(p, 'cup-match');
  for (const id of ['#cup-go', '#cup-pick']) {
    await p.locator(id).waitFor({ timeout: 40_000 });
    await p.waitForTimeout(500);
    await p.locator(id === '#cup-go' ? id : '.cu-trick').last().tap();
  }
  await p.waitForFunction(() => fc.mode?.name === 'lift' && !fc.mode.behind && !document.querySelector('.veil.on, .cu'), null, { timeout: 90_000 });
  await expect.poll(() => p.evaluate(() => fc.audio.tracks.length)).toBeGreaterThan(0);
  await p.evaluate(() => { Object.assign(fc.mode.match.score, { player: 5, rival: 3 }); fc.mode.finish(true, 9); });
  await p.locator('#crown').waitFor({ timeout: 30_000 });
  expect(bad, '電波の無い間の、エラーと読めなかったファイル').toEqual([]);
});

test('飛行機 › とちゅうで切れた保存は、閉じて開き直しても、続きから。入った物は取り直さない', async ({ phone }) => {
  test.setTimeout(240_000);
  const { host } = phone;
  let p = await phone.open();
  await p.waitForTimeout(2500);
  await openFly(p);
  host.left = 150;
  await p.locator('#fly-go').tap();
  await expect.poll(() => sheetText(p), { timeout: 60_000 }).toContain('とちゅうで止まりました');
  // そろっていないうちは、裏方を入れない
  expect(await p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
  const kept = await p.evaluate(async () => (await (await caches.open('frankchess-files')).keys()).map((r) => r.url.split('/').pop()!));
  expect(kept.length).toBeGreaterThan(100);
  await phone.close();

  host.left = Infinity;
  p = await phone.open();
  await p.waitForTimeout(2500);
  await openFly(p);
  await expect(p.locator('#fly-go')).toContainText('つづきから保存する');
  expect(Number(await p.locator('.fly-bar').getAttribute('aria-valuenow'))).toBeGreaterThan(10);
  host.log = [];
  await p.locator('#fly-go').tap();
  await expect.poll(() => sheetText(p), { timeout: 90_000 }).toContain(READY);
  const { files } = listOf(host.dir);
  expect(host.log.map((x) => x.split('?')[0]).filter((x) => files[x] && kept.includes(files[x][0]))).toEqual([]);
  await host.down();
  await phone.close();
  expect(await unreadable(await phone.open())).toEqual([]);
});

test('飛行機 › 新しい版は、変わった物だけを取り、そろって「切り替える」を押すまで前の版のまま。記録は消えない', async ({ phone }) => {
  test.setTimeout(480_000);
  const { host, bad } = phone, one = listOf(host.dir);
  /** 中身を変えた版を出す */
  const publish = (mark: string) => {
    for (const f of ['manifest.webmanifest', 'assets/fonts/OFL.txt']) writeFileSync(join(host.dir, f), readFileSync(join(host.dir, f), 'utf8') + mark);
    return writeOffline(host.dir);
  };
  const now = (p: Page) => p.evaluate(async () => [(await (await fetch('./offline.json')).json()).version, document.querySelector<HTMLMetaElement>('meta[name=offline]')!.content, (await (await fetch('./assets/fonts/OFL.txt')).text()).match(/\d+$/)?.[0] ?? '']);
  const CHANGED = ['assets/fonts/OFL.txt', 'index.html', 'manifest.webmanifest'];
  let p = await phone.open();
  await saveAll(p);
  await seed(p, { started: true, exp: 'rules', step: 'after', goals: 7, flags: { ticket: 1 } });
  const two = publish('2');
  expect(two.version).not.toBe(one.version);

  // 電波のとちゅうで切れても、前の版のまま遊べる
  await p.reload();
  await booted(p);
  await expect(p.locator('#fly')).toContainText('新しい版があります', { timeout: 15_000 });
  expect(await now(p)).toEqual([one.version, one.version, '']);
  await openFly(p);
  expect(await sheetText(p)).toContain('新しい版があります（約1MB）');
  host.left = 2; // 一覧と、1つめのファイルまで
  await p.locator('#fly-go').tap();
  await expect.poll(() => sheetText(p), { timeout: 60_000 }).toContain('とちゅうで止まりました');
  await host.down();
  await phone.close();
  bad.length = 0;
  p = await phone.open();
  expect(await now(p)).toEqual([one.version, one.version, '']);
  expect(await unreadable(p)).toEqual([]);
  expect(bad).toEqual([]);

  // つづきを取る。そろっても、押すまでは前の版
  await host.up();
  host.log = [];
  await openFly(p);
  await expect(p.locator('#fly-go')).toContainText('つづきから保存する', { timeout: 15_000 });
  await p.locator('#fly-go').tap();
  await expect.poll(() => sheetText(p), { timeout: 60_000 }).toContain('新しい版がそろいました');
  const got = fetched(host.log);
  expect(got.length).toBeLessThan(CHANGED.length);
  expect(CHANGED).toEqual(expect.arrayContaining(got));
  expect(await now(p)).toEqual([one.version, one.version, '']);
  await p.locator('#fly-go').tap();
  await p.waitForFunction((v) => document.querySelector<HTMLMetaElement>('meta[name=offline]')?.content === v, two.version, { timeout: 30_000 });
  await booted(p);
  expect(await now(p)).toEqual([two.version, two.version, '2']);
  expect(await p.evaluate(() => [fc.save.data.goals, fc.save.data.step])).toEqual([7, 'after']);
  // 前の版の物は、片づいている
  const left = () => p.evaluate(async () => (await (await caches.open('frankchess-files')).keys()).map((r) => r.url.split('/').pop()!).sort());
  const hashes = (l: { files: FileList }) => [...new Set(Object.values(l.files).map((f) => f[0]))].sort();
  expect(await left()).toEqual(hashes(two));

  // 「切り替える」を押さずに閉じても、次に開いたときに切り替わる。遊んでいる間は、前の版のまま
  const three = publish('3');
  await p.reload();
  await booted(p);
  await expect(p.locator('#fly')).toContainText('新しい版があります', { timeout: 15_000 });
  host.log = [];
  await openFly(p);
  await p.locator('#fly-go').tap();
  await expect.poll(() => sheetText(p), { timeout: 60_000 }).toContain('新しい版がそろいました');
  expect(fetched(host.log)).toEqual(CHANGED);
  await p.locator('.sheet').getByRole('button', { name: '閉じる' }).tap();
  await p.waitForTimeout(400);
  await p.locator('#continue').tap();
  await walking(p);
  expect(await now(p)).toEqual([two.version, two.version, '2']);
  expect(await unreadable(p)).toEqual([]);
  await host.down();
  await phone.close();
  p = await phone.open();
  expect(await now(p)).toEqual([three.version, three.version, '23']);
  expect(await unreadable(p)).toEqual([]);
  expect(await left()).toEqual(hashes(three));
  expect(await p.evaluate(() => [fc.save.data.goals, fc.save.data.step])).toEqual([7, 'after']);
});

test('飛行機 › ほかにも開いている画面があれば、切り替えない。Wi-Fi のログイン画面が返ってきても、入れない', async ({ phone }) => {
  test.setTimeout(240_000);
  const { host } = phone, one = listOf(host.dir), file = join(host.dir, 'assets/fonts/OFL.txt'), real = readFileSync(file, 'utf8');
  const p = await phone.open();
  await p.waitForTimeout(2500);
  writeFileSync(file, '<html>ログインしてください</html>');
  await openFly(p);
  await p.locator('#fly-go').tap();
  await expect.poll(() => sheetText(p), { timeout: 90_000 }).toContain('とちゅうで止まりました');
  expect(await p.evaluate((h) => caches.open('frankchess-files').then((c) => c.match(`./offline/${h}`)).then((r) => !!r), one.files['assets/fonts/OFL.txt'][0])).toBe(false);
  writeFileSync(file, real);
  await p.locator('#fly-go').tap();
  await expect.poll(() => sheetText(p), { timeout: 90_000 }).toContain(READY);

  writeFileSync(file, `${real}2`);
  writeOffline(host.dir);
  await p.reload();
  await booted(p);
  await expect(p.locator('#fly')).toContainText('新しい版があります', { timeout: 15_000 });
  await openFly(p);
  await p.locator('#fly-go').tap();
  await expect.poll(() => sheetText(p), { timeout: 60_000 }).toContain('新しい版がそろいました');
  const q = await p.context().newPage();
  await q.goto(`http://localhost:${host.port}/game/icons/icon-192.png`);
  await p.bringToFront();
  await p.locator('#fly-go').tap();
  await expect.poll(() => sheetText(p)).toContain('ほかにも、このゲームを開いている画面があります');
  expect(await p.evaluate(() => document.querySelector<HTMLMetaElement>('meta[name=offline]')!.content)).toBe(one.version);
});

test('飛行機 › 端末の空きが足りなければ、始めずに知らせる。保存中は「とめる」で止まり、続きから始められる', async ({ phone }) => {
  const p = await phone.open();
  await p.evaluate(() => (navigator.storage.estimate = () => Promise.resolve({ quota: 50e6, usage: 10e6 })));
  await openFly(p);
  await p.locator('#fly-go').tap();
  await expect.poll(() => sheetText(p)).toContain('端末の空きが足りません');
  await p.evaluate(() => (navigator.storage.estimate = () => Promise.resolve({ quota: 5e9, usage: 0 })));
  await p.locator('#fly-go').tap();
  await expect(p.locator('#fly-go')).toContainText('とめる');
  await p.waitForFunction(() => Number(document.querySelector('.fly-bar')?.getAttribute('aria-valuenow')) > 8, null, { polling: 20 });
  await p.evaluate(() => document.querySelector<HTMLElement>('#fly-go')!.click());
  await expect(p.locator('#fly-go')).toContainText('つづきから保存する');
});

plain('飛行機 › iPhone のブラウザーでは、アイコンを置いてから保存する順に案内する。アイコンから開けば、すぐ保存の画面', async ({ game: p, context }) => {
  await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1 } });
  for (const icon of [false, true]) {
    const q = await context.newPage();
    await q.setViewportSize({ width: 375, height: 593 });
    await q.addInitScript((v) => Object.defineProperty(navigator, 'standalone', { get: () => v }), icon);
    await q.goto('./index.html?debug');
    await booted(q);
    await q.waitForTimeout(700);
    await expect(q.locator('#to-home')).toHaveCount(icon ? 0 : 1);
    for (const b of await q.locator('.title-menu button').all()) {
      const r = (await b.boundingBox())!;
      expect(r.x >= 0 && r.x + r.width <= 375 && r.y + r.height <= 593).toBe(true);
    }
    await q.locator('#fly').tap();
    await q.waitForTimeout(400);
    if (icon) await expect(q.locator('#fly-go')).toContainText('保存を始める');
    else {
      await expect(q.locator('.home-steps li')).toHaveCount(5);
      expect(await sheetText(q)).toContain('「書き出す」で、いまの記録をコピーする');
      await q.locator('#fly-here').tap();
      await expect(q.locator('#fly-go')).toContainText('保存を始める');
    }
    await q.close();
  }
});
