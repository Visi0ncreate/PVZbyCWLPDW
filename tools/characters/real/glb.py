"""Minimalny zapis/odczyt GLB (numpy)."""
import json, struct
import numpy as np

CT = {np.dtype(np.float32): 5126, np.dtype(np.uint16): 5123, np.dtype(np.uint32): 5125, np.dtype(np.uint8): 5121, np.dtype(np.int16): 5122, np.dtype(np.int8): 5120}


def read(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n]); o = 20 + n
    return j, b[o + 8:o + 8 + struct.unpack('<I', b[o:o + 4])[0]]


class Writer:
    def __init__(self): self.j = {'asset': {'version': '2.0', 'generator': 'PVZ tools/characters/real'}, 'accessors': [], 'bufferViews': []}; self.bin = bytearray()

    def view(self, data, target=None):
        while len(self.bin) % 4: self.bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(data)}
        if target: v['target'] = target
        self.bin += data; self.j['bufferViews'].append(v); return len(self.j['bufferViews']) - 1

    def acc(self, a, kind, target=None, norm=False, minmax=False):
        a = np.ascontiguousarray(a); pad = a
        if a.ndim == 2 and a.shape[1] * a.itemsize % 4 and target == 34962:  # wiersz wyrównany do 4 bajtów
            st = -(-a.shape[1] * a.itemsize // 4) * 4; pad = np.zeros((len(a), st // a.itemsize), a.dtype); pad[:, :a.shape[1]] = a
        d = {'bufferView': self.view(pad.tobytes(), target), 'componentType': CT[a.dtype], 'count': len(a), 'type': kind}
        if pad is not a: self.j['bufferViews'][-1]['byteStride'] = pad.shape[1] * a.itemsize
        if norm: d['normalized'] = True
        if minmax: q = a.reshape(len(a), -1); d['min'], d['max'] = [float(x) for x in q.min(0)], [float(x) for x in q.max(0)]
        self.j['accessors'].append(d); return len(self.j['accessors']) - 1

    def sparse(self, n, idx, a):
        """VEC3 pełen zer, w którym niezerowe są tylko wiersze idx (morph dłoni)"""
        q = np.zeros((n, 3), np.float32); q[idx] = a; d = {'componentType': 5126, 'count': n, 'type': 'VEC3', 'min': q.min(0).tolist(), 'max': q.max(0).tolist()}
        d['sparse'] = {'count': len(idx), 'indices': {'bufferView': self.view(idx.astype(np.uint16).tobytes()), 'componentType': 5123}, 'values': {'bufferView': self.view(np.ascontiguousarray(a, np.float32).tobytes())}}
        self.j['accessors'].append(d); return len(self.j['accessors']) - 1

    def save(self, path):
        while len(self.bin) % 4: self.bin.append(0)
        self.j['buffers'] = [{'byteLength': len(self.bin)}]
        s = json.dumps(self.j, separators=(',', ':')).encode(); s += b' ' * (-len(s) % 4)
        open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(s) + len(self.bin)) + struct.pack('<II', len(s), 0x4E4F534A) + s + struct.pack('<II', len(self.bin), 0x004E4942) + bytes(self.bin))
