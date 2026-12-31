// 街の用意を待つ間の、幕の上の絵。兄の大きな古い足あとを、フランクの小さな足あとが、たどっていく。下に、街ごとのひとこと。
// 読みこみの間は、プログラムの手がたびたび止まる。それでも絵が止まらないように、動きは transform と opacity だけで書き、
// はじめに1まわりぶんを渡したら、あとは何も動かさない。
import type { City, Quip } from '../data/cities';
import { h, icon } from './dom';
import { phrase } from './phrase';

/** ひとことを1つ見せる長さ(ms) */
export const SAY = 2400;
/** 足あとは、画面の上からこの割合までに置く。その下は、ことばの場所 */
export const FLOOR = 0.72;
/** 兄の1歩(px)。画面の短い辺が 375 のとき */
const STRIDE = 74;

export interface Print {
  x: number;
  y: number;
  /** 上を0とした、つま先の向き（ラジアン） */
  turn: number;
}

/** フランクの1歩は、兄の1歩のどれだけか。ローマでは3歩で兄の1歩。旅が進むほどのびて、さいごの街で、ならぶ */
export const reach = (no: number): number => 3 ** ((no - 8) / 7);

/** ゆるく曲がった道。縦の画面では下から上へ、横の画面では左から右へ */
export function along(w: number, hgt: number): { length: number; at(d: number): Print } {
  const tall = hgt >= w, N = 240, xs: number[] = [], ys: number[] = [], run = [0];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    xs.push(tall ? w * (0.5 - 0.3 * Math.cos(5.4 * t)) : w * (1.1 * t - 0.05));
    ys.push(tall ? hgt * (0.655 - 0.7 * t) : hgt * (0.34 - 0.17 * Math.sin(7.6 * t)));
    if (i) run.push(run[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]));
  }
  return {
    length: run[N],
    at(d) {
      let i = 1;
      while (i < N && run[i] < d) i++;
      const k = (d - run[i - 1]) / (run[i] - run[i - 1]), dx = xs[i] - xs[i - 1], dy = ys[i] - ys[i - 1];
      return { x: xs[i - 1] + dx * k, y: ys[i - 1] + dy * k, turn: Math.atan2(dx, -dy) };
    },
  };
}

/** 兄の足あとと、フランクの足あと。どちらも、左右かわりばんこ */
export function prints(w: number, hgt: number, no: number): { big: Print[]; small: Print[] } {
  const u = Math.min(1.5, Math.max(0.85, Math.min(w, hgt) / 375)), road = along(w, hgt), r = reach(no);
  const walk = (step: number, side: number): Print[] =>
    Array.from({ length: Math.floor((road.length - 10 * u) / step) + 1 }, (_, i) => {
      const p = road.at(10 * u + i * step), s = i % 2 ? side : -side;
      return { x: p.x + Math.cos(p.turn) * s, y: p.y + Math.sin(p.turn) * s, turn: p.turn };
    });
  return { big: walk(STRIDE * u, 15 * u), small: walk(STRIDE * u * r, (3 + 12 * r) * u) };
}

/** 出す順。first 組めから始めて、ふりと落ちを1つずつ */
export const lines = (w: readonly Quip[], first: number): string[] => w.flatMap((_, i) => w[(first + i) % w.length]);
/** つぎに来たとき、何組めから始めるか。落ちまで読めた組はとばす */
export const after = (first: number, ms: number): number => (first + Math.floor((ms + SAY * 0.5) / (SAY * 2))) % 3;

/**
 * 1まわり（loop 秒）のうち、at から till までを見せる。くり返す。
 * 待ち（delay）は使わない。待ちの明けた動きを始めるのに、プログラムの手を借りるブラウザー（Safari）があり、読みこみ中に足が止まりかねない
 */
function show(e: Element, loop: number, at: number, till: number, from: string, to: string): void {
  const f = (t: number, opacity: number, transform: string): Keyframe => ({ offset: Math.min(1, t / loop), opacity, transform });
  e.animate([f(0, 0, from), f(at, 0, from), f(at + 0.18, 1, to), f(till, 1, to), f(till + 0.35, 0, to), f(loop, 0, to)], { duration: loop * 1000, iterations: Infinity });
}

/** 幕の上に、足あととひとことを出す。はじめの1つは first 組めのふり。消すのは、呼んだ側 */
export function trail(host: HTMLElement, c: City, first: number, calm: boolean): HTMLElement {
  const w = innerWidth, hgt = innerHeight, { big, small } = prints(w, hgt, c.no);
  const paws = (l: Print[], cls: string) => l.map((p) => h('i', { class: cls, style: { left: `${(p.x / w) * 100}%`, top: `${(p.y / hgt) * 100}%`, transform: `rotate(${p.turn}rad)` } }, icon('paw')));
  const steps = paws(small, 'small'), says = lines(c.wait, first).map((t, k) => h('p', { 'aria-hidden': k ? 'true' : null }, phrase(t)));
  const el = h('div', { class: 'nar slow', role: 'status' }, h('div', { class: 'trail', 'aria-hidden': 'true' }, paws(big, 'big'), steps), h('div', { class: 'quips' }, says));
  host.append(el);
  // 歩いた分は、道の終わりまで残る。着いたら、いちどに消えて、また下から
  const beat = 0.17 + 0.3 * reach(c.no), end = steps.length * beat + 0.5, still = 'scale(1)';
  steps.forEach((e, i) => show(e.firstElementChild!, end + 0.5, i * beat, end, calm ? still : 'scale(1.7)', still));
  says.forEach((e, k) => show(e, (says.length * SAY) / 1000, (k * SAY) / 1000, ((k + 1) * SAY) / 1000 - 0.35, calm ? 'translateY(0)' : 'translateY(9px)', 'translateY(0)'));
  return el;
}
