"""Złodzieje ekip z trybu „Złodzieje kontra złodzieje” (v48): Skóry (kurtka skórzana, czapka, chusta) i Dresy (ortalion, kominiarka).
   Ekipa „Kaptury” to dotychczasowy złodziej (build.py thief). Patrz README.md w tym folderze.
   MH_DATA=<ara3d-data>/assets python3 crews.py skory|dresy <folder roboczy>"""
from build import *

TORSO = ('spine', 'clavicle', 'root', 'pelvis')


def outfit_field(P, p, n=1024):
    """pozycja 3D i normalna każdego piksela tekstury ubrania (do malowania pasów i przetarć w przestrzeni)"""
    v = P.fit(p); t, u = mh.tris(P.f, P.fu); nr = normals(v, t); D = np.concatenate([v, nr], 1); out = np.full((n, n, 6), np.nan, np.float32); A = np.stack([P.uv[:, 0], 1 - P.uv[:, 1]], 1)[u] * n
    for a, b in zip(A, D[t]):
        x0, y0 = np.maximum(np.floor(a.min(0)).astype(int) - 1, 0); x1, y1 = np.minimum(np.ceil(a.max(0)).astype(int) + 1, n - 1); X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); M = np.stack([a[:, 0], a[:, 1], np.ones(3)])
        if X.size == 0 or abs(np.linalg.det(M)) < 1e-9: continue
        w = np.linalg.solve(M, np.stack([X.ravel() + .5, Y.ravel() + .5, np.ones(X.size)])); ok = (w > -.03).all(0); out[Y.ravel()[ok], X.ravel()[ok]] = (b.T @ w[:, ok]).T
    m = np.isnan(out[..., 0]); i = nd.distance_transform_edt(m, return_distances=False, return_indices=True); out = out[tuple(i)]; return np.asarray([nd.zoom(out[..., k], 2048 / n, order=1) for k in range(6)])


def head_shell(p, off, region, tex, rect, name, name2, smooth_it=(10, 4), keep=.5, span=3.4):
    """dzianina / materiał na głowie: odsunięta siatka głowy bez wnętrza ust, nosa i oczu; region(środki ścian) → które ściany zostają"""
    f, fu = mh.FACES, mh.FUV; c = p[f].mean(1); uv = mh.UV[fu].mean(1); reg = (in_crop(uv, C_HEAD) | ((c[:, 1] > 6.7) & (np.abs(c[:, 0]) < 1.15) & (uv[:, 0] < .7) & (1 - uv[:, 1] < .5)))
    t, _ = mh.tris(f[reg], fu[reg]); used, inv = np.unique(t, return_inverse=True); v = p[used]; t = inv.reshape(-1, 3); w = mh.W[used]
    v = laplace(v, t, smooth_it[0], .5); v = v + normals(v, t) * (off(v)[:, None] if callable(off) else off); v = laplace(v, t, smooth_it[1], .5); t = t[region(v[t].mean(1))]; a = np.arctan2(v[:, 0], v[:, 2] - .5); top = v[t][..., 1].max()
    U = lambda a, y, k=1: np.stack([a / TAU * k + .5, np.clip((top - y) / span, .02, .98)], 1); wrap = np.ptp(a[t], axis=1) < 3; A1 = Part(name, v, t[wrap], to_rect(U(a, v[:, 1]), rect), w, pbr=(.95, 0), keep=keep)
    b = t[~wrap]; vv = v[b.ravel()]; aa = a[b.ravel()].copy(); aa[aa < 0] += TAU; aa -= np.pi
    return A1, Part(name2, vv, np.arange(len(vv)).reshape(-1, 3), to_rect(U(aa, vv[:, 1], .5), rect), w[b.ravel()], pbr=(.95, 0))


def fix_side(v, t, n):
    """kierunek ścian wg zewnętrznych rzędów (indeksy < n) kołnierza"""
    k = (t < n).all(1); a = fix_winding(v, t[k], v.mean(0) * [0, 1, 1]); return t if (a == t[k]).all() else t[:, ::-1]


def rim_tube(cast, cx, cy, rx, ry, r, rect, n=25, out=.02):
    th = np.linspace(0, TAU, n); P = np.array([[cx + np.cos(q) * rx, cy + np.sin(q) * ry, 5] for q in th]); h = cast.hit(P, [0, 0, -1.0]); P[:, 2] = nd.gaussian_filter1d(nd.maximum_filter1d(fill(h[:, 2]), 3, mode='wrap'), .8, mode='wrap') + out
    q = tube(P, r, 6); return gear('rim', (q[0], q[1], to_rect(q[2], rect)), None, bone='head', pbr=(.95, 0))


def knit(shape, color, step=8, seed=1):
    y, x = np.mgrid[:shape[0], :shape[1]]; k = np.sin(x * TAU / step) * .5 + np.sin((y + 2.5 * np.abs((x % step) - step / 2)) * TAU / 7) * .35; return np.clip(rgb(color) * (1 + .30 * k + .08 * noise(shape, 40, seed))[..., None], 0, 1), k * 1.2


def gear_sheet():
    g = np.zeros((GEAR[3], GEAR[2], 3), np.float32) + .1; return g, np.zeros(g.shape[:2], np.float32), lambda r: (slice(r[1], r[1] + r[3]), slice(r[0], r[0] + r[2]))


# ================================================================ SKÓRY: brązowa kurtka skórzana, dżinsy, czapka, czerwona chusta na twarzy
def skory(A):
    p = mh.shape({**mh.macro(age=0.3, muscle=0.74, weight=0.62, height=0.6, ideal=0.6), 'head/head-square': 0.35, 'chin/chin-width-incr': 0.3, 'eyes/l-eye-height2-decr': 0.4, 'eyes/r-eye-height2-decr': 0.4})
    face = head_skin(p, 'skin_middleage_caucasian_male.jpg', 'eyebrow008', tint=(1.02, .97, .93), brow_color=0x20160f); A.put(HEAD, crop_of(face, C_HEAD), rough=.52)
    lum = crop_of(face, C_HANDS).mean(-1); gl = lum - nd.gaussian_filter(lum, 9); A.put(HANDS, np.clip(rgb(0x1c1410) * (1 + 3.5 * gl + .15 * noise(lum.shape, 3, 2))[..., None], 0, 1), rough=.42)
    P0 = mh.Proxy('outfit_male_casualsuit05'); F = outfit_field(P0, p)

    def paint(src, sh, pants, s):
        lum = src.mean(-1); red = (src[..., 0] - src[..., 1] > .06); red = nd.gaussian_filter(red.astype(np.float32), 9) > .12; seam = np.clip(lum - nd.gaussian_filter(lum, 12), -.12, .12)
        y, ny = F[1], F[4]; wear = np.clip(noise(s, 40, 11) * .35 + noise(s, 9, 12) * .3 + np.clip(sh, 0, 1) * 1.1 - .45, 0, 1) * smooth(.0, .5, np.abs(F[0]) * .15 + np.clip(ny, 0, 1) + .15)
        jk = rgb(0x38241a) * (1 + .42 * sh + .05 * noise(s, 2.5, 5) + .10 * noise(s, 60, 6) + 2.6 * seam)[..., None]; jk = jk * (1 - .55 * wear[..., None]) + rgb(0x7a5a42) * .55 * wear[..., None]
        tee = cloth(0x2b2d31, s, sh, .3, .04, .04); hp = lum - nd.gaussian_filter(lum, 25); jeans = np.clip(src * np.array([.44, .42, .40]) * (1 + .35 * sh)[..., None], 0, 1)
        return np.clip(np.where(pants[..., None], jeans, np.where(red[..., None], tee, jk)), 0, 1)
    P, low, lab = outfit_tex(A, 'outfit_male_casualsuit05', paint, nk=1.2); T0, _ = mh.tris(P.f, P.fu); isl = lambda c, f: np.array([lab[q] in low for q in f[:, 0]])
    big = max(set(lab), key=lambda l: (lab == l).sum()); lap = min(set(lab), key=lambda l: (lab == l).sum())  # korpus i klapy kurtki

    def puff(v):
        n = normals(v, T0); up = lab == big; return laplace(v + n * np.where(up | (lab == lap), .07 + .03 * (lab == lap), np.where(np.isin(lab, list(low)), .03, 0))[:, None], T0, 1, .35)
    upper = proxy_part('jacket', P, p, FULL, OUT, move=puff, faces=lambda c, f: np.array([lab[q] in (big, lap) for q in f[:, 0]]), pbr=(.46, 0), keep=.85)
    shirt = proxy_part('shirt', P, p, FULL, OUT, move=puff, faces=lambda c, f: ~isl(c, f) & np.array([lab[q] not in (big, lap) for q in f[:, 0]]) & (c[:, 1] < 7.35), pbr=(.9, 0), keep=.6)
    pants = proxy_part('pants', P, p, FULL, OUT, move=puff, faces=isl, pbr=(.88, 0), keep=.8)
    S, boots = shoes(A, p, 'shoes_shoes01', 'outfit_shoes01.jpg', lambda c: np.clip(c * np.array([.24, .27, .30]), 0, 1), nrm='outfit_shoes01_normal.jpg')
    ey, et = eyes(p, 'eyes_green.png'); A.put(EYE, et[..., :3], rough=.12); yc = mh.joint(p, 'eye.L')[1]
    ln = lambda c: yc + .36 - .34 * smooth(.9, -.9, c[:, 2])
    head = body_part('head', p, lambda c, uv: in_crop(uv, C_HEAD) & (c[:, 1] > 6.9) & (c[:, 1] < ln(c) + .22), C_HEAD, HEAD, pbr=(.52, 0), keep=.55); neck = neck_part(A, p, face)
    hands = body_part('gloves', p, lambda c, uv: in_crop(uv, C_HANDS) & (np.abs(c[:, 0]) > 2.5), C_HANDS, HANDS, pbr=(.42, 0), keep=.42); hands.skin = 0; hands.v = hands.v + normals(hands.v, hands.t) * .035

    CAP, CUFF, BAN, ZIP, LE, MET = (0, 0, 768, 300), (0, 310, 768, 90), (0, 410, 768, 330), (0, 750, 60, 240), (70, 750, 400, 60), (70, 820, 60, 60); g, H, sl = gear_sheet()
    g[sl(CAP)], H[sl(CAP)] = knit((300, 768), 0x1b1d20, 10); y, x = np.mgrid[:90, :768]; rb = np.sin(x * TAU / 12); g[sl(CUFF)] = np.clip(rgb(0x1f2125) * (1 + .4 * rb)[..., None], 0, 1); H[sl(CUFF)] = rb * 2
    # chusta: czerwona w białe kropki i łezki
    im = Image.new('RGB', (768, 330), (112, 22, 22)); d = ImageDraw.Draw(im)
    for j in range(12):
        for i in range(26):
            cx, cy = i * 30 + (j % 2) * 15, j * 28 + 10
            if (i + j) % 3: d.ellipse([cx - 3, cy - 3, cx + 3, cy + 3], fill=(236, 226, 214))
            else: d.ellipse([cx - 8, cy - 6, cx + 8, cy + 6], outline=(236, 226, 214), width=2); d.ellipse([cx - 2, cy - 2, cx + 3, cy + 2], fill=(20, 16, 18))
    fo = noise((330, 768), 26, 8) * .5 + noise((330, 768), 60, 9) * .5; g[sl(BAN)] = np.clip(np.asarray(im) / 255 * (1 + .16 * fo + .05 * weave((330, 768), 4))[..., None], 0, 1); H[sl(BAN)] = nd.gaussian_filter(fo, 4) * 8
    y, x = np.mgrid[:240, :60]; tooth = ((y // 4) % 2 == (x > 30)); g[sl(ZIP)] = np.where(((np.abs(x - 30) < 14) & tooth)[..., None], rgb(0xc3c0b4), rgb(0x2a1a11)); g[sl(LE)] = cloth(0x17130f, (60, 400), 0, 0, .05, .08); g[sl(MET)] = .7; A.put(GEAR, np.clip(g, 0, 1), nrm_from_height(H, .5))

    # czapka nisko nad brwiami, z wywinięciem; chusta od nosa po szyję, z trójkątem z przodu
    c1, c2 = head_shell(p, lambda v: .15 + .08 * smooth(9.9, 10.5, v[:, 1]), lambda c: c[:, 1] > ln(c), None, G(*CAP), 'cap', 'cap2', span=1.7, keep=.8, smooth_it=(4, 3))
    hc = Caster([Part('m', c1.v, np.concatenate([c1.t]), c1.uv, c1.w), c2]); an = np.linspace(0, TAU, 45); rows = []
    for k, (dy, o) in enumerate([(-.04, .02), (-.06, .07), (.10, .10), (.26, .09), (.34, .06), (.35, -.01)]):
        yb = yc + .36 - .34 * smooth(.9, -.9, np.sin(an) * 1.5 + .4) + dy; o0 = np.stack([np.cos(an) * 3, np.maximum(yb, yc + .1), np.sin(an) * 3 + .45], 1); dr = -np.stack([np.cos(an), 0 * an, np.sin(an)], 1); src = o0.copy(); src[:, 1] = np.maximum(yb, yb.min()) + .12; h = hc.hit(src, dr); r = 3 - np.linalg.norm(h - src, axis=1)
        r = np.where(np.isfinite(r), 3 - np.linalg.norm(h - src, axis=1), np.nan); r = np.linalg.norm((fill(h) - np.array([0, 0, .45]))[:, [0, 2]], axis=1); r = nd.gaussian_filter1d(r, 1.2, mode='wrap'); rows.append(np.stack([np.cos(an) * (r + o), yb, np.sin(an) * (r + o) + .45], 1))
    gg = grid(np.array(rows), np.stack(np.meshgrid(np.linspace(0, 1, 45), np.linspace(1, 0, 6)), -1)); cuff = gear('cuff', (gg[0], fix_winding(gg[0], gg[1], np.array([0, yc + .3, .45])), to_rect(gg[2], G(*CUFF))), None, bone='head', pbr=(.95, 0))
    bl = lambda c: yc - .30 - .10 * np.abs(c[:, 0]) + .0 * c[:, 2]
    drape = lambda v: .10 + .10 * smooth(8.3, 7.4, v[:, 1]) * smooth(.2, 1.0, v[:, 2])
    b1, b2 = head_shell(p, drape, lambda c: (c[:, 1] < bl(c)) & (c[:, 1] > 7.25), None, G(*BAN), 'scarf', 'scarf2', span=1.9, keep=.6, smooth_it=(14, 5))
    bc = Caster([b1, b2, head]); L = [cuff]; a = np.linspace(-.35, np.pi + .35, 26); E = []
    for q in a:
        o = np.array([np.cos(q) * 3, yc - .30 - .10 * abs(np.cos(q)) * .9, np.sin(q) * 3 + .5]); h = bc.hit(o - [0, .05, 0], np.array([-np.cos(q), 0, -np.sin(q)])); E.append(h + np.array([np.cos(q), 0, np.sin(q)]) * .01 + [0, .05, 0])
    E = nd.gaussian_filter1d(fill(np.array(E)), .7, axis=0, mode='nearest'); q = tube(E, .04, 5); L.append(gear('hemS', (q[0], q[1], to_rect(q[2] * [.2, 1], G(*BAN))), None, bone='head', pbr=(.95, 0)))
    # trójkąt chusty na piersi
    jc = Caster([shirt, b1, b2, neck]); u = np.linspace(-1, 1, 11); Y = np.linspace(7.75, 6.15, 9); hw = np.interp(Y, [6.15, 7.4, 7.75], [.05, .98, .92]); X = u[None] * hw[:, None]; YY = np.repeat(Y[:, None], 11, 1); h = jc.hit(np.stack([X, YY, X * 0 + 4], -1), np.array([0, 0, -1.])); z = fill(h[..., 2]); z = np.maximum(nd.gaussian_filter(z, 1.1), z) + .05
    gg = grid(np.stack([X, YY, z], -1), np.stack([X * .22 + .5, (8.9 - YY) / 3.2], -1)); w = np.outer(smooth(7.0, 7.7, gg[0][:, 1]), bone_w(1, 'neck01')[0]) + np.outer(1 - smooth(7.0, 7.7, gg[0][:, 1]), bone_w(1, 'spine01')[0]); L.append(Part('bib', gg[0], fix_winding(gg[0], gg[1], np.array([0, 7, -3.])), to_rect(gg[2], G(*BAN)), w, pbr=(.95, 0)))
    # zamek z obu stron rozpiętej kurtki, pasek
    both = Caster([upper, shirt, pants]); bt = strap(Caster([pants, shirt]), 1.9, 2.25, .05, G(*LE), n=36); L.append(gear('belt', (bt[0], fix_winding(bt[0], bt[1], np.array([0, 2.1, .15])), bt[2]), Caster([pants]), ('root', 'spine05', 'spine04', 'pelvis'), pbr=(.45, 0)))
    return p, [head, neck, hands, ey, shirt, upper, pants, boots, c1, c2, b1, b2] + L


# ================================================================ DRESY: ortalionowy dres z lat 90., białe adidasy, kominiarka z otworami na oczy
def two_bars(c):
    """adidasy: na zdjęciu buta są po trzy ciemne paski z każdej strony – najniższy (od czubka) zamalowany bielą, zostają dwa"""
    from PIL import Image, ImageDraw
    im = Image.new('L', c.shape[1::-1]); d = ImageDraw.Draw(im)
    for q in (((266, 710), (328, 688), (380, 684), (388, 710), (330, 722), (280, 736)), ((604, 682), (702, 696), (758, 680), (762, 702), (704, 722), (602, 708))): d.polygon(q, fill=255)
    c = c.copy(); c[156:222, 274:322] = c[190:222, 262:274].mean((0, 1))  # znak producenta na podeszwie
    m = nd.gaussian_filter(np.asarray(im) / 255., 1.5)[..., None]; return c * (1 - m) + np.array([.80, .77, .75]) * m


def dresy(A):
    p = mh.shape({**mh.macro(age='young', muscle=0.55, weight=0.42, height=0.62, ideal=0.75), 'eyes/l-eye-height2-decr': 0.2, 'eyes/r-eye-height2-decr': 0.2})
    face = head_skin(p, 'skin_young_caucasian_male.jpg', 'eyebrow011', brow_color=0x3a2718); A.put(HEAD, crop_of(face, C_HEAD), rough=.52)
    lum = crop_of(face, C_HANDS).mean(-1); gl = lum - nd.gaussian_filter(lum, 9); A.put(HANDS, np.clip(rgb(0x202024) * (1 + 3.5 * gl + .12 * noise(lum.shape, 3, 2))[..., None], 0, 1), rough=.6)
    P0 = mh.Proxy('outfit_male_casualsuit02'); F = outfit_field(P0, p); VI, TE, WH = 0x35235c, 0x1d6f6c, 0xd2d1d8

    def paint(src, sh, pants, s):
        X, Y, Z, nx, ny, nz = F; ax = np.abs(X); w = .2 * noise(s, 30, 4) + .5 * noise(s, 9, 5); crinkle = np.clip(sh * .8 + w * .35, -1, 1); col = lambda c, a=.30: np.clip(rgb(c) * (1 + a * crinkle + .03 * weave(s, 3))[..., None], 0, 1)
        out = col(VI); S0, E0, W0 = (mh.joint(p, q) for q in ('upperarm01.L', 'lowerarm01.L', 'wrist.L'))
        chev = 4.75 + .42 * ax; arm = ax > 2.05 + .10 * (6.6 - Y); body = ~arm & ~pants
        put = lambda m, c, a=.30: np.where(m[..., None], col(c, a), out)
        out = put(body & (Y > chev + .28), TE); out = put(body & (np.abs(Y - chev - .14) < .14), WH, .16)
        # dwa białe paski na rękawach (grzbiet ramienia) i nogawkach (bok); nie trzy – to znak znanej marki
        t = np.clip((ax - S0[0]) / (E0[0] - S0[0]), 0, 1); t2 = np.clip((ax - E0[0]) / (W0[0] - E0[0]), 0, 1); zc = S0[2] + (E0[2] - S0[2]) * t + (W0[2] - E0[2]) * t2; stripe = lambda d: np.abs(np.abs(d) - .14) < .07
        out = put(~pants & ((ax > .95) & (Y > 6) | arm) & stripe(Z - zc) & (ny > .15), WH, .14)
        zl = np.interp(Y, [-7.4, -2.8, 1.75], [.17, .28, .02]); out = put(pants & (nx * np.sign(X) > .15) & stripe(Z - zl), WH, .14); return out
    P, low, lab = outfit_tex(A, 'outfit_male_casualsuit02', paint, nk=.8); T0, _ = mh.tris(P.f, P.fu); isl = lambda c, f: np.array([lab[q] in low for q in f[:, 0]])

    def puff(v):  # szeroki ortalion: luźne rękawy i nogawki, ściągnięte przy mankietach
        n = normals(v, T0); up = ~np.isin(lab, list(low)); y, ax = v[:, 1], np.abs(v[:, 0]); k = np.where(up, .13 * smooth(7.7, 7.0, y) * smooth(5.5, 5.0, ax) + .03, .04 + .15 * smooth(1.6, -1.0, y) * smooth(-7.35, -6.2, y)); return laplace(v + n * k[:, None], T0, 3, .45)
    upper = proxy_part('jacket', P, p, FULL, OUT, move=puff, faces=lambda c, f: ~isl(c, f), pbr=(.5, 0), keep=.8); pants = proxy_part('pants', P, p, FULL, OUT, move=puff, faces=isl, pbr=(.5, 0), keep=.8)
    S, boots = shoes(A, p, 'shoes_shoes05', 'outfit_shoes05.jpg', lambda c: np.clip((lambda c: np.where((c.max(-1) - c.min(-1) > .12)[..., None], c.mean(-1, keepdims=True) * np.array([.9, .55, 1.5]), c * 1.25 + .16))(two_bars(c)), 0, 1), keep=.4)
    ey, et = eyes(p, 'eyes_blue.png'); A.put(EYE, et[..., :3], rough=.12); el = mh.joint(p, 'eye.L'); yc = el[1]; ex = el[0] + .03
    one = lambda v, s: ((v[:, 0] - s * ex) / .245) ** 2 + ((v[:, 1] - yc - .01) / .185) ** 2; hole = lambda v: np.minimum(one(v, 1), one(v, -1))
    head = body_part('face', p, lambda c, uv: in_crop(uv, C_HEAD) & (hole(c) < 3.2) & (c[:, 2] > .5), C_HEAD, HEAD, pbr=(.5, 0))
    hands = body_part('gloves', p, lambda c, uv: in_crop(uv, C_HANDS) & (np.abs(c[:, 0]) > 2.5), C_HANDS, HANDS, pbr=(.6, 0), keep=.42); hands.skin = 0; hands.v = hands.v + normals(hands.v, hands.t) * .035

    KN, ZIP, COL, RIB, WR = (0, 0, 768, 330), (0, 340, 60, 300), (70, 340, 600, 120), (70, 470, 600, 70), (70, 550, 80, 40); g, H, sl = gear_sheet()
    kc, kh = knit((330, 768), 0x2b2b31); g[sl(KN)] = kc; H[sl(KN)] = kh
    y, x = np.mgrid[:300, :60]; tooth = ((y // 4) % 2 == (x > 30)); g[sl(ZIP)] = np.where(((np.abs(x - 30) < 11) & tooth)[..., None], rgb(0xf0f0f0), rgb(0x1c1038)); g[sl(COL)] = cloth(VI, (120, 600), noise((120, 600), 14, 3), .14, .04, .03); g[sl(COL)][8:20] = rgb(WH)
    y, x = np.mgrid[:70, :600]; rb = np.sin(x * TAU / 8); g[sl(RIB)] = np.clip(rgb(0x261845) * (1 + .3 * rb)[..., None], 0, 1); H[sl(RIB)] = rb * 1.5; g[sl(WR)] = rgb(0x4c4c57); A.put(GEAR, np.clip(g, 0, 1), nrm_from_height(H, .5))
    m1, m2 = head_shell(p, .085, lambda c: (~(hole(c) < 1.0) | (c[:, 2] < .6)) & (c[:, 1] > mh.joint(p, 'neck01')[1] - .3), None, G(*KN), 'mask', 'mask2', keep=.5)
    cm = Caster([m1, m2, head]); L = [rim_tube(cm, s * ex, yc + .01, .245, .185, .034, G(*WR)) for s in (1, -1)]
    base = Caster([upper]); both = Caster([upper, pants])
    # stójka wokół szyi i ściągacz w pasie
    an = np.linspace(0, TAU, 37); nc = Caster([m1, m2]); rows = []; d = np.stack([np.cos(an), 0 * an, np.sin(an)], 1); mv = m1.v[m1.t].mean(1); top = upper.v[np.abs(upper.v[:, 0]) < .5][:, 1].max(); print('dekolt', top, mh.joint(p, 'neck01')[1])
    for yy, o in ((-.75, .22), (-.45, .26), (-.1, .24), (.12, .23), (.28, .22), (.29, .12), (0, .05)):
        k = np.abs(mv[:, 1] - (top + max(yy, -.1))) < .15; cz = (mv[k, 2].max() + mv[k, 2].min()) / 2; c0 = np.array([0, top + max(yy, -.1), cz]); h = nc.hit(c0 + d * 3, -d); r = nd.gaussian_filter1d(np.linalg.norm(fill(h) - c0, axis=1), 1.6, mode='wrap'); f = np.clip(d[:, 2], 0, 1)
        P1 = c0 + d * (r + o)[:, None]; P1[:, 1] = top + yy - .30 * f; P1[:, 2] += .10 * f; rows.append(P1)
    gg = grid(np.array(rows), np.stack(np.meshgrid(np.linspace(0, 1, 37), np.linspace(1, 0, 7)), -1)); wk = smooth(top - .8, top + .3, gg[0][:, 1]) * .6; w = np.outer(wk, bone_w(1, 'neck01')[0]) + np.outer(1 - wk, bone_w(1, 'spine01')[0]); L.append(Part('collar', gg[0], gg[1], to_rect(gg[2], G(*COL)), w, pbr=(.5, 0)))
    L[-1].t = fix_side(L[-1].v, L[-1].t, 37 * 4); L.append(gear('zip', panel(Caster([upper, L[-1]]), 3, (1.62, top - .06, 22), 1, .04, G(*ZIP), lambda y: .10, sm=.6, thick=.05), base, TORSO, pbr=(.45, .3))); hm = strap(both, 1.5, 2.1, .03, G(*RIB), n=40, thick=.12); L.append(gear('hem', (hm[0], fix_winding(hm[0], hm[1], np.array([0, 1.5, .15])), hm[2]), both, ('root', 'spine05', 'spine04', 'pelvis'), pbr=(.92, 0)))
    return p, [head, m1, m2, hands, ey, upper, pants, boots] + L


if __name__ == '__main__':
    kind, out = sys.argv[1:3]; A = Atlas(); p, parts = {'skory': skory, 'dresy': dresy}[kind](A); finish(kind, out, parts, p, A, Pose(p))
