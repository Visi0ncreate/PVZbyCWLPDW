// v42: znaki drogowe i sygnalizatory. Auto je przewraca (bez uszkodzeń auta), po roadsideRepairSec element wraca na miejsce.
import { VEHICLE_BY_ID, vehicleRadius } from '../../shared/vehicles.js';
import { roadsideOf } from '../../shared/roadside.js';

export function init(g) { g.roadBroken = new Map(); } // numer elementu -> { until, dir }

// Zgłoszenie kierowcy: { i: numer elementu, dir: kierunek upadku }. Serwer sprawdza odległość.
export function hit(g, p, m) {
  const v = p.vehicleId && g.vehicles.get(p.vehicleId), q = roadsideOf(g.map).items[m.i];
  if (!v || v.driver !== p.id || !q || g.roadBroken.has(q.i)) return;
  const def = VEHICLE_BY_ID[v.def]; if (def.kind !== 'car' && def.kind !== 'moto') return;
  const reach = vehicleRadius(def) + 2 + Math.abs(v.speed || 0) * 0.3; // pozycja auta na serwerze jest o ułamek sekundy starsza
  if (!q.legs.some(([x, z]) => Math.hypot(x - v.x, z - v.z) < reach)) return;
  g.roadBroken.set(q.i, { until: g.now + g.cfg.roadsideRepairSec, dir: Number.isFinite(m.dir) ? m.dir : v.yaw });
}

export function update(g, now) {
  for (const [i, b] of g.roadBroken) {
    if (b.until > now) continue;
    const q = roadsideOf(g.map).items[i]; // nie stawiamy słupa w aucie, które tu stoi
    if (![...g.vehicles.values()].some((v) => q.legs.some(([x, z]) => Math.hypot(x - v.x, z - v.z) < vehicleRadius(VEHICLE_BY_ID[v.def]) + 1))) g.roadBroken.delete(i);
  }
}

export const snapshotCommon = (g) => [...g.roadBroken].map(([i, b]) => [i, Math.round(b.dir * 100)]);
