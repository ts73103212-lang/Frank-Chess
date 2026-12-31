// 絵の前。6匹が席につくと、古い絵とそっくりのながめになる。封をした札。そして、時間が止まる。
import type { Journey } from '../journey';
import { shot } from '../../world/camera';
import { fresh, h, leave, wait } from '../../ui/dom';
import { phrase } from '../../ui/phrase';
import { faceUrl } from '../../ui/talk';
import { NX, SEDIA, TAV, notte } from './notte';

/** 絵とそっくりの構図。縦の画面では、柱の間のずっと手前から */
export const QUADRO = (tall: boolean) => (tall ? shot(NX, 2.3, -114.4, NX, 3.35, -130, 62) : shot(NX, 2.7, -114.6, NX, 2.85, -130, 40));
/** アンドレアの顔へ */
export const VISO = (tall: boolean) => shot(NX, 1.45, TAV.z + (tall ? 1.5 : 1.15), NX, 1.0, SEDIA, tall ? 44 : 36);

/** 5つのことば。読みがな、見える物、アンドレアの一言 */
export const PAROLE = [
  { kanji: '二人', kana: 'ふたり', pic: 'due', say: 'ふたりで、指す。' },
  { kanji: '零和', kana: 'れいわ', pic: 'zero', say: 'きみが得た分だけ、\nわたしが失う。' },
  { kanji: '有限', kana: 'ゆうげん', pic: 'fine', say: 'かならず、終わりが来る。' },
  { kanji: '確定', kana: 'かくてい', pic: 'dado', say: 'さいころは、ない。' },
  { kanji: '完全情報', kana: 'かんぜんじょうほう', pic: 'luce', say: 'かくしごとも、ない。' },
] as const;
/** 1手ずつ進めたときの、指し方の数（OEIS A048987） */
export const NUMERI = ['20', '400', '8,902', '197,281', '4,865,609', '119,060,324'] as const;

const fire = (x: number): string => `<path d="M${x - 9} 130h18v70h-18z" fill="#fff3d6"/><g class="f"><path d="M${x} 82q16 24 0 44q-16-20 0-44z" fill="#ffcf5a"/><path d="M${x} 100q8 14 0 25q-8-11 0-25z" fill="#fff"/></g>`;
const PIC: Record<(typeof PAROLE)[number]['pic'], string> = {
  due: fire(78) + fire(162),
  zero: '<path d="M120 60v130M84 192h72" stroke="#ffcf5a" stroke-width="7" stroke-linecap="round"/><g class="b"><path d="M46 80h148" stroke="#ffcf5a" stroke-width="7" stroke-linecap="round"/><path d="M46 80l-24 54h48zM194 80l-24 54h48z" fill="none" stroke="#ffcf5a" stroke-width="3"/><path d="M18 134h56q-8 22-28 22t-28-22zM166 134h56q-8 22-28 22t-28-22z" fill="#ffe08a"/></g>',
  fine: '<g fill="none" stroke="#ffcf5a" stroke-width="6" stroke-linecap="round"><ellipse cx="82" cy="120" rx="46" ry="30"/><ellipse cx="82" cy="120" rx="40" ry="40"/><ellipse cx="82" cy="120" rx="28" ry="46"/><path class="l" d="M118 146q40 34 62 0t36-20"/></g><circle class="e" cx="216" cy="126" r="7" fill="#fff"/>',
  dado: '<g class="d"><path d="M120 62l52 26v60l-52 28-52-28V88z" fill="#ffe08a"/><path d="M120 62l52 26-52 28-52-28z" fill="#fff3d6"/><path d="M120 116v60l52-28V88z" fill="#e0a83e"/><g fill="#4a3418"><circle cx="120" cy="89" r="6"/><circle cx="86" cy="112" r="6"/><circle cx="102" cy="148" r="6"/><circle cx="146" cy="130" r="6"/></g></g><g class="p" fill="#ffcf5a"><circle cx="90" cy="90" r="4"/><circle cx="150" cy="84" r="5"/><circle cx="120" cy="120" r="4"/><circle cx="96" cy="146" r="5"/><circle cx="148" cy="142" r="4"/></g>',
  luce: `<g>${Array.from({ length: 64 }, (_, i) => `<path d="M${40 + (i % 8) * 20} ${44 + (i >> 3) * 20}h20v20h-20z" fill="${((i % 8) + (i >> 3)) % 2 ? '#9a6a3a' : '#ffe9b8'}"/>`).join('')}</g><path class="s" d="M36 40h168v168H36z" fill="#120c1c"/>`,
};

/** 押されるか、ms たつまで */
const until = (el: HTMLElement, ms: number): Promise<void> => new Promise((r) => {
  const t = window.setTimeout(r, ms);
  el.addEventListener('click', () => (clearTimeout(t), r()), { once: true });
});

/** 糸が枝分かれして、天井まで広がる。おわりに1本だけのこる */
function albero(cv: HTMLCanvasElement, calm: boolean): { stop(): void; one(): void } {
  const W = (cv.width = Math.min(900, cv.clientWidth * 1.5) | 0), H = (cv.height = (W * cv.clientHeight) / Math.max(1, cv.clientWidth) | 0), c = cv.getContext('2d')!;
  type Ramo = { x: number; y: number; u: number; v: number; d: number; main: boolean };
  let layer: Ramo[] = [{ x: W / 2, y: H * 0.8, u: W / 2, v: H * 0.8, d: 0, main: true }];
  const all: Ramo[] = [], kids = [9, 5, 4, 3, 2];
  kids.forEach((n, d) => {
    const next: Ramo[] = [];
    layer.forEach((p) => {
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5) / n - 0.5, wide = [0.9, 0.34, 0.2, 0.13, 0.09][d] * W, main = p.main && i === (n >> 1) + (d % 2 ? 0 : 1) - (d === 0 ? 1 : 0);
        next.push({ x: p.u, y: p.v, u: p.u + k * wide * (1 + Math.random() * 0.4), v: H * (0.8 - [0.17, 0.33, 0.48, 0.62, 0.74][d]) + (Math.random() - 0.5) * H * 0.07, d, main });
      }
    });
    if (!next.some((q) => q.main)) next[next.length >> 1].main = true;
    all.push(...next);
    layer = next;
  });
  let raf = 0, one = 0, on = true;
  const t0 = performance.now();
  const draw = () => {
    if (!on) return;
    const now = performance.now(), t = calm ? 9 : (now - t0) / 760, gone = one ? Math.min(1, (now - one) / 420) : 0;
    c.clearRect(0, 0, W, H);
    for (const r of all) {
      const k = Math.max(0, Math.min(1, t - r.d * 0.92)), a = r.main ? 1 : (0.62 - r.d * 0.09) * (1 - gone);
      if (!k || a <= 0) continue;
      const x = r.x + (r.u - r.x) * k, y = r.y + (r.v - r.y) * k;
      c.globalAlpha = a;
      c.strokeStyle = r.main && one ? '#fff0c0' : '#ffcf5a';
      c.lineWidth = r.main && one ? 4 : Math.max(0.7, 2.6 - r.d * 0.45);
      c.beginPath(), c.moveTo(r.x, r.y), c.quadraticCurveTo(r.x, (r.y + y) / 2, x, y), c.stroke();
      if (r.d === 4 && k >= 1) c.fillStyle = '#fff6d8', c.beginPath(), c.arc(x, y, 1.6, 0, 7), c.fill();
    }
    raf = requestAnimationFrame(draw);
  };
  draw();
  return { stop: () => ((on = false), cancelAnimationFrame(raf)), one: () => (one = performance.now()) };
}

/** 止まった時間の中の、長い話 */
export async function gioco(j: Journey): Promise<void> {
  const { app } = j, calm = app.save.data.settings.calm, n = notte;
  const word = h('div', { class: 'mg-word' }), say = h('p', { class: 'mg-say', role: 'status' }), row = h('div', { class: 'mg-row', 'aria-hidden': 'true' });
  const cv = h('canvas', { 'aria-hidden': 'true' }), num = h('div', { class: 'mg-num' }), face = h('img', { class: 'mg-face', src: faceUrl('andrea', 'check'), alt: '' });
  const el = h('div', { class: `milano-gioco${calm ? ' calm' : ''}`, id: 'gioco', data: fresh() }, cv, face, num, word, say, row);
  app.ui.append(el);
  const speak = (t: string) => {
    say.replaceChildren(phrase(t));
    app.blip('andrea');
  };
  try {
    for (const p of PAROLE) {
      word.replaceChildren(h('div', { class: `pic ${p.pic}`, html: `<svg viewBox="0 0 240 220" aria-hidden="true">${PIC[p.pic]}</svg>` }), h('div', { class: 'kan' }, h('ruby', null, p.kanji, h('rt', null, p.kana))));
      speak(p.say);
      app.audio.sfx('milano_parola');
      await until(el, 5200);
      row.append(h('span', null, p.kanji));
    }
    word.replaceChildren(h('p', { class: 'long' }, phrase('二人・零和・有限・\n確定・完全情報\nゲーム')));
    speak('だから、この盤の答えは、\nはじめから、どこかにある。');
    await until(el, 6000);
    // 糸
    word.replaceChildren(), row.replaceChildren(), say.replaceChildren();
    el.classList.add('fili');
    const a = albero(cv, calm);
    for (const [i, x] of NUMERI.entries()) {
      num.replaceChildren(h('small', null, `${i + 1}手先`), h('b', null, x), h('small', null, '通り'));
      app.audio.sfx('milano_filo', { gain: 0.35, rate: 0.8 + i * 0.12 });
      await wait(calm ? 420 : 720);
    }
    speak('数えきれないほど多い。\nでも、限りはある。');
    await until(el, 5200);
    a.one();
    num.replaceChildren(), say.replaceChildren();
    app.audio.sfx('milano_filo', { gain: 1, rate: 0.6 });
    await wait(900);
    el.classList.add('occhi');
    speak('……わたしには、\nもう、見えている。');
    await until(el, 5200);
    a.stop();
  } finally {
    if (n) n.frozen = false;
    await leave(el, 420);
  }
}

/** 席についている間は、歩く係に、いすから押し出させない。歩きにもどったら、ひとりでに元どおり */
function sit(j: Journey): void {
  const on = j.walking, w = on.walker, up = w.update;
  w.update = (dt, x, z) => {
    if (on.busy) return;
    w.update = up;
    w.update(dt, x, z);
  };
}

/** 一局の前の場面。席につく → 絵とそっくり → 封をした札 → 止まった時間 */
export async function prologo(j: Journey): Promise<void> {
  const { app } = j, { stage } = app, n = notte!, f = stage.frank, a = stage.actor('andrea')!;
  n.staged = true;
  try {
    app.audio.bgm(null, 1.2);
    await app.veil(true, 420, true);
    await n.invita().catch(() => undefined);
    n.siedi();
    n.trono(a);
    n.candles = 2;
    sit(j);
    f.stopShot();
    f.place(TAV.x, TAV.z + 1.06, Math.PI, 0.295);
    f.setPose('sit_idle', 0);
    f.setVisible(true);
    f.lookAt = a, a.lookAt = f;
    stage.rig.to(QUADRO, 0);
    await app.settle(900);
    await app.veil(false, 900, true);
    app.audio.sfx('fire', { gain: 0.5 });
    await wait(2600); // 絵とそっくりのながめ。だれも、しゃべらない
    stage.rig.to((tall) => (tall ? shot(NX + 1.5, 2.15, -124, NX + 0.05, 1.05, SEDIA, 52) : shot(NX + 1.5, 1.9, -124.1, NX + 0.05, 1.05, SEDIA, 42)), 2.8);
    await wait(1500);
    const seal = h('div', { class: 'milano-carta seal', 'aria-hidden': 'true' }, h('div', null, h('i')));
    await app.converse([
      { who: 'frank', face: 'thinking', text: '……みんな、いる。\n絵と、おんなじだ。' },
      { who: 'andrea', face: 'smile', text: '……来たね。' },
      { who: 'andrea', face: 'thinking', text: 'この一局の、終わりかたを\n書いておいた。', act: () => (app.ui.append(seal), app.audio.sfx('paper')) },
      { who: 'andrea', face: 'smile', text: 'すんだら、\n開けてごらん。' },
      { who: 'frank', face: 'check', text: '……うん。', act: () => void leave(seal, 240) },
    ]);
    seal.remove();
    stage.rig.to(VISO, 1.8);
    setTimeout(() => n.staged && f.setVisible(false), 900); // 顔に寄る。フランクの後ろ頭が、手前をふさがないように
    await wait(1700);
    n.frozen = true;
    app.timeScale = 0;
    app.audio.sfx('milano_filo', { rate: 0.5 });
    await app.converse([
      { who: 'andrea', face: 'thinking', text: 'きみは、知っているかい。' },
      { who: 'andrea', face: 'check', text: 'チェスは、\n二人零和有限確定\n完全情報ゲームなのを。' },
      { who: 'frank', face: 'in-check', text: 'ふ、ふたり、れい……？' },
    ]);
    await gioco(j);
  } finally {
    app.timeScale = 1;
    n.frozen = n.staged = false;
    f.lookAt = a.lookAt = null;
    f.setVisible(true);
  }
}
