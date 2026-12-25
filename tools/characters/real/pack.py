"""Składa GLB gry: nowa siatka (2 poziomy szczegółów) + tekstury + szkielet i animacje z dotychczasowego pliku.
   python3 pack.py <folder roboczy> <wynik.glb> [stary.glb z animacjami]"""
import sys, json, io
import numpy as np
from PIL import Image
from scipy.spatial.transform import Rotation as Rot
import glb

src, dst = sys.argv[1:3]; old = sys.argv[3] if len(sys.argv) > 3 else None
m = json.load(open(src + '/mesh.json')); lod = json.load(open(src + '/lod.json')); B = open(src + '/mesh.bin', 'rb').read(); nb = len(m['bones'])
w = glb.Writer(); J = w.j; alpha = bool(m.get('alpha'))


def img(name, q, a=False, size=None):
    im = Image.open(f'{src}/{name}.png'); im = im if a else im.convert('RGB')
    if size: im = im.resize((size, size), Image.LANCZOS)
    b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=6); J.setdefault('images', []).append({'bufferView': w.view(b.getvalue()), 'mimeType': 'image/webp'})
    J.setdefault('textures', []).append({'extensions': {'EXT_texture_webp': {'source': len(J['images']) - 1}}, 'sampler': 0}); print(name, len(b.getvalue()) // 1024, 'KB'); return {'index': len(J['textures']) - 1}


J['samplers'] = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}]; J['extensionsUsed'] = J['extensionsRequired'] = ['EXT_texture_webp']
orm = img('orm', 80)
J['materials'] = [{'name': 'Postac', 'pbrMetallicRoughness': {'baseColorTexture': img('color', 86, alpha), 'metallicRoughnessTexture': orm, 'metallicFactor': 1, 'roughnessFactor': 1}, 'normalTexture': img('normal', 82), 'doubleSided': True}]
if alpha: J['materials'][0].update(alphaMode='MASK', alphaCutoff=0.35)


def mesh(level, skinned, bones):
    P, Nn, U, C, K, Wt, I = [], [], [], [], [], [], []; base = 0; held = {k: [] for k in m.get('held', [])}
    for p, l in zip(m['parts'], lod):
        o = p['off']; n = p['nv']
        def f(k):
            global_o = f.o; a = np.frombuffer(B, '<f4', n * k, global_o).reshape(n, k); f.o += n * k * 4; return a
        f.o = o; v, nr, uv, ao, wt = f(3), f(3), f(2), f(1), f(nb); idx = np.array(l['lod'][level], int); used, inv = np.unique(idx, return_inverse=True)
        for k, off in p.get('held', {}).items():
            f.o = off; hv, hn = f(3), f(3); held[k].append((base + np.arange(len(used)), hv[used] - v[used], hn[used] - np.round(nr[used] * 127) / 127))
        P.append(v[used]); Nn.append(nr[used]); U.append(uv[used]); C.append(ao[used]); K.append(np.full(len(used), p['skin'])); I.append(inv.reshape(-1) + base); base += len(used)
        q = np.argsort(-wt[used], 1)[:, :4]; ww = np.take_along_axis(wt[used], q, 1); ww = ww / ww.sum(1, keepdims=True); K8 = np.array(bones)[q]; K8[ww < 0.004] = 0; ww[ww < 0.004] = 0; iw = np.round(ww / ww.sum(1, keepdims=True) * 255).astype(int); iw[:, 0] += 255 - iw.sum(1); Wt.append((K8, iw))
    P, Nn, U, C, K, I = (np.concatenate(x) for x in (P, Nn, U, C, K, I)); A = {}
    A['POSITION'] = w.acc(P.astype(np.float32), 'VEC3', 34962, minmax=True); A['NORMAL'] = w.acc(np.round(Nn * 127).astype(np.int8), 'VEC3', 34962, norm=True)
    A['TEXCOORD_0'] = w.acc(np.clip(np.round(U * 65535), 0, 65535).astype(np.uint16), 'VEC2', 34962, norm=True)
    # kolor: R=G=B zaciemnienie (AO), A niewykorzystane; _SKIN: 1 = skóra (odcień zależny od gracza)
    A['COLOR_0'] = w.acc(np.round(np.repeat(C, 3, 1) * 255).astype(np.uint8), 'VEC3', 34962, norm=True); A['_SKIN'] = w.acc(K.astype(np.uint8)[:, None], 'SCALAR', 34962)
    if skinned: A['JOINTS_0'] = w.acc(np.concatenate([x[0] for x in Wt]).astype(np.uint8), 'VEC4', 34962); A['WEIGHTS_0'] = w.acc(np.concatenate([x[1] for x in Wt]).astype(np.uint8), 'VEC4', 34962, norm=True)
    tg = []
    for k, h in held.items(): i, dv, dn = (np.concatenate(x) for x in zip(*h)); on = np.abs(dv).max(1) > 1e-5; tg.append({'POSITION': w.sparse(base, i[on], dv[on]), 'NORMAL': w.sparse(base, i[on], dn[on])})
    ex = {'extras': {'targetNames': list(held)}} if tg else {}; tg = {'targets': tg} if tg else {}
    J.setdefault('meshes', []).append({'name': f'LOD{level}', **ex, 'primitives': [{**tg, 'attributes': A, 'indices': w.acc(I.astype(np.uint16 if base < 65535 else np.uint32), 'SCALAR', 34963), 'material': 0}]}); print(f'LOD{level}', base, 'w.', len(I) // 3, 'tr.')
    return len(J['meshes']) - 1


# ---------------------------------------------------------------- kwaterniony [x, y, z, w]
def qm(a, b):
    ax, ay, az, aw = np.moveaxis(a, -1, 0); bx, by, bz, bw = np.moveaxis(b, -1, 0); return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)
def qi(a): return a * np.array([-1, -1, -1, 1.0])
def qr(q, v): v = np.broadcast_to(v, q.shape[:-1] + (3,)); return qm(qm(q, np.concatenate([v, np.zeros(v.shape[:-1] + (1,))], -1)), qi(q))[..., :3]
def qft(a, b):
    a = a / np.linalg.norm(a, axis=-1, keepdims=True); b = b / np.linalg.norm(b, axis=-1, keepdims=True); q = np.concatenate([np.cross(a, b), 1 + (a * b).sum(-1, keepdims=True)], -1); return q / np.linalg.norm(q, axis=-1, keepdims=True)


if old:
    oj, ob = glb.read(old); nodes = [dict(n) for n in oj['nodes'] if 'mesh' not in n]; name = {n['name']: i for i, n in enumerate(nodes)}; root = [i for i, n in enumerate(nodes) if n['name'] in ('Police', 'Thief')][0]
    nodes[root]['children'] = [c for c in nodes[root]['children'] if c < len(nodes)]
    par = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}; pos0 = {}
    def wp(i): return np.array(nodes[i].get('translation', [0, 0, 0]), float) + (wp(par[i]) if i in par else 0)
    pos0 = {k: wp(i) for k, i in name.items()}; tgt = dict(pos0); tgt.update({k: np.array(v) for k, v in m['joints'].items()})
    for s in 'LR': tgt['UpperLeg_' + s] = np.array([tgt['UpperLeg_' + s][0], pos0['UpperLeg_' + s][1], 0])
    order = ['Hips', 'Spine', 'Chest', 'Neck', 'Head'] + [f'{b}_{s}' for s in 'LR' for b in ('UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot')]
    for k in order: i = name[k]; nodes[i]['translation'] = (tgt[k] - (tgt[nodes[par[i]]['name']] if par[i] != root else 0)).tolist()
    if 'grip' in m: nodes[name['Weapon_R']]['translation'] = m['grip']
    for k, (t, R) in m.get('frames', {}).items():  # v70: oś chwytu dłoni
        i = name['Hand_L' if k == 'Grip_L' else 'Hand_R']; nodes.append({'name': k, 'translation': t, 'rotation': Rot.from_matrix(np.array(R)).as_quat().tolist()}); nodes[i].setdefault('children', []).append(len(nodes) - 1)
    J['nodes'] = nodes; J['scenes'] = [{'nodes': [root]}]; J['scene'] = 0
    # animacje: rotacje bez zmian; w klipach z bronią ręce trafiają dokładnie tam, gdzie wcześniej (IK 2 kości)
    CTN = {5126: np.float32}; NC = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}
    def rd(k): a = oj['accessors'][k]; v = oj['bufferViews'][a['bufferView']]; return np.frombuffer(ob, CTN[a['componentType']], a['count'] * NC[a['type']], v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(a['count'], -1)
    J['animations'] = []; cache = {}
    def put(a, kind, mm=False):
        k = (a.tobytes(), kind)
        if k not in cache: cache[k] = w.acc(a if a.shape[1] > 1 else a[:, 0], kind, minmax=mm)
        return cache[k]
    for an in oj['animations']:
        tr = {}
        for c in an['channels']: s = an['samplers'][c['sampler']]; tr[(oj['nodes'][c['target']['node']]['name'], c['target']['path'])] = [rd(s['input'])[:, 0], rd(s['output']).astype(float), s.get('interpolation', 'LINEAR')]
        if an['name'].startswith('Weapon_') or an['name'] in ('Reload', 'Cuffed', 'Salute', 'Sit'):
            for s in 'LR':
                U, L, H = (tr.get((f'{b}_{s}', 'rotation')) for b in ('UpperArm', 'LowerArm', 'Hand'))
                if not (U and L) or len(U[0]) != len(L[0]): print('pominięto IK', an['name'], s, U and len(U[0]), L and len(L[0])); continue
                qH = H[1] if H and len(H[0]) == len(U[0]) else np.tile([0, 0, 0, 1.0], (len(U[0]), 1)) if not H else None
                if qH is None: print('pominięto IK (dłoń)', an['name']); continue
                a0, b0, c0 = (pos0[f'{b}_{s}'] for b in ('UpperArm', 'LowerArm', 'Hand')); a1, b1, c1 = (tgt[f'{b}_{s}'] for b in ('UpperArm', 'LowerArm', 'Hand')); qU, qL = U[1], L[1]; qUL = qm(qU, qL)
                E0 = a0 + qr(qU, b0 - a0); T = E0 + qr(qUL, c0 - b0); wr = qm(qUL, qH); l1, l2 = np.linalg.norm(b1 - a1), np.linalg.norm(c1 - b1); D = T - a1; d = np.linalg.norm(D, axis=1); dm = np.clip(d, abs(l1 - l2) + 1e-3, (l1 + l2) * 0.998); u = D / d[:, None]
                pole = E0 - a0; pole = pole - u * (pole * u).sum(1, keepdims=True); pole /= np.linalg.norm(pole, axis=1, keepdims=True) + 1e-9; x = (dm ** 2 + l1 ** 2 - l2 ** 2) / (2 * dm); y = np.sqrt(np.maximum(l1 ** 2 - x ** 2, 0)); E1 = a1 + u * x[:, None] + pole * y[:, None]; T1 = a1 + u * dm[:, None]
                q1 = qm(qft(qr(qU, b1 - a1), E1 - a1), qU); fw = qr(qm(q1, qL), c1 - b1); q2 = qm(qft(fw, T1 - E1), qm(q1, qL)); U[1], L[1] = q1, qm(qi(q1), q2); h = qm(qi(q2), wr)
                if H: H[1] = h
                else: tr[(f'Hand_{s}', 'rotation')] = [U[0], h, 'LINEAR']
        S, C = [], []
        for (n, path), (t, v, ip) in tr.items():
            if n not in name: continue
            if np.ptp(v, axis=0).max() < 1e-5: t, v = t[[0, -1]] if len(t) > 1 else t, v[[0, -1]] if len(v) > 1 else v  # stały tor
            S.append({'input': put(t.astype(np.float32)[:, None], 'SCALAR', True), 'output': put(v.astype(np.float32), 'VEC4' if path == 'rotation' else 'VEC3'), 'interpolation': ip}); C.append({'sampler': len(S) - 1, 'target': {'node': name[n], 'path': path}})
        J['animations'].append({'name': an['name'], 'samplers': S, 'channels': C})
    ji = [name[k] for k in order]; ib = np.tile(np.eye(4), (len(ji), 1, 1))
    for i, k in enumerate(order): ib[i, 3, :3] = -tgt[k]
    J['skins'] = [{'joints': ji, 'inverseBindMatrices': w.acc(ib.reshape(-1, 16).astype(np.float32), 'MAT4'), 'skeleton': name['Hips']}]; bones = [order.index(b) for b in m['bones']]
    for l in (0, 1): J['nodes'].append({'name': f'LOD{l}', 'mesh': mesh(l, True, bones), 'skin': 0}); J['nodes'][root]['children'].append(len(J['nodes']) - 1)
else:
    J['nodes'] = [{'name': f'LOD{l}', 'mesh': mesh(l, False, [0] * nb)} for l in (0, 1)]; J['scenes'] = [{'nodes': [0, 1]}]; J['scene'] = 0
w.save(dst); print(dst, len(w.bin) // 1024, 'KB')
