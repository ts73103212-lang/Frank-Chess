import './styles/main.css';
import { CITY, ROUTE } from './cities';
import { newTrip } from './core/save';
import { App } from './game/app';
import { chapters } from './game/milestones';
import { Story } from './game/story';

const bar = [...document.querySelectorAll('#boot .row i')];
const boot = document.getElementById('boot')!, text = document.getElementById('boot-text')!;
const progress = (k: number) => bar.forEach((b, i) => b.classList.toggle('on', i < Math.round(k * 8)));

/** 書体を先に読む。遅い回線でも、待つのは3秒まで（届かなければ端末の書体で始める） */
const fonts = (): Promise<unknown> =>
  Promise.race([Promise.all(['700', '900'].map((w) => document.fonts?.load(`${w} 16px "Zen Maru Gothic"`, 'あ').catch(() => undefined))), new Promise((r) => setTimeout(r, 3000))]);

/** 街の見本。VITE_START=<街> を付けて組み立てると、はじめて開いたときに、ローマを終えた所（その街に着く所）から始まる */
function fromCity(app: App): void {
  const id = import.meta.env.VITE_START as string | undefined, d = app.save.data;
  if (id === 'finale' && !d.started) {
    // 終章の見本。エンドロールを見終えた、つぎの朝から
    Object.assign(d, structuredClone(chapters()[0].list.find((m) => m.id === 'dawn')!.data));
    app.save.save();
    return;
  }
  if (!id || d.started || !CITY.has(id)) return;
  // それまでの街は通ってきて、ラジオも聞いたことにする（旅の終わりに、その声が出てくる）
  const visited = ROUTE.slice(0, ROUTE.indexOf(id) + 1);
  const trips = Object.fromEntries(visited.slice(1, -1).map((c) => [c, { ...newTrip(), flags: { met: 1, radio: 1 } }]));
  Object.assign(d, { started: true, exp: 'rules', step: 'after', city: id, visited, trips, flags: { ticket: 1, lifted: 1 } });
  app.save.save();
}

async function start(): Promise<void> {
  const app = new App(document.getElementById('app')!);
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) (window as unknown as { fc: App }).fc = app;
  fromCity(app);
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
