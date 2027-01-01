import './styles/main.css';
import { CITY, ROUTE } from './cities';
import { App } from './game/app';
import { allOpen, befriended, chapters, toured } from './game/milestones';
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
  if (id === 'finale') {
    // 終章の見本。エンドロールを見終えた、つぎの朝から
    const { data } = chapters()[0].list.find((m) => m.id === 'dawn')!;
    if (!d.started) Object.assign(d, structuredClone(data));
    else if (d.step === 'final' || d.step === 'done') {
      // はじめの見本で進めた記録には、旅した街と、会った友だちの分が無い。会いに行けて、「対局」でも選べるように足す
      d.visited = [...new Set([...d.visited, ...data.visited!])];
      d.flags = { ...befriended(Object.keys(data.trips!)), ...d.flags };
      for (const [c, t] of Object.entries(data.trips!)) if (!d.trips[c]?.flags.ticket) d.trips[c] = structuredClone(t);
    }
    app.save.save();
    return;
  }
  if (id === 'check') {
    // 場面チェックのページ。速さと場所を、はじめから画面のいちばん上に出しておく（設定で消せる）
    if (!d.started) Object.assign(d, structuredClone(allOpen())), (d.settings.fps = true);
    app.save.save();
    return;
  }
  if (id === 'cup') {
    // 大会の見本。8匹に本気で勝って、招待状が届く所から
    if (!d.started) Object.assign(d, structuredClone(chapters().flatMap((c) => c.list).find((m) => m.id === 'cup-invite')!.data));
    app.save.save();
    return;
  }
  if (!id || d.started || !CITY.has(id)) return;
  // それまでの街は、ラジオも聞いて、通ってきたことにする（旅の終わりに、その声が出てくる）
  const visited = ROUTE.slice(0, ROUTE.indexOf(id) + 1);
  Object.assign(d, { started: true, exp: 'rules', step: 'after', city: id, visited, trips: toured(visited.slice(1, -1)), flags: { ticket: 1, lifted: 1 } });
  app.save.save();
}

async function start(): Promise<void> {
  const app = new App(document.getElementById('app')!);
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) (window as unknown as { fc: App }).fc = app;
  fromCity(app);
  await Promise.all([app.load(progress), fonts()]);
  if (import.meta.env.VITE_START === 'speed') {
    // 「100回の速さテスト」だけのページ（src/game/speed.ts）
    await new (await import('./game/speed')).SpeedTest(app).home(true);
    return opened();
  }
  const story = new Story(app);
  (window as unknown as { fcStory?: Story }).fcStory = import.meta.env.DEV ? story : undefined;
  await story.title();
  opened();
}
function opened(): void {
  boot.classList.add('done');
  setTimeout(() => boot.remove(), 600);
}

start().catch((e: unknown) => {
  console.error(e);
  const gl = e instanceof Error && /webgl/i.test(e.message);
  text.textContent = gl ? 'この端末では3Dの描画を始められませんでした。ブラウザーを最新にして、もう一度お試しください。' : '読み込みに失敗しました。通信のよい場所で、画面を開き直してください。';
});
