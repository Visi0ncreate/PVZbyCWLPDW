// v45: płoty z shared/fences.js: przęsła (karta z przezroczystą teksturą, jeden atlas na 5 rodzajów), słupki, podmurówka i słupki furtek.
import * as THREE from 'three';
import { Geo, WHITE, cbox } from './geo.js';
import { lam } from './materials.js';
import { smashOf } from '/shared/smash.js';
import { FENCE_STEP } from '/shared/fences.js';
import { fenceTexture, FENCE_ROWS, FENCE_PAD } from './textures.js';

const C = (h) => new THREE.Color(h);
// grubość i wysokość słupka, kolor, podmurówka (wysokość), wysokość przęsła, słupki furtki [grubość, kolor]
const STYLE = [
  { t: 0.1, h: 1.22, col: C(0xdcd6c8), base: 0, card: 1.2, gate: [0.16, C(0xe9e4d8)] },
  { t: 0.12, h: 1.3, col: C(0x5a3d26), base: 0.14, card: 1.26, gate: [0.2, C(0x4a3220)] },
  { t: 0.07, h: 1.34, col: C(0x2f4438), base: 0.22, card: 1.3, gate: [0.12, C(0x26382e)] },
  { t: 0.34, h: 1.38, col: C(0xb8a48c), base: 0.3, card: 1.34, gate: [0.42, C(0xb8a48c)] },
  { t: 0.15, h: 1.25, col: C(0x7b6048), base: 0, card: 1.2, gate: [0.24, C(0x6a5039)] },
];
const BASE = C(0xa9a59b), CAP = C(0x6f6a62);

// podmurówka albo deska przy ziemi wzdłuż odcinka o dowolnym kierunku
function rail(geo, s, ux, uz, len, y, h, col) {
  const i0 = geo.p.length; cbox(geo, 0, y, 0, len, h, 0.12, col);
  const mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2, turn = (a, k, x, z) => { const u = a[k], v = a[k + 2]; a[k] = x + u * ux - v * uz; a[k + 2] = z + u * uz + v * ux; };
  for (let k = i0; k < geo.p.length; k += 3) { turn(geo.p, k, mx, mz); turn(geo.n, k, 0, 0); }
}

export function buildFenceMeshes(root, map) {
  // v66: siatki w kawałkach mapy; ids = numer przęsła każdego czworokąta (breakables.js chowa wyłamane przęsła)
  const cells = [new Map(), new Map()], posts = new Set(), fence0 = smashOf(map).fence0;
  const geo = (k, x, z) => { const c = `${Math.floor(x / 260)},${Math.floor(z / 260)}`; if (!cells[k].has(c)) cells[k].set(c, Object.assign(new Geo(), { ids: [] })); return cells[k].get(c); };
  const own = (g, id) => { while (g.ids.length < g.p.length / 18) g.ids.push(id); };
  const lift = new Map(map.towns.map((t) => [t.plateau, 0.16])); // trawnik działki leży 16 cm nad ulicą
  for (const s of map.fenceSegs) {
    const S = STYLE[s.style], len = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), ux = (s.x1 - s.x0) / len, uz = (s.z1 - s.z0) / len, y = s.y + (s.style === 4 ? 0 : lift.get(s.y) || 0);
    const v0 = 1 - (s.style + 1 - FENCE_PAD) / FENCE_ROWS, v1 = 1 - (s.style + FENCE_PAD) / FENCE_ROWS, u1 = Math.max(1, Math.round(len / 2 * 4) / 4);
    const n = Math.max(1, Math.round(len / FENCE_STEP[s.style]));
    for (let k = 0; k < n; k++) {
      const p = [s.x0 + ux * len * k / n, s.z0 + uz * len * k / n], q = [s.x0 + ux * len * (k + 1) / n, s.z0 + uz * len * (k + 1) / n], g = geo(0, p[0], p[1]), a = u1 * k / n, b = u1 * (k + 1) / n;
      g.quad([p[0], y, p[1]], [q[0], y, q[1]], [q[0], y + S.card, q[1]], [p[0], y + S.card, p[1]], [-uz, 0, ux], [[a, v0], [b, v0], [b, v1], [a, v1]], WHITE); own(g, fence0 + s.panel0 + k);
    }
    for (let k = 0; k <= n; k++) {
      const x = s.x0 + ux * len * k / n, z = s.z0 + uz * len * k / n, gate = (s.gate === 1 && k === 0) || (s.gate === 2 && k === n), key = `${Math.round(x * 5)}:${Math.round(z * 5)}`;
      if (posts.has(key)) continue; posts.add(key); const solid = geo(1, x, z);
      const t = gate ? S.gate[0] : S.t, h = S.h + (gate ? 0.18 : 0); cbox(solid, x, y - 0.1, z, t, h + 0.1, t, gate ? S.gate[1] : S.col);
      if (s.style === 3 || gate) cbox(solid, x, y + h, z, t + 0.08, 0.06, t + 0.08, CAP);
      own(solid, fence0 + s.panel0 + Math.min(k, n - 1));
    }
    if (S.base) { const c = s.style === 1 ? S.col : BASE, solid = geo(1, s.x0, s.z0); rail(solid, s, ux, uz, len, y - 0.1, S.base + 0.1, c); own(solid, -1); }
  }
  const mats = [lam({ map: fenceTexture(), alphaTest: 0.4, side: THREE.DoubleSide }), lam()];
  cells.forEach((M, i) => { for (const g of M.values()) { const o = new THREE.Mesh(g.build(), mats[i]); o.castShadow = o.receiveShadow = true; o.userData.cull = 'prop'; o.userData.quadIds = g.ids; root.add(o); } });
}
