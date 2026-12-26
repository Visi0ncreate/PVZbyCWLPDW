// Ruch uliczny: graf dróg dla aut NPC (szosy + ulice miast), sygnalizacja świetlna, pierwszeństwo i przystanki.
// Wszystko wynika z mapy i czasu rundy, więc serwer (jazda NPC) i klient (wygląd świateł) liczą to samo
// i nie trzeba niczego przesyłać przez sieć.
import { hash01 } from './map.js';
import { frontOf } from './geom.js';
import { inTown as townHas, onBlock, polyDist } from './townPlan.js';

// ------------------------------------------------------------------ typy cywilnych aut
// len, wid – długość i szerokość nadwozia (m; z nich jest obrys zderzeń), w – jak często się trafia, slow – mnożnik prędkości, bus – staje na przystankach
export const CIV_TYPES = [
  { id: 'hatch', body: 'hatch', len: 4.0, wid: 1.84, w: 3 },
  { id: 'sedan', body: 'sedan', len: 4.85, wid: 1.88, w: 3 },
  { id: 'pgzk', body: 'pgzk', len: 8.8, wid: 2.46, w: 1, slow: 0.8, bus: true, paint: 0xf0f2f3 }, // v45: biały autokar
  { id: 'kombi', body: 'kombi', len: 4.8, wid: 1.88, w: 3 },
  { id: 'mikro', body: 'mikro', len: 3.5, wid: 1.72, w: 3 },
  { id: 'suv', body: 'suv', len: 4.9, wid: 2.0, w: 2 },
  { id: 'pickup', body: 'pickup', len: 5.4, wid: 2.0, w: 2 },
  { id: 'coupe', body: 'coupe', len: 4.65, wid: 1.9, w: 2 },
  { id: 'van', body: 'van', len: 5.4, wid: 2.06, w: 2, slow: 0.95 },
  { id: 'taxi', body: 'sedan', len: 4.85, wid: 1.88, w: 2 },
  { id: 'kontener', body: 'kontener', len: 6.6, wid: 2.14, w: 2, slow: 0.85 },
  { id: 'mks', body: 'mks', len: 8.8, wid: 2.46, w: 1, slow: 0.8, bus: true, paint: 0xc4141c }, // v45: autobus miejski
  { id: 'muscle', body: 'muscle', len: 5.15, wid: 1.96, w: 1 },
];
const DECK = (() => { // talia z powtórzeniami przetasowana tak, żeby kolejne auta były różne
  const out = [], left = CIV_TYPES.map((t) => t.w);
  while (left.some((n) => n)) CIV_TYPES.forEach((t, k) => { if (left[k]) { left[k]--; out.push(t); } });
  return out;
})();
export const civType = (i) => DECK[i % DECK.length];

// ------------------------------------------------------------------ sygnalizacja
// Pełny cykl: oś 0 zielone → żółte → wszyscy czerwone → oś 1 zielone → żółte → wszyscy czerwone.
export const SIGNAL = { green: 9, yellow: 2.5, allRed: 1.5 };
export const SIGNAL_CYCLE = 2 * (SIGNAL.green + SIGNAL.yellow + SIGNAL.allRed);
// 'g' | 'y' | 'r' | 'ry' (czerwone z żółtym – zaraz zielone)
export function signalState(off, group, time) {
  const half = SIGNAL_CYCLE / 2, t = (((time + off + (group ? half : 0)) % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE;
  if (t < SIGNAL.green) return 'g';
  if (t < SIGNAL.green + SIGNAL.yellow) return 'y';
  return t > SIGNAL_CYCLE - 1.2 ? 'ry' : 'r';
}

// ------------------------------------------------------------------ graf
const STREET_STOP = 10.6; // linia zatrzymania na ulicy (m od środka skrzyżowania; pasy są bliżej)
const cache = new WeakMap();
export function trafficOf(map) {
  map = map.root || map; // v44: warstwa jednej gry – układ ten sam
  if (!cache.has(map)) cache.set(map, buildTraffic(map));
  return cache.get(map);
}

function buildTraffic(map) {
  const nodes = [], edges = [], byKey = new Map();
  const node = (x, z, key) => { let n = byKey.get(key); if (!n) { n = { id: nodes.length, x, z, arms: [], town: -1, sig: null, prio: false }; nodes.push(n); byKey.set(key, n); } return n; };
  // ulice; szosa kończąca się w mieście wpina się w najbliższą ulicę (dzieli ją w tym miejscu)
  const streets = map.roads.filter((r) => r.kind === 'street').map((r) => ({ ax: r.ax, az: r.az, bx: r.bx, bz: r.bz, ka: 's' + r.from, kb: 's' + r.to, w: r.w, town: r.town, cuts: [] }));
  const hw = map.roads.filter((r) => r.kind === 'highway').map((r) => ({ ax: r.ax, az: r.az, bx: r.bx, bz: r.bz, ka: 'h' + r.from, kb: 'h' + r.to, w: r.w, town: -1, mountain: !!map.roadLines[r.line]?.mountain }));
  const deg = {}; for (const r of hw) for (const k of [r.ka, r.kb]) deg[k] = (deg[k] || 0) + 1;
  for (const r of hw) for (const end of ['a', 'b']) {
    if (deg[r['k' + end]] !== 1) continue;
    const o = end === 'a' ? 'b' : 'a', ex = r[end + 'x'], ez = r[end + 'z'], ox = r[o + 'x'], oz = r[o + 'z'], L = Math.hypot(ex - ox, ez - oz), dx = (ex - ox) / L, dz = (ez - oz) / L;
    let best = null;
    for (const s of streets) { // przecięcie przedłużonej szosy z ulicą, najbliżej jej końca
      const sx = s.bx - s.ax, sz = s.bz - s.az, den = dx * sz - dz * sx; if (Math.abs(den) < 1) continue;
      const d = ((s.ax - ox) * sz - (s.az - oz) * sx) / den, u = ((s.ax - ox) * dz - (s.az - oz) * dx) / den;
      if (u < -0.001 || u > 1.001 || d < L * 0.4 || Math.abs(d - L) > 26) continue;
      if (!best || Math.abs(d - L) < Math.abs(best.d - L)) best = { s, d, u };
    }
    if (!best) continue;
    const { s, u } = best, len = Math.hypot(s.bx - s.ax, s.bz - s.az), near = u * len < 13 ? 0 : (1 - u) * len < 13 ? 1 : u;
    const px = s.ax + (s.bx - s.ax) * near, pz = s.az + (s.bz - s.az) * near;
    const key = near === 0 ? s.ka : near === 1 ? s.kb : `c${Math.round(px)}:${Math.round(pz)}`;
    if (near > 0 && near < 1) s.cuts.push([near, px, pz, key]);
    r[end + 'x'] = px; r[end + 'z'] = pz; r['k' + end] = key;
  }
  // v90: śródmieście, gdy choć po jednej stronie ulicy jest śródmiejski kwartał
  const districtOf = (r) => { const x = (r.ax + r.bx) / 2, z = (r.az + r.bz) / 2, L = Math.hypot(r.bx - r.ax, r.bz - r.az) || 1, nx = -(r.bz - r.az) / L * 9, nz = (r.bx - r.ax) / L * 9;
    const T = [1, -1].map((k) => map.towns[r.town].plan.blocks.find((q) => polyDist(x + nx * k, z + nz * k, q.face) > 0)?.type); return T.includes('downtown') ? 'downtown' : T.find(Boolean) || 'residential'; };
  const addEdge = (r) => {
    const a = node(r.ax, r.az, r.ka), b = node(r.bx, r.bz, r.kb), len = Math.hypot(r.bx - r.ax, r.bz - r.az); if (len < 1) return;
    const e = { id: edges.length, a, b, len, dx: (r.bx - r.ax) / len, dz: (r.bz - r.az) / len, w: r.w, street: r.town >= 0, town: r.town, stops: [] };
    e.district = e.street ? districtOf(r) : null;
    e.limit = e.street ? 11 : 19;
    e.weight = r.mountain ? 0.5 : !e.street ? 4 : e.district === 'downtown' ? 2 : 1;
    edges.push(e);
    a.arms.push({ e, dx: e.dx, dz: e.dz, h: r.w / 2, out: true }); b.arms.push({ e, dx: -e.dx, dz: -e.dz, h: r.w / 2, out: false });
    if (e.street) a.town = b.town = r.town;
  };
  for (const r of hw) addEdge(r);
  for (const s of streets) {
    let p = { x: s.ax, z: s.az, k: s.ka };
    for (const [, x, z, k] of s.cuts.sort((q, w) => q[0] - w[0])) { addEdge({ ...s, ax: p.x, az: p.z, ka: p.k, bx: x, bz: z, kb: k }); p = { x, z, k }; }
    addEdge({ ...s, ax: p.x, az: p.z, ka: p.k });
  }
  // ramiona: ucięcie (gdzie zaczyna się łuk skrętu), linia zatrzymania, oś (0 = jezdnia na wprost, 1 = poprzeczna)
  for (const n of nodes) {
    const A = n.arms.sort((p, q) => Math.atan2(p.dz, p.dx) - Math.atan2(q.dz, q.dx)), m = A.length;
    for (const a of A) { a.T = m === 1 ? 9 : 3; a.group = 1; }
    for (let k = 0; k < m && m > 1; k++) {
      const a = A[k], b = A[(k + 1) % m]; let th = Math.atan2(b.dz, b.dx) - Math.atan2(a.dz, a.dx); while (th <= 0) th += Math.PI * 2;
      if (th < Math.PI - 0.05) { const T = m === 2 && !a.e.street ? 17 / Math.tan(th / 2) : Math.max(a.h, b.h) / Math.tan(th / 2) + 3; a.T = Math.max(a.T, T); b.T = Math.max(b.T, T); }
    }
    for (const a of A) { a.T = Math.min(a.T, a.e.len * 0.45, 40); a.stop = Math.min(a.e.len * 0.46, Math.max(a.T, a.e.street ? STREET_STOP : a.T + 1.5)); }
    if (m >= 3) {
      let best = null; for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) { const dot = A[i].dx * A[j].dx + A[i].dz * A[j].dz + (A[i].e.street ? 0 : -0.3); if (!best || dot < best[0] - 0.01) best = [dot, i, j]; }
      A[best[1]].group = A[best[2]].group = 0;
      const round = (map.roundabouts || []).find((q) => Math.hypot(q.x - n.x, q.z - n.z) < 3);
      if (round) { n.round = round; for (const a of A) { a.T = Math.min(round.R + 6, a.e.len * 0.6); a.stop = a.T; } continue; } // v46: rondo – bez świateł, wjeżdżający ustępują
      const down = A.filter((a) => a.e.district === 'downtown').length, main = A.some((a) => !a.e.street);
      // światła: skrzyżowania szos, wjazdy szos do miast i skrzyżowania w centrach; reszta – znaki pierwszeństwa
      // v90: tuż za rondem świateł nie ma – auta z krótkiego łącznika czekałyby po dwie zmiany, więc obowiązuje pierwszeństwo
      const byRound = A.some((a) => a.e.len < 45 && (map.roundabouts || []).some((q) => { const o = a.e.a === n ? a.e.b : a.e.a; return Math.hypot(q.x - o.x, q.z - o.z) < 3; }));
      if (!byRound && (main || down >= 3)) n.sig = { off: Math.floor(hash01(Math.round(n.x), Math.round(n.z), 91) * SIGNAL_CYCLE) };
      else n.prio = true;
    }
  }
  const t = { nodes, edges, lanes: new Map(), stops: [] };
  placeStops(map, t);
  return t;
}

// ------------------------------------------------------------------ wolne miejsce na chodniku
// Miejsca, których nie zastawiamy: witryny sklepów, cele napadów i wejścia do budynków; oraz szosy.
export function streetClearance(map) {
  const hwy = map.roadLines.map((l) => l.pts);
  const nearHwy = (x, z, d = 11) => hwy.some((pts) => { for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], vx = b[0] - a[0], vz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / (vx * vx + vz * vz || 1))); if (Math.hypot(x - a[0] - vx * t, z - a[1] - vz * t) < d) return true; } return false; });
  const special = [...map.targets, ...Object.values(map.cityShops || {})].filter((t) => t.face).map((t) => { const b = map.buildings[t.buildingId], [fx, fz] = t.face; return [b.x + fx * (b.w / 2 + 3), b.z + fz * (b.d / 2 + 3), fx ? 4.5 : b.w / 2 + 1, fx ? b.d / 2 + 1 : 4.5]; });
  const doors = map.buildings.filter((b) => b.facing).map((b) => b.ry ? [...frontOf(b).map((v, i) => (i ? b.z : b.x) + v * (b.d / 2 + 2)), 2.2, 2.2] : [b.x + b.facing[0] * (b.w / 2 + 2), b.z + b.facing[1] * (b.d / 2 + 2), b.facing[0] ? 2 : 2.2, b.facing[1] ? 2 : 2.2]);
  const zones = [...special, ...doors, ...(map.cityGarages || []).map((g) => [g.zone.x, g.zone.z, 6, 6]), ...(map.salon?.keep || []), ...(map.parking?.keep || [])];
  const busy = (x, z, r) => zones.some(([sx, sz, w, d]) => Math.abs(x - sx) < w + r && Math.abs(z - sz) < d + r);
  return { nearHwy, busy };
}

// Przystanki: w miastach na chodniku po prawej stronie jezdni, w środku kwartału; za miastem na poboczu.
function placeStops(map, t) {
  const { busy, nearHwy } = streetClearance(map), onWalk = (x, z) => map.sidewalks.some((s) => onBlock(s, x, z));
  const inTown = (x, z, m) => map.towns.some((q) => townHas(q, x, z, m)), inBase = (x, z) => map.allBases.some((b) => Math.abs(x - b.x) < b.halfW + 14 && Math.abs(z - b.z) < b.halfD + 14);
  const onBridge = (x, z) => map.bridges.some((b) => x > b.minX - 12 && x < b.maxX + 12 && z > b.minZ - 12 && z < b.maxZ + 12);
  const cand = [];
  for (const e of t.edges) for (const fwd of [true, false]) {
    if ((!e.street && e.weight < 1) || e.len < 50) continue;
    const dx = fwd ? e.dx : -e.dx, dz = fwd ? e.dz : -e.dz, n = fwd ? e.a : e.b, off = e.w / 2 + (e.street ? 1.45 : 3.2);
    for (const f of e.street ? [0.5, 0.58, 0.42, 0.64, 0.36] : [0.5]) {
      const s = e.len * f, x = n.x + dx * s - dz * off, z = n.z + dz * s + dx * off, ok = (d) => (e.street ? onWalk(x + dx * d, z + dz * d) && !busy(x + dx * d, z + dz * d, 0.4) && !nearHwy(x + dx * d, z + dz * d, 10) : !inTown(x + dx * d, z + dz * d, 20) && !inBase(x, z) && !onBridge(x, z));
      if (![-2, 0, 2].every(ok)) continue;
      cand.push({ e, fwd, s, x, z, yaw: Math.atan2(dz, -dx), h: hash01(Math.round(x), Math.round(z), 57) }); break; // przód wiaty (+Z) do jezdni
    }
  }
  cand.sort((a, b) => a.h - b.h);
  for (const c of cand) { // odstępy, żeby przystanki były równomiernie rozrzucone
    if (t.stops.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < (c.e.street ? 105 : 380))) continue;
    c.id = t.stops.length; t.stops.push(c); c.e.stops.push(c);
  }
}

// ------------------------------------------------------------------ tory jazdy
// v70: łącznik – odcinek między dwoma skrzyżowaniami tak bliskimi, że auto (autobus) nie zmieści się na nim przed linią zatrzymania.
// Taka para działa jak jedno skrzyżowanie: auto wjeżdża dopiero, gdy może przejechać oba (npcsim.js), a na łączniku nie ma świateł (roadside.js).
const LINK_FIT = Math.max(...CIV_TYPES.map((t) => t.len)) + 1.5;
export const isLink = (e) => e.a.arms.length >= 3 && e.b.arms.length >= 3 && [armAt(e.a, e), armAt(e.b, e)].some((a, i, A) => e.len - a.stop - A[1 - i].T < LINK_FIT);
export const armAt = (n, e) => n.arms.find((a) => a.e === e);
// Pas ruchu krawędzi w danym kierunku (prawa strona): prosta od końca łuku do początku następnego.
export function laneOf(t, e, fwd) {
  const key = e.id * 2 + (fwd ? 1 : 0); let l = t.lanes.get(key); if (l) return l;
  const from = fwd ? e.a : e.b, to = fwd ? e.b : e.a, dx = fwd ? e.dx : -e.dx, dz = fwd ? e.dz : -e.dz, A = armAt(from, e), B = armAt(to, e), o = e.w / 4;
  const T0 = A.T, len = Math.max(0.5, e.len - A.T - B.T);
  l = { e, fwd, from, to, dx, dz, arm: B, yaw: Math.atan2(dx, dz), len, limit: e.limit, x0: from.x + dx * T0 - dz * o, z0: from.z + dz * T0 + dx * o,
    stopS: e.len - T0 - B.stop, stops: e.stops.filter((s) => s.fwd === fwd).map((s) => s.s - T0), turns: new Map() };
  l.link = isLink(e);
  l.x1 = l.x0 + dx * len; l.z1 = l.z0 + dz * len;
  t.lanes.set(key, l); return l;
}
export function laneExits(t, l) { return l.to.arms.filter((a) => a.e !== l.e).map((a) => laneOf(t, a.e, a.out)); }
// Łuk z pasa na pas (krzywa Béziera próbkowana po długości). left – skręt w lewo (ustępuje jadącym z przeciwka).
export function turnOf(l, n) {
  let c = l.turns.get(n); if (c) return c;
  if (l.to.round) { c = roundTurn(l, n); l.turns.set(n, c); return c; }
  let ax = l.x1, az = l.z1, bx = n.x0, bz = n.z0; const den = l.dx * n.dz - l.dz * n.dx, dot = l.dx * n.dx + l.dz * n.dz;
  // v91: skręt w prawo między ulicami trzyma się własnego narożnika. Ucięcie pasa zależy od najostrzejszego kąta na skrzyżowaniu,
  // więc przy łagodniejszym narożniku auto ścinało chodnik – najpierw dojeżdża prosto, potem skręca.
  const lead = [ax, az], tail = [bx, bz];
  if (l.e.street && n.e.street && den > 0.05) {
    const own = Math.max(l.e.w, n.e.w) / 2 * Math.sqrt((1 - dot) / (1 + dot)) + 3, p = Math.max(0, l.arm.T - own), q = Math.max(0, armAt(n.from, n.e).T - own);
    ax += l.dx * p; az += l.dz * p; bx -= n.dx * q; bz -= n.dz * q;
  }
  const D = Math.hypot(bx - ax, bz - az);
  let P;
  const s = Math.abs(den) > 0.05 ? ((bx - ax) * n.dz - (bz - az) * n.dx) / den : -1, q = Math.abs(den) > 0.05 ? ((bx - ax) * l.dz - (bz - az) * l.dx) / den : 1;
  if (s > 0 && q < 0 && s < D * 3) { const cx = ax + l.dx * s, cz = az + l.dz * s; P = (u) => { const v = 1 - u; return [v * v * ax + 2 * u * v * cx + u * u * bx, v * v * az + 2 * u * v * cz + u * u * bz]; }; }
  else { const k = dot < -0.8 ? 5.5 : D / 3; P = (u) => { const v = 1 - u, a = v * v * v, b = 3 * v * v * u, c2 = 3 * v * u * u, d = u * u * u; return [a * ax + b * (ax + l.dx * k) + c2 * (bx - n.dx * k) + d * bx, a * az + b * (az + l.dz * k) + c2 * (bz - n.dz * k) + d * bz]; }; }
  const N = 14, pts = [], cum = [0], far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.05;
  for (let i = 0; i <= N; i++) pts.push(P(i / N));
  const bend = pts.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
  if (far(lead, pts[0])) pts.unshift(lead); if (far(tail, pts[pts.length - 1])) pts.push(tail);
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const ang = Math.acos(Math.max(-1, Math.min(1, dot))), len = Math.max(0.3, cum[cum.length - 1]);
  c = { pts, cum, len, left: den < -0.35 || dot < -0.8, v: ang < 0.12 ? 99 : Math.max(3.4, Math.min(30, Math.sqrt(3.6 * bend / ang))) };
  l.turns.set(n, c); return c;
}
// v46: przejazd przez rondo – wjazd, łuk wokół wyspy (przeciwnie do wskazówek zegara) i zjazd, wygładzone.
const TAU = Math.PI * 2, mod = (a) => ((a % TAU) + TAU) % TAU, RIM = 0.42; // RIM – o ile (rad) od osi ramienia auto wchodzi na okrąg i z niego schodzi
function roundTurn(l, n) {
  const q = l.to.round, a0 = Math.atan2(-l.dz, -l.dx) - RIM, a1 = Math.atan2(n.dz, n.dx) + RIM;
  let sweep = mod(a0 - a1); if (sweep > TAU - 2 * RIM) sweep = 0; // sąsiedni zjazd tuż obok wjazdu
  let P = [[l.x1, l.z1]]; const m = Math.max(1, Math.ceil(sweep / 0.2));
  for (let i = 0; i <= m; i++) { const a = a0 - sweep * i / m; P.push([q.x + Math.cos(a) * q.lane, q.z + Math.sin(a) * q.lane]); }
  P.push([n.x0, n.z0]);
  for (let k = 0; k < 3; k++) { const o = [P[0]]; for (let i = 1; i < P.length; i++) { const [a, b] = [P[i - 1], P[i]], at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (i > 1) o.push(at(0.25)); if (i < P.length - 1) o.push(at(0.75)); } o.push(P[P.length - 1]); P = o; }
  const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  return { pts: P, cum, len: cum[cum.length - 1], left: false, v: 7.5, a0, a1 };
}
// Czy auto o, które jest na rondzie (albo właśnie na nie wjeżdża), zaraz przejedzie przed wjazdem toru turn.
export function roundBlocks(q, o, oTurn, turn) {
  if (!oTurn || oTurn.a0 == null) return false;
  const at = o.turn && Math.hypot(o.x - q.x, o.z - q.z) < q.R ? Math.atan2(o.z - q.z, o.x - q.x) : oTurn.a0, d = mod(at - turn.a0);
  return d < 1.5 && mod(at - oTurn.a1) > d - 0.1 || d > TAU - 0.5; // nadjeżdża z lewej i nie zjedzie wcześniej, albo jest tuż za wjazdem
}
export function turnPose(c, s) {
  let i = 1; while (i < c.cum.length - 1 && c.cum[i] < s) i++;
  const a = c.pts[i - 1], b = c.pts[i], f = Math.max(0, Math.min(1, (s - c.cum[i - 1]) / (c.cum[i] - c.cum[i - 1] || 1)));
  const h = (k) => { const p = c.pts[Math.max(0, k - 1)], q = c.pts[Math.min(c.pts.length - 1, k + 1)]; return Math.atan2(q[0] - p[0], q[1] - p[1]); };
  const y0 = h(i - 1); let dy = h(i) - y0; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
  return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, yaw: y0 + dy * f };
}
