// v42: znaki drogowe i sygnalizatory (v66: też latarnie, ławki, płoty… – shared/smash.js). Auto je rozbija, po roadsideRepairSec element wraca na miejsce.
import { VEHICLE_BY_ID, vehicleRadius } from '../../shared/vehicles.js';
import { trueSpeed } from './moveGuard.js';
import { smashOf, breaks } from '../../shared/smash.js';

export function init(g) { // numer elementu -> { until, dir, v }
  g.roadBroken = new Map();
  g.map.signDown = (i) => g.roadBroken.has(i); g.map.panelDown = (k) => g.roadBroken.has(smashOf(g.map).fence0 + k); // v66: przez rozbite się przechodzi
}

// Zgłoszenie kierowcy: { i: numer elementu, dir: kierunek upadku }. Serwer sprawdza odległość.
export function hit(g, p, m) {
  const v = p.vehicleId && g.vehicles.get(p.vehicleId), q = smashOf(g.map).items[m.i];
  if (!v || v.driver !== p.id || !q || g.roadBroken.has(q.i)) return;
  const def = VEHICLE_BY_ID[v.def]; if (def.kind !== 'car' && def.kind !== 'moto') return;
  const reach = vehicleRadius(def) + 2 + Math.abs(v.speed || 0) * 0.3; // pozycja auta na serwerze jest o ułamek sekundy starsza
  if (!q.legs.some(([x, z]) => Math.hypot(x - v.x, z - v.z) < reach)) return;
  if (q.min && !breaks(q, trueSpeed(p, v.speed, g.now) + 6, def.mass)) return; // stojące auto niczego nie rozbija (prędkość na serwerze bywa już po zderzeniu)
  const sp = Number.isFinite(m.v) ? Math.max(0, Math.min(70, m.v)) : 0;
  g.roadBroken.set(q.i, { v: q.fly ? Math.round(sp) : 0, until: g.now + g.cfg.roadsideRepairSec, dir: Number.isFinite(m.dir) ? m.dir : v.yaw });
}

export function update(g, now) {
  for (const [i, b] of g.roadBroken) {
    if (b.until > now) continue;
    const q = smashOf(g.map).items[i]; // nie stawiamy słupa w aucie, które tu stoi
    if (![...g.vehicles.values()].some((v) => q.legs.some(([x, z]) => Math.hypot(x - v.x, z - v.z) < vehicleRadius(VEHICLE_BY_ID[v.def]) + 1))) g.roadBroken.delete(i);
  }
}

export const snapshotCommon = (g) => [...g.roadBroken].map(([i, b]) => b.v ? [i, Math.round(b.dir * 100), b.v] : [i, Math.round(b.dir * 100)]);
