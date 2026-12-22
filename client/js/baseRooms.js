// v40: wnętrza baz pokój po pokoju. Podział na pokoje i meble z kolizjami daje shared/bases.js, tutaj jest tylko wygląd:
// wykończenie każdego pokoju (ROOMS), modele mebli (FURN) i dekoracje na ścianach (DECOR).

import * as IT from './interiorTextures.js';
import * as P from './interiorProps.js';
import { faces, walls, band, doorsInside } from './interiors.js';
import { buildVehicle, buildCharacter, setCharacterWeapon, blobShadow } from './models.js';
import { VEHICLE_BY_ID } from '/shared/vehicles.js';
import { PLANS } from '/shared/bases.js';

const { DARKWOOD, STEEL, BLACK, GOLD, WHITE, light, fill } = P;
const PI = Math.PI, NAVY = 0x24416f;

// światło rozproszone
export const BASE_THEMES = { hq: [0.52, 0.54, 0.58], hqUp: [0.55, 0.56, 0.59], hideout: [0.66, 0.6, 0.54], hideoutUp: [0.7, 0.63, 0.56] };
// styl każdej z 3 kryjówek
export const DENS = [
  { wall: 'brick', floor: 'darkPlanks', fc: 0xf6eadc, neon: ['NOCNA ZMIANA', '#ff3b6b'], neon2: '#38d5ff', rug: 'redCarpet', sofa: 0x7a2f22, c: 0xffcf94, paint: 0x6b2f2a },
  { wall: 'darkBrick', floor: 'greyPlanks', fc: 0xd9ccba, neon: ['ŁUP ALBO NIC', '#39ff9c'], neon2: '#ffb347', rug: 'carpet', sofa: 0x2f4a3c, c: 0xffd9a0, paint: 0x2f4a3c },
  { wall: 'concrete', floor: 'planks', fc: 0xcfc6bc, neon: ['CICHO SZA', '#a78bfa'], neon2: '#ff5a4d', rug: 'redCarpet', sofa: 0x4b3a6b, c: 0xffc98a, paint: 0x4b3a6b },
];
// wykończenie: floor, fc, wall, wc, low (boazeria), lc, ceil, cc, lamp, lc2
const pol = (o) => ({ floor: 'terrazzo', fc: 0xeef3fa, wall: 'plaster', wc: 0xd9e2ed, low: 'panel', lc: NAVY, ceil: 'ceilTiles', lamp: 'panel', base: 0x1b2f50, cap: STEEL, crown: 0xd5dde8, ...o });
const den = (S, o) => ({ floor: S.floor, fc: S.fc, wall: S.wall, low: null, ceil: 'beams', cc: 0xb9a894, lamp: 'pendant', c: S.c, base: 0x1d1512, crown: 0x2a1d15, ...o });
const ROOMS = {
  hq: {
    lobby: pol({ sign: null }), stairs: pol({}),
    armory: pol({ floor: 'concrete', fc: 0xaab4c0, wc: 0xb9c4d2, lc: 0x2b3543, ceil: 'plain', cc: 0x4b5563, lamp: 'tube', sign: 'ZBROJOWNIA' }),
    garage: pol({ floor: 'concrete', fc: 0xd4d8dc, wall: 'plaster', wc: 0xdde2e7, lc: 0x2d4a78, ceil: 'corrugated', cc: 0x9aa3ab, lamp: 'tube', sign: 'GARAŻ' }),
    jail: pol({ floor: 'concrete', fc: 0xb4bac2, wall: 'concrete', wc: 0xc9cdd2, low: null, ceil: 'plain', cc: 0x8b929b, lamp: 'tube', dim: 0.7 }),
    cells: pol({ floor: 'concrete', fc: 0xc4cad2, wc: 0xcfd6df, lc: 0x59626e, ceil: 'plain', cc: 0x9aa1aa, lamp: 'tube', sign: 'ARESZT' }),
    dispatch: pol({ floor: 'carpet', fc: 0x9db4dc, wc: 0xd3dfef, sign: 'DYŻURKA' }),
    interro: pol({ floor: 'greyPlanks', fc: 0xb8bcc2, wc: 0x8f9aa6, lc: 0x39434f, ceil: 'plain', cc: 0x59626e, lamp: 'one', sign: 'PRZESŁUCHANIA' }),
  },
  hqUp: {
    uhall: pol({ floor: 'planks', fc: 0xf4ead8, wc: 0xeef1ee }), chief: pol({ floor: 'darkPlanks', fc: 0xf6e6d4, wall: 'plaster', wc: 0xcdb892, low: 'slats', cap: GOLD, base: 0x2a1c12, crown: 0xf3e6cc, ceil: 'coffers', lamp: 'chandelier', sign: 'KOMENDANT' }),
    monitor: pol({ floor: 'grid', wall: 'plaster', wc: 0x39485e, lc: 0x1b2636, base: 0x0f1622, crown: 0x1b2636, ceil: 'plain', cc: 0x2a3442, lamp: 'line', sign: 'MONITORING' }),
    detect: pol({ floor: 'carpet', fc: 0xb9c4d6, wc: 0xe9e4d6, lc: 0x7c5a3a, cap: 0x5b4029, sign: 'WYDZIAŁ ŚLEDCZY' }), brief: pol({ floor: 'carpet', fc: 0x8ea6d2, sign: 'SALA ODPRAW' }),
  },
};
const denRooms = (S) => ({
  hideout: {
    hall: den(S, {}), stairs: den(S, {}), store: den(S, { floor: 'concrete', fc: 0xbfae9a, wall: 'slats', sign: 'MAGAZYN' }), garage: den(S, { floor: 'concrete', fc: 0xb9b2a8, wall: 'darkBrick', ceil: 'corrugated', cc: 0x7d746a, lamp: 'tube', sign: 'WARSZTAT' }),
    vault: den(S, { floor: 'grid', wall: 'corrugated', wc: 0xaab0b6, low: 'panel', lc: 0x2f343a, cap: GOLD, ceil: 'plain', cc: 0x3f444b, sign: 'SKARBIEC' }), kitchen: den(S, { floor: 'checker', wall: 'plaster', wc: 0xb08a64, low: 'wallTiles', cap: 0x5b4029, sign: 'BAR' }),
  },
  hideoutUp: {
    uhall: den(S, {}), salon: den(S, { floor: 'darkPlanks', fc: 0xffffff }), plan: den(S, { floor: 'planks', fc: 0xcdbba4, wall: 'plaster', wc: 0x59655c, low: 'slats', sign: 'PLANY' }), bunks: den(S, { wall: 'plaster', wc: S.paint, low: 'slats', floor: 'greyPlanks', sign: 'SYPIALNIA' }),
  },
});

// ściany jednego pokoju: płaszczyzny z całego budynku przycięte do jego prostokąta
function roomFaces(FS, [x0, x1, z0, z1]) {
  const out = [];
  for (const f of FS) {
    const p = f.plane + f.n * 0.15, [lo, hi, a, b] = f.alongX ? [z0, z1, x0, x1] : [x0, x1, z0, z1];
    if (p <= lo || p >= hi) continue;
    const a0 = Math.max(f.a0, a), a1 = Math.min(f.a1, b); if (a1 - a0 < 0.05) continue;
    out.push({ ...f, a0, a1, holes: f.holes.filter((h) => h.a < a1 && h.b > a0) });
  }
  return out;
}
function minus([x0, x1, z0, z1], S) { // prostokąt bez otworu na schody
  if (!S) return [[x0, x1, z0, z1]];
  return [[x0, x1, z0, Math.min(z1, S[2])], [x0, x1, Math.max(z0, S[3]), z1], [x0, Math.min(x1, S[0]), Math.max(z0, S[2]), Math.min(z1, S[3])], [Math.max(x0, S[1]), x1, Math.max(z0, S[2]), Math.min(z1, S[3])]].filter((q) => q[1] - q[0] > 0.02 && q[3] - q[2] > 0.02);
}
function lampsIn(r, T, [x0, x1, z0, z1], S) {
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, k = T.dim || 1, nx = Math.max(1, Math.round(w / 4)), nz = Math.max(1, Math.round(d / 3.8));
  const over = (x, z) => S && x > S[0] - 0.4 && x < S[1] + 0.4 && z > S[2] - 0.3 && z < S[3] + 0.5;
  if (T.lamp === 'chandelier') { light.chandelier(r, cx, cz); for (const a of [-1, 1]) for (const b of [-1, 1]) light.spot(r, cx + a * w * 0.32, cz + b * d * 0.33, 0xffe6c0, 0.5); return; }
  if (T.lamp === 'one') { light.pendant(r, cx, cz - 0.05, { c: 0xfff2d8, p: 1.5, y: 2.2, rad: 0.34, range: 4.6 }); return; }
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = x0 + (i + 0.5) * w / nx, z = z0 + (j + 0.5) * d / nz; if (over(x, z)) continue;
    if (T.lamp === 'pendant') light.pendant(r, x, z, { c: T.c, p: 1.15 * k, y: Math.min(2.85, r.H - 0.55), rad: 0.3, range: 3.9 });
    else if (T.lamp === 'tube') light.tube(r, x, z, 0xeef6ff, 0.62 * k, w > d ? 0 : PI / 2, r.H - 0.35);
    else if (T.lamp === 'line') { r.box(w / nx - 0.7, 0.03, 0.08, 0x8fd0ff, x, r.H - 0.04, z, 'glow'); r.lamp(x, r.H - 0.4, z, 0xa9d4ff, 0.7, 4); }
    else light.panel(r, x, z, 0xf6f9ff, 0.55 * k);
  }
}
const bx = (r, w, h, d, c, x, y, z, k = 'gloss', rot) => r.box(w, h, d, c, x, y, z, k, rot);

// ------------------------------------------------------------------ meble: f – prostokąt, L – długość, D – głębokość (przód = +z)
const FURN = {
  gunrack: (r, f, L, D, C) => P.gunWall(r, L, f.h, C.pol ? { back: 0x30435f, police: true } : { back: 0x3b2618 }),
  counter: (r, f, L, D, C) => { if (C.pol) { P.counter(r, L, D, f.h, { body: NAVY, trim: STEEL, top: 0xe8edf4, panel: 0x2f5490 }); r.picture(IT.signTexture('WYDAWANIE SPRZĘTU', { bg: '#1e3a6e', edge: '#e7c66b' }), 3.2, 0.42, -0.8, 0.58, D / 2 + 0.03); for (let i = 0; i < 4; i++) bx(r, 0.24, 0.12, 0.16, i % 2 ? 0x2b2f35 : 0x4d5a34, -L / 2 + 0.6 + i * 0.4, f.h, -0.1, 'plain'); } else { P.counter(r, L, D, f.h, { body: 0x5b4029, trim: 0x8a7a66, top: 0x3a2618, extras: false }); for (let i = 0; i < 3; i++) P.pistol(r, -L / 2 + 0.7 + i * 0.6, f.h + 0.03, 0.1); bx(r, 0.4, 0.14, 0.26, 0x4d5a34, 1.2, f.h, 0); r.lamp(2.2, f.h + 0.5, 0.3, 0xffd9a0, 0.4, 1.2); P.cashStack(r, 0.7, f.h, 0.05, 4, 0.3); } },
  locker: (r, f, L, D, C) => { P.lockers(r, L, D, f.h, C.pol ? 0x3a5a86 : 0x5e5348); if (!C.pol) for (let i = 0; i < 2; i++) r.rbox(0.5, 0.26, 0.34, 0x2d3428, -0.5 + i * 0.8, f.h, 0, 0.1); },
  ammo: (r, f, L, D) => { r.shade(L, D); for (const [x, y, z, a] of [[-0.35, 0, 0, 0], [0.35, 0, 0.05, 0.1], [0, 0.36, 0, -0.15], [-0.1, 0.72, 0, 0.3]]) r.at(x, y, z, a, () => { bx(r, 0.66, 0.34, 0.5, 0x4d5a34, 0, 0, 0); bx(r, 0.68, 0.05, 0.52, 0x3b4628, 0, 0.29, 0); bx(r, 0.2, 0.1, 0.01, 0xf2c21a, 0, 0.12, 0.256, 'plain'); }); },
  rack: (r, f, L, D, C) => P.shelf(r, L, D, f.h, { body: C.pol ? 0x2f5fa8 : 0x5b4a3a, back: C.pol ? 0x3b424b : 0x2f261f, levels: 4, fn: (q, a, c, y, d, h, k) => (k % 2 ? fill.cartons : C.name === 'garage' ? fill.tools : C.pol ? fill.tools : fill.hunting)(q, a, c, y, d, h), led: false }),
  workbench: (r, f, L, D) => { P.table(r, L, D, f.h, 0x8a6a45); bx(r, L - 0.1, 0.03, D - 0.1, 0x59626e, 0, 0.3, 0); fill.tools(r, -L / 2 + 0.2, L / 2 - 0.2, f.h, D, 0.4); fill.tools(r, -L / 2 + 0.2, L / 2 - 0.2, 0.33, D, 0.4); bx(r, L, 0.75, 0.05, 0x3b424b, 0, 1.2, -D / 2 - 0.02, 'plain'); for (let x = -L / 2 + 0.25; x < L / 2 - 0.1; x += 0.28) { const h = r.R(0.25, 0.5); bx(r, 0.05, h, 0.02, r.pick([STEEL, 0xb91c1c, 0x9aa3ad]), x, 1.88 - h, -D / 2 + 0.03, 'metal'); bx(r, 0.1, 0.09, 0.03, STEEL, x, 1.84 - h, -D / 2 + 0.03, 'metal'); } r.lamp(0, 2.2, 0.4, 0xffe9c0, 0.4, 2.2); },
  tires: (r) => P.tires(r, 5),
  toolCart: (r, f, L, D) => { r.shade(f.w, f.d); bx(r, f.w - 0.1, 0.8, f.d - 0.1, 0xb91c1c, 0, 0.12, 0); for (let i = 0; i < 4; i++) bx(r, 0.02, 0.02, f.d - 0.4, STEEL, -f.w / 2 + 0.04, 0.25 + i * 0.18, 0, 'metal'); bx(r, f.w, 0.04, f.d, 0x20242a, 0, 0.92, 0); r.at(0, 0, 0, PI / 2, () => fill.tools(r, -0.5, 0.5, 0.96, 0.6, 0.4)); },
  barrel: (r, f) => { for (const s of [-1, 1]) r.at(s * 0.3, 0, 0, 0, () => { r.shade(0.6, 0.6); r.cyl(0.28, 0.28, 0.88, s > 0 ? 0x1d4ed8 : 0xb45309, 0, 0, 0, 'gloss', null, 16); for (const y of [0.27, 0.58]) r.cyl(0.29, 0.29, 0.03, 0x20242a, 0, y, 0, 'gloss', null, 16); }); void f; },
  // recepcja: lada z podświetlanym frontem, komputer, dzwonek
  reception: (r, f, L, D) => { r.shade(L, D); bx(r, L, f.h - 0.06, D * 0.55, NAVY, 0, 0, 0.18); bx(r, L + 0.12, 0.07, D * 0.72, 0xe8edf4, 0, f.h - 0.06, 0.14); bx(r, L, 0.72, D * 0.5, 0xb08a5a, 0, 0, -0.22); for (const s of [-1, 1]) bx(r, 0.12, f.h, D, 0x1b2f50, s * (L / 2), 0, 0); bx(r, L - 0.4, 0.04, 0.02, 0x4d9dff, 0, 0.12, D / 2 - 0.02, 'glow'); bx(r, L - 0.4, 0.04, 0.02, 0x4d9dff, 0, f.h - 0.16, D / 2 - 0.02, 'glow'); r.picture(IT.signTexture('RECEPCJA', { bg: '#1e3a6e', edge: '#e7c66b' }), 2.2, 0.5, 0, 0.58, D / 2 - 0.025); for (const s of [-1, 1]) r.at(s * 1.5, 0.72, -0.2, PI, () => { bx(r, 0.04, 0.2, 0.04, BLACK, 0, 0, 0); bx(r, 0.56, 0.34, 0.03, BLACK, 0, 0.18, 0); P.screen(r, s > 0 ? 1 : 3, 0.52, 0.3, 0, 0.35, 0.018); }); r.cyl(0.05, 0.07, 0.05, GOLD, 0.9, f.h + 0.01, 0.2, 'metal'); bx(r, 0.3, 0.02, 0.22, WHITE, -0.7, f.h + 0.01, 0.15, 'plain'); r.at(2.2, f.h, 0.15, 0, () => P.plant(r, 0.4)); r.lamp(0, 1.6, 1.2, 0xbcd8ff, 0.35, 2.4); },
  bench: (r, f, L, D, C) => { r.shade(L, D); bx(r, L, 0.08, D * 0.8, C.pol ? 0x9b7547 : 0x5b4029, 0, 0.42, 0.04); bx(r, L, 0.34, 0.06, C.pol ? 0x9b7547 : 0x5b4029, 0, 0.6, -D / 2 + 0.08); for (const s of [-1, 0, 1]) { bx(r, 0.06, 0.42, D * 0.7, 0x33373d, s * (L / 2 - 0.2), 0, 0, 'metal'); bx(r, 0.05, 0.6, 0.05, 0x33373d, s * (L / 2 - 0.2), 0.4, -D / 2 + 0.05, 'metal'); } },
  plantBox: (r, f) => { r.shade(f.w, f.d); bx(r, f.w * 0.8, 0.5, f.d * 0.8, 0xe7e2d8, 0, 0, 0); r.at(0, 0.32, 0, 0, () => P.plant(r, 1.05)); },
  infostand: (r, f, L) => { bx(r, L, 1.7, 0.12, 0xdfe6ef, 0, 0.15, -0.1); bx(r, L, 0.18, 0.13, NAVY, 0, 1.68, -0.1); for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) r.item([(i * 3 + k) % 8, 7], 0.3, 0.38, 0.02, -L / 2 + 0.26 + i * 0.43, 0.35 + k * 0.46, -0.02); },
  trophy: (r, f, L, D) => { P.shelf(r, L, D, f.h, { body: 0x5b4029, crown: GOLD, levels: 4, fn: (q, a, b, y, d, h, k) => { for (let x = a + 0.25; x < b - 0.1; x += 0.42) { if ((k + Math.round(x * 7)) % 3) { q.cyl(0.05, 0.07, 0.05, 0x3a2618, x, y, 0); q.cyl(0.02, 0.02, 0.09, GOLD, x, y + 0.05, 0, 'metal'); q.cyl(0.09, 0.03, 0.14, k % 2 ? GOLD : STEEL, x, y + 0.13, 0, 'metal'); } else { q.box(0.24, 0.3, 0.03, 0x5b3a22, x, y, -0.05, 'gloss'); q.cyl(0.07, 0.07, 0.02, GOLD, x, y + 0.17, -0.02, 'metal', [PI / 2, 0, 0]); } } } }); },
  vending: (r, f, L, D) => { for (const s of [-1, 1]) r.at(s * L / 4, 0, 0, 0, () => P.fridge(r, L / 2 - 0.05, D * 0.85, f.h, s > 0 ? 0x2563eb : 0xc8161d)); r.lamp(0, 1.4, 1, 0xbfe0ff, 0.4, 2); },
  bunk: (r, f, L, D) => { r.shade(L, D); bx(r, L, 0.08, D, 0x59626e, 0, 0.42, 0, 'metal'); r.rbox(L - 0.06, 0.14, D - 0.06, 0x5f7f6b, 0, 0.5, 0, 0.05); r.rbox(0.42, 0.12, D - 0.25, WHITE, -L / 2 + 0.3, 0.64, 0, 0.05); for (const s of [-1, 1]) bx(r, 0.06, 0.42, D - 0.05, 0x59626e, s * (L / 2 - 0.05), 0, 0); r.rbox(L * 0.45, 0.05, D - 0.02, 0x6b7280, L * 0.22, 0.63, 0, 0.02); },
  cellToilet: (r) => { r.at(-0.5, 0, 0, 0, () => { r.shade(0.4, 0.5); r.cyl(0.2, 0.15, 0.4, 0xe8ecef, 0, 0, 0.1, 'gloss'); r.cyl(0.22, 0.22, 0.04, 0xf8fafb, 0, 0.4, 0.1, 'gloss'); bx(r, 0.42, 0.42, 0.18, 0xe8ecef, 0, 0.42, -0.2); }); r.at(0.6, 0, 0, 0, () => { bx(r, 0.5, 0.16, 0.4, 0xe8ecef, 0, 0.75, 0); bx(r, 0.38, 0.01, 0.28, 0x9aa8b2, 0, 0.911, 0.02, 'plain'); r.cyl(0.015, 0.015, 0.16, STEEL, 0, 0.9, -0.13, 'metal'); bx(r, 0.45, 0.6, 0.02, 0xbcd5e2, 0, 1.4, -0.2, 'metal'); }); },
  guardDesk: (r, f, L, D) => { P.table(r, L, D, f.h, 0x8d99ae); bx(r, 0.5, 0.34, 0.03, BLACK, -0.3, f.h + 0.12, 0.1); P.screen(r, 7, 0.46, 0.3, -0.3, f.h + 0.29, 0.118); bx(r, 0.34, 0.03, 0.24, WHITE, 0.4, f.h, 0, 'plain'); r.ring(0.09, 0.012, GOLD, 0.65, f.h + 0.03, 0.2, 'metal', [PI / 2, 0, 0]); r.at(0, 0, 0.85, PI, () => P.officeChair(r, 0x1d2f4d)); },
  radioDesk: (r, f, L, D) => { P.desk(r, L, D, f.h, { scr: 1 }); for (let i = 0; i < 4; i++) { const x = -1.5 + i; bx(r, 0.86, 0.5, 0.05, BLACK, x, 1.15, -0.42); P.screen(r, [3, 0, 6, 1][i], 0.8, 0.44, x, 1.4, -0.39); } bx(r, 0.5, 0.22, 0.3, 0x2b2f35, 1.8, f.h, 0.1); r.cyl(0.006, 0.006, 0.5, BLACK, 1.98, f.h + 0.2, 0.1, 'metal', null, 6); for (const s of [-1, 1]) r.at(s, 0, 1.05, PI, () => P.officeChair(r, 0x1d2f4d)); r.lamp(0, 1.5, 0.6, 0x9cc8ff, 0.4, 2.4); },
  fileCab: (r, f, L, D, C) => { r.shade(L, D); const n = Math.max(1, Math.round(L / 0.6)), w = L / n; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const x = -L / 2 + (i + 0.5) * w, h = f.h / 3; bx(r, w - 0.02, h - 0.02, D, C.pol ? 0x8b97a6 : 0x6b6256, x, k * h, 0); bx(r, 0.16, 0.03, 0.03, STEEL, x, k * h + h * 0.6, D / 2 + 0.01, 'metal'); bx(r, 0.14, 0.07, 0.01, WHITE, x, k * h + h * 0.3, D / 2 + 0.004, 'plain'); } bx(r, 0.3, 0.1, 0.24, 0xe8d9a8, -L / 4, f.h, 0, 'plain'); r.at(L / 4, f.h, 0, 0, () => P.plant(r, 0.35)); },
  interTable: (r, f, L, D) => { P.table(r, L, D, f.h, 0x9aa3ad); for (const s of [-1, 1]) r.at(0, 0, s * 1.0, s > 0 ? PI : 0, () => P.chair(r, 0x39434f)); r.ring(0.06, 0.012, STEEL, 0, f.h + 0.02, 0, 'metal', [PI / 2, 0, 0]); bx(r, 0.24, 0.07, 0.16, 0x20242a, 0.55, f.h, 0.1); r.ball(0.014, 0xff3b30, 0.6, f.h + 0.075, 0.14, 'glow'); bx(r, 0.23, 0.012, 0.31, 0xe8d9a8, -0.4, f.h, 0.12, 'plain'); for (let i = 0; i < 3; i++) r.item([i, 7], 0.15, 0.01, 0.12, -0.1 + i * 0.17, f.h, -0.22); r.cyl(0.035, 0.03, 0.09, WHITE, -0.75, f.h, -0.2, 'plain', null, 10); },
  coffee: (r, f, L, D) => { r.shade(L, D); r.box(L, f.h - 0.05, D, 0xe6ebf1, 0, 0, 0, 'gloss'); r.box(L + 0.05, 0.05, D + 0.06, 0x33414f, 0, f.h - 0.05, 0, 'gloss'); for (let i = 0; i < 5; i++) r.box(L / 5 - 0.06, f.h - 0.25, 0.02, 0xd2dbe6, -L / 2 + (i + 0.5) * L / 5, 0.1, D / 2 + 0.005, 'gloss'); r.box(0.42, 0.44, 0.34, BLACK, -1.2, f.h, -0.05, 'gloss'); r.box(0.2, 0.05, 0.02, 0xffa94d, -1.2, f.h + 0.34, 0.13, 'glow'); r.box(0.5, 0.3, 0.36, STEEL, -0.4, f.h, -0.05, 'metal'); for (let i = 0; i < 5; i++) r.cyl(0.04, 0.034, 0.09, r.pick([WHITE, 0x1d4ed8, 0xd7263d]), 0.35 + i * 0.13, f.h, 0.1, 'gloss', null, 12); r.box(0.5, 0.06, 0.34, 0xf2d3a0, 1.5, f.h, 0); for (let i = 0; i < 6; i++) r.ring(0.055, 0.026, i % 2 ? 0xd98a4a : 0xe07aa0, 1.34 + (i % 3) * 0.15, f.h + 0.085, -0.07 + Math.floor(i / 3) * 0.14, 'gloss', [PI / 2, 0, 0]); r.box(L, 0.6, 0.32, 0xd2dbe6, 0, 1.75, -D / 2 + 0.17, 'gloss'); },
  sofa: (r, f, L, D, C) => { P.sofa(r, L, D, C.pol ? 0x2f4a78 : C.S.sofa); },
  table: (r, f, L, D, C) => { if (!C.pol) { r.shade(f.w, f.d); r.rbox(f.w, 0.08, f.d, 0x6b4a2e, 0, f.h - 0.08, 0, 0.03, 'gloss'); r.box(f.w - 0.4, 0.1, f.d - 0.4, 0x3a2618, 0, 0.12, 0); for (const a of [-1, 1]) for (const c of [-1, 1]) r.box(0.09, f.h, 0.09, 0x3a2618, a * (f.w / 2 - 0.09), 0, c * (f.d / 2 - 0.09)); for (let i = 0; i < 5; i++) r.box(0.065, 0.004, 0.095, i % 2 ? WHITE : 0xc1121f, -0.2 + i * 0.1, f.h, 0.2 - (i % 3) * 0.12, 'plain'); fill.bottles(r, 0.25, 0.6, f.h, 0.3, 0.36); r.cyl(0.09, 0.07, 0.03, 0x59626e, -0.45, f.h, -0.35, 'gloss'); P.cashStack(r, 0.1, f.h, -0.45, 3, 0.4); return; } r.shade(0.9, 0.9); r.cyl(0.55, 0.55, 0.04, 0xf2efe8, 0, f.h - 0.04, 0, 'gloss', null, 24); r.cyl(0.04, 0.05, f.h, STEEL, 0, 0, 0, 'metal'); r.cyl(0.28, 0.3, 0.03, STEEL, 0, 0, 0, 'metal', null, 18); for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.5; r.at(Math.sin(a) * 0.85, 0, Math.cos(a) * 0.85, a + PI, () => P.chair(r, [0xd97706, 0x2f5490, 0x3f7d5a][i])); } r.cyl(0.035, 0.03, 0.09, WHITE, 0.1, f.h, 0.1, 'plain', null, 10); },
  chiefDesk: (r, f, L, D) => { r.shade(L, D); bx(r, L, 0.08, D, 0x4a2a18, 0, f.h - 0.08, 0); bx(r, L - 0.3, f.h - 0.08, 0.06, 0x5b3520, 0, 0, D / 2 - 0.2); for (const s of [-1, 1]) { bx(r, 0.55, f.h - 0.08, D - 0.16, 0x5b3520, s * (L / 2 - 0.34), 0, 0); for (let k = 0; k < 3; k++) bx(r, 0.12, 0.025, 0.03, GOLD, s * (L / 2 - 0.34), 0.16 + k * 0.2, -D / 2 + 0.06, 'metal'); } bx(r, 1.1, 0.01, 0.6, 0x14532d, 0, f.h, -0.1, 'plain'); r.at(-0.75, f.h, 0.1, PI + 0.3, () => { bx(r, 0.04, 0.16, 0.04, BLACK, 0, 0, 0); bx(r, 0.56, 0.34, 0.03, BLACK, 0, 0.14, 0); P.screen(r, 0, 0.52, 0.3, 0, 0.31, 0.018); }); r.cyl(0.1, 0.15, 0.16, 0x14532d, 1.1, f.h + 0.32, 0.1, 'gloss'); r.cyl(0.015, 0.015, 0.34, GOLD, 1.1, f.h, 0.1, 'metal'); r.lamp(1.1, f.h + 0.3, 0.2, 0xffd9a0, 0.5, 1.6); r.picture(IT.signTexture('KOMENDANT', { bg: '#3a2618', edge: '#e7c66b' }), 0.7, 0.17, 0.1, f.h + 0.1, 0.42); r.at(0, 0, -1.15, 0, () => { r.shade(0.7, 0.7); r.rbox(0.72, 0.14, 0.66, 0x3a1d12, 0, 0.45, 0, 0.06, 'gloss'); r.rbox(0.7, 0.95, 0.15, 0x3a1d12, 0, 0.6, -0.3, 0.07, 'gloss'); for (const s of [-1, 1]) r.rbox(0.1, 0.28, 0.5, 0x3a1d12, s * 0.36, 0.5, 0, 0.04, 'gloss'); r.cyl(0.04, 0.04, 0.45, STEEL, 0, 0, 0, 'metal'); }); for (const s of [-0.7, 0.7]) r.at(s, 0, 1.35, PI, () => P.chair(r, 0x5b3520)); },
  books: (r, f, L, D) => P.shelf(r, L, D, f.h, { body: 0x5b3520, crown: GOLD, levels: 5, fn: fill.books }),
  bookcase: (r, f, L, D) => P.shelf(r, L, D, f.h, { body: DARKWOOD, levels: 4, fn: fill.bottles }),
  monDesk: (r, f, L, D) => { P.table(r, L, D, f.h, 0x2b3543); for (let i = 0; i < 5; i++) r.at(-L / 2 + 0.7 + i * 1.15, f.h, 0.12, PI, () => { bx(r, 0.04, 0.12, 0.04, BLACK, 0, 0, 0); bx(r, 0.98, 0.52, 0.04, BLACK, 0, 0.1, 0); cctvScreen(r, i, 0.94, 0.48, 0, 0.36, 0.023); }); for (let i = 0; i < 3; i++) bx(r, 0.46, 0.02, 0.16, 0x4b5563, -1.8 + i * 1.8, f.h, -0.28); r.ball(0.05, 0xb91c1c, 0.8, f.h + 0.02, -0.28, 'gloss'); for (let i = 0; i < 3; i++) r.at(-1.8 + i * 1.8, 0, -1.0, i * 0.2 - 0.2, () => P.officeChair(r, BLACK)); r.lamp(0, 1.3, -0.6, 0x7db8ff, 0.6, 2.8); },
  servers: (r, f, L, D) => { r.shade(L, D); for (const s of [-1, 1]) { bx(r, L / 2 - 0.04, f.h, D, 0x15181d, s * L / 4, 0, 0); for (let k = 0; k < 12; k++) { bx(r, L / 2 - 0.12, 0.11, 0.02, 0x2b323c, s * L / 4, 0.12 + k * 0.165, D / 2); for (let j = 0; j < 4; j++) bx(r, 0.018, 0.018, 0.01, r.pick([0x4ade80, 0x4ade80, 0x38bdf8, 0xfacc15]), s * L / 4 - 0.22 + j * 0.05, 0.17 + k * 0.165, D / 2 + 0.013, 'glow'); } } },
  desk: (r, f, L, D) => { P.desk(r, L, D, f.h, { scr: Math.floor(r.rnd() * 3) }); r.at(0, 0, -1.05, 0, () => P.officeChair(r, 0x1d2f4d)); bx(r, 0.26, 0.12, 0.34, 0xe8d9a8, 0.95, f.h, 0.1, 'plain'); },
  lectern: (r, f) => { r.shade(f.w, f.d); r.box(0.6, 1, 0.45, 0x7c5a3a, 0, 0, 0, 'gloss'); r.box(0.76, 0.05, 0.56, 0x5b4029, 0, 1.06, 0, 'gloss', [0.25, 0, 0]); r.picture(IT.badgeTexture(), 0.4, 0.4, 0, 0.62, 0.232, { alpha: true }); r.cyl(0.008, 0.008, 0.3, BLACK, 0.2, 1.22, 0, 'metal', [0.2, 0, 0], 6); r.ball(0.03, BLACK, 0.2, 1.38, 0.03); },
  chair: (r) => P.chair(r, 0x2f5490),
  crate: (r, f) => { P.crate(r, f.w, f.h, f.d); r.rbox(0.6, 0.3, 0.38, 0x2d3428, 0.1, f.h, 0, 0.12); },
  lootPile: (r) => { for (const [x, z, a, y] of [[-0.25, 0, 0.4, 0], [0.3, 0.15, 1.2, 0], [0, -0.25, 0.1, 0.32]]) r.at(x, y, z, a, () => { r.rbox(0.85, 0.36, 0.42, 0x2d3428, 0, 0, 0, 0.14); bx(r, 0.6, 0.02, 0.05, STEEL, 0, 0.36, 0, 'metal'); P.cashStack(r, 0, 0.34, 0.02, 3, 0.5); }); },
  vault: (r, f, L, D) => { P.safe(r, L, D, f.h); for (let i = 0; i < 6; i++) P.cashStack(r, L / 2 + 0.3 + (i % 3) * 0.2, 0, 0.5 - Math.floor(i / 3) * 0.14, 5 + i, 0.2); },
  moneyTable: (r, f, L, D) => { P.table(r, L, D, f.h, 0x6b4a2e); for (let i = 0; i < 14; i++) P.cashStack(r, -L / 2 + 0.3 + (i % 7) * 0.24, f.h, -0.35 + Math.floor(i / 7) * 0.16, 2 + (i * 5) % 7, 0.05); r.box(0.3, 0.2, 0.26, 0xcfd4da, 1.1, f.h, 0.1, 'gloss'); r.box(0.16, 0.05, 0.01, 0x4ade80, 1.1, f.h + 0.12, 0.236, 'glow'); for (let i = 0; i < 3; i++) r.box(0.2, 0.06, 0.09, 0xf0c04a, -0.4 + i * 0.24, f.h, 0.3, 'metal'); r.at(-0.2, 0, 1, PI, () => P.chair(r, 0x4a3226)); for (const s of [-1, 1]) r.rbox(0.6, 0.42, 0.4, 0x23262b, s * 0.9, 0, 0, 0.12); },
  deposit: (r, f, L, D) => { bx(r, L, f.h, D, 0x3a3f46, 0, 0, 0); for (let i = 0; i < 5; i++) for (let k = 0; k < 7; k++) { const x = -L / 2 + (i + 0.5) * L / 5, y = 0.06 + k * 0.3; bx(r, L / 5 - 0.03, 0.27, 0.03, (i * 3 + k) % 11 === 4 ? 0x0f1114 : 0xa9925a, x, y, D / 2, 'metal'); r.ball(0.018, STEEL, x + 0.09, y + 0.13, D / 2 + 0.025, 'metal'); } },
  goldPile: (r, f) => { r.shade(f.w, f.d); bx(r, f.w, 0.12, f.d, 0x8f6c43, 0, 0, 0, 'plain'); for (let k = 0; k < 4; k++) for (let i = 0; i < 5 - k; i++) for (let j = 0; j < 3; j++) bx(r, 0.2, 0.09, 0.24, 0xf0c04a, (i - (4 - k) / 2) * 0.23, 0.12 + k * 0.095, (j - 1) * 0.27, 'metal'); r.lamp(0, 1.2, 0.6, 0xffd98a, 0.5, 1.8); },
  bar: (r, f, L, D) => { P.counter(r, L, D * 0.7, f.h, { body: 0x5b4029, trim: GOLD, top: 0x2a1a10, extras: false }); fill.bottles(r, -L / 2 + 0.3, -L / 2 + 1.5, f.h, 0.3, 0.36); for (let i = 0; i < 5; i++) r.cyl(0.035, 0.028, 0.1, 0xcfe3ea, 0.4 + i * 0.13, f.h, 0, 'gloss', null, 10); for (let i = 0; i < 4; i++) r.at(-1.8 + i * 1.2, 0, 0.85, 0, () => { r.shade(0.36, 0.36); r.cyl(0.18, 0.18, 0.08, 0x7a2f22, 0, 0.7, 0, 'gloss', null, 16); r.cyl(0.02, 0.02, 0.7, STEEL, 0, 0, 0, 'metal', null, 8); r.cyl(0.17, 0.19, 0.03, STEEL, 0, 0, 0, 'metal', null, 16); }); bx(r, L - 0.4, 0.03, 0.02, 0xffb347, 0, 0.14, D * 0.36, 'glow'); for (let i = 0; i < 3; i++) light.pendant(r, -1.6 + i * 1.6, 0, { c: 0xffb865, p: 0.5, y: 2.3, rad: 0.18, range: 2 }); },
  kitchenRow: (r, f, L, D) => { r.shade(L, D); bx(r, L, f.h - 0.05, D, 0x4a5a50, 0, 0, 0); bx(r, L + 0.04, 0.05, D + 0.04, 0x2a1a10, 0, f.h - 0.05, 0); for (let i = 0; i < 8; i++) bx(r, L / 8 - 0.06, f.h - 0.28, 0.02, 0x5b6d61, -L / 2 + (i + 0.5) * L / 8, 0.12, D / 2 + 0.005); bx(r, 0.7, 0.86, 0.03, 0x20242a, -1.6, 0.02, D / 2 + 0.01); for (const [a, b] of [[-0.18, -0.12], [0.18, -0.12], [-0.18, 0.14], [0.18, 0.14]]) r.cyl(0.1, 0.1, 0.012, 0x15181c, -1.6 + a, f.h, b, 'metal'); r.cyl(0.14, 0.12, 0.16, STEEL, -1.78, f.h + 0.01, 0.12, 'metal'); bx(r, 0.7, 0.02, 0.4, 0x9aa8b2, 0.6, f.h, 0, 'metal'); r.cyl(0.02, 0.02, 0.3, STEEL, 0.6, f.h, -0.2, 'metal'); bx(r, 0.5, 0.3, 0.36, STEEL, 1.9, f.h, -0.05, 'metal'); bx(r, L, 0.6, 0.34, 0x5b6d61, 0, 1.75, -D / 2 + 0.17); P.ledBar(r, L - 0.2, 0, 1.73, -D / 2 + 0.3, 0xffe2ad); r.lamp(0, 1.6, 0.3, 0xffe2ad, 0.4, 2.6); },
  fridge: (r, f) => { r.shade(f.w, f.d); bx(r, f.w - 0.05, f.h, f.d - 0.1, 0xc9ced4, 0, 0, 0); bx(r, f.w - 0.06, 0.015, 0.02, BLACK, 0, 1.25, f.d / 2 - 0.05); for (const y of [0.7, 1.35]) bx(r, 0.03, 0.4, 0.04, STEEL, -f.w / 2 + 0.12, y, f.d / 2 - 0.03, 'metal'); for (let i = 0; i < 5; i++) r.item([i, 7], 0.12, 0.13, 0.01, -0.1 + (i % 3) * 0.17, 1.35 + Math.floor(i / 3) * 0.2, f.d / 2 - 0.044); },
  diner: (r, f, L, D) => { P.table(r, L, D, f.h, 0x8a5a35); for (const a of [-0.6, 0.6]) for (const s of [-1, 1]) r.at(a, 0, s * 0.95, s > 0 ? PI : 0, () => P.chair(r, 0x4a3226)); r.cyl(0.2, 0.2, 0.03, 0xe9d9b0, -0.3, f.h, 0, 'plain', null, 18); r.cyl(0.18, 0.18, 0.035, 0xd98a2b, -0.3, f.h, 0, 'plain', null, 18); for (let i = 0; i < 6; i++) r.cyl(0.03, 0.03, 0.04, 0xb91c1c, -0.3 + Math.cos(i) * 0.1, f.h, Math.sin(i) * 0.1, 'plain', null, 8); fill.bottles(r, 0.2, 0.7, f.h, 0.3, 0.36); for (let i = 0; i < 6; i++) bx(r, 0.065, 0.004, 0.095, i % 2 ? WHITE : 0xc1121f, 0.6 + (i % 3) * 0.09, f.h, -0.3 + Math.floor(i / 3) * 0.12, 'plain'); },
  arcade: (r, f) => { r.shade(f.d, f.w); r.box(0.8, 1.85, 0.7, 0x2b1640, 0, 0, -0.04, 'gloss'); r.box(0.74, 0.22, 0.04, 0xff5ad1, 0, 1.6, 0.32, 'glow'); r.box(0.64, 0.5, 0.03, BLACK, 0, 1.28, 0.3, 'gloss', [-0.2, 0, 0]); P.screen(r, 4, 0.58, 0.44, 0, 1.283, 0.318, -0.2); r.box(0.76, 0.06, 0.34, 0x3b1d5c, 0, 0.95, 0.42, 'gloss'); r.cyl(0.012, 0.012, 0.1, BLACK, -0.2, 1, 0.42); r.ball(0.03, 0xd7263d, -0.2, 1.12, 0.42, 'gloss'); for (let i = 0; i < 4; i++) r.cyl(0.022, 0.022, 0.02, [0xfacc15, 0x22d3ee, 0xf472b6, 0x4ade80][i], 0.05 + (i % 2) * 0.1, 1.01, 0.37 + Math.floor(i / 2) * 0.09, 'glow', null, 10); r.lamp(0, 1.4, 0.9, 0xc07bff, 0.35, 1.3); },
  pool: (r, f, L, D) => { r.shade(L, D); r.box(L, 0.22, D, 0x4a2f1e, 0, 0.62, 0, 'gloss'); r.box(L - 0.26, 0.02, D - 0.26, 0x1d7a4c, 0, 0.83, 0); for (const s of [-1, 1]) { r.box(L, 0.07, 0.13, 0x6b4327, 0, 0.82, s * (D / 2 - 0.065), 'gloss'); r.box(0.13, 0.07, D, 0x6b4327, s * (L / 2 - 0.065), 0.82, 0, 'gloss'); } for (const x of [-1, 0, 1]) for (const s of [-1, 1]) r.cyl(0.065, 0.065, 0.075, 0x0b0c0e, x * (L / 2 - 0.12), 0.82, s * (D / 2 - 0.12)); for (const a of [-1, 1]) for (const c of [-1, 1]) r.box(0.16, 0.62, 0.16, 0x4a2f1e, a * (L / 2 - 0.25), 0, c * (D / 2 - 0.22), 'gloss'); const C = [0xf2c21a, 0x1d4ed8, 0xd7263d, 0x7b2d8b, 0xe76f26, 0x166534, 0x7f1d1d, 0x111111, 0xf2c21a, 0x1d4ed8]; let k = 0; for (let i = 0; i < 4; i++) for (let j = 0; j <= i; j++) r.ball(0.045, C[k++], 0.5 + i * 0.085, 0.89, (j - i / 2) * 0.095, 'gloss'); r.ball(0.045, WHITE, -0.75, 0.89, 0.06, 'gloss'); r.cyl(0.008, 0.016, 1.45, 0xd8b27a, -0.9, 0.93, 0.3, 'gloss', [0, 0.12, PI / 2], 8); },
  speakers: (r) => { for (const s of [0, 1]) { bx(r, 0.7, 0.8, 0.6, 0x15181c, 0, s * 0.82, 0); r.cyl(0.27, 0.27, 0.03, 0x2b2f35, 0, 0.38 + s * 0.82, 0.31, 'gloss', [PI / 2, 0, 0], 24); r.cyl(0.1, 0.1, 0.04, 0x59626e, 0, 0.38 + s * 0.82, 0.32, 'metal', [PI / 2, 0, 0], 18); } },
  planTable: (r, f, L, D) => { P.table(r, L, D, f.h, 0x6b4a2e); r.picture(IT.mapTexture(r.map, true), 1.55, 1.55, -0.3, f.h + 0.008, 0, { rx: -PI / 2 }); r.box(0.5, 0.012, 0.36, WHITE, 1.1, f.h, 0.3); r.box(0.44, 0.012, 0.32, 0xe8d9a8, 1.22, f.h + 0.012, 0.18); P.cashStack(r, 1.25, f.h, -0.45, 5, 0.2); P.pistol(r, 0.95, f.h + 0.03, -0.45); r.cyl(0.045, 0.045, 0.1, 0xd7263d, -1.4, f.h, 0.55, 'gloss'); for (const s of [-1, 1]) r.at(s * 1.0, 0, 1.25, PI + s * 0.2, () => P.chair(r, 0x4a3226)); },
  pcDesk: (r, f, L, D) => { P.table(r, L, D, f.h, 0x3a2f2a); for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.62; bx(r, 0.58, 0.36, 0.03, BLACK, x, f.h + 0.12, -0.2); P.screen(r, [1, 3, 1][i], 0.54, 0.32, x, f.h + 0.3, -0.183); } bx(r, 0.44, 0.02, 0.15, 0x33373d, 0, f.h, 0.15); r.cyl(0.06, 0.05, 0.12, 0x16a34a, 0.7, f.h, 0.15, 'gloss'); r.at(0, 0, 0.9, PI, () => P.officeChair(r, 0x7a1d2b)); r.lamp(0, 1.4, 0.6, 0x4ade80, 0.45, 2.2); },
  bunkbed: (r, f) => { r.shade(f.w, f.d); for (const a of [-1, 1]) for (const b of [-1, 1]) bx(r, 0.07, f.h, 0.07, 0x3b424b, a * (f.w / 2 - 0.05), 0, b * (f.d / 2 - 0.05), 'metal'); for (const [y, c] of [[0.35, 0x6b2f2a], [1.3, 0x35506b]]) { bx(r, f.w - 0.08, 0.06, f.d - 0.06, 0x3b424b, 0, y, 0, 'metal'); r.rbox(f.w - 0.14, 0.16, f.d - 0.14, 0xdedbd2, 0, y + 0.06, 0, 0.05); r.rbox(f.w - 0.1, 0.08, f.d * 0.6, c, 0, y + 0.18, f.d * 0.16, 0.03); r.rbox(f.w - 0.4, 0.12, 0.36, WHITE, 0, y + 0.22, -f.d / 2 + 0.34, 0.05); } for (let i = 0; i < 4; i++) bx(r, 0.03, 0.03, 0.4, STEEL, -f.w / 2, 0.45 + i * 0.28, f.d / 2 - 0.35, 'metal'); },
  punchbag: (r) => { r.cyl(0.2, 0.2, 1.1, 0x8c1d2c, 0, 0.7, 0, 'gloss', null, 20); for (const y of [0.95, 1.5]) r.cyl(0.205, 0.205, 0.05, BLACK, 0, y, 0, 'gloss', null, 20); r.cyl(0.012, 0.012, r.H - 1.8, STEEL, 0, 1.8, 0, 'metal', null, 6); r.shade(0.4, 0.4); },
  car: (r, f) => { r.shade(f.w, f.d); for (const s of [-1, 1]) { bx(r, 0.12, 0.014, f.d + 1.4, 0xf2b41a, s * (f.w / 2 + 0.45), 0, 0, 'plain'); } },
  moto: (r, f) => { r.shade(f.w, f.d); },
};

// ------------------------------------------------------------------ dekoracje ścian: W(strona, t, fn) – układ przy ścianie pokoju, przód do środka
function caseBoard(r, w, items = 8) { // tablica śledcza: mapa, zdjęcia, czerwone nitki
  bx(r, w, 1.6, 0.05, 0x9b7547, 0, 1.3, 0.02, 'plain'); for (const y of [1.26, 2.88]) bx(r, w + 0.1, 0.06, 0.08, 0x5b4029, 0, y, 0.03); r.picture(IT.mapTexture(r.map, false), 1.4, 1.4, 0, 2.1, 0.05);
  for (let i = 0; i < items; i++) { const s = i < items / 2 ? -1 : 1, k = i % (items / 2), x = s * (1 + k * (w / 2 - 1.2) / (items / 2 - 1 || 1)), y = 1.8 + (k % 2) * 0.6; bx(r, 0.38, 0.45, 0.01, WHITE, x, y - 0.22, 0.055, 'plain'); r.item([i % 8, 7], 0.32, 0.3, 0.008, x, y - 0.13, 0.064); const l = Math.hypot(x, y - 2.1); r.box(l, 0.012, 0.006, 0xc1121f, x / 2, (y + 2.1) / 2, 0.075, 'plain', [0, 0, Math.atan2(y - 2.1, x)]); r.ball(0.022, 0xc1121f, x, y, 0.08); }
}
const poster = (k, w = 0.95, y = 1.95) => (r) => r.frame(IT.posterTexture(k), w, w * 1.48, 0, y, 0, 0, 0x1b1d21);
const clock = (r) => { r.cyl(0.24, 0.24, 0.05, BLACK, 0, 2.7, 0.03, 'gloss', [PI / 2, 0, 0], 28); r.cyl(0.21, 0.21, 0.055, WHITE, 0, 2.7, 0.03, 'plain', [PI / 2, 0, 0], 28); bx(r, 0.015, 0.15, 0.01, BLACK, 0, 2.7, 0.06); r.box(0.02, 0.1, 0.01, BLACK, 0.04, 2.72, 0.06, 'plain', [0, 0, -1.2]); };
const tv = (w, i) => (r) => { bx(r, w, w * 0.57, 0.07, BLACK, 0, 1.35, 0.03); P.screen(r, i, w - 0.1, w * 0.57 - 0.1, 0, 1.35 + w * 0.285, 0.07); r.lamp(0, 1.9, 0.8, 0x9cc8ff, 0.35, 2); };
const flag = (c1, c2) => (r) => { r.cyl(0.16, 0.2, 0.06, GOLD, 0, 0, 0.35, 'metal'); r.cyl(0.02, 0.02, 2.5, GOLD, 0, 0, 0.35, 'metal', null, 8); r.ball(0.05, GOLD, 0, 2.53, 0.35, 'metal'); bx(r, 0.5, 0.55, 0.05, c1, 0.24, 1.85, 0.35, 'plain'); bx(r, 0.5, 0.55, 0.05, c2, 0.24, 1.3, 0.35, 'plain'); };
const extinguisher = (r) => { r.cyl(0.09, 0.09, 0.42, 0xc8161d, 0, 0.75, 0.12, 'gloss'); r.cyl(0.03, 0.05, 0.08, BLACK, 0, 1.17, 0.12, 'gloss'); bx(r, 0.2, 0.2, 0.01, 0xc8161d, 0, 1.5, 0.01, 'plain'); };
const vent = (r) => { bx(r, 0.9, 0.4, 0.04, 0x9aa3ad, 0, 2.75, 0.02, 'metal'); for (let i = 0; i < 5; i++) bx(r, 0.8, 0.02, 0.02, 0x3b424b, 0, 2.8 + i * 0.07, 0.045, 'plain'); };
const neon = (t, c, w = 3.4, y = 2.9) => (r) => { r.picture(IT.neonTexture(t, c), w, w / 4, 0, y, 0.08, { neon: true }); r.lamp(0, y - 0.2, 0.9, c, 0.5, 2.8); };
const DECOR = {
  hq: (W) => {
    W('lobby', 'B', 0, (r) => { r.picture(IT.badgeTexture(), 1.9, 1.9, 0, 2.55, 0.06, { alpha: true }); r.lamp(0, 2.6, 1, 0xcfe2ff, 0.5, 2.6); });
    for (const s of [-1, 1]) { W('lobby', 'B', s * 3.4, flag(s < 0 ? WHITE : 0x1d4ed8, s < 0 ? 0xd22f3c : 0x1d4ed8)); W('lobby', 'B', s * 2.2, (r) => r.frame(IT.posterTexture('notice'), 0.8, 1.18, 0, 2, 0)); }
    W('lobby', 'L', 13.4, poster('wanted')); W('lobby', 'L', 14.8, poster('wanted')); W('lobby', 'L', 16.2, poster('notice')); W('lobby', 'R', 15, clock); W('lobby', 'R', 9.6, extinguisher);
    W('stairs', 'S', 1.6, (r) => { r.picture(IT.signTexture('TABLICA OGŁOSZEŃ', { bg: '#1e3a6e', edge: '#e7c66b' }), 3.2, 0.5, 0, 2.95, 0.03); for (let i = 0; i < 5; i++) r.frame(IT.posterTexture(i === 2 ? 'city' : 'notice'), 0.7, 1, -2 + i, 2, 0, 0, GOLD); r.lamp(0, 2.8, 0.9, 0xfff2d8, 0.4, 2.6); });
    W('stairs', 'L', 2.2, tv(1.5, 2)); W('stairs', 'R', 3.4, poster('notice'));
    W('armory', 'B', -20.9, (r) => P.lockers(r, 0.9, 0.5, 2, 0x3a5a86)); W('armory', 'F', -19, poster('notice')); W('armory', 'F', -13, (r) => { bx(r, 3, 1.3, 0.05, 0x30435f, 0, 1.2, 0.03); for (let i = 0; i < 6; i++) { r.rbox(0.36, 0.5, 0.14, 0x1c2a3b, -1.2 + i * 0.48, 1.45, 0.14, 0.06); bx(r, 0.24, 0.08, 0.01, WHITE, -1.2 + i * 0.48, 1.72, 0.216, 'plain'); } }); W('armory', 'F', -10.4, extinguisher); W('armory', 'L', 1.6, vent);
    W('garage', 'L', 8.8, extinguisher); W('garage', 'R', 13, poster('car')); W('garage', 'B', -20.4, (r) => r.picture(IT.signTexture('SERWIS RADIOWOZÓW', { bg: '#1e3a6e', edge: '#facc15' }), 2.6, 0.65, 0, 3, 0.05));
    W('jail', 'B', 13.3, (r) => { bx(r, 1.3, 0.7, 0.04, 0xbfe0f5, 0, 2.6, 0.03, 'glow'); for (let i = -3; i <= 3; i++) r.cyl(0.02, 0.02, 0.76, 0x33373d, i * 0.18, 2.57, 0.08, 'metal', null, 8); }); W('jail', 'B', 17.7, (r) => { bx(r, 1.3, 0.7, 0.04, 0xbfe0f5, 0, 2.6, 0.03, 'glow'); for (let i = -3; i <= 3; i++) r.cyl(0.02, 0.02, 0.76, 0x33373d, i * 0.18, 2.57, 0.08, 'metal', null, 8); });
    W('jail', 'L', 3, (r) => { for (let g = 0; g < 5; g++) { for (let i = 0; i < 4; i++) bx(r, 0.014, 0.18, 0.006, 0xf4f4f2, g * 0.36 + i * 0.06 - 0.8, 1.75, 0.006, 'plain'); r.box(0.28, 0.014, 0.006, 0xf4f4f2, g * 0.36 - 0.71, 1.84, 0.01, 'plain', [0, 0, 0.5]); } }); W('jail', 'R', 2.6, poster('wanted', 0.7));
    W('cells', 'F', 11.6, (r) => { r.frame(IT.posterTexture('notice'), 0.9, 1.33, 0, 1.95, 0); }); W('cells', 'F', 14.6, (r) => { bx(r, 1.8, 2.1, 0.03, 0xe8ecef, 0, 0.2, 0.02, 'plain'); for (let i = 0; i < 9; i++) bx(r, i % 2 ? 0.5 : 1.8, 0.015, 0.01, BLACK, i % 2 ? -0.65 : 0, 0.4 + i * 0.22, 0.04, 'plain'); }); W('cells', 'R', 7, (r) => { bx(r, 0.7, 0.5, 0.12, 0x59626e, 0, 1.3, 0.06); for (let i = 0; i < 5; i++) r.ring(0.04, 0.007, GOLD, -0.24 + i * 0.12, 1.5, 0.14); });
    W('dispatch', 'R', 15.6, (r) => { r.frame(IT.mapTexture(r.map, false), 2, 2, 0, 1.95, 0, 0, BLACK); r.lamp(0, 2.2, 1, 0xcfe6ff, 0.35, 2.2); }); W('dispatch', 'B', 12, tv(2.2, 7)); W('dispatch', 'L', 15.4, clock);
    W('interro', 'L', 13.6, (r) => { bx(r, 3.4, 1.3, 0.05, 0x20262e, 0, 1.15, 0.02); bx(r, 3.2, 1.1, 0.02, 0x6f8391, 0, 1.25, 0.05, 'metal'); }); W('interro', 'B', 20.7, clock); W('interro', 'R', 10.3, (r) => { bx(r, 0.2, 0.14, 0.3, BLACK, 0, 3.1, 0.2); r.ball(0.02, 0xff3b30, 0.05, 3.2, 0.36, 'glow'); });
  },
  hqUp: (W) => {
    W('uhall', 'L', 2.4, poster('city')); W('uhall', 'R', 2.6, (r) => { for (let i = 0; i < 4; i++) r.frame(IT.posterTexture(['city', 'forest', 'notice', 'car'][i]), 0.5, 0.74, -0.9 + i * 0.62, 2, 0, 0, 0x5b4029); }); W('uhall', 'F', 1.6, clock);
    W('chief', 'L', 15.6, (r) => { for (let i = 0; i < 5; i++) r.frame(IT.posterTexture('notice'), 0.42, 0.56, -0.7 + (i % 3) * 0.6, 1.6 + Math.floor(i / 3) * 0.72, 0, 0, GOLD); }); W('chief', 'B', -2.2, (r) => { r.picture(IT.badgeTexture(), 1.5, 1.5, 0, 2.2, 0.05, { alpha: true }); }); W('chief', 'F', -8.6, flag(WHITE, 0xd22f3c)); W('chief', 'R', 15.6, (r) => { r.frame(IT.posterTexture('forest'), 1.2, 1.6, 0, 2, 0, 0, GOLD); });
    W('monitor', 'B', 3.65, (r) => { for (let i = 0; i < 6; i++) { const x = (i % 3 - 1) * 1.24, y = 1.98 - Math.floor(i / 3) * 0.75; bx(r, 1.21, 0.72, 0.06, BLACK, x, y, 0.03); if (i < 5) cctvScreen(r, i, 1.16, 0.655, x, y + 0.36, 0.065); else r.picture(IT.signTexture('MONITORING MIEJSKI', { bg: '#0b2447', edge: '#4d9dff', sub: '5 KAMER · NA ŻYWO', w: 512, h: 288 }), 1.16, 0.655, x, y + 0.36, 0.065, { glow: true }); } r.lamp(0, 2, 1, 0x8cc4ff, 0.7, 3); }); W('monitor', 'L', 13.5, (r) => { r.picture(IT.mapTexture(r.map, false), 2.4, 2.4, 0, 1.95, 0.05, { glow: true, tint: 0x9fd0ff }); });
    W('detect', 'F', 17.4, (r) => caseBoard(r, 5.4, 8)); W('detect', 'L', 2.2, poster('wanted')); W('detect', 'R', 7, clock); W('detect', 'B', 10.4, poster('wanted', 0.8));
    W('brief', 'B', 17, (r) => { bx(r, 4.4, 2.3, 0.05, BLACK, 0, 1.1, 0.02); r.picture(IT.mapTexture(r.map, false), 2.2, 2.2, -1, 2.25, 0.052, { glow: true }); r.picture(IT.posterTexture('wanted'), 0.74, 1.08, 0.75, 2.75, 0.054); r.picture(IT.posterTexture('wanted'), 0.74, 1.08, 1.6, 2.75, 0.054); r.picture(IT.posterTexture('notice'), 0.74, 1.08, 1.2, 1.65, 0.054); r.lamp(0, 2.4, 1.2, 0xcfe6ff, 0.5, 3); }); W('brief', 'L', 16, flag(0x1d4ed8, 0x1d4ed8)); W('brief', 'L', 10, poster('notice'));
  },
  hideout: (W, S) => {
    W('hall', 'B', -4.7, neon('$ $ $', S.neon2, 3.2)); W('hall', 'B', 5.8, neon(S.neon[0], S.neon[1], 3.6)); W('hall', 'L', 14.2, poster('city')); W('hall', 'L', 9, (r) => { bx(r, 1.6, 0.05, 0.1, 0x4a2f1e, 0, 1.8, 0.05); for (let i = 0; i < 5; i++) { bx(r, 0.03, 0.08, 0.1, STEEL, -0.6 + i * 0.3, 1.74, 0.09, 'metal'); if (i % 2) r.rbox(0.34, 0.8, 0.14, r.pick([0x23262b, 0x3b424b, 0x4a3226]), -0.6 + i * 0.3, 0.95, 0.13, 0.06); } }); W('hall', 'R', 8.8, poster('wanted'));
    W('stairs', 'S', 1.4, neon('WITAJ W DOMU', S.neon2, 4.4, 2.1)); for (let i = 0; i < 3; i++) W('stairs', 'S', 0.4 + i, poster(['gem', 'car', 'city'][i], 0.42, 1.3)); W('stairs', 'S', 4.4, (r) => { bx(r, 1.2, 0.08, 0.3, 0x4a2f1e, 0, 1.3, 0.15); fill.bottles(r, -0.5, 0.5, 1.38, 0.24, 0.32); });
    W('stairs', 'L', 6.4, poster('gem', 0.7)); W('stairs', 'R', 2.8, (r) => { r.cyl(0.42, 0.42, 0.05, 0x20242a, 0, 1.8, 0.03, 'gloss', [PI / 2, 0, 0], 28); for (let i = 0; i < 4; i++) r.cyl(0.36 - i * 0.09, 0.36 - i * 0.09, 0.055 + i * 0.004, i % 2 ? 0xe9e2cf : i ? 0x166534 : 0xb91c1c, 0, 1.8, 0.03, 'plain', [PI / 2, 0, 0], 28); r.cyl(0.006, 0.006, 0.2, GOLD, 0.05, 1.85, 0.14, 'metal', [PI / 2, 0, 0], 6); });
    W('store', 'F', -15.5, (r) => { for (let i = 0; i < 6; i++) { r.box(0.05, 0.9, 0.05, 0x23262b, -1 + i * 0.4, 1.7, 0.07, 'metal', [0, 0, 0.25]); r.box(0.16, 0.05, 0.05, 0x23262b, -0.9 + i * 0.4, 2.12, 0.07, 'metal', [0, 0, 0.8]); } bx(r, 2.8, 0.06, 0.06, 0x3a2618, 0, 1.5, 0.05); }); W('store', 'F', -9, poster('wanted')); W('store', 'B', -16.9, (r) => P.shelf(r, 1.2, 0.5, 2.2, { body: 0x5b4a3a, levels: 4, fn: fill.cartons, led: false }));
    W('garage', 'B', -13, (r) => { r.picture(IT.signTexture('WARSZTAT U SZWAGRA', { bg: '#3a2618', edge: '#f2b41a' }), 3.4, 0.85, 0, 2.9, 0.05); }); W('garage', 'R', 13.4, poster('car')); W('garage', 'B', -9.4, poster('car')); W('garage', 'F', -7.6, extinguisher);
    W('vault', 'R', 2.8, neon('$ $ $', '#ffd34d', 2.2, 2.6)); W('vault', 'F', 13, (r) => { bx(r, 4.6, 2, 0.06, 0x2f343a, 0, 0.5, 0.03); for (let i = 0; i < 4; i++) r.at(-1.65 + i * 1.1, 0, 0.18, 0, () => { bx(r, 0.95, 0.04, 0.3, STEEL, 0, 1, 0, 'metal'); bx(r, 0.95, 0.04, 0.3, STEEL, 0, 1.7, 0, 'metal'); for (let k = 0; k < 4; k++) { P.cashStack(r, -0.3 + k * 0.2, 1.04, 0, 3 + (i + k) % 5, PI / 2); if (i % 2) bx(r, 0.16, 0.06, 0.24, 0xf0c04a, -0.3 + k * 0.2, 1.74, 0, 'metal'); else r.gem(0.05, [0x8fd3ff, 0xff6b88, 0x6be39a, 0xffffff][k], -0.3 + k * 0.2, 1.8, 0); } }); });
    W('kitchen', 'R', 10.2 - 0.2, neon('BAR', S.neon2, 1.4, 2.9)); W('kitchen', 'L', 9, poster('forest')); W('kitchen', 'L', 15, tv(1.6, 6));
  },
  hideoutUp: (W, S) => {
    W('uhall', 'L', 1.8, poster('wanted')); W('uhall', 'R', 2, poster('gem')); W('uhall', 'F', 6, poster('city')); W('uhall', 'F', -3.4, (r) => { bx(r, 1.6, 0.9, 0.05, 0x20242a, 0, 1.6, 0.02); for (let i = 0; i < 3; i++) P.screen(r, 7, 0.46, 0.34, -0.5 + i * 0.5, 2.05, 0.05); });
    W('salon', 'B', -4.2, tv(2.3, 6)); W('salon', 'R', 9, neon(S.neon[0], S.neon[1], 3.6, 2.7)); W('salon', 'L', 15.7, (r) => r.picture(IT.badgeTexture(true), 1.5, 1.5, 0, 2, 0.05, { alpha: true })); W('salon', 'R', 14.6, (r) => { bx(r, 1, 1.5, 0.05, 0x4a2f1e, 0, 1.1, 0.02); for (let i = 0; i < 5; i++) r.cyl(0.01, 0.018, 1.45, 0xd8b27a, -0.3 + i * 0.15, 1.13, 0.07, 'gloss', null, 8); });
    W('plan', 'F', 13.6, (r) => { bx(r, 5, 1.8, 0.05, 0x9b7547, 0, 1.2, 0.02, 'plain'); r.picture(IT.mapTexture(r.map, true), 1.65, 1.65, 0, 2.1, 0.05); for (let i = 0; i < 8; i++) { const s = i < 4 ? -1 : 1, x = s * (1.1 + (i % 4) * 0.4), y = 1.75 + (i % 2) * 0.6; bx(r, 0.34, 0.42, 0.01, WHITE, x, y - 0.2, 0.055, 'plain'); r.item([i, 7], 0.28, 0.28, 0.008, x, y - 0.11, 0.063); const l = Math.hypot(x, y - 2.1); r.box(l, 0.013, 0.006, 0xc1121f, x / 2, (y + 2.1) / 2, 0.076, 'plain', [0, 0, Math.atan2(y - 2.1, x)]); } P.ledBar(r, 4.6, 0, 3.08, 0.12, 0xffe2ad); r.lamp(0, 2.6, 1, 0xffe2ad, 0.5, 3); }); W('plan', 'L', 2, poster('gem'));
    W('bunks', 'L', 15.2, poster('car')); W('bunks', 'L', 9.4, poster('city')); W('bunks', 'F', 9, poster('forest', 0.7)); W('bunks', 'B', 14.4, neon('Zzz', S.neon2, 1.6, 2.4));
  },
};

// v45: monitor z obrazem z kamery miejskiej nr i – obraz dokłada cctv.js w zapisanym miejscu
function cctvScreen(r, i, w, h, x, y, z) { (r.cctv ||= []).push([r.mat4(x, y, z, w, h, 1).premultiply(r.M), i]); }

export function buildBaseRoom(r, b, F, map) {
  r.map = map;
  const theme = b.enter.theme, isPol = theme.startsWith('hq'), up = b.storey === 1, S = DENS[(b.baseIndex || 0) % 3], plan = b.plan, P0 = PLANS[isPol ? 'police' : 'thieves'], st = P0.stairs;
  const X = (x) => x - plan.cx, Z = (v) => v - plan.cv, hole = [X(st.x0), X(st.x1), Z(0), Z(st.v1 + 0.15)];
  const FS = faces(b, F), RT = isPol ? ROOMS[theme] : denRooms(S)[theme], rects = {};
  for (const [name, q] of Object.entries(plan.rooms)) {
    const T = RT[name], R = rects[name] = [Math.max(-r.hw, X(q[0])), Math.min(r.hw, X(q[1])), Math.max(-r.hd, Z(q[2])), Math.min(r.hd, Z(q[3]))], cut = name === (up ? 'uhall' : 'stairs') ? hole : null;
    for (const c of minus(R, cut)) { r.floor(T.floor, T.fc ?? 0xffffff, c); if (!up) r.sheet(T.ceil, T.cc ?? 0xffffff, [0, r.H, 0], [1, 0, 0], [0, 0, 1], [c[0], c[1]], [c[2], c[3]], [0, -1, 0]); }
    if (up) r.sheet(T.ceil, T.cc ?? 0xffffff, [0, r.H, 0], [1, 0, 0], [0, 0, 1], [R[0], R[1]], [R[2], R[3]], [0, -1, 0]);
    const RF = roomFaces(FS, R);
    walls(r, RF, { wall: T.wall, wallC: T.wc, low: T.low, lowC: T.lc }, { base: T.base, cap: T.cap ?? null, crown: T.crown });
    if (isPol && T.lamp === 'panel') for (const f of RF) band(r, f, r.H - 0.24, 0.035, 0.04, 0x4d9dff, 'glow');
    lampsIn(r, T, R, up ? null : cut);
    // opaski drzwi i tabliczki z nazwą pokoju (od strony, z której się wchodzi)
    for (const f of RF) for (const h of f.holes) if (h.door && !h.closed) {
      const c = (h.a + h.b) / 2, w = h.b - h.a; if (c < f.a0 || c > f.a1) continue;
      const tc = isPol ? 0x1b2f50 : 0x2a1d15, q = f.plane + f.n * 0.03, D = (ww, hh, a, y) => (f.alongX ? r.box(ww, hh, 0.07, tc, a, y, q, 'gloss') : r.box(0.07, hh, ww, tc, q, y, a, 'gloss'));
      D(0.12, h.y1, h.a - 0.06, 0); D(0.12, h.y1, h.b + 0.06, 0); D(w + 0.24, 0.12, c, h.y1);
      const other = Object.entries(plan.rooms).find(([n, o]) => { if (n === name) return false; const px = f.alongX ? c + plan.cx : f.plane - f.n * 0.8 + plan.cx, pv = f.alongX ? f.plane - f.n * 0.8 + plan.cv : c + plan.cv; return px > o[0] && px < o[1] && pv > o[2] && pv < o[3]; });
      const sg = other && RT[other[0]].sign; if (!sg) continue;
      const tex = isPol ? IT.signTexture(sg, { bg: '#1e3a6e', edge: '#e7c66b' }) : IT.signTexture(sg, { bg: '#2a1a10', edge: '#c8a24a' });
      if (f.alongX) r.at(c, 0, f.plane + f.n * 0.05, f.n > 0 ? 0 : PI, () => r.picture(tex, 1.7, 0.42, 0, h.y1 + 0.42, 0.01)); else r.at(f.plane + f.n * 0.05, 0, c, f.n > 0 ? PI / 2 : -PI / 2, () => r.picture(tex, 1.7, 0.42, 0, h.y1 + 0.42, 0.01));
    }
  }
  doorsInside(r, FS, isPol);
  // bramy garażu od środka
  for (const f of FS) for (const h of f.holes) if (h.roller) { const c = (h.a + h.b) / 2, w = h.b - h.a; for (let i = 0; i < 10; i++) r.box(w - 0.02, h.y1 / 10 - 0.012, 0.06 + (i % 2) * 0.03, isPol ? 0x8fa0b5 : 0x75695c, c, i * h.y1 / 10, f.plane - f.n * 0.02, 'gloss'); r.cyl(0.22, 0.22, w + 0.3, 0x59626e, c, h.y1 + 0.2, f.plane + f.n * 0.25, 'metal', [0, 0, PI / 2], 16); }
  if (!up) { // schody: stopnie, podstopnice, policzki i poręcz
    const n = 24, L = st.x1 - st.x0, H = P0.F, cz = Z((st.v1 + 0.35) / 2), w = st.v1 - 0.35 + 0.3, tread = isPol ? 0xd8dde4 : 0x7a5638, rise = isPol ? 0x8fa3bd : 0x4a3222;
    for (let i = 0; i < n; i++) { const x = X(st.x0) + (i + 0.5) * L / n, y = (i + 1) * H / n; r.box(L / n + 0.03, 0.05, w, tread, x, y - 0.05, cz, 'gloss'); r.box(L / n, y - 0.05, w, rise, x + 0.02, 0, cz, 'plain'); r.box(0.03, 0.012, w, isPol ? 0xfacc15 : 0x2a1d15, x - L / n / 2 + 0.03, y + 0.001, cz, 'plain'); }
    const ang = Math.atan2(H, L); for (const z of [Z(0.42), Z(st.v1 - 0.06)]) { r.cyl(0.03, 0.03, Math.hypot(L, H), isPol ? STEEL : 0x6b4a2e, X((st.x0 + st.x1) / 2), H / 2 + 0.95, z, 'metal', [0, 0, ang - PI / 2], 10); }
    for (let i = 0; i < 3; i++) r.lamp(X(st.x0 + 1 + i * 2.6), 1.6 + i * 1.5, Z(1.4), isPol ? 0xf0f6ff : S.c, 0.55, 2.8);
    // znak na podłodze holu
    const q = rects[isPol ? 'lobby' : 'hall'], x = X(P0.door.x), z = Z(P0.D - 4.3); r.picture(IT.badgeTexture(!isPol), 3.6, 3.6, x, 0.026, z, { rx: -PI / 2, alpha: true }); void q;
    r.box(2.6, 0.02, 1.2, 0x33373d, x, 0, r.hd - 0.75); r.box(2.45, 0.022, 1.05, 0x4a5058, x, 0, r.hd - 0.75);
  } else if (!isPol) {
    const rug = (n, x0, v0, w, d) => { const x = X(x0), z = Z(v0); r.floor(n, 0xffffff, [x - w / 2, x + w / 2, z - d / 2, z + d / 2], 0.012); for (const s of [-1, 1]) r.box(w, 0.016, 0.06, GOLD, x, 0, z + s * d / 2); };
    rug(S.rug, -2.9, 13.4, 4.6, 3.6); rug(S.rug === 'carpet' ? 'redCarpet' : 'carpet', 13.4, 3.6, 5, 3.2); rug(S.rug, 12.8, 12, 3.4, 5);
  } else { const x = X(-4.5), z = Z(12.6); r.floor('redCarpet', 0xffffff, [x - 2.4, x + 2.4, z - 2, z + 2], 0.012); }
  // meble: front obrócony od najbliższej ściany pokoju
  for (const f0 of b.furn) {
    const f = F.rect(f0), L = Math.max(f.w, f.d), D = Math.min(f.w, f.d), name = Object.keys(rects).find((k) => { const R = rects[k]; return f.x > R[0] - 0.1 && f.x < R[1] + 0.1 && f.z > R[2] - 0.1 && f.z < R[3] + 0.1; }), R = rects[name] || [-r.hw, r.hw, -r.hd, r.hd];
    const gaps = f.d > f.w + 0.01 ? [[f.x - R[0], PI / 2], [R[1] - f.x, -PI / 2]] : Math.abs(f.w - f.d) < 0.01 ? [[f.z - R[2], 0.0], [R[3] - f.z, PI], [f.x - R[0], PI / 2], [R[1] - f.x, -PI / 2]] : [[f.z - R[2], 0], [R[3] - f.z, PI]];
    let ry = gaps.sort((p, q) => p[0] - q[0])[0][1];
    if (['counter', 'reception', 'bar', 'planTable', 'diner', 'interTable', 'car', 'moto', 'toolCart', 'chiefDesk', 'desk'].includes(f.kind)) ry = 0; // wolnostojące: przodem do wejścia
    if (['chair', 'radioDesk'].includes(f.kind)) ry = PI; if (['monDesk', 'lectern', 'bunkbed', 'vault'].includes(f.kind)) ry = 0; if (f.kind === 'pool') ry = PI / 2; if (f.kind === 'speakers') ry = PI + 0.5;
    const fn = FURN[f.kind]; r.at(f.x, 0, f.z, ry, () => (fn ? fn(r, f, L, D, { pol: isPol, S, name }) : r.box(f.w, f.h, f.d, 0x888888)));
  }
  // W(pokój, strona, t, fn): t – x (ściany F/B) albo v (ściany L/R) z planu
  DECOR[theme]((room, side, t, fn) => {
    const R = rects[room], e = 0.2; // odsunięcie od osi ściany działowej
    const at = (edge, lim) => (Math.abs(edge) >= lim - 0.02 ? edge : edge - Math.sign(edge - (side === 'L' || side === 'R' ? (R[0] + R[1]) / 2 : (R[2] + R[3]) / 2)) * e);
    if (side === 'S') r.at(X(t), 0, Z(st.v1 + 0.15) + 0.2, 0, () => fn(r)); else if (side === 'B') r.at(X(t), 0, at(R[2], r.hd) + 0.03, 0, () => fn(r)); else if (side === 'F') r.at(X(t), 0, at(R[3], r.hd) - 0.03, PI, () => fn(r));
    else if (side === 'L') r.at(at(R[0], r.hw) + 0.03, 0, Z(t), PI / 2, () => fn(r)); else r.at(at(R[1], r.hw) - 0.03, 0, Z(t), -PI / 2, () => fn(r));
  }, S);
}

// Prawdziwe modele w bazie: auto i motocykl w garażu, dyżurny w recepcji komendy.
export function baseExtras(g, b, F, group) {
  const isPol = b.kind === 'hq', ids = isPol ? { car: 'p_suv', moto: 'p_thunder' } : { car: ['t_muscle', 't_getaway', 't_armored'][b.baseIndex % 3], moto: 't_viper' };
  for (const f0 of b.furn) {
    const def = VEHICLE_BY_ID[ids[f0.kind]]; if (!def) continue;
    const f = F.rect(f0), o = buildVehicle(def); o.position.set(f.x, def.kind === 'moto' ? 0.02 : 0.02, f.z); o.rotation.y = isPol ? 0 : PI; group.add(o); o.updateMatrixWorld(true);
  }
  if (!isPol) return;
  const lx = 0, lz = 9.2 - b.plan.cv, s = Math.sin(F.yaw), k = Math.cos(F.yaw), npc = { x: b.x + lx * k + lz * s, z: b.z - lx * s + lz * k, yaw: F.yaw };
  const o = buildCharacter('police', { seed: 515 }); setCharacterWeapon(o, null); o.add(blobShadow(0.9, 0.9)); o.position.set(npc.x, b.y0 + 0.2, npc.z); o.rotation.y = npc.yaw; g.scene.add(o); g.baseNpcs.push({ obj: o, b: { team: 'civ', npc } });
}

