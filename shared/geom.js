// Drobne narzędzia matematyczne współdzielone przez serwer i klienta.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
export const dist = (ax, az, bx, bz) => Math.sqrt(dist2(ax, az, bx, bz));

export function wrapAngle(a) {
  if (!(Math.abs(a) < 1e4)) return Number.isFinite(a) ? Math.atan2(Math.sin(a), Math.cos(a)) : 0; // v88: ogromny kąt zawiesiłby pętlę
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Odległość punktu od odcinka (2D, płaszczyzna XZ).
export function pointSegDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const len2 = vx * vx + vz * vz;
  let t = len2 > 0 ? ((px - ax) * vx + (pz - az) * vz) / len2 : 0;
  t = clamp(t, 0, 1);
  return dist(px, pz, ax + vx * t, az + vz * t);
}

// Przecięcie promienia z kulą. Zwraca t (odległość) lub -1.
export function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const lx = cx - ox, ly = cy - oy, lz = cz - oz;
  const tca = lx * dx + ly * dy + lz * dz;
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
  const r2 = r * r;
  if (d2 > r2) return -1;
  const thc = Math.sqrt(r2 - d2);
  let t = tca - thc;
  if (t < 0) t = tca + thc;
  return t >= 0 ? t : -1;
}

// v20b: przecięcie promienia z pionową kapsułą (oś od y=ya do y=yb, promień r) – hitbox postaci.
// Kierunek (dx,dy,dz) znormalizowany. Zwraca najbliższe t >= 0 albo -1.
export function rayCapsuleY(ox, oy, oz, dx, dy, dz, cx, ya, yb, cz, r) {
  let best = -1;
  const take = (t) => { if (t >= 0 && (best < 0 || t < best)) best = t; };
  // walec (bez denek)
  const px = ox - cx, pz = oz - cz, a = dx * dx + dz * dz;
  if (a > 1e-9) {
    const b = px * dx + pz * dz, c = px * px + pz * pz - r * r, disc = b * b - a * c;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      for (const t of [(-b - sq) / a, (-b + sq) / a]) { const y = oy + dy * t; if (t >= 0 && y >= ya && y <= yb) { take(t); break; } }
    }
  }
  // półkule na końcach
  take(raySphere(ox, oy, oz, dx, dy, dz, cx, ya, cz, r));
  take(raySphere(ox, oy, oz, dx, dy, dz, cx, yb, cz, r));
  return best;
}

// Przecięcie promienia z prostopadłościanem (AABB). Zwraca t wejścia lub -1.
export function rayAabb(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ) {
  let tmin = -Infinity, tmax = Infinity;
  const o = [ox, oy, oz], d = [dx, dy, dz], mn = [minX, minY, minZ], mx = [maxX, maxY, maxZ];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < mn[i] || o[i] > mx[i]) return -1;
    } else {
      let t1 = (mn[i] - o[i]) / d[i], t2 = (mx[i] - o[i]) / d[i];
      if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  if (tmax < 0) return -1;
  return tmin >= 0 ? tmin : 0;
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
// Kierunek z wektora ruchu. Konwencja mapy: -Z = północ (baza złodziei), +X = wschód.
export function compassFromVec(vx, vz) {
  const ang = Math.atan2(vx, -vz); // 0 = N, rośnie zgodnie z ruchem wskazówek
  const idx = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
  return COMPASS[idx];
}
export const COMPASS_PL = { N: 'północ', NE: 'północny wschód', E: 'wschód', SE: 'południowy wschód', S: 'południe', SW: 'południowy zachód', W: 'zachód', NW: 'północny zachód' };

// v34: czy dwie postacie / rzeczy są na tym samym poziomie (piętra wieżowca, piwnica, pomost billboardu)
export const LEVEL_DY = 2.5;
export const sameFloor = (a, b) => a.y == null || b.y == null || Math.abs(a.y - b.y) <= LEVEL_DY;

// stałe "losowe" cechy obiektu z jego id (każdy klient widzi to samo)
export const hb = (id, k) => { let h = Math.imul((id + 1) * 374761393 ^ (k + 7) * 668265263, 0x5bd1e995) >>> 0; h ^= h >>> 15; h = Math.imul(h, 0x27d4eb2d) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };

// v42: zderzenie dwóch obróconych prostokątów { x, z, yaw, hw, hl } (hl – połowa długości wzdłuż przodu, hw – połowa szerokości).
// Zwraca { nx, nz, depth } – najkrótsze wypchnięcie a z b – albo null.
export function boxHit(a, b) {
  const dx = a.x - b.x, dz = a.z - b.z, sa = Math.sin(a.yaw), ca = Math.cos(a.yaw), sb = Math.sin(b.yaw), cb = Math.cos(b.yaw);
  if (Math.hypot(dx, dz) > Math.hypot(a.hw, a.hl) + Math.hypot(b.hw, b.hl)) return null;
  let best = null;
  for (const [ux, uz] of [[sa, ca], [ca, -sa], [sb, cb], [cb, -sb]]) {
    const ra = a.hl * Math.abs(sa * ux + ca * uz) + a.hw * Math.abs(ca * ux - sa * uz), rb = b.hl * Math.abs(sb * ux + cb * uz) + b.hw * Math.abs(cb * ux - sb * uz);
    const d = dx * ux + dz * uz, depth = ra + rb - Math.abs(d); if (depth <= 0) return null;
    if (!best || depth < best.depth) best = { nx: d < 0 ? -ux : ux, nz: d < 0 ? -uz : uz, depth };
  }
  return best;
}

// ------------------------------------------------------------------ v90: bryły obrócone o dowolny kąt
// Budynek przy skośnej ulicy ma pole ry (obrót wokół środka, jak rotation.y w three.js), a wymiary w × d i facing w swoim układzie.
// Kolizja takiego budynku ma zwykłe pudełko minX…maxZ (do szybkiego odrzucania) i dokładny obrys o = { x, z, hw, hd, c, s }.
export const toBox = (o, x, z) => { const dx = x - o.x, dz = z - o.z; return [dx * o.c - dz * o.s, dx * o.s + dz * o.c]; };
export const fromBox = (o, u, v) => [o.x + u * o.c + v * o.s, o.z - u * o.s + v * o.c];
export function inBuilding(b, x, z, m = 0) { // punkt w obrysie budynku powiększonym o m
  let u = x - b.x, v = z - b.z;
  if (b.ry) { const c = Math.cos(b.ry), s = Math.sin(b.ry), k = u * c - v * s; v = u * s + v * c; u = k; }
  return Math.abs(u) < b.w / 2 + m && Math.abs(v) < b.d / 2 + m;
}
export function frontOf(b) { const [fx, fz] = b.facing; if (!b.ry) return b.facing; const c = Math.cos(b.ry), s = Math.sin(b.ry); return [fx * c + fz * s, fz * c - fx * s]; } // front w świecie
export function buildingBox(b) { // pudełko { hw, hd } w osiach świata
  const c = Math.abs(Math.cos(b.ry || 0)), s = Math.abs(Math.sin(b.ry || 0)); return { hw: (b.w * c + b.d * s) / 2, hd: (b.w * s + b.d * c) / 2 };
}
export function buildingCorners(b, m = 0) { const o = { x: b.x, z: b.z, c: Math.cos(b.ry || 0), s: Math.sin(b.ry || 0) }, w = b.w / 2 + m, d = b.d / 2 + m; return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]) => fromBox(o, u, v)); }
// Promień kontra kolizja mapy (prosta albo obrócona). Zwraca t wejścia lub -1.
export function rayCollider(ox, oy, oz, dx, dy, dz, c, m = 0) {
  const o = c.o; if (!o) return rayAabb(ox, oy, oz, dx, dy, dz, c.minX - m, c.y0, c.minZ - m, c.maxX + m, c.y0 + c.h, c.maxZ + m);
  const [u, v] = toBox(o, ox, oz);
  return rayAabb(u, oy, v, dx * o.c - dz * o.s, dy, dx * o.s + dz * o.c, -o.hw - m, c.y0, -o.hd - m, o.hw + m, c.y0 + c.h, o.hd + m);
}
