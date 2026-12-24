// v50: ludzie w fotelach aut i łodzi oraz animacja wsiadania (tylko obraz – kto siedzi w środku, decyduje serwer).
import * as THREE from 'three';
import { seatPos, GUNWALE, sitScale, showsSeats, vehicleRadius } from '/shared/vehicles.js';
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
// v64: bez obiegania auta – postać zaczyna od razu przy drzwiach swojego fotela.
const SLIDE = 0.5, SHUT = 0.35, JUMP = 0.75;
export function startBoarding(p, v, seat, now) {
  if (!showsSeats(v.def) || !seatPos(v.def, seat)) return null;
  const dx = p.obj.position.x - v.x, dz = p.obj.position.z - v.z, s = Math.sin(v.yaw), c = Math.cos(v.yaw), from = { l: c * dx - s * dz, f: s * dx + c * dz, y: p.obj.position.y - v.y };
  if (Math.hypot(from.l, from.f) > vehicleRadius(v.def) + 6) return null; // np. gra wczytana, gdy ktoś już siedzi
  const S = seatPos(v.def, seat), side = S.l >= 0 ? 1 : -1, boat = v.def.kind === 'boat';
  if (boat && from.y < -0.6) { // v55: z wody – podpływa do burty, wciąga się na nią i przechodzi na fotel
    const sd = from.l >= 0 ? 1 : -1, at = { l: sd * (GUNWALE.l + 0.42), f: Math.max(-2.4, Math.min(0.6, from.f)) }, near = Math.min(0.8, 0.25 + Math.hypot(at.l - from.l, at.f - from.f) / 6);
    return { vid: v.id, seat, from, S, side: sd, boat, at, near, t0: now, end: near + PULL + OVER };
  }
  const at0 = { l: side * (Math.abs(S.l) + 0.62), f: S.f + 0.2 }; // przy drzwiach; kto już tam stoi, rusza ze swojego miejsca (bez przeskoku)
  if (!boat && from.l * side > at0.l * side - 0.1 && Math.hypot(from.l - at0.l, from.f - at0.f) < 1.6) { at0.l = from.l; at0.f = from.f; }
  return { vid: v.id, seat, from, at0, S, side, boat, t0: now, end: boat ? JUMP : SLIDE + SHUT, k: side > 0 ? 0 : 1, opened: false };
}
// Ustawia postać w chwili now. Zwraca stan animacji ciała albo null po zakończeniu; onDoor(otwarte) – dźwięk drzwi.
export function boardingPose(p, v, B, now, onDoor) {
  const t = now - B.t0; if (t >= B.end) { if (!B.boat) setDoor(v.obj, B.k, 0); return null; }
  const o = p.obj; o.scale.setScalar(1);
  if (B.at) return waterPose(o, v, B, t);
  if (B.boat) { // skok łukiem na fotel
    seatCharacter(o, v, B.seat); const k = ease(t / JUMP); _w.copy(o.position); _s.copy(o.quaternion);
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw); _v.set(v.x + c * B.from.l + s * B.from.f, v.y + B.from.y, v.z - s * B.from.l + c * B.from.f);
    o.position.lerpVectors(_v, _w, k); o.position.y += Math.sin(Math.PI * k) * 0.75;
    _q.setFromAxisAngle(_Y, Math.atan2(_w.x - _v.x, _w.z - _v.z)); o.quaternion.slerpQuaternions(_q, _s, ease((k - 0.55) / 0.45));
    return k > 0.78 ? { sit: true } : { air: true };
  }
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
