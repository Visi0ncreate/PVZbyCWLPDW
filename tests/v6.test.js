// v6: wspólni NPC (serwer), zderzenia i uszkodzenia pojazdów, wybuch z 1 HP, nowy most, drift.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { generateMap, heightAt, isOnRoad } from '../shared/map.js';
import { NpcSim, PED } from '../shared/npcsim.js';
import { stepGround } from '../shared/physics.js';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';
import { px } from '../shared/island.js';

const map = generateMap();

function seat(game, pid, defId, x, z, yaw = 0) {
  const def = VEHICLE_BY_ID[defId], p = game.players.get(pid);
  const v = { id: 900 + game.vehicles.size, def: defId, team: p.team, owner: pid, x, y: heightAt(game.map, x, z), z, yaw, speed: 0, hp: def.hp, driver: pid, occupants: new Array(def.seats).fill(null), siren: false };
  v.occupants[0] = pid; game.vehicles.set(v.id, v); p.vehicleId = v.id; p.seat = 0; p.x = x; p.z = z;
  return v;
}

test('NPC: ta sama symulacja z tej samej mapy (deterministyczny start) i ruch po ticku', () => {
  const a = new NpcSim(map), b = new NpcSim(map);
  assert.ok(a.peds.length >= 50 && a.cars.length >= 10);
  assert.deepEqual(a.peds.map((p) => [p.x, p.z]), b.peds.map((p) => [p.x, p.z]));
  assert.deepEqual(a.cars.map((c) => [c.x, c.z]), b.cars.map((c) => [c.x, c.z]));
  const before = a.cars.map((c) => [c.x, c.z]);
  for (let k = 0; k < 40; k++) a.step(0.05, 100 + k * 0.05, []);
  assert.ok(a.cars.some((c, i) => Math.hypot(c.x - before[i][0], c.z - before[i][1]) > 3), 'auta NPC jeżdżą');
});

test('NPC: każdy gracz dostaje w snapshocie NPC ze swojej okolicy, te same u wszystkich', () => {
  const { game, advance, msgs, place } = makeGame({ thieves: 1, police: 1 });
  const town = game.map.towns[1];
  const cx = (town.minX + town.maxX) / 2, cz = (town.minZ + town.maxZ) / 2;
  place('c0', cx, cz); place('t0', cx + 5, cz);
  advance(0.5); game.broadcastSnapshots();
  const a = msgs('c0', 's').at(-1).n, b = msgs('t0', 's').at(-1).n;
  assert.ok(a.p.length > 0, 'przechodnie w mieście');
  assert.equal(a.p.length % 6, 0); assert.equal(a.c.length % 6, 0);
  // wspólne osoby mają identyczne pozycje u obu graczy
  const pos = (arr) => { const m = new Map(); for (let k = 0; k < arr.length; k += 6) m.set(arr[k], arr[k + 1] * 1e5 + arr[k + 3]); return m; };
  const pa = pos(a.p), pb = pos(b.p); let shared = 0;
  for (const [i, v] of pa) if (pb.has(i)) { shared++; assert.equal(pb.get(i), v); }
  assert.ok(shared > 0);
});

test('NPC: potrącony przechodzień upada (serwer sprawdza odległość i prędkość)', () => {
  const { game, advance } = makeGame({ thieves: 1, police: 1 });
  const ped = game.npcs.peds[0];
  const v = seat(game, 'c0', 'p_compact', ped.x - 30, ped.z);
  v.speed = 15;
  game.handle('c0', { t: 'npcHit', k: 'p', i: 0 });
  assert.notEqual(game.npcs.peds[0].st, PED.DOWN, 'za daleko – odrzucone');
  v.x = ped.x - 1.5; v.z = ped.z;
  game.handle('c0', { t: 'npcHit', k: 'p', i: 0 });
  advance(0.1);
  assert.equal(game.npcs.peds[0].st, PED.DOWN);
});

test('uszkodzenia: zależne od prędkości uderzenia, delikatne stuknięcie nic nie robi', () => {
  const { game } = makeGame({ thieves: 1, police: 1 });
  const v = seat(game, 'c0', 'p_sedan', 0, 0);
  game.handle('c0', { t: 'crash', impact: 3 });
  assert.equal(v.hp, VEHICLE_BY_ID.p_sedan.hp);
  game.handle('c0', { t: 'crash', impact: 10 });
  const small = VEHICLE_BY_ID.p_sedan.hp - v.hp;
  assert.ok(small > 0 && small < 20, `małe uderzenie: ${small}`);
  game.clock && (v.lastCrash = -1);
  const hp1 = v.hp;
  game.handle('c0', { t: 'crash', impact: 25 });
  assert.ok(hp1 - v.hp > small * 4, 'mocne uderzenie niszczy dużo bardziej');
});

test('wybuch pojazdu: kierowca i pasażer przeżywają z 1 HP, wszyscy widzą efekt', () => {
  const { game, msgs, place, P } = makeGame({ thieves: 1, police: 2 });
  const v = seat(game, 'c0', 'p_sedan', 200, 100);
  v.occupants[1] = 'c1'; P('c1').vehicleId = v.id; P('c1').seat = 1;
  place('t0', 203, 100);
  for (let k = 0; k < 10 && game.vehicles.has(v.id); k++) { v.lastCrash = -1; game.handle('c0', { t: 'crash', impact: 40 }); }
  assert.equal(game.vehicles.has(v.id), false, 'auto wybuchło');
  for (const id of ['c0', 'c1']) {
    assert.equal(P(id).hp, 1); assert.equal(P(id).state, 'alive'); assert.equal(P(id).vehicleId, null);
  }
  assert.ok(P('t0').hp < 100, 'pieszy obok ranny od wybuchu');
  assert.ok(msgs('t0', 'fx').some((m) => m.k === 'boom' && m.vd === 'p_sedan'));
});

test('zderzenie z autem NPC: auto NPC staje i jest odepchnięte, mocno rozbite wybucha', () => {
  const { game, advance, msgs } = makeGame({ thieves: 1, police: 1 });
  const c = game.npcs.cars[0];
  const v = seat(game, 'c0', 'p_suv', c.x - 3, c.z);
  v.speed = 20;
  const x0 = c.x;
  game.handle('c0', { t: 'npcHit', k: 'c', i: 0, imp: 12, dx: 1, dz: 0 });
  advance(0.5);
  assert.ok(c.hitUntil > game.now && c.speed < 1, 'stoi po zderzeniu');
  assert.ok(c.ox > 0.5 || c.x - x0 > 0.5, 'odepchnięte');
  for (let k = 0; k < 6; k++) { v.x = c.x - 3; v.z = c.z; game.handle('c0', { t: 'npcHit', k: 'c', i: 0, imp: 24, dx: 1, dz: 0 }); }
  assert.ok(msgs('c0', 'fx').some((m) => m.k === 'boom' && m.vd === 'civ'), 'wrak NPC wybucha');
});

test('most: nowa droga Stacja Paliw ↔ Jastrzębie Miasto przechodzi mostem nad dopływem', () => {
  const [ax, az] = px(682, 252), [bx, bz] = px(690, 352);
  const line = map.roadLines.find((l) => Math.hypot(l.pts[0][0] - ax, l.pts[0][1] - az) < 1 && Math.hypot(l.pts.at(-1)[0] - bx, l.pts.at(-1)[1] - bz) < 1);
  assert.ok(line, 'droga istnieje');
  assert.ok(map.bridges.some((b) => line.segs.some((s) => s.id === b.roadId)), 'jest most');
  const oak = map.towns.find((t) => t.name === 'Jastrzębie Miasto');
  assert.ok(bz >= oak.minZ - 6, 'dochodzi do Jastrzębiego Miasta');
  for (let t = 0; t <= 1; t += 0.05) { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; assert.ok(heightAt(map, x, z) > 0, 'nad wodą jest pomost'); assert.ok(isOnRoad(map, x, z)); }
});

test('hamulec ręczny: auto wpada w poślizg i skręca ostrzej niż bez niego', () => {
  const r = map.roads.find((q) => q.kind === 'highway' && Math.hypot(q.bx - q.ax, q.bz - q.az) > 200);
  const yaw = Math.atan2(r.bx - r.ax, r.bz - r.az), def = VEHICLE_BY_ID.p_sedan;
  const run = (hb) => {
    const s = { x: r.ax + (r.bx - r.ax) * 0.2, z: r.az + (r.bz - r.az) * 0.2, yaw, speed: 25, vx: Math.sin(yaw) * 25, vz: Math.cos(yaw) * 25 };
    let maxSlipAngle = 0;
    for (let i = 0; i < 60; i++) {
      stepGround(s, def, { throttle: 1, steer: 1, brake: hb && i < 40 }, 1 / 60, map);
      const a = Math.abs(((Math.atan2(s.vx, s.vz) - s.yaw) * 180 / Math.PI + 540) % 360 - 180);
      maxSlipAngle = Math.max(maxSlipAngle, a);
    }
    return { turned: Math.abs(s.yaw - yaw), maxSlipAngle };
  };
  const a = run(false), b = run(true);
  assert.ok(b.maxSlipAngle > 15, `kąt poślizgu ${b.maxSlipAngle}`);
  assert.ok(a.maxSlipAngle < 5);
  assert.ok(b.turned > a.turned * 1.3, 'na ręcznym auto obraca się szybciej');
});
