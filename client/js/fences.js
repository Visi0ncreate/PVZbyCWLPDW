// v45: płoty z shared/fences.js: przęsła (karta z przezroczystą teksturą, jeden atlas na 5 rodzajów), słupki, podmurówka i słupki furtek.
import * as THREE from 'three';
import { Geo, WHITE, cbox } from './geo.js';
import { lam } from './materials.js';
import { fenceTexture, FENCE_ROWS, FENCE_PAD } from './textures.js';

const C = (h) => new THREE.Color(h);
// co ile słupek (m), grubość i wysokość słupka, kolor, podmurówka (wysokość), wysokość przęsła, słupki furtki [grubość, kolor]
const STYLE = [
  { step: 2.4, t: 0.1, h: 1.22, col: C(0xdcd6c8), base: 0, card: 1.2, gate: [0.16, C(0xe9e4d8)] },
  { step: 2.2, t: 0.12, h: 1.3, col: C(0x5a3d26), base: 0.14, card: 1.26, gate: [0.2, C(0x4a3220)] },
  { step: 2.5, t: 0.07, h: 1.34, col: C(0x2f4438), base: 0.22, card: 1.3, gate: [0.12, C(0x26382e)] },
  { step: 3.2, t: 0.34, h: 1.38, col: C(0xb8a48c), base: 0.3, card: 1.34, gate: [0.42, C(0xb8a48c)] },
  { step: 3.0, t: 0.15, h: 1.25, col: C(0x7b6048), base: 0, card: 1.2, gate: [0.24, C(0x6a5039)] },
];
const BASE = C(0xa9a59b), CAP = C(0x6f6a62);

export function buildFenceMeshes(root, map) {
  const card = new Geo(), solid = new Geo(), posts = new Set();
  const lift = new Map(map.towns.map((t) => [t.plateau, 0.16])); // trawnik działki leży 16 cm nad ulicą
  for (const s of map.fenceSegs) {
    const S = STYLE[s.style], len = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), ux = (s.x1 - s.x0) / len, uz = (s.z1 - s.z0) / len, y = s.y + (s.style === 4 ? 0 : lift.get(s.y) || 0);
    const v0 = 1 - (s.style + 1 - FENCE_PAD) / FENCE_ROWS, v1 = 1 - (s.style + FENCE_PAD) / FENCE_ROWS, u1 = Math.max(1, Math.round(len / 2 * 4) / 4);
    card.quad([s.x0, y, s.z0], [s.x1, y, s.z1], [s.x1, y + S.card, s.z1], [s.x0, y + S.card, s.z0], [-uz, 0, ux], [[0, v0], [u1, v0], [u1, v1], [0, v1]], WHITE);
    const n = Math.max(1, Math.round(len / S.step));
    for (let k = 0; k <= n; k++) {
      const x = s.x0 + ux * len * k / n, z = s.z0 + uz * len * k / n, gate = (s.gate === 1 && k === 0) || (s.gate === 2 && k === n), key = `${Math.round(x * 5)}:${Math.round(z * 5)}`;
      if (posts.has(key)) continue; posts.add(key);
      const t = gate ? S.gate[0] : S.t, h = S.h + (gate ? 0.18 : 0); cbox(solid, x, y - 0.1, z, t, h + 0.1, t, gate ? S.gate[1] : S.col);
      if (s.style === 3 || gate) cbox(solid, x, y + h, z, t + 0.08, 0.06, t + 0.08, CAP);
    }
    if (S.base) { const c = s.style === 1 ? S.col : BASE; cbox(solid, (s.x0 + s.x1) / 2, y - 0.1, (s.z0 + s.z1) / 2, ux ? len : 0.12, S.base + 0.1, ux ? 0.12 : len, c); }
  }
  const put = (g, m) => { if (g.empty) return; const o = new THREE.Mesh(g.build(), m); o.castShadow = o.receiveShadow = true; o.userData.cull = 'prop'; root.add(o); };
  put(card, lam({ map: fenceTexture(), alphaTest: 0.4, side: THREE.DoubleSide })); put(solid, lam());
}
