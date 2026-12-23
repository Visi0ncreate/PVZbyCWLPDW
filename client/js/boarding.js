// v50: ludzie w fotelach aut i łodzi oraz animacja wsiadania (tylko obraz – kto siedzi w środku, decyduje serwer).
import * as THREE from 'three';
import { seatPos, showsSeats, vehicleRadius } from '/shared/vehicles.js';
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
  const k = Math.min(1, Math.max(0.74, (S.top - 0.06 - S.y) / (obj.userData.cap ? 1.04 : 0.94))), drop = Math.max(0, 0.94 * k - (S.top - 0.04 - S.y)); obj.scale.setScalar(k);
  bodyFrame(v, _q, _v); obj.quaternion.copy(_q);
  obj.position.set(S.l, S.y - drop - HUMAN_SIT_PELVIS * k, S.f).applyQuaternion(_q).add(_v);
  return true;
}

// Wsiadanie: dojście do drzwi (dookoła auta) → otwarcie drzwi i wsunięcie się na fotel → zamknięcie. Do łodzi – skok na pokład.
const WALK = 6.5, SLIDE = 0.5, SHUT = 0.35, JUMP = 0.75;
export function startBoarding(p, v, seat, now) {
  if (!showsSeats(v.def) || !seatPos(v.def, seat)) return null;
  const dx = p.obj.position.x - v.x, dz = p.obj.position.z - v.z, s = Math.sin(v.yaw), c = Math.cos(v.yaw), from = { l: c * dx - s * dz, f: s * dx + c * dz, y: p.obj.position.y - v.y };
  if (Math.hypot(from.l, from.f) > vehicleRadius(v.def) + 6) return null; // np. gra wczytana, gdy ktoś już siedzi
  const S = seatPos(v.def, seat), side = S.l >= 0 ? 1 : -1, boat = v.def.kind === 'boat';
  const door = { l: side * (Math.abs(S.l) + (v.def.body === 'wywrotka' ? 1.35 : 0.95)), f: S.f + 0.25 };
  const a0 = Math.atan2(from.l, from.f), a1 = Math.atan2(door.l, door.f); let da = a1 - a0; da = Math.atan2(Math.sin(da), Math.cos(da));
  const r0 = Math.hypot(from.l, from.f), r1 = Math.hypot(door.l, door.f), len = Math.hypot(r1 - r0, da * (r0 + r1) / 2);
  const walk = boat ? 0 : Math.min(0.5, len / WALK);
  return { vid: v.id, seat, from, S, side, boat, a0, da, r0, r1, t0: now, walk, end: walk + (boat ? JUMP : SLIDE + SHUT), k: side > 0 ? 0 : 1, opened: false };
}
// Ustawia postać w chwili now. Zwraca stan animacji ciała albo null po zakończeniu; onDoor(otwarte) – dźwięk drzwi.
export function boardingPose(p, v, B, now, onDoor) {
  const t = now - B.t0; if (t >= B.end) { if (!B.boat) setDoor(v.obj, B.k, 0); return null; }
  const o = p.obj; o.scale.setScalar(1);
  if (B.boat) { // skok łukiem na fotel
    seatCharacter(o, v, B.seat); const k = ease(t / JUMP); _w.copy(o.position); _s.copy(o.quaternion);
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw); _v.set(v.x + c * B.from.l + s * B.from.f, v.y + B.from.y, v.z - s * B.from.l + c * B.from.f);
    o.position.lerpVectors(_v, _w, k); o.position.y += Math.sin(Math.PI * k) * 0.75;
    _q.setFromAxisAngle(_Y, Math.atan2(_w.x - _v.x, _w.z - _v.z)); o.quaternion.slerpQuaternions(_q, _s, ease((k - 0.55) / 0.45));
    return k > 0.78 ? { sit: true } : { air: true };
  }
  if (t < B.walk) { // obejście auta po łuku
    const k = t / B.walk, a = B.a0 + B.da * k, r = B.r0 + (B.r1 - B.r0) * k + Math.sin(Math.PI * k) * Math.min(1.2, Math.abs(B.da) * 0.6), l = Math.sin(a) * r, f = Math.cos(a) * r, s = Math.sin(v.yaw), c = Math.cos(v.yaw);
    const x = v.x + c * l + s * f, z = v.z - s * l + c * f, yaw = Math.hypot(x - o.position.x, z - o.position.z) > 1e-3 ? Math.atan2(x - o.position.x, z - o.position.z) : v.yaw;
    o.position.set(x, v.y + (v.lift || 0), z); o.quaternion.setFromAxisAngle(_Y, yaw); setDoor(v.obj, B.k, ease((k - 0.4) / 0.6));
    if (!B.opened) { B.opened = true; onDoor?.(true); }
    return { walk: true };
  }
  if (!B.opened) { B.opened = true; onDoor?.(true); }
  const k = ease((t - B.walk) / SLIDE), shut = ease((t - B.walk - SLIDE * 0.75) / SHUT);
  setDoor(v.obj, B.k, B.walk < 0.15 ? Math.min(ease((t - B.walk) / 0.15), 1 - shut) : 1 - shut); if (shut >= 0.95 && !B.closed) { B.closed = true; onDoor?.(false); }
  seatCharacter(o, v, B.seat); const sc = o.scale.x; _w.copy(o.position); _s.copy(o.quaternion);
  bodyFrame(v, _q, _v); const out = _r.setFromAxisAngle(_Z, B.side * -0.35 * Math.sin(Math.PI * k)); // głowa pod dach
  const st = new THREE.Vector3(B.side * (Math.abs(B.S.l) + 0.62), 0, B.S.f + 0.2).applyQuaternion(_q).add(_v);
  o.position.lerpVectors(st, _w, k); o.scale.setScalar(1 + (sc - 1) * k);
  o.quaternion.slerpQuaternions(_q.multiply(new THREE.Quaternion().setFromAxisAngle(_Y, -B.side * 0.9 * (1 - k))), _s, k).multiply(out);
  return k > 0.3 ? { sit: true } : { crouch: true };
}
// 0..1: jak nisko jest fotel (nogi w niskim aucie idą do przodu, a nie przez podłogę)
export const seatLow = (def, seat) => { const S = seatPos(def, seat); return S ? Math.max(0, Math.min(1, (0.85 - S.y) / 0.25)) : 0; };
export function resetScale(obj) { if (obj.scale.x !== 1) obj.scale.setScalar(1); }
