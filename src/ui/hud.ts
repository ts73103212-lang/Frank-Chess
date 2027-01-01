import * as THREE from 'three';
import { button, h, icon, leave, type IconName } from './dom';
import { phrase } from './phrase';
import type { StreetMap } from './streetmap';

/** 街歩きの表示。必要なときだけ現れ、画面の中央は空けておく */
export class Hud {
  readonly root = h('div', { class: 'layer' });
  private goal = h('div', { class: 'goal through' });
  private btns = h('div', { class: 'hud-btns' });
  private act: HTMLButtonElement | null = null;
  private actKey = '';
  private stick = h('div', { class: 'stick through' }, h('i'));
  private pins = new Map<string, { el: HTMLElement; pos: THREE.Vector3 }>();
  private bubbles: { el: HTMLElement; at: () => THREE.Vector3; until: number }[] = [];
  private toastEl: HTMLElement | null = null;
  private time = 0;

  constructor(host: HTMLElement) {
    this.root.append(this.stick, h('div', { class: 'hud-top through' }, this.goal, this.btns));
    host.append(this.root);
    this.goal.hidden = true;
  }

  setButtons(list: { icon: IconName; aria: string; onTap: () => void }[]): void {
    this.btns.replaceChildren(...list.map((b) => button(null, { class: 'paper round', icon: b.icon, aria: b.aria, onTap: b.onTap })));
  }

  /** 小さな地図。押すと大きくなる。null なら消す */
  setMap(m: StreetMap | null, onTap: () => void = () => undefined): void {
    this.map?.remove();
    this.map = null;
    if (!m) return;
    this.map = button(null, { class: 'mini-map', aria: '街の地図をひらく', onTap, sfx: 'none', id: 'mini-map' });
    this.map.append(m.el);
    this.root.append(this.map);
  }
  /** 話している間や、地図に無い所では隠す */
  showMap(on: boolean): void {
    this.map?.classList.toggle('off', !on);
  }
  private map: HTMLButtonElement | null = null;

  setGoal(text: string | null): void {
    this.goal.hidden = !text;
    if (!text || this.goal.dataset.t === text) return;
    this.goal.dataset.t = text;
    this.goal.replaceChildren(icon('paw'), h('span', null, phrase(text)));
    this.goal.classList.remove('pulse');
    void this.goal.offsetWidth;
    this.goal.classList.add('pulse');
  }

  setAction(key: string, label: string, ic: IconName, run: () => void): void {
    if (this.actKey === key) return;
    this.clearAction();
    this.actKey = key;
    this.act = button(label, { class: 'orange act', icon: ic, onTap: run, id: 'action' });
    this.root.append(this.act);
  }
  clearAction(): void {
    if (!this.act) return;
    this.act.remove();
    this.act = null;
    this.actKey = '';
  }

  setStick(s: { ox: number; oy: number; x: number; y: number } | null): void {
    this.stick.classList.toggle('on', !!s);
    if (!s) return;
    this.stick.style.transform = `translate(${s.ox}px, ${s.oy}px)`;
    (this.stick.firstElementChild as HTMLElement).style.transform = `translate(${s.x - s.ox}px, ${s.y - s.oy}px)`;
  }

  /** 行き先や、調べられる物の上に浮かぶ印 */
  pin(id: string, pos: THREE.Vector3 | null, ic: IconName = 'talk', small = false): void {
    const p = this.pins.get(id);
    if (!pos) {
      p?.el.remove();
      this.pins.delete(id);
      return;
    }
    if (p) {
      p.pos.copy(pos);
      return;
    }
    const el = h('div', { class: `pin through ${small ? 'small' : ''}` }, h('b', null, icon(ic)));
    this.pins.set(id, { el, pos: pos.clone() });
    this.root.prepend(el);
  }
  clearPins(): void {
    for (const p of this.pins.values()) p.el.remove();
    this.pins.clear();
  }

  bubble(text: string, at: () => THREE.Vector3, sec = 2.2, big = false): void {
    const el = h('div', { class: `bubble through ${big ? 'big' : ''}` }, h('span', null, phrase(text)));
    this.root.append(el);
    this.bubbles.push({ el, at, until: this.time + sec });
  }

  /** byMap は、右上の小さな地図のことを言うとき。地図にかぶせず、その左に出す */
  /** low は、上の道具や説明の下のはし(px)。盤の上のひとことは、そのすぐ下に出す */
  toast(text: string, o: { gold?: boolean; sec?: number; byMap?: boolean; low?: number } = {}): void {
    this.toastEl?.remove();
    const el = h('div', { class: `toast through ${o.gold ? 'gold' : ''}${o.byMap ? 'by-map' : ''}${o.low ? 'by-board' : ''}`, role: 'status', style: o.low ? { top: `${o.low + 8}px` } : undefined }, phrase(text));
    this.toastEl = el;
    this.root.append(el);
    setTimeout(() => void leave(el, 260), (o.sec ?? 2.6) * 1000);
  }

  /** 新しい場所へ入ったときの、名前の札。操作はさえぎらない */
  place(name: string, latin: string): void {
    this.placeEl?.remove();
    const el = h('div', { class: 'place through', role: 'status' }, h('small', { lang: 'it' }, latin), h('b', null, name));
    this.placeEl = el;
    this.root.append(el);
    setTimeout(() => void leave(el, 700), 3200);
  }
  private placeEl: HTMLElement | null = null;

  update(dt: number, cam: THREE.Camera, w: number, ht: number): void {
    this.time += dt;
    const place = (el: HTMLElement, p: THREE.Vector3) => {
      const v = p.clone().project(cam);
      const on = v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15;
      el.style.visibility = on ? '' : 'hidden';
      if (on) el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * ht}px)`;
    };
    for (const p of this.pins.values()) place(p.el, p.pos);
    this.bubbles = this.bubbles.filter((b) => {
      if (this.time > b.until) {
        b.el.remove();
        return false;
      }
      place(b.el, b.at());
      return true;
    });
  }

  show(on: boolean): void {
    this.root.hidden = !on;
    if (!on) this.setStick(null);
  }
  dispose(): void {
    this.root.remove();
  }
}
