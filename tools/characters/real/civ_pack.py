"""Składa client/models/civ.glb z części przechodniów. python3 civ_pack.py <folder roboczy> <wynik.glb>
   Każda część = siatka z dwoma zestawami indeksów (blisko, daleko) na wspólnych wierzchołkach; pozycje w 0,1 mm (int16);
   _AP = [zaciemnienie 0..255, klasa barwienia]."""
import sys, json, io
import numpy as np
from PIL import Image
import glb

src, dst = sys.argv[1:3]; m = json.load(open(src + '/mesh.json')); lod = json.load(open(src + '/lod.json')); B = open(src + '/mesh.bin', 'rb').read(); nb = len(m['bones']); w = glb.Writer(); J = w.j


def img(name, q, alpha, size):
    im = Image.open(f'{src}/{name}.png'); im = (im if alpha else im.convert('RGB')).resize((size, size), Image.LANCZOS); b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=6, exact=True); J.setdefault('images', []).append({'bufferView': w.view(b.getvalue()), 'mimeType': 'image/webp'})
    J.setdefault('textures', []).append({'extensions': {'EXT_texture_webp': {'source': len(J['images']) - 1}}, 'sampler': 0}); print(name, len(b.getvalue()) // 1024, 'KB'); return {'index': len(J['textures']) - 1}


J['samplers'] = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}]; J['extensionsUsed'] = J['extensionsRequired'] = ['EXT_texture_webp', 'KHR_mesh_quantization']
J['materials'] = [{'name': 'Civ', 'pbrMetallicRoughness': {'baseColorTexture': img('color', 86, True, 2048), 'metallicFactor': 0, 'roughnessFactor': .8}, 'normalTexture': img('normal', 88, False, 1024), 'doubleSided': True, 'alphaMode': 'MASK', 'alphaCutoff': .4}]
J['meshes'], J['nodes'] = [], []; tot = [0, 0]
for p, (near, far) in zip(m['parts'], lod):
    o, n = p['off'], p['nv']; a = []
    for k in (3, 3, 2, 1, 1, nb): a.append(np.frombuffer(B, '<f4', n * k, o).reshape(n, k)); o += n * k * 4
    v, nr, uv, ao, cls, wt = a; near, far = np.array(near, int), np.array(far, int); used = np.unique(np.concatenate([near, far])); remap = np.zeros(n, int); remap[used] = np.arange(len(used)); v, nr, uv, ao, cls, wt = (x[used] for x in (v, nr, uv, ao, cls, wt))
    q = np.argsort(-wt, 1)[:, :4]; ww = np.take_along_axis(wt, q, 1); ww = ww / ww.sum(1, keepdims=True); q = np.where(ww < .004, 0, q); ww[ww < .004] = 0; iw = np.round(ww / ww.sum(1, keepdims=True) * 255).astype(int); iw[:, 0] += 255 - iw.sum(1)
    A = {'POSITION': w.acc(np.round(v * 1e4).astype(np.int16), 'VEC3', 34962, minmax=True), 'NORMAL': w.acc(np.round(nr * 127).astype(np.int8), 'VEC3', 34962, norm=True), 'TEXCOORD_0': w.acc(np.clip(np.round(uv * 65535), 0, 65535).astype(np.uint16), 'VEC2', 34962, norm=True),
         '_AP': w.acc(np.concatenate([np.round(ao * 255), cls], 1).astype(np.uint8), 'VEC2', 34962), 'JOINTS_0': w.acc(q.astype(np.uint8), 'VEC4', 34962), 'WEIGHTS_0': w.acc(iw.astype(np.uint8), 'VEC4', 34962, norm=True)}
    J['meshes'].append({'name': p['name'], 'primitives': [{'attributes': A, 'indices': w.acc(remap[i].astype(np.uint16), 'SCALAR', 34963), 'material': 0} for i in (near, far)]}); J['nodes'].append({'name': p['name'], 'mesh': len(J['meshes']) - 1, 'extras': {'part': p['name']}}); tot[0] += len(used); tot[1] += 1
J['scenes'] = [{'nodes': list(range(len(J['nodes']))), 'extras': {'bones': m['bones'], 'bodies': m['bodies']}}]; J['scene'] = 0; w.save(dst); print(dst, len(w.bin) // 1024, 'KB', tot)
