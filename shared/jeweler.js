// v20: napad na jubilera w Wieży Wschodniej (Jasło) – wspólna geometria (serwer, klient, fizyka, testy).
//
// Wieżowiec ma hol na parterze i 4 piętra jubilera (FH m każde), wyżej jest już tylko dach z lądowiskiem:
//   parter – hol z recepcją, schody na 1. piętro,
//   1. i 2. piętro – salon: po 12 skrzynek (diamenty, złoto, zegarki…), łom: 3 uderzenia = $1000,
//   3. i 4. piętro – tor przeszkód z laserami (v22: niskie – przeskocz, wysokie – kucnij, ruchome przy ziemi – przeskocz,
//                    ruchome wysokie – kucnij, ruchome ściany i skanery – przebiegnij w dobrym momencie), na końcu 4. piętra winda na dach,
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
// Rodzaje laserów (wszystkie rozpięte w poprzek pasa, at = położenie wzdłuż pasa):
//   low   – nieruchoma niska wiązka: przeskocz [Spacja]
//   high  – nieruchoma wysoka wiązka: przejdź pod nią na kucaka [C]
//   floor – RUCHOMA wiązka przy ziemi, jeździ wzdłuż pasa tam i z powrotem (a: [od, do], p: okres s): przeskocz, gdy dojedzie
//   duck  – RUCHOMA wysoka wiązka jeżdżąca wzdłuż pasa: kucnij i przepuść ją nad sobą
//   gate  – RUCHOMA ściana laserów (od podłogi do sufitu) na pół pasa, przesuwa się w poprzek: przebiegnij wolną stroną w dobrym momencie
//   scan  – n pionowych wiązek jeżdżących w poprzek pasa: przebiegnij między nimi
const LASERS = [
  // ===== 3. piętro =====
  // pas 1 (na zachód) – nauka: skok, kucanie, pierwsza ruchoma wiązka przy ziemi
  { f: 3, lane: 0, t: 'low', at: 9 }, { f: 3, lane: 0, t: 'high', at: 5.5 },
  { f: 3, lane: 0, t: 'floor', a: [-2, 2.5], p: 2.8 },
  { f: 3, lane: 0, t: 'low', at: -5 }, { f: 3, lane: 0, t: 'high', at: -7.5 },
  { f: 3, lane: 0, t: 'floor', a: [-11.5, -9.5], p: 2.2, ph: 0.5 },
  // pas 2 (na wschód) – ruchome ściany i skanery: przebiegnij w dobrym momencie
  { f: 3, lane: 1, t: 'scan', at: -9.5, n: 2, p: 3.4 },
  { f: 3, lane: 1, t: 'gate', at: -5, p: 3.2 },
  { f: 3, lane: 1, t: 'floor', a: [-1, 3.5], p: 2.4, ph: 0.3 },
  { f: 3, lane: 1, t: 'gate', at: 7, p: 3.2, ph: 0.5 },
  { f: 3, lane: 1, t: 'high', at: 10.5 },
  // pas 3 (na zachód) – wysokie wiązki jadące na ciebie (kucaj) i skaner potrójny
  { f: 3, lane: 2, t: 'duck', a: [5, 10.5], p: 3.4 },
  { f: 3, lane: 2, t: 'floor', a: [-1.5, 2.5], p: 2.0, ph: 0.4 },
  { f: 3, lane: 2, t: 'scan', at: -5, n: 3, p: 4.2 },
  { f: 3, lane: 2, t: 'duck', a: [-11.5, -8], p: 3.0, ph: 0.3 },
  // pas 4 (na wschód) – finał piętra: wszystko naraz
  { f: 3, lane: 3, t: 'floor', a: [-11.5, -7.5], p: 2.2 },
  { f: 3, lane: 3, t: 'gate', at: -4.5, p: 2.8, ph: 0.2 },
  { f: 3, lane: 3, t: 'low', at: -1 }, { f: 3, lane: 3, t: 'high', at: 1.8 },
  { f: 3, lane: 3, t: 'floor', a: [4.5, 8.5], p: 1.9, ph: 0.6 },
  { f: 3, lane: 3, t: 'scan', at: 11, n: 2, p: 3.0, ph: 0.25 },
  // ===== 4. piętro =====
  // pas R (na południe)
  { f: 4, lane: 4, t: 'gate', at: -9, p: 3.0 },
  { f: 4, lane: 4, t: 'floor', a: [-6, -1.5], p: 2.2, ph: 0.2 },
  { f: 4, lane: 4, t: 'scan', at: 1.5, n: 3, p: 4.0 },
  { f: 4, lane: 4, t: 'duck', a: [4.5, 8.5], p: 2.8, ph: 0.5 },
  { f: 4, lane: 4, t: 'low', at: 10.5 },
  // pas M (na północ)
  { f: 4, lane: 5, t: 'gate', at: 9.5, p: 3.0 }, { f: 4, lane: 5, t: 'gate', at: 6.5, p: 3.0, ph: 0.5 },
  { f: 4, lane: 5, t: 'floor', a: [0, 4], p: 1.8, ph: 0.1 },
  { f: 4, lane: 5, t: 'scan', at: -3, n: 2, p: 2.8, ph: 0.4 },
  { f: 4, lane: 5, t: 'duck', a: [-10.5, -6.5], p: 2.6 },
  // pas L (na południe, do windy) – ostatnia prosta
  { f: 4, lane: 6, t: 'high', at: -10 },
  { f: 4, lane: 6, t: 'floor', a: [-8, -4], p: 1.7, ph: 0.3 },
  { f: 4, lane: 6, t: 'gate', at: -1, p: 2.6, ph: 0.7 },
  { f: 4, lane: 6, t: 'duck', a: [1.5, 4.5], p: 2.4, ph: 0.2 },
  { f: 4, lane: 6, t: 'floor', a: [6.5, 10], p: 1.8, ph: 0.8 },
];
// wysokość wiązki nad podłogą: niskie – przeskocz, wysokie – kucnij, ściany i skanery – od podłogi do sufitu
export const LASER_Y = { low: [0.25, 0.45], floor: [0.25, 0.45], high: [1.2, 1.35], duck: [1.2, 1.35], gate: [0, FH], scan: [0, FH] };
export const GATE_COVER = 0.5;   // ruchoma ściana zasłania połowę pasa
export const MOVING = new Set(['floor', 'duck', 'gate', 'scan']);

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

// Fala trójkątna 0→1→0 o okresie p (stała prędkość, zawracanie na końcach).
export function tri(t, p, ph = 0) { const x = (((t / p + ph) % 1) + 1) % 1; return x < 0.5 ? x * 2 : 2 - x * 2; }

// Odcinki wiązek w chwili t (s) – w świecie, z zakresem wysokości nad podłogą.
export function laserSegments(J, f, t) {
  const out = [];
  for (const l of J.lasers) if (l.f === f) out.push(...laserSegs(J, l, t));
  return out;
}
// Wszystkie odcinki jednego lasera (skaner ma kilka wiązek).
export function laserSegs(J, l, t) {
  const [ya, yb] = LASER_Y[l.t];
  const s0 = l.span[0], s1 = l.span[1], W = s1 - s0;
  const seg = (at, a, b) => (l.ax === 'u'
    ? { l, ax: J.x + at, az: J.z + a, bx: J.x + at, bz: J.z + b, ya, yb }
    : { l, ax: J.x + a, az: J.z + at, bx: J.x + b, bz: J.z + at, ya, yb });
  if (l.t === 'low' || l.t === 'high') return [seg(l.at, s0, s1)];
  if (l.t === 'floor' || l.t === 'duck') { const at = l.a[0] + (l.a[1] - l.a[0]) * tri(t, l.p, l.ph); return [seg(at, s0, s1)]; }
  if (l.t === 'gate') {
    const len = W * GATE_COVER, c = s0 + len / 2 + (W - len) * tri(t, l.p, l.ph);
    return [seg(l.at, c - len / 2, c + len / 2)];
  }
  if (l.t === 'scan') { // n pionowych wiązek, rozłożonych w fazie, każda jeździ od ściany do ściany
    const out = [];
    for (let k = 0; k < l.n; k++) { const c = s0 + 0.4 + (W - 0.8) * tri(t, l.p, (l.ph || 0) + k / l.n); out.push(seg(l.at, c, c)); }
    return out;
  }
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
