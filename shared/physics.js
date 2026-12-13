// Prosta, arkadowa fizyka ruchu. Konwencja: yaw = 0 -> przód w +Z,
// wektor przodu = (sin yaw, cos yaw). Prawo względem przodu = (-cos yaw, sin yaw).
import { clamp } from './geom.js';
import { resolveCircle, isOnRoad } from './map.js';
import { KMH, vehicleRadius } from './vehicles.js';

export const FOOT_SPEED = 5.5;
export const SPRINT_SPEED = 8.5;
export const PLAYER_RADIUS = 0.5;
export const HELI_MAX_ALT = 90;
export const HELI_CLIMB = 9;

// Pieszy. input: { f: -1..1 (przód/tył), r: -1..1 (prawo/lewo), yaw (kierunek kamery), sprint }
export function stepFoot(s, input, dt, map) {
  const spd = input.sprint ? SPRINT_SPEED : FOOT_SPEED;
  let f = input.f || 0, r = input.r || 0;
  const len = Math.hypot(f, r);
  if (len > 1) { f /= len; r /= len; }
  const sy = Math.sin(input.yaw), cy = Math.cos(input.yaw);
  const vx = (sy * f - cy * r) * spd, vz = (cy * f + sy * r) * spd;
  let x = s.x + vx * dt, z = s.z + vz * dt;
  const res = resolveCircle(map, x, z, PLAYER_RADIUS, 0);
  s.x = res.x; s.z = res.z; s.y = 0;
  s.speed = len > 0.01 ? spd * Math.min(1, len) : 0;
  if (len > 0.01) s.yaw = Math.atan2(vx, vz);
  return s;
}

// Auto / motocykl. input: { throttle -1..1, steer -1..1 (prawo = +1), brake bool }
// Zwraca siłę uderzenia w przeszkodę (m/s) – do obrażeń pojazdu.
export function stepGround(s, def, input, dt, map) {
  const onRoad = isOnRoad(map, s.x, s.z);
  const vmax = def.maxSpeed * KMH * (onRoad ? 1 : def.offroad);
  const thr = clamp(input.throttle || 0, -1, 1);
  let v = s.speed || 0;
  if (input.brake) v = approach(v, 0, 22 * dt);
  else if (thr > 0) {
    if (v < 0) v = approach(v, 0, 16 * dt);
    else if (v < vmax) v = Math.min(vmax, v + def.accel * thr * (1 - 0.5 * (v / vmax)) * dt * 1.4);
  } else if (thr < 0) {
    if (v > 0.5) v = approach(v, 0, 16 * dt);
    else v = Math.max(-vmax * 0.3, v - def.accel * 0.6 * -thr * dt);
  } else v = approach(v, 0, (2 + Math.abs(v) * 0.08) * dt);
  if (v > vmax) v = approach(v, vmax, 9 * dt); // np. zjazd z drogi w pole

  const absV = Math.abs(v);
  const vref = def.maxSpeed * KMH;
  const grip = clamp(absV / 5, 0, 1) * (1 - 0.5 * clamp(absV / vref, 0, 1));
  const turn = def.handling * (def.kind === 'moto' ? 2.6 : 2.1) * grip;
  s.yaw -= clamp(input.steer || 0, -1, 1) * turn * Math.sign(v) * dt;
  s.lean = def.kind === 'moto' ? -clamp(input.steer || 0, -1, 1) * grip * 0.45 : 0;

  const nx = s.x + Math.sin(s.yaw) * v * dt, nz = s.z + Math.cos(s.yaw) * v * dt;
  const res = resolveCircle(map, nx, nz, vehicleRadius(def) * 0.85, 0);
  let impact = 0;
  if (res.hit) { impact = absV; v *= -0.2; }
  s.x = res.x; s.z = res.z; s.y = 0; s.speed = v;
  return impact;
}

// Helikopter. input: { throttle (przód/tył), steer (obrót), strafe, up -1..1 }
export function stepHeli(s, def, input, dt, map) {
  s.y = clamp((s.y || 0) + (input.up || 0) * HELI_CLIMB * dt, 0, HELI_MAX_ALT);
  const airborne = s.y > 1.5;
  const vmax = def.maxSpeed * KMH;
  const targetF = airborne ? clamp(input.throttle || 0, -0.5, 1) * vmax : 0;
  const targetS = airborne ? clamp(input.strafe || 0, -1, 1) * vmax * 0.35 : 0;
  s.speed = approach(s.speed || 0, targetF, def.accel * dt * 1.6);
  s.side = approach(s.side || 0, targetS, def.accel * dt);
  if (airborne) s.yaw -= clamp(input.steer || 0, -1, 1) * 1.4 * def.handling * dt;
  const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw);
  const nx = s.x + (sy * s.speed - cy * s.side) * dt;
  const nz = s.z + (cy * s.speed + sy * s.side) * dt;
  const res = resolveCircle(map, nx, nz, vehicleRadius(def), s.y);
  let impact = 0;
  if (res.hit) { impact = Math.abs(s.speed); s.speed *= -0.3; s.side = 0; }
  s.x = res.x; s.z = res.z;
  s.pitch = (s.speed / vmax) * 0.25; s.roll = -(s.side / vmax) * 0.6;
  return impact;
}

export function stepVehicle(s, def, input, dt, map) {
  return def.kind === 'heli' ? stepHeli(s, def, input, dt, map) : stepGround(s, def, input, dt, map);
}

function approach(v, target, step) {
  if (v < target) return Math.min(target, v + step);
  return Math.max(target, v - step);
}

// Maksymalna wiarygodna prędkość (m/s) używana przez serwer do walidacji ruchu.
export function maxPlausibleSpeed(def) {
  if (!def) return SPRINT_SPEED * 1.3 + 1;
  return def.maxSpeed * KMH * 1.2 + 3;
}
