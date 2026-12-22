// v46: parking i punkt widokowy przy kraterze – płaski teren, wolny plac dla wywrotki, barierki, przejście dla pieszych
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, heightAt, resolveCircle } from '../shared/map.js';
import { BAYS, TERRACE } from '../shared/viewpoint.js';

const map = generateMap(), P = map.volcano.park;
test('parking i taras: płasko, miejsca wolne, plac misji bez przeszkód', () => {
  for (let x = -10; x <= 32; x += 2) for (let z = -10; z <= 10; z += 2) assert.ok(Math.abs(heightAt(map, P.x + x, P.z + z) - P.y) < 0.6 || x < -4, `płasko w ${x},${z}`);
  for (let i = 0; i < BAYS.n; i++) assert.ok(!resolveCircle(map, P.x + 18.6, P.z + BAYS.z0 + (i + 0.5) * BAYS.w, 1.2, P.y).hit, `miejsce ${i} wolne`);
  for (let x = -6; x <= 14; x += 2) for (let z = -6; z <= 9; z += 3) if (x + z > -8 && x + z < 20) assert.ok(!resolveCircle(map, P.x + x, P.z + z, 2, P.y).hit, `wywrotka mieści się w ${x},${z}`);
});
test('barierka zatrzymuje, a pieszy przechodzi między słupkami na taras', () => {
  assert.ok(resolveCircle(map, P.x + TERRACE.x1, P.z, 0.5, P.y).hit);
  assert.ok(!resolveCircle(map, P.x + 22, P.z - 12.2 + 5 * 2.1 + 1.05, 0.5, P.y).hit, 'pieszy');
  assert.ok(resolveCircle(map, P.x + 22, P.z - 12.2 + 5 * 2.1 + 1.05, 1.3, P.y).hit, 'auto');
});
