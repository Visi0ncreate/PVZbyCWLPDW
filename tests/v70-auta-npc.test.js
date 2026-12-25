// v70: auta NPC nie blokują się na skrzyżowaniach, są twarde dla pieszych, a mocniejsze samochody wytrzymują więcej
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap } from '../shared/map.js';
import { NpcSim, civMass } from '../shared/npcsim.js';
import { trafficOf, laneOf, laneExits, isLink, SIGNAL_CYCLE } from '../shared/traffic.js';
import { roadsideOf } from '../shared/roadside.js';
import { pushFromCar } from '../shared/collide.js';
import { VEHICLES } from '../shared/vehicles.js';
import { CONFIG } from '../shared/config.js';

const map = generateMap(), T = trafficOf(map);
const put = (c, l, s, v = 0) => { c.lane = l; c.turn = null; c.s = s; c.speed = v; c.x = l.x0 + l.dx * s; c.z = l.z0 + l.dz * s; c.yaw = l.yaw; c.lat = c.latT = 0; };
const links = T.edges.filter(isLink);
// najdłuższy postój aut (s) w ruchu bez graczy; auta mają „widzów” obok, więc zablokowane nie znikają po cichu
function longestStop(seed, minutes) {
  const s = new NpcSim(map, { pedestrians: 0, cars: CONFIG.npcCars, seed }), wait = s.cars.map(() => 0); let t = 0, max = 0;
  for (let k = 0; k < 20 * 60 * minutes; k++) { t += 0.05; s.step(0.05, t, [], { time: t, viewers: s.cars }); s.cars.forEach((c, i) => { wait[i] = c.speed < 0.3 ? wait[i] + 0.05 : 0; max = Math.max(max, wait[i]); }); }
  return max;
}

for (const seed of [2, 7, 11]) test(`światła i ronda: przez 10 minut żadne auto nie utyka na dobre (ziarno ${seed})`, () => {
  const w = longestStop(seed, 10); assert.ok(w < 4 * SIGNAL_CYCLE, `najdłuższy postój ${w.toFixed(0)} s`);
});

test('dwa auta jadące przez parę bliskich skrzyżowań naprzeciw siebie nie stają na łączniku', () => {
  assert.ok(links.length >= 5);
  let tried = 0; // wjazd: zwykły pas prowadzący do skrzyżowania, od którego zaczyna się łącznik l
  const entry = (l) => l.from.arms.filter((r) => r.e !== l.e && !isLink(r.e)).map((r) => laneOf(T, r.e, !r.out)).find((q) => q.stopS > 12);
  for (const e of links) {
    const two = [laneOf(T, e, true), laneOf(T, e, false)]; if (!two.every(entry)) continue; tried++;
    const s = new NpcSim(map, { pedestrians: 0, cars: 2 }); let t = 0;
    s.cars.forEach((c, i) => { put(c, entry(two[i]), entry(two[i]).stopS - 12, 5); c.next = two[i]; c.via = []; for (let q = two[i]; q.link;) c.via.push(q = laneExits(T, q)[0]); });
    const from = s.cars.map((c) => c.lane), done = [false, false];
    for (let k = 0; k < 20 * 90 && !(done[0] && done[1]); k++) {
      t += 0.05; s.step(0.05, t, [], { time: t, viewers: s.cars });
      s.cars.forEach((c, i) => { assert.ok(!(c.lane.link && !c.turn && c.speed < 0.1), 'stoi na łączniku'); if (c.lane !== from[i] && !c.lane.link && !c.turn) done[i] = true; });
    }
    assert.deepEqual(done, [true, true], `krawędź ${e.id}`);
  }
  assert.ok(tried >= 4, `sprawdzone pary: ${tried}`);
});

test('na łączniku nie ma sygnalizatora, przez który auta przejeżdżałyby na czerwonym', () => {
  for (const q of roadsideOf(map).items ?? roadsideOf(map)) if (q.sig) for (const e of links) for (const a of [e.a, e.b]) {
    const arm = a.arms.find((r) => r.e === e), x = a.x + arm.dx * arm.stop + arm.dz * (arm.h + 0.6), z = a.z + arm.dz * arm.stop - arm.dx * (arm.h + 0.6);
    assert.ok(Math.hypot(q.x - x, q.z - z) > 1.5, `sygnalizator na krawędzi ${e.id}`);
  }
});

test('wjazd na skrzyżowanie dostaje pierwsze auto w kolejce, nie to za nim', () => {
  const l = T.nodes.filter((n) => n.sig).flatMap((n) => n.arms.filter((a) => a.e.len > 70 && !isLink(a.e)).map((a) => laneOf(T, a.e, !a.out)))[0];
  const s = new NpcSim(map, { pedestrians: 0, cars: 2 }), [a, b] = s.cars; put(a, l, l.stopS - 3); put(b, l, l.stopS - 11); s.chooseNext(a); s.chooseNext(b);
  assert.ok(s.first(a)); assert.ok(!s.first(b)); s.take(a); assert.ok(s.first(b), 'pierwsze już wjeżdża');
});

test('pieszy nie wchodzi w auto: z każdej strony zostaje wypchnięty za obrys', () => {
  const car = { x: 100, z: -40, yaw: 0.7 }, size = { hw: 0.94, hl: 2.42 };
  for (let u = -0.9; u <= 0.9; u += 0.3) for (let w = -2.4; w <= 2.4; w += 0.4) {
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw), q = pushFromCar(car.x + u * c + w * s, car.z - u * s + w * c, car, size); assert.ok(q);
    const dx = q.x - car.x, dz = q.z - car.z; assert.ok(Math.abs(dx * c - dz * s) > size.hw + 0.39 || Math.abs(dx * s + dz * c) > size.hl + 0.39); assert.ok(Math.hypot(dx, dz) < 3.5);
    assert.equal(pushFromCar(q.x + Math.sign(dx) * 1e-6, q.z + Math.sign(dz) * 1e-6, car, { hw: size.hw - 0.01, hl: size.hl - 0.01 }), null, 'drugi raz już nie dotyka');
  }
  assert.equal(pushFromCar(car.x + 4, car.z, car, size), null); assert.ok(civMass({ len: 4, wid: 1.8 }) > 0);
});

test('mocniejsze auta: Wicher, GT i Muscle Bandit wytrzymują więcej niż zwykły sedan, opancerzone najwięcej', () => {
  const hp = (id) => VEHICLES.find((v) => v.id === id).hp;
  for (const id of ['p_wicher', 't_wicher', 'p_gt', 't_muscle']) assert.ok(hp(id) >= 240 && hp(id) > hp('p_sedan'), id);
  assert.equal(Math.max(...VEHICLES.map((v) => v.hp)), hp('t_armored')); assert.equal(hp('p_compact'), 160); assert.equal(hp('t_rusty'), 150);
});
