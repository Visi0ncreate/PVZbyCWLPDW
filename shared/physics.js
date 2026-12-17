// Fizyka ruchu v2 (+ v6: drift na ręcznym, zderzenia sprężyste): teren (wysokość, nachylenie), poślizg boczny i hamulec ręczny,
// przechyły nadwozia (zawieszenie), helikopter z bezwładnością.
// Konwencja: yaw = 0 -> przód w +Z, przód = (sin yaw, cos yaw), prawo = (-cos yaw, sin yaw).
// Wysokość y jest bezwzględna (poziom terenu + wysokość nad nim).
import { clamp } from './geom.js';
import { resolveCircle, isOnRoad, heightAt, slopeAt, DEEP_WATER } from './map.js';
import { KMH, vehicleRadius } from './vehicles.js';
import { clampPerch, platY } from './lysy.js';

export const FOOT_SPEED = 5.2;
export const SPRINT_SPEED = 8.3;
export const CROUCH_SPEED = 2.1;
export const JUMP_SPEED = 5.4;    // m/s w górę → skok ok. 1.1 m, ~0.8 s w powietrzu
export const JUMP_GRAVITY = 13;   // trochę mocniej niż 9.81 – skok jest żwawszy
export const MAX_JUMP_H = 1.3;
export const PLAYER_RADIUS = 0.45;
export const HELI_MAX_ALT = 120;
export const HELI_CLIMB = 10;
const G = 9.81;

// Pieszy. input: { f, r, yaw (kamera), sprint, jump (wybicie), crouch }
// Stan: x,y,z, vx,vz, jh (wysokość nad ziemią w skoku), vy, crouch.
export function stepFoot(s, input, dt, map) {
  const air = (s.jh || 0) > 0 || (s.vy || 0) > 0;
  s.crouch = !!input.crouch && !air;
  if (input.jump && !air && !s.crouch && !s.perch) { s.vy = JUMP_SPEED; s.jh = 0.001; s.jumped = true; }
  let spd = s.crouch ? CROUCH_SPEED : input.sprint ? SPRINT_SPEED : FOOT_SPEED;
  let f = input.f || 0, r = input.r || 0;
  const len = Math.hypot(f, r);
  if (len > 1) { f /= len; r /= len; }
  if (f < 0) spd *= 0.7; // cofanie wolniej
  const sy = Math.sin(input.yaw), cy = Math.cos(input.yaw);
  let vx = (sy * f - cy * r) * spd, vz = (cy * f + sy * r) * spd;
  // stromizna spowalnia
  const sl = slopeAt(map, s.x, s.z);
  const up = (vx * sl.dx + vz * sl.dz) / Math.max(0.01, spd);
  if (up > 0.35) { vx *= 0.5; vz *= 0.5; }
  // płynne przyspieszanie (w powietrzu słabe sterowanie – skok zachowuje rozpęd)
  const acc = air ? 2.5 : 12;
  s.vx = (s.vx || 0) + (vx - (s.vx || 0)) * Math.min(1, dt * acc);
  s.vz = (s.vz || 0) + (vz - (s.vz || 0)) * Math.min(1, dt * acc);
  // v17: na pomoście billboardu – ruch tylko po pomoście (s.perch = billboard z map.lysy.boards)
  if (s.perch) {
    const c = clampPerch(s.perch, s.x + s.vx * dt, s.z + s.vz * dt);
    s.vx = (c.x - s.x) / Math.max(dt, 1e-3); s.vz = (c.z - s.z) / Math.max(dt, 1e-3);
    s.x = c.x; s.z = c.z; s.jh = 0; s.vy = 0; s.landed = false; s.y = platY(s.perch);
    s.speed = Math.hypot(s.vx, s.vz);
    if (s.speed > 0.3) s.moveYaw = Math.atan2(s.vx, s.vz);
    return s;
  }
  // w skoku można przeskoczyć niskie przeszkody (płotki, ławki, żywopłoty)
  const res = resolveCircle(map, s.x + s.vx * dt, s.z + s.vz * dt, PLAYER_RADIUS, heightAt(map, s.x, s.z) + 0.5 + (s.jh || 0));
  // głęboka woda (morze, rzeka): nie wchodzimy – chyba że już w niej stoimy (wtedy można wyjść)
  if (heightAt(map, res.x, res.z) < DEEP_WATER && heightAt(map, res.x, res.z) < heightAt(map, s.x, s.z)) { res.x = s.x; res.z = s.z; s.vx = 0; s.vz = 0; }
  s.x = res.x; s.z = res.z;
  s.landed = false;
  if ((s.jh || 0) > 0 || (s.vy || 0) > 0) {
    s.vy = (s.vy || 0) - JUMP_GRAVITY * dt;
    s.jh = Math.min(MAX_JUMP_H, (s.jh || 0) + s.vy * dt);
    if (s.jh <= 0) { s.jh = 0; s.landed = s.vy < -2; s.vy = 0; }
  } else { s.jh = 0; s.vy = 0; }
  s.y = heightAt(map, s.x, s.z) + s.jh;
  s.speed = Math.hypot(s.vx, s.vz);
  if (s.speed > 0.3) s.moveYaw = Math.atan2(s.vx, s.vz);
  return s;
}

// Auto / motocykl. input: { throttle, steer (prawo=+1), brake (ręczny) }.
// Stan: x,y,z,yaw, vx,vz (prędkość w świecie), speed (składowa do przodu), yawRate, pitch, roll, lean.
// Zwraca siłę uderzenia w przeszkodę (m/s).
export function stepGround(s, def, input, dt, map) {
  const onRoad = isOnRoad(map, s.x, s.z);
  const vmax = def.maxSpeed * KMH * (onRoad ? 1 : def.offroad);
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), rx = -fz, rz = fx;
  let vx = s.vx ?? fx * (s.speed || 0), vz = s.vz ?? fz * (s.speed || 0);
  let vF = vx * fx + vz * fz, vR = vx * rx + vz * rz;
  const thr = clamp(input.throttle || 0, -1, 1);
  const moto = def.kind === 'moto';
  let accel = 0;
  if (thr > 0) {
    if (vF < -0.5) accel = 14;
    else if (vF < vmax) accel = def.accel * thr * (1.25 - 0.75 * (vF / vmax));
  } else if (thr < 0) {
    if (vF > 0.5) accel = -15;
    else if (vF > -vmax * 0.3) accel = -def.accel * 0.6 * -thr;
  } else accel = -Math.sign(vF) * Math.min(Math.abs(vF) / dt, 1.5 + Math.abs(vF) * 0.06);
  // hamulec ręczny: blokuje tylne koła – auto mniej hamuje, ale traci przyczepność boczną (drift).
  // Poślizg (slip) narasta szybko, a po puszczeniu spacji zanika powoli – z gazem i kontrą można go utrzymać.
  const hb = !!input.brake && Math.abs(vF) > 3;
  const slideKeep = thr > 0 && Math.abs(vR) > 3;
  s.slip = hb ? Math.min(1, (s.slip || 0) + dt * 6) : Math.max(0, (s.slip || 0) - dt * (slideKeep ? 0.7 : 2));
  if (input.brake) accel += -Math.sign(vF) * Math.min(Math.abs(vF) / dt, moto ? 7 : 4.5);
  if (vF > vmax) accel = Math.min(accel, -6);
  // grawitacja na zboczu
  const sl = slopeAt(map, s.x, s.z, 2);
  const slopeF = sl.dx * fx + sl.dz * fz, slopeR = sl.dx * rx + sl.dz * rz;
  accel -= G * slopeF * 0.75;
  vF += accel * dt;
  // przyczepność boczna: wysoka normalnie, niska na ręcznym i poza drogą -> poślizg
  let grip = (moto ? 10 : 7.5) * (0.6 + def.handling * 0.6) * (onRoad ? 1 : 0.65);
  grip *= 1 - (moto ? 0.6 : 0.88) * s.slip;
  vR *= Math.exp(-grip * dt);
  vR -= G * slopeR * 0.3 * dt;
  // skręt
  const absV = Math.abs(vF);
  const vref = def.maxSpeed * KMH;
  const steerAmt = clamp(input.steer || 0, -1, 1);
  const steerGrip = clamp(absV / 4, 0, 1) * (1 - 0.55 * clamp(absV / vref, 0, 1));
  const targetRate = -steerAmt * def.handling * (moto ? 2.5 : 2.0) * steerGrip * Math.sign(vF || 1) * (1 + (moto ? 0.35 : 0.8) * s.slip);
  s.yawRate = (s.yawRate || 0) + (targetRate - (s.yawRate || 0)) * Math.min(1, dt * ((moto ? 9 : 6) + 4 * s.slip));
  s.yaw += s.yawRate * dt;
  const nfx = Math.sin(s.yaw), nfz = Math.cos(s.yaw), nrx = -nfz, nrz = nfx;
  // przy pełnej przyczepności prędkość obraca się razem z autem; w poślizgu pęd zostaje w starym kierunku
  const keep = 1 - (moto ? 0.5 : 0.85) * s.slip;
  const ox = fx * vF + rx * vR, oz = fz * vF + rz * vR;
  vx = ox + (nfx * vF + nrx * vR - ox) * keep; vz = oz + (nfz * vF + nrz * vR - oz) * keep;
  // ruch + kolizje
  const groundY = heightAt(map, s.x, s.z);
  const res = resolveCircle(map, s.x + vx * dt, s.z + vz * dt, vehicleRadius(def) * 0.85, groundY + 0.5);
  let impact = 0;
  if (res.hit) {
    const vn = vx * res.nx + vz * res.nz; // składowa w stronę ściany (ujemna)
    impact = Math.max(0, -vn);
    if (vn < 0) { vx -= vn * 1.25 * res.nx; vz -= vn * 1.25 * res.nz; }
    vx *= 0.7; vz *= 0.7;
  }
  // brzeg głębokiej wody działa jak ściana (z wyjątkiem wyjazdu z wody)
  const hNew = heightAt(map, res.x, res.z);
  if (hNew < DEEP_WATER && hNew < groundY) {
    const sp = Math.hypot(vx, vz);
    impact = Math.max(impact, sp * 0.6);
    res.x = s.x; res.z = s.z; vx *= -0.2; vz *= -0.2;
  }
  s.x = res.x; s.z = res.z;
  s.vx = vx; s.vz = vz;
  s.speed = vx * nfx + vz * nfz;
  s.y = heightAt(map, s.x, s.z);
  // nadwozie: nachylenie terenu + "zawieszenie" (kiwnięcie przy przyspieszaniu, przechył w zakręcie)
  const sl2 = slopeAt(map, s.x, s.z, moto ? 1 : 2);
  const terrPitch = Math.atan(sl2.dx * nfx + sl2.dz * nfz);
  const terrRoll = Math.atan(sl2.dx * nrx + sl2.dz * nrz);
  const latAcc = s.yawRate * s.speed;
  s.pitch = (s.pitch || 0) + ((-terrPitch + clamp(-accel * 0.012, -0.08, 0.08)) - (s.pitch || 0)) * Math.min(1, dt * 8);
  if (moto) {
    s.lean = (s.lean || 0) + (clamp(-latAcc * 0.06, -0.7, 0.7) - (s.lean || 0)) * Math.min(1, dt * 8);
    s.roll = s.lean - terrRoll * 0.3;
  } else {
    s.roll = (s.roll || 0) + ((-terrRoll + clamp(latAcc * 0.008, -0.09, 0.09)) - (s.roll || 0)) * Math.min(1, dt * 8);
    s.lean = 0;
  }
  s.drift = Math.abs(vR) > 2.5 ? Math.abs(vR) : 0;
  s.vRight = vR;
  return impact;
}

// Helikopter. input: { throttle, steer (obrót), strafe, up -1..1 }
export function stepHeli(s, def, input, dt, map) {
  const ground = heightAt(map, s.x, s.z);
  s.y = clamp((s.y ?? ground) + (input.up || 0) * HELI_CLIMB * dt, ground, ground + HELI_MAX_ALT);
  const alt = s.y - ground;
  const airborne = alt > 1.5;
  const vmax = def.maxSpeed * KMH;
  const targetF = airborne ? clamp(input.throttle || 0, -0.5, 1) * vmax : 0;
  const targetS = airborne ? clamp(input.strafe || 0, -1, 1) * vmax * 0.35 : 0;
  s.speed = approach(s.speed || 0, targetF, def.accel * dt * 1.4);
  s.side = approach(s.side || 0, targetS, def.accel * dt);
  if (airborne) s.yawRate = (s.yawRate || 0) + ((-clamp(input.steer || 0, -1, 1) * 1.3 * def.handling) - (s.yawRate || 0)) * Math.min(1, dt * 3);
  else s.yawRate = 0;
  s.yaw += s.yawRate * dt;
  const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw);
  const nx = s.x + (sy * s.speed - cy * s.side) * dt;
  const nz = s.z + (cy * s.speed + sy * s.side) * dt;
  const res = resolveCircle(map, nx, nz, vehicleRadius(def), s.y);
  let impact = 0;
  if (res.hit) { impact = Math.abs(s.speed); s.speed *= -0.3; s.side = 0; }
  s.x = res.x; s.z = res.z;
  const g2 = heightAt(map, s.x, s.z);
  if (s.y < g2) { if (airborne && (s.speed > 12)) impact = Math.max(impact, s.speed); s.y = g2; }
  s.vx = sy * s.speed - cy * s.side; s.vz = cy * s.speed + sy * s.side;
  s.pitch = (s.pitch || 0) + ((s.speed / vmax) * 0.28 - (s.pitch || 0)) * Math.min(1, dt * 3);
  s.roll = (s.roll || 0) + ((-(s.side / vmax) * 0.6 + s.yawRate * 0.15) - (s.roll || 0)) * Math.min(1, dt * 3);
  return impact;
}

export function stepVehicle(s, def, input, dt, map) {
  return def.kind === 'heli' ? stepHeli(s, def, input, dt, map) : stepGround(s, def, input, dt, map);
}

function approach(v, target, step) { return v < target ? Math.min(target, v + step) : Math.max(target, v - step); }

export function maxPlausibleSpeed(def) {
  if (!def) return SPRINT_SPEED * 1.3 + 1;
  return def.maxSpeed * KMH * 1.25 + 4; // zapas na zjazd z górki
}
