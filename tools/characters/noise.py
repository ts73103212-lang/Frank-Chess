"""毛並み用のノイズ。3次元で評価するのでUVの継ぎ目に柄のずれが出ない。"""
import numpy as np
from numba import njit, prange


@njit(cache=True)
def _h(x, y, z):
    n = (x * 374761393 + y * 668265263 + z * 2147483647) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = (n ^ (n >> 16)) & 0xFFFFFFFF
    return n / 4294967295.0


@njit(cache=True)
def vnoise(x, y, z):
    xi, yi, zi = int(np.floor(x)), int(np.floor(y)), int(np.floor(z))
    fx, fy, fz = x - xi, y - yi, z - zi
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    fz = fz * fz * (3 - 2 * fz)
    c000 = _h(xi, yi, zi); c100 = _h(xi + 1, yi, zi)
    c010 = _h(xi, yi + 1, zi); c110 = _h(xi + 1, yi + 1, zi)
    c001 = _h(xi, yi, zi + 1); c101 = _h(xi + 1, yi, zi + 1)
    c011 = _h(xi, yi + 1, zi + 1); c111 = _h(xi + 1, yi + 1, zi + 1)
    a = c000 + (c100 - c000) * fx; b = c010 + (c110 - c010) * fx
    c = c001 + (c101 - c001) * fx; d = c011 + (c111 - c011) * fx
    e = a + (b - a) * fy; f = c + (d - c) * fy
    return e + (f - e) * fz


@njit(parallel=True, cache=True)
def noise3(p, freq, seed=0.0):
    out = np.empty(p.shape[0], np.float32)
    for i in prange(p.shape[0]):
        out[i] = vnoise(p[i, 0] * freq + seed, p[i, 1] * freq + seed * 1.7, p[i, 2] * freq - seed)
    return out


@njit(parallel=True, cache=True)
def fbm3(p, freq, octaves=4, seed=0.0):
    out = np.empty(p.shape[0], np.float32)
    for i in prange(p.shape[0]):
        s = 0.0; a = 0.5; f = freq; t = 0.0
        for _ in range(octaves):
            s += a * vnoise(p[i, 0] * f + seed, p[i, 1] * f + seed * 1.7, p[i, 2] * f - seed)
            t += a; a *= 0.5; f *= 2.03
        out[i] = s / t
    return out


@njit(parallel=True, cache=True)
def strands(p, flow, freq, length, steps=14, seed=0.0):
    """毛の流れ flow に沿ってノイズを引き伸ばす（線積分畳み込み）。0..1、毛筋状。"""
    out = np.empty(p.shape[0], np.float32)
    for i in prange(p.shape[0]):
        s = 0.0; w = 0.0
        for k in range(steps):
            t = (k / (steps - 1) - 0.5) * length
            g = 1.0 - abs(t) / (length * 0.55)
            s += g * vnoise((p[i, 0] + flow[i, 0] * t) * freq + seed,
                            (p[i, 1] + flow[i, 1] * t) * freq + seed * 1.7,
                            (p[i, 2] + flow[i, 2] * t) * freq - seed)
            w += g
        v = (s / w - 0.5) * 2.6 + 0.5
        out[i] = min(1.0, max(0.0, v))
    return out
