/// <reference lib="webworker" />
// 絵を開いて、GPU がそのまま読める形にする係。大きな絵を開いて縮める間も、ゲームは止まらない。
import { type Dye, dyePixels } from '../characters/coat';
import { astcSize, encodeAstc, THUMB } from './astc';

export type Shape =
  /** 不透明の色の絵。4分の1の大きさ */
  | 'solid'
  /** 透けのある絵。4分の1の大きさ */
  | 'cut'
  /** 白黒の絵。1色分だけ */
  | 'gray';
export interface Job {
  id: number;
  blob: Blob;
  shape: Shape;
  /** 小さくした絵も、1×1 まで順に作る */
  mips: boolean;
  /** 縦横を半分にする */
  half: boolean;
  /** 街のねこの毛の色に染める。shape が solid の絵だけ */
  dye?: Dye;
}
/** 仕事の調子。slow なら、少し縮めては休む */
export interface Pace {
  slow: boolean;
}
export interface Level {
  data: Uint8Array;
  width: number;
  height: number;
}
export interface Done {
  id: number;
  levels?: Level[];
  /** 白黒の絵を 128×128 にならした物 */
  thumb?: Uint8Array;
  error?: string;
}

/** 一度に開く高さ。4の倍数で、半分にしても4の倍数 */
const BAND = 256;

const LIN = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
const GAMMA = Uint8Array.from({ length: 4097 }, (_, i) => Math.round(255 * (i / 4096) ** (1 / 2.2)));

/** 縦横を半分に。明るさは光の量で平均する（そのままの数字で平均すると、遠くの絵が暗くなる） */
function halve(src: Uint8Array | Uint8ClampedArray, w: number, h: number, out: Uint8Array, at: number): void {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1);
  for (let y = 0, o = at; y < H; y++) {
    const a = Math.min(y * 2, h - 1) * w, b = Math.min(y * 2 + 1, h - 1) * w;
    for (let x = 0; x < W; x++, o += 4) {
      const p = Math.min(x * 2, w - 1), q = Math.min(x * 2 + 1, w - 1), i = (a + p) * 4, j = (a + q) * 4, k = (b + p) * 4, l = (b + q) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = GAMMA[((LIN[src[i + c]] + LIN[src[j + c]] + LIN[src[k + c]] + LIN[src[l + c]]) * 1024 + 0.5) | 0];
      out[o + 3] = 255;
    }
  }
}

/** 透明な画素の色を、となりの見える色で埋める。黒いままだと、ふちが黒ずむ */
function bleed(p: Uint8ClampedArray, w: number, h: number): void {
  const px = new Uint32Array(p.buffer, p.byteOffset, w * h);
  for (let y = 0; y < h; y++)
    for (const [from, to, d] of [[0, w, 1], [w - 1, -1, -1]]) {
      let last = 0;
      for (let x = from; x !== to; x += d) {
        const i = y * w + x;
        if (px[i] >>> 24) last = px[i] & 0xffffff;
        else if (!(px[i] & 0xffffff) && last) px[i] = last;
      }
    }
  for (let i = w; i < w * h; i++) if (!px[i]) px[i] = px[i - w] & 0xffffff;
  for (let i = w * (h - 1) - 1; i >= 0; i--) if (!px[i]) px[i] = px[i + w] & 0xffffff;
}

let slow = false, since = 0;
/** 帯ごとの、ひと息。ゆっくりのときは、働いた時間の1.5倍だけ休む。休んでいる間に、急ぐ知らせも届く */
async function breathe(): Promise<void> {
  if (slow) await new Promise((r) => setTimeout(r, Math.min(300, (performance.now() - since) * 1.5)));
  since = performance.now();
}

async function run(j: Job): Promise<Omit<Done, 'id'>> {
  const o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' } as const;
  let im = await createImageBitmap(j.blob, o);
  since = performance.now();
  if (j.half) {
    const big = im;
    im = await createImageBitmap(big, { ...o, resizeWidth: big.width >> 1, resizeHeight: big.height >> 1, resizeQuality: 'medium' });
    big.close();
  }
  const { width: w, height: h } = im, c = new OffscreenCanvas(w, Math.min(BAND, h)), g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('canvas');
  const levels: Level[] = [];
  const level = (width: number, height: number): Uint32Array => {
    const data = new Uint8Array(astcSize(width, height));
    levels.push({ data, width, height });
    return new Uint32Array(data.buffer);
  };
  if (j.shape === 'gray') {
    const data = new Uint8Array(w * h), sum = new Float64Array(THUMB * THUMB), n = new Uint32Array(THUMB * THUMB);
    for (let y0 = 0; y0 < h; y0 += BAND) {
      const bh = Math.min(BAND, h - y0);
      g.drawImage(im, 0, -y0);
      const p = g.getImageData(0, 0, w, bh).data;
      for (let y = 0; y < bh; y++) {
        const at = (y0 + y) * w, ty = (((y0 + y) * THUMB) / h | 0) * THUMB;
        for (let x = 0; x < w; x++) {
          const v = (data[at + x] = p[(y * w + x) * 4]), t = ty + ((x * THUMB) / w | 0);
          sum[t] += v;
          n[t]++;
        }
      }
      await breathe();
    }
    im.close();
    return { levels: [{ data, width: w, height: h }], thumb: Uint8Array.from(sum, (v, i) => v / Math.max(1, n[i])) };
  }
  if (j.shape === 'cut') {
    c.height = h;
    g.drawImage(im, 0, 0);
    im.close();
    const p = g.getImageData(0, 0, w, h).data;
    bleed(p, w, h);
    encodeAstc(p, w, h, true, level(w, h));
    return { levels };
  }
  // 大きな絵を丸ごと広げないよう、帯に分けて開く
  const to = level(w, h), row = astcSize(w, 4) / 4;
  let W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), small = j.mips ? new Uint8Array(W * H * 4) : null;
  for (let y0 = 0; y0 < h; y0 += BAND) {
    const bh = Math.min(BAND, h - y0);
    g.drawImage(im, 0, -y0);
    const p = g.getImageData(0, 0, w, bh).data;
    if (j.dye) dyePixels(j.dye, p);
    encodeAstc(p, w, bh, false, to, y0 * row);
    if (small && y0 >> 1 < H) halve(p, w, bh, small, (y0 >> 1) * W * 4);
    await breathe();
  }
  im.close();
  while (small) {
    encodeAstc(small, W, H, false, level(W, H));
    if (W > 200) await breathe();
    if (W === 1 && H === 1) break;
    const w2 = Math.max(1, W >> 1), h2 = Math.max(1, H >> 1), next = new Uint8Array(w2 * h2 * 4);
    halve(small, W, H, next, 0);
    [small, W, H] = [next, w2, h2];
  }
  return { levels };
}

// 1枚ずつ。何枚も同時に広げると、それだけで記憶がいっぱいになる
let queue = Promise.resolve();
self.onmessage = (e: MessageEvent<Job | Pace>) => {
  const j = e.data;
  if ('slow' in j) return void (slow = j.slow);
  queue = queue.then(async () => {
    let r: Omit<Done, 'id'>;
    try {
      r = await run(j);
    } catch (x) {
      r = { error: String(x) };
    }
    (self as unknown as DedicatedWorkerGlobalScope).postMessage({ id: j.id, ...r } satisfies Done, [...(r.levels ?? []).map((l) => l.data.buffer as ArrayBuffer), ...(r.thumb ? [r.thumb.buffer as ArrayBuffer] : [])]);
  });
};
