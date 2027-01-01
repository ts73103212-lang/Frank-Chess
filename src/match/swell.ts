// さいごの一局の、音の重なり。盤の上で起きたことだけから、いま何段めまで聞かせるかを決める（鳴らすのは audio.ts の stems と depth）。
// 0 = 時計と風だけ、1 = 刻む弦、2 = 走る弦と太鼓、3 = 全部。
import { clamp } from '../core/math';

/** 形勢が1手でこれより動いたら、熱くなる（センチポーン） */
const STIR = 80;
/** 熱さは、1手ごとにこの割合まで冷める */
const COOL = 0.74;
/** 兄がはじめの1手を指すまでは、時計だけ */
const HUSH = 2;
/** 形勢がこれより開いたら、もう決まった局面。張りつめるのは、ぶつかった時だけ */
const DECIDED = 900;

/** 盤に下りた1手。ply: その手までの手数（両方）。taken: 取った駒の値打ち。men: 王とポーンのほかの、のこりの駒の数 */
export interface Beat {
  ply: number;
  men: number;
  taken?: number;
  check?: boolean;
  promoted?: boolean;
}

export class Swell {
  depth = 0;
  private heat = 0;
  private edge = 0;
  private known = false;
  private awake = false;

  /** 兄の読んだ形勢（どちらから見てもよい）。ひと息に動いたら熱くなり、かたむいたままなら、下がりにくい */
  judge(cp: number): void {
    if (this.known && Math.abs(cp - this.edge) >= STIR) this.heat += 0.6;
    this.known = true;
    this.edge = cp;
  }
  /** 1手ぶん進める。手が進むほど土台が上がり、駒がぶつかるたびに1段上がって、静かになると下がる */
  move(b: Beat): number {
    const hit = b.taken ? (b.taken >= 9 ? 1 : b.taken >= 3 ? 0.7 : 0.4) : 0;
    this.heat = Math.min(2, this.heat * COOL + hit + (b.check ? 0.5 : 0) + (b.promoted ? 1 : 0));
    return this.rest(b);
  }
  /** だれも指さなくても、曲を始める。はじめの一手を、長く考えているとき */
  wake(b: Pick<Beat, 'ply' | 'men'>): number {
    this.awake = true;
    return this.rest(b);
  }
  /** いまの局面の段。続きから始めたときにも使う */
  rest({ ply, men }: Pick<Beat, 'ply' | 'men'>): number {
    if (ply < HUSH && !this.awake) return (this.depth = 0);
    const e = Math.abs(this.edge), base = 1 + Math.min(1, ply / 40) + (ply >= 64 || men <= 6 ? 0.3 : 0), v = base + this.heat + (e > DECIDED ? 0 : Math.min(0.4, e / 1000));
    // 上がるのは、すぐに。下がるのは、すっかり静まってから
    const up = clamp(Math.floor(v), 1, 3);
    return (this.depth = up >= this.depth ? up : clamp(Math.floor(v + 0.2), 1, this.depth));
  }
}
