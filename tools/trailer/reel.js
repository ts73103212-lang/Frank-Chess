// 予告編の編集台。n こまめの1枚を、撮った絵・文字・図から組み立てる。1拍 = 16こま（30こま/秒）
import { CITIES, mapSvg, mapXY } from './city.js';

const B = 16, TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k;
const ease = (k) => k * k * (3 - 2 * k), out = (k) => 1 - (1 - clamp(k)) ** 3, back = (k) => { k = clamp(k) - 1; return 1 + 2.2 * k * k * k + 1.2 * k * k; };
const ramp = (n, a, b) => clamp((n - a) / (b - a));
const pad = (i) => String(i).padStart(4, '0');
const INK = '#1c2a5a';

// ---- 絵の並び。[始まる拍, 長さの拍, カット, 何こまめから]
const CITY = ['roma', 'bari', 'napoli', 'firenze', 'bologna', 'venezia', 'torino', 'milano'];
// 友だち。街の順には、ならべない。名前も出さず、影と、首の駒と、ひとことだけ（だれなのかは、遊ぶ人のおたのしみ）。[呼び名, 首の駒, せりふ, 色, 犬の側]
const PAL = [
  ['marco', '深紅のビショップ', 'おれは、駒を\n惜しまんぞ！', '#c04a60', -1],
  ['andrea', '金のクイーン', '知らない手を、\n見せてほしい。', '#c9922a', 1],
  ['rino', '緑のポーン', 'おれの手は、1回じゃ、\n終わらないぜ！', '#3f9a68', -1],
  ['fabio', '銀のルーク', '仲間をそろえるのが\n先だ。', '#7f90a3', 1],
  ['ale', '紫のナイト', 'いちばん美しい手で、\nおいで。', '#8b63c4', -1],
  ['gigi', '青いキング', '最後の一手まで、\nあきらめん。', '#4674d6', 1],
  ['luca', '赤いルーク', 'ぼくのクイーン、\nすっごく速いよ！', '#e0604e', -1],
];
/** 「？」が、駒に変わるこま */
const POP = 9;
/** 街を消して撮った、すけた絵 */
const CLEAR = /^(p_(?!frank)|[kqe]_|t_|c_promo)/;
const DARK = ['q_gigi', 'q_luca', 'q_rino', 'q_andrea', 'q_marco', 'q_ale', 'q_fabio'];
const CUTS = [
  [0, 9, 'o_pawn', 0], [9, 3, 'o_ears', 0], [12, 6, 'o_bro', 8], [18, 6, 'o_walk', 0],
  [24, 6, 'MAP', 0],
  ...CITY.map((c, i) => [30 + 3 * i, 3, c, 0]),
  [54, 3, 'p_line', 0], ...PAL.map((p, i) => [57 + 3 * i, 3, 'p_' + p[0], 0]), [78, 3, 'p_frank', 0],
  [81, 9, 'PHONE', 0], [90, 4.5, 'g_check', 0], [94.5, 4.5, 'g_mate', 0],
  [99, 9, 'l_special', 7],
  [108, 3, 'd_books', 0], [111, 3, 'd_cat', 0],
  [114, 4, 't_walk', 0], [118, 3, 'SHADE', 0], [121, 2, 't_move', 0],
  ...DARK.map((q, i) => [123 + i, 1, q, 2]),
  [130, 5, 't_frank', 0], [135, 4, 'c_promo', 0], [139, 15, 'c_frank', 0], [154, 6, 's_radio', 0],
].map(([a, l, src, off]) => ({ a: a * B, b: (a + l) * B, src, off }));
export const TOTAL = 160 * B;

// ---- 文字
/** 1字ずつ、少し下から出てくる文字 */
function text(n, a, b, str, { size = 72, cls = '', gap = 1.1, leave = 9, rise = 26, stroke = 0 } = {}) {
  if (n < a || n >= b) return '';
  let i = 0;
  const body = [...str].map((c) => {
    if (c === '\n') return '<br>';
    const k = out((n - a - i++ * gap) / 9);
    return `<span class="ch" style="opacity:${k.toFixed(3)};transform:translateY(${((1 - k) * rise).toFixed(2)}px)">${c}</span>`;
  }).join('');
  const o = 1 - ramp(n, b - leave, b);
  const inner = `<span class="${cls}" style="font-size:${size}px;opacity:${o.toFixed(3)}${stroke ? `;-webkit-text-stroke:${stroke}px ${INK};paint-order:stroke fill` : ''}">${body}</span>`;
  return inner;
}
const at = (x, y, html, align = 'center') => `<div class="at" style="left:${x}px;top:${y}px;transform:translate(${align === 'center' ? '-50%' : align === 'right' ? '-100%' : '0'},-50%);text-align:${align}">${html}</div>`;
const say = (n, a, b, str, o = {}) => { const t = text(n, a, b, str, { cls: 'say', size: 70, ...o }); return t && at(o.x ?? 960, o.y ?? 930, t, o.align); };

const PAWN = (s, fill = '#fffaf0', line = INK) => `<svg class="pw" width="${s}" height="${s * 1.25}" viewBox="0 0 40 50"><path d="M20 3a9 9 0 0 1 6.200 15.500c1.400.5 2.300 1.500 2.300 2.800 0 1.400-1 2.300-2.500 2.600.6 7 3.200 11 6.500 14.600 1.300 1.400 2 2.700 2 4.300V46a2 2 0 0 1-2 2h-25a2 2 0 0 1-2-2v-3.200c0-1.600.7-2.900 2-4.300C10.800 34.900 13.400 30.900 14 23.900c-1.500-.3-2.500-1.200-2.500-2.600 0-1.300.9-2.300 2.300-2.800A9 9 0 0 1 20 3z" fill="${fill}" stroke="${line}" stroke-width="2.600" stroke-linejoin="round"/></svg>`;

// ---- 8つのマス。街が変わるたび、ポーンが1マス進む
function track(n) {
  const a = 30 * B, b = 54 * B;
  if (n < a - 4 || n >= b) return '';
  const S = 74, k = (n - a) / (3 * B), i = clamp(Math.floor(k), 0, 7), u = clamp((n - a - i * 3 * B) / 9);
  const from = i === 0 ? -1 : i - 1, x = mix(from, i, ease(u)) * S + S / 2, hop = Math.sin(u * Math.PI) * 52, squash = n - a - i * 3 * B >= 9 ? 1 - 0.16 * Math.exp(-(n - a - i * 3 * B - 9) / 3) : 1;
  const sq = CITIES.map((_, j) => {
    const on = j < i || (j === i && u >= 1), last = j === 7 && on;
    return `<i style="left:${j * S}px;width:${S}px;height:${S}px;background:${last ? '#ffcf4d' : on ? '#f0801f' : j % 2 ? '#e9d9b8' : '#9c6844'}">${j + 1}</i>`;
  }).join('');
  const enter = out(ramp(n, a - 4, a + 8));
  return `<div class="track" style="width:${S * 8}px;height:${S}px;left:${1920 - 96 - S * 8}px;top:${mix(1120, 936, enter)}px">${sq}<div class="hopper" style="left:${x}px;transform:translate(-50%,${-hop}px) scale(${2 - squash},${squash})">${PAWN(58)}</div></div>`;
}
function city(n, i) {
  const a = (30 + 3 * i) * B, t = n - a, c = CITIES[i], k = back(t / 9), o = 1 - ramp(t, 44, 48);
  const num = `<div class="num" style="transform:scale(${Math.max(0, back((t + 1) / 8))}) rotate(-5deg)">${i + 1}</div>`;
  return `<div class="city" style="opacity:${o}">${num}<div class="nm"><small style="opacity:${out((t - 3) / 8)}">${c.latin}</small><b style="transform:translateX(${(1 - k) * -70}px);opacity:${out(t / 5)}">${c.name}</b></div></div>`;
}
/** 市松の舞台。友だちごとに色を替える */
const stage = (t, col, turn = 1) => `<div class="board" style="background:${col};transform:translate(${-t * 0.9 * turn}px,${t * 0.5}px) rotate(${-8 * turn}deg) scale(1.15)">${Array.from({ length: 15 * 9 }, (_, i) => { const x = i % 15, y = Math.floor(i / 15); return (x + y) % 2 ? `<i style="left:${x * 160 - 200}px;top:${y * 160 - 180}px;background:#ffffff1c"></i>` : ''; }).join('')}</div>`;
/** 7匹の影 */
function line(n, img) {
  const t = n - 54 * B;
  return stage(t, '#e98a3c') + `<div class="glow"></div><img class="shot sil" src="${img('p_line', t)}" style="transform-origin:50% 100%;transform:translateX(-12px) scale(.92)">`
    + at(960, 190, text(n, 54 * B + 3, 57 * B, 'どの街で、だれに会える？', { cls: 'say', size: 108, leave: 1, gap: 0.9 }));
}
function pal(n, i, img) {
  const a = (57 + 3 * i) * B, t = n - a, u = t - POP, [id, piece, words, col, side] = PAL[i], k = out(u / 8), left = side > 0, cx = left ? 440 : 1480, ox = left ? 1330 : 590;
  const size = u < 0 ? mix(0.9, 0.97, out(t / POP)) : 1 + 0.06 * Math.exp(-u / 4) + 0.0006 * u, half = piece.length * 48 + 76, off = (left ? -1 : 1) * (1 - k) * 900;
  const dog = `<img class="shot sil" src="${img('p_' + id, t)}" style="transform-origin:${ox}px 1090px;transform:scale(${size.toFixed(4)})">`;
  if (u < 0) return stage(t, '#27305f', side) + `<div class="spot" style="left:${ox - 900}px;background:radial-gradient(circle, ${col} 0%, ${col}88 32%, transparent 66%)"></div>` + dog
    + at(cx, 420, `<span class="say" style="font-size:440px;transform:scale(${back(t / 7)}) rotate(${-side * 6}deg)">？</span>`);
  // 影は、影のまま。となりに、首の駒が立つ
  return stage(t, col, side) + `<div class="disc" style="left:${cx - 330}px;transform:scale(${back(u / 9)})"></div>` + dog
    + `<div class="band" style="${left ? `left:-200px;width:${cx + half + 200}px` : `left:${cx - half}px;width:${1920 - cx + half + 200}px`};transform:translateX(${off}px) skewX(-9deg)"></div>`
    + `<img class="shot gem" src="${img('k_' + id, Math.min(u, 41))}" style="transform-origin:960px 1045px;transform:translate(${cx - 960}px,${668 - 1045}px) scale(${((piece.endsWith('ルーク') ? 0.6 : 0.66) * mix(0.35, 1, back(u / 9))).toFixed(4)})">`
    + at(cx, 738, `<b class="men" style="opacity:${clamp(u / 3)};transform:translateX(${off * 0.7}px)">${piece}</b>`)
    + at(cx, 910, text(n, a + POP + 3, a + 200, `「${words}」`, { cls: 'say', size: 62, gap: 0.6, leave: 1 }));
}

// ---- 相手の席。影は、拍の半分ごとに、べつのだれかになる
const SEAT = (t, k = 1) => `<div class="deep"></div><div class="halo" style="opacity:${k}"></div>`;
function shade(n, img) {
  const t = n - 118 * B, s = Math.floor(t / 6), id = DARK[(s * 3) % 7], u = t % 6;
  return SEAT(t, 0.75 + 0.25 * Math.sin(t / 5)) + `<img class="shot black" src="${img(id, 2 + (t % 24))}" style="transform-origin:960px 620px;transform:scale(${(0.86 + 0.0012 * t + 0.03 * Math.exp(-u / 1.5)).toFixed(4)});filter:url(#night) blur(${u < 1 ? 5 : 1.2}px)">`;
}

// ---- 地図。ポーンが、8つの街を1つずつ
let MAP;
function map(n) {
  const t = n - 24 * B;
  if (!MAP) MAP = mapSvg('', []).replace(/<path d="M[\d.]+ [\d.]+Q[\d. ]+" fill="none" stroke="#[0-9a-f]+" stroke-width="[\d.]+" stroke-dasharray="1 5"[^>]*>/g, '').replace(/<path d="M0 60Q[^>]*>|<path d="M370 150Q[^>]*>/g, '');
  const pts = CITIES.map((c) => mapXY(c.lon, c.lat)), K = 2.72, go = clamp((t - 10) / 66) * 7, j = Math.min(6, Math.floor(go)), u = clamp((go - j) / 0.72);
  const bow = (a, b, k) => { const mx = (a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.14, my = (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.14; return [(1 - k) ** 2 * a[0] + 2 * k * (1 - k) * mx + k * k * b[0], (1 - k) ** 2 * a[1] + 2 * k * (1 - k) * my + k * k * b[1]]; };
  let rail = '';
  for (let i = 0; i <= j && t > 10; i++) { const m = i < j ? 1 : ease(u); let d = ''; for (let q = 0; q <= 14; q++) { const p = bow(pts[i], pts[i + 1], (q / 14) * m); d += `${q ? 'L' : 'M'}${p[0].toFixed(2)} ${p[1].toFixed(2)}`; } rail += `<path d="${d}" fill="none" stroke="#d33d2c" stroke-width="2.600" stroke-dasharray="0.100 6" stroke-linecap="round"/>`; }
  const p = bow(pts[j], pts[j + 1], ease(u)), hop = Math.sin(u * Math.PI) * 15;
  const dots = CITIES.map((c, i) => { const seen = i === 0 || go >= i - 0.3; const pop = i === 0 ? 1 : back((go - i + 0.3) * 2.2); return seen ? `<circle cx="${pts[i][0]}" cy="${pts[i][1]}" r="${(6.4 * clamp(pop, 0, 1.3)).toFixed(2)}" fill="#d33d2c" stroke="#fffaf0" stroke-width="1.800"/>` : ''; }).join('');
  const pw = `<g transform="translate(${p[0] - 17} ${p[1] - 41 - hop}) scale(.85)">${PAWN(40).replace(/<\/?svg[^>]*>/g, '')}</g>`;
  const svg = MAP.replace('<g><circle', `${rail}<g><circle`).replace('</svg>', `${dots}${pw}</svg>`).replace('<svg ', `<svg width="${370 * K}" height="${408 * K}" `);
  const z = mix(1, 1.07, ease(t / 96)), zoom = 1 + 9 * ramp(t, 84, 96) ** 3, roma = pts[0];
  const ox = 820 + roma[0] * K, oy = -20 + roma[1] * K;
  return `<div class="paper" style="transform-origin:${ox}px ${oy}px;transform:scale(${z * zoom})"><div class="sea"></div><div class="mp" style="left:820px;top:-20px;width:${370 * K}px">${svg}</div></div>`
    + at(120, 470, text(n, 24 * B + 6, 24 * B + 88, 'フランクは、', { cls: 'say', size: 74, leave: 6 }), 'left')
    + at(112, 610, text(n, 24 * B + 16, 24 * B + 88, '8つの街へ。', { cls: 'say', size: 156, leave: 6, gap: 1.6 }), 'left');
}

// ---- スマホの画面
function phone(n, img) {
  const a = 81 * B, t = n - a, two = t >= 72, s = two ? t - 72 : t, H = 960, W = H * (390 / 844), k = out(t / 12), slide = two ? out(s / 9) : 1;
  const one = (src, x) => `<img src="${src}" style="left:${x}px;width:${W}px;height:${H}px">`;
  const scr = two ? one(img('g_move', 71), -W * slide) + one(img('g_hint', s), W * (1 - slide)) : one(img('g_move', s), 0);
  const lines = [['はじめてでも、', 'だいじょうぶ。', '行ける所が、光る。'], ['こまったら、', '「狙いは？」', '兄ちゃんが、教えてくれる。']][+two], f = a + (two ? 72 : 0), e = f + (two ? 72 : 70);
  return stage(t, '#f08a2c')
    + `<div class="phone" style="left:${1230}px;top:${mix(1100, 60, back(t / 14))}px;width:${W}px;height:${H}px;transform:rotate(${mix(9, 3.2, k) - t * 0.012}deg)"><div class="scr">${scr}</div></div>`
    + at(150, 380, text(n, f + 3, e, lines[0], { cls: 'say', size: 92, leave: 5 }), 'left') + at(150, 530, text(n, f + 9, e, lines[1], { cls: 'say gold', size: 124, leave: 5 }), 'left')
    + at(156, 690, text(n, f + 18, e, lines[2], { cls: 'say', size: 58, leave: 5, gap: 0.8 }), 'left');
}

/** 両目のまん中が、絵のどこにあるか。だれに変わっても、目は画面の同じ所で光る */
const LOOK = { gigi: [967, 460], luca: [1082, 275], rino: [961, 665], andrea: [1071, 486], marco: [980, 387], ale: [1011, 300], fabio: [956, 403] };
/** 暗がりの中で、目だけが光る。体は、毛の先まで影のまま */
function eyes(id, t, zoom, img) {
  const [x, y] = LOOK[id], z = `transform-origin:0 0;transform:translate(${(960 - x * zoom).toFixed(1)}px,${(440 - y * zoom).toFixed(1)}px) scale(${zoom.toFixed(4)});`, glow = `${z}mix-blend-mode:screen;filter:contrast(1.16)`, e = img('e_' + id, t);
  return `<img class="shot" src="${img('q_' + id, t)}" style="${z}filter:url(#night)"><img class="shot" src="${e}" style="${glow} blur(24px) brightness(1.6) saturate(1.5)"><img class="shot" src="${e}" style="${glow} brightness(1.1) saturate(1.15)">`;
}

const logo = (n) => {
  const a = 139 * B, t = n - a;
  if (t < 26) return '';
  const word = (str, t0, c) => [...str].map((ch, i) => { const u = t - t0 - i * 2.2, k = back(u / 11); return `<span class="ch ${c}" style="opacity:${clamp(u / 3)};transform:translateY(${(1 - k) * -150}px) scale(${mix(1.35, 1, clamp(k))})">${ch}</span>`; }).join('');
  const sub = out(ramp(t, 62, 76)), tag = back(ramp(t, 9 * B, 9 * B + 10)), tg = clamp((t - 9 * B) / 4), foot = out(ramp(t, 9 * B + 14, 9 * B + 28)), beat = 1 + 0.025 * Math.exp(-Math.max(0, t - 12 * B) / 4) * (t >= 12 * B ? 1 : 0);
  return `<div class="logo" style="transform:translateX(-50%) scale(${beat})"><h1>${word('フランク', 30, '')}${word('チェス', 42, 'c')}</h1><p style="opacity:${sub};transform:translateY(${(1 - sub) * 24}px)">あの夏のイタリア</p></div>`
    + `<div class="tag" style="opacity:${tg};transform:translateX(-50%) scale(${Math.max(0.01, tag)})">ひとりで遊ぶ、3DチェスRPG</div>`
    + `<div class="foot" style="opacity:${foot}">スマホでも、パソコンでも。ブラウザで、すぐ遊べる。</div>`;
};

// ---- 1こま
export function frame(n, img) {
  const c = CUTS.find((q) => n >= q.a && n < q.b), t = n - c.a, sec = n / B;
  let html = '', cls = '', zoom = 1;
  const dark = sec >= 114 && sec < 139;
  if (c.src === 'MAP') html = map(n);
  else if (c.src === 'PHONE') html = phone(n, img);
  else if (c.src === 'p_line') html = line(n, img);
  else if (c.src === 'SHADE') html = shade(n, img);
  else if (sec >= 57 && sec < 78) html = pal(n, Math.floor((sec - 57) / 3), img);
  else {
    // 切りかわりの頭で、ほんの少し寄ってからもどる
    if ((sec >= 30 && sec < 54) || c.src === 'p_frank') zoom = 1 + 0.07 * (1 - out(t / 8));
    if (sec >= 123 && sec < 130) zoom = 1.22 - 0.03 * (t / 16) + 0.06 * (1 - out(t / 4));
    if (c.src === 'c_promo' && t >= 32) zoom = 1 + 0.10 * Math.exp(-(t - 32) / 6);
    if (c.src === 'c_frank') zoom = 1.05; // 上の端を止めて広げ、フランクの顔を、題名の下へ出す
    if (CLEAR.test(c.src)) html = c.src === 't_walk' ? '<div class="deep"></div><div class="dawn"></div>' : SEAT(t, c.src === 't_move' ? 0.5 : 0.8);
    if (c.src[0] === 'q') html += eyes(c.src.slice(2), t, zoom, img);
    else html += `<img class="shot ${dark ? 'night' : ''}" src="${img(c.src, c.src === 's_radio' ? Math.min(t, 83) : c.off + t)}" style="transform-origin:50% ${c.src === 'c_frank' ? 0 : 50}%;transform:scale(${zoom.toFixed(4)})">`;
  }
  html += `<div class="vig" style="opacity:${dark ? 0.9 : 0.42}"></div>`;

  // 文字
  html += say(n, 26, 82, 'いちばん小さくて、', { gap: 1.6 }) + say(n, 86, 140, 'いちばん前を歩く。', { gap: 1.6 });
  if (n >= 12 * B && n < 18 * B) html += say(n, 12 * B + 8, 18 * B - 2, '「世界でいちばん静かな勝負を、教える。」', { size: 62 }) + at(1270, 470, text(n, 12 * B + 4, 18 * B - 2, 'フランクの、兄', { cls: 'say gold', size: 56 }), 'left');
  html += say(n, 18 * B + 2, 21.4 * B, 'ポーンは、8つのマスを歩いて、', { leave: 5 }) + say(n, 21.5 * B, 24 * B, 'べつの駒になる。', { leave: 4 });
  const ci = Math.floor((sec - 30) / 3);
  if (sec >= 30 && sec < 54) html += city(n, ci);
  html += track(n);
  if (sec >= 78 && sec < 81) html += at(110, 850, text(n, 78 * B + 3, 81 * B, 'さあ、', { cls: 'say', size: 92, leave: 2 }), 'left') + at(104, 980, text(n, 78 * B + 9, 81 * B, 'きみの番。', { cls: 'say gold', size: 140, leave: 2, gap: 1.6 }), 'left');
  html += say(n, 90 * B + 4, 99 * B, '歯ごたえも、たっぷり。', { y: 975 }) + say(n, 99 * B + 4, 108 * B, '息ぬきは、リフティング対決！', { y: 980 });
  html += say(n, 108 * B + 2, 111 * B, '寄り道も、', { y: 960, size: 84, leave: 3 }) + say(n, 111 * B + 2, 114 * B - 2, 'ねこも、待っている。', { y: 960, size: 84 });
  const h = !dark ? 0 : 132 * out(ramp(n, 114 * B, 114 * B + 20)) * (1 - ease(ramp(n, 134.4 * B, 135 * B)));  // 暗い場面の、上下の帯
  if (dark) {
    html += `<div class="bar" style="top:0;height:${h}px"></div><div class="bar" style="bottom:0;height:${h}px"></div>`;
    html += say(n, 114 * B + 10, 118 * B - 2, '旅の、いちばん奥で。', { y: 880, size: 60, gap: 2 }) + say(n, 118 * B + 4, 121 * B - 1, '「きみは、知っているかい。」', { y: 880, size: 60, gap: 1.2, leave: 5 });
    html += say(n, 121 * B + 2, 126.5 * B, '「この盤の答えは、はじめから、どこかにある。」', { y: 880, size: 60, gap: 1.2 });
    html += say(n, 130 * B + 12, 132.4 * B, '……それでも、', { y: 880, size: 60, gap: 2, leave: 5 }) + say(n, 132.8 * B, 134.9 * B, '指してみたい手が、ある。', { y: 880, size: 66, gap: 1.0, leave: 5 });
  }
  if (c.src === 'c_frank') html += logo(n);
  if (c.src === 's_radio') html += at(620, 250, text(n, c.a + 46, c.a + 78, '……ん？', { cls: 'say', size: 76, gap: 3, leave: 1 }));

  // 明るさの出入り
  const white = (a, len, k = 1) => (n >= a && n < a + len ? k * (1 - ease((n - a) / len)) : 0);
  let w = 0, k = 0;
  for (let i = 0; i < 8; i++) w = Math.max(w, white((30 + 3 * i) * B, i ? 5 : 9, i ? 0.35 : 0.95));
  w = Math.max(w, white(54 * B, 8, 0.7), white(78 * B, 5, 0.5), white(81 * B, 5, 0.5), white(99 * B, 5, 0.5), white(137 * B, 20, 1), white(139 * B, 12, 0.5), ramp(n, 29.3 * B, 30 * B) * (sec < 30 ? 0.95 : 0));
  for (let i = 0; i < 7; i++) w = Math.max(w, white((123 + i) * B, 3, 0.22), white((57 + 3 * i) * B + POP, 6, 0.8));
  k = Math.max(k, 1 - ease(ramp(n, 0, 20)), sec < 114 ? ease(ramp(n, 113.2 * B, 114 * B)) : 0, sec >= 114 && sec < 118 ? 1 - ease(ramp(n, 114 * B, 114 * B + 12)) : 0, sec < 154 ? ease(ramp(n, 153 * B, 154 * B)) : 1 - ease(ramp(n, 154 * B, 154 * B + 8)));
  if (w > 0.002) html += `<div class="wash" style="top:${h}px;bottom:${h}px;background:#fff;opacity:${w.toFixed(3)}"></div>`;
  if (k > 0.002) html += `<div class="wash" style="background:#000;opacity:${k.toFixed(3)}"></div>`;
  // さいごは、フランクの顔へ、まるく閉じる
  if (c.src === 's_radio' && t > 62) { const r = 1500 * (1 - ease(ramp(t, 62, 82))) ** 1.5 + (t < 86 ? 90 * (1 - ramp(t, 82, 86)) : 0); html += `<div class="iris" style="background:radial-gradient(circle at ${IRIS[0]}px ${IRIS[1]}px, transparent ${Math.max(0, r - 2)}px, #000 ${r + 1}px)"></div>`; }
  return html;
}
const IRIS = [715, 480];
window.CUTS = CUTS;
window.TOTAL = TOTAL;
window.frameAt = async (n, { dir, phone: pdir, loose }) => {
  const need = new Set(), img = (s, i) => { const u = `${s.startsWith('g_move') || s.startsWith('g_hint') ? pdir : dir}/${s}/${pad(i)}.${CLEAR.test(s) ? 'webp' : 'jpg'}`; need.add(u); return u; };
  const html = frame(n, img), load = await Promise.all([...need].map(async (u) => { const i = new Image(); i.src = u; try { await i.decode(); return 0; } catch { return u; } }));
  const bad = load.filter(Boolean);
  if (bad.length && !loose) throw new Error('絵がありません: ' + bad);
  const s = document.getElementById('s'); s.innerHTML = html;
  await Promise.all([...s.querySelectorAll('img')].map((i) => i.decode().catch(() => 0)));
  return bad;
};
