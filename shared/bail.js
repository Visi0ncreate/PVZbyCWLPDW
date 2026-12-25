// v68: wysiadanie przy drzwiach swojego fotela, dojście do drzwi dookoła auta i wyskakiwanie z jadącego auta.
// Wspólne dla serwera (miejsce, obrażenia, toczenie się auta) i klienta (bieg do drzwi, animacje, podpowiedź).
import { seatPos, vehicleSize } from './vehicles.js';

export const BAIL_MIN = 5;      // m/s (18 km/h) – wolniej wysiada się normalnie
export const DOOR_GAP = 0.6;    // m od boku nadwozia do stojącego człowieka
const GRACE = 4, LIN = 0.6, SQ = 0.028;
// Obrażenia za wyskok: 50 km/h ≈ 9, 100 ≈ 30, 150 ≈ 62, 200 ≈ 105 HP.
export function bailDamage(speed) { const v = Math.abs(speed); return v < BAIL_MIN ? 0 : Math.round(LIN * (v - GRACE) + SQ * (v - GRACE) ** 2); }
// Koziołkowanie po wyskoku: ile trwa i z jaką prędkością (część prędkości auta + odbicie w bok). side: 1 = w lewo od auta.
export const bailTime = (speed) => Math.min(1.7, 0.85 + Math.abs(speed) * 0.018);
export function bailVelocity(speed, yaw, side) {
  const s = Math.sin(yaw), c = Math.cos(yaw), f = Math.sign(speed) * Math.min(24, Math.abs(speed) * 0.6), l = 2.4 * side;
  return { vx: s * f + c * l, vz: c * f - s * l };
}
// Prędkość ciała w chwili t koziołka (0..1): wytraca się do zera, zanim postać wstanie.
export const bailFade = (t) => { const k = Math.max(0, 1 - t / 0.8); return k; };

// Auto bez kierowcy: hamuje toczeniem i skrzynią. Z 50 km/h staje po ok. 14 m, ze 100 km/h po ok. 45 m.
export const coastSpeed = (v, dt) => Math.sign(v) * Math.max(0, Math.abs(v) - (5 + 0.2 * Math.abs(v)) * dt);

// Układ auta: l – w lewo, f – do przodu.
export function toCar(v, x, z) { const dx = x - v.x, dz = z - v.z, s = Math.sin(v.yaw), c = Math.cos(v.yaw); return { l: c * dx - s * dz, f: s * dx + c * dz }; }
export function fromCar(v, l, f) { const s = Math.sin(v.yaw), c = Math.cos(v.yaw); return { x: v.x + c * l + s * f, z: v.z - s * l + c * f }; }
export const seatSide = (seat) => (seat % 2 ? -1 : 1);
// Gdzie stoi człowiek przy drzwiach fotela seat; side – strona auta (domyślnie strona fotela).
export function doorSpot(def, seat, side = def.kind === 'moto' ? 1 : seatSide(seat)) {
  const S = seatPos(def, seat), { hw } = vehicleSize(def);
  return { l: side * (hw + DOOR_GAP), f: S ? S.f + 0.2 : 0 };
}
// Droga z miejsca from do miejsca to przy boku auta, dookoła nadwozia: lista punktów w układzie auta (bez from).
export function pathToDoor(def, from, to) {
  const { hw, hl } = vehicleSize(def), side = Math.sign(to.l) || 1, cl = hw + DOOR_GAP + 0.05, cf = hl + DOOR_GAP + 0.05;
  if (from.l * side >= hw + 0.35) return [to];
  const via = (e) => (from.l * side <= -(hw - 0.05) && from.f * e < hl + 0.4 ? [{ l: -side * cl, f: e * cf }, { l: side * cl, f: e * cf }, to] : [{ l: side * cl, f: e * cf }, to]);
  if (Math.abs(from.l) < hw + 0.35 && Math.abs(from.f) >= hl) return via(Math.sign(from.f));
  const a = via(1), b = via(-1);
  return pathLen(from, a) <= pathLen(from, b) ? a : b;
}
export function pathLen(from, path) { let n = 0, p = from; for (const q of path) { n += Math.hypot(q.l - p.l, q.f - p.f); p = q; } return n; }
// Punkt na drodze po przejściu d metrów i kierunek ruchu.
export function pathAt(from, path, d) {
  let p = from;
  for (const q of path) { const n = Math.hypot(q.l - p.l, q.f - p.f); if (d < n) return { l: p.l + (q.l - p.l) * d / n, f: p.f + (q.f - p.f) * d / n, dl: q.l - p.l, df: q.f - p.f }; d -= n; p = q; }
  return { l: p.l, f: p.f, dl: 0, df: 0 };
}
