// 朝の列車。窓の外を、街がさかさまの順に流れていく。ボールは窓から窓へ、つぎの子へ。その下を、名前がのぼっていく。
// 動きは CSS の transform だけ。さいごは、ローマの庭の塀の、チョークのゴール。
import type { Journey } from '../journey';
import { h, leave, wait } from '../../ui/dom';
import { phrase } from '../../ui/phrase';
import { faceUrl } from '../../ui/talk';

export interface Fermata { city: string; name: string; who: string; say: string; sky: [string, string]; art: string }
const S = (d: string, c: string, more = ''): string => `<path d="${d}" fill="${c}" ${more}/>`;
const casa = (x: number, w: number, t: number, c: string): string => S(`M${x} 300V${300 - t}h${w}V300z`, c) + S(`M${x - 5} ${300 - t}h${w + 10}l-8-14H${x + 3}z`, '#c4603f') + Array.from({ length: Math.floor(t / 42) }, (_, i) => S(`M${x + w * 0.22} ${312 - t + i * 40}h11v18h-11zM${x + w * 0.62} ${312 - t + i * 40}h11v18h-11z`, '#5b6a86')).join('');
/** 来た道の、さかさまの順 */
export const FERMATE: readonly Fermata[] = [
  { city: 'トリノ', name: 'ジャンルイジ', who: 'gianluigi', say: '……よい旅だった。', sky: ['#9cc3e8', '#fbe6cc'], art: S('M0 210l90-60 50 30 80-80 70 60 60-40 90 80 60-30 100 60v80H0z', '#dfe9f4') + casa(40, 90, 80, '#ead9b6') + casa(400, 110, 92, '#e0c9a0') + S('M225 300v-74h110v74zM238 226v-24h84v24zM242 202c0-52 22-72 34-86h8c12 14 34 34 34 86zM274 116v-18h12v18zM277 98l3-56 3 56z', '#8a949b') },
  { city: 'ヴェネツィア', name: 'リーノ', who: 'rino', say: 'また、競走しようぜ！', sky: ['#7fc4e6', '#ffe9d0'], art: casa(20, 80, 130, '#f2a48c') + casa(108, 70, 100, '#f7dfa6') + casa(400, 90, 140, '#e2694a') + casa(498, 60, 104, '#a9cdb0') + S('M190 300v-20q100-86 200 0v20h-26q-74-62-148 0z', '#fff6e6') + S('M0 286h600v14H0z', '#3aa0a8') },
  { city: 'ボローニャ', name: 'マルコ', who: 'marco', say: '腹がへったら、\nいつでも来い！', sky: ['#8fb9e0', '#ffdcc0'], art: casa(30, 150, 84, '#d2694a') + casa(380, 170, 90, '#c95f42') + S('M236 300V60h26v240z', '#a9522f') + S('M290 300l12-150h34l-6 150z', '#b9623c') + S('M232 60h34v-12h-34z', '#8a3f26') },
  { city: 'フィレンツェ', name: 'アーレ', who: 'ale', say: 'また、絵を\nかきにおいで。', sky: ['#f0a9a0', '#ffe3b8'], art: S('M0 240q150-60 300-20t300-20v100H0z', '#8fae7c') + casa(40, 110, 66, '#f0d9a6') + casa(420, 130, 70, '#e8c48c') + S('M210 300v-64h180v64z', '#f7efdc') + S('M226 236c4-64 40-96 74-96s70 32 74 96z', '#c4512d') + S('M290 140h20v-22h-20zM296 118l4-20 4 20z', '#f7efdc') + S('M176 300V150h26v150z', '#f7efdc') },
  { city: 'ナポリ', name: 'ファビオ', who: 'fabio', say: 'いつでも、輪に入れ！', sky: ['#6fb6ea', '#ffe6c0'], art: S('M80 270q90-20 140-100 20-24 44-6 14 12 34-4 26-16 50 16 60 80 170 94z', '#7d86a8') + S('M0 262h600v38H0z', '#3f86c4') + casa(10, 80, 78, '#f4c86a') + casa(470, 100, 90, '#ef8f6a') },
  { city: 'バーリ', name: 'ルカ', who: 'luca', say: 'また、海で遊ぼうね！', sky: ['#58b0ee', '#fff2d8'], art: S('M0 236h600v64H0z', '#2f8fce') + S('M0 262q75-12 150 0t150 0 150 0 150 0v38H0z', '#4fb0de') + casa(20, 100, 74, '#fff6e6') + casa(130, 70, 56, '#f7ecd2') + S('M440 300l10-150h34l10 150z', '#fffaf0') + S('M446 190h42l2 28h-46z', '#d23f3a') + S('M450 150h34v-24h-34zM446 126h42l-21-18z', '#d23f3a') },
];
const ROMA = `${S('M0 300v-70q80-30 160-8t170-14 270 16v76z', '#7fa06a')}${S('M170 300V176q130-46 260 0v124z', '#e6c79a')}${[0, 1, 2, 3, 4, 5].map((i) => S(`M${190 + i * 38} 300v-34a13 13 0 0 1 26 0v34zM${190 + i * 38} 244v-24a13 13 0 0 1 26 0v24z`, '#a87850')).join('')}`;

/** 名前がのぼっていく。役・名前の順。はじめは、題名と副題 */
export const NOMI: readonly (readonly [string, readonly string[]])[] = [
  ['', ['フランクチェス', 'あの夏のイタリア']],
  ['旅をしたひと', ['フランク']],
  ['旅で会ったひと', ['ルカ', 'ファビオ', 'アーレ', 'マルコ', 'リーノ', 'ジャンルイジ', 'アンドレア']],
  ['兄', ['ダニエレ']],
  ['ねこたち', ['ティト', 'アドリアーノ', 'ビチェ', 'トレット', 'レモ', 'トラム', 'そして、街じゅうの屋根の上のみんな']],
  ['とまった駅', ['ローマ', 'バーリ', 'ナポリ', 'フィレンツェ', 'ボローニャ', 'ヴェネツィア', 'トリノ', 'ミラノ']],
  ['歩いたマス', ['8つ']],
  ['一局の相手をしてくれたひと', ['あなた']],
];
/** 街1つの長さ(ミリ秒)と、さいごの1枚の長さ */
export const TAPPA = 8600, FINE = 9000;

export async function titoli(j: Journey, off: AbortSignal): Promise<void> {
  const { app } = j, calm = app.save.data.settings.calm;
  const nap = (ms: number) => new Promise<void>((r) => {
    if (off.aborted) return r();
    const t = window.setTimeout(r, ms);
    off.addEventListener('abort', () => (clearTimeout(t), r()), { once: true });
  });
  const land = h('div', { class: 'mt-land' }), ball = h('div', { class: 'mt-ball', html: '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="#fff" stroke="#2b2545" stroke-width="2"/><path d="M20 12l8 6-3 9H15l-3-9zM20 2v10M36 15l-8 3M30 35l-5-8M10 35l5-8M4 15l8 3" fill="#2b2545" stroke="#2b2545" stroke-width="2"/></svg>' });
  const sec = (TAPPA * (FERMATE.length + 1)) / 1000;
  const roll = h('div', { class: 'mt-roll', style: { '--sec': `${sec}s` } }, NOMI.map(([r, l]) => h('section', null, r ? h('small', null, r) : null, ...l.map((x, i) => h(r ? 'p' : i ? 'h3' : 'h2', null, phrase(x))))));
  const frank = h('img', { class: 'mt-frank', src: faceUrl('frank', 'smile'), alt: '' });
  const el = h('div', { class: `milano-titoli${calm ? ' calm' : ''}`, id: 'titoli' }, h('div', { class: 'mt-win' }, land, ball, h('div', { class: 'mt-frame' }), frank), h('div', { class: 'mt-names' }, roll));
  app.ui.append(el);
  app.audio.bgm('milano_fine', 1);
  const scene = (sky: readonly [string, string], art: string, more: HTMLElement | null): HTMLElement => h('div', { class: 'mt-scene', style: { background: `linear-gradient(${sky[0]}, ${sky[1]} 78%)` } }, h('div', { html: `<svg viewBox="0 0 600 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${art}</svg>` }), more);
  let was: HTMLElement | null = null;
  const next = (s: HTMLElement) => {
    land.append(s);
    void s.offsetWidth;
    s.classList.add('on');
    if (was) { const w = was; w.classList.add('off'); setTimeout(() => w.remove(), 1700); }
    was = s;
  };
  for (const [i, f] of FERMATE.entries()) {
    if (off.aborted) break;
    const pal = h('div', { class: 'mt-pal' }, h('img', { src: faceUrl(f.who, 'smile'), alt: '' }), h('p', null, phrase(f.say))), s = scene(f.sky, f.art, pal);
    s.append(h('b', null, f.city));
    next(s);
    await nap(1900);
    ball.className = `mt-ball go${i % 2 ? ' b' : ''}`;
    (pal.firstElementChild as HTMLImageElement).src = faceUrl(f.who, 'win');
    app.audio.sfx('kick_good', { gain: 0.35 });
    frank.src = faceUrl('frank', i % 2 ? 'smile' : 'win');
    await nap(TAPPA - 1900);
  }
  if (!off.aborted) {
    const s = scene(['#6fb6ea', '#ffe6c0'], ROMA, null);
    s.append(h('b', null, 'ローマ'));
    next(s);
    frank.src = faceUrl('frank', 'win');
    await nap(TAPPA - 1200);
  }
  if (!off.aborted) {
    // 庭の東の塀。チョークのゴールと、ボールが1つ
    const w = h('div', { class: 'mt-muro' }, h('div', { html: '<svg viewBox="0 0 600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path d="M0 0h600v900H0z" fill="#4c9fe6"/><path d="M0 330h600v570H0z" fill="#e9b98a"/><path d="M0 318h600v26H0z" fill="#fff1d8"/><path d="M60 420h90M230 500h70M430 410h110M90 590h60M470 620h80M40 700h100" stroke="#d29d6c" stroke-width="7" stroke-linecap="round"/><path d="M166 742V514q0-6 6-6h258q6 0 6 6v228" fill="none" stroke="#fffdf4" stroke-width="9" stroke-linecap="round" stroke-dasharray="46 3 70 2"/><path d="M190 530l220 190M250 520l170 150M190 610l110 110M410 530L190 720M340 520L186 650M418 610L310 718" stroke="#fffdf466" stroke-width="3"/><path d="M0 742h600v158H0z" fill="#c98f62"/><ellipse cx="318" cy="784" rx="40" ry="9" fill="#00000030"/><circle cx="312" cy="752" r="31" fill="#fff" stroke="#2b2545" stroke-width="3"/><path d="M312 738l14 10-5 16h-18l-5-16zM312 721v17M341 743l-15 5M330 777l-9-13M294 777l9-13M283 743l15 5" fill="#2b2545" stroke="#2b2545" stroke-width="3"/></svg>' }), h('p', null, phrase('あの夏、\n空を青くしてくれた、\nすべてのひとへ')));
    el.append(w);
    await nap(FINE);
  }
  await leave(el, off.aborted ? 200 : 900);
  await wait(60);
}
