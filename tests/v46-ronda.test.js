import test from 'node:test';
import assert from 'node:assert/strict';
import { gameMap, heightAt, resolveCircle } from '../shared/map.js';
import { trafficOf } from '../shared/traffic.js';
import { roadLift } from '../shared/surface.js';
import { NpcSim } from '../shared/npcsim.js';

const map = gameMap(), T = trafficOf(map), rounds = T.nodes.filter((n) => n.round);

test('v46: Zielone Pola nie mają pustego placu – każdy kwartał jest wolny od szosy i zabudowany', () => {
  const t = map.towns.find((q) => q.name === 'Zielone Pola');
  let blocks = 0; for (const d of t.districts) blocks += Math.round(d.hw * 2 / 52) * Math.round(d.hd * 2 / 52);
  assert.equal(map.sidewalks.filter((s) => s.town === t.id).length, blocks);
  assert.ok(map.buildings.some((b) => b.townId === t.id && b.x < t.minX + 52 && b.z > 364 && b.z < 416));
});

test('v46: trzy ronda bez świateł, płaska jezdnia i podniesiona wyspa z pomnikiem', () => {
  assert.equal(rounds.length, 3);
  for (const n of rounds) {
    const q = n.round; assert.equal(n.sig, null);
    for (let a = 0; a < 6.28; a += 0.3) assert.ok(Math.abs(heightAt(map, q.x + Math.cos(a) * q.lane, q.z + Math.sin(a) * q.lane) - q.y) < 0.02);
    assert.ok(Math.abs(heightAt(map, q.x, q.z) - q.y - q.lift) < 0.02);
    for (let a = 0; a < 6.28; a += 0.3) assert.equal(roadLift(map, q.x + Math.cos(a) * q.lane, q.z + Math.sin(a) * q.lane), 0.135, 'koła na asfalcie');
    assert.ok(resolveCircle(map, q.x + 2, q.z, 0.4, q.y).hit); assert.ok(!resolveCircle(map, q.x + q.lane, q.z, 1.2, q.y).hit);
  }
});

test('v46: auta NPC objeżdżają wyspę przeciwnie do wskazówek zegara i nie wpadają na siebie', () => {
  const sim = new NpcSim(map, { pedestrians: 0, cars: 60, seed: 5 }), seen = new Map(); let passes = 0, close = 0, ticks = 0;
  for (let i = 0; i < 15 * 900; i++) {
    const t = i / 15; sim.step(1 / 15, t, [], { time: t });
    for (const c of sim.cars) {
      const q = c.turn && c.lane.to.round; if (!q) { seen.delete(c); continue; }
      const r = Math.hypot(c.x - q.x, c.z - q.z), a = Math.atan2(c.z - q.z, c.x - q.x), p = seen.get(c);
      assert.ok(r > q.r + 1.2, `auto na wyspie: ${r}`);
      if (p == null) passes++; else if (r < q.R - 2) { let d = a - p; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; assert.ok(d < 0.03, 'pod prąd'); }
      seen.set(c, a); ticks++;
      for (const o of sim.cars) if (o !== c && o.turn && o.lane.to === c.lane.to && Math.hypot(o.x - c.x, o.z - c.z) < 2.2) close++;
    }
  }
  assert.ok(passes > 60, `przejazdy: ${passes}`); assert.ok(close < ticks * 0.005, `zbliżenia: ${close}/${ticks}`);
  for (const n of rounds) assert.ok(!sim.cars.some((c) => c.stuck > 60 && c.lane.to === n), 'zator na rondzie');
});
