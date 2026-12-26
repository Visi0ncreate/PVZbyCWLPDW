// v66: rzeczy, które auto może rozbić: znaki i światła (od v42), latarnie, ławki, kosze, hydranty, donice… i przęsła płotów.
// Jedna wspólna lista dla serwera i klienta; przez sieć idą numery: najpierw roadside.js, potem rekwizyty ulic, na końcu przęsła.
import { roadsideOf } from './roadside.js';
import { streetPropsOf, footObstacles, SMASH } from './street.js';
import { hitImpulse, inertiaOf, nearObstacles, obstacleBox } from './collide.js';
import { boxHit } from './geom.js';
import { collidersInBox, resolveCircle } from './map.js';

// Przęsła płotów wg stylu: min – od jakiej prędkości uderzenia (m/s) auto o masie 1,1 je łamie, w – ile waży (masa auta ≈ 1).
const FENCE = [{ min: 3.5, w: 0.05 }, { min: 4, w: 0.07 }, { min: 5, w: 0.1 }, { min: 8, w: 0.3 }, { min: 4, w: 0.06 }];
const cache = new WeakMap();
// Element: { i, kind, x, y, z – oś upadku, yaw, legs, min, w, fly – odlatuje zamiast się przewrócić, h – wysokość, seg – przęsło }
export function smashOf(map) { map = map.root || map; if (!cache.has(map)) cache.set(map, build(map)); return cache.get(map); }
function build(map) {
  const items = roadsideOf(map).items.map((q) => ({ ...q, min: 0, w: 0.03, h: 3 })), P = streetPropsOf(map);
  for (const [k, ids] of Object.entries(P.ids)) {
    const S = SMASH[k]; if (!S) continue; const a = P.put[k];
    ids.forEach((id, n) => { items[id] = { i: id, kind: k, x: a[n * 4], y: a[n * 4 + 1], z: a[n * 4 + 2], yaw: a[n * 4 + 3], ox: 0, oz: 0, ...S }; });
  }
  for (const o of footObstacles(map).list) { const q = o.sign >= 0 && items[o.sign]; if (q && q.i >= P.base && !q.legs) { q.ox = q.x; q.oz = q.z; q.x = o.x; q.z = o.z; q.legs = [[o.x, o.z]]; } } // środek bryły, a nie słupa obok
  const fence0 = items.length;
  for (const [k, p] of map.fencePanels.entries()) {
    const x = (p.x0 + p.x1) / 2, z = (p.z0 + p.z1) / 2;
    items.push({ i: fence0 + k, kind: 'fence', x, y: p.y, z, yaw: Math.atan2(p.z0 - p.z1, p.x1 - p.x0), legs: [[p.x0, p.z0], [x, z], [p.x1, p.z1]], h: 1.3, panel: k, ...FENCE[p.style] });
  }
  return { items, fence0, base: P.base };
}

// Czy uderzenie v (m/s) wystarczy, żeby rozbić element q autem o masie m (liczy się energia).
export const breaks = (q, v, m) => v * Math.sqrt(m / 1.1) >= q.min;

// Auto (bryła b) kontra rzeczy do rozbicia, przed zwykłymi zderzeniami (znaki i światła osobno: game.js knockSigns). on(q, kierunek, prędkość) – element się rozbił.
// Za wolno: rzecz stoi i zatrzymuje auto. Zwraca siłę uderzenia, która uszkadza auto (znaki i drobiazgi: 0).
const _b = {};
export function smashThings(map, b, y, on) {
  const { items, fence0, base } = smashOf(map), R = Math.hypot(b.hw, b.hl); let hurt = 0;
  const touch = (q, box) => {
    const h = boxHit(b, box); if (!h) return;
    const sp = Math.hypot(b.vx, b.vz), at = nearestOn(box, b), vn = -(b.vx * h.nx + b.vz * h.nz);
    if (vn > 0 && breaks(q, vn, b.m)) {
      const B = { x: at[0], z: at[1], vx: 0, vz: 0, w: 0, m: q.w, I: inertiaOf(q.w, { hw: 1, hl: 1 }) }, vx = b.vx, vz = b.vz;
      hitImpulse(b, B, at[0], at[1], h.nx, h.nz, 0.05, 0.1);
      const dv = Math.hypot(b.vx - vx, b.vz - vz); if (q.w >= 0.1) hurt = Math.max(hurt, dv * 1.5);
      on(q, Math.atan2(vx, vz), sp);
    } else {
      b.x += h.nx * h.depth; b.z += h.nz * h.depth; hurt = Math.max(hurt, hitImpulse(b, null, at[0], at[1], h.nx, h.nz, 0.1));
    }
  };
  for (const o of nearObstacles(map, b, R)) {
    const q = o.sign >= base && items[o.sign]; if (!q || map.signDown?.(q.i) || y > o.top || y + 1.4 < o.y0) continue;
    touch(q, obstacleBox(o, _b));
  }
  for (const c of collidersInBox(map, b.x - R, b.z - R, b.x + R, b.z + R)) {
    if (c.panel == null || map.panelDown?.(c.panel) || y > c.y0 + c.h || y + 1.4 < c.y0) continue;
    if (c.o) { touch(items[fence0 + c.panel], obstacleBox(c.o, _b)); continue; }
    _b.x = (c.minX + c.maxX) / 2; _b.z = (c.minZ + c.maxZ) / 2; _b.yaw = 0; _b.hw = (c.maxX - c.minX) / 2; _b.hl = (c.maxZ - c.minZ) / 2;
    touch(items[fence0 + c.panel], _b);
  }
  return hurt;
}
const nearestOn = (box, b) => { const x = b.x + Math.sin(b.yaw) * b.hl * 0.9, z = b.z + Math.cos(b.yaw) * b.hl * 0.9; return [Math.max(box.x - box.hw, Math.min(box.x + box.hw, x)), Math.max(box.z - box.hl, Math.min(box.z + box.hl, z))]; };

// Gdzie wyląduje odrzucony element (q.fly): zależy tylko od kierunku i prędkości, więc u każdego gracza leży tak samo.
export function flyTo(map, q, dir, v) {
  const d = Math.min(11, v * q.fly), r = resolveCircle(map, q.x, q.z, 0.3, q.y + 0.6).hit ? 0 : d; let k = 0;
  for (let s = 0.5; s <= r; s += 0.5) { if (resolveCircle(map, q.x + Math.sin(dir) * s, q.z + Math.cos(dir) * s, 0.3, q.y + 0.6).hit) break; k = s; }
  return { x: q.x + Math.sin(dir) * k, z: q.z + Math.cos(dir) * k, d: k };
}
