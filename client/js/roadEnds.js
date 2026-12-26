// v65: zakończenia dróg. Szosa dochodząca do ulic miasta albo do utwardzonego placu rozszerza się łukami (jak na skrzyżowaniach),
// a droga, która po prostu się kończy, ma półokrągły koniec. Do tego zaokrąglone narożniki asfaltu miast i placów.
import { insetPoly, polyBox, polyDist, blockEdges } from '../../shared/townPlan.js';
import { pointSegDist } from '../../shared/geom.js';
const TOWN_M = 6; // o tyle asfalt miasta wystaje poza osie skrajnych ulic (jak w buildRoads)
const RADIUS = 9, MAX_T = 14;

// Utwardzone obszary: pudełko x0…z1, wysokość y, promień narożników r; miasta mają też obrys poly (v90: shared/townPlan.js).
export function pavedAreas(map) {
  const out = map.towns.map((t) => { const poly = insetPoly(t.outline, -TOWN_M); return { ...polyBox(poly), poly, y: t.plateau + 0.04, r: 12 }; });
  for (const f of map.flats) if (f.paved) out.push({ x0: f.x - f.hw, x1: f.x + f.hw, z0: f.z - f.hd, z1: f.z + f.hd, y: f.y + 0.06, r: 5 });
  return out;
}
const rectAt = (rects, x, z) => rects.find((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && (!q.poly || polyDist(x, z, q.poly) > 0));
// na zewnątrz od krawędzi placu najbliższej punktowi (x, z), który leży tuż za nią
function outward(q, x, z) {
  if (!q.poly) return x <= q.x0 ? [-1, 0] : x >= q.x1 ? [1, 0] : [0, z <= q.z0 ? -1 : 1];
  let best = null; for (const e of blockEdges(q)) { const d = pointSegDist(x, z, e.x, e.z, e.x + e.dx * e.len, e.z + e.dz * e.len); if (!best || d < best[0]) best = [d, e.nx, e.nz]; }
  return best.slice(1);
}

// Obrys prostokąta z zaokrąglonymi narożnikami; narożnik stykający się z innym placem zostaje ostry.
export function roundedOutline(q, rects) {
  const pts = [], e = 0.4;
  if (q.poly) { // v90: narożnik wielokąta to łuk styczny do obu krawędzi
    q.poly.forEach((p, i) => {
      const a = q.poly[(i + q.poly.length - 1) % q.poly.length], b = q.poly[(i + 1) % q.poly.length], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
      const th = Math.acos(Math.max(-1, Math.min(1, ((a[0] - p[0]) * (b[0] - p[0]) + (a[1] - p[1]) * (b[1] - p[1])) / la / lb))), t = Math.min(q.r / Math.tan(th / 2), la * 0.45, lb * 0.45);
      for (let k = 0; k <= 6; k++) { const w = k / 6, u = 1 - w; pts.push([0, 1].map((j) => u * u * (p[j] + (a[j] - p[j]) * t / la) + 2 * u * w * p[j] + w * w * (p[j] + (b[j] - p[j]) * t / lb))); }
    });
    return pts;
  }
  for (const [sx, sz] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
    const cx = sx > 0 ? q.x1 : q.x0, cz = sz > 0 ? q.z1 : q.z0;
    if ([[1, 1], [1, -1], [-1, 1]].some(([a, b]) => rectAt(rects, cx + sx * e * a, cz + sz * e * b))) { pts.push([cx, cz]); continue; }
    const ox = cx - sx * q.r, oz = cz - sz * q.r, a0 = Math.atan2(sx === sz ? sz : 0, sx === sz ? 0 : sx); // od boku, z którego przychodzi obrys
    for (let k = 0; k <= 8; k++) { const a = a0 - (Math.PI / 2) * k / 8; pts.push([ox + Math.cos(a) * q.r, oz + Math.sin(a) * q.r]); }
  }
  return pts;
}

const at = (path, s) => { let i = 1; while (i < path.length - 1 && path[i].s < s) i++; const A = path[i - 1], B = path[i], f = (s - A.s) / (B.s - A.s || 1), m = (k) => A[k] + (B[k] - A[k]) * f; return { s, x: m('x'), z: m('z'), nx: m('nx'), nz: m('nz') }; };
function normals(pts, cx, cz) { // [x, z] -> [x, z, nx, nz] z normalną na zewnątrz łaty; strona wybrana raz dla całej krawędzi
  const n = pts.map((p, k) => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });
  const g = (pts[0][0] - cx) * n[0][0] + (pts[0][1] - cz) * n[0][1] < 0 ? -1 : 1;
  return pts.map(([x, z], k) => [x, z, n[k][0] * g, n[k][1] * g]);
}

// Koniec jednego kawałka drogi. path – punkty {x, z, s, nx, nz}, dir: -1 = początek, 1 = koniec. Zwraca { cut, patch } albo null;
// cut – gdzie urwać wstęgę, patch – łata jak skrzyżowanie: ring (obrys), arcs (krawędzie z linią i poboczem), k(x, z) 0..1 – ile unieść nad plac.
export function roadEnd(path, half, dir, rects) {
  const total = path[path.length - 1].s, end = dir > 0 ? total : 0, E = at(path, end);
  if (!rectAt(rects, E.x, E.z)) { // ślepy koniec: półkole
    const cut = end - dir * half; if (cut < half || cut > total - half) return null;
    const P = at(path, cut), tx = P.nz * dir, tz = -P.nx * dir, arc = [];
    for (let k = 0; k <= 16; k++) { const a = Math.PI * k / 16, c = Math.cos(a) * half, s = Math.sin(a) * half; arc.push([P.x + P.nx * c + tx * s, P.z + P.nz * c + tz * s]); }
    return { cut, patch: { x: P.x, z: P.z, ring: arc, arcs: [normals(arc, P.x, P.z)], k: () => 1 } };
  }
  // środek jezdni przecina krawędź placu w s0
  let a = end, b = end; for (; b >= 0 && b <= total; b -= dir) { const p = at(path, b); if (!rectAt(rects, p.x, p.z)) break; a = b; }
  if (b < 0 || b > total) return null;
  for (let k = 0; k < 12; k++) { const m = (a + b) / 2, p = at(path, m); if (rectAt(rects, p.x, p.z)) a = m; else b = m; }
  const P = at(path, b), ux = -P.nz * dir, uz = P.nx * dir; // u – od placu w głąb drogi
  const sides = [];
  for (const sg of [-1, 1]) {
    const ex = P.x + P.nx * half * sg, ez = P.z + P.nz * half * sg; let d = 25; // krawędź jezdni wchodzi na plac w C
    while (d > -25 && !rectAt(rects, ex + ux * d, ez + uz * d)) d -= 0.1;
    if (d <= -25) return null;
    const C = [ex + ux * d, ez + uz * d], q = rectAt(rects, ...C), o = [C[0] + ux * 0.1, C[1] + uz * 0.1];
    const [fx, fz] = outward(q, ...o); // która krawędź placu
    let vx = -fz, vz = fx; if ((vx * P.nx + vz * P.nz) * sg < 0) { vx = -vx; vz = -vz; }
    const th = Math.acos(Math.max(-1, Math.min(1, ux * vx + uz * vz)));
    let t = Math.min(MAX_T, RADIUS / Math.tan(th / 2)), tv = t;
    while (tv > 0 && !rectAt(rects, C[0] + vx * (tv + 0.5) - fx * 0.5, C[1] + vz * (tv + 0.5) - fz * 0.5)) tv -= 0.25; // plac kończy się wcześniej
    tv = Math.max(0, tv); t = Math.min(t, tv + 5);
    const arc = []; for (let k = 0; k <= 8; k++) { const w = k / 8, e = 1 - w; arc.push([C[0] + ux * t * e * e + vx * tv * w * w, C[1] + uz * t * e * e + vz * tv * w * w]); }
    sides.push({ along: d + t, arc, inn: [arc[8][0] - fx * 0.7, arc[8][1] - fz * 0.7] });
  }
  const s1 = Math.max(sides[0].along, sides[1].along) + 0.3, cut = b - dir * s1;
  if (cut < 2 || cut > total - 2) return null;
  const Q = at(path, cut), mid = at(path, b - dir * s1 * 0.5), edges = sides.map((q, i) => [[Q.x + Q.nx * half * (i ? 1 : -1), Q.z + Q.nz * half * (i ? 1 : -1)], ...q.arc]);
  const dOut = (x, z) => Math.min(...rects.map((q) => (q.poly ? Math.max(0, -polyDist(x, z, q.poly)) : Math.hypot(Math.max(0, q.x0 - x, x - q.x1), Math.max(0, q.z0 - z, z - q.z1)))));
  return { cut, patch: { x: mid.x, z: mid.z, ring: [...edges[0], sides[0].inn, sides[1].inn, ...[...edges[1]].reverse()], arcs: edges.map((e) => normals(e, mid.x, mid.z)), k: (x, z) => Math.min(1, dOut(x, z) / 7) } };
}

// v91: asfalt na placu bazy (yardRoad) jako łata skrzyżowania; yard – zamiast żwirowego pobocza dostaje krawężnik.
export function yardPatch(b) {
  const P = b.yardRoad, n = P.length, side = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; };
  let area = 0; P.forEach((p, i) => { const q = P[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }); const g = area > 0 ? 1 : -1; // normalna na zewnątrz
  const arc = P.map((p, i) => { const a = i ? side(P[i - 1], p) : null, c = i < n - 1 ? side(p, P[i + 1]) : null, x = (a || c)[0] + (c || a)[0], z = (a || c)[1] + (c || a)[1], l = x * x + z * z; return [p[0], p[1], 2 * x / l * g, 2 * z / l * g]; }); // ukos w narożniku
  return { x: P[0][0], z: P[0][1], ring: P, arcs: [arc], yard: true };
}
