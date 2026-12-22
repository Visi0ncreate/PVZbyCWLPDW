// v44: wygląd misji „Skok na domek”: wnętrze okradanego domku (układ: shared/kombajn.js → buildHome),
// modele 30 rzeczy, przyczepka, karton z drobiazgami i stragany na rynku.
import * as THREE from 'three';
import * as K from '/shared/kombajn.js';
import { Room } from './interiorKit.js';
import * as IT from './interiorTextures.js';
import * as P from './interiorProps.js';
import { walls } from './interiors.js';
import { box, cyl, mat, bake } from './models.js';

const PI = Math.PI, { light, fill } = P;
const LOOK = [ // wygląd zależy od domku
  { front: 0xd9cdb4, bed: 0x8fa3b8, study: 0x7f9a8c, floor: 'planks', wood: 0x8a6a45, sofa: 0x4a5d7a, duvet: 0x3f6b8c, kitchen: 0xf0ece2 },
  { front: 0xcfd6d0, bed: 0xc9a9a0, study: 0x9c8f7a, floor: 'darkPlanks', wood: 0x5b3a26, sofa: 0x7a2f22, duvet: 0x8c3b4a, kitchen: 0x6f8f72 },
  { front: 0xe0c9a6, bed: 0x9d93b0, study: 0x6f7f93, floor: 'greyPlanks', wood: 0xb08a5a, sofa: 0x4f6b4a, duvet: 0x5d4f7c, kitchen: 0xdfe5ea },
];

// ---------------------------------------------------------------- wnętrze (bez rzeczy do zabrania – te rysuje kombajn.js)
export function buildHomeRoom(H) {
  const { F, vm, um, T, gap, doorsIn, du } = H, L = LOOK[H.id % LOOK.length], Hh = K.CEIL - 0.02;
  const r = new Room({ hw: F.hw, hd: F.hd, H: Hh, amb: [0.46, 0.44, 0.44], seed: H.id + 1 });
  // podłogi: drewno, płytki w kuchni, dywan w sypialni
  const kx = Math.max(du + 0.9, F.hw - 2.6);
  r.floor(L.floor, 0xffffff, [-F.hw, F.hw, vm, F.hd]); r.floor('tiles', 0xf1ede4, [kx, F.hw, vm + T, F.hd], 0.008);
  r.floor(L.floor, 0xffffff, [-F.hw, um, -F.hd, vm]); r.floor('redCarpet', 0xc9bfb4, [-F.hw + 1.65, -F.hw + 3.0, -F.hd + 0.7, -F.hd + 2.3], 0.012); r.floor(L.floor, 0xffffff, [um, F.hw, -F.hd, vm]);
  r.ceiling('plaster', 0xf4f1ea);
  const holes = doorsIn.map((c) => ({ a: c - gap, b: c + gap, y0: 0, y1: 2.1, door: true }));
  const face = (alongX, plane, n, a0, a1, h = []) => ({ alongX, plane, n, a0, a1, holes: h });
  const e = 0.012, opts = { base: 0xf3eee2, crown: 0xf3eee2, low: 1 };
  walls(r, [face(true, vm + T + e, 1, -F.hw, F.hw, holes), face(true, F.hd - e, -1, -F.hw, F.hw), face(false, -F.hw + e, 1, vm, F.hd), face(false, F.hw - e, -1, vm, F.hd)], { wall: 'plaster', wallC: L.front }, opts);
  walls(r, [face(true, vm - T - e, -1, -F.hw, um, [holes[0]]), face(true, -F.hd + e, 1, -F.hw, um), face(false, -F.hw + e, 1, -F.hd, vm), face(false, um - T - e, -1, -F.hd, vm)], { wall: 'stripes', wallC: L.bed }, opts);
  walls(r, [face(true, vm - T - e, -1, um, F.hw, [holes[1]]), face(true, -F.hd + e, 1, um, F.hw), face(false, F.hw - e, -1, -F.hd, vm), face(false, um + T + e, 1, -F.hd, vm)], { wall: 'plaster', wallC: L.study }, opts);
  // futryny
  for (const c of doorsIn) { for (const s of [-1, 1]) r.box(0.09, 2.1, 2 * T + 0.08, 0xf3eee2, c + s * (gap - 0.02), 0, vm, 'gloss'); r.box(gap * 2 + 0.14, 0.1, 2 * T + 0.08, 0xf3eee2, c, 2.08, vm, 'gloss'); }
  // drzwi wejściowe od środka, wycieraczka, wieszak
  r.at(du, 0, F.hd - 0.03, PI, () => {
    r.box(1.16, 2.15, 0.08, 0x5a3a26, 0, 0, 0, 'gloss'); for (const y of [0.25, 1.2]) for (const s of [-1, 1]) r.box(0.38, 0.75, 0.03, 0x6d4830, s * 0.26, y, 0.04, 'gloss');
    for (const s of [-1, 1]) r.box(0.1, 2.25, 0.12, 0xf3eee2, s * 0.64, 0, 0.02, 'gloss'); r.box(1.38, 0.1, 0.12, 0xf3eee2, 0, 2.15, 0.02, 'gloss'); r.box(0.05, 0.16, 0.05, 0xd9b45a, 0.48, 1.0, 0.06, 'metal'); r.box(0.14, 0.03, 0.05, 0xd9b45a, 0.43, 1.08, 0.09, 'metal');
  });
  r.box(1.05, 0.02, 0.6, 0x4a4038, du, 0, F.hd - 0.55);
  // okna: zasłony i nocne niebo za szybą (dom śpi)
  const window = (u, v, ry) => r.at(u, 1.0, v, ry, () => { r.box(1.3, 1.15, 0.03, 0x1b2a44, 0, 0, 0, 'glow'); r.box(1.4, 0.06, 0.1, 0xf3eee2, 0, -0.05, 0.03, 'gloss'); r.box(0.05, 1.15, 0.05, 0xf3eee2, 0, 0, 0.02, 'gloss'); r.box(1.75, 0.05, 0.08, L.wood, 0, 1.25, 0.1, 'gloss'); for (const s of [-1, 1]) for (let k = 0; k < 4; k++) r.rbox(0.12, 1.75, 0.09, new THREE.Color(L.duvet).multiplyScalar(k % 2 ? 1 : 0.86).getHex(), s * (0.4 + k * 0.115), -0.52, 0.1 + (k % 2) * 0.02, 0.04); });
  const RW = F.hw - 0.04; window(-RW + 0.05, vm + 0.3 + (F.hd - vm) * 0.86, PI / 2); // salon
  window(H.furn.find((f) => f.kind === 'desk').u + 0.1, -F.hd + 0.05, 0);

  // meble
  const put = (f, fn) => r.at(f.u, 0, f.v, f.ry, () => fn(f));
  for (const f of H.furn) put(f, (q) => FURN[q.kind](r, q, L));
  // dywanik i stolik nie blokują przejścia
  const sofa = H.furn.find((f) => f.kind === 'sofa');
  r.floor('redCarpet', 0xd8cfc4, [-F.hw + 0.75, sofa.u - 0.3, sofa.v - 0.9, sofa.v + 0.9], 0.012);
  // światło: lampka w salonie, lampka nocna, monitor w gabinecie, okap w kuchni
  r.lamp(sofa.u + 0.3, 1.5, sofa.v + 1.1, 0xffc98a, 0.75, 3.4); r.lamp(-F.hw + 1.75, 1.1, -F.hd + 0.5, 0xffb870, 0.7, 2.6);
  r.lamp(F.hw - 0.8, 1.7, (vm + F.hd) / 2, 0xfff0d6, 0.75, 3.2); r.lamp(F.hw - 1.2, 1.5, -F.hd + 1, 0xa8c8ff, 0.65, 3.2); r.lamp(du, 2.1, F.hd - 0.9, 0xffdfb0, 0.6, 2.8);
  light.spot(r, F.hw - 0.95, (vm + F.hd) / 2, 0xfff0d6, 0.2); light.spot(r, du, F.hd - 1, 0xffe2b8, 0.2);
  const g = r.finish(), root = new THREE.Group(); root.add(g);
  g.position.set(H.b.x, H.y + K.FLOOR_Y, H.b.z); g.rotation.y = F.yaw; g.updateMatrixWorld(true);
  return root;
}
const HAND = 0xc9b27a;
const drawers = (r, L, D, h, n, c, y0 = 0.08) => { const dh = (h - y0 - 0.06) / n; for (let k = 0; k < n; k++) { r.box(L - 0.08, dh - 0.03, 0.02, new THREE.Color(c).multiplyScalar(1.15).getHex(), 0, y0 + k * dh, D / 2, 'gloss'); r.box(0.14, 0.02, 0.03, HAND, 0, y0 + (k + 0.5) * dh, D / 2 + 0.02, 'metal'); } };
const FURN = {
  tvstand: (r, f, L) => { r.shade(f.L, f.D); r.box(f.L, f.h - 0.06, f.D, L.wood, 0, 0.06, 0, 'gloss'); for (const s of [-1, 1]) { r.box(f.L / 2 - 0.12, f.h - 0.2, 0.02, new THREE.Color(L.wood).multiplyScalar(1.2).getHex(), s * f.L / 4, 0.12, f.D / 2, 'gloss'); r.box(0.02, 0.12, 0.03, HAND, s * 0.12, 0.24, f.D / 2 + 0.02, 'metal'); } },
  sofa: (r, f, L) => P.sofa(r, f.L, f.D, L.sofa),
  kitchen: (r, f, L) => {
    r.shade(f.L, f.D); r.box(f.L, 0.86, f.D, L.kitchen, 0, 0, 0, 'gloss'); r.box(f.L + 0.02, 0.04, f.D + 0.04, 0x3c3f45, 0, 0.86, 0, 'gloss');
    const n = 3, w = f.L / n; for (let i = 0; i < n; i++) { const x = -f.L / 2 + (i + 0.5) * w; r.box(w - 0.04, 0.55, 0.02, L.kitchen, x, 0.08, f.D / 2, 'gloss'); r.box(w - 0.04, 0.15, 0.02, L.kitchen, x, 0.68, f.D / 2, 'gloss'); r.box(0.16, 0.02, 0.03, 0xaeb6bf, x, 0.74, f.D / 2 + 0.02, 'metal'); r.box(0.16, 0.02, 0.03, 0xaeb6bf, x, 0.56, f.D / 2 + 0.02, 'metal'); }
    r.box(0.42, 0.015, 0.36, 0x9aa3ab, -0.12, 0.895, 0.02, 'metal'); r.cyl(0.015, 0.015, 0.26, 0xc9cfd6, -0.12, 0.9, -0.2, 'metal', null, 8); // zlew
    r.box(f.L, 0.62, 0.34, L.kitchen, 0, 1.5, -f.D / 2 + 0.17, 'gloss'); for (let i = 1; i < n; i++) r.box(0.012, 0.6, 0.35, 0x8b8f94, -f.L / 2 + i * w, 1.51, -f.D / 2 + 0.17); // szafki wiszące
  },
  table: (r, f, L) => { P.table(r, f.L, f.D, f.h, L.wood); r.cyl(0.055, 0.05, 0.14, 0xd7a13b, f.L / 2 - 0.16, f.h, 0.02, 'glass'); r.cyl(0.05, 0.05, 0.1, 0xb8862f, f.L / 2 - 0.16, f.h, 0.02, 'gloss'); r.cyl(0.056, 0.056, 0.02, 0x7f1d1d, f.L / 2 - 0.16, f.h + 0.14, 0.02, 'gloss'); r.at(-0.2, 0, -0.62, 0, () => P.chair(r, 0x6b4a2f)); },
  bed: (r, f, L) => {
    r.shade(f.L, f.D); r.box(f.L, 0.26, f.D, L.wood, 0, 0.06, 0, 'gloss'); r.box(f.L, 0.95, 0.08, L.wood, 0, 0, -f.D / 2 + 0.04, 'gloss'); r.rbox(f.L - 0.06, 0.2, f.D - 0.12, 0xf1ede4, 0, 0.3, 0.02, 0.06);
    r.rbox(0.62, 0.13, 0.4, 0xffffff, 0, 0.47, -f.D / 2 + 0.34, 0.06);
  },
  night: (r, f, L) => { r.shade(f.L, f.D); r.box(f.L, f.h - 0.05, f.D, L.wood, 0, 0.05, 0, 'gloss'); drawers(r, f.L, f.D, f.h, 2, L.wood); r.cyl(0.07, 0.08, 0.02, HAND, 0, f.h, -0.12, 'metal'); r.cyl(0.012, 0.012, 0.22, HAND, 0, f.h, -0.12, 'metal', null, 6); r.cyl(0.07, 0.11, 0.16, 0xffc98a, 0, f.h + 0.2, -0.12, 'glow'); },
  dresser: (r, f, L) => { r.shade(f.L, f.D); r.box(f.L, f.h - 0.06, f.D, L.wood, 0, 0.06, 0, 'gloss'); drawers(r, f.L, f.D, f.h, 4, L.wood); r.picture(IT.posterTexture('city'), 0.5, 0.7, 0, 1.55, -f.D / 2 + 0.03); },
  wardrobe: (r, f, L) => { r.shade(f.L, f.D); r.box(f.L, f.h, f.D, L.wood, 0, 0, 0, 'gloss'); for (const s of [-1, 1]) { r.box(f.L / 2 - 0.05, f.h - 0.16, 0.02, new THREE.Color(L.wood).multiplyScalar(1.18).getHex(), s * f.L / 4, 0.08, f.D / 2, 'gloss'); r.box(0.025, 0.3, 0.035, HAND, s * 0.07, 0.95, f.D / 2 + 0.02, 'metal'); } },
  desk: (r, f, L) => { r.shade(f.L, f.D); r.box(f.L, 0.045, f.D, L.wood, 0, f.h - 0.045, 0, 'gloss'); r.box(0.05, f.h - 0.05, f.D - 0.08, 0x2b2f35, -f.L / 2 + 0.05, 0, 0); r.at(f.L / 2 - 0.24, 0, 0, 0, () => { r.box(0.42, f.h - 0.05, f.D - 0.06, L.wood, 0, 0, 0, 'gloss'); drawers(r, 0.42, f.D - 0.06, f.h - 0.05, 3, L.wood); }); },
  shelf: (r, f, L) => {
    r.shade(f.L, f.D); for (const s of [-1, 1]) r.box(0.03, f.h, f.D, L.wood, s * f.L / 2, 0, 0, 'gloss'); r.box(f.L, f.h, 0.02, L.wood, 0, 0, -f.D / 2 + 0.01);
    [0.06, 0.42, 0.78, 1.14, 1.5, 1.88].forEach((y, k) => { r.box(f.L, 0.025, f.D, L.wood, 0, y - 0.02, 0, 'gloss'); if (k === 0 || k === 1 || k === 4) fill.books(r, -f.L / 2 + 0.04, f.L / 2 - 0.04, y, f.D, 0.33); else if (k === 2) fill.books(r, -f.L / 2 + 0.04, 0.02, y, f.D, 0.33); else if (k === 3) fill.books(r, 0.0, f.L / 2 - 0.04, y, f.D, 0.33); });
  },
};
// kołdra ze śpiącym (oddychanie: skala y) – osobno, bo znika po pobudce
export function buildDuvet(H, open) {
  const L = LOOK[H.id % LOOK.length], g = new THREE.Group(), c = new THREE.Color(L.duvet).multiplyScalar(0.7).getHex(), c2 = new THREE.Color(c).multiplyScalar(1.25).getHex();
  if (open) { const a = box(1.36, 0.14, 0.7, c, 0.05, 0.58, 0.68); a.rotation.y = 0.14; g.add(a); g.add(box(1.0, 0.12, 0.4, c2, -0.1, 0.68, 0.5)); } else {
    g.add(box(1.44, 0.16, 1.42, c, 0, 0.56, 0.32)); const top = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10), mat(c)); top.scale.set(0.42, 0.2, 0.78); top.position.set(0, 0.62, 0.22); g.add(top); const feet = new THREE.Mesh(top.geometry, mat(c)); feet.scale.set(0.42, 0.33, 0.46); feet.position.set(0, 0.62, 0.68); g.add(feet); g.add(box(1.46, 0.05, 0.26, c2, 0, 0.64, -0.3));
    for (const s of [-1, 1]) g.add(box(0.03, 0.34, 1.4, c, s * 0.72, 0.42, 0.33)); g.add(box(1.44, 0.34, 0.03, c, 0, 0.42, 1.03));
  }
  return bake(g);
}

// ---------------------------------------------------------------- rzeczy: środek podstawy w (0, 0, 0), przód +z
const BLK = 0x15181c, GRY = 0x3a4049, STL = 0xaeb6bf, WHT = 0xeef1f4, GLD = 0xd9a93a;
const glow = (c) => mat(c, { emissive: c, emissiveIntensity: 0.5 });
const MAKE = {
  tv: (a) => { a(box(1.3, 0.75, 0.05, BLK, 0, 0.42, 0)); a(box(1.22, 0.66, 0.02, 0x22324a, 0, 0.43, 0.03)); a(box(0.5, 0.22, 0.02, 0x35507a, -0.25, 0.55, 0.036)); a(box(0.5, 0.03, 0.22, GRY, 0, 0.015, 0)); a(box(0.1, 0.08, 0.05, GRY, 0, 0.05, -0.01)); },
  fridge: (a) => { a(box(0.7, 1.75, 0.62, WHT, 0, 0.875, -0.02)); a(box(0.68, 0.58, 0.04, 0xdfe4e9, 0, 1.44, 0.3)); a(box(0.68, 1.1, 0.04, 0xdfe4e9, 0, 0.58, 0.3)); for (const [y, h] of [[1.36, 0.3], [0.88, 0.4]]) a(box(0.03, h, 0.05, STL, 0.27, y, 0.34)); for (const [x, y, c] of [[-0.15, 1.5, 0xef4444], [0.02, 1.42, 0xfacc15], [-0.05, 0.95, 0x3b82f6]]) a(box(0.07, 0.07, 0.01, c, x, y, 0.325)); },
  washer: (a) => { a(box(0.6, 0.85, 0.56, WHT, 0, 0.425, 0)); a(box(0.58, 0.12, 0.02, 0xd4dae0, 0, 0.77, 0.285)); const d = (r, c, z) => { const m = cyl(r, r, 0.03, c, 0, 0.4, z, 22); m.rotation.x = PI / 2; a(m); }; d(0.21, STL, 0.29); d(0.165, 0x24364a, 0.3); const k = cyl(0.04, 0.04, 0.03, GRY, 0.2, 0.77, 0.3, 12); k.rotation.x = PI / 2; a(k); a(box(0.16, 0.05, 0.02, 0x7f8b97, -0.17, 0.77, 0.295)); },
  pc: (a) => { a(box(0.18, 0.42, 0.4, BLK, 0.22, 0.21, 0)); a(box(0.02, 0.36, 0.01, 0x38bdf8, 0.22, 0.21, 0.205, glow(0x38bdf8))); a(box(0.5, 0.32, 0.03, BLK, -0.12, 0.32, -0.05)); a(box(0.46, 0.27, 0.01, 0x2a5c8f, -0.12, 0.33, -0.03, glow(0x1f4a78))); a(box(0.05, 0.16, 0.04, GRY, -0.12, 0.09, -0.07)); a(box(0.24, 0.02, 0.16, GRY, -0.12, 0.01, -0.05)); a(box(0.38, 0.02, 0.12, 0x2b2f35, -0.12, 0.012, 0.15)); },
  stereo: (a) => { a(box(0.22, 0.34, 0.3, GRY, 0, 0.17, 0)); for (let k = 0; k < 4; k++) a(box(0.2, 0.06, 0.01, k % 2 ? STL : BLK, 0, 0.06 + k * 0.075, 0.155)); for (const s of [-1, 1]) { a(box(0.15, 0.36, 0.22, 0x4a3323, s * 0.2, 0.18, 0)); for (const [y, r] of [[0.12, 0.055], [0.25, 0.035]]) { const c = cyl(r, r, 0.02, BLK, s * 0.2, y, 0.115, 14); c.rotation.x = PI / 2; a(c); } } },
  micro: (a) => { a(box(0.5, 0.29, 0.36, WHT, 0, 0.15, 0)); a(box(0.32, 0.2, 0.01, 0x1b2430, -0.06, 0.15, 0.185)); a(box(0.09, 0.2, 0.01, 0x2f343b, 0.185, 0.15, 0.185)); a(box(0.06, 0.03, 0.012, 0x4ade80, 0.185, 0.22, 0.187, glow(0x4ade80))); },
  coffee: (a) => { a(box(0.3, 0.4, 0.2, BLK, 0, 0.2, -0.07)); a(box(0.3, 0.12, 0.34, BLK, 0, 0.34, 0)); a(box(0.3, 0.03, 0.34, STL, 0, 0.015, 0)); a(cyl(0.035, 0.03, 0.07, WHT, 0, 0.065, 0.08, 12)); a(cyl(0.02, 0.02, 0.06, STL, 0, 0.26, 0.08, 8)); a(box(0.12, 0.04, 0.01, 0x38bdf8, 0, 0.36, 0.175)); },
  painting: (a) => { a(box(0.95, 0.7, 0.04, 0xa8792e, 0, 0.35, 0)); a(box(0.83, 0.58, 0.02, 0x8fb7d6, 0, 0.35, 0.018)); a(box(0.83, 0.2, 0.012, 0x4d7c4a, 0, 0.16, 0.026)); a(box(0.83, 0.07, 0.014, 0xd8b45a, 0, 0.27, 0.026)); for (const [x, h] of [[-0.25, 0.17], [-0.12, 0.24], [0.28, 0.2]]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.055, h, 4), mat(0x28502f)); c.position.set(x, 0.24 + h / 2, 0.03); c.scale.z = 0.15; a(c); } a(box(0.1, 0.1, 0.012, 0xfbe7a1, 0.12, 0.54, 0.026)); },
  laptop: (a) => { a(box(0.38, 0.02, 0.26, STL, 0, 0.012, 0)); a(box(0.32, 0.005, 0.12, 0x2b2f35, 0, 0.024, -0.03)); const s = box(0.38, 0.25, 0.012, GRY, 0, 0.14, -0.16); s.rotation.x = -0.22; a(s); const q = box(0.35, 0.21, 0.004, 0x335f94, 0, 0.142, -0.15, glow(0x24507f)); q.rotation.x = -0.22; a(q); },
  console: (a) => { a(box(0.34, 0.07, 0.26, BLK, 0, 0.035, 0)); a(box(0.34, 0.012, 0.262, 0x38bdf8, 0, 0.04, 0.001)); for (const s of [-1, 1]) { a(box(0.13, 0.035, 0.08, WHT, s * 0.09, 0.09, 0.05)); a(box(0.03, 0.02, 0.03, BLK, s * 0.09 - 0.03, 0.112, 0.05)); } },
  guitar: (a) => { const g = new THREE.Group(), c = 0xb5651d; const d = (r, y, h) => { const m = cyl(r, r, h, c, 0, y, 0, 18); m.rotation.x = PI / 2; g.add(m); }; d(0.19, 0.2, 0.1); d(0.145, 0.42, 0.1); const h = cyl(0.05, 0.05, 0.012, BLK, 0, 0.34, 0.052, 14); h.rotation.x = PI / 2; g.add(h); g.add(box(0.05, 0.55, 0.03, 0x3f2a1a, 0, 0.75, 0.04)); g.add(box(0.08, 0.14, 0.03, 0x24170e, 0, 1.07, 0.035)); g.add(box(0.12, 0.02, 0.02, BLK, 0, 0.16, 0.06)); g.rotation.x = -0.16; g.position.z = 0.06; g.updateMatrixWorld(true); for (const o of [...g.children]) { o.applyMatrix4(g.matrix); a(o); } },
  vacuum: (a) => { a(box(0.3, 0.2, 0.42, 0xb91c1c, 0, 0.14, 0)); a(cyl(0.11, 0.11, 0.1, BLK, 0, 0.27, 0, 14)); for (const s of [-1, 1]) { const w = cyl(0.07, 0.07, 0.04, BLK, s * 0.16, 0.07, -0.12, 12); w.rotation.z = PI / 2; a(w); } const p = box(0.03, 0.85, 0.03, STL, 0.12, 0.5, 0.18); p.rotation.x = -0.12; a(p); a(box(0.26, 0.04, 0.1, BLK, 0.12, 0.03, 0.25)); },
  clock: (a) => { const c = 0x5a3420; a(box(0.5, 0.35, 0.33, c, 0, 0.175, 0)); a(box(0.36, 0.85, 0.26, c, 0, 0.75, 0)); a(box(0.24, 0.65, 0.01, 0x9fb8c8, 0, 0.75, 0.135)); a(box(0.02, 0.4, 0.012, GLD, 0, 0.8, 0.14)); const b = cyl(0.06, 0.06, 0.015, GLD, 0, 0.58, 0.145, 14); b.rotation.x = PI / 2; a(b); a(box(0.48, 0.5, 0.32, c, 0, 1.42, 0)); const f = cyl(0.17, 0.17, 0.015, 0xf4ecd8, 0, 1.43, 0.165, 22); f.rotation.x = PI / 2; a(f); a(box(0.014, 0.13, 0.01, BLK, 0, 1.48, 0.178)); a(box(0.1, 0.014, 0.01, BLK, 0.04, 1.43, 0.178)); a(box(0.54, 0.06, 0.36, 0x6d4028, 0, 1.7, 0)); },
  bike: (a) => { const c = 0x2563eb; for (const x of [-0.52, 0.52]) { a(new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.025, 6, 22).translate(x, 0.34, 0), mat(BLK))); for (let k = 0; k < 4; k++) { const s = box(0.6, 0.008, 0.008, STL, x, 0.34, 0); s.rotation.z = k * PI / 4; a(s); } } const bar = (x0, y0, x1, y1) => { const m = box(Math.hypot(x1 - x0, y1 - y0), 0.04, 0.04, c, (x0 + x1) / 2, (y0 + y1) / 2, 0); m.rotation.z = Math.atan2(y1 - y0, x1 - x0); a(m); }; bar(-0.52, 0.34, -0.05, 0.32); bar(-0.05, 0.32, -0.2, 0.76); bar(-0.52, 0.34, -0.2, 0.72); bar(-0.05, 0.32, 0.4, 0.72); bar(-0.2, 0.72, 0.4, 0.76); bar(0.52, 0.34, 0.38, 0.86); a(box(0.26, 0.06, 0.13, BLK, -0.21, 0.82, 0)); a(box(0.05, 0.04, 0.46, BLK, 0.36, 0.92, 0)); a(cyl(0.09, 0.09, 0.02, STL, -0.05, 0.32, 0.03, 14).rotateX(PI / 2)); },
  jewels: (a) => { a(box(0.24, 0.1, 0.16, 0x6b2737, 0, 0.05, 0)); const l = box(0.24, 0.015, 0.16, 0x7d3145, 0, 0.16, -0.09); l.rotation.x = -1.1; a(l); for (let i = 0; i < 5; i++) a(new THREE.Mesh(new THREE.OctahedronGeometry(0.018).translate(-0.08 + i * 0.04, 0.11, (i % 2) * 0.04 - 0.02), mat([GLD, 0x5eead4, GLD, 0xf472b6, GLD][i]))); },
  ring: (a) => { a(box(0.07, 0.04, 0.07, 0x1e3a5f, 0, 0.02, 0)); a(new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 16).translate(0, 0.062, 0), mat(GLD))); a(new THREE.Mesh(new THREE.OctahedronGeometry(0.013).translate(0, 0.092, 0), mat(0xdff6ff))); },
  watch: (a) => { a(cyl(0.03, 0.03, 0.014, GLD, 0, 0.012, 0, 16)); a(cyl(0.024, 0.024, 0.004, WHT, 0, 0.021, 0, 16)); a(box(0.024, 0.008, 0.2, 0x4a2f1c, 0, 0.005, 0)); },
  phone: (a) => { a(box(0.08, 0.01, 0.16, BLK, 0, 0.006, 0)); a(box(0.07, 0.003, 0.145, 0x3b6ea5, 0, 0.012, 0, glow(0x274f7a))); },
  tablet: (a) => { a(box(0.2, 0.01, 0.27, GRY, 0, 0.006, 0)); a(box(0.18, 0.003, 0.24, 0x3f7f9f, 0, 0.012, 0, glow(0x2a5a74))); },
  camera: (a) => { a(box(0.14, 0.09, 0.06, BLK, 0, 0.045, 0)); a(box(0.05, 0.03, 0.05, BLK, 0, 0.1, 0)); a(cyl(0.035, 0.035, 0.07, GRY, 0, 0.045, 0.05, 14).rotateX(PI / 2)); },
  perfume: (a) => { a(box(0.05, 0.08, 0.03, 0xf0a6c0, 0, 0.04, 0)); a(cyl(0.012, 0.012, 0.03, GLD, 0, 0.095, 0, 8)); },
  cutlery: (a) => { a(box(0.26, 0.05, 0.18, 0x4a2f1c, 0, 0.025, 0)); for (let i = 0; i < 6; i++) a(box(0.012, 0.008, 0.14, 0xe6ebf0, -0.09 + i * 0.036, 0.055, 0)); },
  headphones: (a) => { a(new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 6, 16, PI).rotateX(-PI / 2).translate(0, 0.02, 0), mat(BLK))); for (const s of [-1, 1]) a(cyl(0.035, 0.035, 0.03, 0xdc2626, s * 0.075, 0.02, 0.01, 12)); },
  vase: (a) => { a(cyl(0.03, 0.05, 0.12, 0x2f6f8f, 0, 0.06, 0, 14)); a(cyl(0.035, 0.028, 0.03, 0x2f6f8f, 0, 0.135, 0, 14)); for (let i = 0; i < 4; i++) { a(box(0.008, 0.14, 0.008, 0x3f8248, Math.sin(i * 1.6) * 0.02, 0.21, Math.cos(i * 1.6) * 0.02)); a(new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6).translate(Math.sin(i * 1.6) * 0.045, 0.28, Math.cos(i * 1.6) * 0.045), mat([0xf43f5e, 0xfacc15, 0xf472b6, 0xffffff][i]))); } },
};
const itemCache = {};
export function buildItem(id) {
  if (!itemCache[id]) { const g = new THREE.Group(); MAKE[id]((o) => g.add(o)); itemCache[id] = bake(g); itemCache[id].traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); }
  return itemCache[id].clone();
}
export function buildCarton() {
  const g = new THREE.Group(); g.add(box(0.44, 0.34, 0.44, 0xb98d5c, 0, 0.17, 0)); g.add(box(0.45, 0.02, 0.08, 0xe0c58f, 0, 0.345, 0)); g.add(box(0.08, 0.35, 0.45, 0xd8b77e, 0, 0.17, 0)); g.add(box(0.16, 0.1, 0.01, 0xf5f3ec, 0.1, 0.22, 0.225));
  const o = bake(g); o.traverse((q) => { if (q.isMesh) { q.castShadow = true; q.receiveShadow = true; } }); return o;
}

// ---------------------------------------------------------------- przyczepka: (0,0,0) = oś na ziemi, przód +z
export function buildTrailer() {
  const { hw, len, floor: fy } = K.TRAILER, h = len / 2, root = new THREE.Group(), g = new THREE.Group(), GAL = 0x9aa3ab, DARK = 0x2b2f35;
  g.add(box(hw * 2, 0.07, len, 0x7a5c3e, 0, fy - 0.035, 0)); for (const s of [-1, 1]) g.add(box(0.07, 0.1, len, DARK, s * (hw - 0.2), fy - 0.12, 0));
  for (const s of [-1, 1]) { g.add(box(0.04, 0.38, len, GAL, s * hw, fy + 0.19, 0)); g.add(box(0.06, 0.05, len + 0.04, 0xc3cad1, s * hw, fy + 0.39, 0)); for (let k = -2; k <= 2; k++) g.add(box(0.07, 0.4, 0.05, 0x7d868f, s * hw, fy + 0.19, k * h * 0.48)); g.add(box(0.26, 0.05, 0.86, DARK, s * (hw + 0.13), 0.74, 0)); for (const q of [-1, 1]) { const f = box(0.26, 0.05, 0.2, DARK, s * (hw + 0.13), 0.67, q * 0.48); f.rotation.x = q * 0.8; g.add(f); } }
  g.add(box(hw * 2, 0.38, 0.04, GAL, 0, fy + 0.19, h)); g.add(box(hw * 2, 0.38, 0.04, GAL, 0, fy + 0.19, -h));
  g.add(box(hw * 2 + 0.3, 0.07, 0.07, DARK, 0, 0.34, 0)); // oś
  for (const s of [-1, 1]) { const L = K.TOW - h, b = box(0.07, 0.07, Math.hypot(L, 0.6), DARK, s * 0.3, fy - 0.13, h + L / 2 - 0.05); b.rotation.y = -s * Math.atan2(0.6, L); g.add(b); } g.add(box(0.12, 0.1, 0.24, 0x111315, 0, fy - 0.1, K.TOW - 0.08)); // dyszel i zaczep
  g.add(box(0.05, 0.42, 0.05, GAL, 0.0, 0.3, h + 0.35)); { const w = cyl(0.09, 0.09, 0.06, 0x111315, 0, 0.1, h + 0.35, 12); w.rotation.z = PI / 2; g.add(w); }
  for (const s of [-1, 1]) g.add(box(0.2, 0.09, 0.03, 0xdc2626, s * (hw - 0.16), fy - 0.08, -h - 0.02, mat(0xdc2626, { emissive: 0x5a0808 }))); g.add(box(0.5, 0.11, 0.02, 0xf5f5f4, 0, fy - 0.08, -h - 0.02));
  root.add(bake(g));
  root.userData.wheels = [-1, 1].map((s) => { const w = new THREE.Group(), t = cyl(0.34, 0.34, 0.2, 0x17181a, 0, 0, 0, 20), r = cyl(0.19, 0.19, 0.21, 0xc3cad1, 0, 0, 0, 14); t.rotation.z = r.rotation.z = PI / 2; const q = new THREE.Group(); q.add(t, r); for (let k = 0; k < 5; k++) { const b = box(0.215, 0.05, 0.05, 0x4a5058, 0, Math.cos(k * 1.257) * 0.12, Math.sin(k * 1.257) * 0.12); q.add(b); } w.add(bake(q)); w.position.set(s * (hw + 0.13), 0.34, 0); root.add(w); return w; });
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return root;
}

// „Zzz” nad łóżkiem
export function buildZzz() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#e0e7ff'; x.strokeStyle = 'rgba(15,23,42,.75)'; x.lineWidth = 6; x.lineJoin = 'round';
  for (const [s, px, py] of [[64, 14, 118], [46, 58, 78], [32, 92, 44]]) { x.font = `italic 900 ${s}px system-ui, sans-serif`; x.strokeText('z', px, py); x.fillText('z', px, py); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); o.scale.set(0.55, 0.55, 1); return o;
}

// stragan na rynku: przód (lada) w +z po obrocie
export function buildStall(s, i) {
  const g = new THREE.Group(), W = 0x9b7547, hw = s.w / 2, hd = s.d / 2;
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(box(0.08, z > 0 ? 2.15 : 2.5, 0.08, W, x * (hw - 0.06), (z > 0 ? 2.15 : 2.5) / 2, z * (hd - 0.06)));
  g.add(box(s.w - 0.1, 0.8, s.d - 0.5, 0xa88152, 0, 0.4, 0.1)); g.add(box(s.w + 0.05, 0.05, s.d - 0.35, 0xc49a63, 0, 0.83, 0.12));
  const n = 8, w = (s.w + 0.5) / n; for (let k = 0; k < n; k++) { const c = k % 2 ? 0xf5f3ec : s.color, x = -(s.w + 0.5) / 2 + (k + 0.5) * w, q = box(w, 0.05, s.d + 0.9, c, x, 2.4, 0.1); q.rotation.x = 0.2; g.add(q); g.add(box(w, 0.2, 0.03, c, x, 2.12, hd + 0.5)); }
  const cols = [[0xd7263d, 0xf2a541, 0x6b9e3a, 0xe9d24a], [0xf43f5e, 0xfacc15, 0xf472b6, 0xffffff], [0xc98a2b, 0xe0b05a, 0x8a5a2b, 0xd9a441]][i % 3];
  for (let k = 0; k < 4; k++) { const x = -hw + 0.4 + k * (s.w - 0.8) / 3; g.add(box(0.5, 0.16, 0.6, 0x8a6a45, x, 0.93, 0.15)); for (let a = 0; a < 9; a++) g.add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 7, 5).translate(x - 0.15 + (a % 3) * 0.15, 1.04 + (a % 2) * 0.02, 0 + Math.floor(a / 3) * 0.16), mat(cols[k]))); }
  const o = bake(g); o.position.set(s.x, s.y, s.z); o.rotation.y = s.yaw; o.traverse((q) => { if (q.isMesh) { q.castShadow = true; q.receiveShadow = true; } });
  return o;
}
