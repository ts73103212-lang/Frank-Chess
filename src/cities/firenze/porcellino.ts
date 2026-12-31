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
<path d="M22 188c4-40 20-58 34-70C48 78 74 34 116 30c14-14 30-20 38-16 2 10-3 20-10 26 20 8 34 26 38 44l22 14c8 6 9 22 2 30-6 8-18 9-28 7-10 12-24 20-40 22 2 12 6 22 14 31z" fill="#5f9080" stroke="#33564b" stroke-width="4" stroke-linejoin="round"/>
<path d="M120 34c-20 2-34 12-42 26 14-4 34-6 52 4M70 96c-8 24-12 52-10 80M88 90c-6 26-8 52-4 84M108 100c-6 22-6 44 0 72" fill="none" stroke="#3f6b5e" stroke-width="4" stroke-linecap="round"/>
<path d="M118 60c-10-14-26-20-40-18 0 16 10 30 28 34z" fill="#4c7a6b" stroke="#33564b" stroke-width="4" stroke-linejoin="round"/>
<circle cx="146" cy="70" r="6" fill="#1d2f29"/><path d="M134 58q10-6 20 0" fill="none" stroke="#33564b" stroke-width="4" stroke-linecap="round"/>
<path d="M150 124q22 12 44 4" fill="none" stroke="#1d2f29" stroke-width="6" stroke-linecap="round"/>
<g class="naso"><path d="M186 82c16 2 28 12 28 24s-10 20-22 18-20-10-20-22 4-21 14-20z" fill="#f2c350" stroke="#9a6f1c" stroke-width="4"/><circle cx="196" cy="98" r="4" fill="#7a5414"/><circle cx="196" cy="112" r="4" fill="#7a5414"/></g></svg>`;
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
