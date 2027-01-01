// リフティングの大会の画面。招待状・組み合わせ表・世界一。会場と相手の用意は、この裏で進む（game/cupday.ts）。
import type { Cup, SaveData } from '../core/save';
import { cityName } from '../cities';
import { FOES } from '../data/foes';
import { FRIENDS } from '../data/friends';
import { CAPTAINS, LEND, radioWords, TRICK_NOTES, VERSUS } from '../data/cup';
import { captainOf, champion, CUP_NAME, CUP_SUB, entrants, ME, newsOf, nextMatch, ROUNDS } from '../game/cup';
import { button, fresh, h, icon, leave, uiSound } from './dom';
import { phrase } from './phrase';
import { type FaceName, faceUrl } from './talk';

export const nameIn = (id: string): string => (id === ME ? 'フランク' : FRIENDS[id].name);
export const cupTitle = (tag: 'h1' | 'h2' = 'h2'): HTMLElement => h('header', { class: 'cu-head' }, h('small', null, CUP_SUB), h(tag, null, CUP_NAME));
/** 会場の呼び名 */
export const groundName = (id: string): string => (id === 'roma' ? 'ローマの庭' : cityName(id));

// ---------------------------------------------------------------- 招待状

const PRINT = '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="15.700" rx="4.700" ry="3.900"/><ellipse cx="5.500" cy="11" rx="1.900" ry="2.500"/><ellipse cx="9.600" cy="7" rx="2" ry="2.700"/><ellipse cx="14.400" cy="7" rx="2" ry="2.700"/><ellipse cx="18.500" cy="11" rx="1.900" ry="2.500"/></svg>';
/** 鳩。胸をはって、くちばしに封筒 */
const DOVE = `<svg viewBox="0 0 200 150" aria-hidden="true"><path class="w2" d="M104 66C96 30 110 8 140 2c-2 22 2 44-10 66z" fill="#c3cad9"/><path d="M40 62c-2-16 10-28 25-27 15 1 21 12 26 24 22 2 44 8 62 22 12 1 24 0 34-3-7 16-24 25-43 25-16 12-40 16-62 9C59 105 43 88 40 62z" fill="#e9edf4"/><path d="M55 79c8 6 24 7 36-20 3 20-3 38-16 44-10-5-17-14-20-24z" fill="#8fb6a4" opacity=".75"/><path class="w1" d="M84 74C72 40 80 14 104 0c8 22 24 44 20 80-14 10-32 6-40-6z" fill="#d5dbe7"/><circle cx="59" cy="53" r="3.600" fill="#2b2545"/><circle cx="58" cy="52" r="1.200" fill="#fff"/><path d="M41 56l-16 5 17 5z" fill="#e59a4a"/></svg>`;

/** 鳩が封筒を運んでくる。押して開けると、招待状。「出場する」なら true */
export function inviteCard(ui: HTMLElement, calm: boolean, sfx: (n: string) => void): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (v: boolean) => void leave(el, 260).then(() => resolve(v));
    const open = () => {
      env.disabled = true;
      el.classList.add('open');
      sfx('open');
      el.append(letter);
      letter.dataset.born = fresh().born;
    };
    const env = h('button', { type: 'button', class: 'cu-env', id: 'cup-letter', 'aria-label': '封筒をあける', on: { click: open } }, h('i', { class: 'seal', html: PRINT }));
    const letter = h('div', { class: 'cu-letter' }, cupTitle(),
      h('p', null, phrase('フランクどの')),
      h('p', null, phrase('ボールひとつで、いちばんを決めます。旅で会った、みんなが来ます。')),
      h('div', { class: 'cu-stamps', 'aria-label': 'なかま8匹の、足あとの判' }, Object.values(FRIENDS).map((f, i) => h('span', { style: { '--i': String(i), '--c': f.glow[0] } }, h('i', { html: PRINT }), f.name))),
      button('出場する', { class: 'orange', icon: 'ball', id: 'cup-yes', onTap: () => done(true) }),
      button('またあとで', { class: 'paper', id: 'cup-later', onTap: () => done(false) }));
    const el = h('div', { class: `cu invite ${calm ? 'calm' : ''}`, data: fresh(), role: 'dialog', 'aria-modal': 'true', 'aria-label': '招待状' }, h('div', { class: 'cu-post' }, h('div', { class: 'dove', html: DOVE }), env, h('p', null, '鳩が、封筒をはこんできた。')));
    ui.append(el);
    sfx('dove');
  });
}

// ---------------------------------------------------------------- 組み合わせ表

/** 顔を置く所。下から4匹・2匹、まん中に決勝の2匹と世界一、上も同じ形 [横%, 縦%] */
const SEAT = [[12.5, 90], [37.5, 90], [62.5, 90], [87.5, 90], [12.5, 10], [37.5, 10], [62.5, 10], [87.5, 10]] as const;
const SEMI = [[25, 68], [75, 68], [25, 32], [75, 32]] as const, LAST = [[20, 50], [80, 50]] as const;
/** 勝ち上がる道すじ。[回, その回の何番めの子, 道] */
const WAYS: [number, number, string][] = [
  ...SEAT.map(([x, y], i): [number, number, string] => [1, i, `M${x} ${y}V${y > 50 ? 79 : 21}H${SEMI[i >> 1][0]}V${SEMI[i >> 1][1]}`]),
  ...SEMI.map(([x, y], i): [number, number, string] => [2, i, `M${x} ${y}V${y > 50 ? 59 : 41}H${LAST[i >> 1][0]}V50`]),
  ...LAST.map(([x], i): [number, number, string] => [3, i, `M${x} 50H50`]),
];

function bracket(c: Cup, hot: number): HTMLElement {
  const spot = (at: readonly [number, number], who: string | null, o: { out?: boolean; fresh?: boolean; big?: boolean; also?: string } = {}) =>
    h('div', { class: `cu-at ${who ? '' : 'yet'} ${who === ME ? 'me' : ''} ${o.out ? 'out' : ''} ${o.fresh ? 'new' : ''} ${o.big ? 'big' : ''}`, style: { left: `${at[0]}%`, top: `${at[1]}%` } },
      who ? [h('img', { src: faceUrl(who, o.out ? 'loss' : o.big ? 'win' : 'smile'), alt: nameIn(who) }), o.also ? h('img', { class: 'also', src: faceUrl(o.also, 'check'), alt: nameIn(o.also) }) : null] : h('span', null, '？'));
  const gone = (round: number, id: string) => !!c.won[round - 1] && !c.won[round - 1].includes(id), best = champion(c);
  const lines = WAYS.map(([round, i, d]) => {
    const id = entrants(c, round)[i], on = !!id && !!c.won[round - 1]?.includes(id);
    return [on, `<path d="${d}" class="${on ? 'on' : ''}"/>`] as const;
  });
  return h('div', { class: 'cu-tree', id: 'bracket', role: 'img', 'aria-label': `組み合わせ。${c.seats.map(nameIn).join('、')}` },
    h('i', { class: 'lines', html: `<svg viewBox="0 0 100 100" preserveAspectRatio="none">${lines.sort((a, b) => Number(a[0]) - Number(b[0])).map((x) => x[1]).join('')}</svg>` }),
    SEAT.map((at, i) => spot(at, c.seats[i], { out: gone(1, c.seats[i]), also: !i && !c.scores.length ? c.first : undefined })),
    SEMI.map((at, i) => { const id = c.won[0]?.[i] ?? null; return spot(at, id, { out: !!id && gone(2, id), fresh: hot === 1 }); }),
    LAST.map((at, i) => { const id = c.won[1]?.[i] ?? null; return spot(at, id, { out: !!id && gone(3, id), fresh: hot === 2 }); }),
    spot([50, 50], best, { big: true, fresh: hot === 3 }));
}

interface Said {
  who: string;
  face: FaceName;
  /** ラジオの声 */
  head: string;
  text: string;
}
/** 試合のあとの、ひとことずつ。フランクに負けた子（技を貸す・応援団長になる）、ほかの試合で勝った子の順に */
export function saidOf(c: Cup): Said[] {
  const at = c.scores.length - 1, end = champion(c), foe = at < 0 ? null : at ? entrants(c, at)[1] : c.first, win = at >= 0 && c.scores[at][0] > c.scores[at][1];
  const rounds = end ? [1, 2, 3].filter((r) => r >= Math.max(1, at)) : at > 0 ? [at] : [], next = nextMatch(c)?.foe;
  const mine: Said[] = [];
  if (foe && win && !end) {
    if (!at) mine.push({ who: foe, face: 'check', head: `${nameIn(foe)}が、応援団長になりました！`, text: CAPTAINS[foe].oath });
    mine.push({ who: foe, face: 'smile', head: `${nameIn(foe)}が、技を貸してくれます。`, text: LEND[foe] });
  }
  // つぎの相手のことばを、いちばん後に。そのまま、画面に残る
  const rank = (w: string, upset: boolean) => (w === next ? 2 : upset ? 0 : 1);
  const news = rounds.flatMap((r) => newsOf(c, r).sort((a, b) => rank(a.win, a.upset) - rank(b.win, b.upset)));
  return [...mine, ...news.map((n, i): Said => ({ who: n.win, face: n.win === next ? 'check' : 'win', head: radioWords(n, i), text: VERSUS[n.win][n.lose] }))];
}
/** ひとことを、1つずつ。押すと、すぐ次へ。さいごの1つは、残しておく */
function talk(l: Said[]): HTMLElement | null {
  if (!l.length) return null;
  const img = h('img', { alt: '' }), head = h('small'), text = h('p'), dots = h('i', { class: 'dots', 'aria-hidden': 'true' }, l.map(() => h('b')));
  const el = h('button', { type: 'button', class: 'cu-talk', id: 'cup-talk', 'aria-live': 'polite', on: { click: () => at < l.length - 1 && (uiSound('ui_tap'), show(at + 1)) } }, img, h('div', null, head, text), dots);
  let at = -1, timer = 0;
  const show = (i: number) => {
    at = i;
    const s = l[i];
    clearTimeout(timer);
    img.src = faceUrl(s.who, s.face);
    head.textContent = s.head;
    text.textContent = `「${s.text.split('\n').map(phrase).join('\n')}」`;
    dots.childNodes.forEach((x, k) => (x as HTMLElement).classList.toggle('on', k === i));
    el.classList.remove('turn');
    void el.offsetWidth;
    el.classList.add('turn');
    if (i < l.length - 1) timer = window.setTimeout(() => el.isConnected && show(i + 1), 2400 + s.text.length * 75);
  };
  show(0);
  return el;
}

/** 技をえらぶ。いつもの回転か、勝った相手が貸してくれた物。えらんだ子（回転なら null）を返す */
function picker(friends: readonly string[], now: string | null, done: (by: string | null) => void): HTMLElement {
  const row = (by: string | null) => {
    const f = by ? FRIENDS[by] : null, el = h('button', { type: 'button', class: `cu-trick ${by === now ? 'on' : ''}`, 'data-by': by ?? ME, style: { '--c': f ? f.glow[0] : '#ff9a1f' }, on: { click: () => {
      list.querySelectorAll('button').forEach((b) => (b.disabled = true));
      el.classList.add('hit');
      uiSound('ui_ok');
      done(by);
    } } }, h('img', { src: faceUrl(by ?? ME, 'check'), alt: '' }), h('span', null, h('small', null, by ? `${nameIn(by)}の技` : 'フランクの技'), h('b', null, f ? f.call.replace('！', '') : 'くるくるボール'), h('em', null, phrase(TRICK_NOTES[f ? f.trick : 'spin']))));
    return el;
  };
  const list = h('div', { class: 'cu-pick', id: 'cup-pick', data: fresh() }, h('h3', null, 'どの技で、いく？'), h('p', null, phrase('PERFECTを3回つづけると、出せる技です。')), row(null), friends.map(row));
  return list;
}

export interface CupCard {
  /** 押されたボタン */
  choice: Promise<'play' | 'quit'>;
  /** 「試合へ」のあと。表のかわりに、技の札をならべる */
  pick(friends: readonly string[], now: string | null): Promise<string | null>;
  close(): Promise<void>;
}
/** 組み合わせ表。大会がすんでいなければ、つぎの相手と会場も */
export function cupCard(ui: HTMLElement, c: Cup, calm: boolean): CupCard {
  const m = nextMatch(c)!, r = ROUNDS[m.round], home = (FOES[m.foe].city ?? 'roma') === m.ground;
  let pick!: (v: 'play' | 'quit') => void;
  const choice = new Promise<'play' | 'quit'>((f) => (pick = f));
  const say = h('p', { class: 'cu-wait', role: 'status', hidden: true }, '会場へ、移っています……');
  const go = button(`${r.name}へ`, { class: 'orange', icon: 'ball', id: 'cup-go', onTap: () => {
    go.disabled = back.disabled = true;
    say.hidden = false;
    pick('play');
  } });
  const back = button(null, { class: 'paper round', icon: 'close', aria: 'タイトルへ', id: 'cup-quit', onTap: () => { back.disabled = go.disabled = true; pick('quit'); } });
  const el = h('div', { class: `cu board ${calm ? 'calm' : ''}`, id: 'cup', data: fresh() },
    h('div', { class: 'cu-top' }, cupTitle(), back),
    bracket(c, c.won.length),
    h('div', { class: 'cu-side' },
      c.scores.length ? talk(saidOf(c)) : h('div', { class: 'cu-radio', role: 'status' }, icon('radio'), h('p', null, phrase('8つの席に、9匹。まずは一回戦です。'))),
      h('div', { class: 'cu-next' }, h('img', { src: faceUrl(m.foe, 'check'), alt: '' }), h('div', null, h('small', null, `${r.name}・${r.target}点先取`), h('b', null, FRIENDS[m.foe].name), h('p', null, icon('flag'), `${groundName(m.ground)}${home ? '（相手のふるさと）' : ''}`))),
      say, go));
  ui.append(el);
  const pick2 = (friends: readonly string[], now: string | null) => new Promise<string | null>((f) => {
    const list = picker(friends, now, (by) => {
      say.hidden = false;
      list.append(say);
      f(by);
    });
    el.querySelectorAll('.cu-tree, .cu-side').forEach((x) => x.remove());
    back.hidden = true;
    el.append(list);
    el.classList.add('picking');
  });
  return { choice, pick: pick2, close: () => leave(el, 260) };
}

// ---------------------------------------------------------------- 世界一

/** 優勝の杯「コッペッタ」。ジェラートのカップくらいの、小さな金の杯 */
const CUP_ART = '<svg viewBox="0 0 100 110" aria-hidden="true"><defs><linearGradient id="cg" x1="0" x2="1"><stop offset="0" stop-color="#fff3b8"/><stop offset=".35" stop-color="#ffd24a"/><stop offset="1" stop-color="#c77f0a"/></linearGradient></defs><path d="M22 30C4 26 2 52 30 58M78 30c18-4 20 22-8 28" fill="none" stroke="#e0a021" stroke-width="7" stroke-linecap="round"/><path d="M18 18h64c0 30-8 50-26 55v11h-12V73C26 68 18 48 18 18z" fill="url(#cg)"/><path d="M28 24c1 18 5 30 12 36" fill="none" stroke="#fffbe6" stroke-width="5" stroke-linecap="round" opacity=".85"/><ellipse cx="50" cy="18" rx="32" ry="6.500" fill="#ffe89a"/><ellipse cx="50" cy="18.500" rx="26" ry="4" fill="#b9740a"/><path d="M34 84h32l5 14H29z" fill="url(#cg)"/><rect x="25" y="96" width="50" height="9" rx="4" fill="#8a4b12"/></svg>';

/** 大会のおわり。世界一の顔と、歴代の回数。closeCup のあとで呼ぶ */
export function crownCard(ui: HTMLElement, c: Cup, d: SaveData, gift: boolean): Promise<'again' | 'quit'> {
  const who = champion(c)!, me = who === ME, chief = me ? captainOf(c) : null;
  return new Promise((resolve) => {
    const done = (v: 'again' | 'quit') => void leave(el, 260).then(() => resolve(v));
    const el = h('div', { class: `cu crown ${me ? 'me' : ''} ${gift && chief ? 'full' : ''} ${d.settings.calm ? 'calm' : ''}`, id: 'crown', data: fresh(), style: { '--foe': me ? '#ffcb4d' : FRIENDS[who].glow[0] } },
      cupTitle(),
      h('div', { class: 'cu-star' }, h('i', { class: 'rays' }), h('img', { src: faceUrl(who, 'win'), alt: '' }), h('div', { class: 'cu-cup' }, h('i', { html: CUP_ART }), h('small', null, 'コッペッタ'))),
      h('div', { class: 'cu-side' },
        h('h3', null, h('small', null, `第${d.cups.n}回`), phrase(me ? '小さな世界一！' : `世界一は、${nameIn(who)}`)),
        me ? h('p', null, phrase(`${c.scores.map(([a, b]) => `${a}-${b}`).join('、')}。最長ラリー ${c.best}回。`)) : talk(saidOf(c)),
        chief ? talk([{ who: chief, face: 'win', head: `応援団長の、${nameIn(chief)}`, text: CAPTAINS[chief].crown }]) : null,
        gift ? h('div', { class: 'cu-gift', role: 'status', id: 'cup-gift' }, h('i'), h('p', null, phrase('金のボールをもらいました。設定で、いつでも替えられます。'))) : null,
        h('div', { class: 'two' }, button('もう一度出る', { class: 'paper', id: 'cup-again', onTap: () => done('again') }), button('タイトルへ', { class: 'orange', id: 'crown-done', onTap: () => done('quit') }))));
    ui.append(el);
  });
}

// ---------------------------------------------------------------- 入口と、歴代

/** 「リフティング」の上に出る、大会の入口 */
export const cupDoor = (d: SaveData, onTap: () => void): HTMLElement =>
  h('button', { type: 'button', class: 'cu-door', id: 'cup-door', on: { click: () => (uiSound('ui_ok'), onTap()) } }, h('i', { class: 'seal', html: PRINT }), h('span', null, h('small', null, CUP_SUB), h('b', null, CUP_NAME), h('em', null, d.cup ? `${ROUNDS[nextMatch(d.cup)?.round ?? 0].name}から、続きをする` : '8匹の勝ち抜き。4回勝てば、世界一')));

/** 手帳の「戦績」に出す、歴代の世界一 */
export const hallOf = (d: SaveData): HTMLElement[] =>
  d.cups.n ? [h('h3', null, CUP_NAME), h('div', { class: 'nums' }, ...([[d.cups.n, '出場'], [d.cups.won, '優勝'], [d.cups.rally, '最長ラリー']] as const).map(([n, s]) => h('div', null, h('b', null, n), s))),
    h('p', null, '歴代の世界一'), h('ol', { class: 'cu-hall' }, d.cups.hall.slice(-12).reverse().map((x) => h('li', { class: x.who === ME ? 'me' : '' }, h('img', { src: faceUrl(x.who, 'smile'), alt: '' }), h('small', null, `第${x.n}回`), nameIn(x.who))))] : [];

