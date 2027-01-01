/** 描く細かさの段。画面1pxあたりの描画pxに掛ける */
const LEVELS = [1, 0.86, 0.74, 0.62, 0.5];
/** 目標のこま間隔より、この倍率を超えて遅ければ「重い」とみなす */
const HEAVY = 1.22;
/** これも超えて遅ければ「とても重い」。1段ずつではなく、2段まとめて下げる */
const SEVERE = 1.8;
/** 判断の材料をためる時間(ms)。重いと分かりかけたら短く見て、早く下げきる。遊びの出だしを、長くカクつかせない */
const WINDOW = 900, QUICK = 450;
/** 細かさを変えた直後の、作り直しの引っかかりを見ないでおく時間(ms) */
const SETTLE = 300;
/** これより長い間隔は、一度きりなら読み込みなどの引っかかり、続くなら本当に重い(ms) */
const HITCH = 250;
/** これより長い間隔は、ほかの画面へ移っていた間の空白(ms) */
const AWAY = 1500;
/** 省電力などで、端末が30fpsに抑えているときの間隔(ms)。ほぼこの通りにそろう */
const CAPPED = 1000 / 30;
/**
 * 下げても効かなかったとき、次に下げてみるまで（約0.9秒が1）。端末が抑えているなら、待っても変わらない。
 * まちまちに遅いなら、うしろの仕事や熱のせいで、そのうち事情が変わる
 */
const LONG = 240, SHORT = 40;

/**
 * 画質「自動」の判断。約0.9秒ごとの平均のこま間隔から、描く細かさを決める。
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
  /** 下げても効かなかったたびに、次に下げてみるまでを、倍に延ばす */
  private vain = 1;
  /** 下げても効かなかったのは、端末が30fpsに抑えているからか */
  private capped = false;
  private probe: { from: number; base: number } | null = null;
  private sum = 0;
  private count = 0;
  private dragging = false;

  /**
   * start: はじめの段。前にちょうどよかった所から始める。
   * wait: はじめの段から上げてみるまでと、上げて重かったあとに待つ長さ（約0.9秒が1）。省くと、余裕があればすぐ上げる
   */
  constructor(start = 0, wait = 0) {
    this.i = Math.max(0, Math.min(LEVELS.length - 1, Math.round(start) || 0));
    if (wait) this.hold = this.patience = wait;
  }
  get level(): number {
    return this.i;
  }

  get scale(): number {
    return LEVELS[this.i];
  }

  /** 幕の裏の引っかかりを数えない。場面が見え始めた所から、はかり直す。細かさを上げてみるのも、しばらくあとで */
  fresh(): void {
    this.sum = this.count = this.slow = this.calm = 0;
  }

  /** 幕が上がって、新しい場面になった。重さの事情も変わるので、前にあきらめていても、見直してよい */
  renew(): void {
    this.fresh();
    if (this.capped) return;
    this.rest = 0;
    this.vain = 1;
  }

  /** こまの間隔を1つずつ受け取る。細かさを変えたら true */
  feed(ms: number, targetFps: number): boolean {
    const once = ms > HITCH && !this.dragging;
    this.dragging = ms > HITCH && ms < AWAY;
    if (once || ms >= AWAY) return false;
    this.sum += ms;
    this.count++;
    if (this.sum < (this.settle > 0 ? SETTLE : this.slow > 0 || this.probe ? QUICK : WINDOW)) return false;
    const was = this.scale, avg = this.sum / this.count;
    this.sum = this.count = 0;
    return this.next(avg, targetFps) !== was;
  }

  next(avgMs: number, targetFps: number): number {
    const goal = 1000 / targetFps, heavy = avgMs > goal * HEAVY;
    if (this.settle > 0) {
      this.settle--;
      return this.scale;
    }
    if (this.hold > 0) this.hold--;
    if (this.rest > 0) this.rest--;
    if (this.probe) this.judge(avgMs, goal, this.probe);
    else if (heavy) {
      this.calm = 0;
      if (this.rest === 0 && ++this.slow >= 2 && this.i < LEVELS.length - 1) {
        // 上げ直してすぐ重くなったのなら、次はもっと長く待つ
        if (this.hold > 0) this.patience = Math.min(400, this.patience * 2);
        this.probe = { from: this.i, base: avgMs };
        this.go(this.lower(avgMs, goal));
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
  private judge(avgMs: number, goal: number, p: { from: number; base: number }): void {
    const heavy = avgMs > goal * HEAVY;
    if (heavy && this.i < LEVELS.length - 1) return this.go(this.lower(avgMs, goal));
    this.probe = null;
    this.hold = this.patience;
    if (heavy && avgMs > p.base * 0.94) {
      // 画素の多さが原因ではない。ぼかし損なので元へ戻す
      this.go(p.from);
      this.capped = Math.abs(avgMs - CAPPED) < 1.5;
      this.rest = Math.min(4000, (this.capped ? LONG : SHORT) * this.vain);
      this.vain *= 2;
    }
  }
  /** 次に下げる段 */
  private lower(avgMs: number, goal: number): number {
    return Math.min(LEVELS.length - 1, this.i + (avgMs > goal * SEVERE ? 2 : 1));
  }
  private go(i: number): void {
    this.i = i;
    this.slow = this.calm = 0;
    this.settle = 1;
  }
}

/** ちょうどよい細かさが違う場面。歩く・犬に寄って話す・盤に向かう・蹴る */
export type Scene = 'walk' | 'talk' | 'board' | 'lift';
/** 端末に置く覚え書き。旅の記録とは別 */
export interface Memo {
  get(key: string): number | null;
  set(key: string, v: number | null): void;
}
const KEYS = { talk: 'frank-chess-fine-talk', lift: 'frank-chess-fine60' } as const;
/** スマホの会話の、はじめの段。重いと分かってから下げると、話しかけるたびに出だしの2秒ほどがカクつく */
const TALK = 3;
/** 会話の細かさを上げてみるまでの長さ。約1分 */
const TALK_WAIT = 60;

/**
 * 場面ごとの調整係。会話では犬が大きく映り、歩いているときと同じ細かさでは重い端末がある。
 * 別々に持てば、会話は軽く始まり、終わればすぐ、歩いていたときの細かさへもどる。
 * 盤は軽いので、指している間に細かさが上がりきる。街と同じ物を使うと、重い所へもどった出だしの2秒ほどがカクつく
 */
export class Tuners {
  private all = new Map<Scene, AutoScale>();
  /** touch: スマホやタブレットか */
  constructor(
    private memo: Memo,
    private touch: boolean,
  ) {}

  of(s: Scene): AutoScale {
    let a = this.all.get(s);
    if (!a) this.all.set(s, (a = this.make(s)));
    return a;
  }
  private make(s: Scene): AutoScale {
    const walk = this.all.get('walk')?.level ?? 0;
    if (s === 'walk') return new AutoScale();
    if (s === 'board') return new AutoScale(walk);
    // はじめてなら、会話で軽くした段も目安にする。リフティングは、いちばんこまを落としたくない
    if (s === 'lift') return new AutoScale(Math.max(walk, this.memo.get(KEYS.lift) ?? this.all.get('talk')?.level ?? 0));
    return new AutoScale(this.memo.get(KEYS.talk) ?? Math.max(walk, this.touch ? TALK : 0), TALK_WAIT);
  }
  /** いまの段を、次に開いたときのために覚える */
  keep(s: Scene): void {
    if (s === 'talk' || s === 'lift') this.memo.set(KEYS[s], this.of(s).level);
  }
  clear(): void {
    this.all.clear();
    this.memo.set(KEYS.talk, null);
    this.memo.set(KEYS.lift, null);
  }
}
