// v72: pieszy nie wchodzi w auta NPC (także nogami i bronią) ani w ich wraki; złodzieje i policja wsiadają do swoich aut nawzajem, także do pustych radiowozów NPC.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { keepOut, pushFromCar, NPC_CAR_GAP } from '../shared/collide.js';
import { stepFoot } from '../shared/physics.js';
import { heightAt } from '../shared/map.js';
import { trafficOf, laneOf } from '../shared/traffic.js';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';

const { game: G0 } = makeGame({ thieves: 1, police: 1 }), map = G0.map;
const road = trafficOf(map).edges.filter((e) => e.len > 90 && !e.street).map((e) => laneOf(trafficOf(map), e, true))[0];
const at = (s) => ({ x: road.x0 + road.dx * s, z: road.z0 + road.dz * s });
const car = (s, extra) => ({ ...at(s), yaw: road.yaw, hw: 0.94, hl: 2.42, r: NPC_CAR_GAP, ...extra });
function run(s, cars, input, sec) {
  for (let t = 0; t < sec; t += 1 / 60) { const from = { x: s.x, z: s.z }; stepFoot(s, { ...input, roll: input.roll && t < 0.02 }, 1 / 60, map); keepOut(map, s, from, cars); assert.ok(!cars.some((c) => pushFromCar(s.x, s.z, c, c, c.r - 0.05)), 'w aucie'); }
  return s;
}
const man = (p) => ({ x: p.x, z: p.z, y: heightAt(map, p.x, p.z), vx: 0, vz: 0 });

test('marsz, bieg i przewrót prosto w auto NPC: postać staje przed nim i nie biegnie w miejscu', () => {
  for (const input of [{ f: 1 }, { f: 1, sprint: true }, { f: 1, sprint: true, roll: true }]) {
    const c = car(50), s = run(man(at(43)), [c], { r: 0, yaw: road.yaw, ...input }, 3);
    const d = Math.hypot(s.x - c.x, s.z - c.z); assert.ok(d >= 2.42 + NPC_CAR_GAP - 0.01 && d < 3.2, `odległość ${d}`);
    assert.ok(s.speed < 2, `prędkość ${s.speed}`);
  }
});

test('auto da się obejść, a między dwoma autami postać nie zostaje w żadnym z nich', () => {
  const c = car(50), s = run(man(at(43)), [c], { f: 1, r: 0, yaw: road.yaw + 0.5 }, 3); assert.ok((s.x - c.x) * road.dx + (s.z - c.z) * road.dz > 0, 'minęła środek auta bokiem');
  const two = [car(50), car(55.6)], q = man({ x: at(52.8).x - road.dz * 4, z: at(52.8).z + road.dx * 4 });
  run(q, two, { f: 1, r: 0, yaw: Math.atan2(road.dz, -road.dx) }, 2);
});

test('gdy auto stoi tuż przy ścianie, postać wraca na miejsce sprzed kroku', () => {
  const c = car(50), w = { ...c, x: c.x - road.dz * 2, z: c.z + road.dx * 2 }, from = at(43), s = { ...man(at(50)), vx: 1, vz: 0, speed: 1 };
  keepOut(map, s, from, [c, w, car(50, { x: c.x + road.dz * 2, z: c.z - road.dx * 2 })]);
  assert.ok(![c, w].some((o) => pushFromCar(s.x, s.z, o, o, o.r - 0.05)));
});

const spawn = (ctx, id, def) => { const p = ctx.P(id), b = p.team === 'police' ? ctx.game.map.bases.police : ctx.game.map.thiefBases[p.homeBase]; ctx.place(id, b.garage.zone.x, b.garage.zone.z); ctx.game.handle(id, { t: 'spawnVehicle', id: def }); return ctx.game.vehicles.get(p.activeVehicle); };
const sit = (ctx, id, v) => { ctx.place(id, v.x + 2, v.z); ctx.game.handle(id, { t: 'enter', id: v.id }); return ctx.P(id).vehicleId === v.id; };

test('policja i złodzieje: otwarte auto przeciwnika tak, zamknięte kluczykami nie', () => {
  for (const [owner, other, def] of [['c0', 't0', 'p_compact'], ['t0', 'c0', 't_rusty']]) {
    const ctx = makeGame({ thieves: 1, police: 1 }), v = spawn(ctx, owner, def);
    ctx.place(owner, v.x + 3, v.z); ctx.game.handle(owner, { t: 'lock' }); assert.ok(v.locked); assert.ok(!sit(ctx, other, v), 'zamknięte');
    ctx.place(owner, v.x + 3, v.z); ctx.game.handle(owner, { t: 'lock' }); assert.ok(sit(ctx, other, v), 'otwarte'); assert.equal(v.driver, other);
  }
});

test('pusty radiowóz policji NPC można ukraść; z policjantem w środku nie; patrol wraca do służby nowym autem', () => {
  const ctx = makeGame({ crews: [1, 1] }), { game: g, advance } = ctx, u = g.npcPolice.units[0], v = g.vehicles.get(u.vid);
  assert.ok(!sit(ctx, 'a0', v), 'policjanci siedzą w środku');
  for (const id of [...u.cops]) g._vehicles.exit(g, g.players.get(id), true);
  assert.ok(sit(ctx, 'a0', v)); assert.equal(v.driver, 'a0'); assert.equal(u.vid, null); assert.equal(g._vehicles.vehTeam(g, v), 'thieves');
  const [x, z] = [v.x, v.z]; advance(3); assert.deepEqual([v.x, v.z], [x, z], 'patrol nie steruje już tym autem'); assert.ok(u.cops.every((id) => g.players.get(id)?.vehicleId == null));
  g.handle('a0', { t: 'exit' }); ctx.place('a0', x + 700, z); ctx.place('b0', x + 700, z);
  advance(g.cfg.npcPoliceRespawnSec + 100, 0.1); assert.ok(!g.vehicles.has(v.id), 'porzucony znika'); assert.ok(g.vehicles.has(u.vid) && u.vid !== v.id, 'nowy radiowóz');
});

test('ciała policjantów nie blokują radiowozu, a pojazd misji zostaje dla złodziei', () => {
  const ctx = makeGame({ crews: [1, 1] }), g = ctx.game, u = g.npcPolice.units[0], v = g.vehicles.get(u.vid);
  for (const id of u.cops) g._npcPolice.kill(g, g.players.get(id));
  assert.ok(sit(ctx, 'a0', v)); assert.deepEqual(v.occupants.filter(Boolean), ['a0']); assert.equal(u.cops.length, 0);
  const o = makeGame({ thieves: 1, police: 1 }), van = [...o.game.vehicles.values()].find((q) => VEHICLE_BY_ID[q.def].mission && VEHICLE_BY_ID[q.def].kind === 'car'); van.locked = false; assert.ok(!sit(o, 'c0', van));
});
