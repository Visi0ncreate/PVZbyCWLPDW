// v68: większe garaże miejskie, piwnica Rotexu bez niewidzialnych przeszkód i z kamerą, która zostaje w środku.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeGame } from './helpers.js';
import { generateMap, heightAt, resolveCircle } from '../shared/map.js';
import { cellarRay, inCellar, CAM_GAP } from '../shared/rotex.js';
import { boxHit } from '../shared/geom.js';
import { obstacleBox } from '../shared/collide.js';
import { underCar } from '../shared/vehicles.js';

const map = generateMap(), R = map.rotex, C = R.cellar;

test('garaże miejskie: wyższe i większe, nie nachodzą na sąsiadów, płoty ani ulicę, brama naprzeciw kręgu', () => {
  for (const g of map.cityGarages) {
    const b = map.buildings[g.buildingId], r = [b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2], [fx, fz] = g.face;
    assert.ok(b.h > 7 && b.w * b.d > 110, `${g.town}: ${b.w.toFixed(1)} × ${b.d.toFixed(1)} × ${b.h}`);
    for (const c of map.colliders) if (c.id !== b.id) assert.ok(c.maxX < r[0] || c.minX > r[1] || c.maxZ < r[2] || c.minZ > r[3] || (c.o && !boxHit({ x: b.x, z: b.z, yaw: 0, hw: b.w / 2, hl: b.d / 2 }, obstacleBox(c.o))), `${g.town}: koliduje z ${c.kind || c.id}`);
    const own = map.colliders.filter((c) => c.id === b.id); assert.equal(own.length, 1);
    assert.ok(Math.abs(own[0].minX - r[0]) + Math.abs(own[0].maxX - r[1]) + Math.abs(own[0].minZ - r[2]) + Math.abs(own[0].maxZ - r[3]) < 1e-6, 'kolizja = bryła');
    const front = fx ? b.x + fx * b.w / 2 : b.z + fz * b.d / 2, zone = fx ? g.zone.x : g.zone.z;
    assert.ok(Math.abs(Math.abs(zone - front) - 2.6) < 1e-6, `${g.town}: front został przy chodniku`);
    const off = Math.abs(fx ? g.zone.z - b.z : g.zone.x - b.x), half = (fx ? b.d : b.w) / 2; assert.ok(off + g.door.w / 2 + 0.7 < half, `${g.town}: brama mieści się w ścianie`);
  }
});

test('piwnica Cichego Sklepu: auto na parkingu nad piwnicą nie blokuje postaci na dole i nie da się do niego wsiąść', () => {
  const { game, P } = makeGame(), p = P('t0'), x = R.b.x, z = R.b.z - 9;
  assert.ok(inCellar(R, x, z, R.cy) && !resolveCircle(map, x, z, 0.45, R.cy + 0.5).hit);
  const v = { x, z, y: heightAt(map, x, z) };
  assert.ok(underCar({ y: R.cy }, v)); assert.ok(!underCar({ y: v.y }, v));
  game.teleport(p, x, R.cy, z, 0);
  const car = [...game.vehicles.values()][0] || game._vehicles.spawnVehicle?.(game, 't_rusty', x, z, 0, 't0'); assert.ok(car, 'jest auto');
  Object.assign(car, { x, z, y: v.y, owner: 't0', locked: false });
  game.handle('t0', { t: 'enter', id: car.id }); assert.ok(!p.vehicleId, 'z piwnicy się nie wsiada');
  game.teleport(p, x + 2, v.y, z, 0); game.handle('t0', { t: 'enter', id: car.id }); assert.equal(p.vehicleId, car.id, 'z parkingu tak');
  assert.match(readFileSync(new URL('../client/js/game.js', import.meta.url), 'utf8'), /pushOutOfVehicles\(from\) \{[^]{0,500}underCar\(this\.me, v\)/);
});

test('piwnica Cichego Sklepu: kamera nigdy nie wychodzi za ściany ani w regały', () => {
  const free = (x, z) => !resolveCircle(map, x, z, 0.44, R.cy + 0.5).hit;
  let n = 0;
  for (let x = C.minX + 0.46; x < C.maxX - 0.45; x += 0.83) for (let z = C.minZ + 0.46; z < C.maxZ - 0.45; z += 0.79) {
    if (!free(x, z)) continue;
    for (let a = 0; a < 6.28; a += 0.52) for (const pitch of [-0.5, 0.1, 0.9]) {
      const y = R.cy + 1.65, rx = -Math.cos(a), rz = Math.sin(a), k = cellarRay(R, x, y, z, rx, 0, rz, 0.7), tx = x + rx * k, tz = z + rz * k;
      const f = [Math.sin(a) * Math.cos(pitch), -Math.sin(pitch), Math.cos(a) * Math.cos(pitch)], d = cellarRay(R, tx, y, tz, -f[0], -f[1], -f[2], 5.2);
      const q = [tx - f[0] * d, y - f[1] * d, tz - f[2] * d], e = 1e-6;
      assert.ok(d >= 0 && q[0] > C.minX + CAM_GAP - e && q[0] < C.maxX - CAM_GAP + e && q[2] > C.minZ + CAM_GAP - e && q[2] < C.maxZ - CAM_GAP + e && q[1] < C.ceil && q[1] > C.y, `kamera poza piwnicą: ${q}`);
      for (const s of R.solid) assert.ok(!(q[0] > s.minX && q[0] < s.maxX && q[2] > s.minZ && q[2] < s.maxZ && q[1] < s.y0 + s.h), `kamera w: ${s.kind}`);
      n++;
    }
  }
  assert.ok(n > 10000);
});
