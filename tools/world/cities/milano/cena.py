"""大聖堂の奥の壁の絵。長い食卓に、犬とねこが13びき。このゲームだけの絵（名高い晩餐の絵からは、並びと身ぶりと光を借りる）。
立体で組んで、左からの光を当て（cena_teste 頭と手 / cena_razze 種と毛 / cena_figure 身ぶりと服）、筆のあとを重ねる（cena_pennello）。
    tools/world で:   $PY cities/milano/cena_figure.py s1,s2,s3                       服のひだ（ポーズを変えたときだけ。3〜4びきずつ、4つ並べて）
                      $PY cities/milano/cena.py prova                                 小さい下書き（manichino で、布なし）
                      $PY cities/milano/cena.py finale && $PY cities/milano/cena_pennello.py   → public/assets/textures/milano_cena.webp"""
import math
import os
import sys
import time
import numpy as np
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import cena_figure as FG  # noqa: E402
from cena_teste import LUCIDO, PELLE, PELO, Pezzo, Shape, V, fbm3, hexc, mano, mix, pelo, polygonize, rx, ry, rz, sfera, ss, testa  # noqa: E402,F401
import bpy  # noqa: E402

W, H = 2048, 1152
OCCHIO, LARGO, SU = V([0, -7.2, 1.50]), .826, .100                       # 目の位置、y=0 での見える幅/距離、画面を上へずらす量（縦の割合）
B = np.stack([V([1., 0, 0]), V([0, 0, 1.]), V([0, -1., 0])], 1)          # 頭の座標 → 部屋の座標
T = FG.T
MX, YF, ZC = 3.9, 12.0, 3.85                                             # 横の壁、奥の壁、天井
rng = np.random.default_rng(3)
MAT = {}


def mat(nome, col=None, ruv=.85, spec=.2, att=False, emis=None, img=None, alfa=1.):
    if nome in MAT:
        return MAT[nome]
    m = bpy.data.materials.new(nome); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = ruv; b.inputs['Specular IOR Level'].default_value = spec; b.inputs['Alpha'].default_value = alfa
    if att:
        a = t.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; t.links.new(a.outputs[0], b.inputs['Base Color'])
    elif img is not None:
        i = bpy.data.images.new(nome, img.shape[1], img.shape[0], float_buffer=True); i.colorspace_settings.name = 'Linear Rec.709'; i.pixels.foreach_set(np.dstack([img[::-1], np.ones(img.shape[:2])]).astype(np.float32).ravel()); a = t.nodes.new('ShaderNodeTexImage'); a.image = i
        if emis:
            e = t.nodes.new('ShaderNodeEmission'); t.links.new(a.outputs[0], e.inputs[0]); e.inputs[1].default_value = emis; t.links.new(e.outputs[0], t.nodes['Material Output'].inputs[0])
        else:
            t.links.new(a.outputs[0], b.inputs['Base Color'])
    else:
        b.inputs['Base Color'].default_value = (*hexc(col), 1)
    MAT[nome] = m; return m


def rete(v, f, m, col=None, n=None, k=None, liscio=True, uv=None):
    me = bpy.data.meshes.new('o'); me.from_pydata(np.asarray(v).tolist(), [], np.asarray(f).tolist())
    for q in (m if isinstance(m, list) else [m]):
        me.materials.append(q)
    if k is not None:
        me.polygons.foreach_set('material_index', np.asarray(k, np.int32))
    me.polygons.foreach_set('use_smooth', np.full(len(f), liscio))
    if col is not None:
        a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.c_[np.broadcast_to(col, (len(v), 3)), np.ones(len(v))].ravel().astype(np.float32))
    if uv is not None:
        u = me.uv_layers.new(name='uv'); idx = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', idx); u.data.foreach_set('uv', np.asarray(uv)[idx].ravel().astype(np.float32))
    if n is not None:
        me.normals_split_custom_set_from_vertices(np.asarray(n).tolist())
    o = bpy.data.objects.new('o', me); bpy.context.scene.collection.objects.link(o); return o


def scatola(a, b, m, col=None):
    a, b = np.minimum(a, b), np.maximum(a, b); v = [(x, y, z) for z in (a[2], b[2]) for y in (a[1], b[1]) for x in (a[0], b[0])]; f = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    return rete(v, f, m, col, liscio=False)


def tornio(prof, c, m, n=28, col=None, R=np.eye(3), g=1.0):
    p = V([(a, b) for a, b, *_ in prof], float) * g; a = np.linspace(0, 2 * np.pi, n, endpoint=False); v = np.stack([np.outer(p[:, 0], np.cos(a)), np.outer(p[:, 0], np.sin(a)), np.repeat(p[:, 1:2], n, 1)], -1).reshape(-1, 3); f = []
    for i in range(len(p) - 1):
        for k in range(n):
            q, r = i * n + k, i * n + (k + 1) % n; f.append((q, r, r + n, q + n))
    return rete(v @ R.T + V(c), f, m, col)


def piano(p0, du, dv, m, nu=1, nv=1, alza=None, uv=True):
    u, w = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1)); v = V(p0, float) + u[..., None] * V(du, float) + w[..., None] * V(dv, float)
    if alza is not None:
        v = v + alza(u, w)
    i = np.arange((nu + 1) * (nv + 1)).reshape(nv + 1, nu + 1); f = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    return rete(v.reshape(-1, 3), f, m, uv=np.stack([u, w], -1).reshape(-1, 2) if uv else None)


# ---------------------------------------------------------------- 部屋
def paese(h=256, w=512):
    """窓の外。青い山と、川と、木"""
    y, x = np.mgrid[0:h, 0:w] / V([h, w])[:, None, None]; p = np.stack([x.ravel() * 4, y.ravel() * 2, 0 * x.ravel()], 1).astype(np.float32); q = fbm3(p, 2.2, 5, 1.).reshape(h, w); z = 1 - y; c = mix(hexc('#f3e6c4'), hexc('#4f86c6'), ss(.40, .95, z)); c = mix(c, hexc('#fbf4e2'), ss(.52, .72, q) * ss(.45, .7, z) * .8)
    for k, (b, a, col, s) in enumerate(((.50, .16, '#8fb0c8', 3.0), (.42, .13, '#6d97a8', 4.2), (.33, .10, '#5f8a6a', 5.5), (.22, .08, '#47703f', 7.0))):
        r = fbm3(np.stack([x[0] * s, 0 * x[0] + k * 3.1, 0 * x[0]], 1).astype(np.float32), 1.6, 4, 4. + k) - .5; l = b + a * 2 * r; m = ss(.006, -.006, z - l[None]); c = mix(c, hexc(col) * (.80 + .5 * q)[..., None], m)
    r = np.abs(x - .5 - .10 * np.sin(z * 22)) - .012 - .05 * (.3 - z); c = mix(c, hexc('#cfe0ea'), ss(.004, -.004, r) * ss(.28, .24, z)); return c


def arazzo(seed, h=300, w=240):
    """かけ布。こい地に、花と、金の駒"""
    r = np.random.default_rng(seed); y, x = np.mgrid[0:h, 0:w].astype(np.float32); base = hexc(('#23402f', '#2a3450', '#4a2320', '#2f3f28')[seed % 4]); c = np.tile(base * .9, (h, w, 1))
    for _ in range(420):
        a, b, q = r.uniform(0, w), r.uniform(0, h), r.uniform(2., 5.); col = hexc(r.choice(['#b9533a', '#d9b45a', '#7fa064', '#d8cfae', '#5f82a6'])); d = np.hypot(x - a, y - b); c = mix(c, col * .8, ss(q, q - 1.6, d) * (np.cos(5 * np.arctan2(y - b, x - a)) > -.4))
    for j in range(4):
        for i in range(3):
            a, b = (i + .5 + (j % 2) * .0) * w / 3, (j + .5) * h / 4; u, z = (x - a) / 17, (b - y) / 26; pezzo = (np.hypot(u, (z - .62) * 1.5) < .42) | ((np.abs(u) < .20 + .28 * np.clip(.2 - z, 0, 1) ** 1.3 * 1.6) & (z > -.9) & (z < .5)) | ((np.abs(u) < .85) & (z > -1.05) & (z < -.82)); c = mix(c, hexc('#cfa24a'), pezzo * .85)
    o = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)); c = mix(c, hexc('#8c2f28'), ss(17, 15, o)); c = mix(c, hexc('#d2a64e'), ss(2.2, 1.2, np.abs(o - 14))); return c


def stanza():
    muro, trave = mat('muro', '#8d7a64'), mat('trave', '#75614a'); lac = mat('lacunare', '#30281f')
    for s in (-1, 1):                                                    # 横の壁・かけ布・とびらの口
        scatola((s * MX, -2.5, 0), (s * (MX + .2), YF, ZC), muro); scatola((s * MX, -2.5, 3.18), (s * (MX - .07), YF, 3.30), trave)
        for i in range(5):
            y0 = 1.05 + i * 2.18; piano((s * (MX - .05), y0 if s > 0 else y0 + 1.5, .62), (0, 1.5 * s, 0), (0, 0, 2.42), mat(f'arazzo{i}{s}', img=arazzo(i * 2 + (s > 0))), 60, 6, alza=lambda u, w: np.stack([-.018 * np.sin(u * 38 + w * 2) * (1 - .5 * w), 0 * u, 0 * u], -1))
            scatola((s * (MX - .02), y0 + 1.60, 0), (s * (MX - .008), y0 + 2.08, 2.30), mat('buio', '#0d0a09')); scatola((s * MX, y0 + 1.56, 2.30), (s * (MX - .05), y0 + 2.12, 2.42), trave)
    fin = [(-.95, .95, .92, 2.62), (-2.62, -1.52, .92, 2.42), (1.52, 2.62, .92, 2.42)]      # 奥の壁と、3つの窓
    xs = sorted({-MX, MX, *[a for f in fin for a in f[:2]]}); zs = [0, .92, 2.42, 2.62, ZC + .3]
    for x0, x1 in zip(xs[:-1], xs[1:]):
        for z0, z1 in zip(zs[:-1], zs[1:]):
            c = V([(x0 + x1) / 2, (z0 + z1) / 2])
            if not any(a < c[0] < b and p < c[1] < q for a, b, p, q in fin):
                scatola((x0, YF, z0), (x1, YF + .35, z1), muro)
    for a, b, p, q in fin:
        for i, (u0, u1, w0, w1) in enumerate(((a - .12, a, p, q), (b, b + .12, p, q), (a - .15, b + .15, q, q + .14), (a - .15, b + .15, p - .14, p))):
            scatola((u0, YF - .06 - .02 * (i > 1), w0), (u1, YF + .02, w1), trave)
    n = 18                                                               # まん中の窓の上の、まるい破風
    for i in range(n):
        a0, a1 = math.pi * i / n, math.pi * (i + 1) / n; q = lambda a, r: (r * 1.16 * math.cos(a), 2.76 + r * .50 * math.sin(a))  # noqa: E731
        (x0, z0), (x1, z1), (x2, z2), (x3, z3) = q(a0, 1.0), q(a1, 1.0), q(a1, .84), q(a0, .84); rete([(x0, YF - .10, z0), (x1, YF - .10, z1), (x2, YF - .10, z2), (x3, YF - .10, z3), (x0, YF, z0), (x1, YF, z1), (x2, YF, z2), (x3, YF, z3)], [(0, 1, 2, 3), (0, 4, 5, 1), (2, 6, 7, 3)], trave, liscio=False)
    piano((-6, YF + 5, -1.2), (12, 0, 0), (0, 0, 6), mat('paese', img=paese(), emis=1.7))
    scatola((-MX, -2.5, ZC + .22), (MX, YF, ZC + .3), lac)               # ごう天井
    for i in range(8):
        x = -MX + i * 2 * MX / 7; scatola((x - .075, -2.5, ZC), (x + .075, YF, ZC + .24), trave)
    for i in range(13):
        y = -1.6 + i * 1.13; scatola((-MX, y - .07, ZC + .015), (MX, y + .07, ZC + .24), trave)
    n = 26; h = .52                                                      # 床の市松
    for i in range(16):
        for j in range(n):
            x, y = -4.16 + i * h, -1.6 + j * h; piano((x, y, 0), (h, 0, 0), (0, h, 0), mat(f'pav{(i + j) % 2}', ('#5a4030', '#a08a68')[(i + j) % 2]), uv=False)


# ---------------------------------------------------------------- 食卓
def tavola():
    l, y0, y1 = 2.92, .0, .95; p = lambda x, z, s: fbm3(np.stack([x.ravel() * 2.2, z.ravel() * .35, 0 * x.ravel() + s], 1).astype(np.float32), 2.6, 3, s).reshape(x.shape) - .5  # noqa: E731
    tela = mat('tela', '#d3c8b1', ruv=.9)

    def sopra(u, w):                                                     # 折り目のついた、白い布
        x, y = u * 2 * l, w * 1.0; piega = sum(.006 * np.exp(-((x - k) / .012) ** 2) for k in np.arange(.36, 5.8, .72)) + .005 * np.exp(-((w - .5) / .02) ** 2)
        return np.stack([0 * u, 0 * u, piega + .006 * p(x * 1.4, y * 6, 3.)], -1)
    piano((-l, y0, T), (2 * l, 0, 0), (0, y1 - y0, .035), tela, 420, 40, sopra)

    def davanti(u, w):                                                   # 手前へたれる布。下ほど、ひだが深い
        x = u * 2 * l; q = p(x, w, 7.); fol = np.sin(x * 9.5 + 5 * q) * (.35 + .65 * ss(-.2, .3, q)); return np.stack([.012 * q * (1 - w), -(.010 + .050 * (1 - w) ** 1.2) * (1 + fol) * .8, .012 * np.sin(x * 4.2) * (1 - w)], -1)
    piano((-l, y0, T - .40), (2 * l, 0, 0), (0, 0, .40), tela, 520, 26, davanti)
    for s in (-1, 1):
        piano((s * l, y0 if s < 0 else y1, T - .40), (0, (y1 - y0) * (1 if s < 0 else -1), 0), (0, 0, .40), tela, 60, 20, lambda u, w: np.stack([s * .03 * (1 - w) * (1 + np.sin(u * 14)), 0 * u, 0 * u], -1))
    for s in (-1, 1):                                                    # はしの、青い織りもよう
        for k, d in enumerate((.10, .16, .30, .36)):
            piano((s * (l - d) - .012, y0 - .001, T + .004), (.024, 0, 0), (0, y1 - y0, .037), mat('blu', '#3b5f94'), 1, 20, uv=False)
    legno = mat('legno', '#5a3a22')
    scatola((-l + .05, .08, T - .09), (l - .05, .88, T - .02), legno)
    for x in (-2.35, -.80, .80, 2.35):
        for y in (.18, .78):
            scatola((x - .045, y - .045, 0), (x + .045, y + .045, T - .05), legno)
        scatola((x - .05, .10, .10), (x + .05, .86, .19), legno)
    from hard import BISHOP, KING, PAWN, QUEEN, ROOK
    peltro, vino, vetro, oro = mat('peltro', '#8f8c86', .35, .6), mat('vino', '#4a0f12', .15, .6), mat('vetro', '#f4f0e2', .08, .9, alfa=.34), mat('oro', '#d9a032', .3, .8)
    PIATTO = [(0, .006), (.075, .006), (.100, .018), (.118, .024), (.118, .020), (.080, .0), (0, 0)]; COPPA = [(.026, 0), (.030, .004), (.032, .085), (.034, .088), (.030, .088), (.028, .010), (0, .008)]; VINO = [(0, .010), (.0275, .012), (.029, .055), (0, .055)]
    for i, x in enumerate((-2.62, -2.20, -1.86, -1.30, -.86, -.24, .28, .84, 1.22, 1.78, 2.22, 2.64)):
        y = .30 + .10 * math.sin(i * 2.4); z = T + .012 + .035 * y; tornio(PIATTO, (x, y, z), peltro, 36, g=1.12)
        if i % 3 == 0:
            for k in range(3):
                v, f, _ = sfera((x - .03 + .03 * k, y + .02 * (k - 1), z + .030 + .010 * (k == 1)), V([.050, .036, .026]), n=16, m=9); rete(v[:, [0, 1, 2]], f, mat('arancia', '#d8792a', .6))
        if i % 3 == 1:
            v, f, _ = sfera((x, y, z + .030), V([.085, .030, .020]), n=20, m=9); rete(v, f, mat('pesce', '#9c8f7a', .4, .5))
    for i in range(17):
        x = -2.75 + i * .343 + rng.uniform(-.05, .05); y = rng.uniform(.10, .62); a = rng.uniform(-.8, .8); R = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]); v, f, n = sfera((0, 0, 0), V([.072, .052, .040]), n=20, m=11); v = v * (1 + .10 * (fbm3(v.astype(np.float32), 16., 3, i * 1.) - .5))[:, None]; g = rng.uniform(.80, 1.18); v[:, 2] -= .010 * np.exp(-(v[:, 0] / .012) ** 2) * (v[:, 2] > 0); rete(v @ R.T * g + V([x, y, T + .012 + .036 * g + .035 * y]), f, mat(f'pane{i % 4}', ('#c08a4c', '#b0743a', '#cf9d62', '#a56a38')[i % 4], .85))
    for i in range(15):
        x = -2.80 + i * .40 + rng.uniform(-.06, .06); y = rng.uniform(.16, .70); z = T + .012 + .035 * y; tornio(COPPA, (x, y, z), vetro, 20, g=1.15); tornio(VINO, (x, y, z), vino, 20, g=1.15)
    for x, y, a in ((-2.02, .14, .4), (-.98, .20, -.7), (1.02, .16, .9), (2.42, .15, -.3)):
        d = V([math.cos(a), math.sin(a), 0]); q = V([-d[1], d[0], 0]); c = V([x, y, T + .022]); rete([c - d * .11 - q * .006, c + d * .02 - q * .009, c + d * .12, c + d * .02 + q * .006, c - d * .11 + q * .006], [(0, 1, 2, 3, 4)], peltro)
    av, eb = mat('avorio', '#efe4c8', .35, .5), mat('ebano', '#2a1b16', .35, .5); sdraia = lambda a: np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]) @ np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]])  # noqa: E731
    for pr, x, y, m, giu, g in ((KING, -.12, .16, av, None, 1.25), (QUEEN, .14, .22, oro, None, 1.25), (PAWN, -.36, .12, av, None, 1.15), (PAWN, .40, .13, eb, None, 1.15), (KING, -1.14, .22, eb, .5, 1.25), (ROOK, 1.42, .18, av, None, 1.2), (BISHOP, -2.36, .20, av, None, 1.2), (PAWN, 2.02, .12, eb, 2.2, 1.15), (PAWN, 2.86, .16, av, None, 1.15), (PAWN, -1.62, .10, av, None, 1.15)):
        z = T + .012 + .035 * y; tornio(pr, (x, y, z + (.036 * g if giu is not None else 0)), m, 24, R=np.eye(3) if giu is None else sdraia(giu), g=g)


def orlo(v, f, n=14):
    """布のふち（1枚の面だけが持つ辺）を、となりどうしでならす"""
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], f[:, [3, 0]]]), 1); u, c = np.unique(e, axis=0, return_counts=True); b = u[c == 1]; v = v.copy(); d = np.bincount(b.ravel(), minlength=len(v))[:, None]; i = np.where(d[:, 0] > 0)[0]
    for _ in range(n):
        s = np.zeros_like(v); np.add.at(s, b[:, 0], v[b[:, 1]]); np.add.at(s, b[:, 1], v[b[:, 0]]); v[i] = v[i] * .4 + s[i] / d[i] * .6
    return v


def pieghe(v, f, seme, fuori, a=.026):
    """布に、上から下へ流れる深いひだを足す"""
    n = np.zeros_like(v); d1, d2 = v[f[:, 2]] - v[f[:, 0]], v[f[:, 3]] - v[f[:, 1]]; c = np.cross(d1, d2)
    for i in range(4):
        np.add.at(n, f[:, i], c)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9); p = (v * [1, 1, .17] + [0, 0, seme * 3.7]).astype(np.float32); q = fbm3(p, 9., 3, seme) - .5; r = fbm3(p, 21., 2, seme + 5) - .5; s = np.clip(1 - np.abs(q) * 8, 0, 1) ** 1.5 + .45 * np.clip(1 - np.abs(r) * 7, 0, 1) ** 1.5
    return v + n * (a * ((1 - s) if fuori else -s))[:, None]              # 上に重なる布は、外へふくらませる（下の布が、つきぬけない）


# ---------------------------------------------------------------- 13びき
def vista(p, R):
    """見る人の向きを、その物の座標で"""
    d = OCCHIO - p; return R.T @ (d / np.linalg.norm(d))


def figura(k, finto):
    f = FG.FIGURE[k]; r = FG.razza(k); pel = [mat('pelle', att=True, ruv=.8), mat('pelo', att=True, ruv=.75), mat('lucido', att=True, ruv=.16, spec=.6)]; c, u, ax, br = FG.ossa(f)
    y, p, q = f['ypr']; R = B @ ry(y) @ rx(p) @ rz(q); t = f['n'] + f['testa'] * V([1, 1, .80]); vs = vista(t, R); P = testa(r, f['guarda'], vista=vs, grav=tuple(R.T @ V([0, 0, -.26])), seed=ord(k[-1]) + len(k), n=11000 if k == 'c' else 8500); v, fa, n, col, m = P.out(R, t, f['g']); rete(v, fa, pel, col, n, m)
    S = Shape(); a, b = f['n'] - ax * .05, t + R @ V([0, -.02, -.035]) * f['g']; S.cone('c', a, b, .092 * f['g'], .066 * f['g'], 0, up=(0, 1, 0)); nv, nf = polygonize(S, np.minimum(a, b) - .13, np.maximum(a, b) + .13, .008); nn = S.grad(nv); N = Pezzo(); qv = np.broadcast_to(V([[0, -.05, -.04]]), nv.shape); cc = r['pelo'](V(qv, float), {x: np.zeros(len(nv)) for x in ('muso', 'mento', 'orecchio')})[0]    # 首
    N.add(nv, nf, nn, cc * .7, PELLE); pelo(N, nv, nf, nn, cc, np.full(len(nv), .050 if not r.get('gatto') else .036), np.tile(-ax + V([0, -.2, 0]), (len(nv), 1)), 5200, w=.0024, alza=.30, grav=(0, 0, -.3), vista=(0, -1, .02), seed=5, onda=.12); v, fa, n, col, m = N.out(); rete(v, fa, pel, col, n, m)
    mc = r['pelo'](V([[0, -.05, .02]]), {x: np.zeros(1) for x in ('muso', 'mento', 'orecchio')})[0][0]
    for s, (a, (_, e, w)) in enumerate(zip(f['braccia'], br)):
        y_, z_ = FG.unit(a['dita']), a['dorso']; z_ = FG.unit(z_ - y_ * (z_ @ y_)); Q = np.stack([np.cross(y_, z_), y_, z_], 1); M = mano(mc, -1 if s else 1, a['gesto'], seed=s, vista=vista(w, Q), lungo=.013, su=z_[2] < -.4); v, fa, n, col, m = M.out(Q, w, 1.16 * f['k'] * f['g'] / 1.16); rete(v, fa, pel, col, n, m)
    rug = dict(ruv=.88, spec=.12)
    if finto:
        v, fa = FG.rete(FG.corpo(Shape(), f, 1.10, 1.15), f, .02); rete(v, fa, mat('t_' + k, f['tunica'], **rug)); return
    d = np.load(f'{FG.CACHE}/{k}.npz')
    for i, (key, col) in enumerate((('1', f['tunica']), ('2', f['manto']))):
        if 'v' + key in d:
            vv, ff = d['v' + key], d['f' + key]; h = (vv - f['n']) @ ax; fuori = np.linalg.norm(vv - f['n'] - np.outer(h, ax), axis=1); ff = ff[~((h > -.035) & (fuori < .100 * f['g'] / 1.38))[ff].any(1)]
            vv = orlo(vv, ff, 16) if key == '2' else vv; vv = pieghe(vv, ff, (ord(k[0]) + ord(k[-1])) % 17 + 9 * i, key == '2'); o = rete(vv, ff, mat(f'st_{k}{key}', col, **rug)); s = o.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = 1
            if key == '2':
                s = o.modifiers.new('t', 'SOLIDIFY'); s.thickness = .010


def piedi():
    """食卓の下の、足"""
    pel = [mat('pelle', att=True), mat('pelo', att=True), mat('lucido', att=True, ruv=.16, spec=.6)]
    for k, f in FG.FIGURE.items():
        mc = FG.razza(k)['pelo'](V([[0, -.05, .02]]), {x: np.zeros(1) for x in ('muso', 'mento', 'orecchio')})[0][0]; x = f['b'][0]
        for s in (-1, 1):
            p = V([x * .97 + s * .085, .42 + .10 * math.sin(x * 9 + s), .040]); y_ = V([.18 * s, -1, -.06]); y_ /= np.linalg.norm(y_); z_ = V([0, 0, 1.]); z_ = FG.unit(z_ - y_ * (z_ @ y_)); Q = np.stack([np.cross(y_, z_), y_, z_], 1); M = mano(mc, s, 'giu', vista=vista(p, Q)); v, fa, n, col, m = M.out(Q, p, 1.35); rete(v, fa, pel, col, n, m)
        S = Shape(); S.cone('v', (x * .97, .74, .40), (x * .97, .60, .10), .17, .20, 0, flat=.8, up=(0, 1, 0)); v, fa = polygonize(S, V([x - .45, .2, .02]), V([x + .45, 1.1, .66]), .02); n = S.grad(v); v = v + n * (.016 * np.sin(np.arctan2(v[:, 1] - .7, v[:, 0] - x) * 14))[:, None]; rete(v, fa, mat('t2_' + k, f['tunica']))


# ---------------------------------------------------------------- 光と、写すこと
def luce(p, a, e, s, col):
    l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'AREA')); l.data.energy = e; l.data.size = s; l.data.color = col; l.location = p; bpy.context.scene.collection.objects.link(l); d = V(a, float) - V(p, float); l.rotation_euler = (math.atan2(math.hypot(d[0], d[1]), -d[2]), 0, math.atan2(d[1], d[0]) - math.pi / 2); l.visible_camera = False; l.visible_glossy = False


def scatta(out, w, spp, th=int(os.environ.get('FILI', 4)), zona=None):
    sc = bpy.context.scene;
    if zona:                                                             # 一部だけ（左・上・右・下。0..1）
        r = sc.render; r.use_border = r.use_crop_to_border = True; r.border_min_x, r.border_max_y, r.border_max_x, r.border_min_y = zona[0], 1 - zona[1], zona[2], 1 - zona[3]
    c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(c); c.location = OCCHIO; c.rotation_euler = (math.pi / 2, 0, 0); c.data.sensor_width = 36; c.data.lens = 36 / LARGO; c.data.shift_y = SU * H / W; sc.camera = c
    luce((-3.7, -6.2, 4.7), (.2, 1.1, 1.1), 820, .5, (1.0, .82, .58)); luce((4.5, -5.5, 2.2), (0, 1.0, 1.1), 26, 3, (.58, .72, 1.0))      # 左上からの光と、右の弱い青
    luce((0, YF - 1.0, 2.4), (0, 1.0, 1.3), 900, 1.8, (.74, .87, 1.0)); luce((-2.0, 4.0, 2.9), (1.0, 1.2, 1.4), 130, 1.0, (.84, .90, 1.0))                                                                  # 窓からの光
    luce((-3.0, 3.0, 2.9), (3.9, 7.0, 1.8), 200, 1.2, (1.0, .84, .62)); luce((-.5, 4.0, 2.2), (1.2, YF, 2.6), 70, 1.5, (1.0, .80, .56))                                                                      # 右の壁へ
    luce((0, -3.0, .5), (0, .4, .2), 14, 3, (1.0, .82, .60))                                                                               # 食卓の下
    wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (.034, .030, .030, 1)
    sc.render.engine = 'CYCLES'; sc.cycles.samples = spp; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 5; sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False; sc.cycles.sample_clamp_indirect = 3; sc.render.threads_mode = 'FIXED'; sc.render.threads = th
    sc.render.resolution_x, sc.render.resolution_y = w, round(w * H / W); sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.file_format = 'PNG'; sc.render.filepath = out; bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    t = time.time(); modo = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else f'{FG.CACHE}/tela.png'; os.makedirs(FG.CACHE, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True); stanza(); tavola(); piedi()
    for k in FG.ORDINE:
        figura(k, modo == 'manichino')
    print('形', round(time.time() - t), '秒', flush=True)
    scatta(out, *dict(manichino=(1024, 24), prova=(1024, 32), zona=(2048, 40), bozza=(2048, 20), finale=(2560, 56))[modo], zona=[float(x) for x in sys.argv[3].split(',')] if modo == 'zona' else None); print('絵', round(time.time() - t), '秒')
