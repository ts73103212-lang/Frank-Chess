import { profileFor } from '../chess/profiles';
import type { FrameReport } from '../core/gfx';
import { pictureMB } from '../core/pictures';
import { button, h, leave, note, wait } from '../ui/dom';
import { furFor } from '../world/stage';
import type { AreaName } from '../world/townmap';
import { DASH, Walker } from '../world/walker';
import type { App, Mode } from './app';
import { LiftMode } from './lift';

interface Stroll {
  name: string;
  area: AreaName;
  /** 駆け抜ける道。1つめから始める */
  route: readonly (readonly [number, number])[];
  sec: number;
}
/** 街の中でも描く物の多い所を、順に走る */
const STROLLS: readonly Stroll[] = [
  { name: '庭と路地', area: 'garden', sec: 7.5, route: [[-5.6, -1.2], [-1, 1.6], [2.8, -0.4], [6.2, 1.2], [9.6, 1.8], [14.2, 1.6], [18.5, 1.4], [24.4, -0.2], [27.5, 0.4], [18, 1.6], [7.8, 1.4], [0, 0]] },
  { name: 'コロッセオ前', area: 'arena', sec: 6.5, route: [[26.3, -12], [26.3, -20.6], [29, -23], [38, -23.4], [43.6, -26], [36, -21.6], [27, -21], [16, -20.8]] },
  { name: '天使の橋と城', area: 'river', sec: 6.5, route: [[-7, -19.6], [-12, -21], [-10, -26], [-10, -34], [-10, -41], [-9, -46], [-3, -47], [-15, -46], [-14, -36], [-12, -22]] },
];

/** この端末の速さをはかる。結果はその場で見え、文字としてコピーできる */
export class BenchMode implements Mode {
  readonly name = 'scene';
  get plain(): boolean {
    return !!this.lift;
  }
  private walker: Walker;
  private route = STROLLS[0].route;
  private i = 1;
  private on = true;
  private lift: LiftMode | null = null;
  private ui = h('div', { class: 'layer' });
  private label = h('div', { class: 'toast gold through' });
  report = '';

  constructor(
    private app: App,
    private done: () => void,
  ) {
    const { stage } = app;
    this.walker = new Walker(stage.frank, stage.world.colliders, stage.nav);
    this.walker.dash = DASH;
    this.ui.append(this.label);
    app.ui.prepend(this.ui);
    app.hud.show(false);
    app.audio.bgm('rome_walk');
    void this.run();
  }

  private async run(): Promise<void> {
    const { app } = this, { stage, gfx } = app;
    // 1) 街歩き: 庭から路地の奥まで駆け抜けて戻り、つぎにコロッセオ前、天使の橋
    const all = STROLLS.filter((s) => stage.world.exists(s.area)), n = all.length + 2, walks: [string, FrameReport][] = [];
    for (const [k, s] of all.entries()) {
      this.label.textContent = `計測中 ${k + 1}/${n} ${s.name}`;
      this.walker.halt();
      try {
        await stage.travel(s.area);
        await stage.gather(); // 街を歩くときと同じように、先にみんなそろえる
      } catch {
        continue; // 読みこめない所は、はからずに先へ
      }
      if (!this.on) return;
      stage.frank.setVisible(true);
      stage.frank.setPose('idle', 0);
      stage.frank.place(s.route[0][0], s.route[0][1], 1.2);
      stage.daniele.place(4, -3, -0.9);
      stage.daniele.setPose('idle', 0);
      stage.daniele.setVisible(s.area === 'garden');
      stage.follow.snap(stage.frank.root.position);
      stage.rig.to(stage.follow.fn, 0);
      this.route = s.route;
      this.i = 1;
      this.next();
      await wait(1200);
      gfx.meter.reset();
      await wait(s.sec * 1000);
      walks.push([s.name, gfx.meter.report(gfx)]);
      if (!this.on) return;
    }
    // 2) リフティング: 自動で打ち合う
    this.label.textContent = `計測中 ${n - 1}/${n} リフティング`;
    this.walker.halt();
    await stage.travel('garden');
    stage.daniele.setVisible(true);
    this.lift = new LiftMode(app, { level: 'normal', auto: () => (Math.random() - 0.5) * 0.12, onEnd: () => undefined, onQuit: () => undefined });
    await wait(400);
    this.lift.open();
    await wait(1500);
    gfx.meter.reset();
    await wait(6000);
    const lift = gfx.meter.report(gfx);
    this.lift.exit();
    this.lift = null;
    if (!this.on) return;
    // 3) AI: 同じ局面を決まった設定で考えさせる
    this.label.textContent = `計測中 ${n}/${n} AIの考える速さ`;
    stage.follow.snap(stage.frank.root.position);
    stage.rig.to(stage.follow.fn, 0);
    gfx.meter.reset();
    const ai: string[] = [];
    for (const [name, lv] of [['やさしい', 'easy'], ['ふつう', 'normal'], ['つよい', 'hard']] as const) {
      const t0 = performance.now();
      try {
        const r = await app.engine.think({ moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8c5 c2c3 d7d6 e1g1 e8g8 h2h3 a7a6'.split(' '), profile: profileFor('daniele', lv), seed: 7 });
        ai.push(`${name} ${Math.round(performance.now() - t0)}ms 深さ${r.depth} ${Math.round(r.nodes / Math.max(1, r.timeMs))}千局面/秒`);
      } catch {
        ai.push(`${name} 失敗`);
      }
      if (!this.on) return;
    }
    const think = gfx.meter.report(gfx);
    this.show(walks, lift, think, ai);
  }

  private next(): void {
    if (!this.on) return;
    const [x, z] = this.route[this.i++ % this.route.length];
    if (!this.walker.goTo(x, z, { stop: 0.7, onArrive: () => this.next() })) setTimeout(() => this.next(), 200);
  }

  private show(walks: [string, FrameReport][], lift: FrameReport, think: FrameReport, ai: string[]): void {
    const g = this.app.gfx, gl = g.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '不明';
    const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    const quality = this.app.save.data.settings.quality, { coat } = this.app.stage, fine = Math.min(lift.fineness, ...walks.map(([, r]) => r.fineness));
    const line = (n: string, r: FrameReport, plain = false) =>
      `${n}: 平均 ${r.fpsAvg.toFixed(1)}fps / 遅い1% ${r.fps1Low.toFixed(1)}fps / 30fps未満のこま ${(r.over33 * 100).toFixed(1)}% / 60fps未満 ${(r.over17 * 100).toFixed(1)}% / CPU ${r.cpuAvg.toFixed(1)}ms(最大${r.cpuMax.toFixed(0)}) / 描画${r.calls}回 ${(r.tris / 1000).toFixed(0)}千面 / ${r.width}x${r.height}(x${r.scale.toFixed(2)}) 毛${furFor(coat, r.fineness, plain)}枚まで`;
    this.report = [
      `フランクチェス ローマ 計測 ${new Date().toISOString().slice(0, 16)}`,
      `端末: ${navigator.userAgent}`,
      `GPU: ${gpu}`,
      `画面: ${innerWidth}x${innerHeight} 倍率${devicePixelRatio} / 画質 ${quality}${g.capped ? '（端末が30fpsに抑えている）' : ''} / 毛 ${coat} / CPU ${navigator.hardwareConcurrency ?? '?'}コア${mem ? ` / JSメモリ ${Math.round(mem.usedJSHeapSize / 1048576)}MB` : ''} / 絵 ${pictureMB().toFixed(0)}MB / 描画が切れた回数 ${this.app.losses}`,
      ...walks.map(([k, r]) => line(k, r)),
      line('リフティング', lift, true),
      line('AI思考中', think),
      `AI: ${ai.join(' / ')}`,
    ].join('\n');
    this.label.remove();
    const row = (n: string, r: FrameReport) => h('div', null, h('b', null, r.fpsAvg.toFixed(0)), `${n} fps`);
    const msg = note('この文字を開発者に送ってください。名前などの個人情報は入っていません。');
    const area = h('textarea', { readonly: true, 'aria-label': '計測結果' });
    area.value = this.report;
    const card = h(
      'div',
      { class: 'endcard' },
      h(
        'div',
        { class: 'card' },
        h('h2', null, '計測が終わりました'),
        h('div', { class: 'nums' }, ...walks.map(([k, r]) => row(k, r)), row('リフティング', lift), row('AI思考中', think)),
        g.capped && note('いま、この端末は速さを30fpsに抑えています。iPhone なら、低電力モードを切ると速くなります。'),
        quality === 'auto' && note(fine === 1 ? 'きめ細かさは「きれい」のまま動きました。' : `重かったので、きめ細かさを自動で${Math.round(fine * 100)}%に下げて動きました。`),
        area,
        msg,
        h(
          'div',
          { class: 'two' },
          button('コピー', {
            class: 'paper',
            icon: 'copy',
            onTap: () => {
              area.select();
              navigator.clipboard?.writeText(this.report).then(
                () => (msg.textContent = 'コピーしました。'),
                () => (msg.textContent = '文字を選んで、コピーしてください。'),
              );
            },
          }),
          button('おわる', { class: 'orange', onTap: () => void leave(card, 200).then(() => this.done()) }),
        ),
      ),
    );
    this.app.ui.append(card);
  }

  update(dt: number): void {
    if (this.lift) return this.lift.update(dt);
    const { frank } = this.app.stage;
    this.walker.update(dt, 0, 0);
    this.app.stage.follow.update(dt, frank.root.position, this.walker.vx, this.walker.vz);
  }
  exit(): void {
    this.on = false;
    this.lift?.exit();
    this.walker.halt();
    void leave(this.ui, 0);
  }
}
