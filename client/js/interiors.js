// v35: wnętrza budynków – sklepy do napadów (każda branża inna), lombardy, Orlen, Rotex, sklep z bronią, salon aut,
// komenda, kryjówki złodziei i garaż wywrotki. Położenie mebli z kolizjami daje shared/map.js (b.furn), tutaj są
// tylko ich modele i wystrój. Wnętrze powstaje, gdy gracz podejdzie do budynku, i jest rysowane tylko z bliska.
import * as THREE from 'three';
import { WALL_T, DOOR_H } from '/shared/map.js';
import { Room } from './interiorKit.js';
import * as IT from './interiorTextures.js';
import * as P from './interiorProps.js';
import { shopPanes } from './buildings.js';
import { buildBaseRoom, BASE_THEMES, baseExtras } from './baseRooms.js';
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
    if (w.kind === 'bars' || w.kind === 'rail') continue;
    const A = w.alongX ? F.loc(w.a0, w.fixed) : F.loc(w.fixed, w.a0), B = w.alongX ? F.loc(w.a1, w.fixed) : F.loc(w.fixed, w.a1);
    const alongX = Math.abs(A[1] - B[1]) < 0.01, ax = alongX ? 0 : 1, fixed = alongX ? A[1] : A[0], a0 = Math.min(A[ax], B[ax]), a1 = Math.max(A[ax], B[ax]), k = (B[ax] - A[ax]) / (w.a1 - w.a0), conv = (t) => A[ax] + (t - w.a0) * k;
    const holes = w.gaps.map((g) => ({ a: conv(g.c) - g.w / 2, b: conv(g.c) + g.w / 2, y0: 0, y1: (g.h || (w.kind === 'inner' ? 2.6 : DOOR_H)) - FLOOR_Y, door: true, closed: g.closed, roller: g.roller }));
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
export function doorsInside(r, FS, police) { for (const f of FS) for (const h of f.holes) if (h.closed && !h.roller) r.at((h.a + h.b) / 2, 0, f.plane + f.n * 0.05, PI, () => baseDoorLeaf(r, h.b - h.a, h.y1, police)); }
// skrzydła drzwi bazy (ten sam wzór z obu stron)
export function baseDoorLeaf(r, W, H, police) {
  const c = police ? 0x27436e : 0x4a3226, m = police ? STEEL : 0x8a7a66;
  for (const s of [-1, 1]) { r.box(W / 2 - 0.03, H - 0.03, 0.08, c, s * W / 4, 0.01, 0, 'gloss'); if (police) { r.box(W / 2 - 0.42, H * 0.42, 0.03, 0xbfe0f2, s * W / 4, H * 0.5, 0.035, 'gloss'); r.box(W / 2 - 0.3, 0.3, 0.02, STEEL, s * W / 4, 0.12, 0.045, 'metal'); } else { for (let k = 0; k < 4; k++) r.box(W / 2 - 0.12, 0.1, 0.03, 0x33373d, s * W / 4, 0.25 + k * (H - 0.6) / 3, 0.045, 'metal'); for (let k = 0; k < 4; k++) for (const q of [-1, 1]) r.ball(0.025, m, s * W / 4 + q * (W / 4 - 0.18), 0.3 + k * (H - 0.6) / 3, 0.065, 'metal'); } r.cyl(0.022, 0.022, police ? 0.9 : 0.4, m, s * 0.13, 0.75, 0.11, 'metal', null, 10); }
  r.box(0.02, H - 0.03, 0.09, 0x0d0f12, 0, 0.01, 0); r.box(0.16, 0.26, 0.05, BLACK, W / 2 + 0.28, 1.15, 0.0, 'gloss'); r.box(0.1, 0.05, 0.01, 0x4ade80, W / 2 + 0.28, 1.33, 0.03, 'glow');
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
  const r = new Room({ hw: F.W / 2 - WALL_T - 0.01, hd: F.D / 2 - WALL_T - 0.01, H: b.enter.ceil - FLOOR_Y - 0.05, amb: T ? T.amb : BASE_THEMES[theme] ? BASE_THEMES[theme] : theme === 'truckGarage' ? [0.44, 0.45, 0.47] : [0.78, 0.7, 0.63], seed: b.id });
  if (BASE_THEMES[theme]) buildBaseRoom(r, b, F, map); else if (theme === 'truckGarage') buildTruckGarage(r, b, F); else buildShop(r, b, F, T || THEMES.grocery, theme);
  const g = r.finish(); g.userData.cctv = r.cctv; g.position.set(b.x, b.y0 + FLOOR_Y, b.z); g.rotation.y = F.yaw; g.updateMatrixWorld(true);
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
      const d = this.distance(e, x, z), low = y != null && !e.b.storey && y < e.b.y0 - 2; // w piwnicy Rotexu sklepu nad głową nie widać
      if (e.group) e.group.visible = d < SHOW_R && !low; else if (d < bd) { bd = d; best = e; }
    }
    if (best) this.build(best);
  }
  build(e) {
    const { group, F, staff } = buildInterior(e.b, this.g.map); e.group = group; this.g.scene.add(group);
    if (e.b.storey === 0) baseExtras(this.g, e.b, F, group);
    if (!staff) return;
    const c = e.b.furn.find((f) => f.kind === 'counter'); if (!c) return;
    const f = F.rect(c), dz = e.b.enter.theme === 'rotex' ? 0.95 : -0.95, s = Math.sin(F.yaw), k = Math.cos(F.yaw), lx = f.x - 0.4, lz = f.z + dz;
    const npc = { x: e.b.x + lx * k + lz * s, z: e.b.z - lx * s + lz * k, yaw: F.yaw + (dz > 0 ? Math.PI : 0) };
    const o = buildCharacter('civ', { seed: 900 + e.b.id, spec: staff.staff, look: staff.look }); setCharacterWeapon(o, null); o.add(blobShadow(0.9, 0.9));
    o.position.set(npc.x, e.b.y0 + FLOOR_Y, npc.z); o.rotation.y = npc.yaw; this.g.scene.add(o); this.g.baseNpcs.push({ obj: o, b: { team: 'civ', npc } });
  }
}
