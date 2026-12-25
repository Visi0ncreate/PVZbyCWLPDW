"""Podmienia napis na kamizelce w gotowym client/models/police.glb bez budowania całej postaci (nie trzeba danych MakeHuman).
Użycie: python3 label.py [POLICE]. Układ etykiet jest taki sam jak w build.py (label(VB…), label(VF…))."""
import io, json, os, struct, sys
from PIL import Image, ImageDraw, ImageFont
TEXT = sys.argv[1] if len(sys.argv) > 1 else 'POLICE'; F = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../client/models/police.glb')
b = open(F, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n]); B = b[28 + n:]
tex = J['textures'][J['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]['extensions']['EXT_texture_webp']['source']; view = J['images'][tex]['bufferView']
raw = [B[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in J['bufferViews']]
im = Image.open(io.BytesIO(raw[view])).convert('RGB'); d = ImageDraw.Draw(im)
for x, y, w, h, sz in ((428, 96, 300, 78, 62), (206, 118, 138, 38, 28)):
    x += 1280; y += 1044; d.rounded_rectangle([x, y, x + w, y + h], 5, fill=(226, 230, 232)); d.rounded_rectangle([x + 3, y + 3, x + w - 3, y + h - 3], 4, outline=(150, 156, 160), width=1)
    d.text((x + w / 2, y + h / 2), TEXT, font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', sz), fill=(18, 28, 58), anchor='mm')
o = io.BytesIO(); im.save(o, 'WEBP', quality=90, method=6); raw[view] = o.getvalue()
out = b''
for v, r in zip(J['bufferViews'], raw): out += b'\0' * (-len(out) % 4); v.update(byteOffset=len(out), byteLength=len(r)); out += r
out += b'\0' * (-len(out) % 4); J['buffers'][0]['byteLength'] = len(out); j = json.dumps(J, separators=(',', ':'), ensure_ascii=False).encode(); j += b' ' * (-len(j) % 4)
open(F, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(out)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(out), b'BIN\0') + out); print(len(b), '→', os.path.getsize(F))
