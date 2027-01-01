// 街の小さな地図。歩ける範囲（見取り図）から道の形を一度だけ描き、あとはフランクの印だけを動かす。
// 三次元の描画には何も足さないので、地図を出しても街歩きは重くならない。
import { islands, type AreaName, type Rect, type Zone } from '../world/townmap';
import { h, icon } from './dom';
import { faceUrl } from './talk';

/** 地図に描く目じるし。x, z は街の座標(m) */
export interface Landmark {
  x: number;
  z: number;
  /** 大きな地図に書く名前 */
  name: string;
  /** 絵。目じるしの足もとを原点とし、1 が 1m の SVG。無ければ、点だけ */
  pic?: string;
  /** 名前を書く所。絵の足もとからのずれ(m)。無ければ、すぐ下 */
  at?: readonly [number, number];
}
/** 大きな地図から、すぐに行ける所。その場所で待っている子の顔で出す */
export interface Jump {
  id: string;
  who: string;
  label: string;
  x: number;
  z: number;
  run: () => void;
}
/** 街ごとの、地図のかざり */
export interface Sketch {
  /** 描く範囲。無ければ、歩ける範囲の少し外まで */
  view?: Rect;
  water?: readonly Rect[];
  marks: readonly Landmark[];
}

const boxOf = (z: Zone): Rect => z.rect ?? [z.disc![0] - z.disc![2], z.disc![0] + z.disc![2], z.disc![1] - z.disc![2], z.disc![1] + z.disc![2]];

/** 歩いてつながっている、いちばん広いまとまり。塔の上や建物の中は、地図に入れない */
export function streets(zones: readonly Zone[]): Set<AreaName> {
  const size = (l: Set<AreaName>) => zones.filter((z) => l.has(z.area)).reduce((a, z) => a + (boxOf(z)[1] - boxOf(z)[0]) * (boxOf(z)[3] - boxOf(z)[2]), 0);
  return islands(zones).map((i) => i.areas).sort((a, b) => size(b) - size(a))[0] ?? new Set();
}

/** かざりを決めていない街の目じるし。場所の名前を、その場所のまん中に書く */
export function plainMarks(zones: readonly Zone[], name: (a: AreaName) => string | undefined): Landmark[] {
  const out: Landmark[] = [];
  for (const a of streets(zones)) {
    const l = zones.filter((z) => z.area === a).map(boxOf).sort((p, q) => (q[1] - q[0]) * (q[3] - q[2]) - (p[1] - p[0]) * (p[3] - p[2]))[0], n = name(a);
    if (n) out.push({ x: (l[0] + l[1]) / 2, z: (l[2] + l[3]) / 2, name: n });
  }
  return out;
}

const r1 = (v: number): string => String(Math.round(v * 10) / 10);

export class StreetMap {
  readonly el: HTMLElement;
  readonly areas: Set<AreaName>;
  private view: Rect;
  private me = h('i', { class: 'me' }, h('b'));
  private to = h('i', { class: 'to' }, icon('paw'));

  constructor(zones: readonly Zone[], sk: Sketch, big = false) {
    this.areas = streets(zones);
    const mine = zones.filter((z) => this.areas.has(z.area)), bs = mine.map(boxOf), pad = 5;
    this.view = sk.view ?? [Math.min(...bs.map((b) => b[0])) - pad, Math.max(...bs.map((b) => b[1])) + pad, Math.min(...bs.map((b) => b[2])) - pad, Math.max(...bs.map((b) => b[3])) + pad];
    const [x0, x1, z0, z1] = this.view, w = x1 - x0, d = z1 - z0;
    const road = mine.map((z) => (z.disc ? `<circle cx="${r1(z.disc[0])}" cy="${r1(z.disc[1])}" r="${r1(z.disc[2])}"/>` : `<rect x="${r1(z.rect![0])}" y="${r1(z.rect![2])}" width="${r1(z.rect![1] - z.rect![0])}" height="${r1(z.rect![3] - z.rect![2])}" rx="1.2"/>`)).join('');
    const water = (sk.water ?? []).map((q) => `<rect x="${q[0]}" y="${q[2]}" width="${q[1] - q[0]}" height="${q[3] - q[2]}" fill="#a9d3de"/>` + (big ? wave(q) : '')).join('');
    const marks = sk.marks.map((m) => `<g transform="translate(${r1(m.x)} ${r1(m.z)})">${m.pic ?? (big ? '<circle r="1" fill="#6b4a24"/>' : '')}</g>`).join('');
    // 名前は、絵と道のあとに書く。重なっても読めるように、紙の色でふちどる
    const f = w / 26, names = big ? sk.marks.map((m) => `<text x="${r1(m.x + (m.at?.[0] ?? 0))}" y="${r1(m.z + (m.at?.[1] ?? f * 1.3))}">${m.name}</text>`).join('') : '';
    const svg = `<svg viewBox="${r1(x0)} ${r1(z0)} ${r1(w)} ${r1(d)}" aria-hidden="true"><rect x="${r1(x0)}" y="${r1(z0)}" width="${r1(w)}" height="${r1(d)}" fill="#efe0bb"/>${water}<g fill="none" stroke="#8a6a3c" stroke-width="${big ? 0.9 : 2}">${road}</g><g fill="#fff6df" stroke="#fff6df" stroke-width=".3">${road}</g>${marks}<g font-size="${r1(f)}" font-weight="900" text-anchor="middle" fill="#4a3418" stroke="#fffaf0" stroke-width="${r1(f * 0.28)}" stroke-linejoin="round" paint-order="stroke">${names}</g></svg>`;
    this.el = h('div', { class: `street ${big ? 'big' : ''}`, style: { aspectRatio: `${r1(w)} / ${r1(d)}`, '--fit': String(Math.round((w / d) * 100) / 100) } }, h('div', { html: svg }), this.to, this.me);
    this.lead(null);
  }

  private put(el: HTMLElement, x: number, z: number): void {
    const [x0, x1, z0, z1] = this.view, pin = (v: number) => `${(Math.min(0.98, Math.max(0.02, v)) * 100).toFixed(1)}%`;
    el.style.left = pin((x - x0) / (x1 - x0));
    el.style.top = pin((z - z0) / (z1 - z0));
  }
  /** フランクのいる所と、向いている方 */
  here(x: number, z: number, yaw: number): void {
    this.put(this.me, x, z);
    this.me.style.rotate = `${Math.round(180 - (yaw * 180) / Math.PI)}deg`;
  }
  /** つぎの行き先 */
  lead(p: { x: number; z: number; area: AreaName } | null): void {
    const on = !!p && this.areas.has(p.area);
    this.to.hidden = !on;
    if (on) this.put(this.to, p.x, p.z);
  }
  /** 押せる行き先を1つ足す */
  jump(j: Jump, onTap: () => void): void {
    const el = h('button', { type: 'button', class: 'jump', id: `jump-${j.id}`, on: { click: onTap } }, h('img', { src: faceUrl(j.who, 'smile'), alt: '' }), h('b', null, j.label));
    this.put(el, j.x, j.z);
    this.el.append(el);
  }
}

function wave([x0, x1, z0, z1]: Rect): string {
  let out = '';
  for (let k = 0, z = z0 + 3.5; z < z1 - 2; z += 4.2, k++) for (let x = x0 + 3 + (k % 2) * 5; x < x1 - 5; x += 10) out += `<path d="M${r1(x)} ${r1(z)}q1.2-1.1 2.4 0t2.4 0" fill="none" stroke="#fff" stroke-width=".5" stroke-linecap="round" opacity=".8"/>`;
  return out;
}
