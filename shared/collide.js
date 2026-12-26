// v66: zderzenia brył. Wspólne dla fizyki kierowcy (physics.js), pchanych aut na serwerze (vehicles.js) i klienta (game.js).
// Bryła: { x, z, yaw, hw, hl – prostokąt; vx, vz, w – prędkość i obrót (rad/s); m – masa, I – bezwładność }.
// Impuls działa w punkcie styku, więc uderzenie w róg obraca auto, a w środek tylko je pcha.
import { boxHit } from './geom.js';
import { railPush, collidersInBox, heightAt, resolveCircle, DEEP_WATER } from './map.js';
import { vehicleSize } from './vehicles.js';
import { obstaclesAt } from './street.js';

const SPIN_MAX = 5; // rad/s
export const inertiaOf = (m, s) => m * (s.hw * s.hw + s.hl * s.hl) / 3 * 1.3;
export function bodyOf(q, def, size = vehicleSize(def), m = def.mass) { return { x: q.x, z: q.z, yaw: q.yaw, vx: q.vx || 0, vz: q.vz || 0, w: q.w || 0, hw: size.hw, hl: size.hl, m, I: inertiaOf(m, size) }; }

const corners = (b) => { const s = Math.sin(b.yaw), c = Math.cos(b.yaw), out = []; for (const f of [1, -1]) for (const r of [1, -1]) out.push([b.x + s * b.hl * f + c * b.hw * r, b.z + c * b.hl * f - s * b.hw * r]); return out; };
const inside = (b, x, z, e = 0.03) => { const dx = x - b.x, dz = z - b.z, s = Math.sin(b.yaw), c = Math.cos(b.yaw); return Math.abs(dx * s + dz * c) <= b.hl + e && Math.abs(dx * c - dz * s) <= b.hw + e; };
// Środek styku dwóch nachodzących na siebie prostokątów: średnia z rogów leżących w tym drugim.
function contact(a, b, h) {
  let x = 0, z = 0, n = 0;
  for (const [p, q] of [[a, b], [b, a]]) for (const [cx, cz] of corners(p)) if (inside(q, cx, cz)) { x += cx; z += cz; n++; }
  if (n) return [x / n, z / n];
  const s = Math.sin(a.yaw), c = Math.cos(a.yaw), f = -(h.nx * s + h.nz * c), r = -(h.nx * c - h.nz * s); // krzyżujące się boki
  return [a.x + s * a.hl * f + c * a.hw * r, a.z + c * a.hl * f - s * a.hw * r];
}

// Impuls w punkcie (px, pz) wzdłuż normalnej (nx, nz) – od b do a. b = null: ściana. e – sprężystość, mu – tarcie.
// Zmienia prędkości brył; zwraca siłę uderzenia (m/s, prędkość zbliżania), 0 = już się oddalają.
export function hitImpulse(a, b, px, pz, nx, nz, e = 0.2, mu = 0.25) {
  const ax = px - a.x, az = pz - a.z, bx = b ? px - b.x : 0, bz = b ? pz - b.z : 0, ib = b ? 1 / b.m : 0, iI = b ? 1 / b.I : 0;
  const rel = () => [a.vx + a.w * az - (b ? b.vx + b.w * bz : 0), a.vz - a.w * ax - (b ? b.vz - b.w * bx : 0)];
  const push = (dx, dz, j) => {
    a.vx += j * dx / a.m; a.vz += j * dz / a.m; a.w += j * (az * dx - ax * dz) / a.I;
    if (b) { b.vx -= j * dx * ib; b.vz -= j * dz * ib; b.w -= j * (bz * dx - bx * dz) * iI; }
  };
  const eff = (dx, dz) => { const ta = az * dx - ax * dz, tb = bz * dx - bx * dz; return 1 / a.m + ta * ta / a.I + ib + tb * tb * iI; };
  let [rx, rz] = rel(); const vn = rx * nx + rz * nz; if (vn >= 0) return 0;
  const j = -(1 + e) * vn / eff(nx, nz); push(nx, nz, j);
  [rx, rz] = rel(); const tx = -nz, tz = nx, vt = rx * tx + rz * tz, jt = -vt / eff(tx, tz); push(tx, tz, Math.max(-mu * j, Math.min(mu * j, jt)));
  for (const q of b ? [a, b] : [a]) q.w = Math.max(-SPIN_MAX, Math.min(SPIN_MAX, q.w));
  return -vn;
}

// Zderzenie dwóch pojazdów. share – jaką część zachodzenia na siebie oddaje a (reszta b). null = nie dotykają się.
export function hitBodies(a, b, share = 1) {
  const h = boxHit(a, b); if (!h) return null;
  const [px, pz] = contact(a, b, h), av = [a.vx, a.vz], bv = [b.vx, b.vz, b.w];
  a.x += h.nx * h.depth * share; a.z += h.nz * h.depth * share; b.x -= h.nx * h.depth * (1 - share); b.z -= h.nz * h.depth * (1 - share);
  const imp = hitImpulse(a, b, px, pz, h.nx, h.nz);
  return { imp, nx: h.nx, nz: h.nz, px, pz, dv: Math.hypot(a.vx - av[0], a.vz - av[1]), other: { vx: b.vx - bv[0], vz: b.vz - bv[1], w: b.w - bv[2] } };
}

// Pieszy kontra auto: wypycha punkt (x, z) za najbliższą ścianę obrysu z zapasem r. null = nie dotyka.
export function pushFromCar(x, z, car, size, r = 0.4) {
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw), dx = x - car.x, dz = z - car.z, u = dx * c - dz * s, w = dx * s + dz * c, U = size.hw + r, W = size.hl + r;
  if (Math.abs(u) >= U || Math.abs(w) >= W) return null;
  const side = U - Math.abs(u) < W - Math.abs(w), nu = side ? Math.sign(u || 1) * U : u, nw = side ? w : Math.sign(w || 1) * W;
  return { x: car.x + nu * c + nw * s, z: car.z - nu * s + nw * c };
}

// v72: pieszy między autami. Wypycha s = { x, z, vx, vz, speed } z obrysów cars = [{ x, z, yaw, hw, hl, r }] i ze ścian;
// po dwóch przebiegach nie zostaje w aucie, do którego wepchnęło go sąsiednie. Gdy miejsca brak (auto tuż przy ścianie),
// wraca do from. Prędkość „w głąb” auta znika, więc postać staje przed nim, zamiast biec w miejscu z nogami w masce.
export const NPC_CAR_GAP = 0.6; // m od blachy auta NPC do środka postaci – mieszczą się wykrok i ręce z bronią
export function keepOut(map, s, from, cars, wallR = 0.5) {
  let hit = false;
  for (let it = 0; it < 3; it++) {
    let moved = false;
    for (const c of cars) {
      const q = pushFromCar(s.x, s.z, c, c, c.r); if (!q) continue;
      const dx = q.x - s.x, dz = q.z - s.z, d = Math.hypot(dx, dz); if (d < 1e-6) continue;
      const vn = ((s.vx || 0) * dx + (s.vz || 0) * dz) / d;
      if (vn < 0) { s.vx -= vn * dx / d; s.vz -= vn * dz / d; s.speed = Math.hypot(s.vx, s.vz); }
      s.x = q.x; s.z = q.z; hit = moved = true;
    }
    const w = resolveCircle(map, s.x, s.z, wallR, s.y + 0.5); s.x = w.x; s.z = w.z;
    if (!moved) return hit;
  }
  const inCar = (p) => cars.some((c) => pushFromCar(p.x, p.z, c, c, c.r - 0.05));
  if (inCar(s) && !inCar(from)) { s.x = from.x; s.z = from.z; s.vx = s.vz = s.speed = 0; }
  return hit;
}

// Bryła kontra świat: ściany, płoty, skały, drzewa, wiaty i słupy, barierki mostów. y – wysokość kół.
// Zwraca { imp, nx, nz } (najmocniejsze uderzenie) albo null.
const _box = { x: 0, z: 0, yaw: 0, hw: 0, hl: 0 };
export function hitWorld(map, b, y, e = 0.15) {
  const R = Math.hypot(b.hw, b.hl); let best = null;
  const hit = (box) => {
    const h = boxHit(b, box); if (!h) return;
    const [px, pz] = contact(b, box, h); b.x += h.nx * h.depth; b.z += h.nz * h.depth;
    const imp = hitImpulse(b, null, px, pz, h.nx, h.nz, e); if (!best || imp > best.imp) best = { imp, nx: h.nx, nz: h.nz };
  };
  for (let it = 0; it < 2; it++) {
    for (const c of collidersInBox(map, b.x - R, b.z - R, b.x + R, b.z + R)) {
      if (c.maxX < b.x - R || c.minX > b.x + R || c.maxZ < b.z - R || c.minZ > b.z + R || c.lintel || y > c.y0 + c.h || (c.floating && y + 1.4 < c.y0) || (c.panel != null && map.panelDown?.(c.panel))) continue;
      if (c.o) { obstacleBox(c.o, _box); hit(_box); continue; }
      _box.x = (c.minX + c.maxX) / 2; _box.z = (c.minZ + c.maxZ) / 2; _box.yaw = 0; _box.hw = (c.maxX - c.minX) / 2; _box.hl = (c.maxZ - c.minZ) / 2; hit(_box);
    }
    for (const o of nearObstacles(map, b, R)) if (o.car && y <= o.top && y + 1.4 >= o.y0) { obstacleBox(o, _box); hit(_box); }
  }
  // barierki mostów i krawędź mapy: koła na obu końcach auta
  for (const k of [1, -1]) {
    const d = (b.hl - b.hw) * k, x = b.x + Math.sin(b.yaw) * d, z = b.z + Math.cos(b.yaw) * d, q = railPush(map, x, z, b.hw, y); if (!q.hit) continue;
    b.x += q.x - x; b.z += q.z - z; if (!q.nx && !q.nz) { b.vx = b.vz = b.w = 0; continue; }
    const imp = hitImpulse(b, null, q.x - q.nx * b.hw, q.z - q.nz * b.hw, q.nx, q.nz, e); if (!best || imp > best.imp) best = { imp, nx: q.nx, nz: q.nz };
  }
  return best;
}
const _near = new Set();
export function nearObstacles(map, b, R) {
  _near.clear(); for (const i of [-1, 1]) for (const j of [-1, 1]) { const l = obstaclesAt(map, b.x + i * R, b.z + j * R); if (l) for (const o of l) if (Math.abs(o.x - b.x) < R + o.hw + o.hd && Math.abs(o.z - b.z) < R + o.hw + o.hd) _near.add(o); }
  return [..._near];
}
export function obstacleBox(o, out = {}) { out.x = o.x; out.z = o.z; out.yaw = Math.atan2(o.s, o.c); out.hw = o.hw; out.hl = o.hd; return out; }

// Auto bez kierowcy, które ktoś pchnął: sunie na zablokowanych kołach, obraca się i zatrzymuje. q = { x, z, yaw, vx, vz, w }.
// Ten sam wzór liczy serwer i (od razu, bez czekania na serwer) klient, który uderzył. Zwraca false, gdy auto już stoi.
const SLIDE_DEC = 6.5;
export function slideStep(map, q, def, dt) {
  const n = Math.max(1, Math.ceil(dt / 0.0251)), h = dt / n;
  for (let i = 0; i < n; i++) {
    const v = Math.hypot(q.vx, q.vz), k = v > 0 ? Math.max(0, 1 - SLIDE_DEC * h / v) : 0;
    q.vx *= k; q.vz *= k; q.w *= Math.max(0, 1 - 2.2 * h - (Math.abs(q.w) > 0 ? 0.9 * h / Math.abs(q.w) : 0));
    if (!q.vx && !q.vz && Math.abs(q.w) < 0.02) { q.vx = q.vz = q.w = 0; return false; }
    const b = bodyOf(q, def); b.x += q.vx * h; b.z += q.vz * h; b.yaw += q.w * h;
    const y = heightAt(map, q.x, q.z), y2 = heightAt(map, b.x, b.z);
    if (y2 < Math.max(DEEP_WATER, -0.4) || y - y2 > 1.5) { q.vx = q.vz = q.w = 0; return false; } // brzeg wody albo urwisko: dalej się nie zsunie
    hitWorld(map, b, y + 0.5); q.x = b.x; q.z = b.z; q.yaw = b.yaw; q.vx = b.vx; q.vz = b.vz; q.w = b.w;
  }
  return true;
}
