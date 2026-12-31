// 目かくし歩き。まっすぐ歩いているつもりが、少しずつそれていく。鈴の聞こえる側をたたいて直し、2頭の馬の間をぬける。
// 音が出せなくても、足あとと、鈴の波紋で分かる。
import type { Journey } from '../journey';
import { fresh, h, icon, leave, wait } from '../../ui/dom';
import { phrase } from '../../ui/phrase';

/** 歩く長さ(m)、速さ(m/s)、馬の間の半分の幅(m)、1回たたいて向きが変わる角度(rad) */
export const LENGTH = 7.6, PACE = 0.54, GATE = 2.3, TURN = 0.17;
export interface Walk { x: number; y: number; dir: number; t: number; side: 1 | -1 }
export const start = (side: 1 | -1): Walk => ({ x: 0, y: 0, dir: 0, t: 0, side });
/** 1こま。はじめは片側へ、とちゅうからは反対へ、足がひとりでに曲がる */
export function step(w: Walk, dt: number): void {
  w.t += dt;
  const half = w.y < LENGTH * 0.62;
  w.dir += (w.side * (half ? 0.115 : -0.06) + 0.05 * Math.sin(w.t * 1.3)) * dt;
  w.dir = Math.max(-1.1, Math.min(1.1, w.dir));
  w.x += Math.sin(w.dir) * PACE * dt;
  w.y += Math.max(0.45, Math.cos(w.dir)) * PACE * dt;
}
/** 鈴（まっすぐ先）が、鼻先から見てどちらに聞こえるか。正が右(rad) */
export const bell = (w: Walk): number => Math.atan2(-w.x, LENGTH + 2 - w.y) - w.dir;
export const tap = (w: Walk, to: 1 | -1): void => void (w.dir += to * TURN);
export const done = (w: Walk): boolean => w.y >= LENGTH;
export const passed = (w: Walk): boolean => Math.abs(w.x) < GATE;

const PAW = 'M0-5c-4 0-7 3-7 6s3 5 7 5 7-2 7-5-3-6-7-6zM-8-9a2.500 3.300 0 1 0 .1 0zM-3-13a2.500 3.300 0 1 0 .1 0zM3-13a2.500 3.300 0 1 0 .1 0zM8-9a2.500 3.300 0 1 0 .1 0z';

/** 歩き終わったら、通れたかと、横のずれを返す */
export async function blindWalk(j: Journey): Promise<{ ok: boolean; x: number }> {
  const { app } = j, w = start(Math.random() < 0.5 ? 1 : -1), cv = h('canvas', { 'aria-hidden': 'true' }), g = cv.getContext('2d')!;
  const say = h('p', { class: 'napoli-hint', role: 'status' }, phrase('鈴の鳴るほうを、たたこう'));
  const el = h('div', { class: 'napoli-dark', data: fresh() }, cv, say, h('span', { class: 'napoli-side l', 'aria-hidden': 'true' }, icon('back')), h('span', { class: 'napoli-side r', 'aria-hidden': 'true' }, icon('next')));
  let flash = 0, flashSide = 0;
  const turn = (s: 1 | -1) => {
    tap(w, s);
    flash = 1;
    flashSide = s;
    app.vibrate(10);
    app.audio.sfx('step_stone', { gain: 0.35, rate: 1.5, pan: s * 0.8 });
  };
  const key = (e: KeyboardEvent) => {
    const s = e.key === 'ArrowLeft' || e.key === 'a' ? -1 : e.key === 'ArrowRight' || e.key === 'd' ? 1 : 0;
    if (s && !e.repeat) (e.preventDefault(), turn(s));
  };
  el.addEventListener('pointerdown', (e) => (e.preventDefault(), turn(e.clientX < innerWidth / 2 ? -1 : 1)));
  addEventListener('keydown', key);
  app.ui.append(el);
  const prints: { x: number; y: number; dir: number }[] = [], paw = new Path2D(PAW);
  let foot = 0, ring = 0.8, rings: { a: number; t: number }[] = [];
  await wait(500);
  await new Promise<void>((ok) => {
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      step(w, dt);
      const a = bell(w), pan = Math.max(-1, Math.min(1, a * 1.8));
      el.dataset.bell = a.toFixed(3);
      if (w.y > foot) {
        foot += 0.27;
        const s = prints.length % 2 ? 1 : -1;
        prints.push({ x: w.x + s * 0.09 * Math.cos(w.dir), y: w.y - s * 0.09 * Math.sin(w.dir), dir: w.dir });
        app.audio.sfx('step_stone', { gain: 0.5, pan: s * 0.25, rate: 0.95 });
      }
      if ((ring += dt) > 1.05) {
        ring = 0;
        rings.push({ a, t: 0 });
        app.audio.sfx('napoli_bell', { gain: 0.35 + 0.5 * (w.y / LENGTH), pan });
      }
      // 絵。フランクから見て、前が上。足あとは下へ流れる
      const k = Math.min(devicePixelRatio, 2), W = el.clientWidth, H = el.clientHeight;
      if (cv.width !== Math.round(W * k)) (cv.width = Math.round(W * k), cv.height = Math.round(H * k));
      g.setTransform(k, 0, 0, k, 0, 0);
      g.clearRect(0, 0, W, H);
      const cx = W / 2, cy = H * 0.68, m = Math.min(W, H) * 0.2;
      for (const p of prints) {
        const dx = p.x - w.x, dy = p.y - w.y, c = Math.cos(w.dir), s = Math.sin(w.dir), sx = dx * c - dy * s, sy = dx * s + dy * c;
        g.save();
        g.translate(cx + sx * m, cy - sy * m);
        g.rotate(p.dir - w.dir);
        g.scale(1.25, 1.25);
        g.fillStyle = `rgba(255,226,170,${Math.max(0, 0.62 + sy * 0.24)})`;
        g.fill(paw);
        g.restore();
      }
      rings = rings.filter((r) => (r.t += dt) < 1.3);
      const far = Math.min(H * 0.42, W * 0.62);
      for (const r of rings) {
        const q = Math.max(-1.2, Math.min(1.2, r.a * 1.7)), x = cx + Math.sin(q) * Math.min(far, W * 0.4), y = cy - Math.cos(q) * far;
        for (const o of [0, 0.22]) {
          const t = r.t - o;
          if (t < 0) continue;
          g.strokeStyle = `rgba(255,205,96,${0.85 * Math.max(0, 1 - t / 1.1)})`;
          g.lineWidth = 3;
          g.beginPath();
          g.arc(x, y, 9 + t * 46, 0, 7);
          g.stroke();
        }
      }
      if ((flash -= dt * 3) > 0) {
        const l = g.createLinearGradient(flashSide < 0 ? 0 : W, 0, flashSide < 0 ? W * 0.35 : W * 0.65, 0);
        l.addColorStop(0, `rgba(120,170,255,${0.22 * flash})`);
        l.addColorStop(1, 'rgba(120,170,255,0)');
        g.fillStyle = l;
        g.fillRect(0, 0, W, H);
      }
      if (done(w)) return ok();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  removeEventListener('keydown', key);
  const ok = passed(w), { frank } = app.stage;
  frank.place(ok ? w.x : Math.sign(w.x) * 4.3, ok ? -37.3 : -35.7, Math.PI);
  await leave(el, 420);
  return { ok, x: w.x };
}
