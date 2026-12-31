"""ボローニャの4か所で共に使う、素材と部品。赤れんが、赤とオレンジの壁、砂岩のふち、柱の回廊、木の天井、まるい天井。
窓・家・日よけ・たるなどの小さな部品は、バーリの comune.py から持ってきて、この街の色にした。
"""
from __future__ import annotations
import math
from contextlib import contextmanager
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade, material
from areas import river as R
from mathutils import Matrix, Vector

Lump, put, slab, wslab, bench, rowboat = R.Lump, R.put, R.slab, R.wslab, R.bench, R.rowboat
CLOTH = ('#FBF6EA', '#F4E3A6', '#D9584A', '#FBF6EA', '#E9A05A', '#8CB39A')
P = plan.load('plan')
HIGH = hasattr(bl, 'raised')                          # 高さのしくみが入っているか。無いうちは、どこも平らに作る


def begin(M, g):
    """場所を作りはじめる前に1回。借りた部品の置き先を、この場所にする"""
    R.G = g
    m = material
    W = dict(stain=.46, stain_scale=.28, grain=.05, wear_amt=.5, bump=.28, bump_scale=6)
    M['plank'] = m('bo_plank', '#B98A58', '#96683C', 2.6, stretch=(1, 1, .4), stain=.35, grain=.10)
    M['trave'] = m('bo_trave', '#8A5C38', '#6E452A', 2.4, stretch=(.4, 1, 1), stain=.4, grain=.12)            # 天井の太いはり
    M['straw'] = m('bo_straw', '#E7C883', '#CFA962', 7.0, stain=.2, grain=.12)
    M['rosso'] = m('bo_rosso', '#D2694A', '#BE5539', 1.1, wear='#D9977A', **W)           # この街の赤い壁
    M['arancio'] = m('bo_arancio', '#E59A58', '#D98645', 1.1, wear='#EBBF92', **W)
    M['ocra'] = m('bo_ocra', '#EDC27C', '#E0AE62', 1.1, wear='#F0D8AE', **W)
    M['rosa'] = m('bo_rosa', '#DF9079', '#CF7A64', 1.1, wear='#E8B9A4', **W)
    M['crema'] = m('bo_crema', '#F3E1BD', '#E6CF9F', 1.1, wear='#EAD9BC', **W)
    M['mattone'] = R.masonry('bo_mattone', '#C97B55', '#B3643F', .46, .15, .22, (.74, .62, .52), .011, warp=.015, scale=.8, stain=.5, stain_scale=.25, grain=.08, bump=.25)    # 赤れんが
    M['mattone_d'] = R.masonry('bo_mattone_d', '#A9603F', '#8F4D32', .46, .15, .22, (.66, .54, .45), .011, warp=.015, scale=.8, stain=.5, stain_scale=.25, grain=.08, bump=.25)
    M['chianca'] = m('bo_arenaria', '#E7D0A8', '#D3B888', 1.6, stain=.45, grain=.05, bump=.2)                # 砂岩のふち石、柱
    M['pietra'] = M['chianca']
    M['selenite'] = R.masonry('bo_selenite', '#CFC8BC', '#B4ACA0', .74, .40, .16, (.55, .50, .46), .012, warp=.03, scale=.9, stain=.4, stain_scale=.3, grain=.07, bump=.3)   # 塔の足もとの、灰色の石
    M['zoc'] = m('bo_zoc', '#B98A6A', '#A27456', 1.4, stain=.55, grain=.08, bump=.3)
    M['verde'] = m('bo_verde', '#4F7A5C', '#3D654A', 3.0, stretch=(1, 1, .3), stain=.25, grain=.07)
    M['bruno'] = m('bo_bruno', '#7A4E33', '#643D27', 3.0, stretch=(1, 1, .3), stain=.25, grain=.07)
    M['blu'] = m('bo_blu', '#3C5F86', '#2F4D72', 3.0, stain=.2, grain=.05)
    M['bordo'] = m('bo_bordo', '#A32F2E', '#8A2526', 3.0, stain=.2, grain=.05)            # マルコの深紅
    M['buio'] = m('bo_buio', '#4A342B', '#382620', 1.0, stain=.3, grain=.08)
    M['prosc'] = m('bo_prosc', '#C9705A', '#A9503F', 5.0, stain=.25, grain=.10)          # 生ハム
    M['morta'] = m('bo_morta', '#F0A79C', '#E39388', 7.0, stain=.05, grain=.05)
    M['lardo'] = m('bo_lardo', '#FBE9DF', '#F3DACD', 7.0, stain=.05, grain=.03)
    M['cacio'] = m('bo_cacio', '#E8C06A', '#D3A24A', 4.0, stain=.25, grain=.07)
    M['cacio_c'] = m('bo_cacio_c', '#F8E6AE', '#F0D691', 7.0, stain=.05, grain=.05)
    M['pasta'] = m('bo_pasta', '#F6DE9A', '#E8C878', 9.0, stain=.1, grain=.05)
    M['pastav'] = m('bo_pastav', '#8FA85A', '#78924A', 7.0, stain=.1, grain=.05)
    M['ragu'] = m('bo_ragu', '#B4472C', '#93341F', 9.0, stain=.15, grain=.14)
    M['pane'] = m('bo_pane', '#D99A50', '#BE7B36', 6.0, stain=.2, grain=.08)
    M['foglia'] = m('bo_foglia', '#6F9A46', '#557E36', 6.0, stain=.1, grain=.10)
    M['pomo'] = m('bo_pomo', '#D8402C', '#B92F22', 6.0, stain=.1, grain=.05)
    M['acqua'] = m('bo_acqua', '#5F8A72', '#456E5B', .25, stretch=(1, 2.2, 1), stain=.2, stain_scale=.1, grain=.03)   # 下見用の水
    M['flood'] = M['acqua']
    return M


# ================================================================ 高さ
def quota(x, y):
    """その場の地面の高さ（plan.py の GROUND から）"""
    if not HIGH:
        return 0.0
    for q in P.GROUND:
        x0, x1, y0, y1 = q['rect']
        if x0 - 1e-6 <= x <= x1 + 1e-6 and y0 - 1e-6 <= y <= y1 + 1e-6:
            h = q['h']
            return float(np.interp(x if q['axis'] == 'x' else y, [a for a, _ in h], [b for _, b in h]))
    return 0.0


@contextmanager
def su(h, F, C):
    """この中で作った物を、h だけ持ち上げる"""
    if HIGH and h:
        with bl.raised(h, F, C):
            yield
    else:
        yield


def lungo(f, a, b, step=6.0):
    """東西に長い物を、step m ずつに分けて作る。長い面が1枚あると、光の絵がすき間だらけになる"""
    n = max(1, math.ceil((b - a) / step))
    for i in range(n):
        f(a + (b - a) * i / n, a + (b - a) * (i + 1) / n)


# ================================================================ 回廊
def colonna(M, g, x, y, h, r=.23, z=0.0, seg=12, mat='chianca', collide=True):
    """回廊の柱。四角い台、丸い胴、葉のかたちを省いた柱頭"""
    slab((x - r * 1.55, y - r * 1.55, z), (x + r * 1.55, y + r * 1.55, z + .20), M['chianca'], .03)
    lathe([(r * 1.35, .20), (r * 1.38, .27), (r * 1.12, .34), (r, .42), (r * .98, h * .5), (r * .88, h - .36), (r * 1.02, h - .33), (r * .92, h - .28), (r * 1.20, h - .16)], (x, y, z), M[mat], g, seg)
    slab((x - r * 1.5, y - r * 1.5, z + h - .16), (x + r * 1.5, y + r * 1.5, z + h), M['chianca'], .03, under=True)
    if collide:
        rome.ccyl((x, y), r * 1.5)


def arcata(M, g, W, u0, n, passo, spring, top, mat='rosso', gap=.52, rise=None, depth=.5, z=0.0, ghiera=True, back=False):
    """柱の上にのる、アーチの壁。W の u0 から passo ごとに n 個。柱そのものは colonna で置く"""
    rise = rise or (passo - gap) / 2
    ops = [dict(u0=u0 + i * passo + gap / 2, u1=u0 + (i + 1) * passo - gap / 2, v0=z + spring - .001, v1=z + spring + rise, arch=rise, depth=depth, sill=False) for i in range(n)]
    B = Wall(W.p(u0, 0), W.n)
    facade(B, n * passo, z + top, [{**o, 'u0': o['u0'] - u0, 'u1': o['u1'] - u0} for o in ops], M[mat], g, base=z + spring)
    if ghiera:                                        # アーチのふちどり
        for o in ops:
            v, f, k = [], [], 10
            pi = bl.arch_pts(o['u0'], o['u1'], z + spring, rise, k); po = bl.arch_pts(o['u0'] - .17, o['u1'] + .17, z + spring, rise + .17, k)
            for a, b in zip(pi, po):
                v += [W.p(*a, .035), W.p(*b, .035)]
            f = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(k)]
            mesh('ghiera', v, f, M['chianca'], g)
    return ops


def crociera(M, g, x0, x1, y0, y1, z, rise, mat='crema', n=8):
    """交差した、まるい天井"""
    f = lambda t: math.sqrt(max(0, 1 - (2 * t - 1) ** 2))  # noqa: E731
    v = [(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * j / n, z + rise * max(f(i / n), f(j / n))) for j in range(n + 1) for i in range(n + 1)]
    q = []
    for j in range(n):
        for i in range(n):
            a = j * (n + 1) + i; b, c, d = a + 1, a + n + 2, a + n + 1
            q += [(a, c, b), (a, d, c)] if (i < n / 2) == (j < n / 2) else [(a, d, b), (b, d, c)]
    bl.sharp(mesh('crociera', v, q, M[mat], g, smooth=True), 32)


def soffitto(M, g, x0, x1, y0, y1, z, passo=1.0, d=.20):
    """木の天井。南北にわたした、はりと板"""
    lungo(lambda a, b: mesh('assi', [(a, y0, z), (b, y0, z), (b, y1, z), (a, y1, z)], [(3, 2, 1, 0)], M['plank'], g), x0, x1, 5)
    n = round((x1 - x0) / passo)
    L = Lump()
    for i in range(n):
        x = x0 + (i + .5) * (x1 - x0) / n
        L.box((x - .075, y0, z - d), (x + .075, y1, z), M['trave'], skip='+z +y')
    L.done('travi')


def lampada(M, g, x, y, z, watt=0, lit=False):
    """天井からつるした、まるい鉄の灯り"""
    tube([(x, y, z), (x, y, z - .45)], .012, M['iron'], g, 4)
    lathe([(.03, -.45), (.17, -.52), (.17, -.55), (.13, -.80), (.05, -.86), (0, -.90)], (x, y, z), M['glow' if lit else 'ivory'], g, 8, smooth=False)
    if watt:
        kit.lamp_light((x, y, z - 1.05), watt)


# ================================================================ 家
def imposta(W, u0, u1, v0, v1, M, g, mat, d=.05, a=0.0, hinge='l'):
    """板のよろい戸1枚。a は開きぐあい（度）"""
    q, s, hu, w = math.radians(a), (1 if hinge == 'l' else -1), (u0 if hinge == 'l' else u1), u1 - u0
    P = lambda x, v, t: W.p(hu + s * x * math.cos(q), v, d + x * math.sin(q) + t)  # noqa: E731
    v, f = [], []

    def bar(x0, x1, y0, y1, t0, t1):
        k = len(v)
        v.extend(P(x, y, t) for t in (t0, t1) for y in (y0, y1) for x in (x0, x1))
        z = [(4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
        f.extend(tuple(k + i for i in (c if s > 0 else c[::-1])) for c in z)
    bar(0, w, v0, v1, 0, .035)
    h = v1 - v0
    for y in (.10, .47, .84):
        bar(.02, w - .02, v0 + h * y, v0 + h * y + .06, .035, .055)
    mesh('imposta', v, f, M[mat], g)


def finestra(W, u, v, w, h, M, g, mat='verde', k=0, arch=0.0, open_=(4, 12), sill=True, depth=.20):
    """窓。戻り値は、壁にあける口"""
    u0, u1 = u - w / 2, u + w / 2
    d = -depth + .02
    # 回廊では、ガラスを4枚に分ける。1枚だと、見えるかを試す点が桟やはりに重なり、焼くときに消されて穴があく
    n = 2 if g == 'portici' else 1
    P = [W.p(u0 + w * i / n, v + h * j / n, d) for j in range(n + 1) for i in range(n + 1)]
    mesh('glass', P, [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)], M[f'glass{k % 3}'], g,
         uvs=[(i / n, j / n) for j in range(n + 1) for i in range(n + 1)])
    L = Lump()
    for a, b, c, e in ((u0, u0 + .05, v, v + h), (u - .025, u + .025, v, v + h), (u1 - .05, u1, v, v + h), (u0, u1, v + h * .5, v + h * .5 + .045)):
        p, q = W.p(a, c, d), W.p(b, e, d + .05)
        L.box(p, q, M['frame'])
    if sill:
        L.box(W.p(u0 - .09, v - .08, -.02), W.p(u1 + .09, v, .10), M['chianca'])
        if not arch:
            L.box(W.p(u0 - .10, v + h, -.02), W.p(u1 + .10, v + h + .12, .035), M['chianca'])
        for a, b in ((u0 - .10, u0), (u1, u1 + .10)):
            L.box(W.p(a, v, -.02), W.p(b, v + h - arch, .025), M['chianca'])
    L.done('telaio')
    if open_:
        imposta(W, u0 - w / 2 - .02, u0 - .02, v, v + h - arch * .4, M, g, mat, a=open_[0], hinge='r')
        imposta(W, u1 + .02, u1 + w / 2 + .02, v, v + h - arch * .4, M, g, mat, a=open_[1], hinge='l')
    return dict(u0=u0, u1=u1, v0=v, v1=v + h, arch=arch, depth=depth)


def porta(W, u, w, h, M, g, mat='verde', arch=0.0, steps=1, depth=.24):
    return rome.door(W, u, w, h, M, g, mat, arch=arch, steps=steps, depth=depth)


def tetto(M, g, W, u0, u1, h):
    """軒。砂岩の帯と、赤い丸瓦を1列、そのうしろに屋根の面"""
    bl.cornice(W, u0, u1, h - .16, M['chianca'], g)
    bl.coppi(W, u0, u1, h + .08, .30, M['roof'], g, pitch=.36, rows=1)
    v = [W.p(u0, h + .24, -.14), W.p(u1, h + .24, -.14), W.p(u1, h + 1.0, -2.2), W.p(u0, h + 1.0, -2.2)]
    mesh('roof', v, [(0, 1, 2, 3)], M['roof'], g)


def casa(M, g, o, n, w, h, holes, mat='rosso', top=True, zoc=.55, roof=True):
    """家の1面。o は左はしの足もと、n は壁の向き。軒には、赤い瓦がならぶ"""
    W = Wall((*o, 0), (*n, 0))
    facade(W, w, h, holes, M[mat], g, base=zoc)
    facade(W, w, zoc, [q for q in holes if q['v0'] < zoc - .01], M['zoc'], g, plain=True)
    if top:
        tetto(M, g, W, 0, w, h)
    return W


def portico(M, g, W, u0, u1, v, h, holes=(), jamb=0.0, mat='rosso'):
    """通りの口の上のはり。片側の柱は作らない（カメラの側に、うすい柱が立つのをさける）。jamb は、口のふちの u"""
    B = Wall(W.p(u0, 0), (W.n[0], W.n[1], 0))
    facade(B, u1 - u0, h, list(holes), M[mat], g, base=v)
    tetto(M, g, B, 0, u1 - u0, h)
    B.quad((0, u1 - u0), (h - .55, h - .47), .012, M['chianca'], g)
    B.box((0, u1 - u0), (v, v + .20), (-.04, .05), M['pietra'], g)
    q = -1 if jamb >= u1 - .01 else 1                 # 口は、jamb から見て -u の側か +u の側
    W.box((min(jamb, jamb + q * .02), max(jamb, jamb + q * .02)), (0, v), (-.34, 0), M['pietra'], g)


def balcone(W, u, v, w, M, g, F=None, depth=.62, cell='geranium', seed=0):
    """石の床と鉄の手すりの、小さなバルコニー"""
    L = Lump()
    L.box(W.p(u - w / 2, v - .12, 0), W.p(u + w / 2, v, depth), M['chianca'])
    for s in (-1, 1):
        L.box(W.p(u + s * w * .36 - .06, v - .36, 0), W.p(u + s * w * .36 + .06, v - .12, depth * .55), M['chianca'])
    for y in (.06, .66):
        L.box(W.p(u - w / 2 + .03, v + y, depth - .05), W.p(u + w / 2 - .03, v + y + .03, depth - .02), M['iron'])
        for s in (-1, 1):
            L.box(W.p(u + s * (w / 2 - .035) - .012, v + y, 0), W.p(u + s * (w / 2 - .035) + .012, v + y + .03, depth - .02), M['iron'])
    n = max(5, int(w / .14))
    for i in range(n + 1):
        a = u - w / 2 + .035 + (w - .07) * i / n
        L.box(W.p(a - .008, v, depth - .045), W.p(a + .008, v + .67, depth - .028), M['iron'], skip='-z +z')
    L.done('balcone')
    if F is not None:
        r = np.random.default_rng(seed)
        for i in range(int(w / .26)):
            p = W.p(u - w / 2 + .18 + i * .26, v + .30 + r.uniform(-.05, .08), depth + .06)
            F.card(p, Vector(W.n) + Vector((r.normal(0, .3), 0, .4)), .40, cell, ref=W.p(u, v, 0), sway=.3)


def stesa(C, a, b, seed=0, sag=.18, h=(.55, .95)):
    """洗たく物。a から b へ張ったひもに、布をならべて干す"""
    r = np.random.default_rng(seed)
    a, b = np.array(a, float), np.array(b, float)
    L = float(np.linalg.norm(b - a))
    at = lambda t: a + (b - a) * t + np.array([0, 0, -4 * sag * t * (1 - t)])  # noqa: E731
    C.string([at(t) for t in np.linspace(0, 1, 9)])
    t = .05
    while t < .90:
        w = r.uniform(.38, .80) / L
        if t + w > .97:
            break
        C.sheet(at(t), at(t + w), r.uniform(*h), CLOTH[int(r.integers(len(CLOTH)))], nx=3, ny=3)
        t += w + r.uniform(.04, .16) / L


def vaso(M, F, x, y, cell='geranium', r=.20, h=.32, n=8, s=.42, up=.18, z=0.0, seed=0, mat='terra', collide=True):
    """素焼きの鉢"""
    R.pot(M, x, y, z, r, h, mat)
    F.bush((x, y, z + h + up), (r * 1.15, r * 1.1, .26), [cell] if isinstance(cell, str) else list(cell), n, s, core=.55)
    if collide:
        rome.ccyl((x, y), r + .03)


# ================================================================ 海べの小物
def botte(M, g, x, y, r=.30, h=.78, z=0.0, collide=True, lying=None):
    """たる。鉄の輪が3本"""
    n = len(bl.GROUPS.get(g, []))
    prof = [(r * .82, 0), (r * .93, h * .20), (r, h * .5), (r * .93, h * .80), (r * .82, h), (r * .74, h), (r * .74, h - .03), (0, h - .03)]
    lathe(prof, (0, 0, 0), M['wood'], g, 12)
    for t in (.12, .36, .64, .88):
        q = float(np.interp(t * h, [p[1] for p in prof[:5]], [p[0] for p in prof[:5]])) + .008
        lathe([(q, t * h - .025), (q, t * h + .025)], (0, 0, 0), M['iron'], g, 12)
    if lying is None:
        kit.place(bl.GROUPS[g][n:], (x, y, z))
    else:
        for o in bl.GROUPS[g][n:]:
            o.matrix_world = Matrix.Translation((x, y, z + r)) @ Matrix.Rotation(lying, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'Y') @ Matrix.Translation((0, 0, -h / 2)) @ o.matrix_world
    if collide:
        rome.ccyl((x, y), r + .04)


def cassa(M, L, x, y, w=.62, d=.42, h=.26, z=0.0, yaw=0.0, fill=None, mat='wood'):
    """木箱。板のすきまと、中身の面"""
    T = Matrix.Translation((x, y, z)) @ Matrix.Rotation(yaw, 4, 'Z')
    for i in range(2):
        a, b = h * (.04 + .5 * i), h * (.46 + .5 * i)
        L.box((-w / 2, -d / 2, a), (w / 2, -d / 2 + .025, b), M[mat], T=T); L.box((-w / 2, d / 2 - .025, a), (w / 2, d / 2, b), M[mat], T=T)
        L.box((-w / 2, -d / 2, a), (-w / 2 + .025, d / 2, b), M[mat], T=T); L.box((w / 2 - .025, -d / 2, a), (w / 2, d / 2, b), M[mat], T=T)
    L.add([T @ Vector(p) for p in ((-w / 2, -d / 2, h * .74), (w / 2, -d / 2, h * .74), (w / 2, d / 2, h * .74), (-w / 2, d / 2, h * .74))], [(0, 1, 2, 3)], M[fill or 'wood_d'])
    return T


def tenda(M, g, x0, x1, y0, y1, z0, z1, a='white', b='rosso', n=9, drop=.16):
    """しま模様の日よけ。奥(y1, z1) から手前(y0, z0) へかたむく"""
    v, f, m = [], [], []
    for i in range(n):
        p, q = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        k = len(v)
        v += [(p, y1, z1), (q, y1, z1), (q, y0, z0), (p, y0, z0), (q, y0 - .01, z0 - drop * .7), ((p + q) / 2, y0 - .01, z0 - drop), (p, y0 - .01, z0 - drop * .7)]
        f += [(k + 3, k + 2, k + 1, k), (k + 3, k + 6, k + 5, k + 4, k + 2)]
        m += [i % 2] * 2
    mesh('tenda', v, f, [M[a], M[b]], g, mat_ids=m)


