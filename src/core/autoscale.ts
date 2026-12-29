/** 描く細かさの段。画面1pxあたりの描画pxに掛ける */
const LEVELS = [1, 0.86, 0.74, 0.62, 0.5];
/** 目標のこま間隔より、この倍率を超えて遅ければ「重い」とみなす */
const HEAVY = 1.22;

/**
 * 画質「自動」の判断。約0.9秒ごとの平均のこま間隔を受け取り、描く細かさを返す。
 *
 * 遅い原因は、画素の多さとは限らない。省電力モードで30fpsに抑えられた端末や、計算が重い端末では、
 * 細かさを下げてもぼやけるだけで速くならない。下げて効かなければ元へ戻し、しばらく試さない。
 */
export class AutoScale {
  private i = 0;
  /** 変えた直後の1回は、作り直しの引っかかりが混ざるので見ない */
  private settle = 0;
  private slow = 0;
  private calm = 0;
  private hold = 0;
  private rest = 0;
  /** 上げ直して失敗するたびに、次に上げるまでを延ばす */
  private patience = 24;
  /** 下げても効かなかったたびに、次に下げてみるまでを延ばす */
  private giveUp = 240;
  private probe: { from: number; base: number } | null = null;

  get scale(): number {
    return LEVELS[this.i];
  }

  next(avgMs: number, targetFps: number): number {
    const goal = 1000 / targetFps, heavy = avgMs > goal * HEAVY;
    if (this.settle > 0) {
      this.settle--;
      return this.scale;
    }
    if (this.hold > 0) this.hold--;
    if (this.rest > 0) this.rest--;
    if (this.probe) this.judge(avgMs, heavy, this.probe);
    else if (heavy) {
      this.calm = 0;
      if (this.rest === 0 && ++this.slow >= 2 && this.i < LEVELS.length - 1) {
        // 上げ直してすぐ重くなったのなら、次はもっと長く待つ
        if (this.hold > 0) this.patience = Math.min(400, this.patience * 2);
        this.probe = { from: this.i, base: avgMs };
        this.go(this.i + 1);
      }
    } else {
      this.slow = 0;
      if (this.i > 0 && this.hold === 0 && ++this.calm > 8) {
        this.go(this.i - 1);
        this.hold = 10;
      }
    }
    return this.scale;
  }

  /**
   * 1段下げた効き目を見る。こま間隔は画面の書きかえに合わせて飛び飛びに変わるので、
   * 途中の1段で変わらなくても、いちばん下まで試してから決める。
   */
  private judge(avgMs: number, heavy: boolean, p: { from: number; base: number }): void {
    if (heavy && this.i < LEVELS.length - 1) return this.go(this.i + 1);
    this.probe = null;
    this.hold = this.patience;
    if (heavy && avgMs > p.base * 0.94) {
      // 画素の多さが原因ではない。ぼかし損なので元へ戻す
      this.go(p.from);
      this.rest = this.giveUp;
      this.giveUp = Math.min(4000, this.giveUp * 2);
    }
  }
  private go(i: number): void {
    this.i = i;
    this.slow = this.calm = 0;
    this.settle = 1;
  }
}
