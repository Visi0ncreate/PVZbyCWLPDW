// v84: willa Łysego – bryły podwórka, kostka bez trawy, latarnie. Wygląd ocenia się na zdjęciach; tu to, co psuje się po cichu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateMap, resolveCircle } from '../shared/map.js';

const map = generateMap(), LY = map.lysy, V = LY.villa, free = (x, z, r) => !resolveCircle(map, x, z, r).hit;
const src = (f) => readFileSync(new URL('../client/js/' + f, import.meta.url), 'utf8');

test('wjazd, plac i miejsca misji nie są zastawione kolumnami, cyprysami ani latarniami', () => {
  for (let lz = -5; lz <= 38; lz += 1) for (const lx of [-4, 0]) assert.ok(free(V.x + lx, V.z + lz, 1.6), `podjazd (${lx}, ${lz})`);
  assert.ok(free(LY.npc.x, LY.npc.z, 1.5), 'przy Łysym'); assert.ok(free(LY.tractor.x, LY.tractor.z, 2), 'miejsce na traktor');
  assert.ok(free(V.x, V.z - 8.5, 0.6), 'pod portykiem da się podejść do drzwi');
  for (const q of [...V.columns, ...V.cypresses, V.turret]) assert.ok(!free(q.x, q.z, 0.3), 'przez bryłę nie da się przejść');
});

test('na kostce Łysego nie rośnie trawa, a cyprysy stoją na trawniku', () => {
  const inside = (q, x, z) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1;
  assert.ok(V.paved.length >= 3); for (const p of V.paved) assert.ok(V.bare.includes(p));
  V.paved.forEach((a, i) => V.paved.forEach((b, j) => { if (i < j) assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0, 'prostokąty kostki nie zachodzą na siebie (migotanie)'); }));
  for (const c of V.cypresses) assert.ok(!V.paved.some((p) => inside(p, c.x, c.z)), 'cyprys na trawie');
  assert.match(src('nature.js'), /map\.lysy\?\.villa\.bare/); // maska trawy (nature.js) pomija te miejsca
});
