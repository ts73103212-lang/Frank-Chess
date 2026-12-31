// 子ぶたの像の運だめし。鼻をなでて、口からコインを落とす。下の格子のすきまに落ちたら、いいことがある。3回まで。
import type { Journey } from '../journey';
import { button, fresh, h, leave, wait } from '../../ui/dom';
import { phrase } from '../../ui/phrase';

export const TRIES = 3;
/** ゆれるコインの位置(-1〜1)。1往復 2.2 秒 */
export const sway = (t: number): number => Math.sin((t / 2.2) * Math.PI * 2);
/** 格子のすきまに落ちるか。すきまは、まん中 */
export const lands = (x: number): boolean => Math.abs(x) < 0.34;

const PORCO = `<svg viewBox="0 0 220 190" aria-hidden="true">
<path d="M10 188c0-52 14-92 44-116l-8-18 18 8 2-22 14 16 12-20 8 22c22-4 36 4 46 18l52 28c8 5 10 18 4 26-6 7-20 8-34 5-14 10-28 16-40 18 0 14 4 25 12 35z" fill="#5f9080" stroke="#33564b" stroke-width="4" stroke-linejoin="round"/>
<path d="M40 104c-10 22-14 50-13 78M58 100c-9 24-13 52-12 82M78 118c-8 20-10 42-8 64M62 74c8-4 14-5 22-4M44 88c6-5 10-7 16-8" fill="none" stroke="#3f6b5e" stroke-width="4" stroke-linecap="round"/>
<path d="M104 62C96 44 98 26 108 14c14 8 22 24 20 44z" fill="#4c7a6b" stroke="#33564b" stroke-width="4" stroke-linejoin="round"/>
<path d="M110 54c-4-10-3-20 1-28 7 7 10 16 9 26z" fill="#7fae9d"/>
<circle cx="136" cy="78" r="5.500" fill="#1d2f29"/><path d="M124 70q9-8 20-2" fill="none" stroke="#33564b" stroke-width="4" stroke-linecap="round"/>
<path d="M142 122q24 8 50 0" fill="none" stroke="#1d2f29" stroke-width="6" stroke-linecap="round"/>
<path d="M164 126c-3-10 0-18 6-22 3 7 4 14 2 22z" fill="#fffaf0" stroke="#33564b" stroke-width="3" stroke-linejoin="round"/>
<g class="naso"><path d="M178 86c12-4 24 2 28 13 3 11-3 20-14 22-9 1-17-4-20-14-2-9 0-18 6-21z" fill="#f2c350" stroke="#9a6f1c" stroke-width="4"/><ellipse cx="196" cy="98" rx="3.500" ry="4.500" fill="#7a5414"/><ellipse cx="198" cy="110" rx="3.500" ry="4.500" fill="#7a5414"/></g></svg>`;
const COIN = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="#f4c64f" stroke="#a5761d" stroke-width="3"/><circle cx="20" cy="20" r="11.500" fill="none" stroke="#c99433" stroke-width="2"/><path d="M20 27c-4 0-6-2-6-4.200s3-2.800 6-2.800 6 .6 6 2.800-2 4.200-6 4.200zM13.500 18a2 2.600 0 1 0 .1 0zM18 14.500a2 2.600 0 1 0 .1 0zM22.500 14.500a2 2.600 0 1 0 .1 0zM27 18a2 2.600 0 1 0 .1 0z" fill="#a5761d"/></svg>';

/** 格子に落ちたら 'luck'、3回とも外れたら 'near'、やめたら null */
export function porcellino(j: Journey): Promise<'luck' | 'near' | null> {
  const { app } = j;
  return new Promise((done) => {
    let left = TRIES, step: 'rub' | 'aim' | 'busy' = 'rub', rub = 0, raf = 0, t0 = 0, x = 0, last: [number, number] | null = null;
    const slow = app.save.data.settings.calm ? 1.6 : 1;
    const say = h('p', { class: 'firenze-say', role: 'status' }, phrase('まず、鼻をなでなでして！'));
    const coin = h('div', { class: 'firenze-coin', html: COIN });
    coin.hidden = true;
    const pig = h('div', { class: 'firenze-pig', html: PORCO });
    const grate = h('div', { class: 'firenze-grate' }, h('i'));
    const stage = h('div', {
      class: 'firenze-porco',
      on: {
        pointerdown: (e) => {
          last = [e.clientX, e.clientY];
          stage.setPointerCapture(e.pointerId);
        },
        pointermove: (e) => {
          if (step !== 'rub' || !last) return;
          rub += Math.hypot(e.clientX - last[0], e.clientY - last[1]);
          last = [e.clientX, e.clientY];
          pig.style.setProperty('--shine', String(Math.min(1, rub / 260)));
          if (rub > 260) ready();
        },
        pointerup: () => (last = null),
        pointercancel: () => (last = null),
      },
    }, pig, coin, grate);
    const drop = button('コインを落とす', { class: 'gold', id: 'firenze-drop', onTap: () => (step === 'rub' ? ready() : void fall()) });
    drop.querySelector('.lb')!.textContent = 'なでた！';
    const label = (s: string) => (drop.querySelector('.lb')!.textContent = s);
    const end = (r: 'luck' | 'near' | null) => {
      cancelAnimationFrame(raf);
      void leave(el, 180).then(() => done(r));
    };
    const swing = (now: number) => {
      if (step !== 'aim' || !el.isConnected) return;
      x = sway((now - t0) / 1000 / slow);
      coin.style.setProperty('--x', String(x));
      raf = requestAnimationFrame(swing);
    };
    const ready = () => {
      step = 'aim';
      pig.style.setProperty('--shine', '1');
      app.audio.sfx('point', { gain: 0.6 });
      app.vibrate(12);
      coin.hidden = false;
      coin.className = 'firenze-coin';
      label('コインを落とす');
      say.textContent = phrase(left === TRIES ? '格子のまん中を、ねらって！' : `もう一回！ あと${left}回`);
      t0 = performance.now();
      raf = requestAnimationFrame(swing);
    };
    const fall = async () => {
      if (step !== 'aim') return;
      step = 'busy';
      cancelAnimationFrame(raf);
      drop.disabled = true;
      left--;
      const ok = lands(x);
      app.audio.sfx('hop', { gain: 0.6 });
      coin.classList.add('fall');
      await wait(430);
      coin.classList.add(ok ? 'in' : 'out');
      app.audio.sfx(ok ? 'point' : 'piece_place', { gain: 0.7 });
      if (ok) {
        app.vibrate(24);
        say.textContent = phrase('ちゃりん！ 入ったよ！');
        await wait(1100);
        return end('luck');
      }
      say.textContent = phrase('ころころ……。おしい！');
      await wait(950);
      if (!left) return end('near');
      drop.disabled = false;
      ready();
    };
    const el = h('div', { class: 'firenze-card', data: fresh() }, h('div', { class: 'firenze-head' }, h('b', null, '子ぶたの運だめし'), button('やめる', { class: 'text', onTap: () => step !== 'busy' && end(null) })), say, stage, drop);
    app.ui.append(el);
  });
}
