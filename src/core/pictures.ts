import * as THREE from 'three';
import { type Dye, dyed } from '../characters/coat';
import { THUMB } from './astc';
import type { Done, Job, Level, Pace, Shape } from './pictures.worker';

/**
 * 絵の持ち方。
 *
 * スマホでは、大きな絵をそのまま持つと GPU の記憶がすぐいっぱいになり、描画が丸ごと切られる。
 * そのとき iPhone では ImageBitmap の中身も一緒に消えるので、描画が戻っても絵が黒いままになる。
 * そこで、
 *   1. 縮めた形（ASTC）を読める GPU では、別の処理の中で縮めて、4分の1の大きさで持つ。元の数字も手もとに残る
 *   2. 縮めない絵は、送り終えたら ImageBitmap を手放し、切れたときは元のファイルから開き直す
 */

let astc = false;
/** 描画の口ができたら、縮めた絵を読めるかを調べる */
export function probe(r: THREE.WebGLRenderer): void {
  astc = r.extensions.has('WEBGL_compressed_texture_astc') && typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined';
}

interface Kept {
  /** GPU の中での大きさ（バイト） */
  bytes: number;
  /** 描画が切れたあと、絵を開き直す。手もとに数字が残っている絵には無い */
  revive?: () => Promise<void>;
}
/** いま生きている絵 */
const kept = new Map<THREE.Texture, Kept>();
function keep(t: THREE.Texture, k: Kept): THREE.Texture {
  kept.set(t, k);
  t.addEventListener('dispose', () => {
    kept.delete(t);
    (t.image as Partial<ImageBitmap> | null)?.close?.();
  });
  return t;
}
/** いま GPU に置いている絵の、およその大きさ（MB）。of を渡すと、その絵の分だけ */
export const pictureMB = (of: Iterable<THREE.Texture> = kept.keys()): number => [...of].reduce((a, t) => a + (kept.get(t)?.bytes ?? 0), 0) / 1e6;

/** 描画が切れて戻ったときに、消えた絵を開き直す。thin なら、縮めた絵のいちばん細かい段を捨てて、4分の1にする */
export async function reviveAll(thin = false): Promise<void> {
  await Promise.all([...kept].map(([t, k]) => k.revive?.().catch(() => undefined) ?? thinOut(t, k, thin)));
}
function thinOut(t: THREE.Texture, k: Kept, thin: boolean): void {
  const m = t.mipmaps as Level[] | undefined;
  if (!thin || !m || m.length < 9) return;
  m.shift();
  t.image = { width: m[0].width, height: m[0].height };
  k.bytes /= 4;
}

// ---------------------------------------------------------------- 縮める係
/** 2人で手分けする。1人が同時に開くのは1枚だけなので、広げた絵は多くて2枚 */
const workers: Worker[] = [];
let count = 0;
const waiting = new Map<number, (d: Done) => void>();
/** 係ごとの、いま頼んでいる枚数。1人に1枚ずつ渡す。まとめて渡すと、途中で休ませられない */
const busy = [0, 0];
const line: (() => void)[] = [];
async function ask(j: Omit<Job, 'id'>): Promise<Done> {
  while (astc && (gate || (rush ? busy[0] && busy[1] : busy[0] || busy[1]))) await (gate ? gate.wait : new Promise<void>((go) => line.push(go)));
  // 並んでいる間に、係が動かないと分かった
  if (!astc) throw new Error('worker');
  const who = busy[0] <= busy[1] ? 0 : 1;
  busy[who]++;
  try {
    return await new Promise<Done>((ok, no) => {
      const id = ++count;
      waiting.set(id, (d) => (d.error ? no(new Error(d.error)) : ok(d)));
      const w = (workers[who] ??= start());
      watch();
      w.postMessage({ id, ...j } satisfies Job);
    });
  } finally {
    busy[who]--;
    line.shift()?.();
  }
}

/**
 * 急いでいる仕事の数。幕の裏では、2人がかりで休まず縮める。
 * 0 なら、遊んでいる最中の先読み。1人が、少し縮めては休む。計算の口を取り合って、歩いている画面がカクつくため
 */
let rush = 0;
export const rushing = (): boolean => rush > 0;
/** 急いでほしい間、呼んでおく。戻り値を呼ぶと、おしまい */
export function hurry(): () => void {
  let on = true;
  pace(1);
  return () => {
    if (on) pace(-1);
    on = false;
  };
}
function pace(d: number): void {
  const was = !!rush;
  rush += d;
  if (was === !!rush) return;
  for (const w of workers) w?.postMessage({ slow: !rush } satisfies Pace);
  if (rush) for (const go of line.splice(0)) go();
}

/** 休んでいる間の門。閉じている間は、新しい絵を開き始めない（もう頼んだ分は、そのまま終わらせる） */
let gate: { wait: Promise<void>; open: () => void } | null = null;
async function opened(): Promise<void> {
  while (gate) await gate.wait;
}
/** じゃまをしたくない場面（対局・リフティング）の間、先読みの絵を開くのを休む */
export function restPictures(on: boolean): void {
  if (on === !!gate) return;
  if (!on) {
    gate!.open();
    gate = null;
    return;
  }
  let open!: () => void;
  const wait = new Promise<void>((r) => (open = r));
  gate = { wait, open };
}
function start(): Worker {
  const w = new Worker(new URL('./pictures.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (e: MessageEvent<Done>) => {
    quiet = 0;
    waiting.get(e.data.id)?.(e.data);
    waiting.delete(e.data.id);
  };
  w.onerror = giveUp;
  w.postMessage({ slow: !rush } satisfies Pace);
  return w;
}
/** 係が動かない端末では、これから先の絵も、ふつうの持ち方にする */
function giveUp(): void {
  astc = false;
  for (const [id, f] of waiting) f({ id, error: 'worker' });
  waiting.clear();
  // 並んで待っている絵も、みんな起こす。1枚ずつ起こすと、残りが待ち続ける
  for (const go of line.splice(0)) go();
}
/** 頼んだのに、画面を見ている間に続けて12秒も返事が無ければ、あきらめる。画面を閉じている間は数えない */
let quiet = 0;
let watching = 0;
function watch(): void {
  if (watching) return;
  quiet = 0;
  watching = window.setInterval(() => {
    if (waiting.size && !document.hidden && ++quiet > 12) giveUp();
    if (waiting.size) return;
    clearInterval(watching);
    watching = 0;
  }, 1000);
}

export interface PictureOptions {
  shape?: Shape;
  mips: boolean;
  half?: boolean;
  /** 街のねこの毛の色に染める。色の絵（solid）だけ */
  dye?: Dye;
}

/** 絵を1枚、GPU に渡せる形で開く。向き・くり返しなどは、呼んだ側で決める */
export async function openPicture(blob: Blob, o: PictureOptions): Promise<THREE.Texture> {
  await opened();
  if (astc && o.shape) {
    try {
      return packed(await ask({ blob, shape: o.shape, mips: o.mips, half: !!o.half, dye: o.dye }), o);
    } catch {
      /* 縮められなかった絵は、ふつうに開く */
    }
  }
  const open = async (): Promise<ImageBitmap | HTMLImageElement | HTMLCanvasElement> => {
    const im = await decode(blob, !!o.half);
    if (!o.dye) return im;
    const c = dyed(o.dye, im, im.width, im.height);
    (im as Partial<ImageBitmap>).close?.();
    return c;
  };
  const src = await open(), t = new THREE.Texture(src as unknown as HTMLImageElement);
  t.premultiplyAlpha = false;
  if (o.shape === 'gray') {
    t.format = THREE.RedFormat;
    t.userData.thumb = thumb(src);
  }
  t.generateMipmaps = o.mips;
  t.minFilter = o.mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  // GPU へ送り終えたら、開いた絵は要らない。持ち続けると、同じ絵を2重に持つことになる
  t.onUpdate = () => (t.image as Partial<ImageBitmap>).close?.();
  t.needsUpdate = true;
  return keep(t, {
    bytes: src.width * src.height * (o.shape === 'gray' ? 1 : 4) * (o.mips ? 4 / 3 : 1),
    revive: async () => {
      const im = await open();
      if (!kept.has(t)) return void (im as Partial<ImageBitmap>).close?.();
      t.image = im as HTMLImageElement;
      t.needsUpdate = true;
    },
  });
}

function packed(d: Done, o: PictureOptions): THREE.Texture {
  const m = d.levels!, { width, height } = m[0];
  let t: THREE.Texture;
  if (o.shape === 'gray') {
    t = new THREE.DataTexture(m[0].data as Uint8Array<ArrayBuffer>, width, height, THREE.RedFormat);
    t.userData.thumb = d.thumb;
    t.generateMipmaps = o.mips;
  } else {
    t = new THREE.CompressedTexture(m as unknown as THREE.CompressedTextureMipmap[], width, height, THREE.RGBA_ASTC_4x4_Format);
  }
  t.magFilter = THREE.LinearFilter;
  t.minFilter = o.mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.needsUpdate = true;
  return keep(t, { bytes: m.reduce((a, l) => a + l.data.length, 0) });
}

// ---------------------------------------------------------------- ふつうの開き方
/** 明るさの粗い地図 */
function thumb(src: CanvasImageSource): Uint8Array | null {
  try {
    const n = THUMB, c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(src, 0, 0, n, n);
    const p = g.getImageData(0, 0, n, n).data;
    return Uint8Array.from({ length: n * n }, (_, i) => p[i * 4]);
  } catch {
    return null;
  }
}

export async function decode(blob: Blob, half = false): Promise<ImageBitmap | HTMLImageElement> {
  try {
    if (oldWebKit()) throw new Error('img で読む');
    // 展開をメインの処理から切り離し、読み込み中もカクつかせない
    const small = half ? await createImageBitmap(blob) : null;
    const im = await createImageBitmap(blob, {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
      ...(small ? { resizeWidth: small.width >> 1, resizeHeight: small.height >> 1, resizeQuality: 'medium' as const } : {}),
    });
    small?.close();
    return im;
  } catch {
    return imageElement(blob);
  }
}

/**
 * Safari 16 以前は、createImageBitmap が「透明を色に掛けない」指定を守らず、葉のふちが黒ずむ。
 * three.js の GLTFLoader と同じく、17 より前では使わない。
 */
export function oldWebKit(ua = navigator.userAgent): boolean {
  const m = /\bOS (\d+)_\d+(?:_\d+)? like Mac OS X/.exec(ua) ?? (/^((?!chrome|android).)*safari/i.test(ua) ? /Version\/(\d+)/.exec(ua) : null);
  return !!m && Number(m[1]) < 17;
}

function imageElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const im = new Image();
    im.onload = () => {
      URL.revokeObjectURL(url);
      resolve(im);
    };
    im.onerror = () => reject(new Error('image'));
    im.src = url;
  });
}
