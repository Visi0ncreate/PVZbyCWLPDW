"""Realistyczne modele policjanta, złodzieja i Artura (v41). Patrz README.md w tym folderze.
   MH_DATA=<ara3d-data>/assets python3 build.py police|thief|artur <folder roboczy>"""
import sys, os, json
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
import mh, kit
from kit import *
from grip import grips

N = 2048
# rozkład atlasu 2048×2048 [x, y, szer., wys.]
OUT, HEAD, HANDS, SHOE, EYE, GEAR = (0, 0, 1280, 1280), (1280, 0, 560, 1044), (0, 1280, 560, 280), (560, 1280, 512, 512), (1072, 1280, 208, 208), (1280, 1044, 768, 1004)
FULL, C_HEAD, C_HANDS = (0, 0, 1, 1), (0.626, 0.165, 1.0, 0.868), (0.355, 0.79, 0.775, 1.0)
G = lambda x, y, w, h: (GEAR[0] + x, GEAR[1] + y, w, h)
SPARE = (1850, 0, 190, 1040)  # pas na drobiazgi


class Atlas:
    def __init__(self):
        self.c = np.full((N, N, 4), 0.5, np.float32); self.c[..., 3] = 1; self.n = np.zeros((N, N, 3), np.float32); self.n[:] = (0.5, 0.5, 1)
        self.r = np.full((N, N), 0.85, np.float32); self.m = np.zeros((N, N), np.float32)

    def put(self, rect, img=None, nrm=None, rough=None, metal=None):
        x, y, w, h = [int(q) for q in rect]; s = (slice(y, y + h), slice(x, x + w))
        fit = lambda a: np.stack([np.asarray(Image.fromarray(a[..., k].astype(np.float32)).resize((w, h), Image.LANCZOS if a.shape[1] > w else Image.BICUBIC)) for k in range(a.shape[2])], -1)
        if img is not None: a = np.clip(fit(img), 0, 1); self.c[s][..., :a.shape[2]] = a
        if nrm is not None: self.n[s] = unit(fit(nrm) * 2 - 1) * 0.5 + 0.5
        if rough is not None: self.r[s] = rough
        if metal is not None: self.m[s] = metal

    def save(self, d):
        q = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
        q(self.c).save(f'{d}/color.png'); q(self.n).resize((1024, 1024), Image.LANCZOS).save(f'{d}/normal.png')
        q(np.stack([np.ones((N, N)), self.r, self.m], -1)).resize((512, 512), Image.BOX).save(f'{d}/orm.png')


# ---------------------------------------------------------------- wspólne części ciała
def body_part(name, p, region, crop, rect, move=None, **k):
    f, fu = mh.FACES, mh.FUV; m = region(p[f].mean(1), mh.UV[fu].mean(1)); t, u = mh.tris(f[m], fu[m]); v = p if move is None else move(p)
    a = unweld(v, t, u, mh.UV, mh.W); return Part(name, a[0], a[1], rect_uv(a[2], crop, rect), a[3], skin=1, **k)


in_crop = lambda uv, c: (uv[:, 0] > c[0]) & (uv[:, 0] < c[2]) & (1 - uv[:, 1] > c[1]) & (1 - uv[:, 1] < c[3])


def head_skin(p, skin, brow, tint=(1, 1, 1), brow_color=0x2a1c12, beard=None, size=2048):
    """twarz: skóra + brwi wtopione w teksturę + zarost"""
    im = load(skin)[..., :3] * np.array(tint, np.float32); im = np.asarray(Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8)).resize((size, size), Image.LANCZOS)).astype(np.float32) / 255
    P = mh.Proxy(f'eyebrows_{brow}'); v = P.fit(p); hv = np.unique(mh.FACES[in_crop(mh.UV[mh.FUV].mean(1), C_HEAD)]); tree = cKDTree(p[hv]); vt2uv = {}
    for a, b in zip(mh.FACES.ravel(), mh.FUV.ravel()): vt2uv[a] = b
    _, i = tree.query(v, k=4); d, _ = tree.query(v, k=4); q = 1 / (d + 1e-3) ** 2; q /= q.sum(1, keepdims=True)
    huv = mh.UV[[[vt2uv[hv[j]] for j in r] for r in i]]; dst = (huv * q[..., None]).sum(1); t, u = mh.tris(P.f, P.fu); src = load(f'eyebrows_{brow}.png'); src[..., :3] = src[..., :3] * 0.3 + rgb(brow_color) * 0.7
    h = src.shape[0]; warp_card(im, src, (np.stack([dst[:, 0], 1 - dst[:, 1]], 1) * size)[t], (np.stack([P.uv[:, 0], 1 - P.uv[:, 1]], 1) * h)[u])
    if beard: beard(im, p, vt2uv)
    return im


def uv_field(p, size):
    """pozycja 3D każdego piksela tekstury głowy (do malowania zarostu)"""
    f, fu = mh.FACES, mh.FUV; m = in_crop(mh.UV[fu].mean(1), C_HEAD); t, u = mh.tris(f[m], fu[m]); out = np.full((size, size, 3), np.nan, np.float32)
    A = np.stack([mh.UV[:, 0], 1 - mh.UV[:, 1]], 1)[u] * size; B = p[t]
    for a, b in zip(A, B):
        x0, y0 = np.floor(a.min(0)).astype(int); x1, y1 = np.ceil(a.max(0)).astype(int); X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); M = np.stack([a[:, 0], a[:, 1], np.ones(3)])
        if abs(np.linalg.det(M)) < 1e-9: continue
        w = np.linalg.solve(M, np.stack([X.ravel() + .5, Y.ravel() + .5, np.ones(X.size)])); ok = (w > -0.02).all(0); out[np.clip(Y.ravel()[ok], 0, size - 1), np.clip(X.ravel()[ok], 0, size - 1)] = (b.T @ w[:, ok]).T
    return out


def eyes(p, tex):
    P = mh.Proxy('eyes_low-poly'); return proxy_part('eyes', P, p, FULL, EYE, pbr=(0.12, 0)), load(tex, (512, 512))


def outfit_tex(A, name, paint, shade_amp=1.0, nk=1.0):
    P = mh.Proxy(name); n = 2048; mk = mask_of(P.uv, P.fu, n); src = load(f'{name}.jpg', (n, n))[..., :3]; nr = load(f'{name}_normal.jpg', (n, n))[..., :3]; nr = np.where(mk[..., None], nr, (0.5, 0.5, 1.0)).astype(np.float32)
    # która wyspa to spodnie: środek ściany w UV → wysokość w 3D
    v = P.fit(mh.shape(mh.macro())); im = Image.new('L', (n, n)); d = ImageDraw.Draw(im)
    import scipy.sparse.csgraph as cs, scipy.sparse as sp
    t, _ = mh.tris(P.f, P.fu); e = np.concatenate([t[:, :2], t[:, 1:]]); _, lab = cs.connected_components(sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v),) * 2)); low = {l for l in set(lab) if v[lab == l][:, 1].min() < -5}
    for f, u in zip(P.f, P.fu):
        if lab[f[0]] in low: d.polygon([(P.uv[i, 0] * n, (1 - P.uv[i, 1]) * n) for i in u], fill=255, outline=255)
    pants = (np.asarray(im) > 0) & mk; sh = np.clip(relief(nr, mk) * shade_amp, -1, 1)
    c = paint(src, sh, pants, (n, n)); c = bleed(c, mk); nr = bleed(nr, mk); nr = unit((nr * 2 - 1) * np.array([nk, nk, 1])) * 0.5 + 0.5
    A.put(OUT, c, nr); return P, low, lab


def shoes(A, p, name, tex, paint, keep=0.35, nrm=None):
    P = mh.Proxy(name); mk = mask_of(P.uv, P.fu, 1024); c = paint(load(tex, (1024, 1024))[..., :3]); A.put(SHOE, bleed(c, mk), load(nrm, (1024, 1024))[..., :3] if nrm else None, rough=0.5)
    return P, proxy_part('shoes', P, p, FULL, SHOE, pbr=(0.5, 0), keep=keep)


def ring(cast, y, n=40, out=0.06, ang=None):
    """punkty obwodu tułowia na wysokości y (promienie z zewnątrz)"""
    a = np.linspace(0, TAU, n + 1) if ang is None else ang; d = np.stack([np.cos(a), 0 * a, np.sin(a)], 1); o = d * 2.9 + np.array([0, y, 0.15]); h = cast.hit(o, -d); r = np.linalg.norm(h - o, axis=1); r = 2.9 - fill(r)
    return np.array([0, y, 0.15]) + d * (r + out)[:, None], d


def strap(cast, y0, y1, out, rect, ang=None, n=44, thick=0.05, rows=2, sm=1.2):
    """pas wokół tułowia (zamknięty albo od kąta do kąta), z grubością na krawędziach"""
    ys = np.linspace(y0, y1, rows + 1); R = [ring(cast, y, n, out, ang) for y in ys]; P = np.stack([r[0] for r in R]); d = R[0][1]; rad = np.linalg.norm((P - np.array([0, 0, 0.15]))[..., [0, 2]], axis=-1)
    rad = nd.gaussian_filter1d(rad, sm, axis=1, mode='wrap' if ang is None else 'nearest'); rad = np.maximum(rad, np.max(rad, 0) * 0.5 + rad * 0.5)
    P[..., 0] = d[:, 0] * rad; P[..., 2] = d[:, 2] * rad + 0.15; ins = d * thick; P = np.concatenate([(P[0] - ins)[None], P, (P[-1] - ins)[None]])
    u = np.linspace(0, 1, P.shape[1]); v = np.concatenate([[0], np.linspace(0.02, 0.98, rows + 1), [1]]); g = grid(P[::-1], np.stack(np.meshgrid(u, v), -1)); return g[0], g[1], to_rect(g[2], rect), P


def fix_winding(v, t, ref):
    """ściany na zewnątrz względem osi / punktu ref"""
    n = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); c = v[t].mean(1)
    return t if (n * (c - ref)).sum() > 0 else t[:, ::-1]


def panel(cast, xs, ys, side, out, rect, edge, sm=1.0, thick=0.16, top=None):
    """płyta kamizelki: rzut z przodu (side=1) lub z tyłu (-1) na ubranie + obrzeże; edge(y) = półszerokość"""
    u = np.linspace(-1, 1, xs); Y = np.linspace(ys[1], ys[0], ys[2]); hw = np.array([edge(y) for y in Y]); X = u[None] * hw[:, None]; YY = np.repeat(Y[:, None], xs, 1)
    if top: YY = YY + (top(X) - ys[1]) * smooth(ys[1] - .85, ys[1], YY)  # v70: górna krawędź wycięta łukiem przy szyi
    h = cast.hit(np.stack([X, YY, np.full_like(X, side * 4.0)], -1), np.array([0, 0, -side])); z = fill(h[..., 2]) * side; z = np.maximum(nd.gaussian_filter(z, sm), z - 0.02) + out
    P = np.stack([X, YY, z * side], -1); uv = np.stack([np.repeat(u[None] * side * 0.5 + 0.5, len(Y), 0) * 0.94 + 0.03, np.repeat(np.linspace(0.03, 0.97, len(Y))[:, None], xs, 1)], -1)
    pad = np.pad(P, ((1, 1), (1, 1), (0, 0)), 'edge'); pad[[0, -1], :, 2] -= side * thick; pad[:, [0, -1], 2] -= side * thick; pu = np.pad(uv, ((1, 1), (1, 1), (0, 0)), 'edge'); pu[:, 0, 0] -= side * .02; pu[:, -1, 0] += side * .02; pu[0, :, 1] -= .02; pu[-1, :, 1] += .02
    g = grid(pad, pu); t = fix_winding(g[0], g[1], np.array([0, 5, -side * 3.0])); return g[0], t, to_rect(g[2], rect), P


def gear(name, geo, cast, only=None, bone=None, **k):
    v, t, uv = geo[:3]; w = bone_w(len(v), bone) if bone else cast.weights(v, 12, only); return Part(name, v, t, uv, w, **k)


def on_ring(P, a, y0=None):
    """punkt i kierunek na pasie P (wiersz środkowy) pod kątem a (0 = +X, 90° = przód)"""
    row = P[len(P) // 2]; c = row.mean(0); ang = np.arctan2(row[:, 2] - c[2], row[:, 0] - c[0]); i = np.argmin(np.abs(np.angle(np.exp(1j * (ang - a))))); d = np.array([np.cos(a), 0, np.sin(a)]); return row[i], d


# ================================================================ POLICJANT
def police(A):
    p = mh.shape({**mh.macro(age=0.3, muscle=0.72, weight=0.6, height=0.56, ideal=0.75), 'head/head-square': 0.45, 'chin/chin-width-incr': 0.35, 'chin/chin-prominent-incr': 0.3, 'nose/nose-hump-incr': 0.3, 'eyes/l-eye-height2-decr': 0.25, 'eyes/r-eye-height2-decr': 0.25})
    F = uv_field(p, 2048)

    def beard(im, p, _):
        x, y, z = F[..., 0], F[..., 1], F[..., 2]; mo = mh.joint(p, 'oris05'); up = mh.joint(p, 'oris01'); print('usta', mo, up); st = nd.gaussian_filter(noise(im.shape[:2], 1.2, 5), 0.6); st /= st.std()
        jaw = smooth(8.45, 8.0, y) * smooth(0.3, 0.8, z) * 0.16; im *= (1 - np.nan_to_num(jaw) * (1 + 0.5 * st))[..., None]
        cy = max(mo[1], up[1]) + 0.10 - 0.5 * np.abs(x) ** 1.7; m = np.nan_to_num(smooth(0.12, 0.05, np.abs(y - cy) + 0.012 * st) * smooth(0.40, 0.22, np.abs(x) + 0.02 * st) * (z > 1.2)); k = np.clip(m * (0.92 + 0.2 * st), 0, 0.96); col = rgb(0x4a3020) * (0.9 + 0.35 * np.clip(st, -1, 1)[..., None]); im[:] = im * (1 - k[..., None]) + col * k[..., None]

    face = head_skin(p, 'skin_middleage_caucasian_male.jpg', 'eyebrow008', tint=(1.03, 0.98, 0.95), brow_color=0x2e1d12, beard=beard)
    crop = lambda c: face[int(c[1] * 2048):int(c[3] * 2048), int(c[0] * 2048):int(c[2] * 2048)]
    lum = face.mean(-1); hn = nrm_from_height(nd.gaussian_filter(lum, 0.8) - nd.gaussian_filter(lum, 6), 5.0)
    A.put(HEAD, crop(C_HEAD), hn[int(C_HEAD[1] * 2048):int(C_HEAD[3] * 2048), int(C_HEAD[0] * 2048):int(C_HEAD[2] * 2048)], rough=0.52); A.put(HANDS, crop(C_HANDS), rough=0.55)

    def paint(src, sh, pants, s):
        shirt = cloth(0x5b8abb, s, sh, 0.24, 0.03, 0.025); tr = cloth(0x1a263f, s, sh, 0.32, 0.06, 0.05); lum = src.mean(-1); hp = lum - nd.gaussian_filter(lum, 25); tr *= (1 + np.clip(hp, -0.12, 0.12) * 1.6)[..., None]
        c = np.where(pants[..., None], tr, shirt); b = (~pants) & (src.min(-1) > 0.5) & (nd.gaussian_filter((src.min(-1) > 0.5).astype(np.float32), 4) > 0.45); c[b] = rgb(0xdfe7f0); return c
    P, low, lab = outfit_tex(A, 'outfit_male_casualsuit03', paint)
    upper = proxy_part('shirt', P, p, FULL, OUT, faces=lambda c, f: np.array([lab[q] not in low for q in f[:, 0]]) & (c[:, 1] > 2.12), pbr=(0.8, 0), keep=0.8)
    pants = proxy_part('pants', P, p, FULL, OUT, faces=lambda c, f: np.array([lab[q] in low for q in f[:, 0]]) & (c[:, 1] < 2.45), pbr=(0.85, 0), keep=0.8)
    S, boots = shoes(A, p, 'shoes_shoes04', 'outfit_shoes04.jpg', lambda c: np.clip(c * 1.25 + 0.012, 0, 1), nrm='outfit_shoes04_normal.jpg')
    head = body_part('head', p, lambda c, uv: in_crop(uv, C_HEAD) & (c[:, 1] > 6.9), C_HEAD, HEAD, pbr=(0.52, 0), keep=0.62)
    neck = neck_part(A, p, face)
    hands = body_part('hands', p, lambda c, uv: in_crop(uv, C_HANDS) & (np.abs(c[:, 0]) > 2.5), C_HANDS, HANDS, pbr=(0.55, 0), keep=0.42)
    ey, et = eyes(p, 'eyes_brownlight.png'); A.put(EYE, et[..., :3], rough=0.12)

    # ---- tekstury wyposażenia
    g = Image.new('RGB', (GEAR[2], GEAR[3]), (20, 22, 27)); d = ImageDraw.Draw(g); W = lambda t, xy, sz, c, a='mm': d.text(xy, t, font=font(sz), fill=c, anchor=a)
    cord = np.asarray(g).astype(np.float32) / 255
    k = 1 + 0.10 * weave(cord.shape[:2], 7) + 0.10 * noise(cord.shape[:2], 60, 9); g = Image.fromarray((np.clip(cord * k[..., None], 0, 1) * 255).astype(np.uint8)); d = ImageDraw.Draw(g); H = np.zeros((GEAR[3], GEAR[2]), np.float32) + weave((GEAR[3], GEAR[2]), 7) * 0.05
    VF, VB, SD = (0, 0, 380, 430), (388, 0, 380, 430), (0, 440, 768, 90)
    for bx in (VF, VB):  # taśmy MOLLE i przeszycia
        for i in range(5 if bx is VF else 3):
            y = (205 if bx is VF else 265) + i * 42; d.rectangle([bx[0] + 34, y, bx[0] + bx[2] - 34, y + 21], fill=(29, 31, 37)); H[y:y + 21, bx[0] + 34:bx[0] + bx[2] - 34] += 1.2
            for x in range(bx[0] + 34, bx[0] + bx[2] - 30, 31): d.line([x, y, x, y + 21], fill=(10, 11, 14), width=2); H[y:y + 21, x - 1:x + 2] -= 0.9
        d.rounded_rectangle([bx[0] + 14, 14, bx[0] + bx[2] - 14, bx[3] - 14], 16, outline=(44, 47, 54), width=2)
    def label(x, y, w, h, sz):
        d.rounded_rectangle([x, y, x + w, y + h], 5, fill=(226, 230, 232)); d.rounded_rectangle([x + 3, y + 3, x + w - 3, y + h - 3], 4, outline=(150, 156, 160), width=1); W('POLICJA', (x + w / 2, y + h / 2), sz, (18, 28, 58)); H[y:y + h, x:x + w] += 1.5
    label(VB[0] + 40, 96, 300, 78, 62); label(VF[0] + 206, 118, 138, 38, 28)
    d.line([190, 14, 190, 416], fill=(8, 9, 11), width=3)
    for x in range(0, 768, 32): d.line([x, 440, x, 530], fill=(14, 15, 18), width=2)
    LE, CAP, BAND, BADGE, STAR, GOLD, PEAK, RADIO, BUCK = (0, 540, 250, 60), (260, 540, 250, 250), (0, 610, 250, 40), (520, 540, 120, 120), (650, 540, 110, 110), (520, 670, 40, 40), (0, 660, 250, 120), (570, 670, 90, 120), (670, 660, 90, 60)
    fillr = lambda r, c: d.rectangle([r[0], r[1], r[0] + r[2], r[1] + r[3]], fill=c)
    fillr(LE, (17, 17, 19)); d.line([0, 547, 250, 547], fill=(52, 52, 56), width=1); d.line([0, 593, 250, 593], fill=(52, 52, 56), width=1)
    fillr(PEAK, (12, 12, 14)); fillr(GOLD, (190, 194, 200)); fillr(BUCK, (150, 154, 160)); d.rectangle([688, 674, 742, 706], fill=(40, 42, 46)); d.rectangle([710, 672, 716, 708], fill=(190, 194, 200)); fillr(RADIO, (22, 23, 26))
    d.rectangle([582, 684, 648, 706], fill=(62, 84, 78)); [d.rectangle([584 + (i % 3) * 22, 716 + (i // 3) * 18, 600 + (i % 3) * 22, 728 + (i // 3) * 18], fill=(60, 62, 67)) for i in range(9)]
    fillr(CAP, (27, 38, 64)); fillr(BAND, (13, 17, 30)); [d.rectangle([x, 610 + (y * 10), x + 9, 619 + (y * 10)], fill=(196, 202, 212) if (x // 10 + y) % 2 else (22, 34, 78)) for y in range(1, 3) for x in range(0, 250, 10)]
    ca = np.asarray(g).astype(np.float32) / 255; ca = ca.copy(); sub = ca[540:790, 260:510]; sub *= (1 + 0.05 * weave(sub.shape[:2], 11) + 0.05 * noise(sub.shape[:2], 50, 4))[..., None]; g = Image.fromarray((np.clip(ca, 0, 1) * 255).astype(np.uint8)); d = ImageDraw.Draw(g)
    def star(cx, cy, r, c1, c2):
        pts = [(cx + np.sin(i * np.pi / 8) * r * (1 if i % 2 == 0 else 0.72), cy - np.cos(i * np.pi / 8) * r * (1 if i % 2 == 0 else 0.72)) for i in range(16)]; d.polygon(pts, fill=c1, outline=c2); d.ellipse([cx - r * .5, cy - r * .5, cx + r * .5, cy + r * .5], fill=(28, 48, 110), outline=c2, width=3)
        d.polygon([(cx + np.sin(i * np.pi / 5) * r * (.36 if i % 2 == 0 else .16), cy - np.cos(i * np.pi / 5) * r * (.36 if i % 2 == 0 else .16)) for i in range(10)], fill=(235, 238, 242))
    fillr(BADGE, (168, 173, 181)); star(580, 600, 58, (208, 212, 219), (96, 101, 110)); fillr(STAR, (13, 17, 30)); star(705, 595, 52, (208, 212, 219), (96, 101, 110))
    A.put(GEAR, np.asarray(g).astype(np.float32) / 255, nrm_from_height(nd.gaussian_filter(H, 0.7), 0.9))

    # ---- kamizelka, pas, kabura, radio, czapka
    base = Caster([upper]); both = Caster([upper, pants]); torso = ('spine', 'clavicle', 'root', 'pelvis')
    ny = mh.joint(p, 'neck01')[1]; sh = mh.joint(p, 'upperarm01.L'); print('bark', sh, 'szyja', ny)
    edge = lambda y: float(np.interp(y, [2.5, 3.6, 4.9, 5.5, 6.1, 6.75], [1.42, 1.5, 1.46, 1.34, 1.36, 1.38]))
    scoop = lambda y0, y1: lambda x: y0 + (y1 - y0) * smooth(.25, .80, np.abs(x))
    fr = panel(base, 18, (2.62, 6.3, 17), 1, 0.17, G(*VF), edge, top=scoop(6.2, 6.62)); bk = panel(base, 18, (2.62, 6.6, 19), -1, 0.17, G(*VB), edge, top=scoop(6.55, 7.02))
    L = [gear('vestF', fr, base, torso, pbr=(0.9, 0)), gear('vestB', bk, base, torso, pbr=(0.9, 0))]
    tc = upper.v[upper.t].mean(1); bs = Caster([Part('b', upper.v, upper.t[(tc[:, 1] < 6.95) | (np.abs(tc[:, 0]) > .86)], upper.uv, upper.w)])  # bez kołnierzyka
    for s in (1, -1):  # boki i szelki
        a = np.linspace(-0.95, 0.95, 12) + (0 if s > 0 else np.pi); sd = strap(base, 2.75, 4.75, 0.11, G(*SD), ang=a, rows=4); t = fix_winding(sd[0], sd[1], np.array([0, 3.7, 0.15])); L.append(gear('side', (sd[0], t, sd[2]), base, torso, pbr=(0.9, 0)))
        # szelka: od górnej krawędzi przodu, po barku, do tyłu
        x = np.linspace(0.9, 1.365, 5) * s; zs = np.linspace(0, 1, 14); f0, b0 = fr[3][0], bk[3][0]; row = []
        for q in x:  # promienie z zewnątrz do punktu wewnątrz barku → gładki łuk nad koszulą
            o = np.array([q, 5.3, .1]); ib = np.argsort(b0[:, 0]); ia = np.argsort(f0[:, 0]); a0 = np.array([q, np.interp(q, f0[ia, 0], f0[ia, 1]) - .16, np.interp(q, f0[ia, 0], f0[ia, 2]) - .04]); b1 = np.array([q, np.interp(q, b0[ib, 0], b0[ib, 1]) - .16, np.interp(q, b0[ib, 0], b0[ib, 2]) + .04])
            g0, g1 = (np.arctan2(e[1] - o[1], e[2] - o[2]) for e in (a0, b1)); r0, r1 = (np.linalg.norm((e - o)[1:]) for e in (a0, b1)); an = g0 + (g1 - g0) * zs; d = np.stack([0 * an, np.sin(an), np.cos(an)], 1); h = bs.hit(o + d * 3.5, -d); rad = ((h - o) * d).sum(1); rad = np.where(rad > .5, rad, np.nan); k = np.isfinite(rad); rad = np.interp(zs, zs[k], rad[k]) + .15
            rad = np.maximum(rad, nd.gaussian_filter1d(rad, 1.5, mode='nearest')); rad[0], rad[-1] = r0, r1; rad[1:-1] = nd.gaussian_filter1d(rad, .8, mode='nearest')[1:-1] + .02; row.append(o + d * rad[:, None]); inn = o + d * (rad - .13)[:, None]; row = [inn] + row if len(row) == 1 else row + [inn] if len(row) == len(x) + 1 else row
        R = np.array(row).transpose(1, 0, 2); gg = grid(R, np.stack(np.meshgrid(np.linspace(0, .16, 7), zs), -1)); L.append(gear('strap', (gg[0], fix_winding(gg[0], gg[1], np.array([s * .85, 5.5, 0])), to_rect(gg[2], G(*SD))), base, torso, pbr=(0.9, 0)))
    bt = strap(both, 1.92, 2.42, 0.07, G(*LE), n=40); L.append(gear('belt', (bt[0], fix_winding(bt[0], bt[1], np.array([0, 2.2, .15])), bt[2]), both, ('root', 'spine05', 'spine04', 'pelvis'), pbr=(0.45, 0)))
    for q in (upper, pants):  # v70: koszula i spodnie wchodzą pod pas i ruszają się razem z nim – nic nie przebija przy schylaniu
        d = q.v - [0, 0, .15]; an = np.arctan2(d[:, 2], d[:, 0]); rad = np.hypot(d[:, 0], d[:, 2]); row = bt[3][2] - [0, 0, .15]; ra = np.arctan2(row[:, 2], row[:, 0]); o = np.argsort(ra); lim = np.interp(an, ra[o], np.hypot(row[:, 0], row[:, 2])[o], period=TAU) - .1
        on = (rad < lim + .45) & (np.abs(q.v[:, 0]) < 2.2); k = smooth(1.78, 1.94, q.v[:, 1]) * smooth(2.56, 2.40, q.v[:, 1]) * on; f = 1 - k * np.clip(1 - lim / np.maximum(rad, 1e-6), 0, 1); q.v[:, 0] = d[:, 0] * f; q.v[:, 2] = d[:, 2] * f + .15
        k = (smooth(1.3, 1.85, q.v[:, 1]) * smooth(3.0, 2.5, q.v[:, 1]) * on)[:, None]; q.w = q.w * (1 - k) + bone_w(len(q.v), 'root') * k
    def box_on(R, a, size, rect, y=0, out=0.0, bone='root', name='box', pbr=(0.8, 0), tilt=0.0, r=0.07, up=(0, 1, 0)):
        q, o = on_ring(R, a); L.append(gear(name, place(rbox(*size, r), q + o * (size[2] / 2 + out - .03) + [0, y, 0], o, up, rect, tilt), both, bone=bone, pbr=pbr))
    B = bt[3]; dg = np.pi / 180
    box_on(B, 90 * dg, (0.62, 0.46, 0.09), G(*BUCK), pbr=(0.3, 1), name='buckle')
    box_on(B, 52 * dg, (0.42, 0.72, 0.26), G(0, 440, 60, 90), y=-.05); box_on(B, 33 * dg, (0.42, 0.72, 0.26), G(0, 440, 60, 90), y=-.05); box_on(B, 128 * dg, (0.55, 0.5, 0.24), G(60, 440, 60, 90), y=-.02)
    box_on(B, -60 * dg, (0.5, 0.62, 0.3), G(60, 440, 60, 90)); box_on(B, -125 * dg, (0.66, 0.6, 0.28), G(100, 440, 60, 90))
    # kabura na prawym udzie (–X = prawa strona postaci)
    q, o = on_ring(B, 184 * dg); L.append(gear('holster', place(rbox(0.52, 1.35, 0.36, 0.1), q + o * 0.2 + [0, -0.62, 0], o, (0.12, 1, 0), G(4, 552, 100, 36)), both, bone='root', pbr=(0.5, 0)))
    L.append(gear('grip', place(rbox(0.24, 0.62, 0.26, 0.06), q + o * 0.2 + [0, 0.28, -0.16], o, (0, 1, -0.32), G(575, 770, 20, 16)), both, bone='root', pbr=(0.55, 0.1)))
    # ładownice, radio i odznaka na kamizelce
    def on_vest(x, y, size, rect, out=0.0, name='pouch', pbr=(0.85, 0), up=(0, 1, 0)):
        Q = fr[3]; i = np.argmin(np.abs(Q[:, 0, 1] - y)); xs = Q[i, :, 0]; z = np.interp(x, xs, Q[i, :, 2]); dz = np.interp(x + .1, xs, Q[i, :, 2]) - np.interp(x - .1, xs, Q[i, :, 2]); dy = (np.interp(x, Q[max(i - 1, 0), :, 0], Q[max(i - 1, 0), :, 2]) - np.interp(x, Q[i + 1, :, 0], Q[i + 1, :, 2])) / (Q[max(i - 1, 0), 0, 1] - Q[i + 1, 0, 1])
        o = unit(np.array([-dz / .2, -dy, 1.0])); c = np.array([x, y, z]) + o * (size[2] / 2 + out - .03); L.append(gear(name, place(rbox(*size), c, o, up, rect), base, torso, pbr=pbr)); return c, o
    for x in (-0.98, -0.5): on_vest(x, 3.25, (0.42, 0.85, 0.24), G(20, 440, 60, 90)); on_vest(x, 3.56, (0.44, 0.3, 0.29), G(100, 445, 40, 30), name='flap')
    on_vest(0.72, 3.2, (0.86, 0.8, 0.26), G(140, 440, 100, 90)); on_vest(0.72, 3.5, (0.88, 0.3, 0.31), G(200, 445, 80, 30), name='flap')
    Q = fr[3]; i = np.argmin(np.abs(Q[:, 0, 1] - 5.15)); zb = np.interp(-.72, Q[i, :, 0], Q[i, :, 2]); L.append(gear('badge', place(star_geo(.27), [-.72, 5.15, zb + .07], (-.25, .12, 1), (0, 1, 0), G(*BADGE)), base, torso, pbr=(0.3, 0.9)))
    c, o = on_vest(1.12, 6.0, (0.36, 0.72, 0.24), G(*RADIO), name='radio', pbr=(0.55, 0)); L.append(gear('ant', (lambda q: (q[0], q[1], to_rect(q[2], G(575, 770, 20, 16))))(tube([c + [0.1, .3, 0], c + [.1, .75, 0], c + [.1, 1.05, -.02]], [.045, .035, .03])), base, torso, pbr=(0.6, 0)))
    # czapka: otok z szachownicą, denko, daszek, gwiazda
    hv = head.v[head.v[:, 1] > 9.15]; cz, rz = (hv[:, 2].max() + hv[:, 2].min()) / 2, np.ptp(hv[:, 2]) / 2 + .05; rx = np.abs(hv[:, 0]).max() + .05; y0 = 9.38; a = np.linspace(0, TAU, 33); print('głowa', rx, rz, cz)
    def rev(rows, rect, uvs, tilt=0.10):
        P = np.array([[[np.cos(q) * r1 * rx, y + np.sin(q) * tilt * rz, np.sin(q) * r2 * rz + cz + dz] for q in a] for y, r1, r2, dz in rows]); return P
    def cap(rows, rect, name, flat=False, pbr=(0.8, 0)):
        P = rev(rows, rect, None); m = len(rows); uv = np.stack(np.meshgrid(np.linspace(0, 1, 33), np.linspace(1, 0, m)), -1)
        if flat: q = np.array([r[1] for r in rows]) / max(r[1] for r in rows) * .48; uv = np.stack([0.5 + np.cos(a)[None] * q[:, None], 0.5 + np.sin(a)[None] * q[:, None]], -1)
        gg = grid(P, uv); L.append(gear(name, (gg[0], fix_winding(gg[0], gg[1], np.array([0, 9.5, cz])), to_rect(gg[2], rect)), None, bone='head', pbr=pbr))
    cap([(y0 - .02, .97, .97, 0), (y0, 1.03, 1.03, 0), (y0 + .4, 1.045, 1.045, 0)], G(*BAND), 'band')
    cap([(y0 + .38, 1.04, 1.04, 0), (y0 + .5, 1.12, 1.10, .02), (y0 + .72, 1.32, 1.28, .05), (y0 + .84, 1.40, 1.36, .06), (y0 + .9, 1.38, 1.34, .06), (y0 + .95, 1.22, 1.18, .05), (y0 + .93, .8, .8, .03), (y0 + .9, .02, .02, 0)], G(*CAP), 'crown', flat=True)
    u = np.linspace(-1, 1, 17); an = np.pi / 2 + u * 1.12; vv = np.array([0, .3, .65, 1, 1.0]); dep = np.cos(u * np.pi / 2) ** .62 * .62; Pk = np.array([[[np.cos(q) * rx * 1.04 + np.cos(q) * k * w * .35, y0 + .06 + np.sin(q) * .1 * rz - k * w * .42 - (.05 if i == 4 else 0), np.sin(q) * rz * 1.04 + cz + k * w] for q, k in zip(an, dep)] for i, w in enumerate(vv)])
    gg = grid(Pk, np.stack(np.meshgrid(np.linspace(0, 1, 17), np.linspace(0, 1, 5)), -1)); L.append(gear('peak', (gg[0], fix_winding(gg[0], gg[1], np.array([0, 6.0, 0])), to_rect(gg[2], G(*PEAK))), None, bone='head', pbr=(0.22, 0)))
    top = np.array([0, y0 + .56 + .1 * rz, cz + rz * 1.2]); L.append(gear('star', place(star_geo(.27), top + [0, 0, .02], (0, -.32, 1), (0, 1, 0), G(*BADGE)), None, bone='head', pbr=(0.3, 0.9)))
    pp = np.array([[np.cos(q) * rx * 1.075, y0 + .1 + np.sin(q) * .1 * rz, np.sin(q) * rz * 1.075 + cz] for q in np.linspace(.28, np.pi - .28, 14)]); L.append(gear('cordon', (lambda q: (q[0], q[1], to_rect(q[2], G(*GOLD))))(tube(pp, .028, 5)), None, bone='head', pbr=(0.3, 0.9)))
    return p, [head, neck, hands, ey, upper, pants, boots] + L


def star_geo(r, th=0.05, n=16):
    """odznaka: wypukła gwiazda"""
    a = np.arange(n) * TAU / n; q = np.where(np.arange(n) % 2 == 0, 1.0, 0.74) * r; x, y = np.sin(a) * q, np.cos(a) * q; f = np.stack([x, y, 0 * x + th * .4], 1); b = np.stack([x, y, 0 * x - th], 1); v = np.concatenate([[[0, 0, th]], f, b])
    i = np.arange(n); j = (i + 1) % n; t = np.concatenate([np.stack([0 * i, j + 1, i + 1], 1), np.stack([i + 1, j + 1, i + 1 + n], 1), np.stack([j + 1, j + 1 + n, i + 1 + n], 1)]); return v, t, np.stack([v[:, 0] / r * .48 + .5, .5 - v[:, 1] / r * .48], 1)


def neck_part(A, p, face, y0=6.7, rect=(1850, 0, 190, 190), w=1.15):
    """szyja i dekolt (osobna wyspa UV ciała)"""
    reg = lambda c, uv: ~in_crop(uv, C_HEAD) & (c[:, 1] > y0) & (np.abs(c[:, 0]) < w) & (uv[:, 0] < .7) & (1 - uv[:, 1] < .5); m = reg(p[mh.FACES].mean(1), mh.UV[mh.FUV].mean(1)); u = mh.UV[np.unique(mh.FUV[m])]
    c = (u[:, 0].min() - .004, 1 - u[:, 1].max() - .004, u[:, 0].max() + .004, 1 - u[:, 1].min() + .004); n = face.shape[0]; A.put(rect, face[max(0, int(c[1] * n)):int(c[3] * n), int(c[0] * n):int(c[2] * n)]); c = (c[0], max(0, c[1]), c[2], c[3]); print('szyja uv', c, m.sum())
    return body_part('neck', p, reg, c, rect, pbr=(0.55, 0), keep=0.5)


def crop_of(img, c): n = img.shape[0]; return img[int(c[1] * n):int(c[3] * n), int(c[0] * n):int(c[2] * n)]


# ================================================================ ZŁODZIEJ
def thief(A):
    p = mh.shape({**mh.macro(age='young', muscle=0.62, weight=0.5, height=0.56, ideal=0.7), 'eyes/l-eye-height2-decr': 0.35, 'eyes/r-eye-height2-decr': 0.35})
    face = head_skin(p, 'skin_young_caucasian_male.jpg', 'eyebrow011', brow_color=0x1d140e); A.put(HEAD, crop_of(face, C_HEAD), rough=0.52)
    lum = crop_of(face, C_HANDS).mean(-1); gl = lum - nd.gaussian_filter(lum, 9); A.put(HANDS, np.clip(rgb(0x1a1a1c) * (1 + 3.5 * gl + .12 * noise(lum.shape, 3, 2))[..., None], 0, 1), rough=0.5)

    def paint(src, sh, pants, s):
        hood = cloth(0x26272b, s, sh, 0.34, 0.10, 0.06); tr = cloth(0x3b402c, s, sh, 0.32, 0.06, 0.07); lum = src.mean(-1); hp = lum - nd.gaussian_filter(lum, 25); tr *= (1 + np.clip(hp, -0.12, 0.12) * 1.5)[..., None]; return np.where(pants[..., None], tr, hood)
    P, low, lab = outfit_tex(A, 'outfit_male_casualsuit03', paint, nk=1.15); isl = lambda c, f: np.array([lab[q] in low for q in f[:, 0]])
    T0, _ = mh.tris(P.f, P.fu)
    def puff(v):  # luźna bluza i bojówki: odsunięcie od ciała, bez kołnierzyka
        n = normals(v, T0); up = np.array([lab[i] not in low for i in range(len(v))]); y = v[:, 1]; k = np.where(up, 0.13 * smooth(7.6, 6.9, y) + 0.05, 0.05 + 0.10 * smooth(1.0, -2.0, y) * smooth(-7.4, -6.4, y)); w = v + n * k[:, None]
        return laplace(w, T0, 2, 0.4)
    upper = proxy_part('hoodie', P, p, FULL, OUT, move=puff, faces=lambda c, f: ~isl(c, f) & (c[:, 1] < 7.45) & (c[:, 1] > 1.62), pbr=(0.92, 0), keep=0.8)
    pants = proxy_part('pants', P, p, FULL, OUT, move=puff, faces=isl, pbr=(0.9, 0), keep=0.8)
    S, boots = shoes(A, p, 'shoes_shoes02', 'outfit_shoes02.jpg', lambda c: np.clip((c * .25 + c.mean(-1, keepdims=True) * .75) * np.where(np.arange(1024)[:, None, None] < 285, 1.05, .52) * np.array([1, .99, 1.0]), 0, 1), keep=0.38)
    ey, et = eyes(p, 'eyes_grey.png'); A.put(EYE, et[..., :3], rough=0.12)
    yc = mh.joint(p, 'eye.L')[1]; hole = lambda v: (v[:, 0] / .70) ** 2 + ((v[:, 1] - yc - .02) / .235) ** 2
    head = body_part('face', p, lambda c, uv: in_crop(uv, C_HEAD) & (hole(c) < 2.6) & (c[:, 2] > 0.5), C_HEAD, HEAD, pbr=(0.5, 0))
    hands = body_part('gloves', p, lambda c, uv: in_crop(uv, C_HANDS) & (np.abs(c[:, 0]) > 2.5), C_HANDS, HANDS, pbr=(0.5, 0), keep=0.42); hands.skin = 0; hands.v = hands.v + normals(hands.v, hands.t) * 0.035

    # ---- tekstury: dzianina kominiarki, materiał kaptura, dodatki
    KN, HO, ZIP, POCK, RIB, WH, DK = (0, 0, 768, 330), (0, 340, 768, 330), (0, 680, 60, 300), (70, 680, 330, 200), (410, 680, 350, 70), (410, 760, 40, 40), (460, 760, 40, 40); CARGO = (510, 760, 160, 200)
    g = np.zeros((GEAR[3], GEAR[2], 3), np.float32) + .1; H = np.zeros(g.shape[:2], np.float32); sl = lambda r: (slice(r[1], r[1] + r[3]), slice(r[0], r[0] + r[2]))
    y, x = np.mgrid[:330, :768]; kn = np.sin(x * TAU / 8) * .5 + np.sin((y + 2.5 * np.abs((x % 8) - 4)) * TAU / 7) * .35; g[sl(KN)] = np.clip(rgb(0x18181b) * (1 + .34 * kn + .08 * noise((330, 768), 40, 1))[..., None], 0, 1); H[sl(KN)] = kn * 1.2
    fo = noise((330, 768), 34, 21) * .5 + noise((330, 768), 70, 22) * .5; g[sl(HO)] = cloth(0x26272b, (330, 768), np.clip(fo, -1, 1), .16, .10, .04); H[sl(HO)] = nd.gaussian_filter(fo, 3) * 9
    y, x = np.mgrid[:300, :60]; tooth = ((y // 4) % 2 == (x > 30)); g[sl(ZIP)] = np.where(((np.abs(x - 30) < 11) & tooth)[..., None], rgb(0xa9adb3), rgb(0x141416))
    g[sl(POCK)] = cloth(0x26272b, (200, 330), 0, 0, .10, .05); q = g[sl(POCK)]; q[8:11, 6:-6] *= .45; q[-11:-8, 6:-6] *= .45; q[:, 8:11] *= .45; q[:, -11:-8] *= .45
    y, x = np.mgrid[:70, :350]; g[sl(RIB)] = rgb(0x212226) * (1 + .3 * np.sin(x * TAU / 7))[..., None]; H[sl(RIB)] = np.sin(x * TAU / 7) * 1.5; g[sl(WH)] = .78; g[sl(DK)] = .05
    q = cloth(0x383d2a, (200, 160), 0, 0, .07, .08); q[58:62] *= .4; q[5:7, 5:-5] *= .6; q[-7:-5, 5:-5] *= .6; q[:, 5:7] *= .6; q[:, -7:-5] *= .6; q[34:48, 72:88] = rgb(0x2b2f1e); g[sl(CARGO)] = q
    A.put(GEAR, np.clip(g, 0, 1), nrm_from_height(H, .5))

    # ---- kominiarka
    f, fu = mh.FACES, mh.FUV; c = p[f].mean(1); uv = mh.UV[fu].mean(1); reg = (in_crop(uv, C_HEAD) | ((c[:, 1] > 6.7) & (np.abs(c[:, 0]) < 1.15) & (uv[:, 0] < .7) & (1 - uv[:, 1] < .5))); inner = p[f][..., 2].min(1)
    # wnętrze ust/nosa/oczu nie wchodzi do dzianiny: tylko to, co widać z zewnątrz
    t, _ = mh.tris(f[reg], fu[reg]); used, inv = np.unique(t, return_inverse=True); v = p[used]; t = inv.reshape(-1, 3); w = mh.W[used]; ears = (np.abs(v[:, 0]) > .78) & (v[:, 1] > 8.2) & (v[:, 1] < 9.3)
    v = laplace(v, t, 10, .5); near = kit.cKDTree(v); n = normals(v, t); v = v + n * .085; v = laplace(v, t, 4, .5)
    k = ~(hole(v[t].mean(1)) < 1.0) | (v[t].mean(1)[:, 2] < .6); t = t[k]; a = np.arctan2(v[:, 0], v[:, 2] - .5); KU = np.stack([a / TAU + .5, np.clip((10.1 - v[:, 1]) / 3.4, 0, 1)], 1)
    wrap = np.ptp(a[t], axis=1) < 3; bal = Part('mask', v, t[wrap], to_rect(KU, G(*KN)), w, pbr=(0.95, 0), keep=.42)
    b2 = t[~wrap]; vv = v[b2.ravel()]; aa = a[b2.ravel()].copy(); aa[aa < 0] += TAU; aa -= np.pi; bal2 = Part('mask2', vv, np.arange(len(vv)).reshape(-1, 3), to_rect(np.stack([aa / TAU * .5 + .5, np.clip((10.1 - vv[:, 1]) / 3.4, 0, 1)], 1), G(*KN)), w[b2.ravel()], pbr=(0.95, 0))
    cm = Caster([Part('m', v, t, KU, w), head]); th = np.linspace(0, TAU, 33); rim = np.array([[np.cos(q) * .70, yc + .02 + np.sin(q) * .235, 5] for q in th]); h = cm.hit(rim, [0, 0, -1.0]); rim[:, 2] = nd.gaussian_filter1d(nd.maximum_filter1d(fill(h[:, 2]), 3, mode='wrap'), .8, mode='wrap') + .02
    L = [gear('rim', (lambda q: (q[0], q[1], to_rect(q[2], G(0, 0, 200, 60))))(tube(rim, .05, 6)), None, bone='head', pbr=(.95, 0))]

    # ---- kaptur
    rows = [(6.75, 1.62, 1.18, -.02, .62), (7.05, 1.46, 1.2, .05, .60), (7.4, 1.3, 1.22, .17, .66), (7.9, 1.2, 1.32, .36, .74), (8.4, 1.2, 1.42, .47, .80), (8.9, 1.23, 1.47, .52, .82), (9.35, 1.2, 1.42, .52, .78), (9.75, 1.06, 1.27, .5, .62), (10.05, .84, 1.05, .45, .36), (10.25, .55, .75, .38, .1), (10.36, .25, .38, .3, 0), (10.38, .01, .01, .28, 0)]
    rw = np.array(rows); vs = np.linspace(0, len(rows) - 1, 24); rr = np.stack([np.interp(vs, np.arange(len(rows)), nd.gaussian_filter1d(rw[:, i], .5, mode='nearest')) for i in range(5)], 1); rr[rr[:, 4] <= .16, 4] = 0; nu = 34; Pn = []
    fz = noise((24, nu + 8), 5, 31)[:, 4:-4]
    for j, (yy, rx, rz, cz, ho) in enumerate(rr):
        an = np.pi / 2 + ho * 1.12 + np.linspace(0, 1, nu + 1)[:-1] * (TAU - 2 * ho * 1.12) if False else np.pi / 2 + ho * 1.12 + np.linspace(0, 1, nu) * (TAU - 2 * ho * 1.12); back = np.clip(-np.sin(an), 0, 1); q = 1 + .018 * fz[j] * smooth(0, 3, j) + .07 * back * np.exp(-((yy - 7.75) / .35) ** 2)
        Pn.append(np.stack([np.cos(an) * rx * q, yy + 0 * an + .22 * np.clip(np.sin(an), 0, 1) * smooth(9.2, 10.2, yy) * 0 - .12 * back * smooth(8.4, 7.2, yy), np.sin(an) * rz * q + cz], 1))
    Pn = np.array(Pn); uvh = np.stack(np.meshgrid(np.linspace(0.02, .98, nu), np.linspace(.98, .02, 24)), -1); gg = grid(Pn, uvh); hw = lambda v: (lambda s: bone_w(len(v), 'head') * s[:, None] + bone_w(len(v), 'spine01') * (1 - s[:, None]))(smooth(7.0, 8.3, v[:, 1]))
    L.append(Part('hood', gg[0], fix_winding(gg[0], gg[1], np.array([0, 8.6, .4])), to_rect(gg[2], G(*HO)), hw(gg[0]), pbr=(.92, 0), keep=.9))
    op = rr[:, 4] > .16; edge = np.concatenate([Pn[op, 0], Pn[op, -1][::-1]]); edge = nd.gaussian_filter1d(edge, 1.3, axis=0, mode='nearest'); tb = tube(edge, .085, 6); L.append(Part('hoodrim', tb[0], fix_winding(tb[0], tb[1], np.array([0, 8.6, .4])), to_rect(tb[2] * [.3, .9], G(*HO)), hw(tb[0]), pbr=(.92, 0)))
    # ---- zamek, kieszeń, ściągacze, sznurki, kieszenie bojówek
    base = Caster([upper]); both = Caster([upper, pants]); torso = ('spine', 'clavicle', 'root', 'pelvis')
    zp = panel(Caster([upper, bal]), 3, (1.62, 6.85, 18), 1, .035, G(*ZIP), lambda y: .11, sm=.6, thick=.05); L.append(gear('zip', zp, base, torso, pbr=(.45, .4)))
    for s in (1, -1):
        kp = panel(base, 9, (2.0, 3.45, 7), 1, .07, G(*POCK), lambda y: float(np.interp(y, [2.0, 2.5, 3.45], [1.25, 1.2, .72])), sm=.7, thick=.07) if s > 0 else None
        if kp: L.append(gear('pocket', kp, base, torso, pbr=(.92, 0)))
        z0 = base.hit([s * .42, 6.55, 4], [0, 0, -1.0])[2]; z1 = base.hit([s * .40, 5.5, 4], [0, 0, -1.0])[2]; L.append(gear('cord', (lambda q: (q[0], q[1], to_rect(q[2], G(*WH))))(tube([[s * .5, 6.95, z0 - .02], [s * .43, 6.5, z0 + .06], [s * .40, 6.0, (z0 + z1) / 2 + .1], [s * .40, 5.45, z1 + .05]], [.028, .028, .028, .036], 5)), base, torso, pbr=(.8, 0)))
    hm = strap(both, 1.55, 2.12, .08, G(*RIB), n=40, thick=.12); L.append(gear('hem', (hm[0], fix_winding(hm[0], hm[1], np.array([0, 1.5, .15])), hm[2]), both, ('root', 'spine05', 'spine04', 'pelvis'), pbr=(.92, 0)))
    for s, q in ((1, 'L'), (-1, 'R')):
        Hp, K = mh.joint(p, f'upperleg01.{q}'), mh.joint(p, f'lowerleg01.{q}'); c = Hp + (K - Hp) * .60; h = both.hit(c + [s * 3, 0, .05], [-s, 0, 0.0]); v = place(rbox(.95, 1.25, .26, .08), h + [s * .06, 0, 0], (s, .10, .0), unit(Hp - K), G(*CARGO)); L.append(gear('cargo', v, both, ('upperleg',), pbr=(.9, 0)))
    return p, [head, bal, bal2, hands, ey, upper, pants, boots] + L


# ================================================================ ARTUR
def artur(A):
    p = mh.shape({**mh.macro(age='young', muscle=0.35, weight=1.0, height=0.5, ideal=0.3), 'stomach/stomach-pregnant-incr': 1.25, 'torso/torso-scale-horiz-incr': .45, 'torso/torso-scale-depth-incr': .4, 'hip/hip-scale-horiz-incr': .5, 'hip/hip-scale-depth-incr': .3, 'neck/neck-double-incr': 0.8, 'head/head-fat-incr': 1.0, 'head/head-round': 0.4, 'mouth/mouth-angles-up': 1.1, 'mouth/mouth-scale-horiz-incr': .25, 'cheek/l-cheek-volume-incr': .5, 'cheek/r-cheek-volume-incr': .5, 'nose/nose-scale-horiz-incr': .3})
    F = uv_field(p, 2048)
    def blush(im, p, _):
        x, y, z = F[..., 0], F[..., 1], F[..., 2]; k = np.nan_to_num(np.exp(-((np.abs(x) - .55) / .3) ** 2 - ((y - 8.45) / .26) ** 2) * (z > .8)) * .20; im *= 1 - k[..., None] * np.array([.05, .55, .5])
    face = head_skin(p, 'skin_young_caucasian_male.jpg', 'eyebrow005', brow_color=0x3a2415, beard=blush); A.put(HEAD, crop_of(face, C_HEAD), rough=0.5); A.put(HANDS, crop_of(face, C_HANDS), rough=0.55)
    def paint(src, sh, pants, s): return np.where(pants[..., None], cloth(0x1c2436, s, sh, .3, .05, .05), cloth(0x86aed6, s, sh, .17, .03, .03))
    P, low, lab = outfit_tex(A, 'outfit_male_casualsuit06', paint, shade_amp=1.0); isl = lambda c, f: np.array([lab[q] in low for q in f[:, 0]])
    upper = proxy_part('tee', P, p, FULL, OUT, faces=lambda c, f: ~isl(c, f), pbr=(.85, 0), keep=.6); pants = proxy_part('pants', P, p, FULL, OUT, faces=isl, pbr=(.88, 0), keep=.7)
    S, boots = shoes(A, p, 'shoes_shoes02', 'outfit_shoes02.jpg', lambda c: np.clip(c.mean(-1, keepdims=True) * np.where(np.arange(1024)[:, None, None] < 285, 1.5, .42) + np.where(np.arange(1024)[:, None, None] < 285, .12, 0), 0, 1) * np.ones(3), keep=.5)
    # biała podeszwa: dolny pas buta
    low_t = boots.v[boots.t].mean(1)[:, 1] < boots.v[:, 1].min() + .30; q = boots.t[low_t]; so = Part('sole', boots.v[q.ravel()] + normals(boots.v, boots.t)[q.ravel()] * [.03, 0, .03], np.arange(q.size).reshape(-1, 3), np.tile(to_rect(np.array([[.5, .5]]), G(0, 780, 100, 40)), (q.size, 1)), boots.w[q.ravel()], pbr=(.7, 0)); boots.t = boots.t[~low_t]
    head = body_part('head', p, lambda c, uv: in_crop(uv, C_HEAD) & (c[:, 1] > 6.9), C_HEAD, HEAD, pbr=(.5, 0), keep=.75); neck = neck_part(A, p, face, 6.1, w=1.7); hands = body_part('hands', p, lambda c, uv: in_crop(uv, C_HANDS) & (np.abs(c[:, 0]) > 2.5), C_HANDS, HANDS, pbr=(.55, 0), keep=.5)
    # przedramiona: skóra z wyspy tułowia
    AR = (1850, 200, 190, 420); parts = []
    for s in (1, -1):
        el = mh.joint(p, 'upperarm01.L')[0]; reg = lambda c, uv, s=s: ~in_crop(uv, C_HEAD) & ~in_crop(uv, C_HANDS) & (c[:, 0] * s > el + .3) & (c[:, 1] > 1.0) & (uv[:, 0] < .8); m = reg(p[mh.FACES].mean(1), mh.UV[mh.FUV].mean(1)); u = mh.UV[np.unique(mh.FUV[m])]; c = (max(0, u[:, 0].min() - .003), 1 - u[:, 1].max() - .003, u[:, 0].max() + .003, 1 - u[:, 1].min() + .003); r = (AR[0], AR[1] + (0 if s > 0 else 215), 190, 205); A.put(r, crop_of(face, c)); print('ręka', c, m.sum()); parts.append(body_part('arm', p, reg, c, r, pbr=(.55, 0), keep=.6))
    ey, et = eyes(p, 'eyes_brownlight.png'); A.put(EYE, et[..., :3], rough=.12)
    HR = (0, 0, 768, 768); hr = load('hair_short02.png', (1024, 1024)); al = hr[..., 3:]; b = bleed(hr[..., :3], hr[..., 3] > .5); hr = np.concatenate([np.clip(b * np.array([.82, .80, .74]) * 1.1, 0, 1), np.clip(al * 1.25, 0, 1)], -1); A.put(GEAR, np.full((8, 8, 3), .08, np.float32)); A.put(G(*HR), hr, rough=.6)
    H = mh.Proxy('hair_short02'); hair = proxy_part('hair', H, p, FULL, G(*HR), pbr=(.6, 0), keep=.6)
    A.put(G(0, 780, 100, 40), np.full((4, 4, 3), .86, np.float32)); d = Image.new('RGB', (100, 100), (30, 32, 36)); dd = ImageDraw.Draw(d); dd.rectangle([14, 14, 86, 86], fill=(8, 14, 20)); dd.text((50, 50), '12:37', font=font(24), fill=(150, 220, 255), anchor='mm'); A.put(G(110, 780, 100, 100), np.asarray(d).astype(np.float32) / 255)
    # zegarek na lewym nadgarstku
    arm = Caster(parts[:1] + [hands]); W0, E0 = mh.joint(p, 'wrist.L'), mh.joint(p, 'lowerarm01.L'); ax = unit(E0 - W0); c = W0 + ax * .28; e1 = unit(np.cross(ax, [0, 0, 1.0])); e2 = np.cross(ax, e1); th = np.linspace(0, TAU, 21); d = np.cos(th)[:, None] * e1 + np.sin(th)[:, None] * e2; h = arm.hit(c + d * 1.2, -d); r = fill(1.2 - np.linalg.norm(h - c - d * 1.2, axis=1)[None])[0].mean() if False else np.nanmean(np.linalg.norm(h - c, axis=1)); hh = np.linalg.norm(h - c, axis=1); hh = nd.gaussian_filter1d(np.where(np.isfinite(hh), hh, r), 1, mode='wrap') + .05
    Pw = np.array([c + ax * o + d * (hh + k)[:, None] for o, k in ((-.13, -.05), (-.13, 0), (.13, 0), (.13, -.05))]); gg = grid(Pw, np.stack(np.meshgrid(np.linspace(.1, .9, 21), np.linspace(.1, .9, 4)), -1)); wb = lambda n: bone_w(n, 'lowerarm02.L'); L = [Part('watch', gg[0], fix_winding(gg[0], gg[1], c), to_rect(gg[2], G(0, 780, 100, 40)), wb(len(gg[0])), pbr=(.5, 0))]
    out = unit(np.array([.35, 1, .2])); out = unit(out - ax * (out @ ax)); v = place(rbox(.36, .36, .1, .04), c + out * (r + .09), out, ax, G(110, 780, 100, 100)); L.append(Part('dial', *v, wb(len(v[0])), pbr=(.25, .2)))
    return p, [head, neck, hands, ey, upper, pants, boots, so, hair] + parts + L


BUILD = {'police': police, 'thief': thief, 'artur': artur}


def finish(kind, out, parts, p, A, pose):
    """poza, AO, kolejność i zapis surowych tablic dla pack.mjs"""
    os.makedirs(out, exist_ok=True)
    for ch, i in ((A.r, 0), (A.m, 1)):  # chropowatość i metal każdej części wprost w atlasie
        im = Image.fromarray(ch); d = ImageDraw.Draw(im)
        for q in parts:
            for a in (q.uv[q.t] * N): d.polygon([tuple(x) for x in a], fill=float(q.pbr[i]), outline=float(q.pbr[i]))
        ch[:] = np.asarray(im)
    A.save(out); ao = ambient(parts); ground = min(q.v[:, 1].min() for q in [parts[i] for i in range(len(parts)) if parts[i].name in ('shoes', 'sole')])
    meta = {'parts': [], 'joints': {k: ((v - [0, ground, 0]) * 0.1).tolist() for k, v in pose.J.items()}}; B = bytearray()
    groups = [rig_map(b) for b in mh.BONES]; bones = sorted({k for g in groups for k in g}); M = np.array([[g.get(b, 0) for b in bones] for g in groups]); meta['bones'] = bones; tot = 0
    held, frame = grips(p, pose) if kind != 'artur' else ({}, {}); base = pose.A; meta['held'] = list(held); meta['frames'] = {k: ((c * .1).tolist(), R.tolist()) for k, (c, R) in frame.items()}  # v70: dłonie na chwycie
    for q, o in zip(parts, ao):
        v = (pose(q.v, q.w) - [0, ground, 0]) * 0.1; n = normals(v, q.t); a = np.clip(0.30 + 0.75 * o, 0, 1); w = q.w @ M; tot += len(q.t)
        e = {'name': q.name, 'keep': q.keep, 'skin': q.skin, 'rough': q.pbr[0], 'metal': q.pbr[1], 'nv': len(v), 'nt': len(q.t), 'off': len(B)}
        for arr in (v.astype('<f4'), n.astype('<f4'), q.uv.astype('<f4'), a.astype('<f4'), w.astype('<f4'), q.t.astype('<u4')): B += arr.tobytes()
        if held and q.name in ('hands', 'gloves'):
            e['held'] = {}
            for k, HM in held.items(): pose.A = HM; hv = (pose(q.v, q.w) - [0, ground, 0]) * .1; e['held'][k] = len(B); B += hv.astype('<f4').tobytes() + normals(hv, q.t).astype('<f4').tobytes()
            pose.A = base
        meta['parts'].append(e); print(f"{q.name:9} {len(v):6} w. {len(q.t):6} tr.")
    meta['alpha'] = kind == 'artur'
    meta['joints'].update({'Neck': ((mh.joint(p, 'neck01') - [0, ground, 0]) * .1).tolist(), 'Head': ((mh.joint(p, 'head') - [0, ground, 0]) * .1).tolist()})
    print('razem', tot, 'wzrost', max(((pose(q.v, q.w)[:, 1].max() - ground) * .1) for q in parts)); print({k: np.round(v, 3).tolist() for k, v in meta['joints'].items()})
    open(f'{out}/mesh.bin', 'wb').write(B); json.dump(meta, open(f'{out}/mesh.json', 'w'))


if __name__ == '__main__':
    kind, out = sys.argv[1:3]; A = Atlas(); p, parts = BUILD[kind](A); finish(kind, out, parts, p, A, Pose(p) if kind != 'artur' else Pose(p, arm=(0.34, -0.94, 0), fore=(0.2, -0.95, 0.2), legs=False, curl=(0.3, 0.45, 0.3)))
