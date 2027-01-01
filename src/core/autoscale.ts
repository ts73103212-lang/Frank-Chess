/** 描く細かさの段。画面1pxあたりの描画pxに掛ける */
const LEVELS = [1, 0.86, 0.74, 0.62, 0.5];
/** 目標のこま間隔より、この倍率を超えて遅ければ「重い」とみなす */
const HEAVY = 1.22;
/** これも超えて遅ければ「はっきり重い」。2段まとめて下げる。ここまでの少しの重さは、ほかの仕事でたまたま続いただけのことも多い */
const CLEAR = 1.45;
/** 下げてみるまでに要る、重さのしるし。はっきり重ければ1回で2つ、少し重いだけなら1つ。間に軽いときがあれば、数え直す */
const SIGNS = 4;
/** 判断の材料をためる時間(ms)。重いと分かりかけたら短く見て、早く下げきる。遊びの出だしを、長くカクつかせない */
const WINDOW = 900, QUICK = 450;
/** 細かさを変えた直後の、作り直しの引っかかりを見ないでおく時間(ms) */
const SETTLE = 300;
/** これより長い間隔は、一度きりなら読み込みなどの引っかかり、続くなら本当に重い(ms) */
const HITCH = 250;
/** これより長い間隔は、ほかの画面へ移っていた間の空白(ms) */
const AWAY = 1500;
/** 30fps の、こまの間隔(ms) */
const HALF = 1000 / 30;
/**
 * 下げても効かなかったとき、次に下げてみるまで（約0.9秒が1）。30fpsちょうどにそろっているなら、画素と関係ない重さなので、
 * 待っても変わらない。まちまちに遅いなら、うしろの仕事や熱のせいで、そのうち事情が変わる
 */
const LONG = 240, SHORT = 40;

/**
 * 画質「自動」の判断。約0.9秒ごとの平均のこま間隔から、描く細かさを決める。
 *
 * 遅い原因は、画素の多さとは限らない。計算が重い端末では、細かさを下げてもぼやけるだけで速くならない。
 * 下げて効かなければ元へ戻し、しばらく試さない。端末がこまを抑えているときは、ねらう速さのほうを下げる（Throttle）。
 */
export class AutoScale {
  private i = 0;
  /** 変えた直後の1回は、作り直しの引っかかりが混ざるので見ない */
  private settle = 0;
  private slow = 0;
  private calm = 0;
  private hold = 0;
  /** 下げても効かなかったあと、次に試すまで。doubt は、少し重いだけのとき。こちらは、場面が替わっても数え直さない */
  private rest = 0;
  private doubt = 0;
  /** 上げ直して失敗するたびに、次に上げるまでを延ばす */
  private patience = 24;
  /** 下げても効かなかったたびに、次に下げてみるまでを、倍に延ばす */
  private vain = 1;
  /** 下げても、30fpsちょうどのままだったか */
  private stuck = false;
  /** 下げて試しているところ。late は、下げる前のおくれ（目標の何倍か）。seen は、いまの段を1回見たときのおくれ */
  private probe: { from: number; late: number; seen: number | null } | null = null;
  /** 重いと見えてからの、おくれの合計と回数 */
  private heavy = { sum: 0, n: 0 };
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
    if (this.stuck) return;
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
    // 30fpsをねらうときは、こまが少ない。同じくらいの数を見てから決める
    const few = Math.max(1, 45 / targetFps);
    if (this.sum < (this.settle > 0 ? SETTLE : (this.slow > 0 || (this.probe && this.probe.seen === null) ? QUICK : WINDOW) * few)) return false;
    const was = this.scale, avg = this.sum / this.count;
    this.sum = this.count = 0;
    return this.next(avg, targetFps) !== was;
  }

  next(avgMs: number, targetFps: number): number {
    const late = (avgMs * targetFps) / 1000;
    if (this.settle > 0) {
      this.settle--;
      return this.scale;
    }
    if (this.hold > 0) this.hold--;
    if (this.rest > 0) this.rest--;
    if (this.doubt > 0) this.doubt--;
    if (this.probe) this.judge(late, avgMs, this.probe);
    else if (late > HEAVY) {
      this.calm = 0;
      if (this.rest > 0 || (this.doubt > 0 && late <= CLEAR) || this.i === LEVELS.length - 1) return this.scale;
      if (!this.slow) this.heavy = { sum: 0, n: 0 };
      this.slow += late > CLEAR ? 2 : 1;
      this.heavy.sum += late;
      this.heavy.n++;
      if (this.slow >= SIGNS) {
        // 上げ直してすぐ重くなったのなら、次はもっと長く待つ
        if (this.hold > 0) this.patience = Math.min(400, this.patience * 2);
        this.probe = { from: this.i, late: this.heavy.sum / this.heavy.n, seen: null };
        this.go(this.lower(late));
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
   * 効いたと言えるのは、おくれが半分より減ったか、こまの間隔が15%より縮んだとき。たまたまそう見えることもあるので、決める前に、もう1回、長めに見る
   */
  private judge(late: number, avgMs: number, p: { from: number; late: number; seen: number | null }): void {
    const now = p.seen === null ? late : (p.seen + late * 2) / 3, last = this.i === LEVELS.length - 1;
    const better = now <= Math.max((p.late + 1) / 2, p.late * 0.85), done = better && now <= HEAVY;
    if (p.seen === null && (done || last)) {
      p.seen = late;
      return;
    }
    p.seen = null;
    if (!done && !last) return this.go(this.lower(late));
    this.probe = null;
    this.hold = this.patience;
    if (better) return;
    // 画素の多さが原因ではない。ぼかし損なので元へ戻す
    this.go(p.from);
    this.stuck = Math.abs(avgMs - HALF) < 1.5;
    this.rest = Math.min(4000, (this.stuck ? LONG : SHORT) * this.vain);
    this.doubt = Math.max(LONG, this.rest);
    this.vain *= 2;
  }
  /** 次に下げる段 */
  private lower(late: number): number {
    return Math.min(LEVELS.length - 1, this.i + (late > CLEAR ? 2 : 1));
  }
  private go(i: number): void {
    this.i = i;
    this.slow = this.calm = 0;
    this.settle = 1;
  }
}

/** 何こまをならして見るか */
const SPAN = 12;
/**
 * ならしてこれより短ければ、抑えられていない(ms)。抑えられた端末では、呼ばれるのが遅れても、そのつぎが近づくだけで、
 * 12こまをならせば 30.5ms を切らない
 */
const SWIFT = 30;
/** 描くのを休んで確かめる、いちばん長いこま数 */
const TRIES = 8;
/** 抑えられていなかったとき・はっきりしなかったとき、次に確かめるまで(ms)。抑えられていなければ、だんだん間をあける */
const AGAIN = 30_000, UNSURE = 5_000, LONGEST = 300_000;

/**
 * 端末が、こまを30fpsに抑えているか（iPhone の低電力モードなど）。
 *
 * 描くのが重くて30fpsなのか、端末が抑えているのかは、こまの間隔だけでは見分けられない。取りちがえると、
 * 細かさを下げては上げ直すのをくり返し、ぼやけてカクつく。そこで、遅いと気づいたら、ほんの数こまだけ描くのを休む。
 * 何も描かなくても33msおきにしか呼ばれなければ、抑えられている。
 */
export class Throttle {
  /** 抑えられている */
  on = false;
  private ms: number[] = [];
  private tries = 0;
  private wait = 0;
  private again = AGAIN;

  /** 確かめているところ。この間は、何も描かない（画面には、前の絵が残る） */
  get asking(): boolean {
    return this.tries > 0;
  }

  /** 見ていた分を捨てる。描き直しが要るときや、画面を離れていたとき */
  drop(): void {
    this.tries = 0;
    this.ms.length = 0;
  }

  /** こまの間隔を1つずつ受け取る。may: 確かめてよいか。幕の裏で読みこんでいる間は、ほかの仕事で遅いだけのことがある */
  feed(ms: number, may: boolean): void {
    if (ms >= AWAY || (this.asking && !may)) return this.drop();
    this.wait -= ms;
    this.ms.push(ms);
    if (this.asking) this.judge();
    else this.watch(may);
  }

  private watch(may: boolean): void {
    if (this.ms.length > SPAN) this.ms.shift();
    if (this.ms.length < SPAN) return;
    // 一度きりの長い引っかかりで、遅いと決めつけない
    const all = this.ms.reduce((a, x) => a + Math.min(x, HALF * 2), 0);
    if (all < SPAN * SWIFT) this.on = false;
    else if (may && !this.on && this.wait <= 0) {
      this.drop();
      this.tries = TRIES;
    }
  }

  private judge(): void {
    this.tries--;
    // はじめの1つには、休む前に描いた分が混ざる
    const v = this.ms.slice(1).slice(-3);
    if (v.length === 3) {
      if (v.every((x) => Math.abs(x - HALF) < 5)) {
        this.on = true;
        return this.drop();
      }
      if (v[0] + v[1] + v[2] < HALF * 1.8) {
        this.wait = this.again;
        this.again = Math.min(LONGEST, this.again * 2);
        return this.drop();
      }
    }
    if (!this.tries) {
      this.wait = UNSURE;
      this.drop();
    }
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
  /** 端末が、こまを抑えているか。どの場面でも同じ */
  readonly throttle = new Throttle();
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
  /** こまの間隔を1つずつ受け取る。細かさを変えたら true。hold の間（幕の裏の読みこみ）は、遅くても変えない */
  feed(s: Scene, ms: number, fps: number, hold = false): boolean {
    const t = this.throttle;
    t.feed(ms, !hold);
    // 抑えられている間は、30fpsで動いていれば十分。そのとき見つけた段は、ふだんの目安にならないので覚えない
    if (hold || t.asking || !this.of(s).feed(ms, t.on ? Math.min(fps, 30) : fps)) return false;
    if (!t.on) this.keep(s);
    return true;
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
