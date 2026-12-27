// Fizyka ruchu v2 (+ v6: drift na ręcznym, zderzenia sprężyste): teren (wysokość, nachylenie), poślizg boczny i hamulec ręczny,
// przechyły nadwozia (zawieszenie), helikopter z bezwładnością.
// Konwencja: yaw = 0 -> przód w +Z, przód = (sin yaw, cos yaw), prawo = (-cos yaw, sin yaw).
// Wysokość y jest bezwzględna (poziom terenu + wysokość nad nim).
import { clamp, wrapAngle } from './geom.js';
import { hullOnWave } from './waves.js';
import { resolveCircle, isOnRoad, heightAt, slopeAt, groundAt, DEEP_WATER, WATER_LEVEL, deckAt, terrainAt } from './map.js';
import { KMH, vehicleRadius, vehicleSize } from './vehicles.js';
import { bodyOf, hitWorld } from './collide.js';
import { throughWall } from './walls.js';
import { smashThings } from './smash.js';
import { clampPerch, platY } from './lysy.js';
import { ladderAt, ladderBelow, ladderYaw, CLIMB_SPEED } from './ladders.js';
import { PALLET_SPEED } from './rotex.js';
import { HAUL_SPEED, HAUL_CROUCH } from './kombajn.js';
import { WET } from './weather.js';
import { NITRO } from './tuning.js';
import { canRoll, startRoll, rollVelocity, ROLL_FROM } from './stamina.js';

export const FOOT_SPEED = 5.2;
export const SPRINT_SPEED = 8.3;
export const CROUCH_SPEED = 2.1;
export const JUMP_SPEED = 5.4;    // m/s w górę → skok ok. 1.1 m, ~0.8 s w powietrzu
export const JUMP_GRAVITY = 13;   // trochę mocniej niż 9.81 – skok jest żwawszy
export const MAX_JUMP_H = 1.3;
export const PLAYER_RADIUS = 0.45;
export const HELI_MAX_ALT = 120;
export const HELI_CLIMB = 10, HELI_DESCENT = 9; // m/s
// v19: samolot; lotnia i paralotnia – GLIDERS przy stepGlide
export const EDGE_DROP = 3;       // uskok (m), od którego krawędź dachu / mostu zatrzymuje pieszego bez paralotni
export const PLANE_MAX_ALT = 450; // m n.p.m.
export const PLANE_CLIMB = 8, PLANE_DIVE = 12;
export const PLANE_LAND_VY = 4.5; // przyziemienie szybciej niż tyle m/s w dół = rozbicie
export const PLANE_CRASH = 999;   // zwracane jako „uderzenie”, gdy samolot się rozbił
// v20: skok z dachu wieżowca bez lotni / paralotni = swobodny spadek i śmierć po upadku z wysokości
export const FALL_GRAVITY = 9.81;
export const FALL_DEATH_H = 10;   // upadek z większej wysokości (m) zabija
// v46: pływanie (morze i rzeki). y pływaka = stopy pod powierzchnią; auto w wodzie trzyma się tuż pod nią, żeby było je widać.
export const SWIM_Y = -1.2, SWIM_SPEED = 2.4, SWIM_FAST = 3.8, CAR_WATER_Y = -0.75;
export const isSwimming = (map, p) => p.y < -0.9 && terrainAt(map, p.x, p.z) < DEEP_WATER;
const G = 9.81;
// v38: skoki aut i motocykli
export const CAR_GRAVITY = 11;    // m/s² w locie
export const CAR_AIR_MAX = 40;    // m nad ziemią – tyle najwyżej przyjmuje serwer
export const HARD_LANDING = 9;    // m/s – mocniejsze lądowanie uszkadza pojazd
const AIR_MIN_SPEED = 9;          // m/s – wolniej auto zawsze trzyma się podłoża
const AIR_FOLLOW = 12;            // 1/s – jak szybko zawieszenie nadąża za podłożem
const AIR_HOLD = 4;               // m/s² – zapas zawieszenia, żeby auto nie odrywało się na każdej nierówności
const AIR_MIN_H = 1.5;            // m – v54: niższego skoku nie ma, opony trzymają się drogi (małe górki nie wyrzucają auta w górę)
// v50: jazda na tylnym kole (motocykl): Shift + gaz unosi przód (rad), puszczenie Shift go opuszcza, hamulec – szybko.
// Powyżej WHEELIE_BAL motocykl sam leci do tyłu, a przy WHEELIE_MAX się przewraca.
export const WHEELIE_BAL = 0.75, WHEELIE_MAX = 1.2;
const SIDE_ACC = 21;              // m/s² – granica przyspieszenia bocznego w zakręcie (+12 · handling)

// Pieszy. input: { f, r, yaw (kamera), sprint, jump (wybicie), crouch, roll (v68: przewrót) }
// Stan: x,y,z, vx,vz, jh (wysokość nad ziemią w skoku), vy, crouch.
export function stepFoot(s, input, dt, map) {
  if (s.glide || s.fall || s.ladder) s.dodge = null;
  if (s.glide) return stepGlide(s, input, dt, map);
  if (s.fall) return stepFall(s, dt, map);
  if (!s.dodge && tryLadder(s, input, map)) return stepLadder(s, input, dt);
  const swim = s.swim = heightAt(map, s.x, s.z, s.y) < DEEP_WATER; // v46
  const air = (s.jh || 0) > 0 || (s.vy || 0) > 0;
  if (swim || s.pallet || s.haul || s.perch) s.dodge = null; else if (input.roll && !air && canRoll(s)) startRoll(s, input);
  s.crouch = !!input.crouch && !air && !swim && !s.pallet; // v29: z wózkiem paletowym bez kucania i skoków
  if (input.jump && !air && !swim && !s.crouch && !s.dodge && !s.perch && !s.pallet && !s.haul) { s.vy = JUMP_SPEED; s.jh = 0.001; s.jumped = true; }
  let spd = s.pallet ? PALLET_SPEED : s.haul ? (s.crouch ? HAUL_CROUCH : HAUL_SPEED) : s.crouch ? CROUCH_SPEED : input.sprint ? SPRINT_SPEED : FOOT_SPEED;
  if (swim) spd = input.sprint ? SWIM_FAST : SWIM_SPEED;
  let f = input.f || 0, r = input.r || 0;
  const len = Math.hypot(f, r);
  if (len > 1) { f /= len; r /= len; }
  if (f < 0) spd *= 0.7; // cofanie wolniej
  const sy = Math.sin(input.yaw), cy = Math.cos(input.yaw);
  let vx = (sy * f - cy * r) * spd, vz = (cy * f + sy * r) * spd;
  // stromizna spowalnia
  const yh = s.y; // v20: wysokość postaci – w wieżowcu z piętrami wybiera podłogę jej piętra
  const sl = slopeAt(map, s.x, s.z, 1.5, yh);
  const up = (vx * sl.dx + vz * sl.dz) / Math.max(0.01, spd);
  if (up > 0.35 && !swim) { vx *= 0.5; vz *= 0.5; }
  const rv = s.dodge && rollVelocity(s, dt); // v68: w przewrocie prędkość jest z góry ustalona, sterowanie wraca po nim
  if (rv) { const k = (rv[0] * sl.dx + rv[1] * sl.dz) / ROLL_FROM > 0.35 ? 0.5 : 1; vx = rv[0] * k; vz = rv[1] * k; }
  // płynne przyspieszanie (w powietrzu słabe sterowanie – skok zachowuje rozpęd)
  const acc = rv ? 25 : air ? 2.5 : swim ? 3 : 12;
  s.vx = (s.vx || 0) + (vx - (s.vx || 0)) * Math.min(1, dt * acc);
  s.vz = (s.vz || 0) + (vz - (s.vz || 0)) * Math.min(1, dt * acc);
  if (input.push) { s.vx = input.push.vx; s.vz = input.push.vz; } // v68: koziołkuje po wyskoku z auta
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
  const res = resolveCircle(map, s.x + s.vx * dt, s.z + s.vz * dt, PLAYER_RADIUS, heightAt(map, s.x, s.z, yh) + 0.5 + (s.jh || 0));
  if (throughWall(map, s.x, s.z, yh ?? 0, res.x, res.z, yh ?? 0)) { res.x = s.x; res.z = s.z; s.vx = 0; s.vz = 0; } // v90: mebel przy cienkiej ścianie wypychał na jej drugą stronę
  // v19/v20: krawędź dachu wieżowca: z lotnią / paralotnią w ekwipunku startujemy w lot, bez niej – skok w dół (śmierć).
  // Krawędź mostu dalej zatrzymuje.
  // v46: dno nie liczy się jako uskok – z brzegu i nabrzeża wchodzi się do wody; z wózkiem albo łupem w rękach nie
  const h1 = heightAt(map, res.x, res.z, yh), g0 = Math.max(heightAt(map, s.x, s.z, yh), SWIM_Y), g1 = Math.max(h1, SWIM_Y);
  if ((s.pallet || s.haul) && h1 < DEEP_WATER && !swim) { res.x = s.x; res.z = s.z; s.vx = 0; s.vz = 0; }
  if (g0 - g1 > EDGE_DROP) {
    const dk = deckAt(map, s.x, s.z), roof = dk && dk.kind === 'roof' && g0 >= dk.y - 1;
    if (dk && s.canGlide && g0 >= dk.y - 1) { s.glide = true; s.gv = null; s.y = g0 + (s.jh || 0); s.jh = 0; s.vy = 0; s.x = res.x; s.z = res.z; s.crouch = false; s.speed = Math.hypot(s.vx, s.vz); return s; }
    if (roof) { s.fall = true; s.fallTop = g0; s.y = g0 + (s.jh || 0); s.jh = 0; s.vy = Math.max(0, s.vy || 0); s.x = res.x; s.z = res.z; s.crouch = false; s.speed = Math.hypot(s.vx, s.vz); return s; }
    res.x = s.x; res.z = s.z; s.vx = 0; s.vz = 0;
  }
  // v50: wejście na rzecz (auto, skrzynia, ławka…) albo zejście z niej: wysokość bezwzględna zostaje, więc postać spada, a nie przeskakuje
  let landed = false; const yAbs = g0 + (s.jh || 0), gn = Math.max(h1, SWIM_Y), on = (x, z, g) => g - groundAt(map, x, z, yh) > 0.01;
  if (Math.abs(gn - g0) > 0.01 && (on(s.x, s.z, g0) || on(res.x, res.z, gn))) { s.jh = Math.max(0, yAbs - gn); s.drop = Math.max(0, (s.drop || 0) + g0 - gn); if (!s.jh && (s.vy || 0) < 0) { landed = s.vy < -2; s.vy = 0; } }
  s.x = res.x; s.z = res.z;
  s.landed = landed;
  if ((s.jh || 0) > 0 || (s.vy || 0) > 0) {
    s.vy = (s.vy || 0) - JUMP_GRAVITY * dt;
    s.jh = Math.min(MAX_JUMP_H + (s.drop || 0), (s.jh || 0) + s.vy * dt);
    if (s.jh <= 0) { s.jh = 0; s.drop = 0; s.landed = s.vy < -2; s.vy = 0; }
  } else { s.jh = 0; s.vy = 0; s.drop = 0; }
  s.y = Math.max(heightAt(map, s.x, s.z, yh), SWIM_Y) + s.jh;
  s.speed = Math.hypot(s.vx, s.vz);
  if (s.speed > 0.3) s.moveYaw = Math.atan2(s.vx, s.vz);
  return s;
}

// v42: drabina (shared/ladders.js) – wystarczy w nią wejść: z dołu idąc na nią, z góry idąc przez krawędź nad nią.
// toward > 0 – gracz idzie w stronę ściany (w górę), < 0 – od niej (w dół); liczy się kierunek kamery.
function toward(L, input) {
  const f = input.f || 0, r = input.r || 0, sy = Math.sin(input.yaw), cy = Math.cos(input.yaw), n = Math.max(1, Math.hypot(f, r));
  return -((sy * f - cy * r) * L.fx + (cy * f + sy * r) * L.fz) / n;
}
function tryLadder(s, input, map) {
  if (s.ladder) return true;
  if (s.pallet || s.haul || !(input.f || input.r)) return false;
  const up = s.perch ? null : ladderAt(map, s.x, s.z, s.y);
  if (up && toward(up, input) > 0.35) { s.ladder = up; return true; }
  const down = ladderBelow(map, s.x, s.z, s.y);
  if (down && toward(down, input) < -0.35) { s.ladder = down; s.perch = null; return true; }
  return false;
}
function stepLadder(s, input, dt) {
  const L = s.ladder, w = toward(L, input), v = Math.abs(w) > 0.25 ? w * CLIMB_SPEED : 0, put = (p, y) => { s.x = p.x; s.z = p.z; s.y = y; };
  put(L, Math.max(L.y0, Math.min(L.y1, s.y + v * dt)));
  Object.assign(s, { vx: 0, vz: 0, vy: 0, jh: 0, crouch: false, landed: false, speed: Math.abs(v), moveYaw: ladderYaw(L) });
  if (input.jump) { s.ladder = null; s.vx = L.fx * 2; s.vz = L.fz * 2; s.fall = true; s.fallTop = s.y; } // puszcza drabinę i spada
  else if (v > 0 && s.y >= L.y1) { s.ladder = null; s.perch = L.board || null; put(L.top, L.y1); }
  else if (v < 0 && s.y <= L.y0) { s.ladder = null; put(L.foot, L.y0); }
  return s;
}

// v20: swobodny spadek (skok z dachu bez lotni). Rozpęd poziomy zostaje, sterowania brak.
// Po dotknięciu ziemi: s.fall = false, s.fellH = wysokość upadku (serwer decyduje o śmierci).
export function stepFall(s, dt, map) {
  s.vy = (s.vy || 0) - FALL_GRAVITY * dt;
  const y = (s.y ?? 0) + s.vy * dt;
  const res = resolveCircle(map, s.x + (s.vx || 0) * dt, s.z + (s.vz || 0) * dt, PLAYER_RADIUS, y + 0.3);
  if (res.hit) { s.vx = 0; s.vz = 0; }
  s.x = res.x; s.z = res.z;
  const g = Math.max(heightAt(map, s.x, s.z, y), WATER_LEVEL - 0.6);
  s.landed = false;
  if (y <= g) { s.fall = false; s.fellH = (s.fallTop ?? y) - g; s.fallTop = null; s.y = g; s.vy = 0; s.jh = 0; s.vx = 0; s.vz = 0; s.landed = true; }
  else s.y = y;
  s.speed = Math.hypot(s.vx || 0, s.vz || 0);
  return s;
}

// v43: lot lotnią (s.hang) i paralotnią. Prędkość i wysokość to jedna energia: nurkowanie rozpędza, a wyrównanie [S]
// oddaje prędkość z powrotem w wysokość; za wolno = przepadanie. Skręca się przechyłem: kurs nadąża za kamerą
// (A/D – ostrzejszy zakręt), a w zakręcie opada się szybciej. Przy ziemi poduszka powietrzna łagodzi przyziemienie.
// Stan: gv (prędkość lotu), gYaw (kurs), gBank (przechył, + w prawo), gPitch (+ nos w dół).
export const GLIDERS = {
  hang: { min: 8.5, cruise: 13.5, max: 23, acc: 3.6, sink: 2.0, turn: 0.95, bank: 0.85 },
  para: { min: 6.5, cruise: 9.5, max: 14, acc: 2.6, sink: 2.1, turn: 1.15, bank: 0.55 },
};
const glideSink = (P, v) => P.sink + (v > P.cruise ? 0.032 : 0.2) * (v - P.cruise) ** 2 * (13.5 / P.cruise);
export function stepGlide(s, input, dt, map) {
  const P = s.hang ? GLIDERS.hang : GLIDERS.para;
  const f = clamp(input.f || 0, -1, 1), r = clamp(input.r || 0, -1, 1);
  if (s.gv == null) { // start: rozbieg i pierwszy podmuch w skrzydło
    s.gv = Math.max(P.min, Math.min(P.cruise, s.speed || 0)); s.gYaw = (s.speed || 0) > 1 ? Math.atan2(s.vx, s.vz) : input.yaw;
    s.gBank = 0; s.gPitch = 0; s.gRate = 0; s.vy = 0;
  }
  // kurs: przechył narasta płynnie, z niego wynika prędkość kątowa
  const want = r ? -r * P.turn : clamp(wrapAngle(input.yaw - s.gYaw) * 1.7, -P.turn, P.turn);
  s.gRate += (want - s.gRate) * Math.min(1, dt * 3.2);
  s.gYaw = wrapAngle(s.gYaw + s.gRate * dt);
  s.gBank = -s.gRate / P.turn * P.bank;
  // prędkość
  const tv = f > 0 ? P.cruise + (P.max - P.cruise) * f : P.cruise + (P.cruise - P.min) * f, v0 = s.gv;
  s.gAcc = (s.gAcc || 0) + (clamp((tv - s.gv) * 0.9, -P.acc, P.acc) - (s.gAcc || 0)) * Math.min(1, dt * 4);
  s.gv = clamp(s.gv + s.gAcc * dt, 3, P.max);
  // pionowo: opadanie własne + wymiana prędkości na wysokość
  const g0 = Math.max(heightAt(map, s.x, s.z, s.y), WATER_LEVEL - 0.6), alt = (s.y ?? g0) - g0;
  let sink = Math.min(7, glideSink(P, s.gv)) / Math.cos(s.gBank) ** 1.5;
  let vy = -sink - v0 * (s.gv - v0) / Math.max(dt, 1e-3) / G;
  if (alt < 6) vy = Math.max(vy, -(1 + alt * 0.7)); // poduszka powietrzna
  s.vy = (s.vy || 0) + (vy - (s.vy || 0)) * Math.min(1, dt * 5);
  s.gPitch += (clamp(-s.vy / Math.max(6, s.gv) - 0.12 + s.gAcc * 0.05, -0.45, 0.6) - s.gPitch) * Math.min(1, dt * 4);
  s.vx = Math.sin(s.gYaw) * s.gv; s.vz = Math.cos(s.gYaw) * s.gv;
  const y = (s.y ?? g0) + s.vy * dt;
  const nx = s.x + s.vx * dt, nz = s.z + s.vz * dt, res = resolveCircle(map, nx, nz, s.hang ? 1.2 : PLAYER_RADIUS, y + 0.3);
  if (res.hit) { s.gv = Math.max(3, s.gv - 14 * dt); s.vx = (res.x - s.x) / Math.max(dt, 1e-3); s.vz = (res.z - s.z) / Math.max(dt, 1e-3); }
  s.x = res.x; s.z = res.z;
  const g = heightAt(map, s.x, s.z, y), floor = Math.max(g, WATER_LEVEL - 0.6);
  s.landed = false;
  s.speed = Math.hypot(s.vx, s.vz);
  if (y <= floor) { s.glide = false; s.gv = null; s.y = floor; s.jh = 0; s.vy = 0; s.landed = true; s.vx *= 0.45; s.vz *= 0.45; s.speed *= 0.45; } // dobieg
  else s.y = y;
  if (s.speed > 0.3) s.moveYaw = Math.atan2(s.vx, s.vz);
  return s;
}

// Auto / motocykl. input: { throttle, steer (prawo=+1), brake (ręczny), wet 0..1 (v36: mokra droga – shared/weather.js) }.
// Stan: x,y,z,yaw, vx,vz (prędkość w świecie), speed (składowa do przodu), yawRate, pitch, roll, lean.
// v38: air (w powietrzu), vy (prędkość pionowa), airT (czas lotu), land (siła lądowania w tym kroku, m/s),
//      sus (ugięcie zawieszenia w m, ujemne = dobite), splash (wpadł do głębokiej wody – serwer wyławia).
// Zwraca siłę uderzenia w przeszkodę (m/s).
export function stepGround(s, def, input, dt, map) {
  // stały, krótki krok – jazda i skoki wychodzą tak samo przy 25 i przy 144 FPS
  const n = Math.max(1, Math.ceil(dt / 0.0201)), h = dt / n;
  let impact = 0, land = 0;
  for (let i = 0; i < n; i++) { impact = Math.max(impact, groundStep(s, def, input, h, map)); land = Math.max(land, s.land); }
  s.land = land;
  return impact;
}

// v54: jak wysoko nad ziemię wyniosłoby auto, gdyby teraz się oderwało (tor lotu nad terenem przed autem, do 2,4 s).
// Kończy liczenie, gdy skok jest już dość duży, żeby go oddać.
function jumpHeight(ground, x, y, z, vx, vz, vy) {
  let best = 0;
  for (let t = 0.1; t <= 2.4; t += 0.1) {
    const h = y + vy * t - 0.5 * CAR_GRAVITY * t * t - ground(x + vx * t, z + vz * t);
    if (h < 0 && t > 0.3) break;
    if (h > best) best = h;
    if (best >= AIR_MIN_H) break;
  }
  return best;
}

// v66: zderzenie zmieniło prędkość o dv m/s – im mocniej, tym dłużej opony ślizgają się bez panowania (ok. 0,2–0,65 s).
export function knock(s, dv) { if (dv > 2.5) s.kick = Math.max(s.kick || 0, clamp(dv / 12, 0.25, 0.9)); }

const FLAT = { dx: 0, dz: 0 };
function groundStep(s, def, input, dt, map) {
  const moto = def.kind === 'moto';
  // v46: w wodzie (s.splash) auto stoi na CAR_WATER_Y, a most nad nim nie jest podłożem
  const hint = s.splash ? CAR_WATER_Y : undefined, ground = (x, z) => { const h = heightAt(map, x, z, hint); return h < DEEP_WATER ? Math.max(h, CAR_WATER_Y) : h; };
  const groundY = ground(s.x, s.z);
  if (!s.air || s.y == null) s.y = groundY;
  s.land = 0;
  // kontakt kół z podłożem: 1 = pełny, 0 = w powietrzu (mały podskok na nierówności nie odbiera panowania nad autem)
  const c = s.air ? 1 - clamp((s.y - groundY - 0.12) / 0.35, 0, 1) : 1;
  const road = isOnRoad(map, s.x, s.z) ? 1 : 0;
  s.rd = s.rd == null ? road : s.rd + clamp(road - s.rd, -3 * dt, 3 * dt); // zjazd na pobocze hamuje płynnie, bez szarpnięcia
  const vref = def.maxSpeed * KMH, vmax = vref * (def.offroad + ((def.onroad ?? 1) - def.offroad) * s.rd) * (input.nitro ? NITRO.boost : 1); // onroad < 1: traktor Łysego, na drodze wolniejszy niż po ziemi
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), rx = -fz, rz = fx;
  let vx = s.vx ?? fx * (s.speed || 0), vz = s.vz ?? fz * (s.speed || 0);
  let vF = vx * fx + vz * fz, vR = vx * rx + vz * rz;
  const thr = input.dead ? 0 : clamp(input.throttle || 0, -1, 1); // dead: zalany silnik
  const wet = clamp(input.wet || 0, 0, 1);
  // skręt kierownicy narasta płynnie, a wraca szybciej (klawisze są zero-jedynkowe)
  const want = clamp(input.steer || 0, -1, 1), st0 = s.st || 0;
  const turnIn = (moto ? 7 : 6) * (1 - 0.4 * clamp(Math.abs(vF) / vref, 0, 1)), back = Math.abs(want) < Math.abs(st0) || want * st0 < 0;
  s.st = st0 + clamp(want - st0, -(back ? 10 : turnIn) * dt, (back ? 10 : turnIn) * dt);
  let accel = 0;
  if (thr > 0) {
    if (vF < -0.5) accel = 14;
    else if (vF < vmax) accel = def.accel * thr * (1.25 - 0.75 * (vF / vmax)) * (1 - WET.accel * wet);
    if (input.nitro && accel > 0 && vF > 0) accel += vref * (NITRO.boost - 1) / 1.5 * (1 - WET.accel * wet); // z pełnej prędkości +20% w ok. sekundę
  } else if (thr < 0) {
    if (vF > 0.5) accel = -15 * (1 - WET.brake * wet);
    else if (vF > -vmax * 0.3) accel = -def.accel * 0.6 * -thr;
  } else accel = -Math.sign(vF) * Math.min(Math.abs(vF) / dt, 1.2 + Math.abs(vF) * 0.05);
  // hamulec ręczny: blokuje tylne koła – auto mniej hamuje, ale traci przyczepność boczną (drift).
  // Poślizg (slip) narasta szybko, a po puszczeniu spacji zanika powoli – z gazem i kontrą można go utrzymać.
  const hb = !!input.brake && Math.abs(vF) > 3;
  const slideKeep = thr > 0 && Math.abs(vR) > 3;
  s.slip = hb ? Math.min(1, (s.slip || 0) + dt * 6) : Math.max(0, (s.slip || 0) - dt * (slideKeep ? 0.7 : 2) * (1 - WET.recover * wet));
  if (input.brake) accel += -Math.sign(vF) * Math.min(Math.abs(vF) / dt, (moto ? 7 : 4.5) * (1 - WET.brake * wet));
  if (vF > vmax) accel = Math.min(accel, -clamp(1.5 + (vF - vmax) * 0.9, 1.5, 9));
  // grawitacja na zboczu
  const sl = s.splash ? FLAT : slopeAt(map, s.x, s.z, 2);
  const slopeF = sl.dx * fx + sl.dz * fz, slopeR = sl.dx * rx + sl.dz * rz;
  accel -= G * slopeF * 0.75;
  vF += accel * c * dt;
  if (def.limiter && !s.kick) vF = clamp(vF, -vref, vref); // ukradzione auto NPC: nawet z górki nie szybciej niż maxSpeed
  // przyczepność boczna: wysoka normalnie, niska na ręcznym i poza drogą -> poślizg
  let grip = (moto ? 12 : 10) * (0.6 + def.handling * 0.6) * (0.65 + 0.35 * s.rd) * (1 - WET.grip * wet);
  grip *= 1 - (moto ? 0.6 : 0.88) * s.slip;
  // v66: zaraz po mocnym zderzeniu opony nie trzymają – auto ślizga się i obraca, zamiast od razu wracać na tor
  const kick = s.kick = Math.max(0, (s.kick || 0) - dt * 1.4); grip *= 1 - 0.85 * kick;
  vR *= Math.exp(-grip * c * dt);
  vR -= G * slopeR * 0.3 * c * dt;
  // skręt
  const absV = Math.abs(vF);
  const steerGrip = clamp(absV / 4, 0, 1) * (1 - 0.55 * clamp(absV / vref, 0, 1)) * (1 - WET.steer * wet * clamp(absV / vref, 0, 1));
  let rate = def.handling * (moto ? 2.5 : 2.0) * steerGrip;
  // przy dużej prędkości ogranicza go przyczepność (przyspieszenie boczne) – auto nie jest nerwowe na prostej
  if (absV > 1) rate = Math.min(rate, (SIDE_ACC + 12 * def.handling + (moto ? 4 : 0)) / absV);
  if (s.wh > 0) rate *= 1 - 0.55 * Math.min(1, s.wh / 0.5); // przednie koło w górze słabo skręca
  const targetRate = -s.st * rate * Math.sign(vF || 1) * (1 + (moto ? 0.35 : 0.8) * s.slip);
  s.yawRate = (s.yawRate || 0) + (targetRate - (s.yawRate || 0)) * Math.min(1, dt * ((moto ? 9 : 7) + 4 * s.slip) * (1 - 0.88 * kick)) * c;
  if (c < 1) s.yawRate *= Math.exp(-0.35 * (1 - c) * dt); // w locie auto dalej się obraca, tylko powoli wytraca obrót
  s.yaw += s.yawRate * dt;
  const nfx = Math.sin(s.yaw), nfz = Math.cos(s.yaw), nrx = -nfz, nrz = nfx;
  // przy pełnej przyczepności prędkość obraca się prawie razem z autem (reszta = lekki uślizg w zakręcie);
  // w poślizgu pęd zostaje w starym kierunku, a w powietrzu nie zmienia się wcale
  const keep = (1 - Math.max(moto ? 0.08 : 0.2, (moto ? 0.5 : 0.85) * s.slip, 0.85 * kick, (moto ? WET.slideMoto : WET.slideCar) * wet)) * c;
  const ox = fx * vF + rx * vR, oz = fz * vF + rz * vR;
  vx = ox + (nfx * vF + nrx * vR - ox) * keep; vz = oz + (nfz * vF + nrz * vR - oz) * keep;
  if (s.splash) { const k = Math.exp(-2.6 * dt); vx *= k; vz *= k; } // woda szybko hamuje
  // ruch + kolizje (w locie auto przelatuje nad niskimi przeszkodami)
  // v66: prawdziwy obrys auta; uderzenie w róg obraca, a słabsze rzeczy (płot, latarnia, kosz) się rozbijają
  const res = bodyOf({ x: s.x + vx * dt, z: s.z + vz * dt, yaw: s.yaw, vx, vz, w: s.yawRate }, def, vehicleSize(def)), y0 = s.y + 0.5;
  let impact = map.onSmash ? smashThings(map, res, y0, map.onSmash) : 0;
  const wall = hitWorld(map, res, y0);
  if (wall) {
    impact = Math.max(impact, wall.imp);
    // otarcie o ścianę tylko trochę zwalnia i prostuje auto wzdłuż niej
    if (wall.imp < 6 && vF > 4 && Math.hypot(res.vx, res.vz) > 3) {
      const off = wrapAngle(Math.atan2(res.vx, res.vz) - s.yaw);
      if (Math.abs(off) < 0.9) s.yaw += off * Math.min(1, 10 * dt);
    }
  }
  knock(s, Math.hypot(res.vx - vx, res.vz - vz));
  vx = res.vx; vz = res.vz; s.yawRate = res.w;
  // v46: woda nie zatrzymuje auta na brzegu – wjeżdża się do niej (silnik gaśnie, patrz drown w vehicles.js)
  const deep = heightAt(map, res.x, res.z, hint) < DEEP_WATER, hNew = ground(res.x, res.z);
  s.x = res.x; s.z = res.z;
  const sp = Math.hypot(vx, vz);
  // --- pion: wyskok ze wzniesienia, lot, lądowanie
  const dh = hNew - groundY, climb = dh / dt; // tak szybko koła musiałyby iść w górę / w dół, żeby trzymać się podłoża
  if (!s.air) {
    if (dh > 0.25 + sp * dt * 0.5) s.vg = 0; // próg (początek mostu, krawężnik, rampa) – to nie jest skocznia, nie może wybić auta w górę
    else {
      const vg = s.vg ?? climb;
      const ledge = dh < -0.3 - sp * dt * 0.5; // próg w dół: auto z niego spada, ale bez wybicia w górę
      const up = Math.min(vg, sp * 0.5, 14), lifts = sp > AIR_MIN_SPEED && (vg - climb) * AIR_FOLLOW > CAR_GRAVITY + AIR_HOLD;
      const big = (ledge || lifts) && jumpHeight(ground, s.x, groundY, s.z, vx, vz, up) >= AIR_MIN_H;
      if (ledge || big) {
        // podłoże ucieka spod kół szybciej, niż auto może opadać – lecimy z prędkością pionową sprzed grzbietu
        s.air = true; s.airT = 0; s.vy = big ? up : Math.min(up, 0); s.pr = 0; s.rr = 0;
      } else s.vg = vg + (climb - vg) * Math.min(1, dt * AIR_FOLLOW);
    }
  }
  const sl2 = deep ? FLAT : slopeAt(map, s.x, s.z, moto ? 1 : 2);
  if (s.air) {
    s.airT += dt;
    s.y += s.vy * dt - 0.5 * CAR_GRAVITY * dt * dt;
    s.vy -= CAR_GRAVITY * dt;
    if (s.y <= hNew) {
      const along = deep ? 0 : clamp(sl2.dx * vx + sl2.dz * vz, -sp * 0.7, sp * 0.7);
      s.land = Math.max(0, along - s.vy); // zeskok na zbocze opadające w kierunku jazdy jest miękki, na płaskie – twardy
      s.air = false; s.vy = 0; s.vg = along;
      s.susV = (s.susV || 0) - s.land * 0.42;
      if (deep) { s.splash = true; vx *= 0.3; vz *= 0.3; }
      else {
        const f = 1 - clamp((s.land - 5) * 0.02, 0, 0.3); vx *= f; vz *= f;
        // lądowanie bokiem: opony chwytają stopniowo (ślizg), zamiast natychmiast prostować auto
        const side = Math.abs(vx * nrx + vz * nrz);
        if (side > 3 && s.airT > 0.25) s.slip = Math.max(s.slip, Math.min(moto ? 0.5 : 0.8, side / 14));
      }
    }
  } else s.splash = deep;
  if (!s.air) s.y = hNew;
  s.vx = vx; s.vz = vz;
  s.speed = vx * nfx + vz * nfz;
  if (moto) impact = Math.max(impact, wheelie(s, def, input, thr, vref, dt));
  // --- nadwozie: nachylenie terenu + „zawieszenie” (kiwnięcie przy przyspieszaniu, przechył w zakręcie)
  const terrPitch = Math.atan(sl2.dx * nfx + sl2.dz * nfz);
  const terrRoll = Math.atan(sl2.dx * nrx + sl2.dz * nrz);
  const hAir = s.air ? s.y - hNew : 0;
  if (s.air && hAir > 0.12) {
    // w locie nadwozie ma własny obrót: przód powoli opada za torem lotu, gaz lekko unosi maskę, hamulec ją opuszcza,
    // a tuż nad ziemią auto układa się do zbocza, na które spada
    const near = s.vy < 0 ? 1 - clamp((hAir + s.vy * 0.25) / 1.5, 0, 1) : 0;
    const path = clamp(-Math.atan2(s.vy, Math.max(sp, 8)) * 0.8 - thr * 0.07, -0.6, 0.6);
    const tp = path + (-terrPitch - path) * near, k = 5 + 45 * near, d = 2.6 + 9 * near;
    s.pr = (s.pr || 0) + ((tp - (s.pitch || 0)) * k - (s.pr || 0) * d) * dt;
    s.pitch = clamp((s.pitch || 0) + s.pr * dt, -0.9, 0.9);
    const tr = -terrRoll * near + s.st * (moto ? 0.3 : 0.1);
    s.rr = (s.rr || 0) + ((tr - (s.roll || 0)) * (3 + 45 * near) - (s.rr || 0) * (2 + 9 * near)) * dt;
    s.roll = clamp((s.roll || 0) + s.rr * dt, -0.7, 0.7);
    s.lean = moto ? s.roll : 0;
  } else {
    const latAcc = s.yawRate * s.speed;
    s.pitch = (s.pitch || 0) + ((-terrPitch + clamp(-accel * 0.012, -0.08, 0.08)) - (s.pitch || 0)) * Math.min(1, dt * 9);
    if (moto) {
      s.lean = (s.lean || 0) + (clamp(-latAcc * 0.06, -0.7, 0.7) - (s.lean || 0)) * Math.min(1, dt * 8);
      s.roll = s.lean - terrRoll * 0.3;
    } else {
      s.roll = (s.roll || 0) + ((-terrRoll + clamp(latAcc * 0.008, -0.09, 0.09)) - (s.roll || 0)) * Math.min(1, dt * 8);
      s.lean = 0;
    }
    s.pr = 0; s.rr = 0;
  }
  // sprężyna zawieszenia: w locie koła opadają, przy lądowaniu nadwozie siada i raz się odbija
  const rest = hAir > 0.12 ? 0.07 : 0;
  s.susV = (s.susV || 0) + ((rest - (s.sus || 0)) * 170 - (s.susV || 0) * 15) * dt;
  s.sus = clamp((s.sus || 0) + s.susV * dt, -0.2, 0.12);
  const side = vx * nrx + vz * nrz;
  s.drift = c > 0.5 && Math.abs(side) > 2.5 ? Math.abs(side) : 0;
  s.vRight = side;
  return impact;
}

// s.wh – uniesienie przodu (rad), s.whV – jego prędkość, s.whLand – z jaką siłą opadło przednie koło (dźwięk).
function wheelie(s, def, input, thr, vref, dt) {
  s.wh ||= 0; s.whV ||= 0;
  if (s.air) { s.wh *= Math.exp(-1.2 * dt); s.whV = 0; return 0; }
  const up = !!input.sprint && thr > 0 && !input.brake && s.speed > 3 && !s.splash && !s.whFall;
  if (!up && s.wh <= 0) { s.whFall = false; return 0; }
  const lean = s.wh / WHEELIE_BAL - 1; // < 0: ciężar ciągnie przód w dół, > 0: przechodzi za tylne koło
  let a;
  if (up) a = 8.5 * clamp(def.accel / 9, 0.87, 1.05) * (1 - 0.35 * clamp(s.speed / vref, 0, 1)) + 4.5 * lean;
  else a = s.whFall ? -22 : input.brake || thr < 0 ? -16 : thr > 0 ? -4.5 : -8; // bez Shift kierowca kładzie się do przodu
  s.whV += (a - 2.6 * s.whV) * dt;
  s.wh += s.whV * dt;
  if (s.wh >= WHEELIE_MAX) { // przesadził: motocykl zrzuca przód, traci pęd i trochę wytrzymałości
    s.wh = WHEELIE_MAX; s.whV = -3; s.whFall = true;
    s.vx *= 0.45; s.vz *= 0.45; s.speed *= 0.45;
    return 8;
  }
  if (s.wh <= 0) { s.whLand = Math.max(s.whLand || 0, -s.whV); s.wh = 0; s.whV = 0; s.whFall = false; }
  return 0;
}

// Helikopter. input: { throttle, steer (obrót), strafe, up -1..1 }
// v43: maszyna ma masę – najpierw się pochyla, potem rozpędza; po puszczeniu gazu szybuje i sama wytraca prędkość,
// w zakręcie lekko się ślizga i kładzie do środka. Pion też z bezwładnością, a tuż nad ziemią opada wolniej (miękkie lądowanie).
// Wysokość nie „przykleja się” do terenu: nad doliną maszyna zostaje na swoim poziomie, a nad pułapem łagodnie schodzi.
export function stepHeli(s, def, input, dt, map) {
  const ground = heightAt(map, s.x, s.z);
  if (s.y == null || s.y < ground) s.y = ground;
  const alt = s.y - ground, vmax = def.maxSpeed * KMH, up = clamp(input.up || 0, -1, 1);
  const airborne = alt > 0.7;
  // --- pion
  let tv = up > 0 ? HELI_CLIMB * up : HELI_DESCENT * up;
  if (alt > HELI_MAX_ALT - 10) tv = Math.min(tv, clamp((HELI_MAX_ALT - alt) * 0.8, -7, HELI_CLIMB)); // pułap nad terenem
  tv = Math.max(tv, -(1 + alt * 0.8));                                                             // poduszka powietrzna
  let vy = s.vy || 0;
  vy += clamp((tv - vy) * 3, -13, 11) * dt;
  if (alt < 6) vy = Math.max(vy, -(2 + alt * 1.2));
  // --- obrót: im szybciej, tym szerszy zakręt
  const spd0 = Math.hypot(s.speed || 0, s.side || 0);
  const yr = airborne ? -clamp(input.steer || 0, -1, 1) * 1.75 * def.handling * (1 - 0.45 * Math.min(1, spd0 / vmax)) : 0;
  s.yawRate = (s.yawRate || 0) + (yr - (s.yawRate || 0)) * Math.min(1, dt * (airborne ? 3.5 : 10));
  const dy = s.yawRate * dt;
  s.yaw += dy;
  // pęd zostaje w starym kierunku – po obrocie część prędkości robi się boczna
  let f = (s.speed || 0) * Math.cos(dy) - (s.side || 0) * Math.sin(dy), sd = (s.side || 0) * Math.cos(dy) + (s.speed || 0) * Math.sin(dy);
  // --- poziomo: pochylenie (af, as) goni drążek, przyspieszenie wynika z pochylenia
  const thr = clamp(input.throttle || 0, -0.5, 1), str = clamp(input.strafe || 0, -1, 1);
  const aMax = def.accel * 1.7;
  const wantF = airborne ? clamp((thr * vmax - f) * (thr ? 1.2 : 0.45), -aMax * 1.3, aMax) : clamp(-f * 6, -18, 18);
  const wantS = airborne ? clamp((str * vmax * 0.35 - sd) * 2.6, -28, 28) : clamp(-sd * 6, -18, 18);
  const k = Math.min(1, dt * (airborne ? 5 : 20));
  s.af = (s.af || 0) + (wantF - (s.af || 0)) * k; s.as = (s.as || 0) + (wantS - (s.as || 0)) * k;
  f += s.af * dt; sd += s.as * dt;
  const tot = Math.hypot(f, sd); if (tot > vmax) { f *= vmax / tot; sd *= vmax / tot; }
  if (!airborne && !thr && !str && tot < 0.05) { f = 0; sd = 0; }
  const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw);
  let vx = sy * f - cy * sd, vz = cy * f + sy * sd;
  const nx = s.x + vx * dt, nz = s.z + vz * dt;
  const res = resolveCircle(map, nx, nz, vehicleRadius(def), s.y);
  if (throughWall(map, s.x, s.z, s.y, res.x, res.z, s.y, true)) { res.x = s.x; res.z = s.z; vy = Math.max(1.5, vy); } // v90: siadanie na niskim dachu wypychało śmigłowiec przez sąsiedni dom
  let impact = 0;
  if (res.hit) { // odbicie tylko od ściany (prędkość wzdłuż niej zostaje)
    const hx = res.x - nx, hz = res.z - nz, hl = Math.hypot(hx, hz);
    if (hl > 1e-6) {
      const vn = (vx * hx + vz * hz) / hl;
      if (vn < 0) { impact = -vn; vx -= 1.3 * vn * hx / hl; vz -= 1.3 * vn * hz / hl; f = vx * sy + vz * cy; sd = -vx * cy + vz * sy; s.af = 0; s.as = 0; }
    } else { impact = tot; f = 0; sd = 0; vx = vz = 0; }
  }
  s.x = res.x; s.z = res.z;
  s.y += vy * dt;
  const g2 = heightAt(map, s.x, s.z);
  if (s.y <= g2) {
    // zderzenie ze zboczem: liczy się to, jak szybko teren podchodzi pod płozy
    const into = Math.max(-vy, (g2 - s.y) / Math.max(dt, 1e-3));
    if (into > 7) impact = Math.max(impact, Math.min(into, tot + Math.abs(vy)));
    if (into > 7) { f *= 0.6; sd *= 0.6; }
    s.y = g2; vy = Math.max(0, vy);
  }
  s.vy = vy; s.speed = f; s.side = sd; s.vx = vx; s.vz = vz;
  // --- wygląd: nos w dół przy rozpędzaniu, w górę przy hamowaniu; przechył do środka zakrętu i w stronę lotu bokiem
  const air = Math.min(1, alt / 2);
  const tp = clamp((f / vmax) * 0.13 + (s.af / aMax) * 0.24, -0.35, 0.4) * air;
  const tr = clamp(s.as * 0.012 + (sd / vmax) * 0.25 - s.yawRate * (0.12 + 0.55 * tot / vmax), -0.5, 0.5) * air;
  s.pitch = (s.pitch || 0) + (tp - (s.pitch || 0)) * Math.min(1, dt * 5);
  s.roll = (s.roll || 0) + (tr - (s.roll || 0)) * Math.min(1, dt * 5);
  return impact;
}

// v19: łódź motorowa. v68: pełny gaz = def.maxSpeed, kadłub to pływak na sprężynie – na szybkości wybija się z grzbietu fali,
// leci i siada z powrotem. Na płyciźnie i brzegu (dawniej niewidzialna ściana) wjeżdża dnem na ląd, hamuje i boksuje w miejscu:
// gaz już jej nie ruszy, a [S] powoli ściąga ją do wody. Pomosty, pas na morzu i budynki dalej są ścianą.
export const BOAT_HOP = 2.2; // m – najwyżej tyle nad falą
const BOAT_DRAFT = 0.3, BOAT_ROOM = 2.6, BOAT_END = 2.5, BOAT_CREEP = 1.3, BOAT_KICK = 3.5, CALM = { y: 0, pitch: 0, roll: 0, slopeF: 0, slopeR: 0 };
// Dno albo brzeg pod łodzią; deck – stoi tam pomost, pas albo most tak niski, że łódź (na wysokości y) się pod nim nie zmieści.
function boatBed(map, x, z, y) {
  const t = terrainAt(map, x, z), q = groundAt(map, x, z, SWIM_Y);
  return q > t + 0.5 ? { h: t, deck: q < y + BOAT_ROOM } : { h: Math.max(t, q), deck: false };
}
export function stepBoat(s, def, input, dt, map) {
  const n = Math.max(1, Math.ceil(dt / 0.02 - 1e-6)), h = dt / n; let impact = 0, slam = 0;
  for (let i = 1; i <= n; i++) { impact = Math.max(impact, boatStep(s, def, input, h, map, input.sea != null ? hullOnWave(map, s.x, s.z, s.yaw, input.sea - dt + i * h) : CALM)); slam = Math.max(slam, s.slam); }
  s.slam = slam;
  return impact;
}
// Najbliższa woda od łodzi stojącej na brzegu (gdy nie wiadomo, skąd wjechała, bo za ster siadł ktoś inny).
function nearWater(map, x, z) {
  for (let r = 3; r <= 45; r += 3) for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, q = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r }, b = boatBed(map, q.x, q.z, 0.2); if (!b.deck && b.h < -0.8) return q; }
  return null;
}
function boatStep(s, def, input, dt, map, W) {
  if (s.hy == null) { s.afloat = s.waveY = null; s.hop = s.wasHop = false; } // nowy kierowca albo teleport
  const vmax = def.maxSpeed * KMH, thr = clamp(input.throttle || 0, -1, 1);
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), rx = -fz, rz = fx;
  let vx = s.vx ?? fx * (s.speed || 0), vz = s.vz ?? fz * (s.speed || 0);
  let vF = vx * fx + vz * fz, vR = vx * rx + vz * rz;
  // --- co jest pod kadłubem: fala albo grunt
  const y0 = s.hy ?? W.y, yd = s.hop ? 0.2 : Math.max(0.2, y0), bed = (f) => boatBed(map, s.x + fx * f, s.z + fz * f, yd).h + BOAT_DRAFT, bB = bed(BOAT_END), bC = bed(0), bS = bed(-BOAT_END);
  const sup = Math.max(bC, (bB + bS) / 2), base = Math.max(W.y, sup), land = sup > W.y;
  const air = s.hop = s.hy != null && s.hy > base + 0.15;
  const k = air ? 0 : clamp((Math.max(bC, bB, bS) - W.y) / 0.25, 0, 1); // jak mocno łódź siedzi na gruncie
  s.aground = k; if (!k && !air) s.afloat = { x: s.x, z: s.z };
  // --- śruba, opór wody i gruntu
  if (!air) {
    const q = clamp(vF / vmax, -1, 1);
    if (thr > 0) vF += def.accel * thr * (1 - k) * (vF < 0 ? 1 : 1 - q * q * 0.94) * dt;
    else if (thr < 0) vF = vF > 0.3 ? vF - 7 * -thr * (1 - k) * dt : Math.max(-vmax * 0.25, vF - def.accel * 0.4 * -thr * (1 - k) * dt);
    else vF -= Math.sign(vF) * Math.min(Math.abs(vF), (0.8 + Math.abs(vF) * 0.09) * dt);
    if (vF > vmax) vF = Math.max(vmax, vF - 9 * dt);
    // v50: pod falę łódź zwalnia, z fali przyspiesza, a boczna fala ją znosi
    vF -= 9.81 * 0.3 * W.slopeF * (1 - k) * dt; vR -= 9.81 * 0.4 * W.slopeR * (1 - k) * dt;
    if (k) { // tarcie o dno: z pełnej prędkości staje po kilkunastu metrach
      const v = Math.hypot(vF, vR), m = v > 0 ? Math.max(0, v - (24 + v * 0.8) * (1 + 1.5 * Math.abs(bB - bS) / (2 * BOAT_END)) * k * dt) / v : 0; vF *= m; vR *= m;
    }
  }
  s.spin = k > 0.15 && Math.abs(thr) > 0 && Math.abs(vF) < 2 ? 1 : 0; // boksuje
  // --- skręt: kadłub obraca się, a pęd dogania go z poślizgiem; w powietrzu i na gruncie ster nie działa
  const steer = clamp(input.steer || 0, -1, 1), sp = Math.abs(vF);
  const target = -steer * def.handling * 1.15 * clamp(sp / 4, 0, 1) * (1 - 0.3 * clamp(sp / vmax, 0, 1)) * (vF < 0 ? -1 : 1) * (1 - k);
  if (!air) s.yawRate = (s.yawRate || 0) + (target - (s.yawRate || 0)) * Math.min(1, dt * (k ? 10 : 3));
  const dy = (s.yawRate || 0) * dt, cd = Math.cos(dy), sd = Math.sin(dy);
  s.yaw += dy;
  [vF, vR] = [vF * cd - vR * sd, vR * cd + vF * sd];
  if (!air) { // część pędu bocznego wraca do przodu (kadłub „zacina się” w wodę), reszta idzie w fale
    const r1 = vR * Math.exp(-2.6 * dt); vF = Math.sign(vF || 1) * Math.sqrt(vF * vF + (vR * vR - r1 * r1) * 0.6); vR = r1;
  }
  const nfx = Math.sin(s.yaw), nfz = Math.cos(s.yaw), nrx = -nfz, nrz = nfx;
  vx = nfx * vF + nrx * vR; vz = nfz * vF + nrz * vR;
  if (k > 0.15 && thr < 0 && vF < 0.5) { // [S]: śruba wstecz powoli ściąga łódź tam, skąd wjechała na brzeg
    const A = s.afloat ||= nearWater(map, s.x, s.z), dx = A ? A.x - s.x : -nfx, dz = A ? A.z - s.z : -nfz, d = Math.hypot(dx, dz) || 1; vx = dx / d * BOAT_CREEP; vz = dz / d * BOAT_CREEP;
  }
  // --- ściany
  const R = vehicleRadius(def);
  let nx = s.x + vx * dt, nz = s.z + vz * dt, impact = 0;
  const res = resolveCircle(map, nx, nz, R * 0.8, WATER_LEVEL + y0 + 0.6);
  if (res.hit) { impact = Math.abs(vF) * 0.5; nx = res.x; nz = res.z; vx *= 0.5; vz *= 0.5; }
  const v = Math.hypot(vx, vz), ux = v > 1e-3 ? vx / v : nfx, uz = v > 1e-3 ? vz / v : nfz, keel = base - BOAT_DRAFT;
  const wall = (r) => { const q = boatBed(map, nx + ux * r, nz + uz * r, yd); return q.deck || q.h > keel + 0.6 + r * 1.35; }; // pomost albo urwisko
  if (wall(R * 0.9) || wall(0)) { impact = Math.max(impact, v * 0.6); nx = s.x; nz = s.z; vx *= -0.2; vz *= -0.2; }
  s.x = nx; s.z = nz; s.vx = vx; s.vz = vz;
  s.speed = vx * nfx + vz * nfz;
  // --- pion: wyporność trzyma kadłub przy tafli, ale w dół ciągnie go tylko grawitacja – z grzbietu fali łódź wylatuje
  const wv = clamp((base - (s.waveY ?? base)) / dt, land ? -2.5 : -7, land ? 2.5 : 7); s.waveY = base;
  if (s.hy == null) { s.hy = base; s.hv = 0; }
  let a = -9.81; s.slam = 0;
  if (!air) {
    if (s.wasHop && (s.hv || 0) < wv - 1.2) { s.slam = wv - s.hv; const f = 1 - Math.min(0.04, s.slam * 0.006); s.vx *= f; s.vz *= f; s.speed *= f; }
    // w ślizgu woda niesie kadłub od spodu, więc nad grzbietem fali prawie nic nie ściąga go w dół i pęd wyrzuca go w górę
    const plane = land ? 0 : clamp((s.speed - 9) / 14, 0, 1);
    a = Math.max(-9.81 * (1 - 0.8 * plane), (base - s.hy) * 110 - (s.hv - wv) * 13) + plane * Math.max(0, wv) * BOAT_KICK;
  }
  s.wasHop = air;
  s.hv += a * dt; s.hy += s.hv * dt;
  if (s.hy > base + BOAT_HOP) { s.hy = base + BOAT_HOP; s.hv = Math.min(s.hv, 0); }
  if (s.hy < base - 0.4) { s.hy = base - 0.4; s.hv = Math.max(s.hv, wv); }
  s.air = air; s.airT = air ? (s.airT || 0) + dt : 0;
  s.y = WATER_LEVEL + s.hy;
  // --- przechyły: na wodzie jak fala, na brzegu jak grunt, w locie dziób idzie za torem lotu (opada powoli)
  const eB = Math.max(bB, W.y), eS = Math.max(bS, W.y);
  const tp = air ? -Math.atan2(s.hv, Math.max(12, Math.abs(s.speed))) * 0.8 : land || k ? -Math.atan2(eB - eS, 2 * BOAT_END) : W.pitch;
  let tr = air ? 0 : W.roll;
  if (k) { const l = (d) => Math.max(W.y, boatBed(map, s.x + nfz * d, s.z - nfx * d, yd).h + BOAT_DRAFT); tr = clamp(Math.atan2(l(1.1) - l(-1.1), 2.2), -0.4, 0.4); }
  const e = Math.min(1, dt * (air ? 2.2 : 7));
  s.tp = (s.tp || 0) + (tp - (s.tp || 0)) * e; s.tr = (s.tr || 0) + (tr - (s.tr || 0)) * e;
  s.gasP = (s.gasP || 0) + (-clamp(s.speed / vmax, -1, 1) * 0.09 * (1 - k) - (s.gasP || 0)) * Math.min(1, dt * 3); // dziób w górę przy gazie
  s.gasR = (s.gasR || 0) + (clamp(s.yawRate * s.speed * 0.012, -0.22, 0.22) - (s.gasR || 0)) * Math.min(1, dt * 3);
  // pitch / roll / hop idą do innych graczy – bez samej fali, bo tę każdy liczy u siebie
  s.wPitch = W.pitch; s.wRoll = W.roll; s.wY = W.y;
  s.pitch = s.tp + s.gasP - W.pitch; s.roll = s.tr + s.gasR - W.roll;
  s.lean = 0; s.drift = 0; s.slip = 0;
  return impact;
}

// v19: samolot (zręcznościowo). W/S – gaz / hamulec (na ziemi mocny), A/D – skręt z przechyłem,
// Spacja/Shift – w górę, Ctrl/C – w dół. Poniżej prędkości startowej (def.stall) samolot nie wzleci,
// a w powietrzu zaczyna opadać. Każde uderzenie w budynek, przyziemienie zbyt szybkim opadaniem
// albo w wodę = rozbicie (zwraca PLANE_CRASH i ustawia s.crashed).
export function stepPlane(s, def, input, dt, map) {
  const vmax = def.maxSpeed * KMH, stall = (def.stall || 70) * KMH;
  let ground = heightAt(map, s.x, s.z);
  if (s.y == null || s.y < ground) s.y = ground;
  const onGround = s.y - ground < 0.05 && !((s.vy || 0) > 0.01);
  const thr = clamp(input.throttle || 0, -1, 1), up = clamp(input.up || 0, -1, 1);
  let sp = s.speed || 0;
  if (thr > 0) sp += def.accel * thr * Math.max(0, 1 - 0.7 * sp / vmax) * dt;
  else if (thr < 0) sp -= (onGround ? 10 : 4) * -thr * dt;
  else sp -= (onGround ? 1.2 : 0.35) * dt;
  if (input.brake && onGround) sp -= 10 * dt;
  sp = clamp(sp, 0, vmax);
  // pion
  let vy = s.vy || 0, target;
  if (onGround) target = up > 0 && sp >= stall ? PLANE_CLIMB * 0.7 : 0;
  else if (sp >= stall) target = up > 0 ? PLANE_CLIMB * up * (0.6 + 0.4 * sp / vmax) : up < 0 ? PLANE_DIVE * up : 0;
  else target = -(1 - sp / stall) * 14 - 1.5 + (up > 0 ? 1 : 0); // przeciągnięcie: im wolniej, tym szybciej spada
  vy += clamp(target - vy, -7 * dt, 7 * dt);
  if (vy < -2 && !onGround) sp = Math.min(vmax, sp - vy * 0.12 * dt); // nurkowanie rozpędza
  // skręt: w powietrzu przechyłem, na ziemi kołowanie
  const steer = clamp(input.steer || 0, -1, 1);
  const tr = onGround ? -steer * 0.8 * clamp(sp / 5, 0, 1) * (1 - 0.6 * clamp(sp / stall, 0, 1)) : -steer * def.handling * 0.85;
  s.yawRate = (s.yawRate || 0) + (tr - (s.yawRate || 0)) * Math.min(1, dt * 2.5);
  s.yaw += s.yawRate * dt;
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  const R = vehicleRadius(def);
  const ny = Math.min(PLANE_MAX_ALT, s.y + vy * dt);
  const res = resolveCircle(map, s.x + fx * sp * dt, s.z + fz * sp * dt, R, Math.max(s.y, ny) + 0.3);
  s.crashed = false;
  let impact = 0;
  if (res.hit) {
    if (onGround && sp < 4) { sp = 0; } // powolne kołowanie w przeszkodę – tylko stop
    else { s.crashed = true; impact = PLANE_CRASH; }
  }
  s.x = res.x; s.z = res.z;
  ground = heightAt(map, s.x, s.z);
  s.y = ny;
  if (s.y <= ground) {
    const water = ground < WATER_LEVEL - 0.3 && !deckAt(map, s.x, s.z);
    if (!onGround && (vy < -PLANE_LAND_VY || water)) { s.crashed = true; impact = PLANE_CRASH; }
    if (water && sp > 1) { s.crashed = true; impact = PLANE_CRASH; }
    s.y = ground; vy = Math.max(0, vy);
  }
  s.vy = vy; s.speed = sp;
  s.vx = fx * sp; s.vz = fz * sp;
  const air = s.y - ground > 0.05;
  s.pitch = (s.pitch || 0) + ((air ? -Math.atan2(vy, Math.max(sp, 8)) : 0) - (s.pitch || 0)) * Math.min(1, dt * 4);
  s.roll = (s.roll || 0) + ((air ? clamp(-s.yawRate * 0.9, -0.7, 0.7) : 0) - (s.roll || 0)) * Math.min(1, dt * 3);
  s.lean = 0; s.drift = 0; s.slip = 0; s.side = 0;
  return impact;
}

export function stepVehicle(s, def, input, dt, map) {
  if (def.kind === 'heli') return stepHeli(s, def, input, dt, map);
  if (def.kind === 'plane') return stepPlane(s, def, input, dt, map);
  if (def.kind === 'boat') return stepBoat(s, def, input, dt, map);
  return stepGround(s, def, input, dt, map);
}

function approach(v, target, step) { return v < target ? Math.min(target, v + step) : Math.max(target, v - step); }

export function maxPlausibleSpeed(def) {
  if (!def) return SPRINT_SPEED * 1.3 + 1;
  return def.maxSpeed * KMH * 1.25 + 4; // zapas na zjazd z górki
}
