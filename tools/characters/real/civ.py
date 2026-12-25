"""Przechodnie i postacie z misji (v66): zestaw części w jednym pliku client/models/civ.glb.
   4 sylwetki (m1, m2 – mężczyźni, f1, f2 – kobiety) × ubrania × fryzury × dodatki; gra składa z nich postać i barwi (client/js/people.js).
   MH_DATA=<ara3d-data>/assets python3 civ.py <folder roboczy>   (potem civ_simplify.mjs i civ_pack.py – patrz README.md)"""
from multiprocessing import Pool
from build import *
from crews import knit, outfit_field

# ---------------------------------------------------------------- jeden atlas 2048×2048 dla wszystkich (1 materiał = szybkie rysowanie)
CLOTH = {k: (i % 5 * 409 + 2, i // 5 * 408 + 2, 405, 404) for i, k in enumerate(['m_tee', 'm_shirt', 'm_hoodie', 'm_jacket', 'm_suit', 'm_work', 'f_tee', 'f_shirt', 'f_dress', 'f_suit'])}
FACE = {b: (i * 280, 818, 278, 518) for i, b in enumerate(['m1', 'm2', 'f1', 'f2'])}
SKIN = {b: (1122 + i % 2 * 386, 818 + i // 2 * 386, 384, 384) for i, b in enumerate(['m1', 'm2', 'f1', 'f2'])}
HAIRS = ['short02', 'short04', 'short03', 'short01', 'long01', 'ponytail01', 'bob02', 'rehmanpolanski_hair_bun_brown']
HAIR = {k: (2 + i % 4 * 280, 1340 + i // 4 * 280, 276, 276) for i, k in enumerate(HAIRS)}
SHOES = {k: (1122 + i * 242, 1592, 238, 238) for i, k in enumerate(['shoes02', 'shoes04', 'shoes03'])}
EYES = {b: (1122 + i * 98, 1836, 94, 94) for i, b in enumerate(['m1', 'm2', 'f1', 'f2'])}
KNIT, TWILL, BEARD, GOAT = (1520, 1836, 250, 94), (1774, 1836, 130, 94), (2, 1902, 270, 142), (276, 1902, 270, 142)
SW = {k: (1912 + i % 4 * 32, 1840 + i // 4 * 32, 28, 28) for i, k in enumerate(['white', 'dark', 'metal', 'lens'])}
C_JAW = (0.70, 0.52, 0.93, 0.80)  # wycinek UV z brodą i wąsami (dobierany w beard_uv)

# klasa barwienia wierzchołka (kolejność jak PARTS w client/js/people.js)
SKIN_, HAIR_, SHIRT, PANTS, SHOE, ACCENT, PLAIN, SCALP = range(8)


def macro(sex, age, muscle, weight, height, ideal):
    """jak mh.macro, ale także dla kobiet"""
    out = {k.replace('caucasian-male', f'caucasian-{sex}').replace('universal-male', f'universal-{sex}').replace('/male-', f'/{sex}-'): v for k, v in mh.macro(age, muscle, weight, height, ideal).items()}
    miss = [k for k in out if k not in mh.TARGETS]; assert not miss, miss
    return out


CALM = {'expression/units/caucasian/mouth-corner-puller': .10, 'expression/units/caucasian/eyebrows-left-up': .25, 'expression/units/caucasian/eyebrows-right-up': .25}  # spokojna twarz zamiast zmarszczonych brwi
BODY = {
    'm1': dict(sex='male', shape=dict(age='young', muscle=.52, weight=.46, height=.42, ideal=.6), extra={**CALM, 'chin/chin-prominent-incr': .2, 'nose/nose-hump-incr': .2}, skin='skin_young_caucasian_male.jpg', brow='eyebrow011', eyes='eyes_brownlight.png'),
    'm2': dict(sex='male', shape=dict(age=.45, muscle=.5, weight=.72, height=.5, ideal=.45), extra={**CALM, 'head/head-square': .4, 'nose/nose-hump-incr': .4, 'nose/nose-scale-horiz-incr': .3, 'stomach/stomach-pregnant-incr': .22}, skin='skin_middleage_caucasian_male.jpg', brow='eyebrow008', eyes='eyes_grey.png'),
    'f1': dict(sex='female', shape=dict(age='young', muscle=.45, weight=.44, height=.5, ideal=.75), extra={**CALM}, skin='skin_young_caucasian_female.jpg', brow='eyebrow001', eyes='eyes_green.png'),
    'f2': dict(sex='female', shape=dict(age=.45, muscle=.45, weight=.66, height=.46, ideal=.5), extra={**CALM, 'head/head-round': .4, 'nose/nose-scale-horiz-incr': .2}, skin='skin_middleage_caucasian_female.jpg', brow='eyebrow001', eyes='eyes_blue.png'),
}
OUTFITS = {
    'm': {'tee': ('outfit_male_casualsuit04', 'm_tee'), 'shirt': ('outfit_male_casualsuit03', 'm_shirt'), 'hoodie': ('outfit_male_casualsuit02', 'm_hoodie'), 'jacket': ('outfit_male_casualsuit05', 'm_jacket'), 'suit': ('outfit_toigo_male_double-breasted_suit', 'm_suit'), 'work': ('outfit_male_worksuit01', 'm_work')},
    'f': {'tee': ('outfit_female_casualsuit01', 'f_tee'), 'shirt': ('outfit_female_elegantsuit01', 'f_shirt'), 'dress': ('outfit_toigo_halter_dress_midi', 'f_dress'), 'suit': ('outfit_toigo_female_double-breasted_suit', 'f_suit'), 'hoodie': ('outfit_male_casualsuit02', 'm_hoodie'), 'jacket': ('outfit_male_casualsuit05', 'm_jacket')},
}
HAIR_OF = {'m': {'short': 'short02', 'crop': 'short04', 'side': 'short03', 'curly': 'short01'}, 'f': {'long': 'long01', 'pony': 'ponytail01', 'bob': 'bob02', 'bun': 'rehmanpolanski_hair_bun_brown'}}
SHOE_OF = {'m': {'tee': 'shoes02', 'hoodie': 'shoes02', 'work': 'shoes04', 'jacket': 'shoes04', 'shirt': 'shoes03', 'suit': 'shoes03'}, 'f': {'tee': 'shoes02', 'hoodie': 'shoes02', 'jacket': 'shoes04', 'shirt': 'shoes02', 'suit': 'shoes03', 'dress': 'shoes02'}}


neck_y = lambda p: mh.joint(p, 'head')[1] - .07


def islands(P, v):
    import scipy.sparse.csgraph as cs, scipy.sparse as sp
    t, _ = mh.tris(P.f, P.fu); e = np.concatenate([t[:, :2], t[:, 1:]]); return cs.connected_components(sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v),) * 2))[1]


def tint_faces(P, name, v):
    """klasa barwienia każdej ściany ubrania"""
    lab = islands(P, v); low = np.array([v[lab == l][:, 1].min() < -4.6 for l in range(lab.max() + 1)]); out = np.where(low[lab[P.f[:, 0]]], PANTS, SHIRT); u = P.uv[P.fu].mean(1); x, y = u[:, 0], 1 - u[:, 1]
    if 'double-breasted' in name:
        out[(x > .42) & (x < .73) & (y < .15)] = PLAIN; out[(x > .47) & (x < .60) & (y > .15) & (y < .30) & (np.abs(v[P.f].mean(1)[:, 0]) < .6)] = ACCENT; out[(x > .78) & (y < .24)] = PLAIN
    if 'casualsuit05' in name:  # koszula pod kurtką
        big = max(set(lab), key=lambda l: (lab == l).sum()); lap = min(set(lab), key=lambda l: (lab == l).sum()); fl = lab[P.f[:, 0]]; out[(fl != big) & (fl != lap) & (out == SHIRT)] = ACCENT
    if 'female_elegantsuit01' in name: out[(x < .765) & (y < .57)] = PANTS; out[v[P.f].mean(1)[:, 1] < -.6] = PANTS  # spódnica w kolorze dołu
    if 'dress' in name: out[:] = SHIRT
    if 'worksuit' in name:
        out[:] = PANTS; out[(x > .3) & (x < .7) & (y < .32)] = SHIRT; out[(y < .20) & (x < .3)] = PLAIN; out[(y > .84) & (x > .38) & (x < .56)] = PLAIN
    return out


def cloth_tex(A, name, rect):
    """szara (do barwienia) tkanina: fałdy z mapy normalnych, splot i szwy; bez znaczków z oryginalnych tekstur"""
    P = mh.Proxy(name); n = 1024; mk = mask_of(P.uv, P.fu, n); v = P.fit(mh.shape(macro('male', 'young', .5, .5, .5, .5))); cls = tint_faces(P, name, v); im = Image.new('L', (n, n), 255); d = ImageDraw.Draw(im)
    for f, k in zip(P.fu, cls): d.polygon([(P.uv[i, 0] * n, (1 - P.uv[i, 1]) * n) for i in f], fill=int(k), outline=int(k))
    cl = np.asarray(im); ext = 'jpg' if os.path.exists(f'{mh.DATA}/textures/{name}_dye.jpg') else 'png'; dye = load(f'{name}_dye.{ext}', (n, n))[..., :3].mean(-1)
    nr = load(f'{name}_normal.jpg', (n, n))[..., :3] if os.path.exists(f'{mh.DATA}/textures/{name}_normal.jpg') else np.tile(np.array([.5, .5, 1], np.float32), (n, n, 1))
    nr = np.where(mk[..., None], nr, (.5, .5, 1)).astype(np.float32); s = (n, n)
    if np.abs(nr[mk & (cl == SHIRT)][:, :2] - .5).mean() < .012 and 'suit' in name and 'double' not in name or 'dress' in name:  # gładkie koszulki i sukienka: miękkie fałdy
        y, x = np.mgrid[:n, :n]; wx = noise(s, 90, 21) * 26; wy = noise(s, 110, 22) * 26; r = nd.map_coordinates(noise(s, 46, 23), [y * .55 + wy + 40, x + wx + 40], order=1, mode='reflect'); hgt = nd.gaussian_filter(-np.abs(r), 6) * 3.2; fn = nrm_from_height(hgt.astype(np.float32), .9); k = (mk & (cl == SHIRT))[..., None]; nr = np.where(k, fn, nr).astype(np.float32)
    sh = np.clip(relief(nr, mk, 9), -1, 1)
    plain = np.clip(.86 * (1 + .20 * sh + .05 * weave(s, 3) + .04 * noise(s, 50, 4)), 0, 1); c = plain.copy(); jeans = cl == PANTS
    if 'casualsuit' in name and 'sport' not in name: hp = dye / max(dye[jeans].mean(), .1); c = np.where(jeans, np.clip(.72 * hp * (1 + .16 * sh + .06 * weave(s, 5)), 0, 1), c)  # przetarcia i szwy dżinsów
    if name in ('outfit_male_casualsuit03', 'outfit_female_elegantsuit01'):  # cienkie prążki koszuli, stonowane
        k = (cl == SHIRT) & mk; q = dye / max(dye[k].mean(), .1); c = np.where(k, np.clip(plain * (1 + .28 * np.clip(q - 1, -1, 1)), 0, 1), c)
    if 'worksuit' in name: q = dye / max(dye[jeans].mean(), .1); c = np.where(mk & (cl != SHIRT), np.clip(.8 * q * (1 + .12 * sh), 0, 1), c)
    if 'double-breasted' in name or 'dress' in name: q = dye / max(dye[mk & (cl == SHIRT)].mean(), .1); c = np.where(mk, np.clip(.84 * q ** 1.4 * (1 + .16 * sh), 0, 1), c)
    c = bleed(c, mk); nr = bleed(nr, mk); A.put(rect, np.repeat(c[..., None], 3, -1), nr); return P


FRINGE = {'short03': 9, 'bob02': .62}  # grzywka zasłaniała oko: poniżej brwi włosy z przodu znikają


def hair_tex(A, h, rect):
    n = 'hair_' + h + '_dye.png'; im = load(n, (1024, 1024)); a = im[..., 3]; lum = im[..., :3].mean(-1); k = a > .5; lum = bleed(lum, k); m = lum[k].mean(); lum = np.clip(.62 + (lum - m) * .75, .12, 1); src = np.concatenate([np.repeat(lum[..., None], 3, -1), np.clip(a * 1.8, 0, 1)[..., None]], -1)
    if h in FRINGE:
        sex = 'male' if h.startswith('short') else 'female'; p = mh.shape(macro(sex, 'young', .5, .5, .5, .5)); X, Y, Z = (nd.zoom(q, .5, order=1) for q in outfit_field(mh.Proxy('hair_' + h), p)[:3]); yc = mh.joint(p, 'eye.L')[1]; cut = yc + .44 + .035 * noise(X.shape, 9, 7) + .12 * np.abs(X)
        src[..., 3] *= 1 - smooth(.05, -.05, Y - cut) * smooth(.75, .95, Z) * smooth(FRINGE[h] + .06, FRINGE[h] - .02, np.abs(X))
    A.put(rect, src, nrm_from_height(nd.gaussian_filter(lum, 1.2), 2.2))


def with_cls(p, c): p.cls = np.full(len(p.v), c); return p


def cloth_part(p, sex, outfit, body):
    name, rect = OUTFITS[sex][outfit]; P = mh.Proxy(name); v = P.fit(p); cls = tint_faces(P, name, v); v = v + normals(v, mh.tris(P.f, P.fu)[0]) * (.06 if outfit == 'dress' else .012); f, fu = P.f, P.fu; t0 = np.concatenate([cls, cls])
    t = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]); u = np.concatenate([fu[:, [0, 1, 2]], fu[:, [0, 2, 3]]]); ok = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2]); t, u, t0 = t[ok], u[ok], t0[ok]
    vv, uv, w, c, tt, o = [], [], [], [], [], 0
    for k in np.unique(t0):  # każda klasa ma własne wierzchołki, więc kolor nie rozlewa się na sąsiednią część
        a = unweld(v, t[t0 == k], u[t0 == k], P.uv, P.weights()); vv.append(a[0]); tt.append(a[1] + o); uv.append(rect_uv(a[2], FULL, CLOTH[rect])); w.append(a[3]); c.append(np.full(len(a[0]), k)); o += len(a[0])
    q = Part('outfit.' + outfit, np.concatenate(vv), np.concatenate(tt), np.concatenate(uv), np.concatenate(w)); q.cls = np.concatenate(c); q.tris = (1750, 420); return q, P


bare = lambda body, outfit: body[0] == 'f' and outfit in ('dress', 'shirt')
sock = lambda p: mh.joint(p, 'foot.L')[1] + .05  # przy gołych nogach but kończy się w kostce, bez skarpety


def skin_part(p, body, outfit, P, S):
    """odsłonięta skóra: szyja, dłonie, ręce, nogi – bez ścian schowanych pod ubraniem i butami"""
    hide = np.zeros(len(p), bool); hide[P.delete] = True; sh = np.zeros(len(p), bool); sh[S.delete] = True; hide |= sh & (p[:, 1] < sock(p) - .12 if bare(body, outfit) else True); f, fu = mh.FACES, mh.FUV; uv = mh.UV[fu].mean(1); up = p[f].mean(1)[:, 1] > neck_y(p) - .6; m = ~hide[f].all(1) & ~OUTER & (~up | TRUNK); t, u = mh.tris(f[m], fu[m]); a = unweld(p, t, u, mh.UV, mh.W)
    q = with_cls(Part('skin.' + outfit, a[0], a[1], rect_uv(a[2], FULL, SKIN[body]), a[3]), SKIN_); q.tris = (650 if outfit != 'dress' else 950, 130); return q


def outer_faces():
    """ściany głowy z największej wyspy UV – bez wnętrza ust, które po uproszczeniu siatki przebijało przez policzki"""
    import scipy.sparse.csgraph as cs, scipy.sparse as sp
    fu = mh.FUV; e = np.concatenate([fu[:, [0, 1]], fu[:, [1, 2]], fu[:, [2, 3]]]); lab = cs.connected_components(sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(mh.UV),) * 2))[1][fu[:, 0]]; m = in_crop(mh.UV[fu].mean(1), C_HEAD); k = {l: int(((lab == l) & m).sum()) for l in set(lab[m])}; tot = {l: int((lab == l).sum()) for l in set(lab) - {max(k, key=k.get)}}; return lab == max(k, key=k.get), lab == max(tot, key=tot.get)


OUTER, TRUNK = outer_faces()


def beard_part(p, kind, rect, crop):
    f, fu = mh.FACES, mh.FUV; c = p[f].mean(1); mo = mh.joint(p, 'oris05'); uv = mh.UV[fu]; m = np.array(in_crop(mh.UV[fu].mean(1), crop)) & (c[:, 1] < mo[1] + .42) & (c[:, 1] > mo[1] - 1.5) & (c[:, 2] > .15) & ~((np.linalg.norm((c - mo) * [.8, 2.4, 0], axis=1) < .16))
    t, u = mh.tris(f[m], fu[m]); a = unweld(p, t, u, mh.UV, mh.W); v = a[0] + normals(a[0], a[1]) * .028; q = with_cls(Part('beard.' + kind, v, a[1], rect_uv(a[2], crop, rect), a[3]), HAIR_); q.tris = (420, 90); return q


def beard_tex(A, p, kind, rect, crop):
    n = 2048; F = uv_field(p, n); x, y, z = np.abs(F[..., 0]), F[..., 1], F[..., 2]; mo, up = mh.joint(p, 'oris05'), mh.joint(p, 'oris01'); my = (mo[1] + up[1]) / 2; st = nd.gaussian_filter(noise((n, n), 1.3, 5), .5); st /= st.std(); g = noise((n, n), 7, 8)
    lip = np.exp(-((y - my) / .085) ** 2 - (x / .30) ** 4 * 1.0)
    if kind == 'full': jaw = my + .02 + .62 * smooth(.45, 1.0, x); a = smooth(jaw + .12, jaw - .10, y) * smooth(my - 1.25, my - .95, y); mus = smooth(.30, .16, np.abs(y - my - .17 + .25 * x ** 1.6)) * smooth(.52, .36, x); a = np.maximum(a, mus * .95)
    else: a = smooth(.42, .28, x) * smooth(my - .02, my - .12, y) * smooth(my - 1.0, my - .75, y); a = np.maximum(a, smooth(.16, .09, np.abs(y - my - .15 + .22 * x ** 1.6)) * smooth(.45, .33, x) * .95)
    a = np.nan_to_num(a * (1 - np.clip(lip * 1.6, 0, 1))); a = np.clip(a * 1.02 + (.30 * st + .12 * g) * smooth(0, .25, a) * smooth(1.1, .55, a), 0, 1); c = np.clip(.70 + .20 * st + .08 * g, .2, 1); s = (slice(int(crop[1] * n), int(crop[3] * n)), slice(int(crop[0] * n), int(crop[2] * n))); A.put(rect, np.concatenate([np.repeat(c[..., None], 3, -1), a[..., None]], -1)[s])


def beard_crop(p):
    mo = mh.joint(p, 'oris05'); f, fu = mh.FACES, mh.FUV; c = p[f].mean(1); m = in_crop(mh.UV[fu].mean(1), C_HEAD) & (c[:, 1] < mo[1] + .35) & (c[:, 1] > mo[1] - 1.3) & (c[:, 2] > .3); u = mh.UV[np.unique(fu[m])]; return (u[:, 0].min() - .004, 1 - u[:, 1].max() - .004, u[:, 0].max() + .004, 1 - u[:, 1].min() + .004)


def hat_parts(p, face):
    """czapka z daszkiem i zimowa: obrys głowy z promieni, więc pasuje do każdej sylwetki"""
    yc = mh.joint(p, 'eye.L')[1]; hc = Caster([face]); cz = .35; an = np.linspace(0, TAU, 37); D = np.stack([np.cos(an), 0 * an, np.sin(an)], 1); top = face.v[:, 1].max(); out = []
    ln = lambda k0, k1: yc + k0 + (k1 - k0) * smooth(.75, -.75, np.sin(an))  # dolny brzeg: przód wyżej, tył niżej

    def shell(lo, off, rows, crown):
        y0 = lo; R = []
        for k in range(rows):
            q = k / (rows - 1); y = y0 + (top - .02 - y0) * np.sin(q * np.pi / 2) ** 1.05; o = np.stack([0 * an, np.minimum(y, top - .10), 0 * an + cz], 1); h = hc.hit(o + D * 3, -D); r = np.linalg.norm(fill(h) - o, axis=1); r = nd.gaussian_filter1d(r, 1.0, mode='wrap'); R.append((y, r))
        base = np.maximum(R[0][1], R[1][1]); P = []
        for k, (y, r) in enumerate(R): q = k / (rows - 1); rr = np.maximum(r, base * np.sqrt(np.clip(1 - q ** 2.6, 0, 1))) * (1 - smooth(.90, 1.0, q)) + off; rr = rr if k < rows - 1 else rr * 0 + .02; P.append(np.stack([np.cos(an) * rr, y + crown * smooth(.2, 1, q), np.sin(an) * rr + cz], 1))
        return np.array(P)

    def add(name, G0, rect, cls, w='head', tr=(400, 90)):
        t = fix_winding(G0[0], G0[1], np.array([0, yc + .3, cz])); q = with_cls(Part(name, G0[0], t, to_rect(G0[2], rect), bone_w(len(G0[0]), w)), cls); q.tris = tr; out.append(q)
    uvg = lambda nv, nu, ku=1, kv=1: np.stack(np.meshgrid(np.linspace(0.01, .99, nu) * ku, np.linspace(.98, .02, nv) * kv), -1)
    P = shell(ln(.50, .02), .06, 9, .14); add('hat.cap', grid(P, uvg(9, 37)), TWILL, ACCENT)
    a = np.linspace(np.pi * .20, np.pi * .80, 15); ring0 = np.stack([np.interp(a, an, P[0][:, i]) for i in range(3)], 1); rows = []
    for k in np.linspace(0, 1, 4): e = np.sin((a - a[0]) / (a[-1] - a[0]) * np.pi) ** .6 * .95 * k; rows.append(ring0 + np.stack([np.cos(a) * e * .25, .03 - .26 * k - .10 * np.cos(a) ** 2 * k, e], 1))
    b = np.array(rows); g = grid(b, uvg(4, 15)); q = Part('hat.cap', g[0], g[1], to_rect(g[2], TWILL), bone_w(len(g[0]), 'head')); n = np.cross(q.v[q.t[:, 1]] - q.v[q.t[:, 0]], q.v[q.t[:, 2]] - q.v[q.t[:, 0]]); q.t = q.t if n[:, 1].sum() > 0 else q.t[:, ::-1]; q = with_cls(q, ACCENT); q.tris = (84, 24); out.append(q)
    B = shell(ln(.42, -.12), .07, 9, .16); add('hat.beanie', grid(B, uvg(9, 37)), KNIT, ACCENT)
    cuff = np.array([B[0] + np.stack([np.cos(an) * o, 0 * an + y, np.sin(an) * o], 1) for y, o in ((-.02, -.03), (-.04, .05), (.12, .08), (.30, .06), (.32, -.02))]); add('hat.beanie', grid(cuff, uvg(5, 37)), KNIT, ACCENT, tr=(288, 60)); return out


def glasses_part(p, face):
    e = mh.joint(p, 'eye.L'); hc = Caster([face]); P = []; z0 = np.nanmax(hc.hit(np.array([[s * e[0], e[1] + d, 5] for s in (1, -1) for d in (.24, -.2)]), [0, 0, -1.])[:, 2]) + .06
    for s in (1, -1):
        th = np.linspace(0, TAU, 17); rim = np.stack([s * (e[0] + .02) + np.cos(th) * .235, e[1] - .02 + np.sin(th) * .17, z0 - .05 * np.abs(np.cos(th) * .5 + .5) * (1 if s > 0 else 1)], 1); P.append(tube(rim, .018, 4))
        side = hc.hit(np.array([[s * 3, e[1] + .02, z] for z in (.95, .5, .1)]), [-s * 1., 0, 0])[:, 0]; x = s * (np.nanmax(np.abs(side)) + .02); P.append(tube(np.array([[s * (e[0] + .25), e[1] + .03, z0 - .06], [x, e[1] + .05, .95], [x, e[1] + .04, .25], [x * .98, e[1] - .12, .05]]), .016, 4))
    P.append(tube(np.array([[-.08, e[1] + .03, z0], [0, e[1] + .06, z0 + .03], [.08, e[1] + .03, z0]]), .018, 4)); o = 0; v, t = [], []
    for a in P: v.append(a[0]); t.append(a[1] + o); o += len(a[0])
    v = np.concatenate(v); q = with_cls(Part('glasses', v, np.concatenate(t), np.tile(to_rect(np.array([[.5, .5]]), SW['dark']), (len(v), 1)), bone_w(len(v), 'head')), PLAIN); q.tris = (260, 40); return q


def pack_part(p, cloth):
    base = Caster([cloth]); a = np.linspace(0, TAU, 21); rows = []; back = np.nanmin(base.hit(np.array([[x, y, -4] for x in (-.5, 0, .5) for y in (3.2, 4.2, 5.2)]), [0, 0, 1.])[:, 2])
    for q in np.linspace(0, 1, 9): e = np.sin(np.clip(min(q, 1 - q) * 3.4 + .03, 0, 1) * np.pi / 2); c, s = np.cos(a), np.sin(a); k = (np.abs(c) ** 3.6 + np.abs(s) ** 3.6) ** (-1 / 3.6); rows.append(np.stack([c * k * 1.30 * (.35 + .65 * e), 2.5 + q * 3.2 + 0 * a, back - .55 + s * k * .62 * (.25 + .75 * e)], 1))
    g = grid(np.array(rows), np.stack(np.meshgrid(np.linspace(0, 1, 21), np.linspace(1, 0, 9)), -1)); L = [(g[0], fix_winding(g[0], g[1], np.array([0, 4, back - .55])), to_rect(g[2], TWILL))]
    for s in (1, -1):  # szelki po ubraniu: spód, przód, bark, tył
        path = []
        for y in np.linspace(3.1, 5.35, 7): path.append(base.hit(np.array([s * (1.02 + .12 * np.sin((y - 3.1) * 1.3)), y, 4]), np.array([0, 0, -1.])) + [0, 0, .10])
        for z in (.55, .2, -.2, -.55): path.append(base.hit(np.array([s * 1.02, 9, z]), np.array([0, -1., 0])) + [0, .10, 0])
        path.append(np.array([s * .95, 5.2, back - .1])); path = np.array([q for q in path if np.isfinite(q).all()]); path = nd.gaussian_filter1d(path, .7, axis=0, mode='nearest'); W = np.array([.17, 0, 0]); d = unit(np.gradient(path, axis=0)); n = unit(np.cross(np.array([1., 0, 0]), d)) * -1; n = np.where((n * (path - [0, 3.8, 0])).sum(1, keepdims=True) > 0, n, -n)
        R = np.stack([path - W - n * .05, path - W + n * .03, path + W + n * .03, path + W - n * .05], 1); g = grid(R, np.stack(np.meshgrid(np.linspace(.1, .4, 4), np.linspace(0, 1, len(path))), -1)); L.append((g[0], fix_winding(g[0], g[1], np.array([s * 1.02, 4, 0])), to_rect(g[2], TWILL)))
    o = 0; v, t, uv = [], [], []
    for a in L: v.append(a[0]); t.append(a[1] + o); uv.append(a[2]); o += len(a[0])
    v = np.concatenate(v); q = with_cls(Part('pack', v, np.concatenate(t), np.concatenate(uv), base.weights(v, 10, ('spine', 'clavicle'))), ACCENT); q.tris = (460, 120); return q


# kierunki rąk w spoczynku jak w human.glb – klipy (machanie, siedzenie, celowanie) pasują bez zmian
ARM, FORE = np.array([.102, -.238, -.02]), np.array([.06, -.24, .04])
CIV = {'Hips': 'Bone', 'Spine': 'spine', 'Chest': 'chest', 'Neck': 'neck', 'Head': 'head', **{f'{a}_{s}': f'{b}{s}' for s in 'LR' for a, b in (('UpperArm', 'upperarm'), ('LowerArm', 'forearm'), ('Hand', 'hand'), ('UpperLeg', 'thigh'), ('LowerLeg', 'shin'), ('Foot', 'foot'))}}


def ambient_first(parts): return ambient(parts, n=40)[0]


def main(out):
    os.makedirs(out, exist_ok=True); A = Atlas(); A.c[..., 3] = 1
    for sx in OUTFITS.values():
        for name, r in sx.values(): cloth_tex(A, name, CLOTH[r])
    for h, r in HAIR.items(): A.put(r, np.zeros((4, 4, 4), np.float32)); hair_tex(A, h, r)
    for s, r in SHOES.items():
        P = mh.Proxy('shoes_' + s); im = load(f'outfit_{s}.jpg', (512, 512))[..., :3].mean(-1); mk = mask_of(P.uv, P.fu, 512); q = (im - np.median(im[mk])) / max(im[mk].std(), .05); im = .62 + .11 * np.clip(q, -2, 2); A.put(r, np.repeat(bleed(np.clip(im, .12, 1), mk)[..., None], 3, -1))
    k, h = knit((188, 500), 0xd8d8d8, 16); A.put(KNIT, k, nrm_from_height(h, .6)); A.put(TWILL, cloth(0xdadada, (188, 260), 0, 0, .10, .04))
    for q, c in (('white', 0xf0eee8), ('dark', 0x18181a), ('metal', 0xb8bcc2), ('lens', 0x30363c)): A.put(SW[q], np.tile(rgb(c), (4, 4, 1)))
    groups = [rig_map(b) for b in mh.BONES]; gb = sorted(CIV); M = np.array([[g.get(b, 0) for b in gb] for g in groups]); meta = {'bones': [CIV[b] for b in gb], 'bodies': {}, 'parts': []}; B = bytearray(); crop = None
    for body, D in BODY.items():
        sx = body[0]; p = mh.shape({**macro(D['sex'], **D['shape']), **{k: v for k, v in D['extra'].items() if k in mh.TARGETS}}); print(body, [k for k in D['extra'] if k not in mh.TARGETS])
        img = head_skin(p, D['skin'], D['brow'], brow_color=0x3a2a1e); lum = img.mean(-1); hn = nrm_from_height(nd.gaussian_filter(lum, .8) - nd.gaussian_filter(lum, 6), 4.0); A.put(FACE[body], crop_of(img, C_HEAD), crop_of(hn, C_HEAD)); A.put(SKIN[body], img); A.put(EYES[body], load(D['eyes'], (256, 256))[..., :3])
        head = with_cls(body_part('head', p, lambda c, uv: OUTER & in_crop(uv, C_HEAD), C_HEAD, FACE[body]), SKIN_); head.tris = (1750, 220); yc = mh.joint(p, 'eye.L')[1]; line = np.interp(head.v[:, 2], [-.7, -.2, .3, 1.1], [-.25, .32, .50, .90]); head.cls[head.v[:, 1] > yc + line] = SCALP; P = mh.Proxy('eyes_low-poly'); ey = with_cls(proxy_part('head', P, p, FULL, EYES[body]), PLAIN); ey.tris = (100, 20); L = [head, ey]
        for h, a in HAIR_OF[sx].items(): q = with_cls(proxy_part('hair.' + h, mh.Proxy('hair_' + a), p, FULL, HAIR[a]), HAIR_); q.tris = (1250 if h == 'bob' else 900, 190); L.append(q)
        yc = mh.joint(p, 'eye.L')[1]; under = 'short04' if sx == 'm' else 'ponytail01'; cut = lambda c, f: c[:, 1] < yc + .55 - .45 * smooth(.9, -.9, c[:, 2]); q = with_cls(proxy_part('hair.under', mh.Proxy('hair_' + under), p, FULL, HAIR[under], faces=cut), HAIR_); q.tris = (500, 130); L.append(q)
        clothes = {}
        for o in OUTFITS[sx]:
            c, P = cloth_part(p, sx, o, body); S = mh.Proxy('shoes_' + SHOE_OF[sx][o]); clothes[o] = c; L += [c, skin_part(p, body, o, P, S)]; s = with_cls(proxy_part('outfit.' + o, S, p, FULL, SHOES[SHOE_OF[sx][o]], faces=(lambda c, f: c[:, 1] < sock(p)) if bare(body, o) else None), SHOE); s.tris = (380, 80); L.append(s)
        L += hat_parts(p, head); L.append(glasses_part(p, head)); L.append(pack_part(p, clothes['hoodie']))
        if sx == 'm':
            if crop is None: crop = beard_crop(p); print('broda uv', crop); beard_tex(A, p, 'full', BEARD, crop); beard_tex(A, p, 'goatee', GOAT, crop)
            L += [beard_part(p, 'full', BEARD, crop), beard_part(p, 'goatee', GOAT, crop)]
        pose = Pose(p, arm=ARM, fore=FORE, curl=(.35, .5, .35)); ground = min(q.v[:, 1].min() for q in L if q.name.startswith('outfit.')); J = {CIV[k]: v for k, v in pose.J.items()}
        J.update(spine=mh.joint(p, 'spine03') * [0, 1, 0], chest=mh.joint(p, 'spine01') * [0, 1, 0], neck=mh.joint(p, 'neck01'), head=mh.joint(p, 'head')); meta['bodies'][body] = {'joints': {k: ((np.asarray(v) - [0, ground, 0]) * .1).round(4).tolist() for k, v in J.items()}, 'top': float((head.v[:, 1].max() - ground) * .1)}
        jobs = []
        for q in L:  # zaciemnienie (AO): każda część względem głowy, ubrania z jej zestawu i samej siebie
            o = q.name.split('.')[-1]; mates = [x for x in L if x is not q and (x.name == 'head' or (o in clothes and x.name.split('.')[-1] == o) or (o not in clothes and x.name.endswith('.tee')))]; jobs.append(([Part('', x.v, x.t, None, None) for x in [q] + mates],))
        with Pool(4) as pool: AO = pool.starmap(ambient_first, jobs)
        for q, ao in zip(L, AO):
            v = (pose(q.v, q.w) - [0, ground, 0]) * .1; n = np.nan_to_num(normals(v, q.t)); a = np.clip(.36 + .72 * ao, 0, 1); w = q.w @ M; e = {'name': f'{body}.{q.name}', 'tris': q.tris, 'nv': len(v), 'nt': len(q.t), 'off': len(B)}
            for arr in (v.astype('<f4'), n.astype('<f4'), q.uv.astype('<f4'), a.astype('<f4'), q.cls.astype('<f4'), w.astype('<f4'), q.t.astype('<u4')): B += arr.tobytes()
            meta['parts'].append(e)
        print(body, 'wzrost', meta['bodies'][body]['top'], len(L), 'części')
    A.save(out); open(f'{out}/mesh.bin', 'wb').write(B); json.dump(meta, open(f'{out}/mesh.json', 'w')); print(len(B) >> 20, 'MB')


if __name__ == '__main__': main(sys.argv[1])
