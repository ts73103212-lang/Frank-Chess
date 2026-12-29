"""造形の確認用: 陰つきの粘土の絵を、何方向かまとめて描く。"""
import numpy as np
from numba import njit, prange
from PIL import Image


@njit(cache=True)
def _fill(P, T, A, W, H, z, out):
    for t in range(T.shape[0]):
        a, b, c = T[t]
        if P[a, 2] <= 0.01 or P[b, 2] <= 0.01 or P[c, 2] <= 0.01:
            continue
        x0, y0, x1, y1, x2, y2 = P[a, 0], P[a, 1], P[b, 0], P[b, 1], P[c, 0], P[c, 1]
        det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(det) < 1e-9:
            continue
        ix0, ix1 = max(0, int(min(x0, x1, x2))), min(W - 1, int(max(x0, x1, x2)) + 1)
        iy0, iy1 = max(0, int(min(y0, y1, y2))), min(H - 1, int(max(y0, y1, y2)) + 1)
        for y in range(iy0, iy1 + 1):
            for x in range(ix0, ix1 + 1):
                l0 = ((y1 - y2) * (x + .5 - x2) + (x2 - x1) * (y + .5 - y2)) / det
                l1 = ((y2 - y0) * (x + .5 - x2) + (x0 - x2) * (y + .5 - y2)) / det
                l2 = 1 - l0 - l1
                if l0 < -1e-4 or l1 < -1e-4 or l2 < -1e-4:
                    continue
                d = 1.0 / (l0 / P[a, 2] + l1 / P[b, 2] + l2 / P[c, 2])
                if d < z[y, x]:
                    z[y, x] = d
                    for k in range(A.shape[1]):
                        out[y, x, k] = (A[a, k] * l0 / P[a, 2] + A[b, k] * l1 / P[b, 2] + A[c, k] * l2 / P[c, 2]) * d


VIEWS = {'front': (0, 4), 'q': (-35, 8), 'q2': (35, 8), 'side': (-90, 4), 'side2': (90, 4), 'back': (180, 10), 'bq': (148, 14), 'top': (0, 80), 'ref': (-33, 3), 'low': (-25, -14), 'under': (0, -70)}


def shot(meshes, view, W=520, H=640, target=(0, 0.6, 0), dist=3.6, fov=22, bg=(0.66, 0.73, 0.79), ss=2):
    """meshes: [(v, f, n, color(N,3) か (3,))]"""
    yaw, pitch = np.radians(VIEWS[view] if isinstance(view, str) else view)
    W2, H2 = W * ss, H * ss
    d = np.array([np.sin(yaw) * np.cos(pitch), np.sin(pitch), np.cos(yaw) * np.cos(pitch)])
    eye = np.asarray(target, float) + d * dist
    zc = d
    xc = np.cross((0, 1, 0), zc); xc /= np.linalg.norm(xc)
    yc = np.cross(zc, xc)
    fl = H2 / 2 / np.tan(np.radians(fov) / 2)
    z = np.full((H2, W2), 1e9)
    G = np.zeros((H2, W2, 7))
    for v, f, n, c in meshes:
        q = np.asarray(v, float) - eye
        w = -(q @ zc)
        P = np.stack([W2 / 2 + (q @ xc) / w * fl, H2 / 2 - (q @ yc) / w * fl, w], 1)
        c = np.broadcast_to(np.asarray(c, float), (len(v), 3))
        A = np.concatenate([n, c, np.ones((len(v), 1))], 1)
        _fill(P, np.asarray(f, np.int64), A.astype(float), W2, H2, z, G)
    n = G[..., :3] / np.maximum(np.linalg.norm(G[..., :3], axis=-1, keepdims=True), 1e-6)
    L = (-0.45 * xc + 0.75 * yc + 0.55 * zc); L /= np.linalg.norm(L)
    df = np.clip((n @ L + 0.35) / 1.35, 0, 1)
    sky = 0.5 + 0.5 * n[..., 1]
    rim = np.clip(1 - np.abs(n @ zc), 0, 1) ** 3
    col = G[..., 3:6] * (0.30 + 0.24 * sky + 0.62 * df)[..., None] + 0.16 * rim[..., None]
    img = np.where(G[..., 6:7] > 0, col, np.asarray(bg))
    img = np.clip(img, 0, 1).reshape(H, ss, W, ss, 3).mean((1, 3))
    return (img * 255 + 0.5).astype(np.uint8)


def sheet(rows, path):
    Image.fromarray(np.concatenate([np.concatenate(r, 1) for r in rows], 0)).save(path)


def vnormals(v, f):
    n = np.zeros_like(v)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for i in range(3):
        np.add.at(n, f[:, i], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
