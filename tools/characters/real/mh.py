"""Czytanie danych MakeHuman (CC0) z paczki npm `ara3d-data`: ciało bazowe, kształty (targets), ubrania (proxy)."""
import gzip, json, struct, os
import numpy as np

DATA = os.environ.get('MH_DATA', 'assets')
TYPES = {'Uint8Array': np.uint8, 'Int8Array': np.int8, 'Uint16Array': np.uint16, 'Int16Array': np.int16, 'Uint32Array': np.uint32, 'Float32Array': np.float32}


def pack(name):
    d = gzip.decompress(open(os.path.join(DATA, name), 'rb').read())
    assert d[:4] == b'MHP1'
    n = struct.unpack('<I', d[4:8])[0]
    j = json.loads(d[8:8 + n])
    return j['meta'], {a['name']: np.frombuffer(d, TYPES[a['type']], a['length'], 8 + n + a['offset']) for a in j['arrays']}


META, BASE = pack('base.pack')
P0 = BASE['positions'].reshape(-1, 3).astype(np.float64)
FACES = BASE['faceVerts'].reshape(-1, 4).astype(int)
FUV = BASE['faceUVs'].reshape(-1, 4).astype(int)
UV = BASE['uvs'].reshape(-1, 2).astype(np.float64)
BONES = [b['name'] for b in META['bones']]
W = np.zeros((len(P0), len(BONES)))
for _i in range(len(P0)):
    a, b = BASE['wOff'][_i], BASE['wOff'][_i + 1]
    W[_i, BASE['wBone'][a:b]] = BASE['wVal'][a:b]
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)

_tm, _ta = pack('targets.pack')
TARGETS = _tm['targets']


def target(name):
    off, n, scale = TARGETS[name]
    s = slice(off, off + n)
    idx = np.cumsum(_ta['idx'][s].astype(int))
    d = np.stack([(_ta[c + 'lo'][s].astype(np.uint16) | (_ta[c + 'hi'][s].astype(np.uint16) << 8)).astype(np.int16) for c in "xyz"], 1)
    d = np.cumsum(d.astype(np.int64), 0).astype(np.int16) * scale  # kolejne różnice
    return idx, d


def shape(mix):
    """Kształt = baza + suma ważonych targetów."""
    p = P0.copy()
    for name, w in mix.items():
        if w:
            i, d = target(name)
            p[i] += d * w
    return p


def macro(age='young', muscle=0.5, weight=0.5, height=0.5, ideal=0.5):
    """Mieszanka makro dla białego mężczyzny (suwaki 0..1 jak w MakeHuman)."""
    def tri(v, lo, mid, hi):
        return {k: w for k, w in {lo: max(0, 1 - 2 * v), mid: 1 - abs(2 * v - 1), hi: max(0, 2 * v - 1)}.items() if w > 1e-6}
    ages = {'young': 1} if age == 'young' else {'young': 1 - age, 'old': age}
    out = {}
    for a, wa in ages.items():
        out[f'macrodetails/caucasian-male-{a}'] = wa
        for m, wm in tri(muscle, 'minmuscle', 'averagemuscle', 'maxmuscle').items():
            for k, wk in tri(weight, 'minweight', 'averageweight', 'maxweight').items():
                w = wa * wm * wk
                out[f'macrodetails/universal-male-{a}-{m}-{k}'] = w
                h = f'macrodetails/height/male-{a}-{m}-{k}-' + ('maxheight' if height > 0.5 else 'minheight')
                out[h] = abs(height - 0.5) * 2 * w
                q = f'macrodetails/proportions/male-{a}-{m}-{k}-' + ('idealproportions' if ideal > 0.5 else 'uncommonproportions')
                out[q] = abs(ideal - 0.5) * 2 * w
    miss = [k for k in out if k not in TARGETS and out[k]]
    if miss: print('brak targetów:', miss)
    return {k: v for k, v in out.items() if k in TARGETS}


def joint(p, bone, end='head'):
    return p[META['joints'][f'{bone}____{end}']].mean(0)


class Proxy:
    """Ubranie / buty / włosy dopasowane do kształtu ciała (format mhclo)."""
    def __init__(self, name):
        self.meta, a = pack(f'proxies/{name}.pack')
        n = self.meta['vertexCount']
        self.refs = a['refs'].reshape(n, 3).astype(int)
        self.w = a['weights'].reshape(n, 3).astype(np.float64)
        self.off = a['offsets'].reshape(n, 3).astype(np.float64)
        self.sizes = a['faceSizes'].astype(int)
        self.uv = a['uvs'].reshape(-1, 2).astype(np.float64)
        self.delete = a['deleteVerts'].astype(int) if 'deleteVerts' in a else np.zeros(0, int)
        fv, fu = a['faceVerts'].astype(int), a['faceUVs'].astype(int)
        if len(fv) == 4 * len(self.sizes): self.f, self.fu = fv.reshape(-1, 4), fu.reshape(-1, 4)
        else:
            o = np.concatenate([[0], np.cumsum(self.sizes)[:-1]])
            q = lambda v: np.stack([v[o + np.minimum(k, self.sizes - 1)] for k in range(4)], 1)
            self.f, self.fu = q(fv), q(fu)

    def fit(self, p):
        s = np.ones(3)
        for k in range(3):
            a, b, d = self.meta['scale'][k]
            s[k] = abs(p[int(a), k] - p[int(b), k]) / d
        return (p[self.refs] * self.w[..., None]).sum(1) + self.off * s

    def weights(self):
        w = (W[self.refs] * np.maximum(self.w, 0)[..., None]).sum(1)
        return w / np.maximum(w.sum(1, keepdims=True), 1e-9)


def tris(f, fu):
    """Czworokąty → trójkąty (zdegenerowane odpadają)."""
    t = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]); u = np.concatenate([fu[:, [0, 1, 2]], fu[:, [0, 2, 3]]])
    ok = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])
    return t[ok], u[ok]
