// 見晴らし台の望遠鏡。丸い窓の中の横長の絵を、左右に動かす。左のはしに火山とポンペイ、右のはしにカプリ島の青の洞窟。
import type { Journey } from '../journey';
import { button, fresh, h, icon, leave } from '../../ui/dom';
import { phrase } from '../../ui/phrase';

export type End = 'left' | 'right';
/** p は 0（左のはし）から 1（右のはし） */
export const endAt = (p: number): End | null => (p <= 0.07 ? 'left' : p >= 0.93 ? 'right' : null);
const SAY: Record<End, string> = { left: 'ヴェスヴィオ山と、ポンペイの町のあと', right: 'カプリ島！ 岩かげが、青く光ってる' };

/** のぞき終わるまで待つ。見つけたはしを返す */
export const telescope = (j: Journey): Promise<Set<End>> =>
  new Promise((ok) => {
    const { app } = j, seen = new Set<End>();
    let p = 0.5, v = 0, hold = 0, from: { x: number; p: number } | null = null, live = true;
    const pic = h('img', { class: 'napoli-golfo', src: './assets/textures/napoli_golfo.webp', alt: '', draggable: 'false' }), lens = h('div', { class: 'napoli-lens' }, pic, h('i', { class: 'napoli-glow' }));
    const say = h('p', { class: 'napoli-say', role: 'status' }, phrase('指で、左右に動かしてみよう'));
    const set = (x: number) => {
      p = Math.max(0, Math.min(1, x));
      pic.style.transform = `translateX(${-p * 75}%)`;
      const e = endAt(p);
      if (lens.dataset.end === (e ?? '')) return;
      lens.dataset.end = e ?? '';
      if (e) {
        say.textContent = phrase(SAY[e]);
        if (!seen.has(e)) (app.audio.sfx('idea'), app.vibrate(16));
        seen.add(e);
        if (seen.size === 2) end.classList.replace('paper', 'orange');
      } else if (seen.size < 2) say.textContent = phrase(seen.has('left') ? '右のはしにも、何かある' : seen.has('right') ? '左のはしにも、何かある' : '左右のはしまで、見てみよう');
    };
    const arrow = (s: 1 | -1): HTMLButtonElement => {
      const b = h('button', { class: 'napoli-turn', type: 'button', 'aria-label': s < 0 ? '左を見る' : '右を見る' }, icon(s < 0 ? 'back' : 'next'));
      b.addEventListener('pointerdown', () => (hold = s));
      b.addEventListener('click', (e) => e.detail === 0 && set(p + s * 0.25)); // キーボードと読み上げ
      return b;
    };
    const up = () => ((hold = 0), (from = null));
    const key = (e: KeyboardEvent) => {
      const s = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      if (s) hold = e.type === 'keydown' ? s : 0;
    };
    const end = button('のぞくのをやめる', { class: 'paper', id: 'napoli-end', onTap: () => {
      live = false;
      for (const [n, f] of ev) removeEventListener(n, f as EventListener);
      void leave(el, 200).then(() => ok(seen));
    } });
    const el = h('div', { class: 'napoli-scope', data: fresh() }, lens, say, h('div', { class: 'napoli-row' }, arrow(-1), end, arrow(1)));
    lens.addEventListener('pointerdown', (e) => (e.preventDefault(), (from = { x: e.clientX, p })));
    const move = (e: PointerEvent) => from && set(from.p - (e.clientX - from.x) / (lens.clientWidth * 2.2));
    const ev = [['pointermove', move], ['pointerup', up], ['pointercancel', up], ['blur', up], ['keydown', key], ['keyup', key]] as const;
    for (const [n, f] of ev) addEventListener(n, f as EventListener);
    set(0.5);
    app.ui.append(el);
    let last = performance.now();
    const tick = (now: number) => {
      if (!live) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      v += (hold * 0.42 - v) * Math.min(1, dt * 8);
      if (Math.abs(v) > 0.002) set(p + v * dt);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
