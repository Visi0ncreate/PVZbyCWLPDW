// v44: misja „Skok na domek” (Kombajn z rynku w Szerzynach) – część wspólna dla serwera i klienta:
// które domki się nadają, rozkład wnętrza (ściany, meble, 30 przedmiotów, miejsca do przeszukania),
// ruch przyczepki za pick-upem i miejsca rzeczy na pace.
// Układ domku: u – w prawo, v – w stronę drzwi (stojąc tyłem do drzwi wejściowych patrzy się w −v).
import { heightAt, resolveCircle, isOnRoad } from './map.js';

export const NPC_R = 3;          // rozmowa z Kombajnem
export const DOOR_R = 1.7;       // [E] przy drzwiach domku
export const REACH = 1.55;       // zasięg brania rzeczy (m)
export const POCKET_MAX = 6;     // tyle drobiazgów naraz w kieszeniach
export const LOAD_R = 2.7;       // ładowanie: tyle od środka paki albo przyczepki
export const HAUL_SPEED = 3.3, HAUL_CROUCH = 1.75; // chód z dużą rzeczą w rękach (m/s)
export const FLOOR_Y = 0.2, CEIL = 2.65, WALL = 0.28;
const TILE_W = 4;                // szerokość segmentu elewacji (geo.js TILE.w) – od niej zależy, gdzie są drzwi

// ---------------------------------------------------------------- 30 przedmiotów = dokładnie 20 000 $
// big: niesione w rękach po jednej, reszta do kieszeni; loud: hałas przy zabieraniu; s: czas zabierania; w,h,d: wymiary
const B = (id, name, v, w, h, d, s, loud) => ({ id, name, v, big: true, w, h, d, s, loud });
const S = (id, name, v) => ({ id, name, v, big: false, w: 0.3, h: 0.2, d: 0.2, s: 1.4, loud: 3 });
const C = (v) => ({ id: 'cash', name: 'Gotówka', v, big: false, cash: true, w: 0.2, h: 0.1, d: 0.1, s: 0, loud: 0 });
export const ITEMS = [
  B('tv', 'Telewizor', 2600, 1.3, 0.78, 0.12, 3, 9), B('fridge', 'Lodówka', 1900, 0.7, 1.75, 0.66, 4.5, 15), B('washer', 'Pralka', 1200, 0.6, 0.85, 0.58, 4, 14),
  B('pc', 'Komputer', 1800, 0.6, 0.52, 0.42, 3, 8), B('stereo', 'Wieża stereo', 900, 0.5, 0.36, 0.34, 2.4, 7), B('micro', 'Mikrofalówka', 350, 0.5, 0.3, 0.38, 2, 7),
  B('coffee', 'Ekspres do kawy', 650, 0.32, 0.42, 0.36, 2, 6), B('painting', 'Obraz', 1500, 0.95, 0.7, 0.06, 2.6, 6), B('laptop', 'Laptop', 1400, 0.38, 0.04, 0.27, 1.6, 4),
  B('console', 'Konsola do gier', 700, 0.36, 0.1, 0.28, 1.6, 5), B('guitar', 'Gitara', 800, 0.4, 1.05, 0.14, 2, 9), B('vacuum', 'Odkurzacz', 400, 0.34, 0.3, 0.5, 1.8, 7),
  B('clock', 'Zegar stojący', 950, 0.5, 1.75, 0.34, 4, 13), B('bike', 'Rower', 1100, 1.6, 1.0, 0.42, 3, 10),
  S('jewels', 'Szkatułka z biżuterią', 600), S('ring', 'Złoty pierścionek', 350), S('watch', 'Zegarek', 450), S('phone', 'Telefon', 300), S('tablet', 'Tablet', 250),
  S('camera', 'Aparat', 120), S('perfume', 'Perfumy', 50), S('cutlery', 'Srebrne sztućce', 80), S('headphones', 'Słuchawki', 30), S('vase', 'Wazonik', 20),
  C(100), C(150), C(200), C(250), C(300), C(500),
];
export const TOTAL = ITEMS.reduce((s, i) => s + i.v, 0), N_ITEMS = ITEMS.length, N_OBJ = ITEMS.filter((i) => !i.cash).length;
export const ALERT_AT = Math.ceil(N_ITEMS * 3 / 4); // tyle rzeczy poza domem = ktoś dzwoni na policję (bez pobudki)
const idx = Object.fromEntries(ITEMS.map((it, i) => [it.id, i]));

// Miejsca do przeszukania: w sześciu z dziesięciu leży gotówka (gdzie – losuje serwer i nie zdradza klientom)
export const SEARCH = [['komodę', 3], ['szafę', 4], ['pod materacem', 9], ['szafkę nocną', 4], ['szufladę biurka', 3], ['regał', 3], ['szufladę w kuchni', 4], ['słoik na szafce', 3], ['szafkę pod telewizorem', 3], ['kanapę', 3]]
  .map(([name, loud]) => ({ name, loud, s: 2.2 }));

// ---------------------------------------------------------------- układ
export function frameOf(b) {
  const [fx, fz] = b.facing, yaw = Math.atan2(fx, fz), L = fz ? b.w : b.d, D = fz ? b.d : b.w;
  return { b, yaw, L, D, hw: L / 2 - WALL, hd: D / 2 - WALL, s: Math.sin(yaw), c: Math.cos(yaw) };
}
export const toWorld = (F, u, v) => ({ x: F.b.x + u * F.c + v * F.s, z: F.b.z - u * F.s + v * F.c });
export const toLocal = (F, x, z) => { const dx = x - F.b.x, dz = z - F.b.z; return { u: dx * F.c - dz * F.s, v: dx * F.s + dz * F.c }; };
// drzwi wejściowe tam, gdzie rysuje je elewacja (buildings.js)
export function doorU(F) { const n = Math.max(1, Math.round(F.L / TILE_W)), w = F.L / n; return -F.L / 2 + w * Math.max(n > 1 ? 1 : 0.5, Math.round(n / 2)); }

const cacheKey = '_kbHouses';
// Domki, do których można się włamać: wolnostojące, zwykłe, na równym terenie, z wolną drogą od drzwi do ulicy.
export function housesFor(map) {
  const root = map.root || map;
  if (root[cacheKey]) return root[cacheKey];
  const out = [];
  for (const b of root.buildings) {
    if (b.kind !== 'house' || b.enter || b.attached || Math.min(b.w, b.d) < 7.9 || Math.max(b.w, b.d) > 14 || root.targets.some((t) => t.b === b)) continue;
    const F = frameOf(b), du = doorU(F);
    let ok = du - 1.775 >= -F.hw + 1.45; // miejsce między telewizorem a kanapą
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) { const q = toWorld(F, u * F.hw, v * F.hd); if (Math.abs(heightAt(root, q.x, q.z) - b.y0) > 0.12) ok = false; }
    let road = false;
    for (let v = 0.8; v <= 9 && ok && !road; v += 0.4) {
      const q = toWorld(F, du, F.D / 2 + v);
      if (Math.abs(heightAt(root, q.x, q.z) - b.y0) > 0.5 || resolveCircle(root, q.x, q.z, 0.6).hit) ok = false;
      if (v > 5) road = isOnRoad(root, q.x, q.z);
    }
    if (ok && road) out.push(b.id);
  }
  Object.defineProperty(root, cacheKey, { value: out, enumerable: false });
  return out;
}

// Wnętrze domku b. Zwraca { F, door, rooms, walls, furn, items, search, bed, cols, … } – to samo na serwerze i u klienta.
export function buildHome(b) {
  const F = frameOf(b), { hw, hd } = F, du = doorU(F);
  const vm = -hd + Math.min(4.1, Math.max(3.35, hd * 0.94)); // ściana między przodem (salon + kuchnia) a tyłem (sypialnia, gabinet)
  const um = Math.max(-hw + 3.75, Math.min(0.35, hw - 3.4)); // ściana sypialnia | gabinet
  const T = 0.07, gap = 0.72;                                // pół grubości ściany działowej, pół otworu drzwi
  const doorsIn = [um - 0.3 - gap, um + 0.3 + gap];          // otwory: do sypialni i do gabinetu
  const furn = [], cols = [], items = new Array(N_ITEMS).fill(null), search = [];
  const y0 = b.y0;
  const col = (u0, u1, v0, v1, h, extra) => {
    const p = toWorld(F, u0, v0), q = toWorld(F, u1, v1);
    cols.push({ minX: Math.min(p.x, q.x), maxX: Math.max(p.x, q.x), minZ: Math.min(p.z, q.z), maxZ: Math.max(p.z, q.z), y0, h: Math.max(0.65, h), id: -44, ...extra });
  };
  // ściany zewnętrzne (bez dziury w drzwiach – przez drzwi przechodzi się [E]) i działowe
  const Lh = F.L / 2, Dh = F.D / 2;
  col(-Lh, -hw, -Dh, Dh, b.h, { wall: true }); col(hw, Lh, -Dh, Dh, b.h, { wall: true });
  col(-Lh, Lh, -Dh, -hd, b.h, { wall: true }); col(-Lh, Lh, hd, Dh, b.h, { wall: true });
  col(-hw, doorsIn[0] - gap, vm - T, vm + T, CEIL, { wall: true });
  col(doorsIn[0] + gap, doorsIn[1] - gap, vm - T, vm + T, CEIL, { wall: true });
  col(doorsIn[1] + gap, hw, vm - T, vm + T, CEIL, { wall: true });
  col(um - T, um + T, -hd, vm, CEIL, { wall: true });
  // mebel: środek (u, v), szerokość wzdłuż ściany L, głębokość D, obrót ry (przód mebla w +z po obrocie)
  const put = (kind, u, v, L, D, h, ry, extra = {}) => {
    const side = Math.abs(Math.sin(ry)) > 0.5, a = (side ? D : L) / 2, c = (side ? L : D) / 2;
    furn.push({ kind, u, v, L, D, h, ry, ...extra });
    if (!extra.soft) col(u - a, u + a, v - c, v + c, h, { furn: true, item: extra.item });
  };
  const item = (id, u, v, y, ry = 0) => { items[idx[id]] = { u, v, y, ry }; };
  const seek = (i, u, v, y) => { search[i] = { u, v, y }; };
  const R = Math.PI / 2;

  // --- salon (przód, po lewej) ---
  const vf = (vm + hd) / 2, tvU = -hw + 0.24;
  put('tvstand', tvU, vf, 2.1, 0.46, 0.5, R);
  item('tv', tvU, vf, 0.5, R); item('console', tvU + 0.04, vf - 0.86, 0.5, R); item('stereo', tvU, vf + 0.84, 0.5, R); seek(8, tvU + 0.2, vf + 0.32, 0.3);
  const sofaU = Math.min(-hw + 2.75, du - 1.35);
  put('sofa', sofaU, vf, 1.75, 0.85, 0.75, -R); seek(9, sofaU - 0.1, vf, 0.5);
  item('painting', -hw + 0.04, vm + 0.62, 1.35, R);
  const clU = doorsIn[1] + gap + 0.32; // zegar przy ścianie między gabinetem a lodówką
  item('clock', clU, vm + T + 0.19, 0, 0); col(clU - 0.26, clU + 0.26, vm + T, vm + T + 0.37, 1.8, { furn: true, item: idx.clock });
  const bikeU = Math.max(-hw + 1.0, du - 1.75);
  item('bike', bikeU, hd - 0.22, 0, 0); col(bikeU - 0.8, bikeU + 0.8, hd - 0.42, hd, 1, { furn: true, item: idx.bike });
  // --- kuchnia (przód, po prawej, wzdłuż prawej ściany) ---
  const kU = hw - 0.32, v0 = vm + T + 0.05;
  item('fridge', hw - 0.35, v0 + 0.36, 0, -R); col(hw - 0.68, hw, v0, v0 + 0.72, 1.75, { furn: true, item: idx.fridge });
  const cL = 1.95, cV = v0 + 0.76 + cL / 2;
  put('kitchen', kU, cV, cL, 0.62, 0.9, -R);
  item('coffee', kU + 0.04, cV - 0.7, 0.9, -R); item('micro', kU + 0.04, cV + 0.68, 0.9, -R); seek(6, kU - 0.15, cV - 0.12, 0.7); item('cutlery', kU - 0.05, cV + 0.24, 0.9, -R);
  const wV = Math.min(cV + cL / 2 + 0.34, hd - 0.32);
  item('washer', hw - 0.31, wV, 0, -R); col(hw - 0.6, hw, wV - 0.3, wV + 0.3, 0.85, { furn: true, item: idx.washer });
  const tU = Math.min((du + 0.75 + hw - 0.65) / 2, hw - 0.65 - 1.35);
  put('table', tU, hd - 0.42, 0.95, 0.75, 0.76, 0); item('vase', tU, hd - 0.3, 0.76); item('tablet', tU - 0.28, hd - 0.5, 0.76); seek(7, tU + 0.32, hd - 0.4, 0.8);
  // --- sypialnia (tył, po lewej) – tu śpi domownik ---
  const bedU = -hw + 0.76, bedV = -hd + 1.06;
  put('bed', bedU, bedV, 1.4, 2.05, 0.6, 0); seek(2, bedU + 0.45, bedV + 0.55, 0.5);
  put('night', bedU + 1.0, -hd + 0.23, 0.46, 0.42, 0.55, 0); item('watch', bedU + 0.9, -hd + 0.3, 0.55); item('ring', bedU + 1.12, -hd + 0.24, 0.55); seek(3, bedU + 1.0, -hd + 0.44, 0.35);
  put('dresser', -hw + 0.7, vm - T - 0.21, 1.25, 0.42, 0.85, Math.PI); item('jewels', -hw + 0.45, vm - T - 0.2, 0.85); item('perfume', -hw + 0.95, vm - T - 0.2, 0.85); seek(0, -hw + 0.7, vm - T - 0.42, 0.5);
  put('wardrobe', um - T - 0.27, -hd + 0.75, 1.3, 0.52, 2.05, -R); seek(1, um - T - 0.5, -hd + 0.75, 1.1);
  // --- gabinet (tył, po prawej) ---
  const dU = hw - 0.95;
  put('desk', dU, -hd + 0.34, 1.7, 0.66, 0.75, 0); item('pc', dU - 0.42, -hd + 0.3, 0.75); item('laptop', dU + 0.4, -hd + 0.36, 0.75); item('headphones', dU + 0.02, -hd + 0.46, 0.75); seek(4, dU + 0.62, -hd + 0.62, 0.5);
  const shV = Math.min(vm - T - 0.62, -hd + 2.5);
  put('shelf', hw - 0.18, shV, 1.1, 0.34, 1.9, -R); item('camera', hw - 0.2, shV + 0.3, 1.16, -R); item('phone', hw - 0.2, shV - 0.34, 0.8, -R); seek(5, hw - 0.3, shV, 1.4);
  item('guitar', um + T + 0.2, -hd + 0.42, 0, R); item('vacuum', um + T + 0.3, -hd + 1.35, 0, R);

  const y = y0, w = (o) => o && { ...o, ...toWorld(F, o.u, o.v) };
  const inside = { ...toWorld(F, du, hd - 1.1), y, yaw: F.yaw + Math.PI }, outside = { ...toWorld(F, du, Dh + 0.9), y, yaw: F.yaw };
  return {
    id: b.id, b, F, du, vm, um, T, gap, doorsIn, furn, cols, items: items.map(w), search: search.map(w), gone: new Set(),
    bed: { u: bedU, v: bedV, ...toWorld(F, bedU, -hd + 0.55) }, wake: { u: bedU + 1.15, v: bedV + 0.35, ...toWorld(F, bedU + 1.15, bedV + 0.35) },
    inside, outside, y,
    minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2,
  };
}
export const inHome = (H, x, z) => !!H && x > H.minX && x < H.maxX && z > H.minZ && z < H.maxZ;
export function roomAt(H, x, z) { const { u, v } = toLocal(H.F, x, z); return v > H.vm ? 0 : u < H.um ? 1 : 2; } // 0 salon + kuchnia, 1 sypialnia, 2 gabinet
export const canReach = (H, x, z, o, r = REACH) => Math.hypot(x - o.x, z - o.z) <= r && roomAt(H, x, z) === roomAt(H, o.x, o.z);

// ---------------------------------------------------------------- hałas (0–100, 100 = domownik się budzi)
export const NOISE = { stand: 26, sprint: 52, jump: 34, bump: 15, drop: 12, melee: 65, shot: 100, crouch: 1.2, decay: 7, outShot: 70, outR: 30 };
// bliżej łóżka wszystko słychać lepiej
export function hearing(H, x, z) { const d = Math.hypot(x - H.bed.x, z - H.bed.z); return Math.max(0.65, Math.min(1.35, 1.5 - d * 0.1)); }
// niesiona rzecz zahacza o ścianę albo mebel? (punkt przed postacią)
export function haulBump(map, H, p) {
  if (!inHome(H, p.x, p.z)) return false;
  const x = p.x + Math.sin(p.yaw) * 0.72, z = p.z + Math.cos(p.yaw) * 0.72;
  for (const c of H.cols) if (!(c.item != null && H.gone.has(c.item)) && x > c.minX - 0.16 && x < c.maxX + 0.16 && z > c.minZ - 0.16 && z < c.maxZ + 0.16) return true;
  return false;
}

// ---------------------------------------------------------------- pick-up z przyczepką
export const HITCH = 2.85, TOW = 2.6, TRAILER = { hw: 0.95, len: 2.9, floor: 0.62 }, BED = { z: -1.75, y: 1.2 };
export const MAX_BEND = 0.95; // dalej róg skrzyni oparłby się o zderzak
// tr = { x, z, yaw } – oś przyczepki. Uproszczony ruch, gdy nie liczy go klient kierowcy (jazda: shared/trailer.js)
export function stepTrailer(tr, v, map = null) {
  const hx = v.x - Math.sin(v.yaw) * HITCH, hz = v.z - Math.cos(v.yaw) * HITCH;
  let dx = hx - tr.x, dz = hz - tr.z;
  const d = Math.hypot(dx, dz);
  if (d > TOW * 3 || d < 0.05) { tr.yaw = v.yaw; } // teleport auta – ustaw prosto za nim
  else {
    let yaw = Math.atan2(dx, dz), a = wrap(yaw - v.yaw);
    if (d < TOW) a *= Math.exp(-(TOW - d) * 1.6); // hak jedzie w stronę osi = cofanie
    a = Math.max(-MAX_BEND, Math.min(MAX_BEND, a));
    tr.yaw = wrap(v.yaw + a);
  }
  tr.x = hx - Math.sin(tr.yaw) * TOW; tr.z = hz - Math.cos(tr.yaw) * TOW;
  if (map) { // oś zahacza o budynek – odsuwa się na bok
    const q = resolveCircle(map, tr.x, tr.z, 0.95);
    if (q.hit) { const a = Math.max(-MAX_BEND, Math.min(MAX_BEND, wrap(Math.atan2(hx - q.x, hz - q.z) - v.yaw))); tr.yaw = wrap(v.yaw + a); tr.x = hx - Math.sin(tr.yaw) * TOW; tr.z = hz - Math.cos(tr.yaw) * TOW; }
  }
  return tr;
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const bedPoint = (v) => ({ x: v.x + Math.sin(v.yaw) * BED.z, z: v.z + Math.cos(v.yaw) * BED.z });
export const atTruck = (p, v, tr) => { const b = bedPoint(v); return Math.min(Math.hypot(p.x - b.x, p.z - b.z), Math.hypot(p.x - tr.x, p.z - tr.z)) <= LOAD_R && Math.abs((p.y ?? v.y) - v.y) < 2; };
// Miejsce każdej rzeczy: [t, x, z, y, ry, rx]; t – 0 paka (układ auta), 1 przyczepka (układ osi). rx = LIE: rzecz leży na
// plecach, od z w stronę tyłu. v50: nic się nie przenika ani nie wystaje przez burty (pilnuje tego test v50).
const LIE = -Math.PI / 2;
export const SLOTS = {
  fridge: [0, -0.42, -1.06, 0.34, 0, LIE], washer: [0, 0.5, -1.38, 0, 0, 0], micro: [0, 0.5, -1.38, 0.86, 0, 0], pc: [0, 0.5, -1.95, 0, 0, 0], coffee: [0, 0.2, -2.39, 0, 0, 0], laptop: [0, 0.62, -2.41, 0, 0, 0],
  tv: [1, 0, 1.27, 0, 0, 0], painting: [1, 0, 1.08, 0, 0, 0], clock: [1, 0.62, 0.98, 0.17, 0, LIE], guitar: [1, 0.62, 0.8, 0.45, 0, LIE], stereo: [1, 0.0, 0.8, 0, 0, 0], console: [1, 0.0, 0.8, 0.365, 0, 0],
  vacuum: [1, 0.02, 0.22, 0, 0, 0], bike: [1, -0.66, -0.5, 0, Math.PI / 2, 0],
};
// kartony: [t, x, z, y]
export const BOX_SLOTS = [[1, 0.62, -1.1, 0], [1, 0.08, -1.1, 0], [1, 0.08, -0.52, 0]];

// ---------------------------------------------------------------- rynek w Szerzynach
// Kombajn i pick-up na placu z billboardem (map.lysy.boards), zwanym rynkiem.
export function buildMarket(map) {
  const b = map.lysy?.boards?.find((q) => q.town === 'Szerzyny'); if (!b) return null;
  const y = b.y, cx = (b.plaza.x0 + b.plaza.x1) / 2, cz = (b.plaza.z0 + b.plaza.z1) / 2;
  const stalls = [[-14.2, 3.5, Math.PI / 2, 0xdc2626], [-14.2, -3.2, Math.PI / 2, 0x16a34a], [14.2, 3.5, -Math.PI / 2, 0x2563eb]].map(([u, v, yaw, color]) => ({ x: cx + u, z: cz + v, y, yaw, color, w: 2.6, d: 1.5 }));
  for (const s of stalls) map.colliders.push({ minX: s.x - s.d / 2, maxX: s.x + s.d / 2, minZ: s.z - s.w / 2, maxZ: s.z + s.w / 2, y0: y, h: 2.4, id: -44, furn: true });
  return { x: cx, z: cz, y, plaza: b.plaza, stalls, npc: { x: cx - 4, z: cz + 12.6, y, yaw: 0 }, pickup: { x: cx + 8, z: cz + 15.2, y, yaw: Math.PI / 2 } };
}
