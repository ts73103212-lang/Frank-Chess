"""バーリの3か所で共に使う、素材と部品。白い石灰の壁、平らな屋根、青い木の戸、街灯、小舟、たる、木箱、網。
小さな物の作り方（Lump、手こぎの舟）は、ローマの川べり（areas/river.py）の部品を、置き場所の名前だけ替えて借りる。
"""
from __future__ import annotations
import math
import numpy as np
import bl
import kit
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade, material
from areas import river as R
from mathutils import Matrix, Vector

Lump, put, slab, wslab, rowboat, bench = R.Lump, R.put, R.slab, R.wslab, R.rowboat, R.bench
CLOTH = ('#FBF6EA', '#E9F0F4', '#F2C6A0', '#7FB0D6', '#D9584A', '#F4E3A6', '#FBF6EA', '#8CC0B4')


def begin(M, g):
    """場所を作りはじめる前に1回。借りた部品の置き先を、この場所にする"""
    R.G = g
    m = material
    M['plank'] = m('ba_plank', '#C79E6C', '#A87E50', 2.6, stretch=(1, 1, .4), stain=.35, grain=.10)
    M['straw'] = m('ba_straw', '#E7C883', '#CFA962', 7.0, stain=.2, grain=.12)
    M['calce'] = m('ba_calce', '#F7F1E4', '#EBE1CD', .9, stain=.34, stain_scale=.30, grain=.035, wear='#DCCBAE', wear_amt=.55, bump=.35, bump_scale=5)      # 石灰をぬり重ねた白い壁
    M['calce2'] = m('ba_calce2', '#F1E4C8', '#E3D2AF', .9, stain=.40, stain_scale=.30, grain=.04, wear='#F4ECDC', wear_amt=.6, bump=.35, bump_scale=5)       # すこし黄色い白
    M['calce3'] = m('ba_calce3', '#E9EEF0', '#D7DFE4', .9, stain=.34, stain_scale=.30, grain=.04, wear='#E0D3BC', wear_amt=.5, bump=.35, bump_scale=5)      # 青みの白
    M['pietra'] = R.masonry('ba_pietra', '#F4EBD8', '#E5D8BD', .92, .42, .13, (.62, .55, .45), .010, warp=.02, scale=.8, stain=.42, stain_scale=.25, grain=.05, bump=.25)   # 教会と城壁の石積み
    M['chianca'] = m('ba_chianca', '#E6DAC3', '#D2C3A7', 1.6, stain=.40, grain=.05, bump=.2)       # ふち石、段
    M['zoc'] = m('ba_zoc', '#D6C9AF', '#BFAF92', 1.4, stain=.55, grain=.08, bump=.3)                # 壁のすそ
    M['azzurro'] = m('ba_azzurro', '#3E87B4', '#2F6F9C', 3.0, stretch=(1, 1, .3), stain=.25, grain=.07)
    M['verde'] = m('ba_verde', '#4C8570', '#3B705E', 3.0, stretch=(1, 1, .3), stain=.25, grain=.07)
    M['blu'] = m('ba_blu', '#2B5F96', '#234F80', 3.0, stain=.2, grain=.05)
    M['rosso'] = m('ba_rosso', '#CC4333', '#B0362A', 3.0, stain=.2, grain=.05)
    M['buio'] = m('ba_buio', '#4A4038', '#362F2A', 1.0, stain=.3, grain=.08)                        # 口の奥
    M['rete'] = m('ba_rete', '#4F8F86', '#2F6660', 9.0, stain=.2, grain=.30)                       # 網
    M['rete2'] = m('ba_rete2', '#C98A4B', '#9C6432', 9.0, stain=.2, grain=.30)
    M['pasta'] = m('ba_pasta', '#F6E2AE', '#E8CD8C', 9.0, stain=.1, grain=.05)
    M['fritto'] = m('ba_fritto', '#EDB348', '#D28A2C', 8.0, stain=.2, grain=.10)
    M['pomo'] = m('ba_pomo', '#D8402C', '#B92F22', 6.0, stain=.1, grain=.05)
    M['polpo'] = m('ba_polpo', '#C4707E', '#9E4F68', 6.0, stain=.2, grain=.08)
    M['argento'] = m('ba_argento', '#C9D6DE', '#8FA6B6', 9.0, stain=.1, grain=.08)
    M['ghiaccio'] = m('ba_ghiaccio', '#EAF4F8', '#D2E6EE', 12.0, stain=0, grain=.06)
    M['mare'] = m('ba_mare', '#2F87A8', '#1F6C92', .25, stretch=(1, 2.2, 1), stain=.2, stain_scale=.1, grain=.03)   # 下見用の水
    M['flood'] = M['mare']
    return M


def lungo(f, a, b, step=6.0):
    """東西に長い物を、step m ずつに分けて作る。長い面が1枚あると、光の絵がすき間だらけになる"""
    n = max(1, math.ceil((b - a) / step))
    for i in range(n):
        f(a + (b - a) * i / n, a + (b - a) * (i + 1) / n)


# ================================================================ 海
def sea(M, g, x0, x1, y0, z, cx, r=158.0, xmax=1e9):
    """岸 y0 から沖まで続く水面。沖のはしは、遠景の球（半径200m）の手前まで"""
    xs = np.unique(np.r_[np.linspace(cx - r, x0, 8), np.linspace(x0, x1, 22), np.linspace(x1, min(xmax, cx + r), 8)])
    ys = [y0, y0 + 1.5, y0 + 4, y0 + 9, y0 + 20, y0 + 45, y0 + 90, r]
    clip = lambda x, y: (x, min(y, max(y0, math.sqrt(max(0, r * r - (x - cx) ** 2)))), z)  # noqa: E731
    n = len(xs)
    mesh('sea', [clip(x, y) for y in ys for x in xs], [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(len(ys) - 1) for i in range(n - 1)], M['mare'], g + '_water')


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


def finestra(W, u, v, w, h, M, g, mat='azzurro', k=0, arch=0.0, open_=(4, 12), sill=True, depth=.20):
    """窓。戻り値は、壁にあける口"""
    u0, u1 = u - w / 2, u + w / 2
    d = -depth + .02
    P = [W.p(u0, v, d), W.p(u1, v, d), W.p(u1, v + h, d), W.p(u0, v + h, d)]
    mesh('glass', P, [(0, 1, 2, 3)], M[f'glass{k % 3}'], g, uvs=rome.UVQ)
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


def porta(W, u, w, h, M, g, mat='azzurro', arch=0.0, steps=1, depth=.24):
    return rome.door(W, u, w, h, M, g, mat, arch=arch, steps=steps, depth=depth)


def casa(M, g, o, n, w, h, holes, mat='calce', top=True, zoc=.55, roof=True):
    """白い家の1面。o は左はしの足もと、n は壁の向き。屋根は平ら（この街の昔の家は、屋上で洗たく物を干す）"""
    W = Wall((*o, 0), (*n, 0))
    facade(W, w, h, holes, M[mat], g, base=zoc)
    facade(W, w, zoc, [q for q in holes if q['v0'] < zoc - .01], M['zoc'], g, plain=True)
    if top:
        wslab(W, (-.04, w + .04), (h - .02, h + .14), (-.30, .09), M['chianca'], .03, under=True)
        W.quad((0, w), (h - .55, h - .47), .012, M['chianca'], g)
    return W


def portico(M, g, W, u0, u1, v, h, holes=(), jamb=0.0, mat='calce'):
    """通りの口の上のはり。片側の柱は作らない（カメラの側に、うすい柱が立つのをさける）。jamb は、口のふちの u"""
    B = Wall(W.p(u0, 0), (W.n[0], W.n[1], 0))
    facade(B, u1 - u0, h, list(holes), M[mat], g, base=v)
    wslab(B, (-.04, u1 - u0 + .04), (h - .02, h + .14), (-.30, .09), M['chianca'], .03, under=True)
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
def lampione(M, g, x, y, h=3.5, lit=False, z=0.0, collide=True):
    """海岸通りの、鉄の街灯。太い根もとと、大きな丸い灯り"""
    lathe([(.24, 0), (.24, .10), (.17, .16), (.15, .55), (.19, .60), (.19, .66), (.085, .78), (.060, h - .62), (.11, h - .56), (.05, h - .48), (.12, h - .40), (.13, h - .36)], (x, y, z), M['iron'], g, 10)
    lathe([(.10, h - .37), (.20, h - .26), (.235, h - .12), (.20, h + .04), (.10, h + .13)], (x, y, z), M['glow' if lit else 'ivory'], g, 12)
    lathe([(.13, h + .10), (.10, h + .17), (.03, h + .22), (.035, h + .28), (0, h + .32)], (x, y, z), M['iron'], g, 8)
    if collide:
        rome.ccyl((x, y), .26)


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


def pesce(M, L, T, x, y, z, s=.17, a=0.0, mat='argento'):
    """魚1ぴき。平たい木の葉の形と、しっぽ"""
    K = T @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(a, 4, 'Z')
    P = [(-s, 0, .012), (-s * .35, -s * .30, .018), (s * .45, -s * .22, .018), (s * .95, 0, .016), (s * .45, s * .22, .018), (-s * .35, s * .30, .018), (0, 0, .050)]
    L.add([K @ Vector(p) for p in P], [(i, (i + 1) % 6, 6) for i in range(6)], M[mat])
    L.add([K @ Vector(p) for p in ((-s * .85, 0, .02), (-s * 1.35, -s * .30, .02), (-s * 1.2, 0, .02), (-s * 1.35, s * .30, .02))], [(0, 2, 1), (0, 3, 2)], M[mat])


def polpo(M, g, x, y, z, s=.16, mat='polpo'):
    """タコ。まるい頭と、くるりと巻いた8本の足"""
    sphere((x, y + s * .25, z + s * .75), s * .72, M[mat], g, 10, 7, (1, .95, 1.1))
    for i in range(8):
        a = 2 * math.pi * (i + .5) / 8
        P = [(x + math.cos(a + k * .22) * s * q, y + math.sin(a + k * .22) * s * q, z + zz * s) for k, (q, zz) in enumerate(((.45, .35), (1.0, .14), (1.5, .10), (1.8, .22), (1.62, .40)))]
        tube(P, s * .17, M[mat], g, 5, taper=(1.2, .35))
    for k in (-1, 1):
        sphere((x + k * s * .26, y - s * .36, z + s * .86), s * .12, M['white'], g, 6, 4)
        sphere((x + k * s * .26, y - s * .46, z + s * .86), s * .06, M['black'], g, 5, 3)


def rete(M, g, x, y, r=.55, h=.34, seed=0, mat='rete', collide=True):
    """つみ上げた網の山と、浮き"""
    q = np.random.default_rng(seed)
    n = 14
    v, f = [(x, y, h)], []
    for j, (k, z) in enumerate(((.45, .86), (.80, .48), (1.0, .0))):
        for i in range(n):
            a = 2 * math.pi * i / n
            e = 1 + .16 * math.sin(3 * a + seed) + q.normal(0, .05)
            v.append((x + math.cos(a) * r * k * e, y + math.sin(a) * r * k * e * .8, h * z * (1 + q.normal(0, .10))))
    f += [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
    f += [(1 + j * n + i, 1 + (j + 1) * n + i, 1 + (j + 1) * n + (i + 1) % n, 1 + j * n + (i + 1) % n) for j in range(2) for i in range(n)]
    bl.sharp(mesh('rete', v, f, M[mat], g, smooth=True), 50)
    for i in range(6):
        a = q.uniform(math.pi, 2 * math.pi)
        k = q.uniform(.45, .9)
        sphere((x + math.cos(a) * r * k, y + math.sin(a) * r * k * .8, h * (1.05 - .72 * k)), .055, M['rosso' if i % 3 else 'white'], g, 6, 4, (1.3, 1, 1))
    if collide:
        rome.ccyl((x, y), r * .85)


def bitta(M, g, x, y):
    """もやい綱をかける、鉄の杭"""
    lathe([(.16, 0), (.16, .05), (.10, .10), (.085, .30), (.15, .38), (.16, .44), (.10, .48), (0, .49)], (x, y, 0), M['iron'], g, 10)
    rome.ccyl((x, y), .18)


def tavolo_botte(M, g, x, y, seats=('stool', 'stool')):
    """たるの上に板をのせた、チェスの卓。寸法は kit.chess_table と同じ（天板 .578、席は南北 1.06m）"""
    kit.chess_table(x, y, M, g, top='plank', legs='iron', seats=seats)
    lathe([(.25, 0), (.29, .13), (.31, .26), (.29, .39), (.25, .50)], (x, y, 0), M['wood'], g, 14)
    for z in (.08, .20, .32, .44):
        q = .31 - abs(z - .26) * .20
        lathe([(q + .008, z - .02), (q + .008, z + .02)], (x, y, 0), M['iron'], g, 14)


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


def balaustra(M, g, x0, x1, y, h=.62, posts=True):
    """海岸通りの、白い石の手すり。厚い笠石と、低い柱"""
    n = max(1, round((x1 - x0) / 2.6))
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        box((a, y - .14, -.5), (b, y + .14, h), M['calce'], g, skip='-z +z')
        slab((a, y - .22, h), (b, y + .22, h + .13), M['chianca'], .035, under=True)
        L = Lump()
        for k in range(3):                                   # くぼみの影
            c = a + (b - a) * (k + .5) / 3
            q = (b - a) * .115
            L.quad([(c - q, y - .143, .14), (c + q, y - .143, .14), (c + q, y - .143, h - .12), (c - q, y - .143, h - .12)], M['zoc'])
        L.done('riquadro')
    if posts:
        for i in range(n + 1):
            a = x0 + (x1 - x0) * i / n
            slab((a - .22, y - .26, 0), (a + .22, y + .26, h + .22), M['chianca'], .05)
    rome.cbox((x0 - .2, y - .26), (x1 + .2, y + .4))
