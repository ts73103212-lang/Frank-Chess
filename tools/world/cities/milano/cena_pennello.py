"""大聖堂の絵の仕上げ。立体で描いた下絵に、筆のあと・絵の具のもり上がり・古い漆喰のひびを重ねる。
    $PY cities/milano/cena_pennello.py [入力.png] [出力.webp]    ふつうは cena.py finale のあとに、引数なしで"""
import os
import sys
import numpy as np
from numba import njit, prange
from PIL import Image
from scipy.ndimage import gaussian_filter as sfuma, map_coordinates, zoom
D = os.path.dirname(os.path.abspath(__file__))
R = os.path.abspath(f'{D}/../../../..')
rng = np.random.default_rng(1498)


def noise(h, w, f, seed=0, ott=4):
    r = np.random.default_rng(seed); out = np.zeros((h, w), np.float32); a = 1.; t = 0
    for _ in range(ott):
        n = r.random((max(3, int(h * f)) + 3, max(3, int(w * f)) + 3)).astype(np.float32); y, x = np.mgrid[0:h, 0:w].astype(np.float32); out += a * map_coordinates(n, [y * (n.shape[0] - 3) / h + 1, x * (n.shape[1] - 3) / w + 1], order=1); t += a; a *= .5; f *= 2.1
    return out / t


@njit(cache=True)
def pennella(tela, alt, xs, ys, ang, lung, larg, col, forza, setole, curva):
    """1本ずつ、筆を置く。setole: 筆の毛のむら（筆ごとに1行）。alt: 絵の具の厚み"""
    H, W = alt.shape; ns = setole.shape[1]
    for i in range(xs.shape[0]):
        L, B = lung[i], larg[i]; c, s = np.cos(ang[i]), np.sin(ang[i]); m = int(L + B) + 2; row = i % setole.shape[0]; k = curva[i]
        for y in range(max(0, int(ys[i]) - m), min(H, int(ys[i]) + m + 1)):
            for x in range(max(0, int(xs[i]) - m), min(W, int(xs[i]) + m + 1)):
                dx, dy = x - xs[i], y - ys[i]; u = (dx * c + dy * s) / L; v = (-dx * s + dy * c) / B - k * u * u
                if abs(u) >= 1 or abs(v) >= 1:
                    continue
                b = setole[row, int((v * .5 + .5) * (ns - 1))]; e = (1 - u * u) ** .35 * (1 - v ** 4); asciutto = min(1., max(0., 1.25 - .55 * (u + 1) * (1.2 - b)))
                a = forza[i] * e * (.55 + .45 * b) * asciutto
                for q in range(3):
                    tela[y, x, q] += (col[i, q] * (.965 + .07 * b) - tela[y, x, q]) * a
                alt[y, x] += (b * .8 + .2 * (1 - abs(v)) - alt[y, x]) * a


def flusso(L, s):
    """明るさの変わり目にそう向きと、その強さ"""
    gy, gx = np.gradient(sfuma(L, s * .5)); a, b, c = (sfuma(q, s) for q in (gx * gx, gx * gy, gy * gy)); th = .5 * np.arctan2(2 * b, a - c) + np.pi / 2; coe = np.sqrt((a - c) ** 2 + 4 * b * b) / (a + c + 1e-7); return th, coe * np.clip(np.sqrt(a + c) * 60, 0, 1)


def dipingi(A, k):
    """大きな筆から、小さな筆へ。k: 筆の大きさの倍率（1 = 横 2048）"""
    H, W = A.shape[:2]; tela = sfuma(A, (22 * k, 22 * k, 0)).astype(np.float32); alt = np.full((H, W), .5, np.float32); libero = .35 + (noise(H, W, .0016, 5, 2) - .5) * 5
    for liv, (r, passo, lu, soglia, f) in enumerate(((22, .55, 3.2, 0, .95), (11, .55, 3.6, .030, .92), (5.6, .58, 4.0, .050, .90), (2.9, .66, 4.2, .070, .88), (1.5, .80, 3.6, .110, .86))):
        r *= k; ref = sfuma(A, (r * .42, r * .42, 0)); L = ref @ np.array([.30, .59, .11], np.float32); th, co = flusso(L, max(1.2, r * .9)); g = r * passo; ny, nx = int(H / g) + 1, int(W / g) + 1
        y, x = np.mgrid[0:ny, 0:nx] * g; y = (y + rng.uniform(-.5, .5, y.shape) * g).ravel().clip(0, H - 1); x = (x + rng.uniform(-.5, .5, x.shape) * g).ravel().clip(0, W - 1); iy, ix = y.astype(int), x.astype(int)
        if soglia:                                                       # 合っていない所だけに、細い筆を重ねる
            d = np.abs(sfuma(tela - ref, (r * .5, r * .5, 0))).sum(-1); ok = d[iy, ix] > soglia * rng.uniform(.6, 1.6, len(x)); y, x, iy, ix = y[ok], x[ok], iy[ok], ix[ok]
        o = rng.permutation(len(x)); y, x, iy, ix = y[o], x[o], iy[o], ix[o]; c = co[iy, ix]; a = np.where(rng.random(len(x)) < .15 + .85 * c, th[iy, ix], libero[iy, ix]) + rng.normal(0, .10 + .22 * (1 - c), len(x))
        col = ref[iy, ix] * rng.normal(1, .060 if liv < 3 else .035, (len(x), 1)) + rng.normal(0, .017 if liv < 3 else .009, (len(x), 3)) * (.35 + ref[iy, ix].mean(1, keepdims=True)); n = int(max(5, r * 1.3)); set_ = np.clip(rng.random((400, n)) * .75 + rng.random((400, 1)) * .35, 0, 1)
        pennella(tela, alt, x.astype(np.float32), y.astype(np.float32), a.astype(np.float32), (r * lu * rng.uniform(.6, 1.25, len(x)) * (.55 + .45 * c)).astype(np.float32), (r * rng.uniform(.7, 1.15, len(x))).astype(np.float32), col.astype(np.float32), np.full(len(x), f, np.float32), set_.astype(np.float32), rng.normal(0, .35, len(x)).astype(np.float32)); print('筆', liv, len(x), flush=True)
    return tela, alt


def crepe(H, W, k):
    """古い漆喰の、細いひび。母点からの距離の差で"""
    from scipy.spatial import cKDTree
    n = int(H * W / (52 * k) ** 2); p = rng.random((n, 2)) * [H, W]; y, x = np.mgrid[0:H, 0:W].astype(np.float32); qx = x + 16 * k * (noise(H, W, .02, 8, 3) - .5) * 2; qy = y + 16 * k * (noise(H, W, .02, 9, 3) - .5) * 2; d, _ = cKDTree(p).query(np.stack([qy.ravel(), qx.ravel()], 1), k=2, workers=4); e = (d[:, 1] - d[:, 0]).reshape(H, W); return np.clip(1 - e / (1.5 * k), 0, 1) * np.clip((noise(H, W, .006, 10, 3) - .47) * 6, 0, 1)


def tinta(A):
    """色の仕上げ: 窓の光のにじみ、こい影、少し古びた色"""
    H, W = A.shape[:2]; k = W / 2048; l = np.clip(A - .80, 0, 1); luce = sfuma(l, (46 * k, 46 * k, 0)) * 1.5 + sfuma(l, (12 * k, 12 * k, 0)) * .6; A = 1 - (1 - np.clip(A, 0, 1)) * (1 - np.clip(luce, 0, 1) * np.array([1., .93, .80])); g = A @ np.array([.30, .59, .11]); A = g[..., None] + (A - g[..., None]) * .93
    A = A + .10 * np.sin((np.clip(A, 0, 1) - .5) * np.pi * 2) * -.5 * -1; om = np.clip(1 - g * 2.2, 0, 1)[..., None]; A = A * (1 - .10 * om) + om * np.array([.020, .012, .030]); y, x = np.mgrid[0:H, 0:W]; v = np.hypot((x / W - .5) * 1.05, (y / H - .52) * .95); return np.clip(A * (1.03 - .75 * np.clip(v - .28, 0, 1) ** 1.6)[..., None], 0, 1).astype(np.float32)


def finisci(src, dst, q=88, lato=None):
    A = np.asarray(Image.open(src).convert('RGB'), np.float32) / 255; k = float(os.environ.get('PENNELLO', A.shape[1] / 2048)); H, W = A.shape[:2]; A = tinta(A); tela, alt = dipingi(A, k)
    fine = sfuma(A, (.6, .6, 0)); L = fine @ np.array([.30, .59, .11]); det = np.clip(sfuma(np.abs(L - sfuma(L, 3 * k)), 2 * k) * 14, 0, 1)[..., None]; out = tela + (fine - tela) * (.03 + .34 * det)      # 顔つきは、くっきり残す
    h = sfuma(alt, .9 * k); gy, gx = np.gradient(h); out = out * (1 + np.clip((gx * .75 + gy * 1.0) * -.52, -.11, .11))[..., None]; out = out * (1 - .30 * crepe(H, W, k))[..., None]; gr = noise(H, W, .22, 12, 2) - .5; out = np.clip(out * (1 + .05 * gr[..., None]), 0, 1)
    Image.fromarray((out * 255 + .5).astype(np.uint8)).save(dst, quality=q, method=6); print(dst, os.path.getsize(dst) >> 10, 'KB')


if __name__ == '__main__':
    a = sys.argv[1:]; finisci(a[0] if a else f'{D}/../../.cache/milano/cena/tela.png', a[1] if len(a) > 1 else f'{R}/public/assets/textures/milano_cena.webp')
