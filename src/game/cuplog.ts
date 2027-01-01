// 「大会の見本」だけの記録。本人がためした試合の、ずれ・点の入った回・画面の速さを、ページの記録（db）に残す。
// 強さの仕上げに使う。名前や端末の種類は集めない。VITE_START=cup のときだけ組み立てに入る。
import { type Came, measure } from '../lifting/skill';
import type { App } from './app';
import type { LiftEnd } from './lift';

interface Db {
  doc(path: string): { set(v: unknown): Promise<unknown> };
}

export class CupLog {
  private balls: Came[] = [];
  private taps: number[] = [];
  private points: [number, boolean][] = [];
  constructor(
    private app: App,
    private m: { round: number; foe: string; ground: string },
    private trick: string | null,
  ) {}
  ball = (b: Came): void => void this.balls.push(b);
  tap = (t: number): void => void this.taps.push(t);
  point = (rally: number, mine: boolean): void => void this.points.push([rally, mine]);

  async keep(r: LiftEnd): Promise<void> {
    const { app, m, balls } = this, s = measure(balls, this.taps), f = app.gfx.meter.report(app.gfx), at = Date.now();
    const note = {
      at, round: m.round + 1, foe: m.foe, ground: m.ground, trick: this.trick, win: r.win, score: `${r.me}-${r.foe}`, sec: Math.round(r.sec), points: this.points.map(([n, me]) => (me ? n : -n)), sd: Math.round(s.sd), mean: Math.round(s.mean),
      fps: Math.round(f.fpsAvg), slow: +f.over33.toFixed(3), offset: app.save.data.settings.offset,
      // 球ごとの、何回めか・届く時間・判定の幅・ずれ（ミリ秒）
      each: balls.map((b, i) => [b.rally, Math.round(b.dur * 1000), Math.round(b.wide * 1000), s.off[i] ?? 'x'].join(',')).join(' '),
    };
    try {
      const c = (window as unknown as { claude?: { use(n: string): Promise<Db | null> } }).claude;
      await (await c?.use('db'))?.doc(`runs/c${at}`).set(note);
    } catch {
      /* 残せなくても、試合はつづけられる */
    }
  }
}
