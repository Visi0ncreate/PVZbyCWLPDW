// v64: auta NPC omijają stojące auta zamiast za nimi hamować
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap } from '../shared/map.js';
import { NpcSim } from '../shared/npcsim.js';
import { trafficOf, laneOf, civType } from '../shared/traffic.js';

const map = generateMap(), T = trafficOf(map);
const put = (c, l, s, v) => { c.lane = l; c.turn = null; c.s = s; c.speed = v; c.x = l.x0 + l.dx * s; c.z = l.z0 + l.dz * s; c.yaw = l.yaw; c.lat = c.latT = 0; };
const parked = (l, s, q = 0, o = {}) => ({ x: l.x0 + l.dx * s - l.dz * q, z: l.z0 + l.dz * s + l.dx * q, yaw: l.yaw, r: 2.4, car: true, v: 0, hl: 2.4, hw: 0.95, ...o });
// czy obrysy (prostokąty) dwóch aut na siebie nachodzą
function overlap(a, b) {
  for (const y of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
    const ux = Math.sin(y), uz = Math.cos(y), r = (o) => Math.abs(Math.cos(o.yaw - y)) * o.hl + Math.abs(Math.sin(o.yaw - y)) * o.hw;
    if (Math.abs((a.x - b.x) * ux + (a.z - b.z) * uz) > r(a) + r(b)) return false;
  }
  return true;
}
const box = (c) => ({ x: c.x, z: c.z, yaw: c.yaw, hl: c.half, hw: c.type.wid / 2 });
const long = (street) => T.edges.filter((e) => e.street === street && e.a.arms.length > 1).reduce((p, q) => (q.len > p.len ? q : p));

for (const [name, street] of [['szosa', false], ['ulica', true]]) for (const [what, q, yaw] of [['na środku pasa', 0, 0], ['w poprzek', 0.5, Math.PI / 2], ['przy krawężniku', 1.6, 0]]) {
  test(`${name}: auto NPC omija stojące auto ${what}, nie dotyka go i wraca na swój pas`, () => {
    const s = new NpcSim(map, { pedestrians: 0, cars: 1 }), c = s.cars[0], l = laneOf(T, long(street), true); put(c, l, 2, 8); s.chooseNext(c);
    if (street) s.mayEnter = () => true; // v69: ulice mają ok. 26 m, więc na czerwonym auto stanęłoby za przeszkodą
    const at = Math.min(l.len * 0.5, 80), o = parked(l, at, q, { yaw: l.yaw + yaw }); let t = 0, slow = 99, passed = false;
    for (let k = 0; k < 20 * 25 && !passed; k++) { t += 0.05; s.step(0.05, t, [o], { time: t }); assert.ok(!overlap(box(c), o), `otarcie po ${t.toFixed(1)} s`); slow = Math.min(slow, c.speed); passed = c.lane !== l || c.s > at + 16; }
    assert.ok(passed, 'przejechało dalej'); assert.ok(slow > 1.5, `nie zatrzymuje się: ${slow}`); assert.ok(Math.abs(c.lat) < 1.2, `wraca na pas: ${c.lat}`);
  });
}

test('auto tuż za stojącym autem (po stłuczce) cofa kawałek i objeżdża je', () => {
  const s = new NpcSim(map, { pedestrians: 0, cars: 1 }), c = s.cars[0], l = laneOf(T, long(false), true); put(c, l, 40, 0); s.chooseNext(c);
  const o = parked(l, 40 + c.half + 2.4 + 0.5); let t = 0; s.hitCar(0, 0, 0.01, 5, 0);
  for (let k = 0; k < 20 * 25 && c.s < 70; k++) { t += 0.05; s.step(0.05, t, [o], { time: t }); }
  assert.ok(c.s >= 70, `stoi w ${c.s}`);
});

test('z przeciwka coś jedzie: auto czeka, a potem omija – bez czołówki', () => {
  const s = new NpcSim(map, { pedestrians: 0, cars: 2 }), [a, b] = s.cars, e = long(false), l = laneOf(T, e, true), m = laneOf(T, e, false); let t = 0, passed = false;
  put(a, l, 20, 10); s.chooseNext(a); const at = 70; put(b, m, l.len - 150, 14); s.chooseNext(b); const o = parked(l, at);
  for (let k = 0; k < 20 * 40 && !passed; k++) { t += 0.05; s.step(0.05, t, [o], { time: t }); assert.ok(!overlap(box(a), box(b)), 'czołówka'); assert.ok(!overlap(box(a), o)); passed = a.lane !== l || a.s > at + 12; }
  assert.ok(passed);
});

test('kolejki na światłach nikt nie omija, a rozbite auto NPC tak', () => {
  const n = T.nodes.find((q) => q.sig && q.arms.some((a) => a.e.len > 70)), arm = n.arms.find((a) => a.e.len > 70), l = laneOf(T, arm.e, !arm.out);
  const s = new NpcSim(map, { pedestrians: 0, cars: 2 }), [a, b] = s.cars; let t = 0;
  s.mayEnter = () => false; put(a, l, l.stopS - 4, 0); s.chooseNext(a); put(b, l, l.stopS - 40, 8); s.chooseNext(b);
  for (let k = 0; k < 20 * 20; k++) { t += 0.05; s.step(0.05, t, [], { time: t }); assert.ok(Math.abs(b.lat) < 0.1, 'stoi w kolejce'); }
  assert.ok(b.speed < 0.1);
  a.waitUntil = t + 99; for (let k = 0; k < 20 * 10; k++) { t += 0.05; s.step(0.05, t, [], { time: t }); assert.ok(Math.abs(b.lat) < 0.1, 'na czerwonym stoi za rozbitym'); } // v69
  s.mayEnter = () => true; let max = 0; for (let k = 0; k < 20 * 20; k++) { t += 0.05; s.step(0.05, t, [], { time: t }); max = Math.max(max, Math.abs(b.lat)); assert.ok(!overlap(box(a), box(b))); } assert.ok(max > 1.5, 'omija rozbite');
});

test('ruch na całej wyspie z porzuconymi autami na drogach: bez zatorów i prawie bez otarć', () => {
  const s = new NpcSim(map, { pedestrians: 0, cars: 60, seed: 9 }), obs = []; let t = 0, touch = 0, ticks = 0; const dist = s.cars.map(() => 0);
  T.edges.filter((e) => e.len > 45).forEach((e, i) => { if (i % 5 === 0) { const l = laneOf(T, e, i % 2 === 0); obs.push(parked(l, l.len / 2, (i % 3 - 1) * 0.8, { yaw: l.yaw + (i % 4) * 0.4 })); } });
  for (let k = 0; k < 15 * 400; k++) { t += 1 / 15; const p = s.cars.map((c) => [c.x, c.z]); s.step(1 / 15, t, obs, { time: t, viewers: s.cars.map((c) => ({ x: c.x, z: c.z })) }); s.cars.forEach((c, i) => { const d = Math.hypot(c.x - p[i][0], c.z - p[i][1]); if (d < 3) dist[i] += d; }); if (k > 300 && k % 5 === 0) for (const c of s.cars) { ticks++; if (obs.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 9 && overlap(box(c), o))) touch++; } }
  const slow = dist.filter((d) => d < 700).length;
  assert.ok(slow <= 2, `aut, które ledwo jadą: ${slow} (${dist.map(Math.round).sort((a, b) => a - b).slice(0, 6)})`); assert.ok(touch / ticks < 0.004, `otarcia ${touch}/${ticks}`);
});
void civType;
