// v66: zderzenia z prawdziwym obrysem i obrotem, pchanie zaparkowanych aut, rozbijane płoty i wyposażenie ulic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gameMap, heightAt, resolveCircle } from '../shared/map.js';
import { stepVehicle } from '../shared/physics.js';
import { VEHICLE_BY_ID, vehicleSize } from '../shared/vehicles.js';
import { bodyOf, hitBodies, slideStep } from '../shared/collide.js';
import { boxHit } from '../shared/geom.js';
import { smashOf } from '../shared/smash.js';
import { NpcSim, civMass } from '../shared/npcsim.js';
import { makeGame } from './helpers.js';

const CAR = VEHICLE_BY_ID.t_getaway, VAN = VEHICLE_BY_ID.p_van, base = gameMap(), S = smashOf(base);
// mapa klienta: auto rozbija rzeczy
const smashMap = () => { const m = gameMap(), down = new Set(); m.signDown = (i) => down.has(i); m.panelDown = (k) => down.has(S.fence0 + k); m.onSmash = (q) => down.add(q.i); m.down = down; return m; };
const drive = (m, x, z, yaw, speed, sec, def = CAR, inp = {}) => { const s = { x, z, yaw, speed }; let imp = 0; for (let t = 0; t < sec; t += 1 / 60) imp = Math.max(imp, stepVehicle(s, def, inp, 1 / 60, m)); return { s, imp }; };
const energy = (b) => b.m * (b.vx ** 2 + b.vz ** 2) + b.I * b.w ** 2;

test('auto w auto: pęd zachowany, energii nie przybywa, cios w środek pcha, a w róg obraca', () => {
  for (const off of [0, 0.7, 1.4]) {
    const a = bodyOf({ x: off, z: -4.4, yaw: 0, vx: 0, vz: 15 }, CAR), b = bodyOf({ x: 0, z: 0, yaw: Math.PI / 2 }, CAR); a.z = -(a.hl + b.hw) + 0.1;
    const p = a.m * a.vz, E = energy(a), h = hitBodies(a, b);
    assert.ok(Math.abs(h.imp - 15) < 1e-9 && Math.abs(a.m * a.vz + b.m * b.vz - p) < 1e-9 && energy(a) + energy(b) <= E + 1e-9);
    assert.ok(b.vz > 5 && a.vz < 10, 'pchnięte'); assert.ok(off ? Math.abs(b.w) > 0.8 : Math.abs(b.w) < 1e-6, `obrót ${b.w}`); assert.equal(boxHit(a, b), null, 'rozsunięte');
  }
});

test('cięższe auto pcha mocniej, a van prawie nie zwalnia na małym', () => {
  const run = (d, o) => { const a = bodyOf({ x: 0, z: 0, yaw: 0, vz: 15 }, d), b = bodyOf({ x: 0, z: 0, yaw: 0 }, o); b.z = a.hl + b.hl - 0.05; hitBodies(a, b); return [a.vz, b.vz]; };
  const [v1, o1] = run(VAN, CAR), [v2, o2] = run(CAR, VAN); assert.ok(v1 > v2 + 3 && o1 > o2 + 3);
});

test('zepchnięte auto zsuwa się kilka metrów, zatrzymuje się i nie wjeżdża w ścianę', () => {
  const t = base.towns[0], b = base.buildings.find((q) => q.townId === t.id && !q.enter), q = { x: b.x, z: b.z + b.d / 2 + 5, yaw: 0, vx: 0, vz: -20, w: 1 };
  let n = 0; while (slideStep(base, q, CAR, 0.05) && ++n < 200); const { hw, hl } = vehicleSize(CAR);
  assert.ok(n > 5 && n < 100, `kroki ${n}`); const h = boxHit({ ...q, hw, hl }, { x: b.x, z: b.z, yaw: 0, hw: b.w / 2, hl: b.d / 2 }); assert.ok(!h || h.depth < 0.05);
});

test('ściana: auto staje na zderzaku, a pod kątem obraca się wzdłuż niej', () => {
  const m = { ...base, colliders: [] }, b = base.buildings.filter((q) => !q.enter && q.w > 14).find((q) => { for (let d = 1.2; d < 22; d += 1) for (const o of [-5, 0, 5]) if (resolveCircle(base, q.x + o, q.z + q.d / 2 + d, 1, heightAt(base, q.x, q.z + q.d / 2 + d) + 0.5).hit) return false; return true; });
  assert.ok(b && m); const wall = b.z + b.d / 2, { hl } = vehicleSize(CAR);
  const front = drive(base, b.x, wall + 12, Math.PI, 14, 2); assert.ok(front.imp > 8); assert.ok(front.s.z - wall > hl - 0.1 && Math.abs(front.s.speed) < 1);
  const side = drive(base, b.x - 5, wall + 5, Math.PI - 1.2, 14, 0.7); assert.ok(side.s.z > wall + 0.85, 'nie wjechał'); assert.ok(Math.abs(Math.abs(side.s.yaw) - Math.PI / 2) < 0.45, `yaw ${side.s.yaw}`);
});

const FREE = (p, dz) => { for (let d = 1.5; d < 10; d += 1) for (const o of [-1, 1]) if (resolveCircle(base, (p.x0 + p.x1) / 2, p.z0 + d * o * dz, 1.2, p.y + 0.5).hit) return false; return true; };
const P = base.fencePanels.findIndex((p) => p.z0 === p.z1 && p.style < 3 && FREE(p, 1));

test('płot: z rozpędu pęka (tylko trafione przęsła), powoli zatrzymuje, a po rozbiciu da się przejść', () => {
  assert.ok(P >= 0); const p = base.fencePanels[P], x = (p.x0 + p.x1) / 2, m = smashMap(), fast = drive(m, x, p.z0 - 8, 0, 14, 1.2);
  assert.ok(fast.s.z > p.z0 + 2, `przejechał ${fast.s.z - p.z0}`); assert.ok(m.down.has(S.fence0 + P) && m.down.size <= 4, `przęsła ${m.down.size}`); assert.ok(fast.s.speed > 6);
  assert.equal(resolveCircle(m, x, p.z0, 0.45, p.y + 0.5).hit, false); assert.equal(resolveCircle(base, x, p.z0, 0.45, p.y + 0.5).hit, true);
  const slow = smashMap(), s = drive(slow, x, p.z0 - 4, 0, 2.5, 2, CAR, { throttle: 0.05 }); assert.ok(s.s.z < p.z0 && !slow.down.has(S.fence0 + P));
});

test('latarnia: szybkie auto ją ścina i mocno zwalnia, wolne staje; kosz ledwo czuć', () => {
  const free = (q) => { for (let d = 0; d < 14; d += 1) { const o = resolveCircle(base, q.x, q.z - d, 1.4, q.y + 0.5); if (o.hit || S.items.some((k) => k !== q && Math.abs(k.x - q.x) < 2.5 && k.z < q.z + 5 && k.z > q.z - 14 && k.z !== q.z)) return false; } return Math.abs(heightAt(base, q.x, q.z - 12) - heightAt(base, q.x, q.z + 6)) < 1; };
  const lamp = S.items.find((q) => q.kind === 'lamp' && free(q)); assert.ok(lamp);
  const a = smashMap(), f = drive(a, lamp.x, lamp.z - 10, 0, 18, 0.5); assert.ok(a.down.has(lamp.i)); assert.ok(f.s.speed < 16 && f.s.speed > 8, `${f.s.speed}`); assert.ok(f.imp > 3);
  const b = smashMap(), g = drive(b, lamp.x, lamp.z - 5, 0, 5, 2); assert.ok(!b.down.has(lamp.i)); assert.ok(g.s.z < lamp.z);
  const bin = S.items.find((q) => q.kind === 'bin' && free(q)); assert.ok(bin); const c = smashMap(), h = drive(c, bin.x, bin.z - 8, 0, 15, 0.6); assert.ok(c.down.has(bin.i) && h.imp === 0 && h.s.speed > 12);
});

test('numery rozbijanych rzeczy są te same u wszystkich, a znaki zachowały swoje', () => {
  assert.ok(S.fence0 > S.base && S.items.length === S.fence0 + base.fencePanels.length); S.items.forEach((q, i) => assert.ok(q.i === i && q.legs?.length, `${i}`));
});

function seat(game, pid, defId, x, z, yaw = 0, driver = true) {
  const def = VEHICLE_BY_ID[defId], p = game.players.get(pid), v = { id: 900 + game.vehicles.size, def: defId, team: p.team, owner: pid, x, y: heightAt(game.map, x, z), z, yaw, speed: 0, hp: def.hp, driver: driver ? pid : null, occupants: new Array(def.seats).fill(null) };
  game.vehicles.set(v.id, v); if (driver) { v.occupants[0] = pid; p.vehicleId = v.id; p.seat = 0; } p.x = x; p.z = z; return v;
}
const L = base.roadLines.find((l) => l.segs[0]).segs.find((s) => Math.hypot(s.bx - s.ax, s.bz - s.az) > 60), X = (L.ax + L.bx) / 2, Z = (L.az + L.bz) / 2;

test('serwer: zaparkowane auto daje się zepchnąć w granicach pędu, pojazd misji nie', () => {
  const { game, advance } = makeGame({ thieves: 1, police: 1 }), v = seat(game, 'c0', 'p_van', X, Z), o = seat(game, 't0', 't_getaway', X, Z + 5.2, 0, false); v.speed = 12;
  game.handle('c0', { t: 'push', id: o.id, x: X, z: Z + 5.4, yaw: 0, vx: 0, vz: 900, w: 99 }); assert.ok(Math.hypot(o.slide.vx, o.slide.vz) <= 30 && o.slide.w <= 4);
  const z0 = o.z; advance(3); assert.ok(o.z > z0 + 1 && !o.slide, 'zsunęło się i stoi');
  const z1 = o.z; game.handle('c0', { t: 'push', id: o.id, x: X, z: Z + 40, yaw: 0, vx: 0, vz: 5, w: 0 }); assert.ok(Math.abs(o.z - z1) < 0.1, 'bez teleportu');
  o.slide = null; o.z = Z + 5.2; o.mission = true; advance(0.2); game.handle('c0', { t: 'push', id: o.id, x: X, z: Z + 5.4, yaw: 0, vx: 0, vz: 5, w: 0 }); assert.ok(!o.slide);
});

test('serwer: kierowca uderzonego auta dostaje pchnięcie', () => {
  const { game, msgs } = makeGame({ thieves: 1, police: 1 }), v = seat(game, 'c0', 'p_van', X, Z), o = seat(game, 't0', 't_getaway', X, Z + 5.2); v.speed = 12;
  game.handle('c0', { t: 'push', id: o.id, dvx: 0, dvz: 7, w: 0.5 }); const m = msgs('t0', 'bump').at(-1); assert.ok(m.vid === o.id && m.by === v.id && m.dvz === 7 && m.w === 0.5);
  game.handle('c0', { t: 'push', id: o.id, dvx: NaN, dvz: 7 }); assert.equal(msgs('t0', 'bump').length, 1, 'nie częściej niż co 0,07 s');
});

test('serwer: rozbity płot widać u innych, wraca po czasie, a stojące auto niczego nie rozbija', () => {
  const { game, msgs, advance } = makeGame({ thieves: 1, police: 1 }), p = base.fencePanels[P], id = S.fence0 + P, v = seat(game, 'c0', 'p_sedan', (p.x0 + p.x1) / 2, p.z0 - 2), bin = S.items.find((q) => q.kind === 'bin');
  v.speed = 15; game.handle('c0', { t: 'sign', i: id, dir: 0, v: 15 }); game.broadcastSnapshots(); assert.deepEqual(msgs('t0', 's').at(-1).rb, [[id, 0]]); assert.ok(game.map.panelDown(P));
  Object.assign(v, { x: bin.x, z: bin.z }); game.handle('c0', { t: 'sign', i: bin.i, dir: 1, v: 15 }); game.broadcastSnapshots(); assert.deepEqual(msgs('t0', 's').at(-1).rb.at(-1), [bin.i, 100, 15]);
  const lamp = S.items.find((q) => q.kind === 'lamp'); Object.assign(v, { x: lamp.x, z: lamp.z, speed: 0 }); game.handle('c0', { t: 'sign', i: lamp.i, dir: 0, v: 20 }); assert.ok(!game.roadBroken.has(lamp.i));
  v.x += 60; advance(122, 0.5); assert.ok(!game.map.panelDown(P));
});

test('auto NPC: pchnięcie według masy, autobus prawie nie drgnie, a drugie auto dostaje część pędu', () => {
  const sim = new NpcSim(base, { pedestrians: 0, cars: 60 }), bus = sim.cars.find((c) => c.type.bus), c = sim.cars.find((q) => !q.type.bus && !q.type.slow); assert.ok(civMass(bus.type) > civMass(c.type) * 3);
  sim._now = 1; const o = sim.cars.find((q) => q !== c && !q.type.bus); Object.assign(c, { speed: 0, x: X, z: Z, yaw: 0 }); Object.assign(o, { speed: 0, x: X, z: Z + c.half + o.half - 0.2, yaw: 0 });
  sim.hitCar(c.i, 0, 1, 8, 1, { dv: 8, w: 0.5 }); assert.equal(c.kvz, 8); sim.shoved(c, 0.05); assert.ok(o.kvz > 2 && c.kvz < 6);
});
