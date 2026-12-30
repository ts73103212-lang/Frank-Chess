import { FRIENDS } from '../data/friends';
import type { FrameReport } from '../core/gfx';
import { pictureMB } from '../core/pictures';
import { button, fresh, h, leave, note, wait } from '../ui/dom';
import { shot } from '../world/camera';
import type { App, Mode } from './app';

/**
 * 大勢がそろう場面の重さをはかる、確認用の場面。第7章で全員が集まる場面を作る前に、
 * スマホで何匹まで並べられるかを確かめる。兄弟のほかは、小さい絵で呼ぶ（stage.bring の small）。
 */
const STEPS = [2, 4, 6, 9] as const;
/** 縦の画面にも入るように、3匹ずつ奥へ3列。記念写真の並び */
const SPOTS: readonly (readonly [number, number])[] = [[-0.45, 0.5], [0.45, 0.5], [-1.0, -0.7], [1.0, -0.7], [0, -0.8], [-1.5, -2.0], [1.5, -2.0], [-0.5, -2.1], [0.5, -2.1]];
const C = { x: -1, z: -0.9 };

export class GatherMode implements Mode {
  readonly name = 'scene';
  readonly plain = true;
  private gone = false;
  private label = h('div', { class: 'toast gold through' });
  constructor(
    private app: App,
    private done: () => void,
  ) {
    app.hud.show(false);
    app.ui.append(this.label);
    app.audio.bgm('talk_warm');
    app.stage.ball.visible = false;
    app.stage.rig.to((portrait) => (portrait ? shot(C.x, 2.5, 7.8, C.x, 1.2, -1.2, 40) : shot(C.x, 2.3, 7.2, C.x, 0.7, -1.2, 32)), 0);
    void this.run();
  }
  private async run(): Promise<void> {
    const { stage, gfx } = this.app, ids = ['frank', 'daniele', ...Object.keys(FRIENDS).filter((k) => k !== 'daniele')], out: [number, FrameReport, number][] = [];
    for (const n of STEPS) {
      this.label.textContent = `${n}匹でためしています…`;
      try {
        for (const [i, id] of ids.slice(0, n).entries()) {
          const d = await stage.bring(id, true), [x, z] = SPOTS[i];
          if (this.gone) return;
          d.stopShot();
          d.place(C.x + x, C.z + z, -0.12 * x);
          d.setPose('idle', 0);
          d.mood = i % 3 === 1 ? 'grin' : 'smile';
          d.setVisible(true);
        }
      } catch {
        this.app.toast('読みこめませんでした', { sec: 4 });
        break;
      }
      await wait(1200);
      gfx.meter.reset();
      await wait(4000);
      if (this.gone) return;
      out.push([n, gfx.meter.report(gfx), pictureMB()]);
    }
    this.label.remove();
    const card = h('div', { class: 'endcard', data: fresh() }, h('div', { class: 'card' },
      h('h2', null, 'みんなで並んだときの速さ'),
      h('div', { class: 'nums four' }, ...out.map(([n, r]) => h('div', null, h('b', null, r.fpsAvg.toFixed(0)), `${n}匹`))),
      note(`1秒に描けた回数（fps）。30 より多ければ、なめらかです。\n${out.map(([n, r, mb]) => `${n}匹 最低${r.fps1Low.toFixed(0)} ${r.calls}回 ${(r.tris / 1000).toFixed(0)}千面 ${mb.toFixed(0)}MB x${r.scale.toFixed(2)}`).join('\n')}`, { whiteSpace: 'pre-line' }),
      note('この画面を写して、開発者に見せてください。7章の集合場面の作り方を決めるのに使います。'),
      h('div', { class: 'two' }, button('ながめる', { class: 'paper', onTap: () => (card.hidden = true) }), button('おわる', { class: 'orange', onTap: () => void leave(card, 200).then(() => this.done()) })),
    ));
    card.id = 'gather-result';
    this.app.ui.append(card);
    this.app.gfx.canvas.addEventListener('pointerdown', () => (card.hidden = false), { signal: this.off.signal });
  }
  private off = new AbortController();
  update(): void {}
  exit(): void {
    this.gone = true;
    this.off.abort();
    this.label.remove();
    for (const id of Object.keys(FRIENDS)) this.app.stage.dismiss(id);
  }
}
