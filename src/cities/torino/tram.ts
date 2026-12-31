// 路面電車。川辺と王宮前のあいだを行き来して、場所の用意ができるのを待つ間、窓の外を、街と塔とアルプスが流れる。
import type { Journey } from '../journey';
import { h, leave, wait } from '../../ui/dom';
import { phrase } from '../../ui/phrase';
import { faceUrl } from '../../ui/talk';

/** すぐに用意ができても、この長さは見せる(ms) */
const LEAST = 1900;
export type Stop = 'reale' | 'riva';
export const STOPS: Record<Stop, { x: number; z: number; yaw: number }> = {
  reale: { x: -6.4, z: -8.8, yaw: 0.6 },
  riva: { x: 56.0, z: -2.2, yaw: 0.6 },
};
/** 乗っている時間で変わることば */
export const cry = (ms: number, to: Stop): string => (ms < 1100 ? 'ガタン、ゴトン……' : ms < 4200 ? (to === 'riva' ? '川のにおいが、してきたよ' : '白い王宮が、見えてきた') : 'つぎは、いよいよ終点だ');

/** 着いた所から見える、となりの場所。開かないうちに絵を閉じると、丘や通りが欠けて見える */
const BESIDE: Record<Stop, string> = { reale: 'galleria', riva: 'monte' };
/** となりの場所を待つ、いちばん長い時間(ms) */
const PATIENCE = 6000;

const alps = 'M0 150L40 92 62 112 104 52 140 98 170 78 206 116 250 60 292 104 330 82 366 120 402 74 440 108 480 66 520 112 560 88 600 150z', snow = 'M104 52L84 80 98 78 106 90 116 74 126 84zM250 60L232 82 246 80 256 92 264 78 274 88zM40 92L30 106 42 104 50 110zM402 74L388 92 400 90 410 100 420 92zM480 66L464 86 478 82 488 96 500 88zM330 82L318 98 332 94 342 102z';
const mole = '<path d="M-26 0V-34H26V0zM-20-34V-52H20V-34z" fill="#e2c99c"/><path d="M-19-52C-19-80-8-96-5-104H5C8-96 19-80 19-52z" fill="#8a949b"/><path d="M-10-53C-10-80-4-94-2-103M10-53C10-80 4-94 2-103M0-53V-104" stroke="#fdf6e6" stroke-width="2" fill="none"/><path d="M-6-104V-116H6V-104zM-3.500-116V-128H3.500V-116zM-2-128L0-160 2-128z" fill="#fdf6e6"/>';
const homes = (n: number, step: number, hue: string[]): string => Array.from({ length: n }, (_, i) => {
  const w = step - 2, hh = 34 + ((i * 37) % 26), x = i * step;
  return `<path d="M${x} 200V${200 - hh}h${w}V200z" fill="${hue[i % hue.length]}"/><path d="M${x - 2} ${200 - hh}h${w + 4}l-6-9h-${w - 8}z" fill="${i % 3 ? '#b8644a' : '#83888f'}"/>${[0, 1, 2].map((k) => `<path d="M${x + 7 + k * ((w - 12) / 2.4)} ${212 - hh}h6v11h-6z" fill="#5d5b66"/>`).join('')}`;
}).join('');
const strip = (w: number, hgt: number, body: string): string => `<svg viewBox="0 0 ${w} ${hgt}" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`;
const FAR = strip(600, 200, `<path d="${alps}" fill="#8fa8c8"/><path d="${snow}" fill="#fff"/><path d="M0 150H600V200H0z" fill="#a9b99a"/>`);
const CITY = strip(720, 200, `<g transform="translate(214 176)">${mole}</g>${homes(16, 45, ['#ebd09a', '#f3e7cc', '#e0b797', '#ddc08a'])}`);
const CAR = `<svg viewBox="0 0 360 190" aria-hidden="true"><path d="M180 26L150 4M180 26L210 4M146 4h68" stroke="#3c3a40" stroke-width="4" fill="none"/><path d="M30 38Q34 24 52 24H308Q326 24 330 38z" fill="#f3e9cf"/><rect x="20" y="36" width="320" height="118" rx="14" fill="#2e6b50"/><rect x="20" y="104" width="320" height="10" fill="#f0c356"/><rect x="20" y="36" width="320" height="8" fill="#235540"/>${[38, 112, 260].map((x) => `<rect x="${x}" y="52" width="62" height="46" rx="7" fill="#fff3d2"/><path d="M${x + 4} 90h54v8h-54z" fill="#a8703f"/>`).join('')}<rect x="186" y="50" width="62" height="98" rx="7" fill="#235540"/><rect x="192" y="56" width="50" height="42" rx="5" fill="#fff3d2"/><circle cx="332" cy="126" r="7" fill="#ffe08a"/><rect x="40" y="152" width="280" height="10" fill="#3c3a40"/>${[82, 128, 236, 282].map((x) => `<g transform="translate(${x} 166)"><g class="wheel"><circle r="16" fill="#4a474c"/><circle r="10" fill="#8f8a86"/><path d="M-10 0H10M0-10V10" stroke="#4a474c" stroke-width="3"/></g></g>`).join('')}</svg>`;

/** 絵を出し、その裏で場所を移る */
export async function tram(j: Journey, to: Stop): Promise<void> {
  const { app } = j, t0 = performance.now(), say = h('p', { role: 'status' }, phrase(cry(0, to)));
  const twice = (html: string, cls: string) => h('div', { class: `tt-strip ${cls}` }, h('div', { html }), h('div', { html }));
  const el = h('div', { class: `torino-tram${to === 'reale' ? ' back' : ''}${app.save.data.settings.calm ? ' calm' : ''}`, id: 'tram' },
    twice(FAR, 'far'), twice(CITY, 'city'), h('div', { class: 'tt-road' }),
    h('div', { class: 'tt-car' }, h('div', { class: 'tt-body', html: CAR }), h('div', { class: 'tt-face' }, h('img', { src: faceUrl('frank', 'smile'), alt: '' }))),
    h('div', { class: 'tt-say' }, say));
  app.ui.append(el);
  j.walking.hold(); // 歩いたままだと、移っている間の自動の記録が、行き先をもとの場所に書きもどす
  let beat = 0;
  const run = window.setInterval(() => {
    say.textContent = phrase(cry(performance.now() - t0, to));
    if (beat++ % 3 < 2) app.audio.sfx('step_stone', { gain: 0.4, rate: beat % 3 ? 0.55 : 0.62 });
  }, 260);
  try {
    await wait(300); // 絵が出きってから、うしろを替える
    await Promise.all([j.moveTo(STOPS[to]), wait(LEAST)]);
    for (const end = performance.now() + PATIENCE; performance.now() < end && !app.stage.world.isOpen(BESIDE[to]);) await wait(100);
  } finally {
    clearInterval(run);
  }
  await leave(el, 320);
}
