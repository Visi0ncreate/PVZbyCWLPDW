// v50: fizyka przyczepki ciągniętej za pick-upem (misja „Skok na domek”). Liczy ją klient kierowcy, serwer pilnuje kąta.
// Przyczepka wisi na haku i ma własny obrót (tr.w). Koła trzymają się drogi do pewnej granicy: w ostrym zakręcie, na
// ręcznym i na mokrym tył zarzuca. Przy cofaniu przyczepka ucieka w przeciwną stronę niż auto i bez kontry się składa.
import { clamp, wrapAngle } from './geom.js';
import { HITCH, TOW, MAX_BEND, TRAILER } from './kombajn.js';

const STIFF = 14;        // 1/s – jak szybko koła gaszą poślizg boczny
const SIDE_GRIP = 14;    // m/s² – powyżej tego przyczepka się ślizga
const REV_EASE = 0.55;   // składanie się przy cofaniu jest o tyle wolniejsze niż w rzeczywistości (sterowanie klawiszami)
export const REV_STEER = 0.45, REV_MAX = 3.5; // cofanie z przyczepką: mniejszy skręt i prędkość (m/s)

export const bendOf = (tr, v) => wrapAngle(tr.yaw - v.yaw);
export const clampBend = (tr, v) => { tr.yaw = wrapAngle(v.yaw + clamp(bendOf(tr, v), -MAX_BEND, MAX_BEND)); return tr; };
// oś przyczepki wynika z haka i kąta – dyszel nigdy nie odczepia się od auta
export function placeTrailer(tr, v) {
  tr.x = v.x - Math.sin(v.yaw) * HITCH - Math.sin(tr.yaw) * TOW;
  tr.z = v.z - Math.cos(v.yaw) * HITCH - Math.cos(tr.yaw) * TOW;
  return tr;
}

// v: { x, z, yaw, vx, vz, yawRate, speed }; load 0..1 (ile łupu), wet 0..1. Ustawia tr.slip (poślizg boczny osi, m/s)
// i tr.jack (przyczepka oparła się o zderzak przy cofaniu).
export function driveTrailer(tr, v, dt, { wet = 0, load = 0 } = {}) {
  if (!(dt > 0)) return placeTrailer(tr, v);
  const r = v.yawRate || 0, tx = Math.cos(v.yaw), tz = -Math.sin(v.yaw), vx = v.vx || 0, vz = v.vz || 0;
  const hx = vx - HITCH * r * tx, hz = vz - HITCH * r * tz; // prędkość haka
  const lim = (a) => clamp(a, -25, 25), ax = tr.hvx == null ? 0 : lim((hx - tr.hvx) / dt), az = tr.hvx == null ? 0 : lim((hz - tr.hvz) / dt);
  tr.hvx = hx; tr.hvz = hz;
  const grip = SIDE_GRIP * (1 - 0.4 * wet) * (1 - 0.18 * load), n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n, back = (v.speed || 0) < 0;
  tr.w ||= 0; tr.jack = false;
  for (let i = 0; i < n; i++) {
    const nx = Math.cos(tr.yaw), nz = -Math.sin(tr.yaw); // w tę stronę idzie przód przyczepki, gdy yaw rośnie
    const side = (vx * nx + vz * nz) * (back ? REV_EASE : 1) - HITCH * r * (tx * nx + tz * nz);
    const u = side - TOW * tr.w; tr.slip = u;
    tr.w = clamp(tr.w + (ax * nx + az * nz + clamp(STIFF * u, -grip, grip)) / TOW * h, -4, 4);
    tr.yaw = wrapAngle(tr.yaw + tr.w * h);
    const b = bendOf(tr, { yaw: v.yaw }), over = Math.abs(b) >= MAX_BEND;
    if (over) { clampBend(tr, v); if ((tr.w - r) * b > 0) { tr.w = r; tr.jack = back; } }
  }
  return placeTrailer(tr, v);
}

// Kontakt z przeszkodą: normalna (nx, nz) od przeszkody, depth – głębokość, at – odległość miejsca kontaktu od haka.
// Część boczna obraca przyczepkę, reszta (wzdłuż dyszla) pcha auto i zatrzymuje je. Zwraca siłę uderzenia (m/s).
export function pushTrailer(tr, v, nx, nz, depth, at = TOW) {
  const fx = Math.sin(tr.yaw), fz = Math.cos(tr.yaw), lat = nx * fz - nz * fx, y0 = tr.yaw;
  tr.yaw = wrapAngle(tr.yaw - clamp(depth * lat / at, -0.3, 0.3)); clampBend(tr, v);
  const turned = -wrapAngle(tr.yaw - y0) * at * lat;      // o tyle odsunął ją sam obrót
  if (tr.w * lat > 0) tr.w *= 0.3;                         // przestaje obracać się w stronę przeszkody
  const rest = clamp(depth - turned, 0, 1.5);
  v.x += nx * rest; v.z += nz * rest;
  const vn = (v.vx || 0) * nx + (v.vz || 0) * nz, k = clamp(rest / Math.max(depth, 1e-3), 0, 1);
  let imp = 0;
  if (vn < 0) { imp = -vn * k; v.vx -= vn * nx * k * 1.1; v.vz -= vn * nz * k * 1.1; v.speed = v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw); }
  placeTrailer(tr, v);
  return imp;
}
// obrys przyczepki do zderzeń (geom.boxHit) i koła do zderzeń ze ścianami i słupami: [w bok, wzdłuż, promień]
export const trailerBox = (tr) => ({ x: tr.x, z: tr.z, yaw: tr.yaw, hw: TRAILER.hw + 0.2, hl: TRAILER.len / 2 });
export const TRAILER_CIRCLES = [-0.85, 0, 0.85].flatMap((o) => [[-0.5, o, 0.6], [0.5, o, 0.6]]);
