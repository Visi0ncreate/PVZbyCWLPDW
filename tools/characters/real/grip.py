"""v70: dłonie zaciśnięte na przedmiocie. Kości palców nie ma w szkielecie gry, więc zaciśnięta dłoń to druga wersja tych samych
   wierzchołków (morph w pliku GLB: melee – prawa pięść na trzonku, pistol – prawa na chwycie, long – prawa na chwycie, lewa pod łożem).
   Wynikiem jest też oś chwytu (węzły Grip_R / Grip_L): Z – wzdłuż trzonka w stronę kciuka, Y – od nadgarstka do kostek palców."""
import numpy as np
from scipy.optimize import minimize
import mh
from kit import unit, rot

mul = lambda A, B: np.concatenate([A[:, :3] @ B[:, :3], (A[:, :3] @ B[:, 3] + A[:, 3])[:, None]], 1)
about = lambda R, c: np.concatenate([R, (c - R @ c)[:, None]], 1)
ap = lambda A, v: A[:, :3] @ v + A[:, 3]
# zgięcia palców: (kostka, środek, koniec) dla palca 2 (wskazujący) i 3–5
SHAPES = {'melee': dict(idx=(1.05, 1.45, .75), rest=(1.12, 1.5, .8), r=.17), 'gun': dict(idx=(.62, .75, .35), rest=(1.12, 1.4, .75), r=.19), 'under': dict(idx=(.62, 1.05, .5), rest=(.7, 1.08, .55), r=.27)}


def hand(p, pose, q, kind):
    """macierze kości palców dłoni q dla kształtu kind + oś chwytu (początek, Y, Z) w pozie A"""
    s = SHAPES[kind]; J = lambda b, e='head': mh.joint(p, f'{b}.{q}', e); H = pose.M[f'wrist.{q}']; W = J('wrist'); a, b = J('finger2-1'), J('finger5-1'); pn = unit(np.cross(a - W, b - W))
    if pn @ (J('finger1-3', 'tail') - (a + b) / 2) < 0: pn = -pn
    u = unit((a + b) / 2 - W); pn = unit(pn - u * (pn @ u)); M, K = {}, {}
    for f in range(2, 6):
        A = np.concatenate([np.eye(3), np.zeros((3, 1))], 1); c = [J(f'finger{f}-{k}') for k in (1, 2, 3)] + [J(f'finger{f}-3', 'tail')]; ax = unit(np.cross(c[1] - c[0], pn)); K[f] = [c[0]]
        for k in range(3): A = mul(A, about(rot(ax, (s['idx'] if f == 2 else s['rest'])[k] + (.06 * (f - 3) if k == 0 and f > 2 else 0)), c[k])); M[f'finger{f}-{k + 1}'] = A; K[f].append(ap(A, c[k + 1]))
    # trzonek: oś przez zgięte palce, w kole wyznaczonym przez człony palców 3–5 i dłoń
    z = unit((K[3][1] - K[5][1]) + (K[3][2] - K[5][2])); z = z if z @ (a - b) > 0 else -z; C = np.mean([(K[f][0] + K[f][1] + K[f][2] + K[f][3]) / 4 for f in (3, 4, 5)], 0)
    y = unit(u - z * (u @ z)); w = unit(pn - z * (pn @ z) - y * (pn @ y)); i2 = (K[2][1] - C) @ z; r = s['r']
    c1, c2, c3, c4 = J('finger1-1'), J('finger1-2'), J('finger1-3'), J('finger1-3', 'tail'); fx = pn if np.cross(pn, c4 - c2) @ (b - a) > 0 else -pn
    tip, mid = {'melee': (C + z * (i2 - .10) + w * (r + .19) + y * .12, C + z * (i2 + .02) + w * (r + .1) - y * .12), 'gun': (C + z * (i2 + .06) + w * (r + .09) + y * .32, C + z * (i2 + .1) + w * (r + .08) + y * .02),
                'under': (C + z * (i2 + .12) + w * (r + .1) + y * .1, C + z * (i2 + .16) + w * r * .6 - y * .2)}[kind]
    def thumb(x):
        n = np.linalg.norm(x[:3]); A1 = about(rot(x[:3], n) if n > 1e-6 else np.eye(3), c1); A2 = mul(A1, about(rot(fx, x[3]), c2)); return A1, A2, mul(A2, about(rot(fx, x[4]), c3))
    def cost(x): A = thumb(x); return ((ap(A[2], c4) - tip) ** 2).sum() * 2 + ((ap(A[1], c3) - mid) ** 2).sum() + .012 * (x[:3] ** 2).sum() + .3 * (np.clip(-x[3:], 0, 9) ** 2).sum() + .3 * (np.clip(x[3:] - 1.1, 0, 9) ** 2).sum()
    x = minimize(cost, np.array([0, 0, 0, .3, .3]), method='Powell', options=dict(maxiter=4000)).x
    for k, A in enumerate(thumb(x)): M[f'finger1-{k + 1}'] = A
    print(kind, q, 'kciuk', np.round(x, 2), 'blad', round(cost(x), 4), 'promien', [round(float(np.linalg.norm(np.cross(j - C, z))), 3) for f in (3, 4) for j in K[f]])
    return {f'{k}.{q}': mul(H, A) for k, A in M.items()}, (C, y, z)


def grips(p, pose):
    """→ {nazwa: pose.A z zaciśniętymi palcami}, {węzeł: (położenie względem nadgarstka [dm], macierz obrotu)}"""
    out, frame = {}, {}
    for name, sides in {'melee': {'R': 'melee'}, 'pistol': {'R': 'gun'}, 'long': {'R': 'gun', 'L': 'under'}}.items():
        M = dict(pose.M)
        for q, kind in sides.items():
            m, (C, y, z) = hand(p, pose, q, kind); M.update(m); H = pose.M[f'wrist.{q}']; key = {'melee': 'Grip_R', 'gun': 'Grip_Gun', 'under': 'Grip_L'}[kind]
            Y, Z = H[:, :3] @ y, H[:, :3] @ z; frame[key] = (ap(H, C) - pose.J[f'Hand_{q}'], np.stack([np.cross(Y, Z), Y, Z], 1))
        out[name] = np.stack([M[b] for b in mh.BONES])
    return out, frame
