import './styles/main.css';
import { App } from './game/app';
import { Story } from './game/story';

const bar = [...document.querySelectorAll('#boot .row i')];
const boot = document.getElementById('boot')!, text = document.getElementById('boot-text')!;
const progress = (k: number) => bar.forEach((b, i) => b.classList.toggle('on', i < Math.round(k * 8)));

/** 書体を先に読む。遅い回線でも、待つのは3秒まで（届かなければ端末の書体で始める） */
const fonts = (): Promise<unknown> =>
  Promise.race([Promise.all(['700', '900'].map((w) => document.fonts?.load(`${w} 16px "Zen Maru Gothic"`, 'あ').catch(() => undefined))), new Promise((r) => setTimeout(r, 3000))]);

async function start(): Promise<void> {
  const app = new App(document.getElementById('app')!);
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) (window as unknown as { fc: App }).fc = app;
  await Promise.all([app.load(progress), fonts()]);
  const story = new Story(app);
  (window as unknown as { fcStory?: Story }).fcStory = import.meta.env.DEV ? story : undefined;
  await story.title();
  boot.classList.add('done');
  setTimeout(() => boot.remove(), 600);
}

start().catch((e: unknown) => {
  console.error(e);
  const gl = e instanceof Error && /webgl/i.test(e.message);
  text.textContent = gl ? 'この端末では3Dの描画を始められませんでした。ブラウザーを最新にして、もう一度お試しください。' : '読み込みに失敗しました。通信のよい場所で、画面を開き直してください。';
});
