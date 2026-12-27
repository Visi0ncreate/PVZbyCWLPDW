// Trasa do miejsca klikniętego na mapie: sieć dróg (ta sama co dla aut NPC + dojazdy do baz i błotnista droga)
// i najkrótsza droga po niej. Same obliczenia, bez DOM – importy względne, żeby test wczytał ten plik w Node.
import { trafficOf } from '../../shared/traffic.js';
import { isDeepWater } from '../../shared/map.js';

const OFF = 2.2;      // metr na przełaj „kosztuje” tyle co 2,2 m drogą, a powyżej 120 m jeszcze więcej
const WET = 25;       // …a metr przez wodę tyle, żeby raczej jechać mostem
const NEAR = 8;       // ile najbliższych odcinków dróg brać pod uwagę jako wjazd i zjazd
const TAU = Math.PI * 2;
const cache = new WeakMap();

// Rzut punktu na odcinek: ułamek długości, miejsce i odległość.
function project(s, x, z) {
  const vx = s.b.x - s.a.x, vz = s.b.z - s.a.z, u = Math.max(0, Math.min(1, ((x - s.a.x) * vx + (z - s.a.z) * vz) / (vx * vx + vz * vz || 1)));
  const px = s.a.x + vx * u, pz = s.a.z + vz * u;
  return { s, u, x: px, z: pz, d: Math.hypot(x - px, z - pz) };
}

export function roadGraph(map) {
  map = map.root || map; let g = cache.get(map); if (g) return g;
  const t = trafficOf(map), nodes = t.nodes.map((n) => ({ x: n.x, z: n.z, round: n.round || null }));
  let segs = t.edges.map((e) => ({ a: nodes[e.a.id], b: nodes[e.b.id], w: e.w }));
  const add = (x, z) => { const n = { x, z, round: null }; nodes.push(n); return n; };
  const seg = (a, b, w) => segs.push({ a, b, w });
  // boczna droga: jej początek wpina się w najbliższy odcinek (dzieli go)
  const spur = (pts, w) => {
    const [x, z] = pts[0], p = segs.map((s) => project(s, x, z)).reduce((m, q) => (q.d < m.d ? q : m));
    let n = p.u < 0.001 ? p.s.a : p.u > 0.999 ? p.s.b : null;
    if (!n) { n = add(p.x, p.z); segs = segs.filter((s) => s !== p.s); seg(p.s.a, n, p.s.w); seg(n, p.s.b, p.s.w); }
    for (const q of pts) if (Math.hypot(q[0] - n.x, q[1] - n.z) > 1) { const m = add(...q); seg(n, m, w); n = m; }
  };
  for (const r of map.roads) if (r.kind === 'base') spur([[r.bx, r.bz], [r.ax, r.az]], r.w);
  if (map.lysy?.mud) spur(map.lysy.mud, 6);
  nodes.forEach((n, i) => { n.id = i; n.arms = []; });
  for (const s of segs) { s.len = Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z); s.a.arms.push([s, s.b]); s.b.arms.push([s, s.a]); }
  g = { nodes, segs }; cache.set(map, g); return g;
}

// Koszt przejścia na przełaj w linii prostej.
function offRoad(map, ax, az, bx, bz) {
  const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 12); let wet = 0;
  for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; if (isDeepWater(map, ax + (bx - ax) * f, az + (bz - az) * f)) wet++; }
  return L * OFF + Math.max(0, L - 120) * 5 + (n ? wet / n : 0) * L * WET;
}

// Wjazdy na drogę z danego miejsca. Kto stoi na jezdni, nie „dojeżdża” do jej środka.
function ramps(map, g, x, z) {
  return g.segs.map((s) => project(s, x, z)).sort((p, q) => p.d - q.d).slice(0, NEAR)
    .map((p) => { p.on = p.d < p.s.w / 2 + 1.5; p.cost = p.on ? p.d : offRoad(map, x, z, p.x, p.z); return p; });
}

// Przez rondo jedzie się wokół wyspy (przeciwnie do wskazówek zegara), a nie przez jej środek.
function around(n, from, to) {
  const q = n.round, a0 = Math.atan2(from[1] - q.z, from[0] - q.x), a1 = Math.atan2(to[1] - q.z, to[0] - q.x), sweep = (((a0 - a1) % TAU) + TAU) % TAU, m = Math.max(1, Math.ceil(sweep / 0.35)), out = [];
  for (let i = 0; i <= m; i++) { const a = a0 - sweep * i / m; out.push([q.x + Math.cos(a) * q.lane, q.z + Math.sin(a) * q.lane]); }
  return out;
}

// Trasa z (ax, az) do (bx, bz): { pts, len, i0, i1 }. Punkty od i0 do i1 leżą na drogach, reszta to dojście na przełaj.
// i0 = i1 = null: cała trasa w linii prostej (blisko, przez pole albo gdy nie ma po co wracać na drogę).
export function findRoute(map, ax, az, bx, bz) {
  const g = roadGraph(map), S = ramps(map, g, ax, az), E = ramps(map, g, bx, bz), N = g.nodes.length;
  const cost = new Float64Array(N).fill(Infinity), prev = new Array(N).fill(null), src = new Array(N).fill(null), done = new Uint8Array(N);
  for (const p of S) for (const [n, l] of [[p.s.a, p.u * p.s.len], [p.s.b, (1 - p.u) * p.s.len]]) if (p.cost + l < cost[n.id]) { cost[n.id] = p.cost + l; src[n.id] = p; }
  for (;;) {
    let k = -1; for (let i = 0; i < N; i++) if (!done[i] && cost[i] < Infinity && (k < 0 || cost[i] < cost[k])) k = i;
    if (k < 0) break;
    done[k] = 1;
    for (const [s, o] of g.nodes[k].arms) if (cost[k] + s.len < cost[o.id]) { cost[o.id] = cost[k] + s.len; prev[o.id] = g.nodes[k]; src[o.id] = src[k]; }
  }
  let best = { c: offRoad(map, ax, az, bx, bz) };
  for (const e of E) {
    for (const [n, l] of [[e.s.a, e.u * e.s.len], [e.s.b, (1 - e.u) * e.s.len]]) if (cost[n.id] + l + e.cost < best.c) best = { c: cost[n.id] + l + e.cost, n, e, p: src[n.id] };
    for (const p of S) if (p.s === e.s) { const c = p.cost + Math.abs(p.u - e.u) * p.s.len + e.cost; if (c < best.c) best = { c, n: null, e, p }; } // ten sam odcinek
  }
  const pts = [[ax, az]]; let i0 = null, i1 = null;
  if (best.e) {
    const { p, e } = best, mid = [], chain = [];
    for (let n = best.n; n; n = prev[n.id]) chain.unshift(n);
    if (!p.on) mid.push([p.x, p.z]);
    const last = e.on ? [bx, bz] : [e.x, e.z];
    chain.forEach((n, i) => { if (n.round) { const f = mid[mid.length - 1] || pts[0], t = chain[i + 1] ? [chain[i + 1].x, chain[i + 1].z] : last; mid.push(...around(n, f, t)); } else mid.push([n.x, n.z]); });
    if (!e.on) mid.push(last);
    i0 = p.on ? 0 : 1; pts.push(...mid); i1 = e.on ? pts.length : pts.length - 1;
  }
  pts.push([bx, bz]);
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return { pts, len, i0, i1 };
}

export const distText = (m) => (m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : Math.max(10, Math.round(m / 10) * 10) + ' m');
