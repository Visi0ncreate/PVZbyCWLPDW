// v67: strefy trafień – głowa, tułów, ręce i nogi. Mnożniki: hitZones w shared/config.js.
// Hitbox zostaje duży i wyrozumiały (kapsuła v20b), a strefę wyznacza to, jak blisko głowy albo tułowia przeszedł pocisk.
// Położenie głowy i tułowia zmierzone na modelach w grze (stanie, bieg, celowanie, kucanie, pływanie, lot, motocykl, okno auta).
import { windowPos } from './vehicles.js';
import { raySphere } from './geom.js';

export const HEAD_R = 0.19, BODY_R = 0.23;
const RIDER = { moto_dirt: [1.09, -0.3], moto: [0.78, -0.3], open: [1.72, -0.95] }; // siodło: wysokość i położenie wzdłuż pojazdu

// Punkty ciała w układzie postaci [y nad stopami, z do przodu]: h – głowa, a / b – dół i góra tułowia.
const POSE = {
  stand: { h: [1.75, 0.09], a: [1.02, 0], b: [1.36, 0.04] },
  crouch: { h: [1.24, 0.25], a: [0.55, 0], b: [0.9, 0.12] },
  swim: { h: [1.23, 0.88], a: [1.12, 0.1], b: [1.17, 0.5] },   // kraul – leży na wodzie
  frog: { h: [1.38, 0.82], a: [1.12, 0.1], b: [1.24, 0.48] },  // żabka
  tread: { h: [1.5, 0.22], a: [0.8, 0.05], b: [1.15, 0.12] }, // utrzymuje się w miejscu
  hang: { h: [1.55, 0.65], a: [1.48, -0.1], b: [1.5, 0.24] },  // pod lotnią
  para: { h: [1.45, -0.15], a: [0.76, -0.08], b: [1.08, -0.12] }, // w uprzęży paralotni
};

// pos = { x, y, z, yaw } stóp. Zwraca { h, a, b } – punkty w świecie.
export const swimPose = (speed) => (speed > 3 ? 'swim' : speed > 1 ? 'frog' : 'tread');
export function bodyAt(pose, pos) {
  const P = POSE[pose], s = Math.sin(pos.yaw), c = Math.cos(pos.yaw), at = ([y, z]) => [pos.x + s * z, pos.y + y, pos.z + c * z];
  return { h: at(P.h), a: at(P.a), b: at(P.b) };
}
// Kucający ma głowę wysuniętą do przodu, poza osią hitboxa – sama głowa też się liczy. Zwraca t albo -1.
export function crouchHead(pos, ox, oy, oz, dx, dy, dz) { const h = bodyAt('crouch', pos).h; return raySphere(ox, oy, oz, dx, dy, dz, h[0], h[1], h[2], HEAD_R); }
// Kierowca i pasażer motocykla albo traktora bez kabiny.
export function riderAt(def, v, seat) {
  const [y, z0] = def.kind === 'moto' ? RIDER[def.body] || RIDER.moto : RIDER.open, z = z0 - (seat > 0 ? 0.32 : 0), s = Math.sin(v.yaw), c = Math.cos(v.yaw), L = v.lean || v.roll || 0;
  const at = (h, f) => { const l = -(y + h) * Math.sin(L); return [v.x + c * l + s * (z + f), v.y + (y + h) * Math.cos(L), v.z - s * l + c * (z + f)]; }; // w zakręcie kładzie się razem z maszyną
  return { h: at(0.9, 0.2), a: at(0.14, 0.02), b: at(0.5, 0.1) };
}
// Pasażer wychylony przez okno: tułów przechylony na zewnątrz burty.
export function leanAt(def, v, seat) {
  const at = (out, y) => { const p = windowPos(v, def, seat, out); return [p.x, p.y + y, p.z]; };
  return { h: at(0.23, 0.35), a: at(-0.12, -0.29), b: at(0.05, 0.01) };
}

// Najmniejsza odległość promienia (kierunek znormalizowany) od odcinka a–b i miejsce na promieniu.
function near(ox, oy, oz, dx, dy, dz, a, b) {
  const w = [a[0] - ox, a[1] - oy, a[2] - oz], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], wd = w[0] * dx + w[1] * dy + w[2] * dz, ud = u[0] * dx + u[1] * dy + u[2] * dz;
  const p = [w[0] - wd * dx, w[1] - wd * dy, w[2] - wd * dz], q = [u[0] - ud * dx, u[1] - ud * dy, u[2] - ud * dz], qq = q[0] * q[0] + q[1] * q[1] + q[2] * q[2];
  const s = qq > 1e-9 ? Math.max(0, Math.min(1, -(p[0] * q[0] + p[1] * q[1] + p[2] * q[2]) / qq)) : 0;
  return { d: Math.hypot(p[0] + s * q[0], p[1] + s * q[1], p[2] + s * q[2]), t: wd + s * ud };
}
// 'head' | 'torso' | 'limb'. Pocisk przez głowę i tułów naraz (np. z dachu) liczy się tam, gdzie wszedł najpierw.
export function zoneOf(body, ox, oy, oz, dx, dy, dz) {
  const h = near(ox, oy, oz, dx, dy, dz, body.h, body.h), t = near(ox, oy, oz, dx, dy, dz, body.a, body.b), H = h.d <= HEAD_R, T = t.d <= BODY_R;
  return H && (!T || h.t <= t.t) ? 'head' : T ? 'torso' : 'limb';
}
