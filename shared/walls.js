// v88/v90: czy ruch przechodzi przez mur. Serwer sprawdza tym pozycje graczy (moveGuard.js), a fizyka pieszego własny krok (physics.js),
// więc uczciwy gracz wciśnięty między mebel a cienką ścianę nie wyląduje po jej drugiej stronie i serwer nie musi go cofać.
import { collidersInBox } from './map.js';
import { toBox } from './geom.js';

// Czy odcinek a→b (na wysokości stóp ya, yb) przechodzi przez mur? Liczą się tylko wysokie, stałe bryły. Róg jest lekko
// ścięty, a kto już stoi w środku bryły, może z niej wyjść, więc nikt nie utknie.
export function throughWall(map, ax, az, ya, bx, bz, yb, car = false) {
  if (ax === bx && az === bz) return false;
  const top = Math.max(ya, yb), low = Math.min(ya, yb);
  for (const c of collidersInBox(map, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz))) {
    if (c.tree || c.fence || c.lintel || c.panel != null || c.sign >= 0 || c.h < 2 || top + 1.5 > c.y0 + c.h || low + 1.4 < c.y0) continue;
    const k = car ? 0.3 : 0.2, m = car ? 0.5 : 0.1;
    if (c.o) { const o = c.o, [au, av] = toBox(o, ax, az), [bu, bv] = toBox(o, bx, bz); if (crosses(au, av, bu, bv, m - o.hw, m - o.hd, o.hw - m, o.hd - m)) return true; continue; } // v90: budynek obrócony
    const w = c.maxX - c.minX, d = c.maxZ - c.minZ, sx = Math.min(m, w * k), sz = Math.min(m, d * k);
    if (crosses(ax, az, bx, bz, c.minX + sx, c.minZ + sz, c.maxX - sx, c.maxZ - sz)) return true;
  }
  return false;
}
function crosses(ax, az, bx, bz, x0, z0, x1, z1) {
  if (ax > x0 && ax < x1 && az > z0 && az < z1) return false;
  let t0 = 0, t1 = 1;
  for (const [o, d, lo, hi] of [[ax, bx - ax, x0, x1], [az, bz - az, z0, z1]]) {
    if (Math.abs(d) < 1e-9) { if (o <= lo || o >= hi) return false; continue; }
    const a = (lo - o) / d, b = (hi - o) / d;
    t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    if (t0 >= t1) return false;
  }
  return true;
}
