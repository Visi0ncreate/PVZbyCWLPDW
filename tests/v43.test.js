// v43: latanie i lotnisko na morzu – uderzenia łomem w samolot i łódź (każde zadane z bliska się liczy),
// lotnia / paralotnia, helikopter, płyta postojowa lotniska.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { heightAt, generateMap, AIRPORT, SEA_RUNWAY } from '../shared/map.js';
import { stepFoot, stepVehicle, GLIDERS, HELI_MAX_ALT } from '../shared/physics.js';
import { VEHICLE_BY_ID, vehicleRadius } from '../shared/vehicles.js';

function toSea(ctx) {
  const { game, P, advance } = ctx, M = game.map.mission, p = P('t0');
  p.x = M.npc.x + 1; p.z = M.npc.z; p.y = heightAt(game.map, p.x, p.z);
  game.handle('t0', { t: 'mission', a: 'start' });
  const van = game.vehicles.get(game.mission.vanId);
  p.x = van.x + 1; p.z = van.z; game.handle('t0', { t: 'enter', id: van.id });
  van.x = M.drop.x; van.z = M.drop.z; van.speed = 0; game.mission.s = M.length;
  game.handle('t0', { t: 'mission', a: 'deliver' });
  advance(0.1);
  return { boat: game.vehicles.get(game.mission.boatId), plane: game.vehicles.get(game.mission.planeId) };
}
// cios dokładnie tak, jak wysyła go klient: poziomo za kamerą (yaw), lekko w dół
function clientSwing(ctx, x, z, yaw, wait = 0.75) {
  const { game, P, advance } = ctx, p = P('t0');
  p.x = x; p.z = z; p.cur = 'crowbar';
  const l = Math.hypot(1, 0.1);
  game.handle('t0', { t: 'shoot', ox: x, oy: p.y + 1.4, oz: z, dx: Math.sin(yaw) / l, dy: -0.1 / l, dz: Math.cos(yaw) / l });
  advance(wait);
}
// punkt w układzie pojazdu (side w prawo, f do przodu) → świat
const at = (v, side, f) => ({ x: v.x + Math.sin(v.yaw) * f - Math.cos(v.yaw) * side, z: v.z + Math.cos(v.yaw) * f + Math.sin(v.yaw) * side });

test('v43: łom liczy się przy samolocie z każdej strony, także gdy gracz stoi tuż przy nim', () => {
  const ctx = makeGame({ thieves: 1, police: 1 }), { plane } = toSea(ctx), def = VEHICLE_BY_ID.m_plane;
  ctx.P('t0').y = plane.y; plane.def = 'm_plane';
  const push = vehicleRadius(def) * 0.75 + 0.4; // tak blisko dopuszcza gracza klient (pushOutOfVehicles)
  const miss = [];
  for (let k = 0; k < 16; k++) for (const r of [push, push + 0.4, push + 1]) {
    const a = k / 16 * Math.PI * 2, s = Math.sin(a) * r, f = Math.cos(a) * r, q = at(plane, s, f);
    plane.lockHits = 0; plane.locked = true;
    clientSwing(ctx, q.x, q.z, Math.atan2(plane.x - q.x, plane.z - q.z));
    if (plane.lockHits !== 1) miss.push(`${(a * 57.3).toFixed(0)}°/${r.toFixed(2)}`);
  }
  assert.deepEqual(miss, []);
  // dziób, ogon i końcówki skrzydeł – patrząc na najbliższy element
  for (const [s, f, ts, tf] of [[0, 5.6, 0, 4], [1.8, -5, 0, -5], [6.6, 0.8, 5.5, 0.8], [-6.6, 0.8, -5.5, 0.8], [2, -4, 0, -4]]) {
    const q = at(plane, s, f), t = at(plane, ts, tf); plane.lockHits = 0;
    clientSwing(ctx, q.x, q.z, Math.atan2(t.x - q.x, t.z - q.z));
    assert.equal(plane.lockHits, 1, `cios z (${s}, ${f})`);
  }
  // plecami do samolotu i z daleka – nie
  plane.lockHits = 0;
  let q = at(plane, push, 0); clientSwing(ctx, q.x, q.z, Math.atan2(q.x - plane.x, q.z - plane.z)); assert.equal(plane.lockHits, 0, 'plecami');
  q = at(plane, 0, 9); clientSwing(ctx, q.x, q.z, Math.atan2(plane.x - q.x, plane.z - q.z)); assert.equal(plane.lockHits, 0, 'z daleka');
});

test('v43: 10 ciosów w rytmie klienta z opóźnieniami sieci = 10 zaliczonych', () => {
  const ctx = makeGame({ thieves: 1, police: 1 }), { plane } = toSea(ctx);
  ctx.P('t0').y = plane.y;
  const q = at(plane, 3.55, 0), yaw = Math.atan2(plane.x - q.x, plane.z - q.z);
  for (let i = 0; i < 9; i++) clientSwing(ctx, q.x, q.z, yaw, i % 2 ? 0.9 : 0.5); // co drugi pakiet spóźniony o 0,2 s
  assert.equal(plane.lockHits, 9);
  // ale zasypywanie serwera ciosami nic nie daje
  for (let i = 0; i < 5; i++) clientSwing(ctx, q.x, q.z, yaw, 0.05);
  assert.ok(plane.lockHits <= 10);
});

// ---------------------------------------------------------------- fizyka lotu
const map = generateMap();
const DT = 1 / 60;
function launch(hang) { // zejście z krawędzi Wieży Wschodniej na południe
  const t = map.towers[1], s = { x: t.x, z: t.z + t.s / 2 - 0.6, y: t.y, yaw: 0, vx: 0, vz: 0, canGlide: true, hang };
  for (let i = 0; i < 60 && !s.glide; i++) stepFoot(s, { f: 1, r: 0, yaw: 0 }, DT, map);
  assert.ok(s.glide);
  s.x = 0; s.z = -1500; s.y = 300; // wolna przestrzeń nad morzem
  return s;
}
const fly = (s, sec, input) => { for (let t = 0; t < sec && s.glide; t += DT) stepFoot(s, { f: 0, r: 0, yaw: 0, ...input }, DT, map); return s; };

test('v43: lotnia – nurkowanie rozpędza, wyrównanie zamienia prędkość w wysokość, a energia nie bierze się znikąd', () => {
  const s = fly(launch(true), 6), y0 = s.y, z0 = s.z;
  assert.ok(Math.abs(s.gv - GLIDERS.hang.cruise) < 0.5, `prędkość przelotowa ${s.gv}`);
  fly(s, 5); const ratio = (s.z - z0) / (y0 - s.y);
  assert.ok(ratio > 5 && ratio < 9, `doskonałość ${ratio.toFixed(1)}`);
  const y1 = s.y; fly(s, 5, { f: 1 });
  assert.ok(s.gv > 19 && y1 - s.y > 5 * 3, 'nurkowanie: szybciej i niżej');
  const y2 = s.y, e2 = s.y + s.gv ** 2 / 19.62; let top = y2;
  for (let i = 0; i < 180; i++) { fly(s, DT, { f: -1 }); top = Math.max(top, s.y); }
  assert.ok(top > y2 + 1, `świeca w górę (${(top - y2).toFixed(1)} m)`);
  assert.ok(s.y + s.gv ** 2 / 19.62 < e2, 'energia tylko maleje');
  // długie hamowanie to nie winda: opada szybciej niż w locie przelotowym
  fly(s, 3, { f: -1 }); const y3 = s.y; fly(s, 3, { f: -1 }); assert.ok(y3 - s.y > 3 * GLIDERS.hang.sink);
});

test('v43: lotnia skręca płynnie przechyłem za kamerą i klawiszami A/D; paralotnia jest wolniejsza', () => {
  const s = fly(launch(true), 3);
  fly(s, 0.1, { yaw: Math.PI / 2 }); assert.ok(Math.abs(s.gYaw) < 0.05, 'nie obraca się w miejscu');
  fly(s, 0.6, { yaw: Math.PI / 2 }); assert.ok(s.gBank < -0.3, 'przechył w lewo, w stronę zakrętu');
  fly(s, 5, { yaw: Math.PI / 2 }); assert.ok(Math.abs(s.gYaw - Math.PI / 2) < 0.1 && Math.abs(s.gBank) < 0.1, 'kurs jak kamera, skrzydło wyrównane');
  const y = s.gYaw; fly(s, 1, { yaw: s.gYaw, r: 1 }); assert.ok(s.gYaw < y - 0.4 && s.gBank > 0.5, 'D = w prawo');
  const p = fly(launch(false), 8); assert.ok(Math.abs(p.gv - GLIDERS.para.cruise) < 0.5);
});

test('v43: lądowanie na lotni jest miękkie nawet z nurkowania', () => {
  const s = launch(true); const t = map.towers[1]; Object.assign(s, { x: t.x, z: t.z + 150, y: 90 });
  let vy = 0; for (let i = 0; i < 60 * 120 && s.glide; i++) { vy = s.vy; stepFoot(s, { f: 1, r: 0, yaw: Math.PI / 2 }, DT, map); }
  assert.ok(!s.glide && s.gv == null && vy > -5, `przyziemienie ${vy.toFixed(1)} m/s`);
});

const HELI = VEHICLE_BY_ID.t_heli, B = map.bases.police;
const run = (s, sec, input = {}) => { let imp = 0; for (let t = 0; t < sec - 1e-9; t += DT) imp = Math.max(imp, stepVehicle(s, HELI, input, DT, map)); return imp; };
const hover = (alt = 60) => { const s = { x: B.helipad.x, z: B.helipad.z, yaw: 0, speed: 0 }; s.y = heightAt(map, s.x, s.z) + alt; return s; };

test('v43: helikopter wznosi się i zatrzymuje płynnie, siada miękko i trzyma się pułapu', () => {
  const s = hover(0), y0 = s.y; run(s, 0.1, { up: 1 }); assert.ok(s.y - y0 < 0.3, 'bez skoku w górę');
  run(s, 3, { up: 1 }); assert.ok(s.vy > 8 && s.y - y0 > 15);
  run(s, 1.5); assert.ok(Math.abs(s.vy) < 0.3, 'zawis'); const y = s.y; run(s, 3); assert.ok(Math.abs(s.y - y) < 0.5);
  assert.ok(run(s, 12, { up: -1 }) < 2.5 && s.y === heightAt(map, s.x, s.z), 'zniżanie do końca = miękkie lądowanie bez uszkodzeń');
  run(s, 30, { up: 1 }); assert.ok(s.y - heightAt(map, s.x, s.z) <= HELI_MAX_ALT + 1);
});

test('v43: helikopter ma bezwładność, przechyla się w zakręt i nie skacze z wysokością nad terenem', () => {
  const s = hover(100); s.x = 0; s.z = -1400; s.y = 90;
  run(s, 1.2, { throttle: 1 }); assert.ok(s.speed > 4 && s.speed < 20 && s.pitch > 0.1, 'nos w dół, dopiero nabiera prędkości');
  run(s, 14, { throttle: 1 }); const v = s.speed; assert.ok(v > HELI.maxSpeed / 3.6 * 0.9 && v <= HELI.maxSpeed / 3.6 + 0.01);
  run(s, 1.5, { throttle: 1, steer: 1 }); assert.ok(s.yaw < -0.3 && s.roll > 0.2 && s.side < -2, 'D: skręt w prawo, przechył w prawo, ślizg na zewnątrz');
  run(s, 1); const v1 = s.speed; assert.ok(v1 > 15, 'po puszczeniu gazu szybuje'); run(s, 14); assert.ok(Math.abs(s.speed) < 3, 'i sam wytraca prędkość');
  run(s, 2, { throttle: 1 }); run(s, 0.8, { throttle: -1 }); assert.ok(s.pitch < 0, 'hamując, zadziera nos');
  // nad zboczem: wysokość bezwzględna nie skacze razem z terenem
  const m = map.volcano, h = { x: m.x - 200, z: m.z, y: 0, yaw: Math.PI / 2, speed: 40 }; h.y = heightAt(map, m.x, m.z) + 70; let step = 0;
  for (let t = 0; t < 12; t += DT) { const y = h.y; stepVehicle(h, HELI, { throttle: 1 }, DT, map); step = Math.max(step, Math.abs(h.y - y)); }
  assert.ok(step < 0.3, `krok wysokości ${step.toFixed(2)} m`);
});

test('v43: serwer przyjmuje nurkowanie lotnią, ale dalej nie pozwala nią wzlatywać', () => {
  const ctx = makeGame({ thieves: 1, police: 1 }), { game, P, advance } = ctx, t = game.map.towers[1], p = P('t0');
  game._inventory.addItem(p, 'hangglider', 1); game.teleport(p, t.x, t.y, t.z + t.s / 2 - 0.5, 0);
  let { x, y, z } = p; const seq = p.tpSeq;
  for (let i = 0; i < 12; i++) { advance(0.3); z += 23 * 0.3; y -= 1.5; game.handle('t0', { t: 'st', seq, x, y, z, yaw: 0, speed: 23, gl: 1 }); }
  assert.equal(p.tpSeq, seq, 'bez cofania gracza'); assert.ok(p.glide && Math.abs(p.z - z) < 0.01);
  game.handle('t0', { t: 'st', seq, x, y: y + 40, z, yaw: 0, speed: 23, gl: 1 }); assert.ok(p.y <= y + 0.6);
});

// ---------------------------------------------------------------- lotnisko
test('v43: lotnisko – płyta postojowa jest podłożem, budynki mają kolizje, pas i lądowisko są wolne', () => {
  const A = AIRPORT, R = SEA_RUNWAY;
  for (const [x, z] of [[A.apron.x0 + 2, A.apron.z0 + 2], [A.pad.x, A.pad.z], [A.hangar.x, A.hangar.z], [200, R.z - R.w / 2]]) assert.equal(heightAt(map, x, z), R.y);
  const walk = (x, z, yaw, n = 200) => { const s = { x, z, y: R.y, yaw, vx: 0, vz: 0 }; for (let i = 0; i < n; i++) stepFoot(s, { f: 1, r: 0, yaw, sprint: true }, 0.05, map); return s; };
  for (const b of [A.tower, A.terminal, A.fuel]) assert.ok(walk(b.x, R.z - 5, Math.PI).z > b.z + (b.d || b.w) / 2, 'budynek zatrzymuje');
  assert.ok(walk(A.hangar.x, R.z - 5, Math.PI).z < A.hangar.z, 'do hangaru da się wejść');
  assert.ok(walk(A.pad.x, A.pad.z, Math.PI).z >= A.apron.z0, 'nie spada się z krawędzi');
  // start z obu końców pasa: bez zahaczenia o cokolwiek
  for (const [x, yaw] of [[R.x1 - 18, -Math.PI / 2], [R.x0 + 18, Math.PI / 2]]) {
    const s = { x, z: R.z, y: R.y, yaw, speed: 0 }; let crash = false;
    for (let i = 0; i < 60 * 14; i++) if (stepVehicle(s, VEHICLE_BY_ID.m_plane, { throttle: 1, up: 1 }, DT, map) >= 900) crash = true;
    assert.ok(!crash && s.y > R.y + 25);
  }
  const s = { x: A.pad.x, z: A.pad.z, y: R.y + 40, yaw: 0, speed: 0 }; assert.ok(run(s, 12, { up: -1 }) < 2.5 && s.y === R.y, 'helikopter siada na lądowisku');
});
