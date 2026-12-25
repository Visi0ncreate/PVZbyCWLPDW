// v64: auta NPC omijają stojące auta (gracza, rozbite, autobus na przystanku) zamiast za nimi stawać.
// Każde auto ma przesunięcie w bok od osi swojego pasa: lat (m, + = w prawo) i cel latT. Przeszkody liczymy względem TORU jazdy
// (pas → łuk skrzyżowania → następny pas), więc plan działa też na zakrętach. Używa tego shared/npcsim.js.
import { turnOf, turnPose } from './traffic.js';

const GAP = 0.55, REACH = 34;                // odstęp boczny (m), jak daleko przed sobą auto planuje omijanie
const SLOPE = 0.3, SLOPE_SLOW = 0.62;        // metr w bok na metr jazdy: w ruchu i przy powolnym wykręcaniu
export const PASS_SPEED = 8;

const lanePose = (L, s) => ({ x: L.x0 + L.dx * s, z: L.z0 + L.dz * s, yaw: L.yaw });
// punkt na torze jazdy d metrów przed (albo za) autem
function pathAt(c, d) {
  let s = c.s + d;
  if (c.turn) { if (s < 0) return lanePose(c.lane, c.lane.len + s); if (s <= c.turn.len) return turnPose(c.turn, s); return lanePose(c.next, s - c.turn.len); }
  if (s <= c.lane.len) return lanePose(c.lane, s);
  const t = turnOf(c.lane, c.next); s -= c.lane.len;
  return s <= t.len ? turnPose(t, s) : lanePose(c.next, s - t.len);
}
// Położenie punktu względem toru: d – ile metrów przed autem, q – w bok (+ = w prawo), yaw – kierunek toru w tym miejscu
export function project(c, x, z, reach = REACH) {
  const at = (d) => { const p = pathAt(c, d), fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), rx = x - p.x, rz = z - p.z; return { d, yaw: p.yaw, along: rx * fx + rz * fz, q: rz * fx - rx * fz }; };
  if (!c.turn && c.s + reach <= c.lane.len) { const o = at(0); return { d: o.along, q: o.q, yaw: o.yaw }; }
  let best = null;
  for (let d = -8; d <= reach; d += 2) { const o = at(d), e = Math.abs(o.along) + Math.abs(o.q); if (!best || e < best.e) best = { e, o }; }
  const o = at(best.o.d + best.o.along); return { d: o.d + o.along, q: o.q, yaw: o.yaw };
}
// Jak szeroko auto może zjechać: do prawej krawędzi jezdni i na cały przeciwny pas; na rondzie prawie wcale.
function limits(c, hw) {
  const w = c.lane.e.w;
  if (c.turn && c.lane.to.round) return [-0.2, 1];
  return [-(0.75 * w - hw + 0.2), c.turn ? 0.6 : 0.25 * w - hw + 0.2];
}

// v69: czy przed miejscem, w którym auto i tak musi stanąć (stop – m od środka auta do linii świateł albo przystanku), stoi już inne auto
// i nie ma za nim miejsca na powrót na pas? Wtedy nie wolno go objeżdżać – trzeba stanąć za nim.
export function leadBefore(c, items, stop) {
  const half = c.type.len / 2, hw = c.type.wid / 2;
  if (c.turn || stop < 0) return false;
  return items.some((o) => {
    if (!o.still) return false;
    const rx = o.x - c.x, rz = o.z - c.z; if (rx * rx + rz * rz > (REACH + 8) ** 2) return false;
    const { d, q } = project(c, o.x, o.z), a = Math.abs(Math.cos(o.yaw - c.lane.yaw)), b = Math.sqrt(Math.max(0, 1 - a * a)), al = a * o.hl + b * o.hw, bl = b * o.hl + a * o.hw;
    return d > 0 && d < REACH && Math.abs(q) < bl + hw + GAP - 0.1 && Math.abs(q - c.lat) < bl + hw && d + al + 2 * half + 7 > stop; // drugi warunek: już go mija
  });
}

// items: przeszkody { x, z, yaw, hl, hw, v (prędkość wzdłuż własnego kierunku), npc }; still – czy wolno je omijać.
// behind – ma stanąć za stojącym autem, a nie je omijać (v69).
// Ustawia c.latT i zwraca { v – najwyższa prędkość, wait – czeka na wolny przeciwny pas, back – musi się cofnąć }.
export function plan(c, items, behind = false) {
  const half = c.type.len / 2, hw = c.type.wid / 2, near = [], coming = [];
  for (const o of items) {
    const rx = o.x - c.x, rz = o.z - c.z, r = Math.hypot(rx, rz); if (r > 95) continue;
    const dir = Math.cos(o.yaw - (c.turn ? c.yaw : c.lane.yaw)), oncoming = dir < -0.3 && o.v > 0.8;
    if (r > REACH + 8 && !oncoming) continue;
    const p = project(c, o.x, o.z, oncoming ? 90 : REACH), a = Math.abs(Math.cos(o.yaw - p.yaw)), b = Math.sqrt(Math.max(0, 1 - a * a));
    const e = { q: p.q, d: p.d, al: a * o.hl + b * o.hw, bl: b * o.hl + a * o.hw, v: o.v, still: o.still };
    if (oncoming) coming.push(e); else if (p.d > -(half + e.al + 1) && p.d < REACH) near.push(e);
  }
  // przeszkody, które trzeba ominąć: stojące przed autem i wszystko, co jest właśnie obok niego
  const block = near.filter((e) => Math.abs(e.q) < e.bl + hw + 7 && (e.still || e.d < half + e.al + 1));
  const hits = (lat, e, m = GAP - 0.1) => Math.abs(e.q - lat) < e.bl + hw + m;
  const free = (lat) => !block.some((e) => hits(lat, e));
  if (free(0)) { c.latT = 0; return limitFor(c, block, half, hw); }
  const [lo, hi] = limits(c, hw), cand = [];
  for (const e of block) for (const s of [-1, 1]) { const t = e.q + s * (e.bl + hw + GAP); if (t >= lo && t <= hi && free(t)) cand.push(t); }
  cand.sort((a, b) => Math.abs(a) + Math.abs(a - c.latT) * 0.6 - Math.abs(b) - Math.abs(b - c.latT) * 0.6);
  const end = Math.max(...block.map((e) => e.d + e.al)) + half + 7;
  if (!behind) for (const t of cand) {
    const cross = t - hw < -0.25 * c.lane.e.w - 0.1, out = c.lat - hw < -0.25 * c.lane.e.w - 0.3; // wjazd na przeciwny pas; już na nim jest
    if (cross && !out) { const T = end / Math.max(4, Math.min(PASS_SPEED, c.speed + 2)) + 0.6; if (coming.some((e) => hits(t, e, 0.2) && e.d > -4 && e.d < end + e.v * T)) continue; }
    c.latT = t; return limitFor(c, block, half, hw);
  }
  // nie ma jak przejechać: zostaje w swoim pasie i czeka z zapasem miejsca na wykręcenie
  if (behind || Math.abs(c.lat) < 0.5) c.latT = 0;
  const r = limitFor(c, block.map((e) => ({ ...e, room: 4.6 })), half, hw); r.wait = true; return r;
}
// Prędkość, przy której auto zdąży zjechać w bok przed przeszkodą.
function limitFor(c, block, half, hw) {
  const r = { v: Math.abs(c.latT) > 0.3 || Math.abs(c.lat) > 0.6 ? PASS_SPEED : 99, wait: false, back: false };
  for (const e of block) {
    const over = e.bl + hw + 0.2 - Math.abs(e.q - c.lat); if (over <= 0 || e.d < 0) continue; // mieści się obok
    const room = e.d - e.al - half - 0.4, need = Math.abs(c.latT - c.lat) < 0.05 ? 0 : over;
    if (!need) { r.v = Math.min(r.v, stop(room - (e.room || 1.2))); continue; }
    if (room < need / SLOPE_SLOW) { r.v = 0; r.back = true; } else if (room < need / SLOPE + 2) r.v = Math.min(r.v, 3.4);
    else r.v = Math.min(r.v, Math.sqrt(3.4 * 3.4 + 8 * (room - need / SLOPE - 2)));
  }
  return r;
}
const stop = (d) => (d <= 0.15 ? 0 : Math.sqrt(8 * d));

// Ruch w bok w czasie jazdy; zwraca odchylenie kierunku auta (rad).
export function slide(c, dt) {
  const v = c.speed, dl = c.latT - c.lat; if (v <= 0.05 || Math.abs(dl) < 1e-3) return 0;
  const slope = v < 4 ? SLOPE_SLOW : SLOPE, k = Math.sign(dl) * Math.min(slope, Math.abs(dl) * 0.6 + 0.02), m = k * v * dt;
  c.lat = Math.abs(m) >= Math.abs(dl) ? c.latT : c.lat + m;
  return -Math.atan(k); // w prawo = mniejszy kąt (yaw rośnie w lewo)
}
