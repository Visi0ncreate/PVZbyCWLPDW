// v42: wjazd do Szerzyn od strony Tatr, przewracane znaki i sygnalizatory, obrys zderzeń aut NPC.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, heightAt, resolveCircle } from '../shared/map.js';
import { SZERZYNY_TATRY, px } from '../shared/island.js';
import { stepVehicle } from '../shared/physics.js';
import { VEHICLES, VEHICLE_BY_ID, vehicleSize, vehicleRadius } from '../shared/vehicles.js';
import { roadsideOf, roadsideTouching } from '../shared/roadside.js';
import { CIV_TYPES } from '../shared/traffic.js';
import { boxHit, inBuilding } from '../shared/geom.js';
import { makeGame } from './helpers.js';

const map = generateMap(), { items } = roadsideOf(map);

test('Ciche Wzgórza od strony Gorących Szczytów: wjazd trafia prosto w ulicę, a auto jedzie bez podskoku i bez zderzeń', () => {
  const [a, b] = SZERZYNY_TATRY.map((p) => px(...p)), t = map.towns.find((q) => q.name === 'Ciche Wzgórza');
  assert.ok(map.roads.some((r) => r.kind === 'street' && r.town === t.id && Math.abs(r.az - b[1]) < 0.5 && Math.abs(r.bz - b[1]) < 0.5 && Math.min(r.ax, r.bx) === t.minX), 'na wprost ulicy');
  assert.ok(map.roadLines.some((l) => l.pts.length > 5 && l.pts.some((p) => p[0] === a[0] && p[1] === a[1])), 'skrzyżowanie z obwodnicą');
  for (const v of [12, 25, 38]) {
    const s = { x: a[0] + 8, z: a[1] + 2.5, yaw: Math.PI / 2, speed: v }; let hit = 0, air = 0;
    for (let i = 0; i < 1200 && s.x < b[0] + 60; i++) { hit = Math.max(hit, stepVehicle(s, VEHICLE_BY_ID.t_wicher, { throttle: s.speed < v ? 1 : 0, steer: 0 }, 1 / 60, map)); if (s.air) air = Math.max(air, s.y - heightAt(map, s.x, s.z)); }
    assert.ok(s.x >= b[0] + 60 && hit === 0, `${v} m/s: przejazd`); assert.ok(air < 0.12, `${v} m/s: bez podskoku`);
  }
});

test('Ciche Wzgórza: za wjazdem od północnego zachodu nie ma pustego placu', () => { // v90: miasto ma zaokrąglony obrys, więc liczy się kwartał przy samym wjeździe
  const t = map.towns.find((q) => q.name === 'Ciche Wzgórza');
  assert.ok(map.sidewalks.some((s) => s.town === t.id && s.x0 < t.minX + 12 && s.z0 < t.minZ + 12), 'kwartał przy wjeździe');
});

test('znaki i sygnalizatory: ta sama lista za każdym razem, żaden nie stoi na szosie ani w budynku', () => {
  assert.ok(items.filter((q) => q.sig).length > 100 && items.filter((q) => q.signs).length > 100 && items.some((q) => q.board));
  assert.deepEqual(roadsideOf(generateMap()).items.map((q) => [q.kind, q.x, q.z]), items.map((q) => [q.kind, q.x, q.z]));
  for (const q of items) assert.ok(!map.buildings.some((b) => inBuilding(b, q.x, q.z)), `${q.kind} ${q.i}`);
});

test('roadsideTouching: auto dotyka słupka obrysem, a nie kołem', () => {
  const q = items.find((k) => k.sig), size = vehicleSize(VEHICLE_BY_ID.t_rusty), at = (side, fwd) => roadsideTouching(map, { x: q.x + side, z: q.z + fwd, yaw: 0 }, size).includes(q);
  assert.ok(at(0, 1.9)); assert.ok(at(0.9, 0)); assert.ok(!at(1.3, 0)); assert.ok(!at(0, 2.4));
});

test('przewrócony znak: auto bez uszkodzeń, widać go u wszystkich, wraca po 2 minutach i nie wyrasta w aucie', () => {
  const { game, advance, msgs, place, P } = makeGame({ thieves: 1, police: 1 }), q = items.find((k) => k.sig), far = items.find((k) => Math.hypot(k.x - q.x, k.z - q.z) > 200);
  place('t0', q.x + 1.5, q.z); const v = { id: 900, def: 't_rusty', x: q.x + 1.5, z: q.z, y: heightAt(map, q.x, q.z), yaw: 0, speed: 15, hp: 150, team: 'thieves', owner: 't0', driver: 't0', occupants: ['t0'] };
  game.vehicles.set(v.id, v); P('t0').vehicleId = v.id;
  game.handle('c0', { t: 'sign', i: q.i, dir: 0 }); assert.equal(game.roadBroken.size, 0, 'pieszy nie zgłasza');
  for (const i of [far.i, -1, 1e6, 'x', null]) game.handle('t0', { t: 'sign', i, dir: 0 });
  assert.equal(game.roadBroken.size, 0, 'za daleko / zły numer');
  game.handle('t0', { t: 'sign', i: q.i, dir: 1.5 }); assert.equal(v.hp, 150);
  game.broadcastSnapshots(); assert.deepEqual(msgs('c0', 's').at(-1).rb, [[q.i, 150]]);
  advance(119, 0.5); assert.ok(game.roadBroken.has(q.i));
  Object.assign(v, { x: q.x, z: q.z }); advance(4, 0.5); assert.ok(game.roadBroken.has(q.i), 'stoi na nim auto');
  Object.assign(v, { x: q.x + 30 }); advance(1, 0.5); assert.ok(!game.roadBroken.has(q.i), 'naprawiony');
  game.broadcastSnapshots(); assert.deepEqual(msgs('c0', 's').at(-1).rb, []); assert.equal(v.hp, 150);
});

test('hitbox aut NPC: obrys nadwozia, z boku dużo mniejszy niż dawne koło', () => {
  const me = vehicleSize(VEHICLE_BY_ID.t_rusty), hatch = CIV_TYPES.find((t) => t.id === 'hatch'), b = { x: 0, z: 0, yaw: 0, hw: hatch.wid / 2, hl: hatch.len / 2 };
  const side = (d) => boxHit({ x: d, z: 0, yaw: 0, ...me }, b), old = (2.2 + vehicleRadius(VEHICLE_BY_ID.t_rusty)) * 0.8;
  assert.ok(side(1.7)); assert.equal(side(2.0), null); assert.ok(old > 3.5, 'dawniej zderzenie z 3,5 m');
  const h = side(1.7); assert.ok(Math.abs(h.nx - 1) < 1e-9 && Math.abs(h.depth - (me.hw + b.hw - 1.7)) < 1e-9);
  assert.ok(boxHit({ x: 0, z: 3.9, yaw: 0, ...me }, b).nz > 0.99); assert.equal(boxHit({ x: 0, z: 4.1, yaw: 0, ...me }, b), null);
  assert.ok(boxHit({ x: 2.6, z: 0, yaw: Math.PI / 2, ...me }, b), 'uderzenie przodem w bok');
  for (const t of CIV_TYPES) assert.ok(t.wid > 1.6 && t.wid < 2.6 && t.wid < t.len, t.id);
  for (const d of VEHICLES) { const s = vehicleSize(d); assert.ok(s.hw > 0.3 && s.hl > s.hw); }
});
