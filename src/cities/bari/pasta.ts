// おばあちゃんのパスタ作り。生地の上を親指ではらうと、くるんと耳の形になる。3つで、できあがり。
import type { Journey } from '../journey';
import { button, fresh, h, leave, wait } from '../../ui/dom';
import { phrase } from '../../ui/phrase';

export const NEED = 3;
/** 指を動かした長さ(px)が、パスタになるのに足りるか */
export const flicked = (dx: number, dy: number): boolean => Math.hypot(dx, dy) >= 46;

const EAR = '<svg viewBox="0 0 64 48" aria-hidden="true"><path d="M5 27C5 12 18 4 33 4s26 9 26 22-12 19-27 19S5 40 5 27z" fill="#f0d49a" stroke="#a8793a" stroke-width="2"/><path d="M13 27c0-9 9-14 20-14s18 6 18 13-8 12-19 12-19-3-19-11z" fill="#d9b069"/><path d="M17 27q8-9 18-8t12 7M20 33q8-6 22-3" fill="none" stroke="#f0d49a" stroke-width="2.500" stroke-linecap="round"/></svg>';

/** 作り終えたら true。やめたら false */
export function pastaGame(j: Journey): Promise<boolean> {
  const { app } = j;
  return new Promise((done) => {
    let made = 0, from: [number, number] | null = null, busy = false;
    const say = h('p', { class: 'bari-say', role: 'status' }, phrase('生地を、指でシュッとはらって！'));
    const dough = h('div', { class: 'bari-dough', html: EAR });
    const plate = h('div', { class: 'bari-plate' }, Array.from({ length: NEED }, () => h('span')));
    const end = (ok: boolean) => void leave(el, 180).then(() => done(ok));
    const make = async (dx: number, dy: number) => {
      busy = true;
      const l = Math.hypot(dx, dy) || 1;
      dough.style.setProperty('--dx', `${(dx / l) * 74}px`);
      dough.style.setProperty('--dy', `${(dy / l) * 74}px`);
      dough.classList.add('ear');
      app.audio.sfx('hop');
      app.vibrate(16);
      await wait(520);
      const s = plate.children[made++];
      s.innerHTML = EAR;
      s.classList.add('on');
      app.audio.sfx('point');
      if (made < NEED) {
        dough.classList.remove('ear');
        say.textContent = phrase(made === 1 ? 'くるん！ じょうず、じょうず' : 'もうひとつ！');
        busy = false;
        return;
      }
      dough.hidden = true;
      say.textContent = phrase('できた！ 耳の形のパスタ');
      await wait(900);
      end(true);
    };
    const board = h('div', {
      class: 'bari-board',
      on: {
        pointerdown: (e) => {
          if (busy) return;
          from = [e.clientX, e.clientY];
          board.setPointerCapture(e.pointerId);
        },
        pointerup: (e) => {
          if (!from || busy) return;
          const [x, y] = from, dx = e.clientX - x, dy = e.clientY - y;
          from = null;
          if (flicked(dx, dy)) void make(dx, dy);
          else say.textContent = phrase('もう少し長く、シュッ！');
        },
        pointercancel: () => (from = null),
      },
    }, dough);
    const el = h('div', { class: 'bari-card bari-pasta', data: fresh() }, h('div', { class: 'bari-head' }, h('b', null, 'おばあちゃんのパスタ'), button('やめる', { class: 'text', onTap: () => !busy && end(false) })), say, board, plate);
    app.ui.append(el);
  });
}
