// v20: napad na jubilera w Wieży Wschodniej (Jasło) – wspólna geometria (serwer, klient, fizyka, testy).
//
// Wieżowiec ma hol na parterze i 4 piętra jubilera (FH m każde), wyżej jest już tylko dach z lądowiskiem:
//   parter – hol z recepcją, schody na 1. piętro,
//   1. i 2. piętro – salon: po 12 skrzynek (diamenty, złoto, zegarki…), łom: 3 uderzenia = $1000,
//   3. i 4. piętro – tor przeszkód z laserami (niskie – przeskocz, wysokie – kucnij, przełączane – przejdź wolną połową,
//                    przesuwane i obrotowe – omiń), na końcu 4. piętra winda na dach,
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
export const CRATE_REACH = 2.6;   // łomem sięga się do skrzynki z tej odległości (od środka skrzynki)
export const CRATE_W = 1.3, CRATE_H = 1.15;
export const LASER_R = 0.3;       // promień „ciała” gracza przy sprawdzaniu laserów (trochę wyrozumiale)
export const BODY_H = 1.8, CROUCH_H = 1.1;
export const BLINK_P = 4.0, BLINK_COVER = 0.55; // v20b: przełączane kurtyny – co 2 s zapala się druga połowa pasa (55% szerokości)
export const SWEEP_LEN = 0.35;                // ruchoma wiązka zajmuje 35% szerokości pasa
export const SWEEP_P = 3.2;                   // przesuwane wiązki: okres (s)

const NW = [-13.5, -13.5], NE = [13.5, -13.5], SE = [13.5, 13.5], SW = [-13.5, 13.5];
// Schody: na piętrze k „up” prowadzi na k+1, a na piętrze k+1 to samo miejsce to „down”.
export const STAIRS = [NW, NE, SE, NE]; // STAIRS[k] = schody z piętra k na k+1
export const LIFT = SW;                  // winda: 4. piętro ↔ dach

export const CRATE_KINDS = [
  { id: 'diamonds', name: 'diamenty', color: 0x93c5fd },
  { id: 'gold', name: 'sztabki złota', color: 0xfacc15 },
  { id: 'watches', name: 'zegarki', color: 0xe5e7eb },
  { id: 'rings', name: 'pierścionki', color: 0xf472b6 },
  { id: 'pearls', name: 'perły', color: 0xfefce8 },
  { id: 'necklaces', name: 'naszyjniki', color: 0xfb923c },
];

// ściany działowe toru przeszkód: [piętro, oś stała ('v' = ściana wzdłuż x), położenie, od, do]
const WALL_T = 0.3;
const DIVIDERS = [
  [3, 'v', 8.5, -12.65, IN], [3, 'v', 0, -IN, 12.65], [3, 'v', -8.5, -12.65, IN],
  [4, 'u', 5.7, -IN, 12.65], [4, 'u', -5.7, -12.65, IN],
];
// pasy ruchu (do rozpięcia laserów): 3. piętro – wzdłuż x (zakres v), 4. piętro – wzdłuż z (zakres u)
const F3 = { L1: [8.65, IN], L2: [0.15, 8.35], L3: [-8.35, -0.15], L4: [-IN, -8.65] };
const F4 = { R: [5.85, IN], M: [-5.55, 5.55], L: [-IN, -5.85] };
// lasery: at = stała współrzędna, span = zakres drugiej współrzędnej
const LASERS = [
  // 3. piętro: start w płd.-wsch. rogu, wężykiem na północ, wyjście w płn.-wsch. rogu
  { f: 3, t: 'low', ax: 'u', at: 8, span: F3.L1 }, { f: 3, t: 'high', ax: 'u', at: 2, span: F3.L1 },
  { f: 3, t: 'low', ax: 'u', at: -4, span: F3.L1 }, { f: 3, t: 'high', ax: 'u', at: -9, span: F3.L1 },
  { f: 3, t: 'blink', ax: 'u', at: -8, span: F3.L2, ph: 0 }, { f: 3, t: 'blink', ax: 'u', at: -1, span: F3.L2, ph: 1.2 }, { f: 3, t: 'blink', ax: 'u', at: 6, span: F3.L2, ph: 2.4 },
  { f: 3, t: 'sweep', ax: 'u', at: 8, span: F3.L3, ph: 0 }, { f: 3, t: 'sweep', ax: 'u', at: 0, span: F3.L3, ph: 1.1 }, { f: 3, t: 'sweep', ax: 'u', at: -8, span: F3.L3, ph: 2.2 },
  { f: 3, t: 'low', ax: 'u', at: -8, span: F3.L4 }, { f: 3, t: 'blink', ax: 'u', at: -2, span: F3.L4, ph: 0.6 },
  { f: 3, t: 'high', ax: 'u', at: 4, span: F3.L4 }, { f: 3, t: 'sweep', ax: 'u', at: 10, span: F3.L4, ph: 0.5 },
  // 4. piętro: start w płn.-wsch. rogu, wężykiem na zachód, winda w płd.-zach. rogu
  { f: 4, t: 'sweep', ax: 'v', at: -7, span: F4.R, ph: 0 }, { f: 4, t: 'low', ax: 'v', at: -1, span: F4.R },
  { f: 4, t: 'blink', ax: 'v', at: 5, span: F4.R, ph: 0.9 }, { f: 4, t: 'high', ax: 'v', at: 10, span: F4.R },
  { f: 4, t: 'rotor', c: [0, 7], r: 5.0, w: 0.8 }, { f: 4, t: 'rotor', c: [0, -5], r: 5.0, w: -0.9 },
  { f: 4, t: 'blink', ax: 'v', at: -8, span: F4.L, ph: 0 }, { f: 4, t: 'sweep', ax: 'v', at: -2, span: F4.L, ph: 0.7 },
  { f: 4, t: 'blink', ax: 'v', at: 3, span: F4.L, ph: 1.8 }, { f: 4, t: 'low', ax: 'v', at: 8, span: F4.L },
  { f: 4, t: 'high', ax: 'v', at: 10.5, span: F4.L },
];
// wysokość wiązki nad podłogą: niska – przeskocz, wysoka – kucnij, pozostałe – od podłogi do sufitu
export const LASER_Y = { low: [0.25, 0.45], high: [1.2, 1.35], blink: [0, FH], sweep: [0, FH], rotor: [0, FH] };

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
  const lasers = LASERS.map((l, i) => ({ i, ...l, ...(l.c ? { cx: cx + l.c[0], cz: cz + l.c[1] } : {}) }));
  return {
    name: 'Jubiler „Diament”', tower: tower.i, towerName: tower.name,
    x: cx, z: cz, y0, roofY: tower.y, s: tower.s, half: tower.s / 2, levels, fh: FH,
    door: { x: cx, z: cz + tower.s / 2 + 1.5 },
    crates, stairs, lift, walls, lasers,
    start: { 3: { ...W(...STAIRS[2]) }, 4: { ...W(...STAIRS[3]) } }, // punkt powrotu po trafieniu laserem
  };
}

// Piętro, na którym jest punkt (albo -1 poza wieżą / na dachu).
export function floorAt(J, x, z, y) {
  if (!J || Math.abs(x - J.x) > J.half || Math.abs(z - J.z) > J.half || y == null || y > J.roofY - 1.5) return -1;
  return Math.max(0, Math.min(FLOORS - 1, Math.round((y - J.y0) / FH)));
}

// Pozycje wiązek w chwili t (s): odcinki w świecie + zakres wysokości (nad podłogą). 
export function laserSegments(J, f, t) {
  const out = [];
  for (const l of J.lasers) {
    if (l.f !== f) continue;
    const seg = laserSeg(J, l, t);
    if (seg) out.push(seg);
  }
  return out;
}
// v20b: kurtyna nigdy nie zasłania całego pasa – świeci jedna połowa, potem druga (0 = strona span[0], 1 = span[1]).
export function blinkSide(l, t) { return (((t + (l.ph || 0)) % BLINK_P + BLINK_P) % BLINK_P) < BLINK_P / 2 ? 0 : 1; }
export function laserSeg(J, l, t) {
  const [ya, yb] = LASER_Y[l.t];
  if (l.t === 'rotor') {
    const a = l.w * t;
    return { l, ax: l.cx, az: l.cz, bx: l.cx + Math.cos(a) * l.r, bz: l.cz + Math.sin(a) * l.r, ya, yb };
  }
  let s0 = l.span[0], s1 = l.span[1];
  if (l.t === 'blink') {
    const len = (s1 - s0) * BLINK_COVER;
    if (blinkSide(l, t) === 0) s1 = s0 + len; else s0 = s1 - len;
  } else if (l.t === 'sweep') {
    const len = (s1 - s0) * SWEEP_LEN, amp = (s1 - s0 - len) / 2, mid = (s0 + s1) / 2; // wiązka = 35% pasa, w skrajnych położeniach środek jest wolny
    const c = mid + amp * Math.sin((2 * Math.PI * t) / SWEEP_P + (l.ph || 0) * 2);
    s0 = c - len / 2; s1 = c + len / 2;
  }
  return l.ax === 'u'
    ? { l, ax: J.x + l.at, az: J.z + s0, bx: J.x + l.at, bz: J.z + s1, ya, yb }
    : { l, ax: J.x + s0, az: J.z + l.at, bx: J.x + s1, bz: J.z + l.at, ya, yb };
}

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
