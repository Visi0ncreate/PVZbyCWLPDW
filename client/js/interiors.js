// v35: wnętrza budynków – sklepy do napadów (każda branża inna), lombardy, Orlen, Rotex, sklep z bronią, salon aut,
// komenda, kryjówki złodziei i garaż wywrotki. Położenie mebli z kolizjami daje shared/map.js (b.furn), tutaj są
// tylko ich modele i wystrój. Wnętrze powstaje, gdy gracz podejdzie do budynku, i jest rysowane tylko z bliska.
import * as THREE from 'three';
import { WALL_T, DOOR_H } from '/shared/map.js';
import { Room } from './interiorKit.js';
import * as IT from './interiorTextures.js';
import * as P from './interiorProps.js';
import { shopPanes } from './buildings.js';
import { buildCharacter, setCharacterWeapon, blobShadow } from './models.js';

const { WOOD, DARKWOOD, STEEL, BLACK, GOLD, WHITE, light, fill } = P;
const PI = Math.PI;
export const FLOOR_Y = 0.2;       // podłoga wnętrza nad y0 budynku (chodnik ma 0,18)
const BUILD_R = 55, SHOW_R = 60;  // z tej odległości wnętrze powstaje / jest widoczne

// ------------------------------------------------------------------ branże
// floor/wall/low/ceil – tekstury, lamp – rodzaj oświetlenia, amb – światło rozproszone, sign – napis za ladą
const THEMES = {
  pawn: { floor: 'darkPlanks', wall: 'stripes', low: 'slats', ceil: 'beams', amb: [0.5, 0.45, 0.38], lamp: 'pendant', sign: ['LOMBARD', '#ffb347'], accent: 0xb8862f, body: DARKWOOD, case: fill.pawned, back: 'pawn', posters: ['gem', 'rates'], staff: { sex: 'm', outfit: 'shirt', hair: 'bald', beard: 'full', glasses: 1, pack: 0 }, look: { Shirt: 0x6b3f2a } },
  jeweler: { floor: 'darkMarble', wall: 'damask', low: 'panel', lowC: 0x1c2530, ceil: 'coffers', amb: [0.74, 0.7, 0.66], lamp: 'chandelier', sign: ['JUBILER', '#ffd87a'], accent: GOLD, body: 0x1c2530, case: fill.jewels, back: 'gems', posters: ['gem', 'gem'], rug: 'redCarpet', staff: { sex: 'f', outfit: 'suit', hair: 'bun', beard: '', glasses: 0 }, look: { Shirt: 0x1c2530 } },
  watches: { floor: 'planks', wall: 'plaster', wallC: 0x7f9a8c, low: 'slats', ceil: 'coffers', amb: [0.44, 0.41, 0.36], lamp: 'pendant', sign: ['ZEGARMISTRZ', '#ffe1a3'], accent: GOLD, body: DARKWOOD, case: fill.watches, back: 'clocks', posters: ['city', 'gem'], rug: 'carpet', staff: { sex: 'm', outfit: 'shirt', hair: 'side', beard: 'goatee', glasses: 1, pack: 0 }, look: { Shirt: 0xe7e2d4, Hair: 0x9a9a98 } },
  exchange: { floor: 'marble', wall: 'plaster', wallC: 0xdfe5ea, low: 'panel', lowC: 0x1f3b5c, ceil: 'ceilTiles', amb: [0.5, 0.5, 0.52], lamp: 'panel', sign: ['KANTOR', '#7dd3fc'], accent: GOLD, body: 0x1f3b5c, case: (r, a, b, y) => { for (let x = a + 0.2; x < b - 0.1; x += 0.3) P.cashStack(r, x, y, 0, 2 + Math.floor(r.rnd() * 4), PI / 2); }, back: 'money', posters: ['rates', 'rates'], staff: { sex: 'f', outfit: 'shirt', hair: 'bob', beard: '', glasses: 1, pack: 0 }, look: { Shirt: 0xdbe7f3 } },
  electronics: { floor: 'greyPlanks', wall: 'plaster', wallC: 0x39424f, low: 'panel', lowC: 0x20262f, ceil: 'plain', ceilC: 0x2a3039, amb: [0.55, 0.6, 0.7], lamp: 'line', sign: ['ELEKTRONIKA', '#38d5ff'], accent: 0x38bdf8, body: 0x2b323c, shelf: fill.electronics, island: fill.phones, back: 'tvs', posters: ['sale', 'city'], staff: { sex: 'm', outfit: 'tee', hair: 'short', beard: '', glasses: 1, pack: 0 }, look: { Shirt: 0x0e7490 } },
  pharmacy: { floor: 'tiles', wall: 'plaster', wallC: 0xe6f2ec, low: 'panel', lowC: 0x3f9d6e, ceil: 'ceilTiles', amb: [0.54, 0.57, 0.55], lamp: 'panel', sign: ['APTEKA', '#4ade80'], accent: 0x22c55e, body: WHITE, shelf: fill.meds, back: 'meds', posters: ['pharmacy', 'pharmacy'], staff: { sex: 'f', outfit: 'shirt', hair: 'pony', beard: '', glasses: 1, pack: 0 }, look: { Shirt: 0xf8fafc } },
  kiosk: { floor: 'checker', wall: 'plaster', wallC: 0xf2d9a2, low: 'panel', lowC: 0xa8322d, ceil: 'ceilTiles', amb: [0.52, 0.5, 0.45], lamp: 'panel', sign: ['PRASA · KIOSK', '#ff7a59'], accent: 0xd97706, body: 0xc9a06c, shelf: fill.magazines, back: 'products', posters: ['sale', 'city'], levels: 5, fridge: 1, staff: { sex: 'f', outfit: 'jacket', hair: 'bob', beard: '', glasses: 0, pack: 0 }, look: { Shirt: 0xb45309 } },
  boutique: { floor: 'planks', wall: 'plaster', wallC: 0xf0d3cc, low: 'panel', lowC: 0xe4bcb3, ceil: 'plain', ceilC: 0xf7efe9, amb: [0.52, 0.47, 0.45], lamp: 'spots', sign: ['BUTIK', '#ff8fb8'], accent: GOLD, body: WHITE, shelf: fill.clothes, back: 'clothes', posters: ['city', 'gem'], rug: 'carpet', staff: { sex: 'f', outfit: 'dress', hair: 'long', beard: '', glasses: 0 }, look: { Shirt: 0x9d174d } },
  hunting: { floor: 'darkPlanks', wall: 'slats', low: 'panel', lowC: 0x34402c, ceil: 'beams', amb: [0.6, 0.55, 0.46], lamp: 'pendant', sign: ['SKLEP MYŚLIWSKI', '#ffc46b'], accent: 0xb8862f, body: 0x5b4029, shelf: fill.hunting, back: 'guns', posters: ['forest', 'forest'], staff: { sex: 'm', outfit: 'jacket', hair: 'cap', beard: 'full', glasses: 0, pack: 0 }, look: { Shirt: 0x4d5a34 } },
  liquor: { floor: 'darkPlanks', wall: 'brick', low: null, ceil: 'beams', amb: [0.55, 0.5, 0.43], lamp: 'pendant', sign: ['MONOPOLOWY', '#ff5c8a'], accent: 0xb8862f, body: DARKWOOD, shelf: fill.bottles, back: 'bottles', posters: ['sale', 'forest'], fridge: 1, staff: { sex: 'm', outfit: 'hoodie', hair: 'short', beard: 'full', glasses: 0, pack: 0 }, look: { Shirt: 0x3f3f46 } },
  books: { floor: 'planks', wall: 'plaster', wallC: 0x54705f, low: 'slats', ceil: 'coffers', amb: [0.46, 0.43, 0.37], lamp: 'pendant', sign: ['KSIĘGARNIA', '#ffe2a6'], accent: GOLD, body: 0x6b4327, shelf: fill.books, back: 'books', posters: ['forest', 'city'], levels: 5, rug: 'redCarpet', staff: { sex: 'f', outfit: 'shirt', hair: 'bun', beard: '', glasses: 1, pack: 0 }, look: { Shirt: 0x7c5a3a } },
  grocery: { floor: 'tiles', wall: 'plaster', wallC: 0xf3efe2, low: 'wallTiles', ceil: 'ceilTiles', amb: [0.55, 0.55, 0.52], lamp: 'panel', sign: ['DELIKATESY', '#a3e635'], accent: 0x65a30d, body: 0xe9e4d8, shelf: fill.products, island: 'produce', back: 'products', posters: ['sale', 'sale'], fridge: 1, staff: { sex: 'f', outfit: 'tee', hair: 'pony', beard: '', glasses: 0, pack: 0 }, look: { Shirt: 0x3f7d20 } },
  fuel: { floor: 'tiles', wall: 'plaster', wallC: 0xf6f3ee, low: 'panel', lowC: 0xc8161d, ceil: 'ceilTiles', amb: [0.56, 0.56, 0.55], lamp: 'panel', sign: ['ORLEN', '#ff4d4d'], accent: 0xc8161d, body: 0xeceae6, shelf: fill.products, back: 'coffee', posters: ['sale', 'car'], fridge: 1, staff: { sex: 'm', outfit: 'shirt', hair: 'cap', beard: '', glasses: 0, pack: 0 }, look: { Shirt: 0xc8161d, Accent: 0xffffff } },
  rotex: { floor: 'tiles', wall: 'plaster', wallC: 0xf1ede4, low: 'panel', lowC: 0xb5452f, ceil: 'ceilTiles', amb: [0.54, 0.54, 0.52], lamp: 'panel', sign: ['ROTEX', '#ff8a5c'], accent: 0xc8553d, body: 0xe6e2da, shelf: fill.products, island: fill.products, back: 'products', posters: ['sale', 'sale'], staff: { sex: 'f', outfit: 'tee', hair: 'long', beard: '', glasses: 0, pack: 0 }, look: { Shirt: 0xc8553d } },
  gunShop: { floor: 'darkPlanks', wall: 'darkBrick', low: 'panel', lowC: 0x2b2f35, ceil: 'plain', ceilC: 0x3a3e45, amb: [0.86, 0.83, 0.79], lamp: 'track', sign: ['BROŃ · AMUNICJA', '#ff5a4d'], accent: 0xb45309, body: 0x2f343b, case: fill.guns, posters: ['forest', 'forest'] },
  carDealer: { floor: 'terrazzo', floorC: 0xccd3dc, wall: 'plaster', wallC: 0xc3ced9, low: 'panel', lowC: 0x24364f, ceil: 'plain', ceilC: 0x59636f, amb: [0.5, 0.52, 0.56], lamp: 'line', sign: ['SALON POJAZDÓW', '#5cc8ff'], accent: 0x2563eb, body: 0xf4f6f8, posters: ['car', 'car'] },
};

// ------------------------------------------------------------------ geometria pomieszczenia
// świat → układ budynku: +z w stronę drzwi (facing), +x wzdłuż frontu
export function frameOf(b) {
  const [fx, fz] = b.facing, yaw = Math.atan2(fx, fz), side = fx !== 0;
  const loc = (x, z) => [(x - b.x) * fz - (z - b.z) * fx, (x - b.x) * fx + (z - b.z) * fz];
  return { yaw, W: side ? b.d : b.w, D: side ? b.w : b.d, loc, rect: (f) => { const [x, z] = loc(f.x, f.z); return { ...f, x, z, w: side ? f.d : f.w, d: side ? f.w : f.d }; } };
}
// ściany od środka: każda to płaszczyzna z otworami (drzwi, witryny)
export function faces(b, F) {
  const out = [];
  for (const w of b.walls) {
    if (w.kind === 'bars') continue;
    const A = w.alongX ? F.loc(w.a0, w.fixed) : F.loc(w.fixed, w.a0), B = w.alongX ? F.loc(w.a1, w.fixed) : F.loc(w.fixed, w.a1);
    const alongX = Math.abs(A[1] - B[1]) < 0.01, ax = alongX ? 0 : 1, fixed = alongX ? A[1] : A[0], a0 = Math.min(A[ax], B[ax]), a1 = Math.max(A[ax], B[ax]), k = (B[ax] - A[ax]) / (w.a1 - w.a0), conv = (t) => A[ax] + (t - w.a0) * k;
    const holes = w.gaps.map((g) => ({ a: conv(g.c) - g.w / 2, b: conv(g.c) + g.w / 2, y0: 0, y1: (g.h || (w.kind === 'inner' ? 2.6 : DOOR_H)) - FLOOR_Y, door: true, closed: g.closed }));
    for (const p of shopPanes(b, w)) { const q = [conv(p.a0), conv(p.a1)].sort((m, n) => m - n); holes.push({ a: q[0], b: q[1], y0: p.y0 - FLOOR_Y, y1: p.y1 - FLOOR_Y, pane: true }); }
    holes.sort((m, n) => m.a - n.a);
    if (w.kind === 'outer') out.push({ alongX, plane: fixed - Math.sign(fixed) * (WALL_T / 2 + 0.02), n: -Math.sign(fixed), a0: a0 + WALL_T, a1: a1 - WALL_T, holes, outer: true });
    else for (const s of [-1, 1]) out.push({ alongX, plane: fixed + s * (WALL_T / 2 + 0.02), n: s, a0, a1, holes, h: w.h - FLOOR_Y });
  }
  return out;
}
const spans = (f, y0, y1) => { let L = [[f.a0, f.a1]]; for (const h of f.holes) if (h.y0 < y1 - 0.01 && h.y1 > y0 + 0.01) L = L.flatMap(([a, b]) => (h.b <= a || h.a >= b ? [[a, b]] : [[a, h.a], [h.b, b]].filter(([p, q]) => q - p > 0.03))); return L; };
function wallSheet(r, f, tex, color, y0, y1) {
  const cuts = [...new Set([y0, y1, ...f.holes.flatMap((h) => [h.y0, h.y1]).filter((y) => y > y0 && y < y1)])].sort((a, b) => a - b);
  for (let i = 0; i < cuts.length - 1; i++) for (const [a, b] of spans(f, cuts[i], cuts[i + 1])) r.sheet(tex, color, f.alongX ? [0, 0, f.plane] : [f.plane, 0, 0], f.alongX ? [1, 0, 0] : [0, 0, 1], [0, 1, 0], [a, b], [cuts[i], cuts[i + 1]], f.alongX ? [0, 0, f.n] : [f.n, 0, 0]);
}
export function band(r, f, y, h, d, color, key = 'plain') { for (const [a, b] of spans(f, y, y + h)) { const c = (a + b) / 2, p = f.plane + f.n * d / 2; if (f.alongX) r.box(b - a, h, d, color, c, y, p, key); else r.box(d, h, b - a, color, p, y, c, key); } }
export function walls(r, F, T, { low = 1.05, base = 0x3a2c22, crown = 0xf3eee2, cap = null } = {}) {
  for (const f of F) {
    const H = f.h ? Math.min(f.h, r.H) : r.H, L = T.low ? low : 0;
    if (T.low === 'panel') { wallSheet(r, f, 'plain', T.lowC, 0, L); for (const [a, b] of spans(f, 0.2, L - 0.1)) { const n = Math.max(1, Math.round((b - a) / 1.1)), w = (b - a) / n; if (w > 0.35) for (let i = 0; i < n; i++) { const c = a + (i + 0.5) * w, g = 0.014, q = f.plane + f.n * g / 2, C = new THREE.Color(T.lowC).multiplyScalar(1.22).getHex(); if (f.alongX) r.box(w - 0.18, L - 0.34, g, C, c, 0.2, q); else r.box(g, L - 0.34, w - 0.18, C, q, 0.2, c); } } } else if (T.low) wallSheet(r, f, T.low, 0xffffff, 0, L);
    wallSheet(r, f, T.wall, T.wallC ?? 0xffffff, L, H);
    band(r, f, 0, 0.13, 0.03, base, 'gloss'); if (L) band(r, f, L - 0.02, 0.06, 0.05, cap ?? base, 'gloss'); band(r, f, H - 0.12, 0.12, 0.07, crown);
    for (const h of f.holes) if (h.pane) { const c = (h.a + h.b) / 2, q = f.plane + f.n * 0.08; if (f.alongX) r.box(h.b - h.a + 0.1, 0.05, 0.24, crown, c, h.y0 - 0.05, q, 'gloss'); else r.box(0.24, 0.05, h.b - h.a + 0.1, crown, q, h.y0 - 0.05, c, 'gloss'); }
  }
}
// skrzydła otwartych drzwi sklepu i wycieraczka
export function shopDoor(r, F, accent) { for (const f of F) for (const h of f.holes) if (h.door && f.outer) { const c = (h.a + h.b) / 2, w = (h.b - h.a) / 2; if (!f.alongX) continue; r.box(1.7, 0.02, 0.95, 0x33373d, c, 0, f.plane + f.n * 0.75); r.box(1.56, 0.022, 0.8, 0x4a5058, c, 0, f.plane + f.n * 0.75);
  for (const s of [-1, 1]) r.at(c + s * (w - 0.03), 0, f.plane + f.n * 0.02, s * 0.14, () => { const D = 1.15; for (const z of [0.03, D]) r.box(0.05, h.y1 - 0.06, 0.05, accent, 0, 0.02, f.n * z, 'metal'); for (const y of [0.02, h.y1 - 0.09]) r.box(0.05, 0.08, D, accent, 0, y, f.n * D / 2, 'metal'); r.box(0.02, h.y1 - 0.2, D - 0.05, 0xcfeaff, 0, 0.1, f.n * D / 2, 'glass'); r.cyl(0.018, 0.018, 0.5, STEEL, -s * 0.07, 0.85, f.n * (D - 0.14), 'metal', null, 8); }); } }

// kierunek, w którym patrzy mebel stojący przy ścianie
function facingOf(f, r) { if (f.d > f.w) return f.x > 0 ? -PI / 2 : PI / 2; return f.z > 0 && r.hd - f.z < 1.2 ? PI : 0; }
const long = (f) => [Math.max(f.w, f.d), Math.min(f.w, f.d)];

function lamps(r, kind, accent) {
  const nx = Math.max(1, Math.round(r.hw * 2 / 3.6)), nz = Math.max(1, Math.round(r.hd * 2 / 3.6)), X = (i, n, h) => (i + 0.5) * 2 * h / n - h;
  if (kind === 'chandelier') { light.chandelier(r, 0, 0.6); for (const a of [-1, 1]) for (const b of [-1, 0, 1]) light.spot(r, a * (r.hw - 1.3), b * (r.hd - 1.6)); return; }
  if (kind === 'line') { for (let i = 0; i < nx; i++) { const x = X(i, nx, r.hw), L = r.hd * 2 - 1.6; r.box(0.12, 0.04, L, 0xf2f8ff, x, r.H - 0.05, 0, 'glow'); for (let j = 0; j < nz; j++) { r.lamp(x, r.H - 0.4, X(j, nz, r.hd), 0xeef6ff, 0.6, 3.6); r.pool(0.5, x, X(j, nz, r.hd), 0xeef6ff, 0, 1.9); } } return; }
  if (kind === 'track') { for (const x of [-1, 1]) { r.box(0.05, 0.05, r.hd * 2 - 1.4, BLACK, x * r.hw * 0.5, r.H - 0.12, 0, 'gloss'); for (let j = 0; j < 4; j++) { const z = X(j, 4, r.hd - 0.6); r.cyl(0.06, 0.075, 0.2, BLACK, x * r.hw * 0.5, r.H - 0.24, z, 'gloss', [0, 0, x * 0.6]); r.lamp(x * r.hw * 0.55, r.H - 0.6, z, 0xffe3ba, 0.55, 3.2); r.pool(0.9, x * r.hw * 0.5, z, 0xffe3ba); } } return; }
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = X(i, nx, r.hw), z = X(j, nz, r.hd); if (kind === 'panel') light.panel(r, x, z); else if (kind === 'spots') { light.spot(r, x - 0.6, z, 0xffeedd, 0.4); light.spot(r, x + 0.6, z, 0xffeedd, 0.4); } else light.pendant(r, x, z, { shade: kind === 'pendant' ? accent : 0x23262b, p: 0.72, range: 3.3 }); }
}

// ------------------------------------------------------------------ SKLEPY
function backWall(r, f, T) { // regał na całej ścianie za ladą
  const [L, D] = long(f), H = 2.5, k = T.back, S = (o) => P.shelf(r, L, D, H, { body: T.body === WHITE ? 0xe9e6df : T.body, levels: 5, ...o });
  if (k === 'guns') return P.gunWall(r, L, H, { back: 0x4a3220 });
  if (k === 'gems') { P.shelf(r, L, D, H, { body: 0x1c2530, crown: GOLD, levels: 4, fn: fill.jewels }); return; }
  if (k === 'money') { S({ levels: 4, body: 0x1f3b5c, fn: (R, a, b, y) => { for (let x = a + 0.2; x < b - 0.1; x += 0.24) if (R.rnd() < 0.75) P.cashStack(R, x, y, 0, 3 + Math.floor(R.rnd() * 5), PI / 2); else R.box(0.16, 0.05, 0.08, 0xf0c04a, x, y, 0, 'metal'); } }); return; }
  if (k === 'tvs') { r.box(L, H, 0.1, 0x20262f, 0, 0, -D / 2 + 0.05); const n = Math.max(2, Math.floor(L / 1.5)), w = L / n; for (let i = 0; i < n; i++) for (const y of [0.55, 1.6]) { r.box(w - 0.14, 0.86, 0.06, BLACK, -L / 2 + (i + 0.5) * w, y, -D / 2 + 0.14, 'gloss'); P.screen(r, [2, 4, 6, 7, 2, 5][(i * 2 + (y > 1)) % 6], w - 0.2, 0.79, -L / 2 + (i + 0.5) * w, y + 0.43, -D / 2 + 0.175); } P.ledBar(r, L, 0, H - 0.02, 0, 0x38d5ff); return; }
  if (k === 'clocks') { r.box(L, H, 0.08, DARKWOOD, 0, 0, -D / 2 + 0.04, 'gloss'); for (let x = -L / 2 + 0.45; x < L / 2 - 0.2; x += 0.72) for (const y of [0.95, 1.62, 2.2]) { const q = r.R(0.17, 0.27), X = x + r.R(-0.06, 0.06), a = r.R(0, 6); r.cyl(q, q, 0.06, r.pick([GOLD, 0x5b3a22, STEEL, BLACK]), X, y, -D / 2 + 0.11, 'metal', [PI / 2, 0, 0], 24); r.cyl(q * 0.86, q * 0.86, 0.065, 0xf7f3e6, X, y, -D / 2 + 0.112, 'plain', [PI / 2, 0, 0], 24); for (const [l, w, t] of [[0.72, 0.016, a], [0.5, 0.022, a * 12]]) r.box(w, q * l, 0.01, BLACK, X + Math.sin(t) * q * l / 2, y + Math.cos(t) * q * l / 2, -D / 2 + 0.152, 'plain', [0, 0, -t]); } return; }
  if (k === 'pawn') { const w = L / 3; r.at(-w, 0, 0, 0, () => P.shelf(r, w - 0.04, D, H, { body: DARKWOOD, levels: 4, fn: fill.electronics })); r.at(w, 0, 0, 0, () => P.shelf(r, w - 0.04, D, H, { body: DARKWOOD, levels: 5, fn: fill.products })); r.box(w, H, 0.08, 0x3b2618, 0, 0, -D / 2 + 0.04, 'gloss'); for (const s of [-1, 0, 1]) { const x = s * w * 0.3, c = r.pick([0xb45309, 0x7f1d1d, 0x111827, 0xd9a441]); r.at(x, 1.25, -D / 2 + 0.13, 0, () => { r.cyl(0.17, 0.17, 0.07, c, 0, 0, 0, 'gloss', [PI / 2, 0, 0], 18); r.cyl(0.13, 0.13, 0.07, c, 0, 0.23, 0, 'gloss', [PI / 2, 0, 0], 18); r.cyl(0.045, 0.045, 0.075, BLACK, 0, 0.1, 0, 'plain', [PI / 2, 0, 0], 12); r.box(0.05, 0.62, 0.03, 0x2a1a10, 0, 0.3, 0.02, 'gloss'); r.box(0.09, 0.15, 0.03, 0x2a1a10, 0, 0.9, 0.02, 'gloss'); }); } P.ledBar(r, w - 0.1, 0, H - 0.05, 0.05, 0xffdba0); return; }
  if (k === 'coffee') { const w = L * 0.36; r.at(-L / 2 + w / 2, 0, 0, 0, () => { r.box(w, 0.95, D, 0x3a2618, 0, 0, 0, 'gloss'); r.box(w + 0.04, 0.05, D + 0.06, 0x20242a, 0, 0.95, 0, 'gloss'); for (const s of [-1, 1]) { r.box(0.55, 0.62, 0.34, BLACK, s * w * 0.24, 1, 0, 'gloss'); r.box(0.4, 0.1, 0.02, 0xffa94d, s * w * 0.24, 1.44, 0.18, 'glow'); for (const q of [-0.12, 0.12]) r.cyl(0.035, 0.028, 0.09, WHITE, s * w * 0.24 + q, 1.02, 0.12, 'plain', null, 10); } r.picture(IT.signTexture('KAWA NA WYNOS', { bg: '#3a2618', edge: '#f59e0b' }), w - 0.1, (w - 0.1) / 4, 0, 2.15, 0.05); }); r.at(w / 2 + 0.03, 0, 0, 0, () => P.shelf(r, L - w - 0.06, D, H, { body: 0xeceae6, levels: 5 })); return; }
  if (k === 'clothes') { r.box(L, H, 0.06, 0xf5e2dc, 0, 0, -D / 2 + 0.03); r.at(0, 0, 0, 0, () => P.shelf(r, L * 0.4, D, H, { body: WHITE, levels: 5, fn: fill.clothes })); for (const s of [-1, 1]) r.at(s * L * 0.35, 0, 0.02, 0, () => P.rack(r, L * 0.26)); return; }
  S({ fn: { meds: fill.meds, bottles: fill.bottles, books: fill.books, products: fill.products }[k] || fill.products });
}
function buildShop(r, b, F, T, theme) {
  const FS = faces(b, F), dark = theme === 'electronics' || theme === 'gunShop';
  r.floor(T.floor, T.floorC); r.ceiling(T.ceil, T.ceilC); walls(r, FS, T, { base: dark ? 0x15181c : T.body === WHITE || theme === 'grocery' || theme === 'fuel' || theme === 'rotex' ? 0x8b8f94 : 0x3a2c22, crown: dark ? 0x15181c : 0xf3eee2, cap: T.accent });
  shopDoor(r, FS, dark ? 0x3a3f46 : 0xc9ced4); lamps(r, T.lamp, T.accent);
  if (T.rug && r.hd > 3.8) { const w = Math.min(2.6, r.hw * 0.62), z = 0.7; r.floor(T.rug, 0xffffff, [-w / 2, w / 2, z - 1.6, z + 1.6], 0.012); for (const s of [-1, 1]) { r.box(0.05, 0.016, 3.2, T.accent, s * w / 2, 0, z); r.box(w + 0.05, 0.016, 0.05, T.accent, 0, 0, z + s * 1.6); } }
  let cn = null, side = 0;
  for (const f0 of b.furn) {
    const f = F.rect(f0), [L, D] = long(f), ry = facingOf(f, r);
    r.at(f.x, 0, f.z, ry, () => {
      switch (f.kind) {
        case 'counter': cn = f; P.counter(r, L, D, f.h, { body: T.body, trim: T.accent, panel: T.body === WHITE || theme === 'grocery' || theme === 'fuel' || theme === 'rotex' ? T.accent : null, glassTop: { pawn: fill.pawned, jeweler: fill.jewels, watches: fill.watches, gunShop: fill.guns }[theme], top: ['jeweler', 'exchange'].includes(theme) ? 0xe9e2d4 : 0x2b2d31 });
          if (theme === 'exchange') { r.box(L, 1.1, 0.03, 0xcfeaff, 0, f.h, D / 2 - 0.05, 'glass'); for (let x = -L / 2; x <= L / 2 + 0.01; x += L / 4) r.box(0.04, 1.12, 0.05, GOLD, x, f.h, D / 2 - 0.05, 'metal'); r.box(L, 0.05, 0.06, GOLD, 0, f.h + 1.1, D / 2 - 0.05, 'metal'); }
          if (theme === 'pawn') for (let x = -L / 2 + 0.15; x < L / 2; x += 0.3) if (x < -L / 2 + 0.9 || x > L / 2 - 0.9) r.cyl(0.012, 0.012, 1.1, GOLD, x, f.h, D / 2 - 0.05, 'metal', null, 8);
          break;
        case 'backwall': backWall(r, f, T); break;
        case 'case': P.vitrine(r, L, D, f.h, { body: T.body === WHITE ? 0xe5ddd0 : T.body, trim: T.accent, velvet: theme === 'watches' ? 0x173a2c : theme === 'exchange' ? 0x14304a : theme === 'gunShop' ? 0x3a2f24 : 0x5a1420, fn: T.case }); break;
        case 'gunrack': P.gunWall(r, L, f.h, { back: 0x4a3220 }); break;
        case 'shelf': {
          side++; const island = Math.abs(f.x) < r.hw - 1.2 && theme === 'rotex';
          if (island) { P.gondola(r, L, D, f.h, { body: T.body, levels: 4, fn: T.shelf, crown: T.accent, led: true }); break; }
          if (T.fridge && side === 2 && L >= 2) { const q = Math.min(1.7, L * 0.45); r.at(-L / 2 + q / 2, 0, 0, 0, () => P.fridge(r, q, D, f.h + 0.25, T.accent)); r.at(q / 2, 0, 0, 0, () => P.shelf(r, L - q - 0.03, D, f.h, { body: T.body, levels: T.levels || 4, fn: T.shelf, crown: T.accent })); break; }
          if (theme === 'boutique' && side === 2) { r.at(0, 0, -0.1, 0, () => P.rack(r, L - 0.2)); break; }
          P.shelf(r, L, D, f.h, { body: T.body, levels: T.levels || 4, fn: T.shelf, crown: T.accent, back: theme === 'boutique' ? 0xf5e2dc : null }); break;
        }
        case 'gondola':
          if (T.island === 'produce') P.produce(r, L, D); else if (theme === 'boutique' || T.island === fill.phones) { P.table(r, L, D, 0.92, T.body); for (const s of [0, PI]) r.at(0, 0, 0, s, () => r.at(0, 0, D * 0.24, 0, () => (T.island || fill.clothes)(r, -L / 2 + 0.1, L / 2 - 0.1, 0.92, D * 0.5, 0.4))); } else P.gondola(r, L, D, f.h, { body: T.body, fn: T.shelf, crown: T.accent }); break;
        case 'podium': break; case 'table': break;
        default: r.box(f.w, f.h, f.d, f.color);
      }
    });
  }
  const zb = -r.hd + 0.06, sw = Math.min(r.hw * 1.35, 5);
  if (theme === 'rotex') return rotexExtras(r, b, F, T, FS, cn);
  // szyld za ladą, plakaty, dekoracje przy wejściu (bez kolizji, przy ścianach)
  r.picture(IT.neonTexture(...T.sign), sw, sw / 4, 0, Math.min(r.H - 0.62, 3.35), zb + 0.1, { neon: true }); r.rbox(sw * 0.94, sw * 0.2, 0.06, 0x14161b, 0, Math.min(r.H - 0.62, 3.35) - sw * 0.1, zb + 0.02, 0.03, 'gloss'); r.lamp(0, 3.1, zb + 0.9, T.sign[1], 0.28, 2);
  T.posters.forEach((p, i) => { const s = i ? 1 : -1; r.frame(IT.posterTexture(p), 0.86, 1.28, s * (r.hw - 0.06), 2.05, r.hd - 1.45, -s * PI / 2, dark ? 0x101215 : 0x5b4636); });
  for (const s of [-1, 1]) r.at(s * (r.hw - 0.5), 0, r.hd - 0.55, 0, () => { if (theme === 'boutique') P.mannequin(r, s < 0 ? 0xb85c5c : 0x34465e, s < 0 ? 0xf4f1ea : 0x8d6e97); else if (theme === 'liquor') { r.shade(0.6, 0.6); r.cyl(0.26, 0.26, 0.8, 0x7a5231, 0, 0, 0, 'gloss', null, 16); for (const y of [0.1, 0.38, 0.64]) r.cyl(0.272, 0.272, 0.05, 0x33373d, 0, y, 0, 'metal', null, 16); fill.bottles(r, -0.2, 0.2, 0.8, 0.3, 0.4); } else if (theme === 'gunShop' || theme === 'hunting') P.crate(r, 0.7, 0.6, 0.6); else P.plant(r, 1.1); });
  if (theme === 'hunting') r.at(0, 2.55, 0, 0, () => { for (const s of [-1, 1]) r.at(s * (r.hw - 0.08), 0.35, 0.5, -s * PI / 2, () => { r.rbox(0.42, 0.5, 0.06, DARKWOOD, 0, 0, 0, 0.03, 'gloss'); r.rbox(0.2, 0.3, 0.26, 0x7a5636, 0, 0.1, 0.16, 0.08); r.rbox(0.13, 0.13, 0.26, 0x8f6a45, 0, 0.12, 0.34, 0.05); for (const q of [-1, 1]) { r.cyl(0.012, 0.022, 0.5, 0xd8c7a3, q * 0.17, 0.62, 0.12, 'gloss', [0, 0, -q * 0.45], 6); for (const [y, l] of [[0.55, 0.2], [0.7, 0.18]]) r.cyl(0.006, 0.014, l, 0xd8c7a3, q * (0.1 + y * 0.18), y + 0.08, 0.17, 'gloss', [0.5, 0, q * 0.5], 6); } }); });
  if (theme === 'carDealer') dealerExtras(r, b, F, cn);
}
function rotexExtras(r, b, F, T, FS, cn) {
  // szyld i alejki, rząd lodówek przy tylnej ścianie, zaplecze z kartonami
  const R0 = b.furn.map((f) => F.rect(f)).filter((f) => f.kind === 'shelf' && Math.abs(f.x) < r.hw - 1.2);
  R0.forEach((f, i) => { for (const s of [-1, 1]) { r.picture(IT.signTexture(i ? 'SŁODYCZE · KAWA' : 'NAPOJE · PRZEKĄSKI', { bg: '#b5452f', edge: '#ffe0c2' }), 2.4, 0.6, f.x, 3.05, f.z + s * 0.02, { ry: s > 0 ? 0 : PI }); } for (const s of [-1, 1]) r.box(0.012, r.H - 3.35, 0.012, 0x33373d, f.x + s, 3.35, f.z); });
  const zb = -r.hd + 0.42; let x; // wzdłuż tylnej ściany (bez zaplecza)
  const inner = FS.filter((f) => !f.outer && !f.alongX).sort((a, c) => Math.abs(a.plane) - Math.abs(c.plane))[0];
  const bx = inner ? inner.plane : -r.hw, dir = bx < 0 ? 1 : -1; for (let k = 0; k < 6; k++) { x = bx + dir * (1.2 + k * 1.85); if (Math.abs(x) > r.hw - 0.95) break; r.at(x, 0, zb, 0, () => P.fridge(r, 1.75, 0.6, 2.15, T.accent)); }
  r.picture(IT.neonTexture(...T.sign), 4.4, 1.1, bx + dir * 6.5, 3.2, -r.hd + 0.14, { neon: true }); r.rbox(4.2, 0.9, 0.06, 0x14161b, bx + dir * 6.5, 2.75, -r.hd + 0.06, 0.03, 'gloss');
  if (cn) { r.at(cn.x, 0, r.hd - 0.5, PI, () => P.shelf(r, 3, 0.35, 2, { body: T.body, levels: 5, fn: fill.magazines })); }
  r.picture(IT.signTexture('TYLKO PERSONEL', { bg: '#7f1d1d', edge: '#fecaca' }), 1.5, 0.375, F.loc(b.x + 6.5, b.z + 3.42)[0], 2.86, F.loc(b.x + 6.5, b.z + 3.38)[1] + 0.02);
  for (const s of [-1, 1]) r.frame(IT.posterTexture('sale'), 0.86, 1.28, s * 3.4, 2, r.hd - 0.06, PI, 0x5b4636);
  r.at(-dir * -(r.hw - 0.6), 0, r.hd - 0.6, 0, () => P.plant(r, 1.2));
}
function dealerExtras(r, b, F, cn) {
  for (const f0 of b.furn) { const f = F.rect(f0); if (f.kind !== 'podium') continue; r.at(f.x, 0, f.z, 0, () => { r.shade(f.w, f.d, 0, 0, 0.4); r.rbox(f.w, 0.34, f.d, 0x2a3038, 0, 0, 0, 0.1, 'gloss'); r.box(f.w - 0.16, 0.05, f.d - 0.16, 0xdfe4ea, 0, 0.325, 0, 'gloss'); for (const s of [-1, 1]) { P.ledBar(r, f.w - 0.2, 0, 0.14, s * (f.d / 2 + 0.004), 0x5cc8ff); r.box(0.03, 0.018, f.d - 0.2, 0x5cc8ff, s * (f.w / 2 + 0.004), 0.14, 0, 'glow'); } }); r.lamp(f.x, r.H - 0.7, f.z, 0xffffff, 0.5, 3.4);
    r.box(2.9, 0.05, 0.05, 0xffffff, f.x, r.H - 0.3, f.z - 1.6, 'glow'); r.box(2.9, 0.05, 0.05, 0xffffff, f.x, r.H - 0.3, f.z + 1.6, 'glow'); for (const s of [-1, 1]) r.box(0.05, 0.05, 3.2, 0xffffff, f.x + s * 1.45, r.H - 0.3, f.z, 'glow'); }
  const names = ['LANCER', 'FIESTA']; b.furn.map((f) => F.rect(f)).filter((f) => f.kind === 'podium').forEach((f, i) => { r.at(f.x + f.w / 2 - 0.42, 0, f.z + f.d / 2 + 0.26, 0, () => { r.box(0.34, 0.03, 0.3, STEEL, 0, 0, 0, 'metal'); r.cyl(0.025, 0.025, 1, STEEL, 0, 0, 0, 'metal', null, 8); r.box(0.74, 0.4, 0.03, BLACK, 0, 1.12, 0, 'gloss', [-0.3, 0, 0]); r.picture(IT.signTexture(names[i], { bg: '#0f172a', edge: '#5cc8ff', sub: '60 000 $ · 215 KM/H', w: 512, h: 256 }), 0.7, 0.35, 0, 1.125, 0.018, { rx: -0.3 }); }); });
  if (cn) r.at(cn.x, 0, r.hd - 1.3, PI, () => { P.sofa(r, 2.1, 0.85, 0x2f3b4c); }); if (cn) r.at(cn.x, 0, r.hd - 2.6, 0, () => { r.shade(0.9, 0.55); r.rbox(0.95, 0.05, 0.55, 0xdfe4ea, 0, 0.38, 0, 0.02, 'gloss'); r.box(0.5, 0.36, 0.3, 0x3a4049, 0, 0, 0); r.item([1, 7], 0.21, 0.012, 0.29, -0.15, 0.43, 0); });
  for (let i = 0; i < 3; i++) r.frame(IT.posterTexture(['car', 'city', 'car'][i]), 1, 1.48, (cn && cn.x > 0 ? -1 : 1) * (r.hw - 1.2 - i * 1.7), 2.15, -r.hd + 0.06, 0, 0x2b2f35);
}

// ------------------------------------------------------------------ KOMENDA
function doorsInside(r, FS, police) { for (const f of FS) for (const h of f.holes) if (h.closed) r.at((h.a + h.b) / 2, 0, f.plane + f.n * 0.05, PI, () => baseDoorLeaf(r, h.b - h.a, h.y1, police)); }
// skrzydła drzwi bazy (ten sam wzór z obu stron)
export function baseDoorLeaf(r, W, H, police) {
  const c = police ? 0x27436e : 0x4a3226, m = police ? STEEL : 0x8a7a66;
  for (const s of [-1, 1]) { r.box(W / 2 - 0.03, H - 0.03, 0.08, c, s * W / 4, 0.01, 0, 'gloss'); if (police) { r.box(W / 2 - 0.42, H * 0.42, 0.03, 0xbfe0f2, s * W / 4, H * 0.5, 0.035, 'gloss'); r.box(W / 2 - 0.3, 0.3, 0.02, STEEL, s * W / 4, 0.12, 0.045, 'metal'); } else { for (let k = 0; k < 4; k++) r.box(W / 2 - 0.12, 0.1, 0.03, 0x33373d, s * W / 4, 0.25 + k * (H - 0.6) / 3, 0.045, 'metal'); for (let k = 0; k < 4; k++) for (const q of [-1, 1]) r.ball(0.025, m, s * W / 4 + q * (W / 4 - 0.18), 0.3 + k * (H - 0.6) / 3, 0.065, 'metal'); } r.cyl(0.022, 0.022, police ? 0.9 : 0.4, m, s * 0.13, 0.75, 0.11, 'metal', null, 10); }
  r.box(0.02, H - 0.03, 0.09, 0x0d0f12, 0, 0.01, 0); r.box(0.16, 0.26, 0.05, BLACK, W / 2 + 0.28, 1.15, 0.0, 'gloss'); r.box(0.1, 0.05, 0.01, 0x4ade80, W / 2 + 0.28, 1.33, 0.03, 'glow');
}
function buildHQ(r, b, F, map) {
  const T = { wall: 'plaster', wallC: 0xe4ebf4, low: 'panel', lowC: 0x24416f }, FS = faces(b, F), J = [6 + WALL_T / 2, r.hw, -r.hd, -3];
  r.floor('terrazzo', 0xeef3fa); r.floor('concrete', 0xc4cad2, J, 0.012); for (const s of [-1, 1]) { r.box(r.hw * 2 - 1.6, 0.014, 0.16, 0x24416f, 0, 0, s * (r.hd - 0.8)); r.box(0.16, 0.014, r.hd * 2 - 1.6, 0x24416f, s * (r.hw - 0.8), 0, 0); } r.floor('carpet', 0x9db4dc, [8.6, r.hw - 0.05, 2.2, r.hd - 0.05], 0.014); r.ceiling('ceilTiles'); walls(r, FS, T, { base: 0x1b2f50, cap: STEEL, crown: 0xd5dde8 });
  r.picture(IT.badgeTexture(), 4.2, 4.2, 0, 0.026, 3.1, { rx: -PI / 2, alpha: true }); doorsInside(r, FS, true);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) { const x = (i - 3.5) * 5.3, z = (j - 2) * 4.6; if (x > 6 && z < -3.2) { if ((i + j) % 2) light.tube(r, x, z, 0xe6f2ff, 0.4, 0, r.H - 0.4); } else light.panel(r, x, z, 0xf4f8ff, 0.5); }
  // niebieski pas LED pod sufitem
  for (const f of FS) if (f.outer) band(r, f, r.H - 0.3, 0.05, 0.05, 0x4d9dff, 'glow');
  for (const f0 of b.furn) { const f = F.rect(f0), [L, D] = long(f), ry = facingOf(f, r); r.at(f.x, 0, f.z, ry, () => {
    switch (f.kind) {
      case 'counter': P.counter(r, L, D, f.h, { body: 0x24416f, trim: STEEL, top: 0xe8edf4, panel: 0x2f5490 }); r.picture(IT.signTexture('WYDAWANIE SPRZĘTU', { bg: '#1e3a6e', edge: '#e7c66b' }), 3.2, 0.42, -0.8, 0.58, D / 2 + 0.03); for (let i = 0; i < 4; i++) r.box(0.24, 0.12, 0.16, i % 2 ? 0x2b2f35 : 0x4d5a34, -L / 2 + 0.6 + i * 0.4, f.h, -0.1); break;
      case 'gunrack': P.gunWall(r, L, f.h, { back: 0x30435f, police: true }); break;
      case 'desk': P.desk(r, L, D, f.h, { scr: 0 }); r.at(0, 0, -1.15, 0, () => P.officeChair(r, 0x1d2f4d)); break;
      case 'meeting': P.table(r, L, D, f.h, 0xa9784a); for (const a of [-0.65, 0.65]) for (const s of [-1, 1]) r.at(a, 0, s * 0.95, s > 0 ? PI : 0, () => P.chair(r, 0x2f5490)); r.picture(IT.mapTexture(map, false), 0.95, 0.95, 0, f.h + 0.006, 0, { rx: -PI / 2 }); for (const s of [-1, 1]) r.cyl(0.04, 0.035, 0.09, s > 0 ? WHITE : 0x1d4ed8, s * 0.95, f.h, 0.3, 'gloss', null, 12); break;
      case 'locker': P.lockers(r, L, D, f.h + 0.15, 0x3a5a86); break;
      case 'vending': P.fridge(r, L, D, f.h + 0.1, 0x2563eb); break;
      case 'coffee': r.shade(L, D); r.box(L, f.h - 0.05, D, 0xe6ebf1, 0, 0, 0, 'gloss'); r.box(L + 0.05, 0.05, D + 0.06, 0x33414f, 0, f.h - 0.05, 0, 'gloss'); for (let i = 0; i < 5; i++) r.box(L / 5 - 0.06, f.h - 0.25, 0.02, 0xd2dbe6, -L / 2 + (i + 0.5) * L / 5, 0.1, D / 2 + 0.005, 'gloss'); r.box(0.42, 0.44, 0.34, BLACK, -1.2, f.h, -0.05, 'gloss'); r.box(0.2, 0.05, 0.02, 0xffa94d, -1.2, f.h + 0.34, 0.13, 'glow'); r.box(0.5, 0.3, 0.36, STEEL, -0.4, f.h, -0.05, 'metal'); for (let i = 0; i < 5; i++) r.cyl(0.04, 0.034, 0.09, r.pick([WHITE, 0x1d4ed8, 0xd7263d]), 0.35 + i * 0.13, f.h, 0.1, 'gloss', null, 12); r.box(0.5, 0.06, 0.34, 0xf2d3a0, 1.5, f.h, 0); for (let i = 0; i < 6; i++) r.ring(0.055, 0.026, i % 2 ? 0xd98a4a : 0xe07aa0, 1.34 + (i % 3) * 0.15, f.h + 0.085, -0.07 + Math.floor(i / 3) * 0.14, 'gloss', [PI / 2, 0, 0]); r.box(L, 0.6, 0.32, 0xd2dbe6, 0, 1.75, -D / 2 + 0.17, 'gloss'); break;
      case 'chair': break;
      case 'lectern': r.shade(f.w, f.d); r.box(0.6, 1, 0.45, 0x7c5a3a, 0, 0, 0, 'gloss'); r.box(0.76, 0.05, 0.56, 0x5b4029, 0, 1.06, 0, 'gloss', [0.25, 0, 0]); r.picture(IT.badgeTexture(), 0.4, 0.4, 0, 0.62, 0.232, { alpha: true }); r.cyl(0.008, 0.008, 0.3, BLACK, 0.2, 1.22, 0, 'metal', [0.2, 0, 0], 6); r.ball(0.03, BLACK, 0.2, 1.38, 0.03); break;
      case 'pillar': r.shade(f.w, f.d); r.box(f.w, r.H, f.d, 0xdfe6ef, 0, 0, 0, 'plain'); r.box(f.w + 0.08, 1.05, f.d + 0.08, 0x24416f, 0, 0, 0, 'gloss'); for (const y of [1.05, r.H - 0.4]) r.box(f.w + 0.1, 0.06, f.d + 0.1, STEEL, 0, y, 0, 'metal'); break;
      case 'bench': r.shade(L, D); r.box(L, 0.09, D, 0x7d8894, 0, 0.42, 0, 'metal'); for (const s of [-1, 1]) r.box(0.1, 0.42, D - 0.1, 0x59626e, s * (L / 2 - 0.3), 0, 0); r.rbox(L - 0.1, 0.12, D - 0.12, 0x5f7f6b, 0, 0.51, 0, 0.04); r.rbox(0.55, 0.12, D - 0.3, WHITE, -L / 2 + 0.4, 0.62, 0, 0.05); break;
      default: r.box(f.w, f.h, f.d, f.color);
    } });
    if (f.kind === 'chair') r.at(f.x, 0, f.z, -PI / 2 + PI, () => P.chair(r, 0x2f5490)); }
  // sala odpraw: ekran i mapa na ścianie bocznej
  const wx = r.hw - 0.06; r.at(wx, 0, 6.4, -PI / 2, () => { r.box(4.4, 2.5, 0.05, BLACK, 0, 1.15, 0.02, 'gloss'); r.picture(IT.mapTexture(map, false), 2.36, 2.36, -0.95, 2.4, 0.052, { glow: true }); r.picture(IT.posterTexture('wanted'), 0.8, 1.18, 1, 2.85, 0.054); r.picture(IT.posterTexture('wanted'), 0.8, 1.18, 1, 1.75, 0.054); r.box(4.5, 0.05, 0.12, STEEL, 0, 1.1, 0.04, 'metal'); }); r.lamp(r.hw - 1.6, 2.6, 6.4, 0xcfe6ff, 0.4, 3);
  r.at(9.2, 0, r.hd - 0.06, PI, () => r.picture(IT.signTexture('SALA ODPRAW', { bg: '#1e3a6e', edge: '#e7c66b' }), 2.6, 0.65, 0, 3.1, 0));
  // biura: tablica śledcza, monitoring, plakaty
  r.at(-3.5, 0, -r.hd + 0.06, 0, () => { r.box(5.4, 1.5, 0.05, 0x9b7547, 0, 1.35, 0.02); r.box(5.5, 0.06, 0.08, 0x5b4029, 0, 2.85, 0.03, 'gloss'); r.box(5.5, 0.06, 0.08, 0x5b4029, 0, 1.3, 0.03, 'gloss'); r.picture(IT.mapTexture(map, false), 1.35, 1.35, 0, 2.1, 0.05); const pts = []; for (let i = 0; i < 8; i++) { const x = (i < 4 ? -2.4 + i * 0.5 : 0.95 + (i - 4) * 0.5), y = 1.8 + (i % 2) * 0.55; pts.push([x, y]); r.box(0.38, 0.45, 0.01, WHITE, x, y - 0.22, 0.055, 'plain', [0, 0, 0]); r.item([i % 8, 7], 0.32, 0.3, 0.008, x, y - 0.13, 0.064); } for (const [x, y] of pts) { const l = Math.hypot(x, y - 2.1); r.box(l, 0.012, 0.006, 0xc1121f, x / 2, (y + 2.1) / 2, 0.075, 'plain', [0, 0, Math.atan2(y - 2.1, x)]); r.ball(0.022, 0xc1121f, x, y, 0.08); } });
  r.at(3.2, 0, -r.hd + 0.06, 0, () => { for (let i = 0; i < 4; i++) { const x = (i % 2 - 0.5) * 1.3, y = 1.45 + Math.floor(i / 2) * 0.86; r.box(1.24, 0.8, 0.07, BLACK, x, y, 0.03, 'gloss'); P.screen(r, [3, 7, 6, 1][i], 1.16, 0.72, x, y + 0.4, 0.07); } }); r.lamp(3.2, 2, -r.hd + 1, 0x9cc8ff, 0.3, 2);
  r.at(-r.hw + 0.06, 0, -1.6, PI / 2, () => { r.frame(IT.posterTexture('notice'), 1, 1.48, -1.1, 2.1, 0); r.frame(IT.posterTexture('wanted'), 1, 1.48, 0.2, 2.1, 0); r.frame(IT.posterTexture('wanted'), 1, 1.48, 1.5, 2.1, 0); });
  r.at(-r.hw + 0.06, 0, 8.9, PI / 2, () => r.frame(IT.posterTexture('notice'), 1, 1.48, 1.6, 2.1, 0));
  for (const s of [-1, 1]) { r.at(s * 3.1, 0, r.hd - 0.7, 0, () => P.plant(r, 1.35)); r.at(s * 2.45, 0, r.hd - 0.5, 0, () => { r.cyl(0.16, 0.2, 0.06, GOLD, 0, 0, 0, 'metal'); r.cyl(0.02, 0.02, 2.6, GOLD, 0, 0, 0, 'metal', null, 8); r.ball(0.05, GOLD, 0, 2.63, 0, 'metal'); r.box(0.42, 0.55, 0.05, WHITE, s * 0.2, 1.92, 0); r.box(0.42, 0.55, 0.05, 0xd22f3c, s * 0.2, 1.38, 0); }); }
  // cela: prycza, umywalka, toaleta, okratowane okno, kreski na ścianie
  r.at(r.hw - 0.75, 0, -r.hd + 3.4, 0, () => { r.shade(0.95, 2.1); r.box(0.95, 0.08, 2.1, 0x59626e, 0, 0.42, 0, 'metal'); r.rbox(0.9, 0.14, 2, 0x5f7f6b, 0, 0.5, 0, 0.05); r.rbox(0.7, 0.12, 0.4, WHITE, 0, 0.64, -0.75, 0.05); for (const s of [-1, 1]) r.box(0.9, 0.42, 0.06, 0x59626e, 0, 0, s * 0.95); });
  r.at(8.2, 0, -r.hd + 0.4, 0, () => { r.shade(0.4, 0.5); r.cyl(0.2, 0.15, 0.4, 0xe8ecef, 0, 0, 0.1, 'gloss'); r.cyl(0.22, 0.22, 0.04, 0xf8fafb, 0, 0.4, 0.1, 'gloss'); r.box(0.42, 0.42, 0.18, 0xe8ecef, 0, 0.42, -0.2, 'gloss'); r.at(1.2, 0, -0.1, 0, () => { r.box(0.5, 0.16, 0.4, 0xe8ecef, 0, 0.75, 0, 'gloss'); r.box(0.38, 0.01, 0.28, 0x9aa8b2, 0, 0.911, 0.02); r.cyl(0.015, 0.015, 0.16, STEEL, 0, 0.9, -0.13, 'metal'); r.box(0.45, 0.6, 0.02, 0xbcd5e2, 0, 1.4, -0.16, 'metal'); }); });
  for (const x of [11, 15.2]) r.at(x, 2.5, -r.hd + 0.06, 0, () => { r.box(1.3, 0.8, 0.04, 0xbfe0f5, 0, 0, 0, 'glow'); for (let i = -3; i <= 3; i++) r.cyl(0.02, 0.02, 0.84, 0x33373d, i * 0.18, 0, 0.06, 'metal', null, 8); r.box(1.44, 0.07, 0.1, 0x59626e, 0, -0.07, 0.03); r.box(1.44, 0.07, 0.1, 0x59626e, 0, 0.8, 0.03); });
  r.at(6 + WALL_T / 2 + 0.03, 0, -7.4, PI / 2, () => { for (let g = 0; g < 4; g++) { for (let i = 0; i < 4; i++) r.box(0.014, 0.18, 0.006, 0xf4f4f2, g * 0.36 + i * 0.06, 1.75, 0.004); r.box(0.28, 0.014, 0.006, 0xf4f4f2, g * 0.36 + 0.09, 1.84, 0.006, 'plain', [0, 0, 0.5]); } });
}

// ------------------------------------------------------------------ KRYJÓWKA (każda z 3 ma inne ściany i neon)
const DENS = [
  { wall: 'brick', floor: 'darkPlanks', fc: 0xf6eadc, neon: ['NOCNA ZMIANA', '#ff3b6b'], neon2: '#38d5ff', rug: 'redCarpet', sofa: 0x7a2f22, c: 0xffcf94 },
  { wall: 'darkBrick', floor: 'concrete', fc: 0xd9ccba, neon: ['ŁUP ALBO NIC', '#39ff9c'], neon2: '#ffb347', rug: 'carpet', sofa: 0x2f4a3c, c: 0xffd9a0 },
  { wall: 'concrete', floor: 'greyPlanks', fc: 0xcfc6bc, neon: ['CICHO SZA', '#a78bfa'], neon2: '#ff5a4d', rug: 'redCarpet', sofa: 0x4b3a6b, c: 0xffc98a },
];
function buildDen(r, b, F, map) {
  const S = DENS[(b.baseIndex || 0) % 3], T = { wall: S.wall, low: null }, FS = faces(b, F);
  r.floor(S.floor, S.fc); r.ceiling('beams', 0xb9a894); walls(r, FS, T, { base: 0x1d1512, crown: 0x2a1d15 }); doorsInside(r, FS, false);
  for (let x = -12; x <= 12; x += 4) { r.box(0.26, 0.3, r.hd * 2, 0x3b2a1e, x, r.H - 0.3, 0, 'plain'); for (const s of [-1, 1]) r.box(0.24, r.H - 0.1, 0.14, 0x3b2a1e, x, 0, s * (r.hd - 0.06)); }
  for (const [z, c] of [[-6.4, 0x8d5a3a], [6.9, 0x6f7a80]]) r.cyl(0.09, 0.09, r.hw * 2, c, 0, r.H - 0.52, z, 'metal', [0, 0, PI / 2], 12);
  for (const [x, z, p] of [[-12.8, 4, 0.75], [-8.2, 4, 0.6], [-9, -1.5, 0.7], [-13, -6, 0.6], [-4, 0.4, 0.55], [0, 6, 0.75], [1, -6.4, 0.95], [4.3, 1, 0.55], [7.6, 3.4, 0.6], [7.6, 5.6, 0.6], [9, -4.6, 0.75], [13, 4.6, 0.7], [14, -2.6, 0.8]]) light.pendant(r, x, z, { c: S.c, p: p * 1.7, y: x === 7.6 || (x === 1) ? 2.35 : 2.9, rad: 0.3, shade: x === 7.6 ? 0x14532d : 0x23262b, range: 3.7 });
  const rug = (n, x, z, w, d) => { r.floor(n, 0xffffff, [x - w / 2, x + w / 2, z - d / 2, z + d / 2], 0.012); for (const s of [-1, 1]) r.box(w, 0.016, 0.06, GOLD, x, 0, z + s * d / 2); };
  rug(S.rug, -11.4, 4.6, 5.6, 3.8); rug(S.rug, 1, -6.2, 5, 3.4); rug(S.rug === 'carpet' ? 'redCarpet' : 'carpet', 0, 4.4, 5.2, 4.4); r.picture(IT.badgeTexture(true), 3.4, 3.4, 0, 0.03, 4.4, { rx: -PI / 2, alpha: true });
  for (const f0 of b.furn) { const f = F.rect(f0), [L, D] = long(f), ry = facingOf(f, r); const O = (fn, a = ry) => r.at(f.x, 0, f.z, a, fn);
    switch (f.kind) {
      case 'counter': O(() => { P.counter(r, L, D, f.h, { body: 0x5b4029, trim: 0x8a7a66, top: 0x3a2618, extras: false }); for (let i = 0; i < 3; i++) P.pistol(r, -L / 2 + 0.7 + i * 0.6, f.h + 0.03, 0.1); r.box(0.4, 0.14, 0.26, 0x4d5a34, 1.2, f.h, 0); r.cyl(0.05, 0.05, 0.02, BLACK, 2.2, f.h, 0.1); r.cyl(0.1, 0.13, 0.16, 0x14532d, 2.2, f.h + 0.3, 0.1, 'gloss'); r.box(0.02, 0.32, 0.02, GOLD, 2.2, f.h, 0.1, 'metal'); r.lamp(2.2, f.h + 0.25, 0.3, 0xffd9a0, 0.4, 1.2); }); break;
      case 'gunrack': O(() => P.gunWall(r, L, f.h, { back: 0x3b2618 })); break;
      case 'vault': O(() => { P.safe(r, L, D, f.h); for (let i = 0; i < 4; i++) P.cashStack(r, L / 2 + 0.3 + (i % 2) * 0.2, 0, 0.5 - Math.floor(i / 2) * 0.12, 5 + i, 0.2); }, 0); break;
      case 'sofa': O(() => P.sofa(r, L, D, S.sofa), PI); break;
      case 'table': O(() => { r.shade(f.w, f.d); r.rbox(f.w, 0.08, f.d, 0x6b4a2e, 0, f.h - 0.08, 0, 0.03, 'gloss'); r.box(f.w - 0.4, 0.1, f.d - 0.4, 0x3a2618, 0, 0.12, 0); for (const a of [-1, 1]) for (const c of [-1, 1]) r.box(0.09, f.h, 0.09, 0x3a2618, a * (f.w / 2 - 0.09), 0, c * (f.d / 2 - 0.09)); for (let i = 0; i < 5; i++) r.box(0.065, 0.004, 0.095, i % 2 ? WHITE : 0xc1121f, -0.2 + i * 0.1, f.h, 0.2 - (i % 3) * 0.12, 'plain'); fill.bottles(r, 0.25, 0.6, f.h, 0.3, 0.36); r.cyl(0.09, 0.07, 0.03, 0x59626e, -0.45, f.h, -0.35, 'gloss'); P.cashStack(r, 0.1, f.h, -0.45, 3, 0.4); }); break;
      case 'crate': O(() => { P.crate(r, f.w, f.h, f.d); if (f.h < 1.2) { r.at(-0.3, f.h, 0.2, 0.3, () => P.crate(r, 0.9, 0.65, 0.8)); } }); break;
      case 'planTable': O(() => { P.table(r, L, D, f.h, 0x6b4a2e); r.picture(IT.mapTexture(map, true), 1.55, 1.55, -0.3, f.h + 0.008, 0, { rx: -PI / 2 }); r.box(0.5, 0.012, 0.36, WHITE, 1.1, f.h, 0.3); r.box(0.44, 0.012, 0.32, 0xe8d9a8, 1.22, f.h + 0.012, 0.18); P.cashStack(r, 1.25, f.h, -0.45, 5, 0.2); P.pistol(r, 0.95, f.h + 0.03, -0.45); r.cyl(0.045, 0.045, 0.1, 0xd7263d, -1.4, f.h, 0.55, 'gloss'); for (const s of [-1, 1]) r.at(s * 1.0, 0, 1.25, PI + s * 0.2, () => P.chair(r, 0x4a3226)); }, 0); break;
      case 'pool': O(() => { r.shade(L, D); r.box(L, 0.22, D, 0x4a2f1e, 0, 0.62, 0, 'gloss'); r.box(L - 0.26, 0.02, D - 0.26, 0x1d7a4c, 0, 0.83, 0); for (const s of [-1, 1]) { r.box(L, 0.07, 0.13, 0x6b4327, 0, 0.82, s * (D / 2 - 0.065), 'gloss'); r.box(0.13, 0.07, D, 0x6b4327, s * (L / 2 - 0.065), 0.82, 0, 'gloss'); } for (const x of [-1, 0, 1]) for (const s of [-1, 1]) r.cyl(0.065, 0.065, 0.075, 0x0b0c0e, x * (L / 2 - 0.12), 0.82, s * (D / 2 - 0.12)); for (const a of [-1, 1]) for (const c of [-1, 1]) r.box(0.16, 0.62, 0.16, 0x4a2f1e, a * (L / 2 - 0.25), 0, c * (D / 2 - 0.22), 'gloss'); const C = [0xf2c21a, 0x1d4ed8, 0xd7263d, 0x7b2d8b, 0xe76f26, 0x166534, 0x7f1d1d, 0x111111, 0xf2c21a, 0x1d4ed8]; let k = 0; for (let i = 0; i < 4; i++) for (let j = 0; j <= i; j++) r.ball(0.045, C[k++], 0.5 + i * 0.085, 0.89, (j - i / 2) * 0.095, 'gloss'); r.ball(0.045, WHITE, -0.75, 0.89, 0.06, 'gloss'); r.cyl(0.008, 0.016, 1.45, 0xd8b27a, -0.9, 0.93, 0.3, 'gloss', [0, 0.12, PI / 2], 8); }); break;
      case 'moneyTable': O(() => { P.table(r, L, D, f.h, 0x6b4a2e); for (let i = 0; i < 14; i++) P.cashStack(r, -L / 2 + 0.3 + (i % 7) * 0.24, f.h, -0.35 + Math.floor(i / 7) * 0.16, 2 + (i * 5) % 7, 0.05); r.box(0.3, 0.2, 0.26, 0xcfd4da, 1.1, f.h, 0.1, 'gloss'); r.box(0.16, 0.05, 0.01, 0x4ade80, 1.1, f.h + 0.12, 0.236, 'glow'); for (let i = 0; i < 3; i++) r.box(0.2, 0.06, 0.09, 0xf0c04a, -0.4 + i * 0.24, f.h, 0.3, 'metal'); r.at(-0.2, 0, 1, PI, () => P.chair(r, 0x4a3226)); for (const s of [-1, 1]) r.rbox(0.6, 0.42, 0.4, 0x23262b, s * 0.9, 0, 0, 0.12); }); break;
      case 'arcade': O(() => { r.shade(f.d, f.w); r.box(0.8, 1.85, 0.7, 0x2b1640, 0, 0, -0.04, 'gloss'); r.box(0.74, 0.22, 0.04, 0xff5ad1, 0, 1.6, 0.32, 'glow'); r.box(0.64, 0.5, 0.03, BLACK, 0, 1.28, 0.3, 'gloss', [-0.2, 0, 0]); P.screen(r, 4, 0.58, 0.44, 0, 1.283, 0.318, -0.2); r.box(0.76, 0.06, 0.34, 0x3b1d5c, 0, 0.95, 0.42, 'gloss'); r.cyl(0.012, 0.012, 0.1, BLACK, -0.2, 1, 0.42); r.ball(0.03, 0xd7263d, -0.2, 1.12, 0.42, 'gloss'); for (let i = 0; i < 4; i++) r.cyl(0.022, 0.022, 0.02, [0xfacc15, 0x22d3ee, 0xf472b6, 0x4ade80][i], 0.05 + (i % 2) * 0.1, 1.01, 0.37 + Math.floor(i / 2) * 0.09, 'glow', null, 10); r.lamp(0, 1.4, 0.9, 0xc07bff, 0.35, 1.3); }, PI / 2); break;
      case 'bar': O(() => { P.counter(r, L, D * 0.62, f.h, { body: 0x5b4029, trim: GOLD, top: 0x2a1a10, extras: false }); fill.bottles(r, -L / 2 + 0.2, 0.1, f.h, 0.3, 0.36); for (let i = 0; i < 4; i++) r.cyl(0.035, 0.028, 0.1, 0xcfe3ea, 0.4 + i * 0.13, f.h, 0, 'gloss', null, 10); for (const s of [-0.6, 0.6]) r.at(s, 0, 0.75, 0, () => { r.shade(0.36, 0.36); r.cyl(0.17, 0.17, 0.08, 0x7a2f22, 0, 0.68, 0, 'gloss', null, 16); r.cyl(0.02, 0.02, 0.68, STEEL, 0, 0, 0, 'metal', null, 8); r.cyl(0.16, 0.18, 0.03, STEEL, 0, 0, 0, 'metal', null, 16); }); }); r.at(-r.hw + 0.24, 1.35, f.z, PI / 2, () => P.shelf(r, L, 0.3, 1.25, { body: DARKWOOD, levels: 3, fn: fill.bottles })); break;
      default: r.at(f.x, 0, f.z, 0, () => r.box(f.w, f.h, f.d, f.color));
    } }
  // neony, tablica z planem, telewizor, plakaty, torby z łupem
  r.picture(IT.neonTexture(...S.neon), 4, 1, -9, 3.12, -r.hd + 0.2, { neon: true }); r.lamp(-9, 3, -r.hd + 1, S.neon[1], 0.45, 2.6);
  r.at(-r.hw + 0.07, 0, 3.7, PI / 2, () => { r.box(2.2, 1.28, 0.08, BLACK, 0, 1.35, 0.03, 'gloss'); P.screen(r, 6, 2.1, 1.18, 0, 1.99, 0.075); r.box(1.8, 0.45, 0.4, 0x3a2618, 0, 0, 0.2, 'gloss'); r.box(0.4, 0.1, 0.26, BLACK, -0.4, 0.45, 0.2, 'gloss'); }); r.lamp(-r.hw + 0.9, 1.9, 3.7, 0x9cc8ff, 0.35, 1.8);
  r.at(1.4, 0, -r.hd + 0.06, 0, () => { r.box(4.2, 1.7, 0.05, 0x9b7547, 0, 1.4, 0.02); for (const [w, h, x, y] of [[4.32, 0.07, 0, 1.36], [4.32, 0.07, 0, 3.08], [0.07, 1.75, -2.12, 1.36], [0.07, 1.75, 2.12, 1.36]]) r.box(w, h, 0.08, 0x3a2618, x, y, 0.03, 'gloss'); r.picture(IT.mapTexture(map, true), 1.5, 1.5, 0, 2.25, 0.05); for (let i = 0; i < 6; i++) { const x = (i < 3 ? -1.8 + i * 0.42 : 0.98 + (i - 3) * 0.42), y = 2 + (i % 2) * 0.55; r.box(0.36, 0.42, 0.01, WHITE, x, y - 0.2, 0.055); r.item([i, 7], 0.3, 0.28, 0.008, x, y - 0.11, 0.063); const l = Math.hypot(x, y - 2.25); r.box(l, 0.013, 0.006, 0xc1121f, x / 2, (y + 2.25) / 2, 0.076, 'plain', [0, 0, Math.atan2(y - 2.25, x)]); } r.box(4, 0.03, 0.05, 0xffe2ad, 0, 3.17, 0.12, 'glow'); });
  r.at(r.hw - 0.07, 0, 1.4, -PI / 2, () => { r.picture(IT.neonTexture('$ $ $', S.neon2), 2.8, 0.7, 0, 2.7, 0.06, { neon: true }); r.frame(IT.posterTexture('car'), 0.9, 1.33, 0, 1.55, 0, 0x1b1d21); }); r.lamp(r.hw - 1, 2.6, 1.4, S.neon2, 0.35, 2);
  r.at(-4.6, 0, r.hd - 0.07, PI, () => { r.frame(IT.posterTexture('city'), 0.9, 1.33, 0.9, 1.9, 0, 0x1b1d21); r.frame(IT.posterTexture('wanted'), 0.9, 1.33, -0.4, 1.9, 0, 0x1b1d21); }); r.at(8, 0, r.hd - 0.07, PI, () => { r.frame(IT.posterTexture('gem'), 0.9, 1.33, -0.7, 1.95, 0, 0x1b1d21); r.box(1, 1.5, 0.05, 0x4a2f1e, 0.9, 1.1, 0.02, 'gloss'); for (let i = 0; i < 5; i++) r.cyl(0.01, 0.018, 1.45, 0xd8b27a, 0.6 + i * 0.15, 1.13, 0.07, 'gloss', null, 8); });
  for (const [x, z, a] of [[12.2, -7.6, 0.4], [11.5, -8.6, 1.2], [5.6, -8.9, 0.2]]) r.at(x, 0, z, a, () => { r.shade(0.8, 0.4); r.rbox(0.85, 0.36, 0.42, 0x2d3428, 0, 0, 0, 0.14); r.box(0.6, 0.02, 0.05, STEEL, 0, 0.36, 0, 'metal'); for (const s of [-0.18, 0.18]) r.box(0.04, 0.1, 0.44, 0x15181c, s, 0.3, 0); P.cashStack(r, 0, 0.34, 0.02, 2, 0.5); });
  r.at(13.6, 0, 8.4, 0, () => P.tires(r, 4)); r.at(12.7, 0, 8.6, 0, () => P.tires(r, 3)); r.at(-3.2, 0, r.hd - 0.6, 0, () => P.plant(r, 1));
}

// ------------------------------------------------------------------ garaż wywrotki
function buildTruckGarage(r, b, F) {
  const FS = faces(b, F), T = { wall: 'corrugated', low: 'panel', lowC: 0xb7862b }; r.floor('concrete', 0xe6e6e6); r.ceiling('corrugated', 0x9aa3ab); walls(r, FS, T, { low: 1.2, base: 0x2b2f35, crown: 0x59626e, cap: 0x2b2f35 });
  for (const z of [-4.6, 0, 4.6]) { r.box(r.hw * 2, 0.3, 0.2, 0x59626e, 0, r.H - 0.3, z, 'metal'); for (const s of [-1, 1]) light.tube(r, s * 2.4, z + 0.8, 0xeef7ff, 0.8, PI / 2, r.H - 0.7); }
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) r.box(0.14, 0.012, 0.9, i % 2 ? 0x22252a : 0xf2b41a, s * 2.35, 0, -5.6 + i * 1.35);
  r.floor('concrete', 0x4a4a48, [-0.9, 0.7, -1.2, 0.4], 0.01);
  for (const f0 of b.furn) { const f = F.rect(f0), [L, D] = long(f); r.at(f.x, 0, f.z, facingOf(f, r), () => { if (f.kind === 'rack') P.shelf(r, L, D, f.h, { body: 0x2f5fa8, back: 0x3b424b, levels: 3, fn: (q, a, c, y, d, h, k) => (k === 2 ? fill.cartons : fill.tools)(q, a, c, y, d, h), led: false }); else { P.table(r, L, D, f.h, 0x8a6a45); r.box(L - 0.1, 0.03, D - 0.1, 0x59626e, 0, 0.3, 0); fill.tools(r, -L / 2 + 0.2, L / 2 - 0.2, f.h, D, 0.4); fill.tools(r, -L / 2 + 0.2, L / 2 - 0.2, 0.33, D, 0.4); r.box(L, 1.1, 0.05, 0x3b424b, 0, 1.3, -D / 2 - 0.02); for (let x = -L / 2 + 0.25; x < L / 2 - 0.1; x += 0.28) { const h = r.R(0.3, 0.65); r.box(0.05, h, 0.02, r.pick([STEEL, 0xb91c1c, 0x9aa3ad]), x, 2.3 - h, -D / 2 + 0.03, 'metal'); r.box(0.1, 0.09, 0.03, STEEL, x, 2.26 - h, -D / 2 + 0.03, 'metal'); } } }); }
  r.at(-3.9, 0, -r.hd + 0.75, 0, () => P.tires(r, 5)); r.at(-3.1, 0, -r.hd + 0.7, 0, () => P.tires(r, 3)); for (let i = 0; i < 3; i++) r.at(2.9 + (i % 2) * 0.75, 0, -r.hd + 0.6 + i * 0.35, 0, () => { r.shade(0.6, 0.6); r.cyl(0.28, 0.28, 0.85, [0x1d4ed8, 0xb91c1c, 0x2f343b][i], 0, 0, 0, 'gloss', null, 16); for (const y of [0.25, 0.55]) r.cyl(0.29, 0.29, 0.03, 0x20242a, 0, y, 0, 'gloss', null, 16); });
  r.picture(IT.signTexture('WYWROTKI · SERWIS', { bg: '#2b2f35', edge: '#f2b41a' }), 3.6, 0.9, 0, 4.4, -r.hd + 0.07); for (const s of [-1, 1]) r.frame(IT.posterTexture(s > 0 ? 'car' : 'sale'), 0.95, 1.4, s * (r.hw - 0.07), 2.3, -4.6, -s * PI / 2, BLACK);
}

// ------------------------------------------------------------------ jedno wnętrze
export function buildInterior(b, map) {
  const F = frameOf(b), theme = b.enter.theme, T = THEMES[theme];
  const r = new Room({ hw: F.W / 2 - WALL_T - 0.01, hd: F.D / 2 - WALL_T - 0.01, H: b.enter.ceil - FLOOR_Y - 0.05, amb: T ? T.amb : theme === 'hq' ? [0.5, 0.52, 0.57] : theme === 'truckGarage' ? [0.44, 0.45, 0.47] : [0.78, 0.7, 0.63], seed: b.id });
  if (theme === 'hq') buildHQ(r, b, F, map); else if (theme === 'hideout') buildDen(r, b, F, map); else if (theme === 'truckGarage') buildTruckGarage(r, b, F); else buildShop(r, b, F, T || THEMES.grocery, theme);
  const g = r.finish(); g.position.set(b.x, b.y0 + FLOOR_Y, b.z); g.rotation.y = F.yaw; g.updateMatrixWorld(true);
  return { group: g, F, staff: T && T.staff ? T : null };
}

// Pilnuje wnętrz: buduje najbliższe (najwyżej jedno na klatkę), chowa dalekie, stawia sprzedawców za ladą.
export class Interiors {
  constructor(g) {
    this.g = g;
    this.list = g.map.buildings.filter((b) => b.enter && b.enter.theme).map((b) => ({ b, group: null, hw: b.w / 2, hd: b.d / 2 }));
  }
  distance(e, x, z) { return Math.hypot(Math.max(0, Math.abs(x - e.b.x) - e.hw), Math.max(0, Math.abs(z - e.b.z) - e.hd)); }
  update(x, y, z) {
    let best = null, bd = BUILD_R;
    for (const e of this.list) {
      const d = this.distance(e, x, z), low = y != null && y < e.b.y0 - 2; // w piwnicy Rotexu sklepu nad głową nie widać
      if (e.group) e.group.visible = d < SHOW_R && !low; else if (d < bd) { bd = d; best = e; }
    }
    if (best) this.build(best);
  }
  build(e) {
    const { group, F, staff } = buildInterior(e.b, this.g.map); e.group = group; this.g.scene.add(group);
    if (!staff) return;
    const c = e.b.furn.find((f) => f.kind === 'counter'); if (!c) return;
    const f = F.rect(c), dz = e.b.enter.theme === 'rotex' ? 0.95 : -0.95, s = Math.sin(F.yaw), k = Math.cos(F.yaw), lx = f.x - 0.4, lz = f.z + dz;
    const npc = { x: e.b.x + lx * k + lz * s, z: e.b.z - lx * s + lz * k, yaw: F.yaw + (dz > 0 ? Math.PI : 0) };
    const o = buildCharacter('civ', { seed: 900 + e.b.id, spec: staff.staff, look: staff.look }); setCharacterWeapon(o, null); o.add(blobShadow(0.9, 0.9));
    o.position.set(npc.x, e.b.y0 + FLOOR_Y, npc.z); o.rotation.y = npc.yaw; this.g.scene.add(o); this.g.baseNpcs.push({ obj: o, b: { team: 'civ', npc } });
  }
}
