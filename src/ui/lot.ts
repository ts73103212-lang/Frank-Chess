// ランダム連戦の、くじ。顔がくるくる回って、つぎの相手で止まる。盤と曲の用意は、この幕の裏で進む。
// 回すのは CSS の動きだけ。うしろで街を読みこんでいても、止まりにくい。
import type { OpponentId, Run } from '../core/save';
import { FOES } from '../data/foes';
import type { Temper } from '../data/temper';
import { fresh, h, leave, wait } from './dom';
import type { DuelCard } from './duel';
import { pips, roundsOf } from './gauge';
import { phrase } from './phrase';
import { faceUrl } from './talk';

/** 回っている長さと、止まったあとに見せておく長さ(ms) */
const SPIN = 2100, HOLD = 3000, FACES = 9;

export function lotCard(ui: HTMLElement, run: Run, foe: OpponentId, pool: readonly OpponentId[], t: Temper, calm: boolean, landed: () => void): DuelCard {
  const n = run.marks.length, last = n === run.foes.length - 1, ex = run.options.level === 'ex' || (last && !!run.ex);
  const others = pool.filter((id) => id !== foe), reel = others.length ? Array.from({ length: FACES }, (_, i) => others[(i * 5 + n) % others.length]) : [];
  const faces = [...(calm ? [] : reel), foe].map((id, i, l) => h('img', { src: faceUrl(id, i === l.length - 1 ? 'check' : 'smile'), alt: '' }));
  let next!: () => void;
  const tapped = new Promise<void>((r) => (next = r));
  const el = h('button', { type: 'button', class: `lot ${last ? 'last' : ''} ${calm ? 'calm' : ''}`, id: 'lot', 'aria-label': `${n + 1}局めの相手は、${FOES[foe].name}${ex ? '、本気' : ''}。押すと始まる`, data: fresh(), on: { click: () => next() }, style: { '--foe': FOES[foe].color, '--n': String(faces.length - 1), '--spin': `${SPIN}ms` } },
    h('div', { class: 'lo-head' }, h('small', null, `ランダム連戦 ${run.foes.length}局`), h('strong', null, last ? 'さいごの一局' : `第${n + 1}局`)),
    h('div', { class: 'lo-win' }, h('div', { class: 'lo-reel' }, faces)),
    h('div', { class: 'lo-name' }, ex ? h('em', null, '本気') : null, h('b', null, FOES[foe].name), pips(foe, t.power), h('p', null, phrase(t.name))),
    roundsOf(run));
  let on = true;
  void Promise.race([Promise.all(faces.map((i) => i.decode().catch(() => undefined))), wait(900)])
    .then(() => el.classList.add('go'))
    .then(() => wait(calm ? 300 : SPIN))
    .then(() => on && (el.classList.add('hit'), landed()));
  ui.append(el);
  return { shown: Promise.race([wait((calm ? 300 : SPIN) + 900 + HOLD), tapped]), close: () => ((on = false), leave(el, 260)) };
}
