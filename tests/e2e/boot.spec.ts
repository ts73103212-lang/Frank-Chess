import { test as base } from '@playwright/test';
import { booted, expect, test, URL } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

base('起動: 題名画面に要らない音や表情の絵は、庭と犬を受け取り終えてから読む', async ({ page: p }) => {
  const log: string[] = [], name = (u: string) => u.replace(/.*\/game\//, '').split('?')[0];
  p.on('request', (r) => log.push(`読む ${name(r.url())}`));
  p.on('requestfinished', (r) => log.push(`済み ${name(r.url())}`));
  await p.goto(URL);
  await booted(p);
  await p.waitForTimeout(2500);
  const later = log.findIndex((x) => /^読む .*(\.mp3|portraits\/.*)$/.test(x));
  expect(later).toBeGreaterThan(0);
  for (const need of ['models/frank.glb', 'models/daniele.glb', 'models/rome_garden.glb', 'textures/rome_floor.jpg', 'textures/pano_garden_far.jpg']) {
    const at = log.findIndex((x) => x === `済み assets/${need}`);
    expect(at, need).toBeGreaterThan(-1);
    expect(at, need).toBeLessThan(later);
  }
  // 題名を出した後には、ちゃんと取り寄せている
  expect(log.filter((x) => /^済み .*\.mp3$/.test(x)).length).toBeGreaterThan(10);
  expect(log.some((x) => x.startsWith('済み assets/portraits/daniele_'))).toBe(true);
});

test('起動: 音の一覧より先に最初のタップが来ても、後から曲と効果音が鳴る', async ({ page, game: p }) => {
  // 一覧は、最初のタップがすむまで止めておく。秒数で待つと、混んだ機械では先に届いてしまう
  let release = () => {};
  const tapped = new Promise<void>((f) => (release = f));
  await page.route('**/audio/manifest.json', async (r) => {
    await tapped;
    await r.continue();
  });
  await p.reload();
  await booted(p);
  await p.touchscreen.tap(195, 300);
  expect(await p.evaluate(() => [!!fc.audio.man, fc.audio.sfxBuf.size])).toEqual([false, 0]);
  release();
  await p.waitForFunction(() => fc.audio.sfxBuf.size > 10 && fc.audio.tracks.length > 0, null, { timeout: 20_000 });
  expect(await p.evaluate(() => fc.audio.tracks[0].name)).toBe('title');
});
