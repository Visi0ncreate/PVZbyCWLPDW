"""Wspólne narzędzia: części siatki, poza (fartuch A → szkielet gry), rekwizyty dopasowane promieniami, tekstury, AO."""
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
from scipy.spatial import cKDTree
import trimesh
import mh

TAU = np.pi * 2
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))


# ---------------------------------------------------------------- części siatki
class Part:
    """v: wierzchołki [dm, układ MakeHuman], t: trójkąty, uv: na wierzchołek (piksele atlasu 0..1), w: wagi kości MH, skin: odcień skóry gracza"""
    def __init__(self, name, v, t, uv, w, skin=0, keep=1.0, pbr=(0.85, 0), sharp=False):
        self.name, self.v, self.t, self.uv, self.w, self.skin, self.keep, self.pbr, self.sharp = name, v, t, uv, w, skin, keep, pbr, sharp


def rect_uv(uv, crop, rect, size=2048):
    """UV źródłowe (v w górę) wycinka crop=(u0,v0,u1,v1; v od góry) → prostokąt atlasu [px]."""
    u, v = uv[:, 0], 1 - uv[:, 1]
    x, y, w, h = rect
    return np.stack([(x + (u - crop[0]) / (crop[2] - crop[0]) * w) / size, (y + (v - crop[1]) / (crop[3] - crop[1]) * h) / size], 1)


def unweld(v, t, u, uv, w):
    key = t.reshape(-1).astype(np.int64) * 1000003 + u.reshape(-1); k, inv = np.unique(key, return_inverse=True)
    vi, ui = k // 1000003, k % 1000003
    return v[vi], inv.reshape(-1, 3), uv[ui], w[vi]


def proxy_part(name, P, body, crop, rect, move=None, faces=None, **k):
    v = P.fit(body)
    if move is not None: v = move(v)
    f, fu = P.f, P.fu
    if faces is not None: m = faces(v[f].mean(1), f); f, fu = f[m], fu[m]
    t, u = mh.tris(f, fu)
    return Part(name, *(lambda a: (a[0], a[1], rect_uv(a[2], crop, rect), a[3]))(unweld(v, t, u, P.uv, P.weights())), **k)


def normals(v, t):
    # wspólne normalne na szwach UV: sumowane po pozycji
    a = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); _, inv = np.unique(np.round(v, 4), axis=0, return_inverse=True); inv = inv.reshape(-1)
    n = np.zeros((inv.max() + 1, 3))
    for i in range(3): np.add.at(n, inv[t[:, i]], a)
    return unit(n)[inv]


def laplace(v, t, it=5, k=0.5, fix=None):
    _, inv = np.unique(np.round(v, 4), axis=0, return_inverse=True); inv = inv.reshape(-1); n = inv.max() + 1
    q = np.zeros((n, 3)); q[inv] = v; e = np.unique(np.sort(np.concatenate([inv[t[:, [0, 1]]], inv[t[:, [1, 2]]], inv[t[:, [2, 0]]]]), 1), axis=0)
    deg = np.zeros(n); np.add.at(deg, e[:, 0], 1); np.add.at(deg, e[:, 1], 1)
    lock = np.zeros(n, bool)
    if fix is not None: lock[inv[fix]] = True
    for _ in range(it):
        s = np.zeros((n, 3)); np.add.at(s, e[:, 0], q[e[:, 1]]); np.add.at(s, e[:, 1], q[e[:, 0]])
        d = (s / np.maximum(deg, 1)[:, None] - q) * k; d[lock] = 0; q = q + d
    return q[inv]


# ---------------------------------------------------------------- rekwizyty
def grid(P, uv, wrap=False):
    """P: (nv, nu, 3) → siatka z UV (nv, nu, 2)"""
    nv, nu = P.shape[:2]; i = np.arange(nv * nu).reshape(nv, nu)
    a, b, c, d = i[:-1, :-1], i[:-1, 1:], i[1:, :-1], i[1:, 1:]
    t = np.concatenate([np.stack([a, c, b], -1).reshape(-1, 3), np.stack([b, c, d], -1).reshape(-1, 3)])
    return P.reshape(-1, 3), t, uv.reshape(-1, 2)


def rbox(w, h, d, r=0.06):
    """Pudełko ze ściętymi krawędziami, środek w 0, UV: rzut na największą ścianę (0..1)."""
    s = np.array([w, h, d]) / 2; r = min(r, *(s * 0.6)); pts = []
    for ax in range(3):
        for sg in (-1, 1):
            o = [(ax + 1) % 3, (ax + 2) % 3]
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                q = np.zeros(3); q[ax] = sg * s[ax]; q[o[0]] = a * (s[o[0]] - r); q[o[1]] = b * (s[o[1]] - r); pts.append(q)
    v = np.array(pts); hull = trimesh.convex.convex_hull(v); v, t = np.array(hull.vertices), np.array(hull.faces)
    n = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); flat = v[t].reshape(-1, 3); ax = np.repeat(np.abs(n).argmax(1), 3)
    uv = np.stack([np.where(ax == 0, flat[:, 2] / d, flat[:, 0] / w) + 0.5, np.where(ax == 1, 0.5 - flat[:, 2] / d, 0.5 - flat[:, 1] / h)], 1)
    return flat, np.arange(len(flat)).reshape(-1, 3), np.clip(uv, 0.02, 0.98)


def tube(path, r, seg=6, uv=(0.5, 0.5)):
    path = np.asarray(path, float); r = np.broadcast_to(r, len(path)); d = unit(np.gradient(path, axis=0)); up = np.where(np.abs(d[:, [1]]) > 0.9, [[0, 0, 1.0]], [[0, 1.0, 0]])
    x = unit(np.cross(d, up)); y = np.cross(d, x); a = np.linspace(0, TAU, seg + 1)
    P = path[:, None] + (np.cos(a)[None, :, None] * x[:, None] + np.sin(a)[None, :, None] * y[:, None]) * r[:, None, None]
    return grid(P, np.stack(np.meshgrid(np.linspace(0, 1, seg + 1), np.linspace(0, 1, len(path))), -1))


def place(g, pos, out, up=(0, 1, 0), rect=None, tilt=0.0):
    """Bryła (przód +Z) ustawiona w pos, przodem w kierunku out; UV 0..1 → prostokąt atlasu."""
    v, t, uv = g; z = unit(np.asarray(out, float)); u = np.asarray(up, float); x = unit(np.cross(u, z)); y = np.cross(z, x)
    if tilt: x, y = x * np.cos(tilt) + y * np.sin(tilt), y * np.cos(tilt) - x * np.sin(tilt)
    return v @ np.stack([x, y, z]) + np.asarray(pos), t, to_rect(uv, rect)


def to_rect(uv, r, size=2048): return np.stack([(r[0] + uv[:, 0] * r[2]) / size, (r[1] + uv[:, 1] * r[3]) / size], 1)


def bone_w(n, name):
    w = np.zeros((n, len(mh.BONES))); w[:, mh.BONES.index(name)] = 1; return w


class Caster:
    def __init__(self, parts): 
        self.m = trimesh.util.concatenate([trimesh.Trimesh(p.v, p.t, process=False) for p in parts]); self.w = np.concatenate([p.w for p in parts]); self.tree = cKDTree(self.m.vertices)

    def hit(self, o, d):
        o, d = np.broadcast_arrays(np.asarray(o, float), np.asarray(d, float)); sh = o.shape; o, d = o.reshape(-1, 3), unit(d.reshape(-1, 3))
        loc, ray, _ = self.m.ray.intersects_location(o, d, multiple_hits=False); r = np.full(o.shape, np.nan); r[ray] = loc; return r.reshape(sh)

    def weights(self, v, k=8, only=None):
        d, i = self.tree.query(v, k=k); q = 1 / (d + 0.05); w = (self.w[i] * q[..., None]).sum(1)
        if only is not None: m = np.array([any(b.startswith(o) for o in only) for b in mh.BONES]); w = w * m + 1e-9 * m
        return w / w.sum(1, keepdims=True)


def fill(a):
    """uzupełnia NaN najbliższą wartością"""
    m = np.isnan(a); i = nd.distance_transform_edt(m, return_distances=False, return_indices=True); return a[tuple(i)]


# ---------------------------------------------------------------- tekstury
def load(name, size=None):
    im = Image.open(f'{mh.DATA}/textures/{name}').convert('RGBA')
    if size: im = im.resize(size, Image.LANCZOS)
    return np.asarray(im).astype(np.float32) / 255


def mask_of(uv, fu, n):
    im = Image.new('L', (n, n)); d = ImageDraw.Draw(im)
    for q in fu: d.polygon([(uv[i, 0] * n, (1 - uv[i, 1]) * n) for i in q], fill=255, outline=255)
    return np.asarray(im) > 0


def bleed(img, mask):
    """kolor wysp rozlany na tło – bez ciemnych szwów przy mipmapach"""
    i = nd.distance_transform_edt(~mask, return_distances=False, return_indices=True); return img[tuple(i)]


def relief(nrm, mask, sigma=14):
    """z mapy normalnych: wysokość (Poisson, FFT) → cieniowanie fałd (jasne grzbiety, ciemne doliny)"""
    gx, gy = (0.5 - nrm[..., 0]) * 2 * mask, (nrm[..., 1] - 0.5) * 2 * mask; n = len(gx); f = np.fft.fftfreq(n) * TAU
    fx, fy = np.meshgrid(f, f); den = fx ** 2 + fy ** 2; den[0, 0] = 1
    h = np.real(np.fft.ifft2((-1j * fx * np.fft.fft2(gx) - 1j * fy * np.fft.fft2(gy)) / den)); m = nd.gaussian_filter(mask.astype(np.float32), sigma) + 1e-3
    d = h - nd.gaussian_filter(h * mask, sigma) / m; return np.clip(d / (np.std(d[mask]) * 2.5 + 1e-6), -1, 1) * mask


def noise(shape, scale, seed=0):
    r = np.random.default_rng(seed).standard_normal([max(2, int(s / scale) + 2) for s in shape]).astype(np.float32)
    z = nd.zoom(r, [s / (q - 1) for s, q in zip(shape, r.shape)], order=3)[:shape[0], :shape[1]]; return z / z.std()


def weave(shape, seed=1, p=4):
    y, x = np.mgrid[:shape[0], :shape[1]]; return (((x // (p // 2)) + (y // (p // 2))) % 2 - 0.5) * 0.6 + noise(shape, 1.5, seed) * 0.35


rgb = lambda h: np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], np.float32) / 255


def cloth(color, shape, shade=0, amp=0.28, grain=0.05, blot=0.05, seed=3):
    k = 1 + amp * shade + grain * weave(shape, seed) + blot * noise(shape, 90, seed + 1)
    return np.clip(rgb(color) * k[..., None], 0, 1)


def font(size, bold=True):
    return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', size)


def warp_card(dst, src, tri_dst, tri_src):
    """wkleja trójkąty tekstury src (RGBA) w dst (RGB) – np. brwi na skórę twarzy; współrzędne w pikselach"""
    H, Wd = dst.shape[:2]; h, w = src.shape[:2]
    for A, B in zip(tri_dst, tri_src):
        x0, y0 = np.floor(A.min(0)).astype(int); x1, y1 = np.ceil(A.max(0)).astype(int)
        if x1 - x0 > 200 or y1 - y0 > 200 or x0 < 0 or y0 < 0 or x1 >= Wd or y1 >= H: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); M = np.array([[A[0, 0], A[1, 0], A[2, 0]], [A[0, 1], A[1, 1], A[2, 1]], [1, 1, 1]])
        if abs(np.linalg.det(M)) < 1e-6: continue
        b = np.linalg.solve(M, np.stack([X.ravel() + 0.5, Y.ravel() + 0.5, np.ones(X.size)])); ok = (b > -1e-3).all(0)
        p = (B.T @ b)[:, ok]; s = np.stack([nd.map_coordinates(src[..., c], [p[1], p[0]], order=1, mode='nearest') for c in range(4)], 1)
        yy, xx = Y.ravel()[ok], X.ravel()[ok]; dst[yy, xx] = dst[yy, xx] * (1 - s[:, 3:]) + s[:, :3] * s[:, 3:]


def nrm_from_height(h, k=2.0):
    gy, gx = np.gradient(h); n = unit(np.stack([-gx * k, gy * k, np.ones_like(h)], -1)); return n * 0.5 + 0.5


# ---------------------------------------------------------------- poza: A-pose MakeHuman → pozycja spoczynkowa szkieletu gry
def align(a, b):
    a, b = unit(a), unit(b); v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)


def rot(ax, a):
    x, y, z = unit(ax); K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


class Pose:
    """Dla każdej kości MH macierz 3×4 (w dm, bez skali), arm = kierunek ramienia w dół, curl = zgięcie palców."""
    def __init__(self, p, arm=(0.13, -0.99, 0), fore=(0.12, -0.98, 0.1), curl=(0.55, 0.75, 0.45), leg_x=1.0, palm=0.25, legs=True):
        J = lambda b, e='head': mh.joint(p, b, e); self.M = {}; self.J = {}
        I = np.concatenate([np.eye(3), np.zeros((3, 1))], 1)
        for b in mh.BONES: self.M[b] = I
        about = lambda R, c, to: np.concatenate([R, (np.asarray(to) - R @ c)[:, None]], 1)
        mul = lambda A, B: np.concatenate([A[:, :3] @ B[:, :3], (A[:, :3] @ B[:, 3] + A[:, 3])[:, None]], 1)
        for s, q in ((1, 'L'), (-1, 'R')):
            S, E, Wr = J(f'upperarm01.{q}'), J(f'lowerarm01.{q}'), J(f'wrist.{q}'); da, df = unit(np.array([s * arm[0], *arm[1:]])), unit(np.array([s * fore[0], *fore[1:]]))
            Ru = align(E - S, da); S1 = S.copy(); E1 = S1 + da * np.linalg.norm(E - S); Rl = align(Ru @ (Wr - E), df) @ Ru; W1 = E1 + df * np.linalg.norm(Wr - E)
            # skręt dłoni: wnętrze do uda
            a, b, m = J(f'finger2-1.{q}'), J(f'finger5-1.{q}'), J(f'finger3-1.{q}'); pn = unit(np.cross(a - Wr, b - Wr)); tip = J(f'finger1-3.{q}', 'tail')
            if pn @ (tip - (a + b) / 2) < 0: pn = -pn  # w stronę kciuka = wnętrze dłoni
            n1 = Rl @ pn; n1 -= df * (n1 @ df); want = np.array([-s, 0, -palm]); want = want - df * (want @ df); ang = np.arctan2(np.cross(unit(n1), unit(want)) @ df, unit(n1) @ unit(want))
            Rh = rot(df, ang) @ Rl
            for i, bn in enumerate(('upperarm01', 'upperarm02')): self.M[f'{bn}.{q}'] = about(Ru, S, S1)
            for bn, k in (('lowerarm01', 0.35), ('lowerarm02', 0.75)): self.M[f'{bn}.{q}'] = about(rot(df, ang * k) @ Rl, E, E1)
            H = about(Rh, Wr, W1); self.M[f'wrist.{q}'] = H
            for k in range(1, 5): self.M[f'metacarpal{k}.{q}'] = H
            for f in range(1, 6):
                A = H; ax = unit(np.cross(pn, J(f'finger{f}-2.{q}') - J(f'finger{f}-1.{q}'))) * -1
                for k in range(1, 4):
                    c = J(f'finger{f}-{k}.{q}'); ang2 = curl[k - 1] * (0.35 if f == 1 else 1 + 0.08 * (f - 3))
                    R = rot(ax, -ang2)
                    if k == 1 and f != 1 and (R @ (J(f'finger{f}-3.{q}', 'tail') - c)) @ pn < (J(f'finger{f}-3.{q}', 'tail') - c) @ pn: ax = -ax; R = rot(ax, -ang2)
                    A = mul(A, about(R, c, c)); self.M[f'finger{f}-{k}.{q}'] = A
            self.J.update({f'UpperArm_{q}': S1, f'LowerArm_{q}': E1, f'Hand_{q}': W1})
            Hp, K, An = J(f'upperleg01.{q}'), J(f'lowerleg01.{q}'), J(f'foot.{q}')
            if legs:
                H1 = np.array([s * leg_x, Hp[1], 0]); down = np.array([0, -1.0, 0]); K1 = H1 + down * np.linalg.norm(K - Hp); A1 = K1 + down * np.linalg.norm(An - K)
                R1 = align(K - Hp, down); R2 = align(An - K, down); toe = J(f'toe2-1.{q}') - An; yaw = np.arctan2(toe[0], toe[2]); Rf = rot((0, 1, 0), -yaw + s * 0.12)
            else: H1, K1, A1, R1, R2, Rf = Hp, K, An, np.eye(3), np.eye(3), np.eye(3)
            for bn in ('upperleg01', 'upperleg02'): self.M[f'{bn}.{q}'] = about(R1, Hp, H1)
            for bn in ('lowerleg01', 'lowerleg02'): self.M[f'{bn}.{q}'] = about(R2, K, K1)
            for bn in mh.BONES:
                if bn == f'foot.{q}' or (bn.startswith('toe') and bn.endswith(q)): self.M[bn] = about(Rf, An, A1)
            self.J.update({f'UpperLeg_{q}': H1, f'LowerLeg_{q}': K1, f'Foot_{q}': A1})
        self.A = np.stack([self.M[b] for b in mh.BONES])

    def __call__(self, v, w):
        A = np.einsum('nb,bij->nij', w, self.A); return np.einsum('nij,nj->ni', A[:, :, :3], v) + A[:, :, 3]


# kości MH → kości szkieletu gry
def rig_map(b):
    q = '_' + b[-1] if b[-2:] in ('.L', '.R') else ''; k = b[:-2] if q else b
    if k in ('root', 'spine05', 'spine04', 'pelvis'): return {'Hips': 1}
    if k in ('spine03', 'spine02'): return {'Spine': 1}
    if k in ('spine01', 'clavicle', 'breast'): return {'Chest': 1}
    if k == 'shoulder01': return {'Chest': 0.55, 'UpperArm' + q: 0.45}
    if k.startswith('neck'): return {'Neck': 1}
    if k.startswith('upperarm'): return {'UpperArm' + q: 1}
    if k.startswith('lowerarm'): return {'LowerArm' + q: 1}
    if k == 'wrist' or k.startswith(('metacarpal', 'finger')): return {'Hand' + q: 1}
    if k.startswith('upperleg'): return {'UpperLeg' + q: 1}
    if k.startswith('lowerleg'): return {'LowerLeg' + q: 1}
    if k == 'foot' or k.startswith('toe'): return {'Foot' + q: 1}
    return {'Head': 1}


def ambient(parts, n=96, dist=6.0, power=1.0):
    """zaciemnienie w zagłębieniach (AO) na wierzchołkach, liczone w pozie A"""
    m = trimesh.util.concatenate([trimesh.Trimesh(p.v, p.t, process=False) for p in parts]); i = np.arange(n) + 0.5; ph = np.arccos(1 - 2 * i / n); th = np.pi * (1 + 5 ** 0.5) * i
    D = np.stack([np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)], 1); out = []
    for p in parts:
        nr = normals(p.v, p.t); o = p.v + nr * 0.05; acc = np.zeros(len(o)); tot = np.zeros(len(o))
        for d in D:
            c = nr @ d; k = c > 0.05; ii = np.flatnonzero(k)
            if not len(ii): continue
            wt = c[ii] * (0.75 + 0.25 * d[1]); hit = m.ray.intersects_any(o[ii], np.broadcast_to(d, (len(ii), 3))); acc[ii] += wt * ~hit; tot[ii] += wt
        out.append(np.clip(acc / np.maximum(tot, 1e-6), 0, 1) ** power)
    return out
