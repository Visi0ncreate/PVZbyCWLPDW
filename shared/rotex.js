// v29: misja „Dostawa z Rotexu” (zamiast napadu na Rotex) – wspólna geometria i logika (serwer, klient, fizyka, testy).
//
//   1. Kierownik zmiany T. Fnęg stoi za sklepem, przy windzie towarowej. [E] – zlecenie: „przypadkiem” zostawia
//      otwarte drzwi do piwnicy (schody na zapleczu sklepu) i uruchamia windę towarową.
//   2. W piwnicy stoi 10 palet towaru, w każdym zleceniu rozrzuconych inaczej (palletSpots, v37). [E] przy palecie – bierzesz wózek paletowy (chodzisz wolniej, bez broni,
//      bez skoku i kucania). Winda towarowa [E] wywozi z paletą na rampę za sklepem, gdzie stoi dostawczak:
//      [E] przy tylnych drzwiach – paleta ląduje w aucie. Po schodach z paletą się nie da.
//   3. Po sklepie i piwnicy chodzi ochroniarz z latarką. Jeśli cię zobaczy (stożek światła, bez zasłony), włącza
//      alarm i policja od razu dostaje zgłoszenie. Bez alarmu policja dowiaduje się dopiero po ostatniej palecie.
//   4. Dostawczakiem trzeba przejechać przez Święcany i dowieźć towar do Simona kicked w Gamracie.
//      Im więcej szkód na aucie, tym mniej kasy. v37: na miejscu złodzieje rozpakowują palety, a wokół auta jest kółko,
//      które policja może przejąć (server/systems/rotex.js).
//
// Układ lokalny budynku Rotexu: u = x − środek (na wschód), v = z − środek (na południe, w głąb od frontu).
// Front sklepu patrzy na północ (face [0, −1]) – tak jest w island.js; inny kierunek = błąd przy budowie mapy.
import { dist } from './geom.js';

export const CELLAR_DEPTH = 4.0;  // podłoga piwnicy tyle metrów pod podłogą sklepu
export const CELLAR_H = 3.6;      // wysokość piwnicy (do stropu)
export const SPOT_R = 1.9;        // [E] przy schodach / windzie / palecie
export const NPC_R = 3.2;         // rozmowa z T. Fnęgiem
export const REAR_OFF = 3.6;      // punkt za tylnymi drzwiami dostawczaka (od środka auta)
export const REAR_R = 2.6;        // jak blisko tylnych drzwi trzeba podjechać wózkiem
export const PALLET_SPEED = 2.9;  // m/s – chodzenie z wózkiem paletowym
export const PALLETS = 10;
// Towar na paletach – bez napisów (Patryk: „nie podpisuj ich”), rozpoznaje się go tylko po wyglądzie.
export const PALLET_LOOKS = ['flour', 'crystal', 'tobacco', 'leaves', 'flour', 'tobacco', 'crystal', 'leaves', 'flour', 'tobacco'];
// ochroniarz
export const GUARD_SPEED = 1.8;   // m/s (v42: było 1,45)
export const STAIRS_SEC = 2.4;    // przejście schodami między sklepem a piwnicą
export const EYE_H = 1.55;
export const VIEW_RANGE = 11;     // zasięg latarki (m) – na stojąco
export const VIEW_RANGE_CROUCH = 6; // na kucaka widzi cię z bliska
export const VIEW_HALF = (38 * Math.PI) / 180; // połowa kąta stożka światła
export const HEAR_R = 1.7;        // tak blisko zauważy cię nawet za plecami

// Rozkład sklepu (posadzka y = b.y0): lada kasy, dwa regały-wyspy, zaplecze w płd.-wsch. rogu
// (ścianka działowa z drzwiami), w zapleczu schody do piwnicy.
const STORE_FURN = [
  { u0: 5.5, u1: 9.5, v0: -4.65, v1: -3.75, h: 1.05, kind: 'counter', color: 0x9ca3af },
  { u0: -8, u1: 2, v0: -2.05, v1: -1.15, h: 1.9, kind: 'shelf', color: 0xd1d5db },
  { u0: -8, u1: 2, v0: 1.15, v1: 2.05, h: 1.9, kind: 'shelf', color: 0xd1d5db },
  { u0: -11.4, u1: -10.5, v0: -5, v1: 5, h: 1.9, kind: 'shelf', color: 0xe5e7eb },
];
const BACKROOM = { u: 3.5, v: 3.6, door: 6.5, doorW: 1.8 }; // ścianki: v = 3.6 (u 3.5…11.8, drzwi przy u 6.5) i u = 3.5 (v 3.6…6.8)
// Piwnica (podłoga y = b.y0 − CELLAR_DEPTH)
// v37: 2× większa powierzchnia (32,4 × 18 m zamiast 22,8 × 12,8) – sięga na zachód i północ poza obrys sklepu.
const CELLAR = { u0: -21, u1: 11.4, v0: -11.6, v1: 6.4 };
const CELLAR_SOLID = [
  { u0: -8.5, u1: 3, v0: -0.5, v1: 0.5, h: 2.6, kind: 'rack' },         // długi regał przez środek
  { u0: 8.4, u1: 11.4, v0: 4.2, v1: 6.4, h: CELLAR_H, kind: 'stairs' }, // schody (w górę do zaplecza)
  { u0: 9.9, u1: 11.4, v0: -1.3, v1: 1.3, h: CELLAR_H, kind: 'lift' },  // szyb windy towarowej
  { u0: -13.5, u1: -12.5, v0: -8, v1: -1, h: 2.6, kind: 'rack' },       // regał wzdłuż zachodniej części
  { u0: -3, u1: 5, v0: -6.8, v1: -5.8, h: 2.6, kind: 'rack' },          // regał w północnej części
  { u0: -18.4, u1: -12.4, v0: 2.2, v1: 3.2, h: 2.6, kind: 'rack' },     // regał w płd.-zach. rogu
  { u0: 3.4, u1: 5.6, v0: -11.6, v1: -10.4, h: 1.6, kind: 'crates' },   // skrzynki (zasłony)
  { u0: -9.4, u1: -7.2, v0: -8.2, v1: -7, h: 1.6, kind: 'crates' },
  { u0: 8.6, u1: 10.8, v0: -7.6, v1: -6.4, h: 1.6, kind: 'crates' },
  { u0: -21, u1: -18.8, v0: -8, v1: -6.8, h: 1.6, kind: 'crates' },
  { u0: 0.4, u1: 2.6, v0: 5.2, v1: 6.4, h: 1.6, kind: 'crates' },
];
// ozdoby przy ścianach (beczki, puste palety, szafka z narzędziami) – bez kolizji, ale paleta tam nie stanie
const CELLAR_DECOR = [
  { u0: -0.3, u1: 1.8, v0: -11.6, v1: -10.8 }, { u0: -5.4, u1: -4.2, v0: 5.2, v1: 6.4 }, { u0: -21, u1: -20.3, v0: -4, v1: -1.2 },
];
// Trasa ochroniarza (cały czas w piwnicy): l = 1 piwnica; w = postój (s) z rozglądaniem się latarką.
const GUARD_ROUTE = [
  { u: 9.6, v: 3.2, l: 1, w: 1.2 },   // piwnica, u stóp schodów
  { u: 6.6, v: 2.3, l: 1, w: 0 },
  { u: -10.3, v: 2.3, l: 1, w: 1.2 },
  { u: -10.3, v: 4.9, l: 1, w: 0 },
  { u: -19.6, v: 4.9, l: 1, w: 1.4 },  // płd.-zach. róg
  { u: -19.6, v: 0.4, l: 1, w: 0 },
  { u: -16.4, v: 0.4, l: 1, w: 0 },
  { u: -16.4, v: -9.7, l: 1, w: 1.4 }, // płn.-zach. róg
  { u: 7, v: -9.7, l: 1, w: 1.4 },     // płn.-wsch. róg
  { u: 7, v: -3.2, l: 1, w: 0 },
  { u: -10.3, v: -3.2, l: 1, w: 1.4 }, // środek, między regałami
  { u: 6.9, v: -2.5, l: 1, w: 1 },
  { u: 8.0, v: 0, l: 1, w: 1.4 },     // przy windzie
];

// v37: miejsca palet w piwnicy – losowe, ale zawsze takie same dla tego samego ziarna (serwer losuje je na każde
// zlecenie i wysyła klientom tylko ziarno). Nigdy w regale, przy schodach i windzie, na trasie ochroniarza ani
// jedna przy drugiej.
export function palletSpots(R, seed) {
  let s = (seed >>> 0) || 1;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const C = R.cellar, out = [], G = R.guard.pts;
  const segD = (x, z, a, b) => { const vx = b.x - a.x, vz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz || 1))); return dist(x, z, a.x + vx * t, a.z + vz * t); };
  for (let n = 0; out.length < PALLETS; n++) {
    const gap = Math.max(1.7, 3.4 - n / 400); // gdy ciasno, palety mogą stać trochę bliżej siebie
    const x = C.minX + 1.1 + rnd() * (C.maxX - C.minX - 2.2), z = C.minZ + 1.1 + rnd() * (C.maxZ - C.minZ - 2.2), yaw = rnd() * Math.PI * 2;
    if ([...R.solid, ...R.decor].some((c) => x > c.minX - 0.95 && x < c.maxX + 0.95 && z > c.minZ - 0.95 && z < c.maxZ + 0.95)) continue;
    if (dist(x, z, R.stairsBottom.x, R.stairsBottom.z) < 2.6 || dist(x, z, R.liftBottom.x, R.liftBottom.z) < 2.6) continue;
    if (G.some((a, i) => segD(x, z, a, G[(i + 1) % G.length]) < 1.1)) continue;
    if (out.some((q) => dist(q.x, q.z, x, z) < gap)) continue;
    out.push({ x, y: R.cy, z, yaw, look: PALLET_LOOKS[out.length % PALLET_LOOKS.length] });
  }
  return out;
}

// Buduje układ misji z budynku Rotexu (b – z map.buildings). Wszystko w układzie świata.
export function buildRotexLayout(b) {
  if (!b.facing || b.facing[0] !== 0 || b.facing[1] !== -1) throw new Error('Cichy Sklep: front sklepu musi patrzeć na północ');
  const y = b.y0, cy = b.y0 - CELLAR_DEPTH;
  const at = (u, v) => ({ x: b.x + u, z: b.z + v });
  const rect = (r, y0) => ({ minX: b.x + r.u0, maxX: b.x + r.u1, minZ: b.z + r.v0, maxZ: b.z + r.v1, y0, h: r.h, kind: r.kind, color: r.color });
  const lvlY = (l) => (l ? cy : y);
  const R = {
    name: 'Dostawa z Cichego Sklepu',
    b: { x: b.x, z: b.z, w: b.w, d: b.d, y0: y, h: b.h, id: b.id },
    y, cy, top: y,
    cellar: { minX: b.x + CELLAR.u0, maxX: b.x + CELLAR.u1, minZ: b.z + CELLAR.v0, maxZ: b.z + CELLAR.v1, y: cy, ceil: cy + CELLAR_H },
    storeFurn: STORE_FURN.map((r) => rect(r, y)),
    backroom: { u: b.x + BACKROOM.u, v: b.z + BACKROOM.v, door: b.x + BACKROOM.door, doorW: BACKROOM.doorW },
    solid: CELLAR_SOLID.map((r) => rect(r, cy)),
    decor: CELLAR_DECOR.map((r) => rect(r, cy)),
    stairsTop: { ...at(9.6, 5.2), y },        // [E] w zapleczu
    stairsBottom: { ...at(9.6, 3.2), y: cy },  // [E] w piwnicy
    liftBottom: { ...at(8.6, 0), y: cy },      // [E] w piwnicy, przed szybem
    liftTop: { ...at(13.9, 3.0), y },          // [E] na rampie za sklepem (na zewnątrz, wschodnia ściana)
    lift: { ...at(12.5, 3.0), w: 1.4, d: 2.6, h: 3.4 }, // budka windy przy ścianie (na zewnątrz)
    van: { ...at(17.2, -1.4), yaw: Math.PI },  // dostawczak przodem na północ (do drogi), tyłem do rampy
    fneg: { ...at(14.6, 8.0), y, yaw: Math.PI }, // kierownik zmiany za windą (v42: 2 m dalej, żeby nie zasłaniał jej [E]), patrzy na rampę
  };
  // trasa ochroniarza (czasy odcinków)
  const pts = GUARD_ROUTE.map((q) => ({ ...at(q.u, q.v), y: lvlY(q.l), l: q.l, w: q.w }));
  const legs = [];
  let T = 0, yaw = Math.PI / 2;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], c = pts[(i + 1) % pts.length];
    if (a.w > 0) { legs.push({ k: 'wait', t0: T, dur: a.w, a, yaw }); T += a.w; }
    if (a.l !== c.l) { legs.push({ k: 'stairs', t0: T, dur: STAIRS_SEC, a, c, yaw }); T += STAIRS_SEC; continue; }
    const d = dist(a.x, a.z, c.x, c.z);
    if (d < 0.01) continue;
    yaw = Math.atan2(c.x - a.x, c.z - a.z);
    legs.push({ k: 'walk', t0: T, dur: d / GUARD_SPEED, a, c, yaw });
    T += d / GUARD_SPEED;
  }
  R.guard = { pts, legs, period: T };
  return R;
}

// Pozycja ochroniarza w chwili t (s od startu rundy): { x, y, z, yaw, l, hidden, moving }
export function guardPose(R, t) {
  const G = R.guard, tt = ((t % G.period) + G.period) % G.period;
  let lo = 0, hi = G.legs.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (G.legs[m].t0 <= tt) lo = m; else hi = m - 1; }
  const L = G.legs[lo], k = Math.min(1, (tt - L.t0) / L.dur);
  if (L.k === 'walk') return { x: L.a.x + (L.c.x - L.a.x) * k, y: L.a.y, z: L.a.z + (L.c.z - L.a.z) * k, yaw: L.yaw, l: L.a.l, moving: true };
  if (L.k === 'wait') return { x: L.a.x, y: L.a.y, z: L.a.z, yaw: L.yaw + Math.sin(k * Math.PI * 2) * 0.9, l: L.a.l, moving: false };
  // schody: znika na zapleczu / u stóp schodów i pojawia się na drugim poziomie
  const p = k < 0.5 ? L.a : L.c;
  return { x: p.x, y: p.y, z: p.z, yaw: L.yaw, l: p.l, moving: false, hidden: true };
}

// Czy punkt (stojący gracz) jest w piwnicy / w sklepie
export function inCellar(R, x, z, y) {
  const c = R.cellar;
  return x >= c.minX - 0.5 && x <= c.maxX + 0.5 && z >= c.minZ - 0.5 && z <= c.maxZ + 0.5 && y < R.y - 1.5;
}
// v68: ile metrów kamera może się odsunąć od punktu (x, y, z) w kierunku (dx, dy, dz), nie wychodząc z piwnicy ani nie
// wchodząc w regały, schody i windę. Działa także wtedy, gdy punkt jest tuż przy ścianie (zwykłe ramię kamery wtedy przez nią przelatuje).
export const CAM_GAP = 0.22;
export function cellarRay(R, x, y, z, dx, dy, dz, len) {
  const C = R.cellar, o = [x, y, z], d = [dx, dy, dz];
  let best = len;
  const lo = [C.minX + CAM_GAP, C.y + CAM_GAP, C.minZ + CAM_GAP], hi = [C.maxX - CAM_GAP, C.ceil - 0.34, C.maxZ - CAM_GAP]; // 0,34: belki pod stropem
  for (let k = 0; k < 3; k++) if (Math.abs(d[k]) > 1e-6) best = Math.min(best, Math.max(0, ((d[k] > 0 ? hi[k] : lo[k]) - o[k]) / d[k]));
  for (const c of R.solid) {
    const mn = [c.minX - CAM_GAP, c.y0, c.minZ - CAM_GAP], mx = [c.maxX + CAM_GAP, c.y0 + c.h + 0.1, c.maxZ + CAM_GAP];
    let t0 = 0, t1 = best, ok = true;
    for (let k = 0; k < 3 && ok; k++) {
      if (Math.abs(d[k]) < 1e-6) { ok = o[k] > mn[k] && o[k] < mx[k]; continue; }
      let a = (mn[k] - o[k]) / d[k], b = (mx[k] - o[k]) / d[k]; if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b); ok = t0 <= t1;
    }
    if (ok) best = Math.min(best, t0);
  }
  return best;
}
export function inStore(R, x, z, y) {
  const b = R.b;
  return Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2 && y > R.y - 1.5 && y < R.y + 3;
}

// Odcinek (ax,az)→(bx,bz) przecina prostokąt? (metoda płyt, z marginesem na końcach)
function segHitsBox(ax, az, bx, bz, c) {
  const dx = bx - ax, dz = bz - az;
  let t0 = 0.02, t1 = 0.98;
  for (const [o, d, mn, mx] of [[ax, dx, c.minX, c.maxX], [az, dz, c.minZ, c.maxZ]]) {
    if (Math.abs(d) < 1e-9) { if (o < mn || o > mx) return false; continue; }
    let a = (mn - o) / d, b = (mx - o) / d; if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return false;
  }
  return true;
}

// Czy ochroniarz (pose) widzi gracza stojącego w (x, y, z)? colliders = kolizje w pobliżu (ściany, regały, lada…).
// Zwraca odległość, gdy widzi, albo −1. Zasłania wszystko, co sięga wyżej niż głowa gracza.
export function guardSees(pose, x, y, z, crouch, colliders) {
  if (!pose || pose.hidden) return -1;
  if (Math.abs(y - pose.y) > 1.5) return -1; // inny poziom (sklep / piwnica / dwór)
  const d = dist(pose.x, pose.z, x, z);
  if (d <= HEAR_R) return d;
  if (d > (crouch ? VIEW_RANGE_CROUCH : VIEW_RANGE)) return -1;
  const fx = Math.sin(pose.yaw), fz = Math.cos(pose.yaw);
  if (((x - pose.x) * fx + (z - pose.z) * fz) / d < Math.cos(VIEW_HALF)) return -1;
  const head = y + (crouch ? 1.0 : 1.6);
  for (const c of colliders) {
    if (c.tree || c.y0 > head - 0.05 || c.y0 + c.h < head) continue; // nie zasłania głowy
    if (segHitsBox(pose.x, pose.z, x, z, c)) return -1;
  }
  return d;
}

// Tylne drzwi auta (punkt, do którego podjeżdża się wózkiem)
export function rearPoint(v, off = REAR_OFF) { return { x: v.x - Math.sin(v.yaw) * off, z: v.z - Math.cos(v.yaw) * off }; }
