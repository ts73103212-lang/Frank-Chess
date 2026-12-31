// 歩いてつながらない場所への行き来。待つ間は、白い塔の間のらせん階段か、大きなとびらの絵を見せる。
// 動きは CSS の transform だけ。読みこみで手がふさがっていても、止まらない。
import type { Journey } from '../journey';
import type { P3 } from '../types';
import { fresh, h, leave, wait } from '../../ui/dom';
import { phrase } from '../../ui/phrase';
import { faceUrl } from '../../ui/talk';

export const LEAST = 2000;
type Face = 'smile' | 'in-check' | 'win' | 'thinking' | 'check';
export interface Say { at: number; face: Face; text: string }
export type Kind = 'su' | 'giu' | 'dentro' | 'fuori' | 'aperto';
/** 移っている間の、フランクのひとこと。at は、始まってからの時間(ミリ秒) */
export const SAY: Record<Kind, readonly Say[]> = {
  su: [{ at: 0, face: 'smile', text: '白い塔の間を、のぼっています…' }, { at: 1500, face: 'in-check', text: '広場の声が、遠くなる…' }, { at: 4200, face: 'win', text: 'もうすぐ、星のところ！' }],
  giu: [{ at: 0, face: 'check', text: '階段を、かけおりています…' }, { at: 1500, face: 'check', text: '急げ、急げ…！' }],
  dentro: [{ at: 0, face: 'check', text: '大きなとびらを、押しています…' }, { at: 1500, face: 'thinking', text: '歓声が、細くなっていく…' }],
  fuori: [{ at: 0, face: 'smile', text: 'とびらの、外へ…' }],
  aperto: [{ at: 0, face: 'in-check', text: 'とびらが、ひらく……！' }],
};

const pin = (x: number, w: number, t: number, c: string): string =>
  `<path d="M${x - w} 900V${t + w * 5}h${w * 2}V900z" fill="${c}"/><path d="M${x - w * 1.3} ${t + w * 5}h${w * 2.6}L${x} ${t}z" fill="${c}"/><path d="M${x - w * 0.5} ${t + w * 9}v${w * 5}h${w}v-${w * 5}l-${w * 0.5}-${w}z" fill="#0004"/>`;
const row = (c: string, n: number, w: number, t: number): string => Array.from({ length: n }, (_, i) => pin((i + 0.5) * (1200 / n), w, t + ((i * 53) % 7) * 16, c)).join('');
const svg = (body: string, cls: string): string => `<svg class="${cls}" viewBox="0 0 1200 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${body}</svg>`;
const FAR = svg(row('#6f76a4', 13, 13, 90), 'far'), MID = svg(row('#b9b6cf', 8, 24, 120), 'mid');
/** らせんの段。くり返しの1つ分だけ動かして、いつまでも続いて見せる */
const STEP = `<svg viewBox="0 0 400 1000" aria-hidden="true">${Array.from({ length: 20 }, (_, i) => {
  const y = i * 50, l = i % 2 === 0;
  return `<path d="M${l ? 60 : 200} ${y + 6}L${l ? 200 : 340} ${y + 30}v18L${l ? 60 : 200} ${y + 24}z" fill="${l ? '#f3ecec' : '#cfc8da'}"/>`;
}).join('')}<path d="M188 0h24v1000h-24z" fill="#e6dfe6"/><path d="M204 0h8v1000h-8z" fill="#b5aec6"/></svg>`;
const LEAF = (() => {
  const p = (x: number, y: number) => `<path d="M${x} ${y}h108v132H${x}z" fill="#5a3c2c"/><path d="M${x + 8} ${y + 8}h92v116H${x + 8}z" fill="#7c573c"/><path d="M${x + 54} ${y + 24}l26 42-26 42-26-42z" fill="#b98a4c"/><circle cx="${x + 54}" cy="${y + 66}" r="11" fill="#5a3c2c"/>`;
  return `<svg viewBox="0 0 300 900" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0h300v900H0z" fill="#432b22"/>${[24, 196, 368, 540, 712].map((y) => p(30, y) + p(162, y)).join('')}</svg>`;
})();

/** 絵を出し、その裏で move を終わらせる */
export async function passa(j: Journey, kind: Kind, move: () => Promise<unknown>, least = LEAST): Promise<void> {
  const { app } = j, { cam } = app.stage.rig, door = kind === 'dentro' || kind === 'fuori' || kind === 'aperto', t0 = performance.now(), list = SAY[kind];
  const face = h('img', { src: faceUrl('frank', list[0].face), alt: '' }), say = h('p', { role: 'status' }, phrase(list[0].text));
  const el = h('div', { class: `milano-passa ${kind}${app.save.data.settings.calm ? ' calm' : ''}`, data: fresh() },
    door ? h('div', { class: 'mp-door' }, h('div', { class: 'mp-glow' }), h('div', { class: 'mp-leaf l', html: LEAF }), h('div', { class: 'mp-leaf r', html: LEAF }))
      : [h('div', { class: 'mp-sky', html: FAR + MID }), h('div', { class: 'mp-stair', html: STEP })],
    h('div', { class: 'mp-frank' }, face), h('div', { class: 'mp-card' }, say));
  app.ui.append(el);
  if (door) app.audio.sfx('stone', { gain: 0.7, rate: 0.7 });
  const steps = window.setInterval(() => app.audio.sfx('step_stone', { gain: 0.4 }), door ? 620 : 300);
  const later = list.slice(1).map((l) => window.setTimeout(() => (say.replaceChildren(phrase(l.text)), (face.src = faceUrl('frank', l.face))), l.at)), mask = cam.layers.mask;
  try {
    await wait(280);
    j.scene();
    cam.layers.mask = 0; // 絵のうしろの街は描かない
    const go = move();
    await Promise.all([go, wait(least - (performance.now() - t0))]);
  } finally {
    cam.layers.mask = mask;
    later.forEach(clearTimeout);
    clearInterval(steps);
  }
  await leave(el, 420);
}
/** 絵を見せながら、to へ歩いて移る */
export const vai = (j: Journey, kind: Kind, to: P3, also: () => Promise<unknown> = () => Promise.resolve()): Promise<void> => passa(j, kind, async () => {
  await j.moveTo(to);
  await also();
});
