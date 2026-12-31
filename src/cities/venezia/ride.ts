// ゴンドラの旅。船こぎ見習いのレモが、駅前と大運河の間を送ってくれる。
// 場所を読みこむ間は、舟がゆれて進む絵を見せる。画面をたたくと、レモがひとこぎ速くする。
import type { Journey } from '../journey';
import type { P3 } from '../types';
import { fresh, h, leave, wait } from '../../ui/dom';
import { phrase } from '../../ui/phrase';

/** 絵を見せる、いちばん短い時間(ミリ秒)。絵がちらっと出て消えるのを防ぐ */
export const LEAST = 1600;
/** たたいた数で、舟の進む速さ（1がふつう）。だんだん落ち着く */
export const pace = (taps: number): number => 1 + Math.min(taps, 6) * 0.35;

const WORDS = ['こいでいます……', 'ぎーこ、ぎーこ……', '橋の下を、くぐります……', '「頭、さげてにゃ！」'];
/** 乗ってからの時間(ミリ秒)で、出すことば */
export const line = (ms: number): string => WORDS[Math.floor(Math.max(0, ms) / 1300) % WORDS.length];
const art = (n: string): string => `${import.meta.env.BASE_URL}assets/textures/venezia_${n}.webp`;

/** 乗り場に近づいたら呼ぶ。絵を先に読んでおく */
let ready: Promise<unknown> | null = null;
export const warm = (): Promise<unknown> =>
  (ready ??= Promise.all(['giro', 'barca'].map((n) => {
    const i = new Image();
    i.src = art(n);
    return i.decode().catch(() => undefined);
  })));

export async function ride(j: Journey, to: P3): Promise<void> {
  const { app } = j, { calm } = app.save.data.settings;
  let taps = 0, x = 0, last = performance.now(), on = true;
  await Promise.race([warm(), wait(700)]);
  const say = h('p', { class: 'venezia-words', role: 'status' }, phrase(WORDS[0]));
  const banks = h('div', { class: 'venezia-banks', style: { backgroundImage: `url(${art('giro')})` } });
  const boat = h('div', { class: 'venezia-boat' }, h('img', { src: art('barca'), alt: '' }));
  const el = h('div', {
    class: `venezia-ride${calm ? ' calm' : ''}`, data: fresh(),
    on: { pointerdown: () => {
      taps++;
      app.audio.sfx('splash', { gain: 0.3, rate: 0.9 + Math.random() * 0.2 });
      if (calm) return;
      boat.classList.remove('row');
      void boat.offsetWidth;
      boat.classList.add('row');
    } },
  }, banks, h('div', { class: 'venezia-waves' }), boat, say, h('small', null, phrase('たたくと、もうひとこぎ')));
  app.ui.append(el);
  app.audio.sfx('splash', { gain: 0.35, rate: 0.85 });
  const t0 = last, move = (n: number): void => {
    if (!on) return;
    const dt = Math.max(0, n - last); // 1こまめの時刻は、押した時刻より少し前のことがある
    x += Math.min(0.05, dt / 1000) * pace(taps) * 90;
    taps *= Math.exp(-dt / 1800);
    last = Math.max(last, n);
    banks.style.backgroundPositionX = `${-x}px`;
    const s = phrase(line(last - t0));
    if (say.textContent !== s) say.textContent = s;
    requestAnimationFrame(move);
  };
  requestAnimationFrame(move);
  try {
    // 絵が画面をおおってから、街歩きを止める。動いたままだと、読みこむ間に「いまは駅前」と書きこまれ、行き先が消える
    await wait(260);
    j.scene();
    await Promise.all([j.moveTo(to), wait(LEAST)]);
  } finally {
    await leave(el, 420);
    on = false;
  }
}
