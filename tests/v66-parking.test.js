// v66: parking na wjeździe do Jasła, grunt pod asfaltem miast, wolny wyjazd z garażu wywrotki
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, terrainAt, resolveCircle } from '../shared/map.js';
import { roadsideOf } from '../shared/roadside.js';
import { streetPropsOf } from '../shared/street.js';
import { DRIVES } from '../shared/parking.js';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';

const map = generateMap();

test('pod całym asfaltem miast i baz grunt jest równy – nie da się wejść w ulicę', () => {
  const flat = (name, x0, x1, z0, z1, y) => { for (let x = x0; x <= x1; x += 2) for (let z = z0; z <= z1; z += 2) assert.ok(Math.abs(terrainAt(map, x, z) - y) < 0.03, `${name}: ${(terrainAt(map, x, z) - y).toFixed(2)} m w ${x}, ${z}`); };
  for (const t of map.towns) for (const d of t.districts) flat(t.name, d.cx - d.hw - 6, d.cx + d.hw + 6, d.cz - d.hd - 6, d.cz + d.hd + 6, t.plateau);
  for (const b of map.allBases) flat(b.name, b.x - b.halfW, b.x + b.halfW, b.z - b.halfD, b.z + b.halfD, b.y);
});

test('przed bramą garażu z wywrotką nie stoi żaden znak', () => {
  const G = map.volcanoMission.garage;
  for (const q of roadsideOf(map).items) assert.ok(!(Math.abs(q.x - G.x) < 5 && q.z < G.doorZ + 1 && q.z > G.doorZ - 9), `${q.kind} ${q.signs}`);
});

test('parking w Jastrzębim Mieście: wjazd, wyjazd i przejazdy są wolne, auta stoją na miejscach i mają kolizje', () => {
  const P = map.parking, free = (x, z) => assert.ok(!resolveCircle(map, P.x + x, P.z + z, 1.2, P.y).hit, `zajęte ${x}, ${z}`);
  for (const D of DRIVES) {
    for (let k = 9; k <= 26; k++) free(D.x, D.side * k);
    const inDrive = (x, z) => Math.abs(x - P.x - D.x) < D.w / 2 && Math.abs(z - P.z - D.side * 19) < 3;
    for (const q of roadsideOf(map).items) assert.ok(!inDrive(q.x, q.z));
    for (const [k, a] of Object.entries(streetPropsOf(map).put)) for (let i = 0; i < a.length; i += 4) assert.ok(!inDrive(a[i], a[i + 2]), k);
  }
  for (let x = -15; x <= 15; x++) for (const z of [-9, 9]) free(x, z);
  for (let z = -9; z <= 9; z++) for (const x of [-14.5, 14.8]) free(x, z);
  for (const c of P.cars) { assert.ok(VEHICLE_BY_ID[c.vid], c.vid); assert.ok(resolveCircle(map, c.x, c.z, 0.4, P.y).hit); }
  assert.equal(roadsideOf(map).items.filter((q) => q.signs?.[0] === 'parking' && Math.hypot(q.x - P.x, q.z - P.z) < 30).length, 2);
});
