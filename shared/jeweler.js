// v20: napad na jubilera w Wieży Wschodniej (Jasło) – wspólna geometria (serwer, klient, fizyka, testy).
//
// Wieżowiec ma hol na parterze i 4 piętra jubilera (FH m każde), wyżej jest już tylko dach z lądowiskiem:
//   parter – hol z recepcją, schody na 1. piętro,
//   1. i 2. piętro – salon: po 12 szklanych gablot (v42; w kodzie dalej „crates”): łom 3× = szyba rozbita, [E] zbiera
//                    biżuterię do ekwipunku, a kasę ($1000 z gabloty) daje dopiero lombard,
//   3. i 4. piętro – tor przeszkód z NIERUCHOMYMI laserami (v23: niskie – przeskocz, wysokie – kucnij,
//                    ściany na pół korytarza – obejdź), na końcu 4. piętra winda na dach,
//   dach – jednorazowa lotnia dla złodzieja: jedyna bezpieczna droga ucieczki z wieżowca.
// Piętra przechodzi się schodami [E] (przejście na sąsiednie piętro). Fizyka jest „2,5D”: wysokość podłogi
// w obrysie wieżowca wynika z wysokości gracza (heightAt z podpowiedzią y – patrz deck.levels w map.js).
//
// Układ lokalny: u = x − środek wieży, v = z − środek wieży (v rośnie na południe, tam są drzwi).

export const FH = 5.5;            // wysokość piętra (m)
export const FLOORS = 5;          // parter + 4 piętra
export const CRATE_FLOORS = [1, 2];
export const LASER_FLOORS = [3, 4];
export const IN = 16.65;          // wewnętrzna krawędź ścian zewnętrznych (bok wieży 34 m, ściana 0,35 m)
export const SPOT_R = 2.2;        // [E] przy schodach / windzie
export const CRATE_REACH = 1.9;   // łomem / ręką sięga się do gabloty z tej odległości (od jej krawędzi)
export const CASE_L = 2.6, CASE_D = 0.9, CRATE_H = 1.15; // gablota: długość (wzdłuż x), głębokość, wysokość
export const LASER_R = 0.3;       // promień „ciała” gracza przy sprawdzaniu laserów (trochę wyrozumiale)
export const BODY_H = 1.8, CROUCH_H = 1.1;

const NW = [-13.5, -13.5], NE = [13.5, -13.5], SE = [13.5, 13.5], SW = [-13.5, 13.5];
// Schody: na piętrze k „up” prowadzi na k+1, a na piętrze k+1 to samo miejsce to „down”.
export const STAIRS = [NW, NE, SE, NE]; // STAIRS[k] = schody z piętra k na k+1
export const LIFT = SW;                  // winda: 4. piętro ↔ dach

// qty – ile sztuk leży w jednej gablocie; sztuka jest warta jewelerCrateValue / qty (patrz jewelPrice).
export const CRATE_KINDS = [
  { id: 'diamonds', name: 'diamenty', item: 'Diament', color: 0x93c5fd, qty: 4 },
  { id: 'gold', name: 'sztabki złota', item: 'Sztabka złota', color: 0xfacc15, qty: 5 },
  { id: 'watches', name: 'zegarki', item: 'Złoty zegarek', color: 0xe5e7eb, qty: 4 },
  { id: 'rings', name: 'pierścionki', item: 'Pierścionek', color: 0xf472b6, qty: 8 },
  { id: 'pearls', name: 'perły', item: 'Sznur pereł', color: 0xfefce8, qty: 8 },
  { id: 'necklaces', name: 'naszyjniki', item: 'Naszyjnik', color: 0xfb923c, qty: 5 },
];
export const KIND_BY_ID = Object.fromEntries(CRATE_KINDS.map((k) => [k.id, k]));
export function jewelPrice(id, crateValue) { const k = KIND_BY_ID[id]; return k ? Math.round(crateValue / k.qty) : 0; }
// Odległość od krawędzi gabloty (0 = w jej obrysie).
export function caseDist(c, x, z) { return Math.hypot(Math.max(0, Math.abs(x - c.x) - CASE_L / 2), Math.max(0, Math.abs(z - c.z) - CASE_D / 2)); }
// Najbliższa gablota w zasięgu na danym piętrze (albo null).
export function crateNear(J, f, x, z, r = CRATE_REACH) {
  let best = null, bd = r;
  for (const c of J.crates) { if (c.f !== f) continue; const d = caseDist(c, x, z); if (d <= bd) { bd = d; best = c; } }
  return best;
}

// ściany działowe toru przeszkód: [piętro, oś stała ('v' = ściana wzdłuż x), położenie, od, do]
const WALL_T = 0.3;
const DIVIDERS = [
  [3, 'v', 8.5, -12.65, IN], [3, 'v', 0, -IN, 12.65], [3, 'v', -8.5, -12.65, IN],
  [4, 'u', 5.7, -IN, 12.65], [4, 'u', -5.7, -12.65, IN],
];
// v22: CAŁKIEM NOWY tor laserowy. Pasy ruchu: 3. piętro – 4 pasy wzdłuż x (zakres v), 4. piętro – 3 pasy wzdłuż z (zakres u).
// Każdy pas ma punkt startu (checkpoint): po trafieniu laserem wracasz na początek PASA, nie całego piętra.
const F3 = { L1: [8.65, IN], L2: [0.15, 8.35], L3: [-8.35, -0.15], L4: [-IN, -8.65] };
const F4 = { R: [5.85, IN], M: [-5.55, 5.55], L: [-IN, -5.85] };
// pas: f, ax (oś, wzdłuż której idzie pas: 'u' = wzdłuż x, 'v' = wzdłuż z), span (szerokość), start [u, v]
const LANES = [
  { f: 3, ax: 'u', span: F3.L1, start: [11.6, 11.6] },  // płd.: ze schodów na zachód
  { f: 3, ax: 'u', span: F3.L2, start: [-14.4, 4.25] }, // na wschód
  { f: 3, ax: 'u', span: F3.L3, start: [14.4, -4.25] }, // na zachód
  { f: 3, ax: 'u', span: F3.L4, start: [-14.4, -12.6] }, // na wschód, do schodów w płn.-wsch. rogu
  { f: 4, ax: 'v', span: F4.R, start: [11.6, -11.6] },  // ze schodów na południe
  { f: 4, ax: 'v', span: F4.M, start: [0, 14.4] },      // na północ
  { f: 4, ax: 'v', span: F4.L, start: [-11.25, -14.4] }, // na południe, do windy
];
// Rodzaje laserów – v23: WSZYSTKIE NIERUCHOME (Patryk: „usuń ruchome lasery, zamień je na statyczne”).
// Każdy jest rozpięty w poprzek pasa, at = położenie wzdłuż pasa:
//   low  – niska wiązka: przeskocz [Spacja]
//   high – wysoka wiązka: przejdź pod nią na kucaka [C]
//   wall – ściana laserów od podłogi do sufitu na pół pasa (side 0 = strona span[0], 1 = span[1]): obejdź wolną stroną
const LO = (lane, at) => ({ lane, t: 'low', at }), HI = (lane, at) => ({ lane, t: 'high', at }), WA = (lane, at, side) => ({ lane, t: 'wall', at, side });
const LASERS = [
  // ===== 3. piętro =====
  // pas 1 (na zachód) – nauka: skok, kucanie, obejście ściany
  LO(0, 9), HI(0, 6), WA(0, 3, 0), LO(0, 0), HI(0, -3), WA(0, -6, 1), LO(0, -9), HI(0, -11.5),
  // pas 2 (na wschód) – slalom między ścianami
  WA(1, -10, 0), WA(1, -7, 1), LO(1, -4), HI(1, -1), WA(1, 2, 0), LO(1, 5), HI(1, 8), WA(1, 11, 1),
  // pas 3 (na zachód)
  HI(2, 10), LO(2, 7.5), WA(2, 4.5, 1), WA(2, 1.5, 0), HI(2, -1.5), LO(2, -4), WA(2, -7, 1), LO(2, -9.5), HI(2, -11.7),
  // pas 4 (na wschód) – finał piętra
  LO(3, -11), HI(3, -8.5), WA(3, -5.5, 0), WA(3, -2.5, 1), LO(3, 0), HI(3, 2.5), LO(3, 5), WA(3, 8, 0), HI(3, 11),
  // ===== 4. piętro =====
  // pas R (na południe)
  WA(4, -9, 0), LO(4, -6.5), HI(4, -4), WA(4, -1, 1), LO(4, 1.5), HI(4, 4), WA(4, 7, 0), LO(4, 10),
  // pas M (na północ)
  WA(5, 10, 1), WA(5, 7, 0), HI(5, 4), LO(5, 1.5), WA(5, -1.5, 1), HI(5, -4), LO(5, -6.5), WA(5, -9.5, 0), HI(5, -11.5),
  // pas L (na południe, do windy) – ostatnia prosta
  HI(6, -10), LO(6, -7.5), WA(6, -4.5, 0), WA(6, -1.5, 1), LO(6, 1.5), HI(6, 4), LO(6, 6.5), WA(6, 9.5, 0),
].map((l) => ({ f: l.lane < 4 ? 3 : 4, ...l }));
// wysokość wiązki nad podłogą: niskie – przeskocz, wysokie – kucnij, ściany – od podłogi do sufitu
export const LASER_Y = { low: [0.25, 0.45], high: [1.2, 1.35], wall: [0, FH] };
export const WALL_COVER = 0.5;   // ściana laserów zasłania połowę pasa
export const MOVING = new Set(); // v23: nie ma już ruchomych laserów

// Układ jubilera dla danej wieży (z map.towers). Zwraca obiekt zapisywany w map.jeweler.
export function buildJewelerLayout(tower) {
  const cx = tower.x, cz = tower.z, y0 = tower.y0;
  const W = (u, v) => ({ x: cx + u, z: cz + v });
  const levels = Array.from({ length: FLOORS }, (_, k) => y0 + k * FH);
  const crates = [];
  for (const f of CRATE_FLOORS) {
    let k = 0;
    for (const v of [-6, 0, 6]) for (const u of [-9, -3, 3, 9]) {
      const kind = CRATE_KINDS[(crates.length + f) % CRATE_KINDS.length];
      crates.push({ i: crates.length, f, ...W(u, v), y: levels[f], kind: kind.id, name: kind.name, color: kind.color, n: ++k });
    }
  }
  const stairs = STAIRS.map(([u, v], k) => ({ from: k, to: k + 1, ...W(u, v) }));
  const lift = { ...W(...LIFT), f: 4, roofY: tower.y };
  const walls = DIVIDERS.map(([f, ax, at, a0, a1]) => (ax === 'v'
    ? { f, minX: cx + a0, maxX: cx + a1, minZ: cz + at - WALL_T / 2, maxZ: cz + at + WALL_T / 2 }
    : { f, minX: cx + at - WALL_T / 2, maxX: cx + at + WALL_T / 2, minZ: cz + a0, maxZ: cz + a1 }));
  const lanes = LANES.map((L, i) => ({ i, ...L, start: W(...L.start) }));
  const lasers = LASERS.map((l, i) => ({ i, ...l, ax: LANES[l.lane].ax, span: LANES[l.lane].span }));
  return {
    name: 'Jubiler „Diament”', tower: tower.i, towerName: tower.name,
    x: cx, z: cz, y0, roofY: tower.y, s: tower.s, half: tower.s / 2, levels, fh: FH,
    door: { x: cx, z: cz + tower.s / 2 + 1.5 },
    crates, stairs, lift, walls, lasers, lanes,
    start: { 3: { ...W(...STAIRS[2]) }, 4: { ...W(...STAIRS[3]) } }, // wejście na piętro (schody)
  };
}

// Piętro, na którym jest punkt (albo -1 poza wieżą / na dachu).
export function floorAt(J, x, z, y) {
  if (!J || Math.abs(x - J.x) > J.half || Math.abs(z - J.z) > J.half || y == null || y > J.roofY - 1.5) return -1;
  return Math.max(0, Math.min(FLOORS - 1, Math.round((y - J.y0) / FH)));
}

// Fala trójkątna 0→1→0 o okresie p (zostawiona dla zgodności; lasery już nie jeżdżą).
export function tri(t, p, ph = 0) { const x = (((t / p + ph) % 1) + 1) % 1; return x < 0.5 ? x * 2 : 2 - x * 2; }

// Odcinki wiązek (świat, z zakresem wysokości nad podłogą). t zostaje w podpisie dla zgodności – lasery stoją.
export function laserSegments(J, f, t) {
  const out = [];
  for (const l of J.lasers) if (l.f === f) out.push(...laserSegs(J, l, t));
  return out;
}
export function laserSegs(J, l) {
  const [ya, yb] = LASER_Y[l.t];
  const s0 = l.span[0], s1 = l.span[1], len = (s1 - s0) * WALL_COVER;
  const seg = (at, a, b) => (l.ax === 'u'
    ? { l, ax: J.x + at, az: J.z + a, bx: J.x + at, bz: J.z + b, ya, yb }
    : { l, ax: J.x + a, az: J.z + at, bx: J.x + b, bz: J.z + at, ya, yb });
  if (l.t === 'low' || l.t === 'high') return [seg(l.at, s0, s1)];
  if (l.t === 'wall') return [l.side ? seg(l.at, s1 - len, s1) : seg(l.at, s0, s0 + len)];
  return [];
}
// Zgodność wstecz: pierwszy odcinek lasera.
export function laserSeg(J, l, t) { return laserSegs(J, l, t)[0] || null; }

function segDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz || 1;
  const k = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2));
  return Math.hypot(px - ax - vx * k, pz - az - vz * k);
}

// Czy postać (pozycja, wysokość skoku jh, kucanie) dotyka którejś wiązki? Zwraca laser albo null.
export function laserHit(J, f, t, x, z, jh = 0, crouch = false) {
  const lo = jh || 0, hi = lo + (crouch ? CROUCH_H : BODY_H);
  for (const s of laserSegments(J, f, t)) {
    if (hi < s.ya || lo > s.yb) continue;
    if (segDist(x, z, s.ax, s.az, s.bx, s.bz) < LASER_R) return s.l;
  }
  return null;
}

// Pas toru laserowego, w którym stoi gracz (checkpoint po trafieniu). null poza torem.
export function laneAt(J, f, x, z) {
  const u = x - J.x, v = z - J.z;
  for (const L of J.lanes) {
    if (L.f !== f) continue;
    const c = L.ax === 'u' ? v : u; // współrzędna w poprzek pasa
    if (c >= L.span[0] - 0.2 && c <= L.span[1] + 0.2) return L;
  }
  return null;
}

// Najbliższe miejsce [E] na danym piętrze: schody w górę / w dół, winda.
export function spotNear(J, f, x, z, r = SPOT_R) {
  const near = (q) => Math.hypot(x - q.x, z - q.z) <= r;
  if (f >= 0 && f < FLOORS - 1 && near(J.stairs[f])) return { kind: 'up', to: f + 1, at: J.stairs[f] };
  if (f >= 1 && near(J.stairs[f - 1])) return { kind: 'down', to: f - 1, at: J.stairs[f - 1] };
  if (f === 4 && near(J.lift)) return { kind: 'liftUp', at: J.lift };
  return null;
}
// Na dachu przy windzie?
export function nearRoofLift(J, x, z, y, r = SPOT_R) { return Math.abs(y - J.roofY) < 1.5 && Math.hypot(x - J.lift.x, z - J.lift.z) <= r + 0.6; }

// Miejsce wyjścia ze schodów na piętrze docelowym (kawałek w stronę środka, żeby nie stać od razu w strefie [E]).
export function arrivalPoint(J, at) {
  const dx = J.x - at.x, dz = J.z - at.z, l = Math.hypot(dx, dz) || 1;
  return { x: at.x + (dx / l) * 2.6, z: at.z + (dz / l) * 2.6 };
}
