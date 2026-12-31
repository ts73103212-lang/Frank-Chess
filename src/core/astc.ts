// 絵を ASTC 4×4 の形へ縮める。GPU の中での大きさが、ふつうの絵の4分の1になる。
// iPhone と、ほとんどの Android の GPU が、この形のまま読める。
// 使う形は2つだけ: 不透明（端の色 RGB 8bit・重み8段）と、透けのある絵（端の色 RGBA 8bit・重み4段）。

/** 日なたの地図をならした物の、縦横の数 */
export const THUMB = 128;

const out = new Float32Array(64); // 1マス分の画素（RGBA の順で16個）
const weight = new Uint8Array(16);
/** 重みの段が表す、2色の混ぜ具合（64分のいくつ） */
const STEPS = { 8: [0, 9, 18, 27, 37, 46, 55, 64], 4: [0, 21, 43, 64] } as const;
/** 重みは、マスの終わりから逆向きに書く */
const FLIP3 = [0, 4, 2, 6, 1, 5, 3, 7], FLIP2 = [0, 2, 1, 3];

/** 縮めたあとの大きさ（バイト） */
export const astcSize = (w: number, h: number): number => ((w + 3) >> 2) * ((h + 3) >> 2) * 16;

const e0 = new Float32Array(4), e1 = new Float32Array(4), mean = new Float32Array(4), axis = new Float32Array(4), cov = new Float32Array(10);

/**
 * rgba（w×h）を縮めて、to の at バイト目から書く。
 * 高さが4の倍数でない絵は、最後の帯だけに限ること（帯に分けて渡すとき）。
 */
export function encodeAstc(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number, alpha: boolean, to: Uint32Array, at = 0): void {
  (alpha ? encodeCut : encodeSolid)(rgba, w, h, to, at);
}

/** 透けのある絵 */
function encodeCut(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number, to: Uint32Array, at: number): void {
  const n = 4, steps = STEPS[4];
  let o = at >> 2;
  for (let by = 0; by < h; by += 4) {
    for (let bx = 0; bx < w; bx += 4, o += 4) {
      // ---- 画素を集める。はみ出す分は、ふちの画素をくり返す
      mean.fill(0);
      for (let y = 0, k = 0; y < 4; y++) {
        const row = Math.min(by + y, h - 1) * w;
        for (let x = 0; x < 4; x++, k += 4) {
          const i = (row + Math.min(bx + x, w - 1)) * 4;
          for (let c = 0; c < n; c++) mean[c] += out[k + c] = rgba[i + c];
        }
      }
      for (let c = 0; c < n; c++) mean[c] /= 16;
      // ---- 色の散らばりが、いちばん長い向き
      cov.fill(0);
      for (let k = 0; k < 64; k += 4) {
        const r = out[k] - mean[0], g = out[k + 1] - mean[1], b = out[k + 2] - mean[2], a = out[k + 3] - mean[3];
        cov[0] += r * r; cov[1] += r * g; cov[2] += r * b; cov[3] += g * g; cov[4] += g * b; cov[5] += b * b;
        cov[6] += r * a; cov[7] += g * a; cov[8] += b * a; cov[9] += a * a;
      }
      if (cov[0] + cov[3] + cov[5] + cov[9] < 1) {
        for (let c = 0; c < n; c++) e0[c] = e1[c] = mean[c];
        weight.fill(0);
      } else {
        let r = cov[0] + 1e-3, g = cov[3] + 1e-3, b = cov[5] + 1e-3, a = cov[9];
        // はじめの向きは、いちばん散らばった色の列。符号も合う
        if (r >= g && r >= b && r >= a) { g = cov[1]; b = cov[2]; a = cov[6]; }
        else if (g >= b && g >= a) { r = cov[1]; b = cov[4]; a = cov[7]; }
        else if (b >= a) { r = cov[2]; g = cov[4]; a = cov[8]; }
        else { r = cov[6]; g = cov[7]; b = cov[8]; }
        for (let i = 0; i < 3; i++) {
          const r2 = r * cov[0] + g * cov[1] + b * cov[2] + a * cov[6], g2 = r * cov[1] + g * cov[3] + b * cov[4] + a * cov[7];
          const b2 = r * cov[2] + g * cov[4] + b * cov[5] + a * cov[8], a2 = r * cov[6] + g * cov[7] + b * cov[8] + a * cov[9];
          const m = 1 / (Math.max(Math.abs(r2), Math.abs(g2), Math.abs(b2), Math.abs(a2)) || 1);
          r = r2 * m; g = g2 * m; b = b2 * m; a = a2 * m;
        }
        const len = 1 / (Math.sqrt(r * r + g * g + b * b + a * a) || 1);
        axis[0] = r * len; axis[1] = g * len; axis[2] = b * len; axis[3] = a * len;
        let lo = Infinity, hi = -Infinity;
        for (let k = 0; k < 64; k += 4) {
          let t = 0;
          for (let c = 0; c < n; c++) t += (out[k + c] - mean[c]) * axis[c];
          if (t < lo) lo = t;
          if (t > hi) hi = t;
        }
        for (let c = 0; c < n; c++) {
          e0[c] = Math.min(255, Math.max(0, mean[c] + axis[c] * lo));
          e1[c] = Math.min(255, Math.max(0, mean[c] + axis[c] * hi));
        }
        assign();
        // ---- 決まった重みに、いちばん合う2色へ寄せ直す（最小二乗を1回）
        let aa = 0, ab = 0, bb = 0;
        for (let i = 0; i < 16; i++) {
          const q = steps[weight[i]] / 64, p = 1 - q;
          aa += p * p; ab += p * q; bb += q * q;
        }
        const det = aa * bb - ab * ab;
        if (det > 1e-4) {
          for (let c = 0; c < n; c++) {
            let pa = 0, pb = 0;
            for (let i = 0; i < 16; i++) {
              const q = steps[weight[i]] / 64, v = out[i * 4 + c];
              pa += (1 - q) * v; pb += q * v;
            }
            e0[c] = Math.min(255, Math.max(0, (pa * bb - pb * ab) / det));
            e1[c] = Math.min(255, Math.max(0, (pb * aa - pa * ab) / det));
          }
        }
      }
      for (let c = 0; c < n; c++) { e0[c] = Math.round(e0[c]); e1[c] = Math.round(e1[c]); }
      // 決まりで、色の合計が大きいほうを2つ目に置く。逆だと、別の読み方をされる
      if (e0[0] + e0[1] + e0[2] > e1[0] + e1[1] + e1[2]) for (let c = 0; c < n; c++) { const t = e0[c]; e0[c] = e1[c]; e1[c] = t; }
      assign();
      write(to, o);
    }
  }
}

const R = new Int32Array(16), G = new Int32Array(16), B = new Int32Array(16), T = new Float64Array(16);
const near = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0);

/**
 * 不透明の絵のための、急ぎの道。考え方は encodeAstc と同じ（色の散らばりの向き → 端の2色 → 最小二乗を1回 → 重み）。
 * 街の絵のほとんどがこれなので、歩いている画面の計算の口をふさがないよう、数字を配列に出し入れせずに済ませる
 */
function encodeSolid(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number, to: Uint32Array, at: number): void {
  let o = at >> 2;
  for (let by = 0; by < h; by += 4) {
    for (let bx = 0; bx < w; bx += 4, o += 4) {
      let sr = 0, sg = 0, sb = 0, rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
      const inside = bx + 4 <= w && by + 4 <= h;
      for (let k = 0; k < 16; k++) {
        const x = bx + (k & 3), y = by + (k >> 2), i = inside ? (y * w + x) << 2 : (Math.min(y, h - 1) * w + Math.min(x, w - 1)) << 2;
        const r = (R[k] = rgba[i]), g = (G[k] = rgba[i + 1]), b = (B[k] = rgba[i + 2]);
        sr += r; sg += g; sb += b;
        rr += r * r; rg += r * g; rb += r * b; gg += g * g; gb += g * b; bb += b * b;
      }
      const mr = sr / 16, mg = sg / 16, mb = sb / 16;
      rr -= sr * mr; rg -= sr * mg; rb -= sr * mb; gg -= sg * mg; gb -= sg * mb; bb -= sb * mb;
      if (rr + gg + bb < 1) {
        const r = near(mr), g = near(mg), b = near(mb);
        to[o] = 0x53 | (8 << 13) | (r << 17) | ((r & 0x7f) << 25);
        to[o + 1] = (r >> 7) | (g << 1) | (g << 9) | (b << 17) | ((b & 0x7f) << 25);
        to[o + 2] = b >> 7;
        to[o + 3] = 0;
        continue;
      }
      // ---- 色の散らばりが、いちばん長い向き
      let ax = rr + 1e-3, ay = gg + 1e-3, az = bb + 1e-3;
      if (ax >= ay && ax >= az) { ay = rg; az = rb; }
      else if (ay >= az) { ax = rg; az = gb; }
      else { ax = rb; ay = gb; }
      for (let i = 0; i < 3; i++) {
        const x = ax * rr + ay * rg + az * rb, y = ax * rg + ay * gg + az * gb, z = ax * rb + ay * gb + az * bb;
        const m = 1 / (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) || 1);
        ax = x * m; ay = y * m; az = z * m;
      }
      const len = 1 / (Math.sqrt(ax * ax + ay * ay + az * az) || 1);
      ax *= len; ay *= len; az *= len;
      let lo = Infinity, hi = -Infinity;
      for (let k = 0; k < 16; k++) {
        const v = (T[k] = (R[k] - mr) * ax + (G[k] - mg) * ay + (B[k] - mb) * az);
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      // ---- 決まった重みに、いちばん合う2色へ寄せ直す（最小二乗を1回）
      const s0 = 7 / (hi - lo || 1);
      let p2 = 0, pq = 0, q2 = 0, pr = 0, pg = 0, pb = 0;
      for (let k = 0; k < 16; k++) {
        const q = STEPS[8][((T[k] - lo) * s0 + 0.5) | 0] / 64, p = 1 - q;
        p2 += p * p; pq += p * q; q2 += q * q;
        pr += p * R[k]; pg += p * G[k]; pb += p * B[k];
      }
      let r0: number, g0: number, b0: number, r1: number, g1: number, b1: number;
      const det = p2 * q2 - pq * pq;
      if (det > 1e-4) {
        const qr = sr - pr, qg = sg - pg, qb = sb - pb;
        r0 = near((pr * q2 - qr * pq) / det); g0 = near((pg * q2 - qg * pq) / det); b0 = near((pb * q2 - qb * pq) / det);
        r1 = near((qr * p2 - pr * pq) / det); g1 = near((qg * p2 - pg * pq) / det); b1 = near((qb * p2 - pb * pq) / det);
      } else {
        r0 = near(mr + ax * lo); g0 = near(mg + ay * lo); b0 = near(mb + az * lo);
        r1 = near(mr + ax * hi); g1 = near(mg + ay * hi); b1 = near(mb + az * hi);
      }
      // 決まりで、色の合計が大きいほうを2つ目に置く。逆だと、別の読み方をされる
      if (r0 + g0 + b0 > r1 + g1 + b1) {
        let v = r0; r0 = r1; r1 = v;
        v = g0; g0 = g1; g1 = v;
        v = b0; b0 = b1; b1 = v;
      }
      const dr = r1 - r0, dg = g1 - g0, db = b1 - b0, d = dr * dr + dg * dg + db * db, s = d ? 7 / d : 0;
      let w2 = b1 >> 7, w3 = 0;
      for (let k = 0; k < 16; k++) {
        const v = ((R[k] - r0) * dr + (G[k] - g0) * dg + (B[k] - b0) * db) * s + 0.5, f = FLIP3[v < 0 ? 0 : v > 7 ? 7 : v | 0], p = 61 - 3 * k;
        if (p >= 32) w3 |= f << (p - 32);
        else {
          w2 |= f << p;
          if (p > 29) w3 |= f >> (32 - p); // 2語にまたがる
        }
      }
      // 形: 重み4×4の3bit(0x53)・区切り1つ・端の色は RGB(8)。重みは後ろの48bit
      to[o] = 0x53 | (8 << 13) | (r0 << 17) | ((r1 & 0x7f) << 25);
      to[o + 1] = (r1 >> 7) | (g0 << 1) | (g1 << 9) | (b0 << 17) | ((b1 & 0x7f) << 25);
      to[o + 2] = w2;
      to[o + 3] = w3;
    }
  }
}

/** 画素ごとに、2色の間のどの段がいちばん近いか */
function assign(): void {
  let d = 0;
  for (let c = 0; c < 4; c++) d += (e1[c] - e0[c]) ** 2;
  if (d < 1e-6) return void weight.fill(0);
  const s = 3 / d;
  for (let i = 0; i < 16; i++) {
    let t = 0;
    for (let c = 0; c < 4; c++) t += (out[i * 4 + c] - e0[c]) * (e1[c] - e0[c]);
    weight[i] = Math.min(3, Math.max(0, Math.round(t * s)));
  }
}

/** 形: 重み4×4の2bit(0x42)・区切り1つ・端の色は RGBA(12)。色は17bit目から、重みは後ろの32bit */
function write(to: Uint32Array, o: number): void {
  to[o] = 0x42 | (12 << 13) | (e0[0] << 17) | ((e1[0] & 0x7f) << 25);
  to[o + 1] = (e1[0] >> 7) | (e0[1] << 1) | (e1[1] << 9) | (e0[2] << 17) | ((e1[2] & 0x7f) << 25);
  to[o + 2] = (e1[2] >> 7) | (e0[3] << 1) | (e1[3] << 9);
  let w = 0;
  for (let i = 0; i < 16; i++) w |= FLIP2[weight[i]] << (30 - 2 * i);
  to[o + 3] = w;
}
