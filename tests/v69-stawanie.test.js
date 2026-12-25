// v69: gdy auto stoi, a drugie też musi stanąć (światła, przystanek, koniec pościgu), staje za nim – nie wjeżdża w nie ani obok niego
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap } from '../shared/map.js';
import { NpcSim } from '../shared/npcsim.js';
import { trafficOf, laneOf } from '../shared/traffic.js';
import { VEHICLE_BY_ID, vehicleSize } from '../shared/vehicles.js';
import { makeGame } from './helpers.js';

const map = generateMap(), T = trafficOf(map);
const put = (c, l, s, v) => { c.lane = l; c.turn = null; c.s = s; c.speed = v; c.x = l.x0 + l.dx * s; c.z = l.z0 + l.dz * s; c.yaw = l.yaw; c.lat = c.latT = 0; };
const car = (l, s, v = 0) => ({ x: l.x0 + l.dx * s, z: l.z0 + l.dz * s, yaw: l.yaw, r: 2.4, car: true, v, hl: 2.4, hw: 0.95 });
const lights = T.nodes.filter((n) => n.sig).flatMap((n) => n.arms.filter((a) => a.e.len > 70).map((a) => laneOf(T, a.e, !a.out)));
function overlap(a, b) {
  for (const y of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
    const ux = Math.sin(y), uz = Math.cos(y), r = (o) => Math.abs(Math.cos(o.yaw - y)) * o.hl + Math.abs(Math.sin(o.yaw - y)) * o.hw;
    if (Math.abs((a.x - b.x) * ux + (a.z - b.z) * uz) > r(a) + r(b) - 0.1) return false;
  }
  return true;
}

for (const back of [0, 4, 10]) test(`czerwone: auto gracza hamuje ${back} m przed linią, trzy auta NPC stają za nim, a na zielonym jadą dalej`, () => {
  for (const l of lights.slice(0, 4)) {
    const s = new NpcSim(map, { pedestrians: 0, cars: 3 }); s.mayEnter = () => false;
    s.cars.forEach((c, i) => { put(c, l, l.stopS - 34 - 12 * i, 9); s.chooseNext(c); });
    let q = l.stopS - 2.4 - back - 9, v = 12, t = 0; const step = () => { t += 0.05; v = Math.max(0, v - 8 * 0.05); q += v * 0.05; s.step(0.05, t, [car(l, q, v)], { time: t }); };
    for (let k = 0; k < 20 * 20; k++) {
      step(); let front = q - 2.4;
      for (const c of s.cars) { assert.ok(Math.abs(c.lat) < 0.1, `zjeżdża w bok: ${c.lat}`); assert.ok(c.s + c.half < front - 0.8, `odstęp ${front - c.s - c.half}`); front = c.s - c.half; }
    }
    assert.ok(s.cars.every((c) => c.speed < 0.1));
    s.mayEnter = () => true; for (let k = 0; k < 20 * 20 && s.cars[0].lane === l; k++) step();
    assert.notEqual(s.cars[0].lane, l, 'porzucone auto na zielonym omija');
  }
});

test('zajęty przystanek: drugi autobus staje za pierwszym i też robi postój', () => {
  const l = T.edges.flatMap((e) => [laneOf(T, e, true), laneOf(T, e, false)]).find((q) => q.stops.length && q.stops[0] > 45);
  const s = new NpcSim(map, { pedestrians: 0, cars: 60 }), all = s.cars.filter((c) => c.type.bus).slice(0, 2); assert.equal(all.length, 2);
  s.cars = all; const [a, b] = all; put(a, l, l.stops[0] - 1, 3); put(b, l, l.stops[0] - 32, 8); s.chooseNext(a); s.chooseNext(b);
  let t = 0, stood = 0; for (let k = 0; k < 20 * 30 && (b.stopDone < 0 && b.lane === l); k++) { t += 0.05; s.step(0.05, t, [], { time: t }); if (b.speed < 0.1) stood += 0.05; if (a.lane === l) { assert.ok(Math.abs(b.lat) < 0.1, 'nie wyprzedza na przystanku'); assert.ok(a.s - b.s > a.half + b.half, 'odstęp'); } }
  assert.ok(stood >= 4.5, `postój ${stood}`);
});

test('pościg: patrole NPC stają za sobą, a nie jeden w drugim', () => {
  const { game: g, P, advance } = makeGame({ crews: [1, 1], config: { npcPedestrians: 0, npcCars: 0 } }), units = g.npcPolice.units, p = P('a0');
  const box = (v) => ({ x: v.x, z: v.z, yaw: v.yaw, ...vehicleSize(VEHICLE_BY_ID[v.def]) }), roads = T.edges.filter((e) => e.len > 200).slice(0, 3); let near = 0;
  for (const e of roads) {
    const l = laneOf(T, e, true), s = l.len - 25;
    units.forEach((u, i) => {
      const v = g.vehicles.get(u.vid); v.hp = 1e5; v.placed = false; v.driver = u.cops[0]; v.occupants[0] = u.cops[0]; v.occupants[1] = u.cops[1];
      for (const id of u.cops) Object.assign(g.players.get(id), { state: 'alive', hp: 100, vehicleId: v.id });
      Object.assign(u, { lane: l, s: s - 60 - 14 * i, turn: null, free: null, lat: 0, route: [], uturn: null, stopS: null, goal: null, inc: null, speed: 15, jam: 0, ghostUntil: 0, planAt: 0, target: p.id, seenAt: g.now, seenX: p.x, seenZ: p.z, mode: 'chase' });
    });
    for (let k = 0; k < 20 * 9; k++) {
      Object.assign(p, { heat: 5, hp: 1e6, state: 'alive', x: l.x0 + l.dx * s, z: l.z0 + l.dz * s, flaggedUntil: g.now + 99 }); for (const u of units) u.seenAt = g.now;
      advance(0.05, 0.05); if (k < 2) continue;
      const cars = units.map((u) => g.vehicles.get(u.vid));
      for (let i = 0; i < cars.length; i++) for (let j = 0; j < i; j++) assert.ok(!overlap(box(cars[i]), box(cars[j])), `patrole ${j + 1} i ${i + 1} po ${(k / 20).toFixed(1)} s`);
    }
    near += units.filter((u) => { const v = g.vehicles.get(u.vid); return u.speed < 1 && Math.hypot(v.x - p.x, v.z - p.z) < 75; }).length;
  }
  assert.ok(near >= 6, `patrole dojechały: ${near}`);
});
