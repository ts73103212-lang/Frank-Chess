// ささやきの丸天井。柱に耳を当て、上下に動かして、声のよく通る所をさがす。3つ聞きとれたら、おしまい。
import type { Journey } from '../journey';
import { button, fresh, h, leave, wait } from '../../ui/dom';
import { phrase } from '../../ui/phrase';

/** 聞こえてくることばと、よく通る高さ（0 = 上、1 = 下） */
export const WORDS: readonly { at: number; text: string }[] = [
  { at: 0.3, text: '……はらが' },
  { at: 0.74, text: '……へった' },
  { at: 0.46, text: '……パン……' },
];
/** その高さで、どれだけはっきり聞こえるか（0〜1） */
export const clear = (y: number, at: number): number => Math.exp(-(((y - at) / 0.13) ** 2));
/** これより はっきり聞こえる所で、この秒数じっとしていれば、聞きとれる */
export const ENOUGH = 0.72, HOLD = 0.65;

const EAR = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M14 58C5 40 8 12 32 4c22 9 27 36 18 54z" fill="#e8913a" stroke="#8a4a18" stroke-width="2.500"/><path d="M21 54C15 40 18 20 32 13c13 8 17 27 11 41z" fill="#f7cfa4"/></svg>';

/** 聞きとれたら true。やめたら false */
export function whisperGame(j: Journey): Promise<boolean> {
  const { app } = j;
  return new Promise((done) => {
    let n = 0, y = 0.95, held = 0, busy = false, last = performance.now(), blip = 0, raf = 0, down = false;
    const say = h('p', { class: 'bologna-say', role: 'status' }, phrase('耳を、上下に動かしてみよう'));
    const word = h('p', { class: 'bologna-word', 'aria-hidden': 'true' });
    const ear = h('div', { class: 'bologna-ear', html: EAR + '<i></i><i></i>' });
    const dots = h('div', { class: 'bologna-dots' }, WORDS.map(() => h('i')));
    const end = (ok: boolean) => {
      cancelAnimationFrame(raf);
      void leave(el, 180).then(() => done(ok));
    };
    const place = (e: PointerEvent) => {
      const r = pillar.getBoundingClientRect();
      y = Math.min(0.95, Math.max(0.05, (e.clientY - r.top) / r.height));
    };
    const pillar = h('div', {
      class: 'bologna-pillar', tabindex: '0', role: 'slider', 'aria-label': '耳の高さ', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '5',
      on: {
        pointerdown: (e) => {
          down = true;
          pillar.setPointerCapture(e.pointerId);
          place(e);
        },
        pointermove: (e) => down && place(e),
        pointerup: () => (down = false),
        pointercancel: () => (down = false),
        keydown: (e) => {
          const k = { ArrowUp: -0.04, ArrowDown: 0.04 }[e.key];
          if (!k) return;
          e.preventDefault();
          y = Math.min(0.95, Math.max(0.05, y + k));
        },
      },
    }, ear);
    const heard = async () => {
      busy = true;
      dots.children[n].classList.add('on');
      word.classList.add('on');
      app.audio.sfx('point');
      app.vibrate(18);
      say.textContent = phrase(n < WORDS.length - 1 ? '聞こえた！ つづきは、どこだろう' : 'ぜんぶ、聞こえた！');
      await wait(1050);
      if (++n >= WORDS.length) return end(true);
      word.classList.remove('on');
      held = 0;
      busy = false;
    };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const t = performance.now(), dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      ear.style.top = `${y * 100}%`;
      pillar.setAttribute('aria-valuenow', String(Math.round((1 - y) * 100)));
      if (busy) return;
      const w = WORDS[n], k = clear(y, w.at);
      word.textContent = w.text;
      word.style.setProperty('--k', k.toFixed(2));
      ear.style.setProperty('--k', k.toFixed(2));
      blip += dt;
      if (blip > 0.17 && k > 0.06) {
        blip = 0;
        app.audio.sfx('blip_daniele', { gain: 0.05 + 0.5 * k, rate: 0.74 });
      }
      held = k > ENOUGH ? held + dt : 0;
      if (held > HOLD) void heard();
    };
    const el = h('div', { class: 'bologna-card', data: fresh() },
      h('div', { class: 'bologna-head' }, h('b', null, 'ささやきの丸天井'), button('やめる', { class: 'text', onTap: () => !busy && end(false) })),
      say, h('div', { class: 'bologna-listen' }, pillar, h('div', { class: 'bologna-hear' }, word, dots)));
    app.ui.append(el);
    tick();
  });
}
