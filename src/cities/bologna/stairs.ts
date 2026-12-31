// 塔の階だん。てっぺんとの行き来で待つ間、手すりの向こうを、フランクが498段かぞえながら登る（下りる）。
import type { Journey } from '../journey';
import { h, leave, wait } from '../../ui/dom';
import { phrase } from '../../ui/phrase';
import { faceUrl } from '../../ui/talk';

/** アジネッリの塔の、中の階だんの数 */
export const STEPS = 498;
/** すぐに用意ができても、この長さは見せる(ms)。一瞬だけ出ると、画面のきずに見える */
const LEAST = 1900;

/** 用意に何秒かかるかは、前もって分からない。はじめは速く、だんだんゆっくりにして、終わりの手前で待つ */
export const reached = (ms: number): number => Math.floor(STEPS * 0.96 * (1 - Math.exp(-ms / 1500)));

type Face = 'smile' | 'win' | 'in-check';
/** 登った（下りた）段の数で変わる、フランクのひとこと */
export function cry(n: number, up: boolean): { face: Face; text: string } {
  if (!up) return n < 200 ? { face: 'smile', text: '塔を、おりています…' } : n < 440 ? { face: 'in-check', text: 'ぐるぐる、目がまわるう' } : { face: 'win', text: '地面が見えてきた！' };
  return n < 249 ? { face: 'smile', text: '塔を、のぼっています…' } : n < 440 ? { face: 'in-check', text: 'ふう、ふう。まだ半分！？' } : { face: 'win', text: 'もうすぐ、てっぺん！' };
}

// 手すり。1段は 60×36。くり返しの1つ分だけずらして、いつまでも続いて見せる
const W = 60, H = 36, N = 30;
const each = (f: (x: number, y: number) => string): string => Array.from({ length: N }, (_, i) => f(i * W, (N - 1 - i) * H)).join('');
const line = (y: number, w: number, c: string): string => `<path d="M0 ${N * H + y}L${N * W} ${y}" stroke="${c}" stroke-width="${w}"/>`;
const RAIL = `<svg viewBox="0 0 ${N * W} ${N * H + 400}" width="${N * W}" height="${N * H + 400}" aria-hidden="true">${
  each((x, y) => `<path d="M${x} ${y + 170}h${W + 1}v900h-${W + 1}z" fill="#8a5230"/><path d="M${x} ${y + 170}h${W + 1}v10h-${W + 1}z" fill="#d99a5b"/><path d="M${x} ${y + 180}h6v${H}h-6z" fill="#6c3d23"/>`)
}${each((x, y) => `<path d="M${x + 24} ${y + 22}h12v150h-12z" fill="#b87642"/><path d="M${x + 24} ${y + 22}h4v150h-4z" fill="#dda066"/>`)}${line(18, 22, '#8a5230')}${line(13, 12, '#e0a469')}</svg>`;
// 壁の小窓。外は、夕方の空
const WINDOW = '<svg viewBox="0 0 110 170" width="110" height="170" aria-hidden="true"><path d="M0 170V55a55 55 0 0 1 110 0v115z" fill="#d9a878"/><path d="M14 158V56a41 41 0 0 1 82 0v102z" fill="#f7b58a"/><path d="M14 100V56a41 41 0 0 1 82 0v44z" fill="#c79ac8"/><path d="M14 158v-30l22-12 20 10 18-14 22 12v34z" fill="#c4603c"/><path d="M4 158h102v12H4z" fill="#eac297"/></svg>';

/** 絵を出し、その裏で move を終わらせる。失敗のことわりは、この絵の上に出る */
export async function stairs(j: Journey, up: boolean, move: () => Promise<void>): Promise<void> {
  const { app } = j, t0 = performance.now();
  const faces = (['smile', 'in-check', 'win'] as const).map((f) => h('img', { src: faceUrl('frank', f), alt: '', data: { f } }));
  const say = h('p', { role: 'status' }), num = h('b', null, '0'), bar = h('i');
  const el = h('div', { class: `bologna-stairs${up ? '' : ' down'}${app.save.data.settings.calm ? ' calm' : ''}`, id: 'stairs' },
    h('div', { class: 'bs-wall' }, [0, 1, 2, 3].map(() => h('div', { html: WINDOW }))),
    h('div', { class: 'bs-frank' }, faces),
    h('div', { class: 'bs-rail', html: RAIL }),
    h('div', { class: 'bs-card' }, say, h('div', { class: 'bs-count', 'aria-hidden': 'true' }, num, h('small', null, ` / ${STEPS}段`)), h('div', { class: 'bs-bar' }, bar)));
  let was = '';
  const show = (n: number) => {
    const c = cry(n, up);
    num.textContent = String(n);
    bar.style.transform = `scaleX(${n / STEPS})`;
    if (c.text === was) return;
    was = c.text;
    say.textContent = phrase(c.text);
    for (const f of faces) f.classList.toggle('on', f.dataset.f === c.face);
  };
  show(0);
  app.ui.append(el);
  let n = 0;
  const count = window.setInterval(() => show((n = reached(performance.now() - t0))), 60);
  try {
    await wait(260); // 絵が出きってから、うしろを替える
    await Promise.all([move(), wait(LEAST)]);
  } finally {
    clearInterval(count);
  }
  for (let k = 1; k <= 6; k++) {
    show(Math.round(n + ((STEPS - n) * k) / 6));
    await wait(45);
  }
  await wait(240);
  await leave(el, 320);
}
