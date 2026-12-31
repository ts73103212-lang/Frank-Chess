// 街のねこ。ローマのねこ（ティトとアドリアーノ）の形をそのまま使い、毛の色と名前だけを替える。
// 色は「暗い所・まん中・明るい所」の3色で決める。目と鼻の色は、もとのねこのまま残る。

export type CatBase = 'tito' | 'adriano';
export interface Coat {
  dark: string;
  mid: string;
  light: string;
}
/** すぐに使える毛の色 */
export const COATS = {
  black: { dark: '#0b0a0d', mid: '#2b2930', light: '#b9b2ac' },
  tuxedo: { dark: '#0d0c10', mid: '#37343d', light: '#fbf8f2' },
  white: { dark: '#a99a8c', mid: '#e9e0d4', light: '#fffdf8' },
  cream: { dark: '#8a5b33', mid: '#dfb988', light: '#fff5e2' },
  brown: { dark: '#2a180e', mid: '#7d5636', light: '#f0dfc6' },
  silver: { dark: '#3a3f4a', mid: '#9aa2ae', light: '#f6f7f9' },
  rust: { dark: '#4a1c0c', mid: '#b4552a', light: '#fbe3cb' },
  smoke: { dark: '#1d2330', mid: '#525c70', light: '#dfe4ea' },
} satisfies Record<string, Coat>;

export interface Mob {
  id: string;
  base: CatBase;
  coat: Coat;
}
const MOBS = new Map<string, Mob>();
export const addMob = (m: Mob): void => void MOBS.set(m.id, m);
export const mobOf = (id: string): Mob | null => MOBS.get(id) ?? null;
/** 形と絵のもとになる名前。色替えのねこなら、もとのねこ */
export const modelOf = (id: string): string => MOBS.get(id)?.base ?? id;
export const isCat = (id: string): boolean => modelOf(id) === 'tito' || modelOf(id) === 'adriano';

type Rgb = [number, number, number];
const hex = (s: string): Rgb => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) as Rgb;
const step = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 色みを残す割合。目（ティトは緑、アドリアーノは琥珀）と、口や鼻の桃色は、染めない */
function keep(base: CatBase, r: number, g: number, b: number): number {
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), c = hi - lo, sat = hi ? c / hi : 0;
  if (c < 0.02) return 0;
  const hue = (hi === r ? ((g - b) / c + 6) % 6 : hi === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60;
  const pink = (hue > 335 || hue < 9 ? 1 : 0) * step(0.16, 0.34, sat) * step(0.32, 0.55, hi);
  const eye = base === 'tito' ? step(50, 62, hue) * step(178, 160, hue) * step(0.22, 0.4, sat) : step(20, 28, hue) * step(66, 56, hue) * step(0.5, 0.66, sat);
  return Math.max(pink, eye);
}
/** 染めるのに要ること。もとのねこと、毛の3色 */
export type Dye = Pick<Mob, 'base' | 'coat'>;
/** 染める人。1枚の絵で100万回呼ぶので、3色は先に開き、答えは out に書く */
function dyer({ base, coat }: Dye): (r: number, g: number, b: number, out: Rgb) => Rgb {
  const D = hex(coat.dark), M = hex(coat.mid), L = hex(coat.light), half = base === 'tito' ? 0.5 : 0.52;
  return (r, g, b, out) => {
    // もとの毛の、まん中の明るさ。これより上が明るい色へ、下が暗い色へ寄る
    const y = 0.3 * r + 0.55 * g + 0.15 * b, k = keep(base, r, g, b), dark = y < half;
    const a = dark ? step(0.06, half, y) : step(half, 0.93, y), from = dark ? D : M, to = dark ? M : L;
    out[0] = (from[0] + (to[0] - from[0]) * a) * (1 - k) + r * k;
    out[1] = (from[1] + (to[1] - from[1]) * a) * (1 - k) + g * k;
    out[2] = (from[2] + (to[2] - from[2]) * a) * (1 - k) + b * k;
    return out;
  };
}
/** 1つの色を染める。0〜1 の、画面に見える色で受けとって返す */
export const dye = (m: Dye, r: number, g: number, b: number): Rgb => dyer(m)(r, g, b, [0, 0, 0]);
export function dyePixels(m: Dye, d: Uint8ClampedArray): void {
  const to = dyer(m), c: Rgb = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) {
    to(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, c);
    d[i] = c[0] * 255;
    d[i + 1] = c[1] * 255;
    d[i + 2] = c[2] * 255;
  }
}
/** 絵を染めた、新しいキャンバス。大きな絵は、縮める係（pictures.worker）に染めてもらう */
export function dyed(m: Dye, src: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0, w, h);
  const im = g.getImageData(0, 0, w, h);
  dyePixels(m, im.data);
  g.putImageData(im, 0, 0);
  return c;
}
