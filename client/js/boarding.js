// v50: ludzie w fotelach aut i łodzi oraz animacja wsiadania (tylko obraz – kto siedzi w środku, decyduje serwer).
import * as THREE from 'three';
import { seatPos, GUNWALE, sitScale, showsSeats, vehicleRadius, vehicleSize } from '/shared/vehicles.js';
import { doorSpot, fromCar, pathAt, pathLen, pathToDoor, toCar } from '/shared/bail.js';
import { HUMAN_SIT_PELVIS, setDoor } from './models.js';

const _Y = new THREE.Vector3(0, 1, 0), _Z = new THREE.Vector3(0, 0, 1), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

// Obrót i środek nadwozia (z przechyłem w zakręcie, na wzniesieniu i na fali) – fotel jedzie razem z nim.
function bodyFrame(v, q, p) {
  const b = v.obj.userData.body;
  q.setFromAxisAngle(_Y, v.yaw); if (b) q.multiply(_r.copy(b.quaternion));
  return p.set(v.x, v.y + (v.lift || 0) + (b?.position.y || 0), v.z);
}
// Sadza postać na miejscu seat; w niskim aucie jest odrobinę mniejsza, żeby głowa nie wychodziła przez dach.
export function seatCharacter(obj, v, seat) {
  const S = seatPos(v.def, seat); if (!S) return false;
  const k = sitScale(S); obj.scale.setScalar(k);
  bodyFrame(v, _q, _v); obj.quaternion.copy(_q);
  obj.position.set(S.l, S.y - HUMAN_SIT_PELVIS * k, S.f).applyQuaternion(_q).add(_v);
  return true;
}

// Wsiadanie: otwarcie drzwi i wsunięcie się na fotel → zamknięcie. Do łodzi – skok na pokład.
// v68: gracz dobiega do drzwi sam (doorRun.js). Komu jeszcze kawałek brakuje (policjant NPC, opóźniony obraz innego gracza),
// ten dochodzi tu dookoła auta; kto wsiada od drugiej strony, przesuwa się przez fotele.
const SLIDE = 0.5, SHUT = 0.35, JUMP = 0.75;
export function startBoarding(p, v, seat, now) {
  if (v.def.kind === 'moto' || v.def.open) return startMount(p, v, now);
  if (!showsSeats(v.def) || !seatPos(v.def, seat)) return null;
  const dx = p.obj.position.x - v.x, dz = p.obj.position.z - v.z, s = Math.sin(v.yaw), c = Math.cos(v.yaw), from = { l: c * dx - s * dz, f: s * dx + c * dz, y: p.obj.position.y - v.y };
  if (Math.hypot(from.l, from.f) > vehicleRadius(v.def) + 6) return null; // np. gra wczytana, gdy ktoś już siedzi
  const S = seatPos(v.def, seat), boat = v.def.kind === 'boat', own = S.l >= 0 ? 1 : -1, side = !boat && from.l * own < -vehicleSize(v.def).hw * 0.9 && Math.abs(from.f - S.f) < 1.5 ? -own : own;
  if (boat && from.y < -0.6) { // v55: z wody – podpływa do burty, wciąga się na nią i przechodzi na fotel
    const sd = from.l >= 0 ? 1 : -1, at = { l: sd * (GUNWALE.l + 0.42), f: Math.max(-2.4, Math.min(0.6, from.f)) }, near = Math.min(0.8, 0.25 + Math.hypot(at.l - from.l, at.f - from.f) / 6);
    return { vid: v.id, seat, from, S, side: sd, boat, at, near, t0: now, end: near + PULL + OVER };
  }
  if (boat) return { vid: v.id, seat, from, S, side, boat, t0: now, end: JUMP };
  let at0 = doorSpot(v.def, seat, side), path = null, run = 0;
  if (Math.hypot(from.l - at0.l, from.f - at0.f) < 0.9) at0 = { l: from.l, f: from.f }; // stoi przy drzwiach – rusza ze swojego miejsca (bez przeskoku)
  else { path = pathToDoor(v.def, from, at0); run = Math.min(1.3, pathLen(from, path) / 6.5); }
  return { vid: v.id, seat, from, at0, S, side, path, run, t0: now, end: run + SLIDE + SHUT, k: side > 0 ? 0 : 1, opened: false };
}
// Ustawia postać w chwili now. Zwraca stan animacji ciała albo null po zakończeniu; onDoor(otwarte) – dźwięk drzwi.
export function boardingPose(p, v, B, now, onDoor) {
  let t = now - B.t0; if (t >= B.end) { if (!B.boat) setDoor(v.obj, B.k, 0); return null; }
  const o = p.obj; o.scale.setScalar(1);
  if (B.at) return waterPose(o, v, B, t);
  if (B.boat) { // skok łukiem na fotel
    seatCharacter(o, v, B.seat); const k = ease(t / JUMP); _w.copy(o.position); _s.copy(o.quaternion);
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw); _v.set(v.x + c * B.from.l + s * B.from.f, v.y + B.from.y, v.z - s * B.from.l + c * B.from.f);
    o.position.lerpVectors(_v, _w, k); o.position.y += Math.sin(Math.PI * k) * 0.75;
    _q.setFromAxisAngle(_Y, Math.atan2(_w.x - _v.x, _w.z - _v.z)); o.quaternion.slerpQuaternions(_q, _s, ease((k - 0.55) / 0.45));
    return k > 0.78 ? { sit: true } : { air: true };
  }
  if (t < B.run) { // dobiega do drzwi
    const q = pathAt(B.from, B.path, pathLen(B.from, B.path) * t / B.run), w = fromCar(v, q.l, q.f);
    o.position.set(w.x, v.y + (v.lift || 0) + Math.max(0, B.from.y) * (1 - t / B.run), w.z); o.quaternion.setFromAxisAngle(_Y, v.yaw + Math.atan2(q.dl, q.df)); return { run: 6 };
  }
  t -= B.run;
  if (!B.opened) { B.opened = true; onDoor?.(true); }
  const k = ease(t / SLIDE), shut = ease((t - SLIDE * 0.75) / SHUT);
  setDoor(v.obj, B.k, Math.min(ease(t / 0.15), 1 - shut)); if (shut >= 0.95 && !B.closed) { B.closed = true; onDoor?.(false); }
  seatCharacter(o, v, B.seat); const sc = o.scale.x; _w.copy(o.position); _s.copy(o.quaternion);
  bodyFrame(v, _q, _v); const out = _r.setFromAxisAngle(_Z, B.side * -0.35 * Math.sin(Math.PI * k)); // głowa pod dach
  const st = new THREE.Vector3(B.at0.l, 0, B.at0.f).applyQuaternion(_q).add(_v);
  o.position.lerpVectors(st, _w, k); o.scale.setScalar(1 + (sc - 1) * k);
  o.quaternion.slerpQuaternions(_q.multiply(new THREE.Quaternion().setFromAxisAngle(_Y, -B.side * 0.9 * (1 - k))), _s, k).multiply(out);
  return k > 0.3 ? { sit: true } : { crouch: true };
}
// v68: wysiadanie – drzwi otwierają się, postać wysuwa nogi, wstaje obok auta i drzwi się zamykają. Koniec = miejsce, które podał serwer.
export const OUT = 0.62;
export function startAlighting(p, v, seat, now, to, len = OUT) { // to – { x, z } miejsce obok auta
  const rides = v.def.kind === 'moto' || v.def.open, S = seatPos(v.def, seat); if (!rides && !S || v.def.kind === 'boat') return null;
  const at = toCar(v, to.x, to.z); if (Math.hypot(at.l, at.f) > vehicleRadius(v.def) + 3) return null; // przeniesiony gdzie indziej (baza, areszt)
  const A = { v, seat, S, t0: now, len: rides ? 0.42 : len, ride: rides, side: at.l >= 0 ? 1 : -1, pos: p.obj.position.clone(), q: p.obj.quaternion.clone() }; A.k = A.side > 0 ? 0 : 1;
  A.pos.sub(_v.set(v.x, v.y, v.z)); return A;
}
// ground – wysokość, na której postać ma stanąć. Zwraca stan ciała albo null po zakończeniu.
export function alightingPose(p, A, now, ground, onDoor) {
  const t = now - A.t0, v = A.v, o = p.obj; if (t >= A.len) { if (!A.ride) v.doorSw = { k: A.k, t0: now - 0.19 }; o.scale.setScalar(1); return null; } // drzwi zamykają się już za plecami
  _w.set(p.x, ground, p.z); _s.setFromAxisAngle(_Y, p.yaw);
  if (A.ride) { const k = ease(t / A.len); o.position.copy(A.pos).add(_v.set(v.x, v.y, v.z)).lerp(_w, k); o.position.y += Math.sin(Math.PI * k) * 0.22; o.quaternion.copy(A.q).slerp(_s, k); return k < 0.35 ? { sit: true } : { crouch: k < 0.8 }; }
  if (!A.opened) { A.opened = true; onDoor?.(true); }
  setDoor(v.obj, A.k, ease(t / 0.18));
  const k = ease((t - 0.1) / (A.len - 0.1)), turn = ease(t / (A.len * 0.55)); seatCharacter(o, v, A.seat); const sc = o.scale.x;
  o.position.lerp(_w, k); o.scale.setScalar(sc + (1 - sc) * k);
  bodyFrame(v, _q, _v); _q.multiply(new THREE.Quaternion().setFromAxisAngle(_Y, A.side * 1.25)); // najpierw bokiem, nogami na zewnątrz
  o.quaternion.slerp(_q, turn).slerp(_s, ease((k - 0.6) / 0.4)).multiply(_r.setFromAxisAngle(_Z, A.side * -0.3 * Math.sin(Math.PI * k)));
  return k < 0.45 ? { sit: true } : { crouch: k < 0.85 };
}
// Motocykl i traktor bez kabiny: przełożenie nogi i siad na siodle. Punkt siodła liczy game.js, tu tylko przejście do niego.
function startMount(p, v, now) {
  const d = Math.hypot(p.obj.position.x - v.x, p.obj.position.z - v.z); if (d > vehicleRadius(v.def) + 6) return null;
  return { ride: true, vid: v.id, t0: now, end: 0.45, pos: p.obj.position.clone().sub(_v.set(v.x, v.y, v.z)), q: p.obj.quaternion.clone() };
}
export function mountPose(p, v, B, now) {
  const t = (now - B.t0) / B.end, o = p.obj; if (t >= 1) return null; const k = ease(t);
  _w.copy(o.position); _s.copy(o.quaternion); o.position.copy(B.pos).add(_v.set(v.x, v.y, v.z)).lerp(_w, k); o.position.y += Math.sin(Math.PI * k) * 0.25; o.quaternion.copy(B.q).slerp(_s, k);
  return k > 0.6 ? { sit: true } : { crouch: true };
}
// v55: wejście do łodzi z wody: podpłynięcie → chwyt burty i podciągnięcie → przejście nad burtą i siad
const PULL = 0.7, OVER = 0.6, HANG = -1.05, UP = 0.12;
function waterPose(o, v, B, t) {
  seatCharacter(o, v, B.seat); _w.copy(o.position); _s.copy(o.quaternion); bodyFrame(v, _q, _v);
  const put = (l, y, f) => o.position.set(l, y, f).applyQuaternion(_q).add(_v), face = _r.setFromAxisAngle(_Y, v.yaw - B.side * Math.PI / 2); // twarzą do burty
  if (t < B.near) { const k = ease(t / B.near); put(B.from.l + (B.at.l - B.from.l) * k, B.from.y + (HANG - B.from.y) * k, B.from.f + (B.at.f - B.from.f) * k); o.quaternion.copy(face); return { swim: 1.5 }; }
  if (t < B.near + PULL) { const y = HANG + (UP - HANG) * ease((t - B.near) / PULL); put(B.at.l, y, B.at.f); o.quaternion.copy(face); return { edge: [GUNWALE.y - y, Math.abs(B.at.l) - GUNWALE.l] }; }
  const k = ease((t - B.near - PULL) / OVER); put(B.at.l, UP, B.at.f); o.position.lerp(_w, k); o.position.y += Math.sin(Math.PI * k) * 0.55; o.quaternion.copy(face).slerp(_s, ease((k - 0.3) / 0.7));
  return k > 0.7 ? { sit: true } : { crouch: true };
}
// 0..1: jak nisko jest fotel (nogi w niskim aucie idą do przodu, a nie przez podłogę)
export const seatLow = (def, seat) => { const S = seatPos(def, seat); return S ? Math.max(0, Math.min(1, (0.85 - S.y) / 0.25)) : 0; };
export function resetScale(obj) { if (obj.scale.x !== 1) obj.scale.setScalar(1); }
