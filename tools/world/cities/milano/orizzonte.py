"""ミラノの遠景。夕日の街並み、運河の先の夕ぐれ、窓という窓に灯りのついた決勝の夜（遠くに、光の輪のような丸い競技場）、夜明けの街と、雪のアルプス。
細部は実物を写さず、形だけで分かるようにする。"""
import importlib.util
import math
import os
import numpy as np
import bl
import kit
import plan
from bl import lathe, mesh
from mathutils import Vector


def _altra(citta):
    s = importlib.util.spec_from_file_location('mi_or_' + citta, os.path.join(plan.HERE, 'cities', citta, 'orizzonte.py'))
    m = importlib.util.module_from_spec(s); s.loader.exec_module(m)
    return m


T = _altra('torino')
Q_, scatola = T.assi, T.blocco


class Citta:
    """家なみ。窓は、素材ごとに1つの形にまとめる"""
    def __init__(s, pan, M, seme, D, lume, muri=None, neb=None, forza=1.0):
        s.pan, s.r = pan, np.random.default_rng(seme); s.w = {}
        H = lambda n, a, b, dd=D: pan.hazy(bl.material(f'mo{seme}{n}', a, b, .10, stain=.3, stain_scale=.05, grain=0), dd, neb)  # noqa: E731
        s.H = H
        s.muri = [H(f'w{i}', c, c) for i, c in enumerate(muri or ('#D9A868', '#E9D3A8', '#CF8B62', '#C99A6A', '#DCC09A', '#B97A5C'))]
        s.tetti = [H('t0', '#A65D45', '#8F4E3B'), H('t1', '#8D5B49', '#774A3C'), H('t2', '#7A7680', '#66626E')]
        s.pietra, s.scuro = H('pi', '#E9DFD6', '#D5C9C2'), H('sc', '#5A5468', '#4C4659')
        s.fin = [kit.glow(f'mo{seme}l{i}', c, k * forza) for i, (c, k) in enumerate((((1.0, .60, .24), 1.5), ((1.0, .74, .42), 1.1), ((.34, .56, 1.0), 1.0)))]
        s.lume = lume                                                   # 灯りのついた窓の割合

    def vuoto(s, m, p):
        s.w.setdefault(m, []).append(p)

    def casa(s, az, d, w, h, base, prof=9, piani=3.4):
        r = s.r; Q = Q_(s.pan, az + r.normal(0, .3), d, 1, base); m = s.muri[int(r.integers(len(s.muri)))]; t = s.tetti[int(r.integers(3))]
        scatola(Q, -w / 2, w / 2, 0, prof, -30, h, m)
        k = .8; rh = r.uniform(1.4, 3.0)
        mesh('t', [Q(-w / 2 - k, -k, h), Q(w / 2 + k, -k, h), Q(w / 2 + k, prof + k, h), Q(-w / 2 - k, prof + k, h), Q(-w / 2 + 2, prof / 2, h + rh), Q(w / 2 - 2, prof / 2, h + rh)], [(0, 1, 5, 4), (1, 2, 5), (2, 3, 4, 5), (3, 0, 4)], t, 'far')
        n = max(2, round(w / 3.0)); f = max(1, int(h / piani))
        if d > 900:
            n = max(2, n // 2); f = max(1, f // 2)
        gw, gh = w / n * .19, h / f * .27
        for i in range(n):
            for j in range(f):
                x, z = -w / 2 + w * (i + .5) / n, h * (j + .32) / f
                q = r.uniform()
                mm = s.fin[0 if q < s.lume * .45 else 1 if q < s.lume * .75 else 2] if q < s.lume else s.scuro
                s.vuoto(mm, [Q(x - gw, -.06, z), Q(x + gw, -.06, z), Q(x + gw, -.06, z + gh * 2), Q(x - gw, -.06, z + gh * 2)])
        if r.uniform() < .5:                                            # えんとつ
            scatola(Q, w * .2, w * .2 + 1.0, prof / 2 - .5, prof / 2 + .5, h, h + rh + 1.4, m)

    def fila(s, a0, a1, d0, d1, n, h, base, w=(9, 17), evita=lambda a, d: False):
        q = np.zeros((0, 3)); k = 0; r = s.r
        for _ in range(n * 12):
            if k >= n:
                break
            a, d = r.uniform(a0, a1), math.sqrt(r.uniform(d0 ** 2, d1 ** 2)); ww = r.uniform(*w)
            if evita(a, d):
                continue
            p = s.pan.pol(a, d); e = ww * .62
            if len(q) and (np.hypot(q[:, 0] - p.x, q[:, 1] - p.y) < q[:, 2] + e).any():
                continue
            q = np.vstack([q, [p.x, p.y, e]]); k += 1
            s.casa(a, d, ww, r.uniform(*h), base, ww * .7)

    def terra(s, base, col=('#8A7468', '#6E5C58')):
        mesh('terra', [tuple(s.pan.pol(a, d, base)) for a in np.linspace(-92, 92, 41) for d in (2, 9000)], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(40)], s.H('fo', *col, 2600), 'far')

    def campanile(s, az, d, h, base, w=6.0):
        Q = Q_(s.pan, az, d, 1, base)
        scatola(Q, -w / 2, w / 2, 0, w, -20, h * .72, s.muri[2]); scatola(Q, -w * .56, w * .56, -.3, w + .3, h * .72, h * .745, s.pietra)
        scatola(Q, -w * .46, w * .46, .3, w - .3, h * .745, h * .86, s.muri[1]); scatola(Q, -w * .56, w * .56, -.3, w + .3, h * .86, h * .88, s.pietra)
        T.foro(Q, 0, h * .76, w * .20, h * .09, s.fin[1] if s.lume > .2 else s.scuro, .2)
        lathe([(w * .50, h * .88), (w * .30, h * .93), (0, h)], Q(0, w / 2, 0), s.tetti[1], 'far', 8, smooth=False)

    def cupola(s, az, d, h, base, m=None):
        Q = Q_(s.pan, az, d, 1, base); R = h * .30; c = Q(0, R, 0)
        lathe([(R * 1.25, -20), (R * 1.25, h * .40), (R * 1.32, h * .42), (R, h * .44), (R, h * .62), (R * 1.08, h * .64)], c, s.muri[2], 'far', 16, smooth=False)
        lathe([(R * 1.02 * math.cos(t), h * .64 + h * .24 * math.sin(t)) for t in np.linspace(0, 1.40, 9)], c, m or s.tetti[1], 'far', 20)
        lathe([(R * .20, h * .87), (R * .20, h * .94), (R * .26, h * .95), (0, h * 1.03)], c, s.pietra, 'far', 8)
        for i in range(-3, 4):
            a = i * .36; x, y = math.sin(a) * R * 1.005, R - math.cos(a) * R * 1.02
            T.foro(Q, x, h * .47, R * .09 * math.cos(a), h * .11, s.fin[1] if s.lume > .2 else s.scuro, y - .05)

    def castello(s, az, d, k, base):
        """れんがの大きなお城。まん中に、だんだん細くなる門の塔"""
        Q = Q_(s.pan, az, d, k, base); m = s.H('cs', '#B86A4C', '#A25A40'); y = 0
        scatola(Q, -11, 11, 0, 6, -4, 4.2, m)
        for i in range(23):
            if i % 2 == 0:
                scatola(Q, -11.2 + i * 1.0, -10.6 + i * 1.0, -.15, .3, 4.2, 4.9, m)
        for x in (-11, 11):
            lathe([(1.9 * k, -4 * k), (1.9 * k, 5.6 * k), (2.15 * k, 5.8 * k), (2.15 * k, 6.6 * k), (0, 7.0 * k)], Q(x, .6, 0), m, 'far', 16)
        for a, z0, z1 in ((1.9, 0, 6.2), (1.45, 6.2, 9.0), (.95, 9.0, 11.0), (.55, 11.0, 12.3)):
            scatola(Q, -a, a, -1.0 + 1.9 - a, .9 + a, z0, z1, m); scatola(Q, -a - .18, a + .18, .72 - a, 1.08 + a, z1 - .3, z1, s.pietra)
        lathe([(.62 * k, 12.3 * k), (0, 13.6 * k)], Q(0, .9, 0), s.tetti[1], 'far', 8)
        T.foro(Q, 0, .2, .7, 2.6, s.fin[0] if s.lume > .2 else s.scuro, -1.08); T.foro(Q, 0, 7.0, .42, 1.1, s.fin[1] if s.lume > .2 else s.scuro, -.62)
        for x in (-8, -5.4, -3.2, 3.2, 5.4, 8):
            T.foro(Q, x, 1.6, .36, 1.2, s.fin[1] if s.lume > .2 else s.scuro, -.06)

    def stadio(s, az, d, R, base, acceso):
        """丸い競技場。まわりに、らせんの坂の輪。夜は、屋根の輪の内がわが、あかるい"""
        c = Q_(s.pan, az, d, 1, base)(0, R, 0); g = s.pietra if not acceso else s.H('st', '#8C97C4', '#7783B4')
        n = 7
        for i in range(n):
            z = R * .10 * i; lathe([(R * 1.00, z), (R * 1.03, z + R * .012), (R * 1.03, z + R * .052), (R * .985, z + R * .064)], c, g, 'far', 48)
        lathe([(R * .96, 0), (R * .96, R * .72)], c, s.scuro, 'far', 48)
        for i in range(12):                                             # まわりの丸い柱
            a = 2 * math.pi * i / 12; p = Vector(c) + Vector((math.cos(a) * R * 1.06, math.sin(a) * R * 1.06, 0)); lathe([(R * .055, 0), (R * .055, R * .80), (0, R * .84)], p, g, 'far', 10)
        lathe([(R * 1.12, R * .76), (R * 1.12, R * .80), (R * .62, R * .90), (R * .62, R * .86)], c, s.scuro if acceso else g, 'far', 48)
        if acceso:
            lathe([(R * .94, R * .70), (R * .94, R * .76)], c, kit.glow('mo_st1', (.78, .88, 1.0), 5.0), 'far', 48)
            lathe([(R * .66, R * .875), (R * .60, R * .93), (0, R * 1.02)], c, kit.glow('mo_st2', (.50, .66, 1.0), 1.5), 'far', 48)

    def torri(s, l, base):
        for az, d, w, h in l:
            s.casa(az, d, w, h, base, w * .8, 7.0)

    def fine(s):
        for m, l in s.w.items():
            v, f = [], []
            for p in l:
                k = len(v); v += p; f.append(tuple(range(k, k + len(p))))
            mesh('fin', v, f, m, 'far')


def galleria(pan, M):
    """アーケードの奥の口から見える通り。両がわの館が、夕日の中へ細くなっていく"""
    c = Citta(pan, M, 3, 900, .16); b = -2.6; c.terra(b, ('#C39A78', '#A57E66'))
    for s in (-1, 1):
        for i in range(9):
            d = 52 + i * 19; c.casa(s * math.degrees(math.atan2(9.0 + i * .5, d)), d, 9.5, 13 + (i * 7 % 5), b, 14)
    c.cupola(0, 330, 62, b); c.campanile(6.6, 300, 58, b, 8)
    c.fila(-88, 88, 60, 170, 80, (13, 19), b, (9, 15), lambda a, d: abs(a) < 17); c.fila(-88, 88, 200, 700, 110, (16, 28), b, (12, 22), lambda a, d: abs(a) < 5)
    c.fine()


def navigli(pan, M):
    """運河のずっと先。両岸の家に灯りがつき、鐘楼が立つ"""
    c = Citta(pan, M, 5, 1000, .52, forza=.8); b = -2.6; c.terra(b, ('#4A4A66', '#3B3C56'))
    for s in (-1, 1):
        for i in range(12):
            d = 62 + i * 17; c.casa(s * math.degrees(math.atan2(9.5 + (i % 3) * .4, d)), d, 12 + i % 4, 11 + (i * 5 % 7), b, 12)
    c.campanile(-7.8, 250, 50, b, 8); c.cupola(5.4, 330, 46, b)
    c.fila(-88, 88, 46, 150, 90, (11, 17), b, (8, 14), lambda a, d: abs(a) < 16); c.fila(-88, 88, 180, 700, 120, (14, 26), b, (12, 22), lambda a, d: abs(a) < 3)
    c.fine()


def notte(pan, M):
    """広場のまわりの、夜の家なみ。どの窓にも灯り"""
    c = Citta(pan, M, 7, 1500, .62, forza=.9); b = -2.6; c.terra(b, ('#3A3A56', '#2E2E48'))
    c.fila(-88, 88, 46, 120, 70, (12, 18), b, (9, 15)); c.fila(-88, 88, 130, 520, 150, (16, 30), b, (12, 24))
    c.torri(((-38, 620, 24, 88), (-34, 700, 20, 110), (46, 640, 26, 80), (62, 560, 22, 74)), b); c.fine()


def _alto(pan, M, seme, lume, D, forza=1.0, acceso=True, neb=None):
    """屋上から見おろす街"""
    c = Citta(pan, M, seme, D, lume, neb=neb, forza=forza); b = -42.0; c.terra(b, ('#6A5C62', '#554A55') if acceso else ('#A58E7C', '#92806F'))
    st = lambda a, d: abs(a + 25) < 9 and 700 < d < 1500  # noqa: E731
    ca = lambda a, d: abs(a - 17) < 8.5 and 330 < d < 640  # noqa: E731
    ev = lambda a, d: st(a, d) or ca(a, d)  # noqa: E731
    c.fila(-89, 89, 56, 150, 110, (15, 22), b, (9, 15)); c.fila(-89, 89, 150, 420, 260, (16, 24), b, (11, 19), ev)
    c.fila(-89, 89, 420, 1100, 330, (17, 30), b, (16, 32), ev); c.fila(-89, 89, 1100, 2800, 300, (18, 40), b, (28, 60), st)
    c.castello(17, 520, 5.4, b); c.stadio(-25, 1180, 105, b, acceso)
    c.torri(((-6, 1250, 34, 120), (-3.2, 1330, 30, 160), (-.6, 1280, 26, 104), (4.4, 1500, 34, 142), (40, 1200, 36, 108), (44, 1320, 32, 132), (-52, 1100, 34, 104)), b)
    for az, d, h in ((-13, 300, 52), (8.5, 360, 50), (33, 330, 54), (-42, 380, 56), (57, 300, 50)):
        c.campanile(az, d, h, b, 7)
    c.cupola(-7.5, 430, 58, b); c.cupola(28, 460, 60, b)
    return c


def tetto(pan, M):
    _alto(pan, M, 11, .74, 3000, 1.05).fine()


def alba(pan, M):
    """祭りのあとの、朝の街。北に、雪のアルプス"""
    neb = tuple(np.array(plan.LIGHTS['alba']['haze'][0]) * .9)
    c = _alto(pan, M, 13, .05, 3400, .5, False, neb); c.fine()
    T.montagne(pan, 15000, [(-58, 4.6, 16), (-40, 6.0, 12), (-27, 5.0, 10), (-16, 6.4, 9), (-5, 5.2, 9), (6, 5.8, 9), (16, 7.2, 9), (28, 5.4, 11), (42, 6.6, 12), (60, 5.0, 16)], 'mialpi', 6, 19000, '#7C86AE', '#FFF1EC', .42)


def navata(pan, M):
    pass
