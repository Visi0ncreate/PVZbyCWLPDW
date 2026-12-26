// v39: żywe ulice – sygnalizacja, jazda aut NPC po miastach, przystanki i różne modele aut.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { generateMap, collidersNear } from '../shared/map.js';
import { toBox } from '../shared/geom.js';
import { NpcSim } from '../shared/npcsim.js';
import { trafficOf, laneOf, laneExits, turnOf, signalState, civType, CIV_TYPES, SIGNAL_CYCLE } from '../shared/traffic.js';
import { CONFIG } from '../shared/config.js';
import { makeGame } from './helpers.js';

const map = generateMap(), T = trafficOf(map);

test('graf dróg: szosy łączą się z ulicami i z każdego miejsca da się dojechać wszędzie', () => {
  const seen = new Set([T.nodes[0]]), q = [T.nodes[0]];
  while (q.length) for (const a of q.pop().arms) { const m = a.out ? a.e.b : a.e.a; if (!seen.has(m)) { seen.add(m); q.push(m); } }
  assert.equal(seen.size, T.nodes.length);
});

test('tory jazdy: pasy i łuki na skrzyżowaniach nie przechodzą przez budynki', () => {
  const free = (x, z) => collidersNear(map, x, z).every((c) => { if (c.o) { const [u, v] = toBox(c.o, x, z); return Math.abs(u) > c.o.hw + 1 || Math.abs(v) > c.o.hd + 1; } return x < c.minX - 1 || x > c.maxX + 1 || z < c.minZ - 1 || z > c.maxZ + 1; });
  for (const e of T.edges) for (const fwd of [true, false]) {
    const l = laneOf(T, e, fwd);
    for (let s = 0; s < l.len; s += 3) assert.ok(free(l.x0 + l.dx * s, l.z0 + l.dz * s), `pas ${e.id}`);
    for (const n of laneExits(T, l)) for (const [x, z] of turnOf(l, n).pts) assert.ok(Number.isFinite(x) && free(x, z), `łuk ${e.id}`);
  }
});

test('światła: nigdy zielone dla obu osi naraz, każda oś dostaje zielone', () => {
  assert.ok(T.nodes.filter((n) => n.sig).length > 80);
  for (const off of [0, 7]) { const got = [0, 0]; for (let t = 0; t < SIGNAL_CYCLE; t += 0.1) { const a = signalState(off, 0, t), b = signalState(off, 1, t); assert.ok(a.startsWith('r') || b.startsWith('r'), `${t}: ${a}/${b}`); got[0] += a === 'g'; got[1] += b === 'g'; } assert.ok(got[0] > 50 && got[1] > 50); }
});

test('auta NPC: nie wjeżdżają na czerwonym, nie najeżdżają na siebie i nie blokują się na dobre', () => {
  const s = new NpcSim(map, { cars: CONFIG.npcCars }), dist = s.cars.map(() => 0), wait = s.cars.map(() => 0); let t = 0, streets = 0, longest = 0, buses = 0;
  for (let k = 0; k < 20 * 240; k++) {
    t += 0.05; const before = s.cars.map((c) => [c.x, c.z, c.hold]); s.step(0.05, t, [], { time: t });
    s.cars.forEach((c, i) => {
      const d = Math.hypot(c.x - before[i][0], c.z - before[i][1]); dist[i] += d; assert.ok(d < 2, 'bez przeskoków');
      if (c.hold?.sig && c.hold !== before[i][2]) assert.ok(!signalState(c.hold.sig.off, c.lane.arm.group, t).startsWith('r'), 'wjazd na czerwonym');
      wait[i] = c.speed < 0.1 ? wait[i] + 0.05 : 0; longest = Math.max(longest, wait[i]); if (c.stopUntil) buses++;
    });
    if (k % 10 === 0) for (const a of s.cars) for (const b of s.cars) if (a.i < b.i) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 2, `${a.i} i ${b.i} w tym samym miejscu`);
    streets += s.cars.filter((c) => c.lane.e.street).length;
  }
  assert.ok(Math.min(...dist) > 400, `każde auto jedzie: ${Math.min(...dist)}`); assert.ok(longest < 3 * SIGNAL_CYCLE, `najdłuższy postój ${longest}`);
  assert.ok(streets / (20 * 240) > 15, 'auta w miastach'); assert.ok(buses > 0, 'autobus staje na przystanku');
});

test('auto NPC hamuje przed pieszym na pasie, a po jego odejściu rusza', () => {
  const s = new NpcSim(map, { cars: 1 }), c = s.cars[0]; let t = 0; const run = (sec, obs) => { for (let k = 0; k < sec * 20; k++) { t += 0.05; s.step(0.05, t, obs, { time: t }); } };
  const e = T.edges.reduce((p, q) => (q.len > p.len ? q : p)); c.lane = laneOf(T, e, true); c.turn = null; c.s = 20; c.speed = 15; c.x = c.lane.x0 + c.lane.dx * 20; c.z = c.lane.z0 + c.lane.dz * 20; c.yaw = c.lane.yaw; s.chooseNext(c);
  const p = { x: c.lane.x0 + c.lane.dx * 80, z: c.lane.z0 + c.lane.dz * 80, r: 0.5 };
  run(12, [p]); assert.ok(c.speed < 0.2 && c.s < 80 && c.s > 65, `stoi ${c.s}`); run(4, []); assert.ok(c.speed > 3, 'rusza');
});

test('modele aut NPC: co najmniej 10 różnych w ruchu, każdy ma plik i jest wczytywany', () => {
  const ids = new Set(Array.from({ length: CONFIG.npcCars }, (_, i) => civType(i).id)); assert.equal(ids.size, CIV_TYPES.length); assert.ok(ids.size >= 10);
  const src = fs.readFileSync(new URL('../client/js/assets.js', import.meta.url), 'utf8');
  for (const t of CIV_TYPES) { assert.ok(fs.existsSync(new URL(`../client/models/car_${t.body}.glb`, import.meta.url)), t.body); assert.match(src, new RegExp(`${t.body}: 'car_${t.body}'`)); }
});

test('przystanki: na chodniku lub poboczu, nie w budynku i w odstępach', () => {
  assert.ok(T.stops.length > 25);
  for (const s of T.stops) { assert.ok(!map.buildings.some((b) => Math.abs(s.x - b.x) < b.w / 2 + 0.3 && Math.abs(s.z - b.z) < b.d / 2 + 0.3), `przystanek ${s.id}`); assert.ok(T.stops.every((q) => q === s || Math.hypot(q.x - s.x, q.z - s.z) > 100)); }
});

test('gra: snapshot z autami NPC w mieście mieści się w budżecie danych', () => {
  const { game, advance, msgs, place } = makeGame({ thieves: 1, police: 1 }), t = game.map.towns[1]; place('c0', t.x, t.z); advance(20); game.broadcastSnapshots();
  const n = msgs('c0', 's').at(-1).n; assert.ok(n.c.length / 6 >= 3, 'auta w Jastrzębim Mieście'); assert.ok(JSON.stringify(n.c).length < 1500);
});
